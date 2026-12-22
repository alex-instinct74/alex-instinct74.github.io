/* On-device PNG export for portable and legacy bitmap formats. */
const MAX=32*1024*1024, PIXELS=8000000, SIDE=8192;
function fail(x){throw Error(x||'Unsupported or incomplete bitmap.');}
function checkShape(w,h){
  if(!Number.isSafeInteger(w)||!Number.isSafeInteger(h)||w<1||h<1||w>SIDE||h>SIDE||w*h>PIXELS)fail('Bitmap previews are limited to 8 megapixels and 8,192 pixels per side.');
}
function shape(w,h){
  checkShape(w,h);
  return new Uint8ClampedArray(w*h*4);
}
function pam(b){
  let pos=0;const d=new TextDecoder('utf-8',{fatal:true});
  function line(){
    let e=pos;while(e<b.length&&e<16384&&b[e]!==10)e++;
    if(e>=b.length||e>=16384)fail('The PAM header is missing or incomplete.');
    const text=d.decode(b.subarray(pos,e)).trim();pos=e+1;return text;
  }
  if(line()!=='P7')fail('Not a Netpbm P7 PAM image.');
  const h=Object.create(null),tuples=[];
  for(;;){
    const s=line();if(!s||s[0]==='#')continue;
    if(s==='ENDHDR')break;
    const m=/^(WIDTH|HEIGHT|DEPTH|MAXVAL|TUPLTYPE)\s+(\S.*)$/.exec(s);
    if(!m)fail('Invalid PAM header.');
    if(m[1]==='TUPLTYPE'){tuples.push(m[2]);continue;}
    if(h[m[1]]!==undefined||!/^\d{1,8}$/.test(m[2]))fail('Invalid dimensions or depth in PAM header.');
    h[m[1]]=Number(m[2]);
  }
  const w=h.WIDTH,height=h.HEIGHT,n=h.DEPTH,max=h.MAXVAL,tuple=tuples.join(' '), gray=/^(?:GRAYSCALE|BLACKANDWHITE)(?:_ALPHA)?$/.test(tuple),color=/^RGB(?:_ALPHA)?$/.test(tuple),alpha=tuple.endsWith('_ALPHA');
  if(!gray&&!color||n!==(gray?1:3)+Number(alpha)||!max||max>65535||tuple.startsWith('BLACKANDWHITE')&&max!==1)fail('PAM preview requires a standard black-and-white, grayscale or RGB tuple, with optional alpha.');
  const data=shape(w,height),stride=max>255?2:1;
  if(b.length-pos!==w*height*n*stride)fail('Expected one complete PAM raster.');
  function sample(){const v=stride===1?b[pos++]:b[pos++]*256+b[pos++];if(v>max)fail('A PAM sample is bigger than MAXVAL.');return Math.round(v*255/max);}
  for(let p=0;p<data.length;p+=4){const r=sample();data[p]=r;data[p+1]=gray?r:sample();data[p+2]=gray?r:sample();data[p+3]=alpha?sample():255;}
  return [w,height,data];
}
function wbmp(b){
  if(b[0]!==0||b[1]!==0)fail('Only monochrome type-0 WBMP files are supported.');
  let i=2;
  function uint(){
    let n=0;
    for(let j=0;j<5;j++){if(i>=b.length)fail();const c=b[i++];n=n*128+(c&127);if(!(c&128))return n;}
    fail('Invalid WBMP dimension.');
  }
  const w=uint(),h=uint(),data=shape(w,h),stride=Math.ceil(w/8);
  if(b.length-i!==h*stride)fail('WBMP pixel rows are incomplete.');
  for(let y=0,p=0;y<h;y++)for(let x=0;x<w;x++,p+=4){const v=(b[i+y*stride+(x>>>3)]&(128>>(x&7)))?255:0;data[p]=data[p+1]=data[p+2]=v;data[p+3]=255;}
  return [w,h,data];
}
function dib(b){
  if(b.length<40)fail('Not a complete packed Windows DIB.');
  const d=new DataView(b.buffer,b.byteOffset,b.length),u=p=>d.getUint32(p,true);
  const size=u(0);
  if(![40,108,124].includes(size)||size>b.length)fail('Only packed Windows DIB INFO/V4/V5 headers are supported.');
  const w=d.getInt32(4,true),signed=d.getInt32(8,true),h=Math.abs(signed),bits=d.getUint16(14,true),fmt=u(16),used=u(32);
  if(d.getUint16(12,true)!==1||![1,4,8,16,24,32].includes(bits)||![0,3].includes(fmt)||(fmt===3&&bits!==16&&bits!==32))fail('Only uncompressed DIB pixels or explicit RGB bitfields are supported.');
  if(size>=108){
    const colors=u(56);
    if(colors!==0x73524742&&colors!==0x57696e20&&(colors!==0||b.subarray(60,108).some(v=>v!==0)))fail('DIB with a custom color space is not supported.');
    if(size===124&&(u(112)||u(116)))fail('DIB with a linked or embedded color profile is not supported.');
  }
  const data=shape(w,h),pitch=Math.ceil(w*bits/32)*4, pal=bits<=8?(used||2**bits):used;
  if(pal>(bits<=8?2**bits:256))fail('Invalid DIB palette.');
  const base=size+(size===40&&fmt===3?12:0),begin=base+pal*4,bytes=h*pitch;
  if(b.length!==begin+bytes||u(20)!==0&&u(20)!==bytes)fail('The packed DIB pixel rows are incomplete.');
  let masks;
  if(fmt===3||bits===16){
    const list=fmt===3?[u(40),u(44),u(48),size>=108?u(52):0]:[0x7c00,0x03e0,0x001f,0];
    let occupied=0;
    masks=list.map((mask,i)=>{
      if(!mask){if(i<3)fail('DIB RGB masks are incomplete.');return null;}
      if((occupied&mask)!==0||bits===16&&mask>65535)fail('DIB bit masks overlap or exceed the pixel width.');
      occupied=(occupied|mask)>>>0;
      let shift=0;while(((mask>>>shift)&1)===0)shift++;
      const max=mask>>>shift;
      if((max&(max+1))!==0)fail('Non-contiguous DIB bit masks are not supported.');
      return [mask,shift,max];
    });
  }
  let p=0;
  for(let y=0;y<h;y++){
    const row=begin+(signed<0?y:h-1-y)*pitch;
    for(let x=0;x<w;x++,p+=4){
      if(bits<=8){
        const n=bits===8?b[row+x]:bits===4?(b[row+(x>>>1)]>>(x&1?0:4))&15:(b[row+(x>>>3)]>>(7-(x&7)))&1;
        if(n>=pal)fail('A DIB color index is outside the palette.');
        const q=base+n*4;data[p]=b[q+2];data[p+1]=b[q+1];data[p+2]=b[q];data[p+3]=255;
      }else if(masks){
        const n=bits===16?d.getUint16(row+x*2,true):u(row+x*4);
        for(let j=0;j<4;j++){const a=masks[j];data[p+j]=a?Math.round(((n&a[0])>>>a[1])*255/a[2]):255;}
      }else{
        const q=row+x*(bits/8);data[p]=b[q+2];data[p+1]=b[q+1];data[p+2]=b[q];data[p+3]=255;
      }
    }
  }
  return [w,h,data];
}
function sgi(b){
  if(b.length<512||b[0]!==1||b[1]!==218)fail('Not a Silicon Graphics SGI bitmap.');
  const d=new DataView(b.buffer,b.byteOffset,b.length),storage=b[2],width=b[3],dim=d.getUint16(4),w=d.getUint16(6),h=d.getUint16(8),channels=d.getUint16(10);
  if(![0,1].includes(storage)||![1,2].includes(width)||![1,2,3].includes(dim)||![1,3,4].includes(channels)||dim<3&&channels!==1||dim===1&&h!==1||d.getUint32(104)!==0)fail('SGI previews support uncolormapped grayscale, RGB or RGBA.');
  const data=shape(w,h),lines=h*channels,start=512+(storage===1?8*lines:0);
  if(start>b.length||(!storage&&b.length-start!==w*h*channels*width))fail('The SGI pixel or scanline table is incomplete.');
  function sample(p){return width===1?b[p]:d.getUint16(p);}
  function out(v){return width===1?v:Math.round(v/257);}
  const row=new Uint8Array(w);
  for(let c=0;c<channels;c++)for(let y=0;y<h;y++){
    const i=c*h+y;
    if(!storage){let p=start+w*width*i;for(let x=0;x<w;x++,p+=width)row[x]=out(sample(p));}
    else{
      let p=d.getUint32(512+4*i),end=p+d.getUint32(512+4*(lines+i)),count=0,done=false;
      if(p<start||end>b.length||p>=end||width===2&&(end-p)%2)fail('Invalid SGI RLE scanline range.');
      while(p+width<=end){
        const key=sample(p);p+=width;const n=key&127;
        if(!n){done=true;break;}
        const add=key&128?n:1;
        if(count+n>w||p+add*width>end)fail('SGI RLE scanline does not match its width.');
        if(key&128){for(let j=0;j<n;j++,p+=width)row[count++]=out(sample(p));}
        else{row.fill(out(sample(p)),count,count+n);p+=width;count+=n;}
      }
      if(!done||count!==w||b.subarray(p,end).some(v=>v!==0))fail('Incomplete SGI RLE scanline.');
    }
    const offset=(h-1-y)*w*4;
    for(let x=0,p=offset;x<w;x++,p+=4){if(channels===1){data[p]=data[p+1]=data[p+2]=row[x];data[p+3]=255;}else{data[p+c]=row[x];if(c===0)data[p+3]=255;}}
  }
  return [w,h,data];
}
function sun(b){
  if(b.length<32)fail('Not a complete Sun rasterfile.');
  const d=new DataView(b.buffer,b.byteOffset,b.length),u=p=>d.getUint32(p);
  if(u(0)!==0x59a66a95)fail('Not a Sun rasterfile.');
  const w=u(4),h=u(8),depth=u(12),len=u(16),kind=u(20),map=u(24),maplen=u(28);
  if(![1,8,24].includes(depth)||![0,1,2,3].includes(kind)||![0,1].includes(map)||map===0&&maplen||map===1&&(depth>8||maplen<3||maplen%3||maplen/3>2**depth))fail('Sun rasterfile preview supports 1-, 8- and 24-bit standard maps and byte RLE.');
  const data=shape(w,h),row=Math.ceil(w*depth/16)*2,bytes=row*h,start=32+maplen,actual=b.length-start,palette=maplen/3;
  if(start>b.length||len&&len!==actual)fail('Sun rasterfile pixel payload is incomplete.');
  let raw=b.subarray(start);
  if(kind===2){
    raw=new Uint8Array(bytes);let o=0;
    for(let p=start;p<b.length;){
      let x=b[p++],n=1;
      if(x===128){if(p>=b.length)fail('Incomplete Sun RLE escape.');const count=b[p++];if(count){if(p>=b.length)fail('Incomplete Sun RLE run.');n=count+1;x=b[p++];}}
      if(o+n>raw.length)fail('Sun RLE output exceeds declared dimensions.');raw.fill(x,o,o+n);o+=n;
    }
    if(o!==bytes)fail('Sun RLE output is incomplete.');
  }else if(raw.length!==bytes)fail('Incomplete Sun rasterfile rows.');
  for(let y=0,p=0;y<h;y++)for(let x=0;x<w;x++,p+=4){
    if(depth===24){const q=y*row+x*3;data[p]=raw[q+(kind===3?0:2)];data[p+1]=raw[q+1];data[p+2]=raw[q+(kind===3?2:0)];}
    else {
      const n=depth===8?raw[y*row+x]:((raw[y*row+(x>>>3)]>>(7-(x&7)))&1);
      if(map){if(n>=palette)fail('A Sun rasterfile pixel is outside its colormap.');data[p]=b[32+n];data[p+1]=b[32+palette+n];data[p+2]=b[32+2*palette+n];}
      else data[p]=data[p+1]=data[p+2]=depth===8?n:n?0:255;
    }
    data[p+3]=255;
  }
  return [w,h,data];
}
function xbm(b){
  // Parse declarations as data, never as C or JavaScript.
  const text=new TextDecoder('utf-8',{fatal:true}).decode(b).replace(/\/\*[^]*?\*\/|\/\/[^\r\n]*/g,' ');
  const lead=/^\s*((?:#\s*define[^\r\n]*(?:\r\n?|\n)\s*)+)static\s+(?:const\s+)?(short|(?:unsigned\s+)?char)\s+(?:[\w.-]+_)?bits\[\s*\]\s*=\s*\{/.exec(text.slice(0,32768));
  if(!lead)fail('Expected one static X10 or X11 XBM bitmap.');
  const defs=Object.create(null);
  for(const line of lead[1].trim().split(/\r\n?|\n/)){
    const m=/^\s*#\s*define\s+(?:[\w.-]+_)?(width|height|x_hot|y_hot)[ \t]+(-?\d{1,9})[ \t]*$/.exec(line);
    if(!m||defs[m[1]]!==undefined)fail('Invalid XBM size or hotspot declaration.');
    defs[m[1]]=Number(m[2]);
  }
  const w=defs.width,h=defs.height,data=shape(w,h),bits=lead[2]==='short'?16:8,units=Math.ceil(w/bits),val=/\s*0x([0-9a-f]{1,4})\s*(,|(?=\}))/iy;
  val.lastIndex=lead[0].length;
  for(let y=0,p=0;y<h;y++)for(let u=0;u<units;u++){
    const m=val.exec(text),n=m?parseInt(m[1],16):-1;
    if(n<0||n>=2**bits||!m[2]&&(y!==h-1||u!==units-1))fail('XBM pixels do not match the declared dimensions.');
    for(let j=0;j<bits&&u*bits+j<w;j++,p+=4){data[p]=data[p+1]=data[p+2]=(n&(1<<j))?0:255;data[p+3]=255;}
  }
  const offset=val.lastIndex,tail=/\s*\}\s*;\s*$/y;tail.lastIndex=offset;
  if(!tail.test(text))fail('Expected exactly one complete XBM array.');
  return [w,h,data];
}
async function farbfeld(b){
  if(b.length<16||new TextDecoder().decode(b.subarray(0,8))!=='farbfeld')fail('Not a farbfeld image.');
  const d=new DataView(b.buffer,b.byteOffset,b.length),w=d.getUint32(8),h=d.getUint32(12);
  checkShape(w,h);
  if(b.length!==16+w*h*8)fail('Farbfeld pixels do not match the declared dimensions.');
  return rgbaPng(w,h,b.subarray(16),16);
}
async function rgbaPng(w,h,data,depth){
  // Bypass canvas so transparent RGB and full sample depth survive.
  const stride=w*4*(depth/8),rows=new Uint8Array((stride+1)*h);
  for(let y=0;y<h;y++)rows.set(data.subarray(y*stride,(y+1)*stride),1+y*(stride+1));
  const compressed=await new Response(new Blob([rows]).stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer();
  const table=new Uint32Array(256);
  for(let i=0;i<256;i++){
    let c=i;for(let j=0;j<8;j++)c=(c>>>1)^((c&1)?0xedb88320:0);table[i]=c;
  }
  function chunk(name,data){
    const x=new Uint8Array(12+data.length),v=new DataView(x.buffer);
    v.setUint32(0,data.length);
    for(let k=0;k<4;k++)x[k+4]=name.charCodeAt(k);
    x.set(data,8);
    let c=0xffffffff;
    for(let i=4;i<x.length-4;i++)c=table[(c^x[i])&255]^(c>>>8);
    v.setUint32(x.length-4,(c^0xffffffff)>>>0);
    return x;
  }
  const ihdr=new Uint8Array(13),p=new DataView(ihdr.buffer);p.setUint32(0,w);p.setUint32(4,h);ihdr[8]=depth;ihdr[9]=6;
  return new Blob([Uint8Array.of(137,80,78,71,13,10,26,10),chunk('IHDR',ihdr),chunk('IDAT',new Uint8Array(compressed)),chunk('IEND',new Uint8Array())],{type:'image/png'});
}
async function miff(b){
  const cut=b.subarray(0,65538).findIndex((v,i)=>v===58&&b[i+1]===26);
  if(cut<0||cut>65536)fail('MIFF header not found within 64 KB.');
  const head=new TextDecoder('iso-8859-1').decode(b.subarray(0,cut));
  const tok=/\s*(?:\{(?:\\[^]|[^}\\])*\}|([\w:.-]+)\s*=\s*(?:\{((?:\\[^]|[^}\\])*)\}|([^\s{}]+)))/y;
  const a=Object.create(null);let end=0,first=true;
  for(let m;(m=tok.exec(head));){
    end=tok.lastIndex;if(!m[1])continue;
    const k=m[1].toLowerCase(),v=(m[2]??m[3]).toLowerCase();
    if(first&&k!=='id'||a[k]!==undefined)fail('Invalid or repeated MIFF header field.');
    a[k]=v;first=false;
  }
  if(head.slice(end).trim()||a.id!=='imagemagick')fail('Expected an ImageMagick MIFF header.');
  if(Object.keys(a).some(k=>k.startsWith('profile')||k==='color-profile'||k==='montage')||a['number-meta-channels']&&a['number-meta-channels']!=='0')fail('MIFF profiles, montages and extra channels are not supported.');
  const fmt=a['quantum-format']??a['quantum:format'],depth=Number(a.depth??'8'),size=depth/8,cs=a.colorspace??'srgb',kind=a.class??'directclass',comp=a.compression??'none';
  const alpha=a['alpha-trait'],matte=a.matte;
  if(![8,16].includes(depth)||fmt&&!['unsigned','undefined'].includes(fmt)||a.endian&&!['msb','undefined'].includes(a.endian)||!['srgb','gray'].includes(cs)||!['directclass','pseudoclass'].includes(kind)||!['none','rle'].includes(comp)||alpha&&!['undefined','blend','copy'].includes(alpha)||matte&&!['true','false'].includes(matte))fail('MIFF supports 8- or 16-bit sRGB or gray with no compression or RLE.');
  if(a.version&&!['0','1.0'].includes(a.version))fail('Unsupported MIFF version.');
  const hasAlpha=alpha!==undefined?alpha!=='undefined':matte==='true',indexed=kind==='pseudoclass',gray=cs==='gray',rle=comp==='rle',w=Number(a.columns),h=Number(a.rows);
  if(alpha!==undefined&&matte!==undefined&&hasAlpha!==(matte==='true'))fail('Inconsistent MIFF alpha declarations.');
  checkShape(w,h);
  const colors=indexed?Number(a.colors??'0'):0;
  if(indexed&&(!Number.isInteger(colors)||colors<0||colors>2**depth))fail('Invalid MIFF palette size.');
  const palette=cut+2,packet=((indexed||gray?1:3)+Number(hasAlpha))*size+Number(rle),d=new DataView(b.buffer,b.byteOffset,b.length);
  let i=palette+colors*3*size;
  if(i>b.length||!rle&&b.length-i!==w*h*packet)fail('Expected one complete MIFF image.');
  const data=new Uint8Array(w*h*4*size),out=new DataView(data.buffer);
  const sample=(p)=>size===1?b[p]:d.getUint16(p),solid=2**depth-1;
  for(let p=0;p<data.length;){
    if(i+packet>b.length)fail('Incomplete MIFF pixels.');
    let r,g,z;let j=i;
    if(indexed){
      const index=sample(j);j+=size;
      if(index>=colors){if(colors!==0||index>255)fail('MIFF color index is outside the palette.');r=g=z=index*(depth===16?257:1);}
      else {const k=palette+index*size*3;r=sample(k);g=sample(k+size);z=sample(k+2*size);}
    }else{r=sample(j);j+=size;if(gray){g=z=r;}else{g=sample(j);z=sample(j+size);j+=2*size;}}
    const opacity=hasAlpha?sample(j):solid;
    let n=rle?b[i+packet-1]+1:1;i+=packet;
    if(p+n*4*size>data.length)fail('MIFF RLE exceeds image size.');
    while(n-->0){
      if(size===1){data[p++]=r;data[p++]=g;data[p++]=z;data[p++]=opacity;}
      else{out.setUint16(p,r);out.setUint16(p+2,g);out.setUint16(p+4,z);out.setUint16(p+6,opacity);p+=8;}
    }
  }
  if(i!==b.length)fail('Only a single MIFF image is supported.');
  return rgbaPng(w,h,data,depth);
}
function vicar(b){
  const ascii=new TextDecoder('iso-8859-1');
  function labelSize(p){
    const m=/^LBLSIZE\s*=\s*(\d{1,9})(?=\s|\x00)/.exec(ascii.decode(b.subarray(p,p+64)));
    const n=m?Number(m[1]):0;
    if(n<32||n>1024*1024||p+n>b.length)fail('Not a complete VICAR image label.');
    return n;
  }
  const len=labelSize(0),head=ascii.decode(b.subarray(0,len));
  const tok=/\s*([A-Z][A-Z0-9_]{0,64})\s*=\s*(?:'((?:''|[^'])*)'|(\((?:'(?:''|[^'])*'|[^()'])*\))|([^\s\x00()']+))/y;
  const a=Object.create(null);let pos=0,property=false;
  for(let m;(m=tok.exec(head));){
    const k=m[1];pos=tok.lastIndex;
    if(k==='PROPERTY'||k==='TASK'){property=true;break;}
    if(a[k]!==undefined)fail('Repeated VICAR system label field.');
    a[k]=m[2]??m[3]??m[4];
  }
  if(!property&&head.slice(pos).replace(/[\s\x00]/g,'').length)fail('Invalid VICAR system label.');
  const w=Number(a.NS),h=Number(a.NL),size=a.FORMAT==='BYTE'?1:a.FORMAT==='HALF'?2:0,rec=Number(a.RECSIZE),prefix=Number(a.NBB??'0'),skip=Number(a.NLB??'0'),order=a.INTFMT,after=a.EOL??'0';
  if(Number(a.NB)!==1||a.TYPE&&a.TYPE!=='IMAGE'||a.DIM&&a.DIM!=='3'||a.ORG&&a.ORG!=='BSQ'||a.COMPRESS&&a.COMPRESS!=='NONE'||!size||size===2&&!['HIGH','LOW'].includes(order)||!['0','1'].includes(after))fail('VICAR preview supports uncompressed single-band BYTE or HALF BSQ images.');
  for(const [k,v] of [['N1',w],['N2',h],['N3',1]])if(a[k]!==undefined&&Number(a[k])!==v)fail('VICAR axis lengths are inconsistent.');
  checkShape(w,h);
  if(![rec,prefix,skip].every(n=>Number.isSafeInteger(n)&&n>=0&&n<=b.length)||rec<prefix+w*size||len%rec!==0)fail('Invalid VICAR record layout.');
  const start=len+skip*rec,end=start+h*rec;
  if(end>b.length||end+(after==='1'?labelSize(end):0)!==b.length)fail('VICAR pixel records are incomplete or have trailing data.');
  const d=new DataView(b.buffer,b.byteOffset,b.length),little=order==='LOW',data=shape(w,h);
  function sample(y,x){const p=start+y*rec+prefix+x*size;return size===1?b[p]:d.getInt16(p,little);}
  let min=0,max=255;
  if(size===2){min=32767;max=-32768;for(let y=0;y<h;y++)for(let x=0;x<w;x++){const k=sample(y,x);if(k<min)min=k;if(k>max)max=k;}}
  for(let y=0,p=0;y<h;y++)for(let x=0;x<w;x++,p+=4){const v=max===min?0:Math.round((sample(y,x)-min)*255/(max-min));data[p]=data[p+1]=data[p+2]=v;data[p+3]=255;}
  return [w,h,data];
}
function gimpRaster(b,ext){
  const d=new DataView(b.buffer,b.byteOffset,b.length),utf=new TextDecoder('utf-8',{fatal:true});
  function piece(p,pat){
    if(p+20>b.length)fail('Incomplete GIMP resource header.');
    const s=d.getUint32(p),v=d.getUint32(p+4),w=d.getUint32(p+8),h=d.getUint32(p+12),n=d.getUint32(p+16),min=pat?24:v===1?20:28;
    if(p+min>b.length||s<=min||s>min+65536||p+s>b.length||b[p+s-1]!==0)fail('Invalid GIMP resource header size or name.');
    if(pat?(v!==1||n<1||n>4||d.getUint32(p+20)!==0x47504154):(![1,2].includes(v)||![1,4].includes(n)||v===2&&d.getUint32(p+20)!==0x47494d50))fail('Unsupported GIMP brush or pattern encoding.');
    checkShape(w,h);
    const start=p+s,end=start+w*h*n;if(end>b.length)fail('Incomplete GIMP pixels.');
    return {w,h,n,start,end,pat};
  }
  function paint(r,a,w,x,y){
    const {w:sw,h,n,pat,start}=r;let i=start;
    for(let j=0;j<h;j++)for(let k=0,p=((y+j)*w+x)*4;k<sw;k++,i+=n,p+=4){
      if(n>=3){a[p]=b[i];a[p+1]=b[i+1];a[p+2]=b[i+2];a[p+3]=n===4?b[i+3]:255;}
      else if(pat){a[p]=a[p+1]=a[p+2]=b[i];a[p+3]=n===2?b[i+1]:255;}
      else a[p+3]=b[i]; // GIMP stores grayscale brush samples as paint opacity.
    }
  }
  if(ext!=='gih'){
    const r=piece(0,ext==='pat');if(r.end!==b.length)fail('Expected exactly one GIMP brush or pattern.');
    const data=shape(r.w,r.h);paint(r,data,r.w,0,0);return rgbaPng(r.w,r.h,data,8);
  }
  let pos=0;
  function line(){
    let end=pos;while(end<b.length&&end-pos<=4096&&b[end]!==10)end++;
    if(end>=b.length||end-pos>4096)fail('Incomplete GIMP brush pipe header.');
    const v=utf.decode(b.subarray(pos,end));pos=end+1;return v.trim();
  }
  const name=line(),spec=line(),m=/^(\d{1,3})(?:\s|$)/.exec(spec),count=m?Number(m[1]):0;
  if(!name||count<1||count>128)fail('GIMP brush pipe previews support 1 to 128 brushes.');
  let cellW=0,cellH=0;const brushes=[];
  for(let i=0;i<count;i++){
    const r=piece(pos,false);brushes.push(r);cellW=Math.max(cellW,r.w);cellH=Math.max(cellH,r.h);pos=r.end;
  }
  if(pos!==b.length)fail('Extra data after the declared GIMP pipe brushes.');
  const cols=Math.ceil(Math.sqrt(count)),rows=Math.ceil(count/cols),gap=4;
  const w=cols*cellW+(cols-1)*gap,h=rows*cellH+(rows-1)*gap,data=shape(w,h);
  brushes.forEach((r,i)=>paint(r,data,w,(i%cols)*(cellW+gap)+Math.floor((cellW-r.w)/2),Math.floor(i/cols)*(cellH+gap)+Math.floor((cellH-r.h)/2)));
  return rgbaPng(w,h,data,8);
}
self.onmessage=async ev=>{
  try{
    const {buffer,ext}=ev.data,b=new Uint8Array(buffer);
    if(!b.length||b.length>MAX)fail('Bitmap files are limited to 32 MB.');
    if(['gbr','gih','pat'].includes(ext)){self.postMessage({blob:await gimpRaster(b,ext)});return;}
    if(ext==='miff'){self.postMessage({blob:await miff(b)});return;}
    if(ext==='ff'){self.postMessage({blob:await farbfeld(b)});return;}
    const x11=ext==='xpm'||ext==='xwd';
    if(x11){await import('./x11-bitmap-reader.js?v=1');if(ext==='xpm')await import('./x11-colors.js?v=1');}
    const reader=x11?v=>self.X11Bitmap(ext,v,shape,fail):ext==='pam'?pam:ext==='wbmp'?wbmp:ext==='dib'?dib:ext==='sgi'?sgi:ext==='ras'?sun:ext==='xbm'?xbm:ext==='vic'?vicar:null;
    if(!reader)fail();
    const [w,h,data]=reader(b),canvas=new OffscreenCanvas(w,h),ctx=canvas.getContext('2d');
    ctx.putImageData(new ImageData(data,w,h),0,0);
    self.postMessage({blob:await canvas.convertToBlob({type:'image/png'})});
  }catch(e){self.postMessage({error:e instanceof Error?e.message.slice(0,200):'Unsupported bitmap.'});}
};
