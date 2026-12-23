// Minecraft region files (.mca, .mcr, Java Edition): chunk list as CSV or every chunk's NBT as JSON, read on this device
(function(){
  const LIMIT=64*1024*1024,UNPACKED=160*1024*1024;
  const bad=m=>{throw Error(m||'This region file is damaged or cut off.');};
  const utf=new TextDecoder();
  function nbt(u8){
    const v=new DataView(u8.buffer,u8.byteOffset,u8.byteLength);let p=0,nodes=0;
    const need=n=>{if(n<0||p+n>u8.length)bad();const at=p;p+=n;return at;};
    const str=()=>{const n=v.getUint16(need(2));const at=need(n);return utf.decode(u8.subarray(at,at+n));};
    function value(type,depth){
      if(depth>512||++nodes>4e6)bad();
      if(type===1)return v.getInt8(need(1));
      if(type===2)return v.getInt16(need(2));
      if(type===3)return v.getInt32(need(4));
      // 64-bit numbers become text so they keep every digit
      if(type===4)return String(v.getBigInt64(need(8)));
      if(type===5)return v.getFloat32(need(4));
      if(type===6)return v.getFloat64(need(8));
      if(type===8)return str();
      if(type===7||type===11||type===12){const n=v.getInt32(need(4)),w=type===7?1:type===11?4:8;const at=need(n*w);return Array.from({length:n},(_,i)=>w===1?v.getInt8(at+i):w===4?v.getInt32(at+i*4):String(v.getBigInt64(at+i*8)));}
      if(type===9){const t=u8[need(1)],n=v.getInt32(need(4));if(n>u8.length)bad();const out=[];for(let i=0;i<n;i++)out.push(value(t,depth+1));return out;}
      if(type===10){const out=Object.create(null);for(;;){const t=u8[need(1)];if(!t)return out;const k=str();out[k]=value(t,depth+1);}}
      bad();
    }
    if(u8[need(1)]!==10)bad();str();return value(10,0);
  }
  async function inflate(data,kind,room){
    if(kind===3)return data;
    const reader=new Blob([data]).stream().pipeThrough(new DecompressionStream(kind===1?'gzip':'deflate')).getReader(),parts=[];let size=0;
    for(;;){const {value,done}=await reader.read();if(done)break;size+=value.length;if(size>room){reader.cancel();const e=Error('This region unpacks to more than this page can hold. Choose CSV for the chunk list.');e.full=true;throw e;}parts.push(value);}
    return new Uint8Array(await new Blob(parts).arrayBuffer());
  }
  window.ConvertMca=async function(file,target){
    if(file.size>LIMIT)bad('This region file is too large to read here.');
    const u8=new Uint8Array(await file.arrayBuffer()),v=new DataView(u8.buffer);
    if(u8.length<8192)bad('This is not a Minecraft region file.');
    const region=/^r\.(-?\d+)\.(-?\d+)\.mc[ar]$/i.exec(file.name);
    const chunks=[],parts=[];let room=UNPACKED,read=0;
    for(let i=0;i<1024;i++){
      const entry=v.getUint32(i*4),offset=entry>>>8,sectors=entry&255;if(!offset&&!sectors)continue;
      const row={x:i&31,z:i>>5,saved:'',compression:'',bytes:'',dataVersion:'',status:'',error:''};
      if(region){row.x+=32*+region[1];row.z+=32*+region[2];}
      const stamp=v.getUint32(4096+i*4);if(stamp)row.saved=new Date(stamp*1000).toISOString().slice(0,19)+'Z';
      chunks.push(row);
      try{
        const at=offset*4096;if(offset<2||!sectors||at+5>u8.length)bad('points outside the file');
        const len=v.getUint32(at),kind=u8[at+4];
        if(len<1||len+4>sectors*4096||at+4+len>u8.length)bad('length does not fit');
        if(kind&128)bad('stored in a separate .mcc file');
        if(kind===4)bad('LZ4 compression is not supported');
        if(kind<1||kind>3)bad('unknown compression');
        row.compression=['','gzip','zlib','none'][kind];row.bytes=len-1;
        let raw;try{raw=await inflate(u8.subarray(at+5,at+4+len),kind,room);}catch(e){if(e.full)throw e;bad('cannot be decompressed');}
        room-=raw.length;
        let tag;try{tag=nbt(raw);}catch{bad('data is not valid NBT');}
        const body=tag.Level&&typeof tag.Level==='object'?tag.Level:tag;
        row.dataVersion=tag.DataVersion??'';row.status=typeof body.Status==='string'?body.Status:'';
        read++;
        if(target==='json')parts.push((parts.length?',\n':'')+JSON.stringify({x:row.x,z:row.z,saved:row.saved,data:tag}));
      }catch(e){if(e.full){if(target==='json')throw e;row.error='not checked (file unpacks too large)';}else row.error=e.message;}
    }
    if(!chunks.length)bad('This region file has no chunks in it.');
    if(!read)bad('No chunk in this file could be read. It may be damaged or not a region file.');
    if(target==='json'){
      const errors=chunks.filter(c=>c.error).map(c=>({x:c.x,z:c.z,error:c.error}));
      return new Blob(['{"unreadableChunks":'+JSON.stringify(errors)+',"chunks":[\n',...parts,'\n]}\n'],{type:'application/json'});
    }
    const cols=['x','z','saved','compression','bytes','dataVersion','status','error'];
    return new Blob([[cols,...chunks.map(c=>cols.map(k=>c[k]))].map(r=>r.map(x=>{let s=String(x);if(/^[=+\-@\t\r]/.test(s)&&!/^-?\d+$/.test(s))s="'"+s;return /[",\r\n]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s;}).join(',')).join('\r\n')+'\r\n'],{type:'text/csv'});
  };
})();
