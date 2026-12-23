// Hangul Word Processor 5 documents (.hwp) to plain text, read on this device
(function(){
  const LIMIT=50*1024*1024;
  const bad=m=>{throw Error(m||'This HWP file is damaged or not in the expected format.');};
  async function inflate(bytes){
    let size=0;const parts=[];const r=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
    try{for(;;){const {done,value}=await r.read();if(done)break;if((size+=value.length)>4*LIMIT)bad('This document is too large to convert here.');parts.push(value);}}
    catch(e){if(/too large/.test(e.message))throw e;if(!size||!/junk|trailing/i.test(e.message))bad();} // only stray bytes after the stream are tolerated
    return new Uint8Array(await new Blob(parts).arrayBuffer());
  }
  // control codes below 32 take either one or eight 16-bit units
  const SINGLE=new Set([0,10,13,24,25,26,27,28,29,30,31]);
  function paragraph(view,start,size){
    let s='';
    for(let i=0;i<size/2;){
      const c=view.getUint16(start+i*2,true);
      if(c>=32){s+=String.fromCharCode(c);i++;continue;}
      if(c===9)s+='\t';else if(c===10)s+='\n';else if(c===24)s+='-';else if(c===30||c===31)s+=' ';
      i+=SINGLE.has(c)?1:8;
    }
    return s;
  }
  function section(bytes){
    const v=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength),out=[];
    for(let p=0;p<bytes.length;){
      if(p+4>bytes.length)bad();const head=v.getUint32(p,true);p+=4;let size=head>>>20;
      if(size===0xfff){if(p+4>bytes.length)bad();size=v.getUint32(p,true);p+=4;}
      if(p+size>bytes.length)bad();
      if((head&0x3ff)===67)out.push(paragraph(v,p,size));
      p+=size;
    }
    return out;
  }
  window.ConvertHwp=async function(file,CFB){
    if(file.size>LIMIT)throw Error('These files are limited to 50 MB.');
    const u8=new Uint8Array(await file.arrayBuffer());
    if(u8[0]!==0xd0||u8[1]!==0xcf)bad(new TextDecoder().decode(u8.subarray(0,17))==='HWP Document File'?'This is a Hangul 3 document, an older format that is not supported.':'This is not an HWP 5 document.');
    let box;try{box=CFB.read(u8,{type:'array'});}catch{bad();}
    const streams=new Map();box.FullPaths.forEach((path,i)=>{const e=box.FileIndex[i];if(e.type===2)streams.set(path.slice(path.indexOf('/')+1),Uint8Array.from(e.content||[]));});
    const header=streams.get('FileHeader');
    if(!header||header.length<40||new TextDecoder().decode(header.subarray(0,17))!=='HWP Document File')bad('This is not an HWP 5 document.');
    const flags=header[36];
    if(flags&2)bad('This document is password-protected, so its text cannot be read.');
    if(flags&4)bad('This is a protected "distribution" document. Its text is encrypted and cannot be read here.');
    const names=[...streams.keys()].filter(n=>/^BodyText\/Section\d+$/.test(n)).sort((a,b)=>parseInt(a.slice(16))-parseInt(b.slice(16)));
    if(!names.length)bad();
    const lines=[];let total=0;
    for(const n of names){
      let data=streams.get(n);if(flags&1)data=await inflate(data);
      if((total+=data.length)>4*LIMIT)bad('This document is too large to convert here.');
      for(const t of section(data))lines.push(t.replace(/\n$/,''));
    }
    const text=lines.join('\n').replace(/\n{3,}/g,'\n\n').trim();
    if(!text)bad('No text was found in this document.');
    return new Blob([text+'\n'],{type:'text/plain;charset=utf-8'});
  };
})();
