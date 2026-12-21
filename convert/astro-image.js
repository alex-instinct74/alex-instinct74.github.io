(()=>{
  'use strict';
  const keys=new Set(['SIMPLE','BITPIX','NAXIS','NAXIS1','NAXIS2','GROUPS','BSCALE','BZERO','BLANK','PCOUNT','GCOUNT']);
  function header(bytes){
    const ascii=new TextDecoder('utf-8',{fatal:true}), vals=new Map();let p=0, end=false;
    for(;p+80<=bytes.length&&p<2880*256;p+=80){
      const b=bytes.subarray(p,p+80);
      if(b.some(x=>x<32||x>126))throw Error('A FITS header record is not ASCII.');
      const card=ascii.decode(b), key=card.slice(0,8).trim();
      if(p===0&&(key!=='SIMPLE'||card.slice(8,10)!=='= '))throw Error('Not a primary FITS file.');
      if(key==='END'){if(card.slice(8).trim())throw Error('Invalid FITS header end marker.');end=true;break;}
      if(!keys.has(key))continue;
      if(vals.has(key)||card.slice(8,10)!=='= ')throw Error('Missing or repeated required FITS header value.');
      vals.set(key,card.slice(10).split('/')[0].trim());
    }
    if(!end)throw Error('No complete FITS header found.');
    const offset=Math.ceil((p+80)/2880)*2880;
    if(offset>bytes.length||bytes.subarray(p+80,offset).some(x=>x!==32))throw Error('Invalid FITS header padding.');
    return {vals,offset};
  }
  function integer(vals,k,fallback){
    const s=vals.get(k);if(s===undefined&&fallback!==undefined)return fallback;
    if(!/^[+-]?\d+$/.test(s)||!Number.isSafeInteger(Number(s)))throw Error('Invalid FITS '+k+' value.');
    return Number(s);
  }
  function float(vals,k,fallback){
    const s=vals.get(k);if(s===undefined)return fallback;
    if(!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[dDeE][+-]?\d+)?$/.test(s))throw Error('Invalid FITS '+k+' value.');
    const v=Number(s.replace(/[dD]/,'e'));if(!Number.isFinite(v))throw Error('Invalid FITS '+k+' value.');return v;
  }
  window.ConvertFitsImage=async function(file){
    if(file.size>64*1024*1024)throw Error('FITS images are limited to 64 MB.');
    const ab=await file.arrayBuffer(), bytes=new Uint8Array(ab), {vals,offset}=header(bytes);
    if(vals.get('SIMPLE')!=='T'||(vals.has('GROUPS')&&vals.get('GROUPS')!=='F')||integer(vals,'NAXIS')!==2||integer(vals,'PCOUNT',0)!==0||integer(vals,'GCOUNT',1)!==1)
      throw Error('Only uncompressed, two-dimensional primary FITS images are supported.');
    const w=integer(vals,'NAXIS1'),h=integer(vals,'NAXIS2'), bit=integer(vals,'BITPIX'), total=w*h;
    if(w<1||h<1||w>8192||h>8192||total>12000000)throw Error('FITS previews are limited to 12 megapixels and 8192 pixels per side.');
    if(![8,16,32,-32,-64].includes(bit))throw Error('This FITS sample precision is unsupported.');
    const step=Math.abs(bit)/8;
    if(offset+total*step>ab.byteLength)throw Error('The FITS image data is incomplete.');
    const scale=float(vals,'BSCALE',1);float(vals,'BZERO',0);
    const blank=bit>0&&vals.has('BLANK')?integer(vals,'BLANK'):null;
    const d=new DataView(ab,offset,total*step);
    const sample=bit===8?i=>d.getUint8(i):bit===16?i=>d.getInt16(2*i):bit===32?i=>d.getInt32(4*i):bit===-32?i=>d.getFloat32(4*i):i=>d.getFloat64(8*i);
    let min=Infinity,max=-Infinity;
    for(let i=0;i<total;i++){const v=sample(i);if(v===blank||!Number.isFinite(v))continue;if(v<min)min=v;if(v>max)max=v;}
    if(!Number.isFinite(min))throw Error('This FITS image has no finite pixels.');
    const canvas=document.createElement('canvas');canvas.width=w;canvas.height=h;
    const ctx=canvas.getContext('2d'), im=ctx.createImageData(w,h), rgba=im.data;
    const range=max-min;
    for(let y=0;y<h;y++)for(let x=0;x<w;x++){
      const v=sample((h-y-1)*w+x), at=4*(y*w+x);let g=0;
      if(v!==blank&&Number.isFinite(v)){
        if(!range||!scale)g=128;
        else {const n=scale<0?max-v:v-min;const half=scale<0?max/2-v/2:v/2-min/2;g=Math.round(255*(Number.isFinite(range)?n/range:half/(max/2-min/2)));}
      }
      rgba[at]=rgba[at+1]=rgba[at+2]=g;rgba[at+3]=255;
    }
    ctx.putImageData(im,0,0);return canvas;
  };
  function filmBudget(w,h){
    if(!w||!h||w>8192||h>8192||w*h>12000000)throw Error('Film frame previews are limited to 12 megapixels and 8192 pixels per side.');
  }
  function dpxFrame(d){
    const magic=d.getUint32(0), le=magic===0x58504453;
    if(!le&&magic!==0x53445058)throw Error('Not a DPX frame.');
    const u16=o=>d.getUint16(o,le), u32=o=>d.getUint32(o,le);
    if(u32(660)!==0xffffffff)throw Error('Protected DPX frames are unsupported.');
    const global=u32(4), off=u32(808),w=u32(772),h=u32(776),orient=u16(768),elements=u16(770),desc=d.getUint8(800),bit=d.getUint8(803),pack=u16(804), enc=u16(806);
    filmBudget(w,h);
    if(global<1664||global>=d.byteLength||off!==global||orient!==0||elements!==1||enc||u32(780)!==0)throw Error('Only unsigned, uncompressed, top-left single-element DPX frames are supported.');
    const k=desc===50?3:desc===51?4:desc===6?1:0;
    if(!k||![8,10,16].includes(bit)||(bit===10&&(k!==3||![1,2].includes(pack)))||(bit!==10&&pack!==0))
      throw Error('Unsupported DPX sample layout. Use 8/16-bit RGB, RGBA or grayscale, or packed 10-bit RGB.');
    const rowBytes=bit===10?w*4:w*k*(bit/8), footer=u32(816)===0xffffffff?0:u32(816);
    let gap=u32(812)===0xffffffff?0:u32(812);
    const remain=d.byteLength-off-footer, align=(rowBytes+3)&~3;
    if(remain<rowBytes*h)throw Error('The film frame pixel data is incomplete.');
    if(!gap&&rowBytes!==align&&remain===align*h){
      // Some encoders fill 32-bit row boundaries without writing a line-padding value.
      for(let y=0;y<h;y++)for(let p=rowBytes;p<align;p++)if(d.getUint8(off+y*align+p)!==0)throw Error('This DPX frame has an ambiguous line layout.');
      gap=align-rowBytes;
    }
    if(remain!==(rowBytes+gap)*h)throw Error('The DPX frame length does not match its declared row layout.');
    return {w,h,stride:rowBytes+gap,rowBytes,off,k,bit,shift:pack===2?20:22,le};
  }
  function cineonFrame(d){
    const magic=d.getUint32(0), le=magic===0xd75f2a80;
    if(!le&&magic!==0x802a5fd7)throw Error('Not a Cineon frame.');
    const u32=o=>d.getUint32(o,le),off=u32(4),w=u32(200),h=u32(204),k=d.getUint8(193);
    filmBudget(w,h);
    if(off<1024||off>=d.byteLength||d.getUint8(192)!==0||k!==3||d.getUint8(680)!==0||![5,0x85].includes(d.getUint8(681))||d.getUint8(682)!==0||d.getUint8(683)!==0)
      throw Error('Only unsigned, interleaved 10-bit RGB Cineon frames in normal scan order are supported.');
    const codes=[];for(const p of [196,224,252]){
      if(d.getUint8(p)!==0||d.getUint8(p+2)!==10||u32(p+4)!==w||u32(p+8)!==h)throw Error('The Cineon channels do not share a supported RGB layout.');
      codes.push(d.getUint8(p+1));
    }
    if(!['1,2,3','4,5,6','0,0,0'].includes(codes.join(',')))throw Error('The Cineon channel order is unsupported.');
    return {w,h,stride:w*4+u32(684),rowBytes:w*4,off,k,bit:10,shift:22,le};
  }
  window.ConvertFilmFrame=async function(file,ext){
    if(file.size>64*1024*1024||file.size<1664)throw Error('Film frames must be complete and no larger than 64 MB.');
    const d=new DataView(await file.arrayBuffer()), f=ext==='dpx'?dpxFrame(d):cineonFrame(d);
    const {w,h,stride,rowBytes,off,k,bit,shift,le}=f;
    if(stride-rowBytes>1024*1024||off+(h-1)*stride+rowBytes>d.byteLength)throw Error('The film frame pixel data is incomplete or uses unsupported line padding.');
    const c=document.createElement('canvas');c.width=w;c.height=h;const g=c.getContext('2d'), im=g.createImageData(w,h), dst=im.data;
    const pixel=bit===10?4:k*(bit/8), shift8=bit===16?1:0;
    for(let y=0;y<h;y++)for(let x=0;x<w;x++){
      const p=off+y*stride+x*pixel,i=(y*w+x)*4;
      if(bit===10){const v=d.getUint32(p,le);for(let j=0;j<3;j++)dst[i+j]=Math.round(((v>>>(shift-10*j))&1023)*255/1023);dst[i+3]=255;}
      else{
        const v=j=>bit===16?Math.round(d.getUint16(p+(j<<shift8),le)/257):d.getUint8(p+j);
        if(k===1)dst[i]=dst[i+1]=dst[i+2]=v(0);else {dst[i]=v(0);dst[i+1]=v(1);dst[i+2]=v(2);}
        dst[i+3]=k===4?v(3):255;
      }
    }
    g.putImageData(im,0,0);return c;
  };
  const fields=new Set(['ncols','nrows','xllcorner','yllcorner','xllcenter','yllcenter','cellsize','nodata_value']);
  const number=/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i;
  function rasterNumber(s){const x=Number(s);if(!number.test(s)||!Number.isFinite(x))throw Error('The ASCII grid contains an invalid number.');return x;}
  function esriGrid(ab){
    let s;try{s=new TextDecoder('utf-8',{fatal:true}).decode(ab);}catch{throw Error('The ASCII grid is not readable text.');}
    const tokens=s.matchAll(/\S+/g), take=()=>tokens.next().value?.[0];
    const h=new Map();let first;
    for(;;){
      const k=take();if(k===undefined)break;
      const key=k.toLowerCase();if(!fields.has(key)){first=k;break;}
      const v=take();if(v===undefined||h.has(key))throw Error('The ASCII grid has a missing or repeated header value.');
      h.set(key,v);
    }
    if(!['ncols','nrows','cellsize'].every(k=>h.has(k)))throw Error('Not a supported Esri ASCII grid.');
    const origin=[h.has('xllcorner')&&h.has('yllcorner'),h.has('xllcenter')&&h.has('yllcenter')];
    if(origin[0]===origin[1]||['xllcorner','yllcorner','xllcenter','yllcenter'].filter(k=>h.has(k)).length!==2)
      throw Error('This ASCII grid needs matching center or corner origin fields.');
    const w=rasterNumber(h.get('ncols')), ht=rasterNumber(h.get('nrows')), tot=w*ht;
    if(!Number.isInteger(w)||!Number.isInteger(ht)||w<1||ht<1||w>8192||ht>8192||tot>8000000||rasterNumber(h.get('cellsize'))<=0)
      throw Error('ASCII grid dimensions or cell size are unsupported. The preview limit is 8 megapixels.');
    rasterNumber(h.get(origin[0]?'xllcorner':'xllcenter'));rasterNumber(h.get(origin[0]?'yllcorner':'yllcenter'));
    const rawNo=h.get('nodata_value')??'-9999', nan=/^nan$/i.test(rawNo), no=nan?NaN:rasterNumber(rawNo);
    const data=new Float64Array(tot);
    for(let i=0;i<tot;i++){
      const token=i?take():first;if(token===undefined)throw Error('The ASCII grid does not contain all declared cells.');
      const v=nan&&/^nan$/i.test(token)?NaN:rasterNumber(token);data[i]=v===no?NaN:v;
    }
    if(take()!==undefined)throw Error('The ASCII grid has more cells than its header declares.');
    return {w,h:ht,sample:i=>data[i]};
  }
  function hgtGrid(ab){
    const side=ab.byteLength===2*1201*1201?1201:ab.byteLength===2*3601*3601?3601:0;
    if(!side)throw Error('An HGT tile must be a complete 1201×1201 or 3601×3601 elevation grid.');
    const d=new DataView(ab);return {w:side,h:side,sample:i=>{const v=d.getInt16(2*i);return v===-32768?NaN:v;}};
  }
  window.ConvertElevation=async function(file,ext){
    if(file.size>32*1024*1024)throw Error('Elevation grids are limited to 32 MB.');
    const ab=await file.arrayBuffer(), {w,h,sample}=ext==='hgt'?hgtGrid(ab):esriGrid(ab);
    let min=Infinity,max=-Infinity;for(let i=0;i<w*h;i++){const v=sample(i);if(!Number.isFinite(v))continue;if(v<min)min=v;if(v>max)max=v;}
    if(!Number.isFinite(min))throw Error('The elevation grid has no valid raster cells.');
    const range=max-min,c=document.createElement('canvas');c.width=w;c.height=h;
    const g=c.getContext('2d'),im=g.createImageData(w,h),p=im.data;
    for(let i=0;i<w*h;i++){
      const v=sample(i);if(!Number.isFinite(v))continue;
      const x=range===0?128:Math.round(255*(Number.isFinite(range)?(v-min)/range:(v/2-min/2)/(max/2-min/2)));
      const at=4*i;p[at]=p[at+1]=p[at+2]=x;p[at+3]=255;
    }
    g.putImageData(im,0,0);return c;
  };
})();
