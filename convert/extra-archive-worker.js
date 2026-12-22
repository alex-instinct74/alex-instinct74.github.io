/* The pinned 7-Zip build processes the archive in a disposable worker. */
const ENGINE='https://cdn.jsdelivr.net/npm/7z-wasm@1.2.0/';
const TYPE={__proto__:null,arj:'arj',lzh:'lzh',wim:'wim'};
const INPUT=64*1024*1024, OUTPUT=192*1024*1024, COUNT=200;
function header(bytes,ext){
  if(ext==='arj')return bytes.length>=30&&bytes[0]===0x60&&bytes[1]===0xea&&(bytes[8]&4)===0;
  if(ext==='lzh')return bytes.length>=24&&/^-lh[04567d]-$/.test(String.fromCharCode(...bytes.subarray(2,7)));
  if(ext==='wim'){
    return bytes.length>=208&&String.fromCharCode(...bytes.subarray(0,8))==='MSWIM\0\0\0'&&new DataView(bytes.buffer).getUint16(40,true)===1&&new DataView(bytes.buffer).getUint16(42,true)===1;
  }
  return false;
}
function limitWrites(fs){
  const marks=new WeakMap(),write=fs.write,truncate=fs.doTruncate;
  let bytes=0,count=0;
  function account(node,size){
    if(!fs.isFile(node.mode)||!fs.getPath(node).startsWith('/files/'))return;
    const old=marks.get(node)??0;
    if(!marks.has(node))count++;
    bytes+=Math.max(0,size-old);
    if(count>COUNT||bytes>OUTPUT)throw Error('Archives may export up to 200 files and 192 MB of data.');
    marks.set(node,Math.max(old,size));
  }
  fs.write=function(stream,buffer,offset,length,position,canOwn){
    if(length)account(stream.node,(position??stream.position)+length);
    return write.call(this,stream,buffer,offset,length,position,canOwn);
  };
  fs.doTruncate=function(stream,node,length){
    account(node,length);
    return truncate.call(this,stream,node,length);
  };
}
self.onmessage=async function(event){
  const bytes=new Uint8Array(event.data.buffer),ext=event.data.ext;
  try{
    if(bytes.length>INPUT||!TYPE[ext]||!header(bytes,ext))throw Error('Not a supported, single-file '+String(ext).toUpperCase()+' archive.');
    let sz;
    try{
      importScripts(ENGINE+'7zz.umd.js');
      const res=await fetch(ENGINE+'7zz.wasm');
      if(!res.ok)throw Error('Module download failed.');
      sz=await SevenZip({wasmBinary:new Uint8Array(await res.arrayBuffer()),print(){},printErr(){}});
    }catch(_){throw Error('Could not load the on-device archive engine. Check your connection and try again.');}
    const fs=sz.FS;
    fs.writeFile('/archive.bin',bytes);
    fs.mkdir('/files');
    limitWrites(fs);
    const code=sz.callMain(['x','-y','-bd','-bso0','-bse0','-bsp0','-t'+TYPE[ext],'-o/files','/archive.bin']);
    if(code!==0)throw Error('Could not extract this archive. Split, encrypted or unsupported variants cannot be opened.');
    const list=[],pending=[{dir:'/files',base:'',depth:0}];
    let total=0;
    while(pending.length){
      const cur=pending.pop();
      for(const name of fs.readdir(cur.dir)){
        if(name==='.'||name==='..'||(!cur.base&&name==='__MACOSX'))continue;
        const full=cur.dir+'/'+name,relative=cur.base+name,st=fs.lstat(full);
        if(fs.isDir(st.mode)){
          if(cur.depth>=64)throw Error('This archive has too many nested folders.');
          pending.push({dir:full,base:relative+'/',depth:cur.depth+1});
        }else if(fs.isFile(st.mode)){
          total+=st.size;
          if(list.length>=COUNT||total>OUTPUT)throw Error('Archives may export up to 200 files and 192 MB of data.');
          list.push({name:relative,full});
        }
      }
    }
    if(!list.length)throw Error('No regular files found in this archive.');
    const entries=list.map(e=>({name:e.name,data:fs.readFile(e.full)}));
    self.postMessage({entries},entries.map(e=>e.data.buffer));
  }catch(e){self.postMessage({error:e instanceof Error?e.message.slice(0,240):'Could not read this archive.'});}
};
