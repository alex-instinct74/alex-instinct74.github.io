(()=>{
  'use strict';
  const sizes={__proto__:null,icp4:16,icp5:32,icp6:64,ic04:16,ic05:32,ic06:64,ic07:128,ic08:256,ic09:512,ic10:1024,ic11:32,ic12:64,ic13:256,ic14:512};
  const four=(b,p)=>String.fromCharCode(...b.subarray(p,p+4));
  function pngSize(b){
    if(b.length<45)return null;const d=new DataView(b.buffer,b.byteOffset,b.byteLength);
    if(d.getUint32(0)!==0x89504e47||d.getUint32(4)!==0x0d0a1a0a||d.getUint32(8)!==13||d.getUint32(12)!==0x49484452)return null;
    return [d.getUint32(16),d.getUint32(20)];
  }
  function icns(b){
    const d=new DataView(b.buffer,b.byteOffset,b.byteLength);
    if(b.length<8||four(b,0)!=='icns'||d.getUint32(4)!==b.length)throw Error('Not a complete ICNS icon file.');
    let best=null;
    for(let p=8;p<b.length;){
      if(p+8>b.length)throw Error('Incomplete ICNS icon element.');
      const tag=four(b,p), n=d.getUint32(p+4);if(n<8||n>b.length-p)throw Error('Incomplete ICNS icon element.');
      const side=sizes[tag];
      if(side&&(!best||side>best.width)){
        const buf=b.subarray(p+8,p+n), wh=pngSize(buf);
        if(wh&&wh[0]===side&&wh[1]===side)best={blob:new Blob([buf],{type:'image/png'}),width:side,height:side};
      }
      p+=n;
    }
    if(!best)throw Error('This ICNS file has no supported embedded PNG icon. Older bitmap or JPEG 2000 elements are not read.');
    return best;
  }
  function frameIcon(b){
    const d=new DataView(b.buffer,b.byteOffset,b.byteLength);
    if(b.length<22||d.getUint16(0,true)!==0||![1,2].includes(d.getUint16(2,true)))throw Error('This ANI frame does not contain an icon or cursor.');
    const count=d.getUint16(4,true);if(count<1||count>64||6+16*count>b.length)throw Error('Invalid ANI icon frame directory.');
    let best=null;
    for(let i=0;i<count;i++){
      const p=6+16*i,w=d.getUint8(p)||256,h=d.getUint8(p+1)||256, n=d.getUint32(p+8,true), at=d.getUint32(p+12,true);
      if(!n||at<6+16*count||at+n>b.length)throw Error('Incomplete ANI icon frame.');
      const data=b.subarray(at,at+n), wh=pngSize(data);
      if(wh){if(wh[0]!==w||wh[1]!==h)continue;}
      else{
        if(n<40)continue;const c=new DataView(b.buffer,b.byteOffset+at,n),sz=c.getUint32(0,true), bw=c.getInt32(4,true),bh=c.getInt32(8,true);
        if(![40,108,124].includes(sz)||n<sz||bw!==w||bh!==2*h||c.getUint16(12,true)!==1||![1,4,8,16,24,32].includes(c.getUint16(14,true)))continue;
      }
      if(!best||w*h>best.width*best.height)best={width:w,height:h,data,wh,p};
    }
    if(!best)throw Error('No supported icon size was found in the first ANI frame.');
    const {data,width,height,p,wh}=best;
    if(wh)return {blob:new Blob([data],{type:'image/png'}),width,height};
    const h=new Uint8Array(22), z=new DataView(h.buffer);
    z.setUint16(2,1,true);z.setUint16(4,1,true);h.set(b.subarray(p,p+4),6);z.setUint16(10,1,true);
    z.setUint16(12,new DataView(data.buffer,data.byteOffset,data.byteLength).getUint16(14,true),true);
    z.setUint32(14,data.length,true);z.setUint32(18,22,true);
    return {blob:new Blob([h,data],{type:'image/x-icon'}),width,height};
  }
  function ani(b){
    const d=new DataView(b.buffer,b.byteOffset,b.byteLength), bad=()=>Error('Not a complete supported ANI cursor file.');
    if(b.length<12||four(b,0)!=='RIFF'||four(b,8)!=='ACON'||![b.length-8,b.length].includes(d.getUint32(4,true)))throw bad();
    const frames=[];let header,seq;
    function chunks(begin,end,read){
      for(let p=begin;p<end;){if(end-p<8)throw bad();const tag=four(b,p), n=d.getUint32(p+4,true), at=p+8;
        if(at+n+(n&1)>end)throw bad();read(tag,at,n);p=at+n+(n&1);}
    }
    chunks(12,b.length,(tag,p,n)=>{
      if(tag==='anih'){if(header||n<36||d.getUint32(p,true)!==36)throw bad();header=[d.getUint32(p+4,true),d.getUint32(p+8,true),d.getUint32(p+32,true)];}
      if(tag==='seq '){if(seq||!n||n%4)throw bad();seq=[p,n];}
      if(tag==='LIST'&&n>=4&&four(b,p)==='fram')chunks(p+4,p+n,(t,i,s)=>{if(t==='icon'){if(frames.length>=1024)throw bad();frames.push(b.subarray(i,i+s));}});
    });
    if(!header||(header[2]&1)!==1||!header[0]||!header[1]||header[0]!==frames.length||header[1]>10000)throw bad();
    const ordered=!!(header[2]&2);
    if(ordered&&(!seq||seq[1]!==4*header[1]))throw bad();
    const first=ordered?d.getUint32(seq[0],true):0;
    if(first>=frames.length)throw bad();return frameIcon(frames[first]);
  }
  window.ConvertIconPack=async function(file,ext){
    if(file.size>16*1024*1024)throw Error('Icon files are limited to 16 MB.');
    const bytes=new Uint8Array(await file.arrayBuffer()), {blob,width,height}=ext==='icns'?icns(bytes):ani(bytes);
    let im;try{im=await createImageBitmap(blob);}catch{throw Error('The browser could not decode this icon image.');}
    try{
      if(im.width!==width||im.height!==height)throw Error('The icon dimensions do not match its directory entry.');
      const c=document.createElement('canvas');c.width=width;c.height=height;c.getContext('2d').drawImage(im,0,0);return c;
    }finally{im.close();}
  };
})();
