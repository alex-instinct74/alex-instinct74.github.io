// Game archives: Quake .pak and Valve .vpk, unpacked to a ZIP on this device
(function(){
  const LIMIT=500*1024*1024,OUT=600*1024*1024;
  const bad=m=>{throw Error(m||'This game archive is damaged or cut off.');};
  const path=(name,used)=>{
    const clean=name.replace(/\\/g,'/').split('/').filter(p=>p&&p!=='.'&&p!=='..').join('/').replace(/[\u0000-\u001f:*?"<>|]/g,'-')||'file';
    let out=clean,i=2;while(used.has(out.toLowerCase()))out=clean.replace(/(\.[^./]*)?$/,' ('+(i++)+')$1');used.add(out.toLowerCase());return out;
  };
  function quake(u8,v){
    if(u8.length<12||String.fromCharCode(...u8.subarray(0,4))!=='PACK')bad('This .pak is not a Quake-style PACK archive. Unreal, Chrome and other .pak files are different formats this page does not open.');
    const at=v.getUint32(4,true),len=v.getUint32(8,true);if(len%64||at<12||at+len>u8.length)bad();
    return Array.from({length:len/64},(_,i)=>{const o=at+i*64;let e=o;while(e<o+56&&u8[e])e++;const from=v.getUint32(o+56,true),size=v.getUint32(o+60,true);if(from+size>u8.length)bad();return {name:new TextDecoder('windows-1252').decode(u8.subarray(o,e)),size,data:()=>u8.subarray(from,from+size)};});
  }
  function valve(u8,v){
    if(u8.length<12||v.getUint32(0,true)!==0x55aa1234)bad('This is not a Valve VPK archive.');
    const version=v.getUint32(4,true),tree=v.getUint32(8,true),head=version===1?12:version===2?28:bad('This VPK version is not supported.');
    const end=head+tree;if(end>u8.length)bad();
    let at=head;const str=()=>{let e=at;while(e<end&&u8[e])e++;if(e>=end)bad();const s=new TextDecoder().decode(u8.subarray(at,e));at=e+1;return s;};
    const out=[];let outside=0;
    for(let ext=str();ext;ext=str())for(let dir=str();dir;dir=str())for(let name=str();name;name=str()){
      if(at+18>end)bad();
      const preload=v.getUint16(at+4,true),archive=v.getUint16(at+6,true),offset=v.getUint32(at+8,true),length=v.getUint32(at+12,true);
      if(v.getUint16(at+16,true)!==0xffff)bad();at+=18;
      if(at+preload>end)bad();const early=u8.subarray(at,at+preload);at+=preload;
      const full=(dir===' '?'':dir+'/')+(name===' '?'':name)+(ext===' '?'':'.'+ext);
      // archive 0x7fff means the bytes follow the index in this file; other numbers live in sibling _000.vpk files
      if(length&&archive!==0x7fff){outside++;continue;}
      if(end+offset+length>u8.length)bad();
      out.push({name:full,size:preload+length,data:()=>{const b=new Uint8Array(preload+length);b.set(early);b.set(u8.subarray(end+offset,end+offset+length),preload);return b;}});
    }
    if(!out.length&&outside)bad('This VPK is only an index. Its files are stored in separate numbered .vpk parts, which this page cannot join.');
    out.outside=outside;return out;
  }
  window.ConvertGamePak=async function(file,ext){
    if(file.size>LIMIT)bad('This archive is too large to unpack here.');
    const u8=new Uint8Array(await file.arrayBuffer()),v=new DataView(u8.buffer);
    const files=ext==='vpk'?valve(u8,v):quake(u8,v);
    if(!files.length)bad('This archive has no files in it.');
    if(files.length>20000||files.reduce((n,f)=>n+f.size,0)>OUT)bad('This archive is too large to unpack here.');
    const zip=new window.JSZip(),used=new Set();
    for(const f of files)zip.file(path(f.name,used),f.data(),{createFolders:false});
    if(files.outside)zip.file(path('NOT-INCLUDED.txt',used),files.outside+' file(s) listed in this VPK are stored in separate numbered .vpk parts and are not in this ZIP.\n');
    return zip.generateAsync({type:'blob'});
  };
})();
