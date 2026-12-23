// Blizzard textures (.blp, Warcraft III and World of Warcraft): the full-size image as PNG, read on this device
(function(){
  const LIMIT=100*1024*1024;
  const bad=m=>{throw Error(m||'This texture file is damaged or cut off.');};
  window.ConvertBlp=async function(file){
    if(file.size>LIMIT)bad('This texture is too large to read here.');
    const u8=new Uint8Array(await file.arrayBuffer()),v=new DataView(u8.buffer);
    const magic=String.fromCharCode(...u8.subarray(0,4));
    if(u8.length<148||(magic!=='BLP1'&&magic!=='BLP2'))bad('This is not a Blizzard .blp texture.');
    const one=magic==='BLP1',compression=v.getUint32(4,true);
    if(compression===0)bad('This texture stores a JPEG inside (common in Warcraft III). This page cannot read that variant.');
    if(compression!==1)bad('This BLP compression type is not supported.');
    let encoding=1,alpha,alphaType=0,w,h,table;
    if(one){alpha=v.getUint32(8,true);w=v.getUint32(12,true);h=v.getUint32(16,true);table=28;}
    else{encoding=u8[8];alpha=u8[9];alphaType=u8[10];w=v.getUint32(12,true);h=v.getUint32(16,true);table=20;}
    if(!w||!h||w>8192||h>8192||![0,1,4,8].includes(alpha))bad();
    const at=v.getUint32(table,true),len=v.getUint32(table+64,true),n=w*h;
    if(!at||at+len>u8.length)bad();
    const data=u8.subarray(at,at+len),{png,blocks}=window.ConvertVtfCodec;
    if(encoding===2){
      const format=alphaType===0?(alpha?20:13):alphaType===1?14:alphaType===7?15:bad('This DXT variant is not supported.');
      if(len<((w+3)>>2)*((h+3)>>2)*(format===13||format===20?8:16))bad();
      return png(w,h,blocks(data,w,h,format));
    }
    if(encoding!==1)bad('This BLP pixel layout is not supported.');
    const palette=u8.subarray(table+128,table+128+1024);
    if(palette.length<1024||len<n)bad();
    // palette entries are blue, green, red; transparency is a separate plane after the pixel indices
    const plane=alpha&&len>=n+Math.ceil(n*alpha/8),out=new Uint8Array(n*4);
    for(let i=0;i<n;i++){
      const c=data[i]*4;out[i*4]=palette[c+2];out[i*4+1]=palette[c+1];out[i*4+2]=palette[c];
      let a=255;
      if(plane){a=alpha===8?data[n+i]:alpha===4?((data[n+(i>>1)]>>((i&1)*4))&15)*17:(data[n+(i>>3)]>>(i&7))&1?255:0;}
      else if(alpha)a=palette[c+3];
      out[i*4+3]=a;
    }
    return png(w,h,out);
  };
})();
