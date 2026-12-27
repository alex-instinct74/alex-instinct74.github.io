// Amiga PowerPacker .pp files, and classic Mac AppleSingle / MacBinary wrappers, unpacked on this device
(function(){
  const bad=m=>{throw Error(m||'This file is damaged or cut off.');};
  const MAX=128<<20;
  const be16=(b,o)=>b[o]<<8|b[o+1],be32=(b,o)=>(b[o]<<24|b[o+1]<<16|b[o+2]<<8|b[o+3])>>>0;
  const clean=s=>s.replace(/[\u0000-\u001f\/\\:*?"<>|]/g,'_').replace(/^\.+$/,'_').trim()||'file';
  function powerpack(b){
    const head=String.fromCharCode(...b.subarray(0,4));
    if(head==='PX20')bad('This PowerPacker file is password protected.');
    if(head!=='PP20')bad('This is not a PowerPacker (PP20) file.');
    if(b.length<16)bad();
    const eff=b.subarray(4,8),size=be32(b,b.length-4)>>>8;let skip=b[b.length-1];
    if(!size||size>MAX||eff.some(v=>v<7||v>16))bad();
    const out=new Uint8Array(size);let o=size,src=b.length-4,word=0,left=0;
    // the crunched stream is read from the end of the file towards the start
    const read=n=>{let v=0;for(let i=0;i<n;i++){if(!left){if(src<=8)bad();word=b[--src];left=8;}v=v*2+(word&1);word>>=1;left--;}return v;};
    read(skip);
    while(o>0){
      if(!read(1)){
        let n=1,x;do{x=read(2);n+=x;}while(x===3);
        if(n>o)bad();while(n--)out[--o]=read(8);
        if(!o)break;
      }
      const x=read(2);let bits=eff[x],n=x+2,off;
      if(x===3){if(!read(1))bits=7;off=read(bits);let y;do{y=read(3);n+=y;}while(y===7);}else off=read(bits);
      if(o+off>=size||n>o)bad();
      while(n--){out[o-1]=out[o+off];o--;}
    }
    return out;
  }
  function appleSingle(b){
    const magic=be32(b,0);
    if(b.length<26||(magic!==0x00051600&&magic!==0x00051607))bad('This is not an AppleSingle or AppleDouble file.');
    const n=be16(b,24),parts={};
    if(26+n*12>b.length)bad();
    for(let i=0;i<n;i++){
      const id=be32(b,26+i*12),at=be32(b,30+i*12),len=be32(b,34+i*12);
      if(at+len>b.length)bad();parts[id]=b.subarray(at,at+len);
    }
    return {name:parts[3]?new TextDecoder('macintosh').decode(parts[3]):'',data:parts[1],rsrc:parts[2]};
  }
  function macBinary(b){
    const len=b[1];
    if(b.length<128||b[0]||b[74]||!len||len>63)bad('This is not a MacBinary file.');
    let crc=0;for(let i=0;i<124;i++){crc^=b[i]<<8;for(let k=0;k<8;k++)crc=crc&0x8000?(crc<<1^0x1021)&0xffff:crc<<1&0xffff;}
    const dlen=be32(b,83),rlen=be32(b,87),rat=128+Math.ceil(dlen/128)*128;
    // MacBinary I has no header CRC, so there the unused bytes must be blank
    if(crc!==be16(b,124)&&(b[82]||b.subarray(101,128).some(v=>v)))bad('This MacBinary header fails its checksum.');
    if(128+dlen>b.length||(rlen&&rat+rlen>b.length))bad();
    return {name:new TextDecoder('macintosh').decode(b.subarray(2,2+len)),data:b.subarray(128,128+dlen),rsrc:b.subarray(rat,rat+rlen)};
  }
  window.ConvertForks=async(file,ext)=>{
    if(file.size>MAX)bad('These files are limited to 128 MB.');
    const b=new Uint8Array(await file.arrayBuffer()),stem=file.name.replace(/\.[^.]*$/,'');
    if(ext==='pp')return [{name:clean(stem),data:powerpack(b)}];
    const f=(ext==='macbin'?macBinary:appleSingle)(b),name=clean(f.name||stem),out=[];
    if(f.data&&f.data.length)out.push({name,data:f.data.slice()});
    if(f.rsrc&&f.rsrc.length)out.push({name:name+'.rsrc',data:f.rsrc.slice()});
    if(!out.length)bad('There is no file data inside this wrapper.');
    return out;
  };
})();
