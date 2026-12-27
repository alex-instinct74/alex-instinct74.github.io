// Older picture files to PNG: Amiga Workbench icons (.info), Utah .rle, Dr. Halo .cut, Atari ST Doodle .doo
(function(){
  const bad=m=>{throw Error(m||'This picture file is damaged or cut off.');};
  const be16=(b,o)=>b[o]<<8|b[o+1],be32=(b,o)=>(b[o]<<24|b[o+1]<<16|b[o+2]<<8|b[o+3])>>>0,le16=(b,o)=>b[o]|b[o+1]<<8;
  const img=(w,h)=>{if(!(w>0&&h>0&&w<=8192&&h<=8192&&w*h<=1<<25))bad();return {w,h,px:new Uint8ClampedArray(w*h*4)};};
  const set=(p,i,r,g,b,a)=>{p[i*4]=r;p[i*4+1]=g;p[i*4+2]=b;p[i*4+3]=a;};
  function doo(b){
    if(b.length!==32000)bad('An Atari ST Doodle .doo picture is exactly 32,000 bytes; this file is something else.');
    const out=img(640,400);
    for(let i=0;i<256000;i++){const v=b[i>>3]&(128>>(i&7))?0:255;set(out.px,i,v,v,v,255);}
    return out;
  }
  function cut(b){
    const w=le16(b,0),h=le16(b,2),out=img(w,h);let p=6,max=0;const pix=new Uint8Array(w*h);
    for(let y=0;y<h;y++){
      if(p+2>b.length)bad();const end=p+2+le16(b,p);p+=2;if(end>b.length)bad();
      let x=0;
      while(p<end){
        const c=b[p++];if(!c)break;const n=c&127;
        for(let k=0;k<n;k++){const v=c&128?b[p]:b[p+k];if(x<w){pix[y*w+x]=v;if(v>max)max=v;}x++;}
        p+=c&128?1:n;
      }
      p=end;
    }
    // the colors live in a separate .pal file, so the picture is shown as shades of grey
    for(let i=0;i<w*h;i++){const v=max?Math.round(pix[i]*255/max):0;set(out.px,i,v,v,v,255);}
    return out;
  }
  function rle(b){
    if(le16(b,0)!==0xcc52)bad('This is not a Utah Raster Toolkit .rle image.');
    const x0=le16(b,2),w=le16(b,6),h=le16(b,8),flags=b[10],nc=b[11],bits=b[12],ncmap=b[13],cmlen=1<<b[14];
    if(bits!==8||![1,3].includes(nc)||ncmap>3||b[14]>8)bad('This kind of Utah .rle image is not supported.');
    const out=img(w,h),alpha=flags&4;let p=15,bg=null;
    if(flags&2)p+=1;else{bg=b.subarray(p,p+nc);p+=nc;if(!(nc&1))p++;}
    let map=null;
    if(ncmap){map=[];for(let c=0;c<ncmap;c++){const t=[];for(let i=0;i<cmlen;i++,p+=2)t.push(b[p+1]);map.push(t);}}
    if(flags&8){const n=le16(b,p);p+=2+n+(n&1);}
    const planes=Array.from({length:nc},(_,c)=>new Uint8Array(w*h).fill(bg?bg[c]:0)),a=alpha?new Uint8Array(w*h):null;
    let x=0,y=0,ch=planes[0];
    const put=v=>{if(ch&&x<w&&y<h)ch[(h-1-y)*w+x]=v;x++;};
    while(p+2<=b.length){
      const op=b[p]&63,long=b[p]&64;let arg=b[p+1];p+=2;
      if(long){arg=le16(b,p);p+=2;}
      if(op===7)break;
      if(op===1){y+=arg;x=0;}
      else if(op===2){const c=long?arg&255:arg;ch=c===255?a:planes[c];x=0;}
      else if(op===3)x+=arg;
      else if(op===5){const n=arg+1;if(p+n>b.length)bad();for(let i=0;i<n;i++)put(b[p+i]);p+=n+(n&1);}
      else if(op===6){const n=Math.min(arg+1,w);for(let i=0;i<n;i++)put(b[p]);p+=2;}
      else bad();
    }
    for(let i=0;i<w*h;i++){
      const c=nc===3?[0,1,2].map(k=>{const v=planes[k][i];return map?map[ncmap===1?0:k][v%cmlen]:v;}):(()=>{const v=planes[0][i];return map?(ncmap===1?[map[0][v%cmlen],map[0][v%cmlen],map[0][v%cmlen]]:[0,1,2].map(k=>map[k][v%cmlen])):[v,v,v];})();
      set(out.px,i,c[0],c[1],c[2],a?a[i]:255);
    }
    return out;
  }
  // MSB-first bit reader
  const reader=data=>{let at=0;return n=>{let v=0;for(let i=0;i<n;i++,at++){if(at>>3>=data.length)bad();v=v*2+(data[at>>3]>>(7-(at&7))&1);}return v;};};
  function glow(b,p){
    let face=null,first=null;const end=Math.min(b.length,p+8+be32(b,p+4));
    for(let q=p+12;q+8<=end;){
      const id=String.fromCharCode(...b.subarray(q,q+4)),n=be32(b,q+4),d=b.subarray(q+8,q+8+n);
      if(id==='FACE')face=d;if(id==='IMAG'&&!first)first=d;q+=8+n+(n&1);
    }
    if(!face||!first)return null;
    const w=face[0]+1,h=face[1]+1,out=img(w,h),d=first;
    const clear=d[2]&1?d[0]:-1,colors=d[1]+1,depth=d[5],ilen=be16(d,6)+1,plen=be16(d,8)+1;
    if(!(d[2]&2)||depth<1||depth>8)bad('This icon has no palette of its own.');
    const unpack=(data,packed,bits,count)=>{
      const read=reader(data),r=[];
      while(r.length<count){
        if(!packed){r.push(read(bits));continue;}
        const c=read(8);
        if(c<128)for(let i=0;i<=c;i++)r.push(read(bits));else if(c>128){const v=read(bits);for(let i=c;i<257;i++)r.push(v);}
      }
      return r;
    };
    const px=unpack(d.subarray(10,10+ilen),d[3]===1,d[3]===1?depth:8,w*h),pal=unpack(d.subarray(10+ilen,10+ilen+plen),d[4]===1,8,colors*3);
    for(let i=0;i<w*h;i++){const k=px[i];set(out.px,i,pal[k*3]||0,pal[k*3+1]||0,pal[k*3+2]||0,k===clear?0:255);}
    return out;
  }
  function newIcon(lines){
    const first=lines[0];if(!first||first.length<9)return null;
    const clear=first[4]==='B',w=first.charCodeAt(5)-33,h=first.charCodeAt(6)-33,n=(first.charCodeAt(7)-33<<6)+first.charCodeAt(8)-33;
    if(n<1||n>256)return null;
    const out=img(w,h);
    // each tooltype line holds 7-bit groups; bits left over at the end of a line are dropped
    const decode=(s,from,size,into,max)=>{
      let acc=0,have=0;const push=(v,k)=>{for(let i=k-1;i>=0;i--){acc=acc*2+(v>>i&1);if(++have===size){if(into.length<max)into.push(acc);acc=0;have=0;}}};
      for(let i=from;i<s.length;i++){
        const c=s.charCodeAt(i);
        if(c>=0xd1){for(let k=c-0xd0;k>0;k--)push(0,7);}
        else if(c>=0xa1)push(c-0x51,7);
        else if(c>=0x20)push(c-0x20,7);
      }
    };
    const pal=[],px=[];let i=0;
    for(;i<lines.length&&pal.length<n*3;i++)decode(lines[i],i?4:9,8,pal,n*3);
    const size=Math.max(1,Math.ceil(Math.log2(n)));
    for(;i<lines.length&&px.length<w*h;i++)decode(lines[i],4,size,px,w*h);
    if(pal.length<n*3||px.length<w*h)bad();
    for(let k=0;k<w*h;k++){const c=px[k];set(out.px,k,pal[c*3],pal[c*3+1],pal[c*3+2],clear&&c===0?0:255);}
    return out;
  }
  function info(b){
    if(b.length<98||be16(b,0)!==0xe310)bad('This is not an Amiga Workbench icon (.info). Other .info files are different formats.');
    for(let p=78;p+12<b.length;p++)if(be32(b,p)===0x464f524d&&be32(b,p+8)===0x49434f4e){const r=glow(b,p);if(r)return r;break;}
    let p=78+(be32(b,66)?56:0);
    const image=()=>{
      if(p+20>b.length)bad();
      const w=be16(b,p+4),h=be16(b,p+6),depth=be16(b,p+8),stride=(w+15>>4)*2,at=p+20;
      if(depth<1||depth>8||at+stride*h*depth>b.length)bad();
      p=at+stride*h*depth;
      return {w,h,depth,stride,at};
    };
    const main=image();if(be32(b,26))image();
    const text=()=>{const n=be32(b,p);if(n>b.length-p-4)bad();const s=new TextDecoder('latin1').decode(b.subarray(p+4,p+4+n)).replace(/\0.*$/,'');p+=4+n;return s;};
    const lines=[];
    try{
      if(be32(b,50))text();
      if(be32(b,54)){const n=be32(b,p)/4-1;p+=4;for(let i=0;i<n&&i<2000;i++){const s=text();if(s.startsWith('IM1='))lines.push(s);}}
    }catch(e){lines.length=0;}
    const fancy=newIcon(lines);if(fancy)return fancy;
    // classic planar icon in the Workbench 2 colors, with the background color left see-through
    const PAL=[[170,170,170],[0,0,0],[255,255,255],[102,136,187],[238,68,68],[85,221,85],[0,68,221],[238,153,0]];
    const out=img(main.w,main.h);
    for(let y=0;y<main.h;y++)for(let x=0;x<main.w;x++){
      let k=0;for(let d=0;d<main.depth;d++)k|=(b[main.at+(d*main.h+y)*main.stride+(x>>3)]>>(7-(x&7))&1)<<d;
      const c=PAL[k&7];set(out.px,y*main.w+x,c[0],c[1],c[2],k?255:0);
    }
    return out;
  }
  const KIND={info,rle,cut,doo};
  window.ConvertOldPicture=async(file,ext)=>{
    if(file.size>32<<20)bad('These pictures are limited to 32 MB.');
    const r=KIND[ext](new Uint8Array(await file.arrayBuffer()));
    const c=document.createElement('canvas');c.width=r.w;c.height=r.h;
    c.getContext('2d').putImageData(new ImageData(r.px,r.w,r.h),0,0);
    return new Promise((ok,no)=>c.toBlob(x=>x?ok(x):no(Error('The picture could not be saved.')),'image/png'));
  };
})();
