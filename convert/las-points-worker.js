/* ASPRS LAS -> point-only PLY / CSV. No coordinate reprojection or CRS export. */
/* The optional external decoder is laz-perf 0.0.7 (Apache-2.0, https://github.com/hobuinc/laz-perf). */
const CAP=32*1024*1024, RAW_CAP=64*1024*1024, POINTS=500000;
const DECODER='https://cdn.jsdelivr.net/npm/laz-perf@0.0.7/lib/worker/';
const DECODE_FORMATS=[0,1,2,3,6,7,8];
const LENGTH=[20,28,26,34,57,63,30,36,38,59,67];
const SINCE =[1,1,2,2,3,3,4,4,4,4,4];
const RGB_AT={2:20,3:28,5:28,7:30,8:30,10:30};
const HDR={1:227,2:227,3:235,4:375};
function bad(message){throw Error(message||'Invalid or unsupported LAS point data.');}
function parse(buffer,ext){
  if(buffer.byteLength<227||buffer.byteLength>CAP)bad('Expected a LAS file up to 32 MB.');
  const d=new DataView(buffer);
  if(d.getUint32(0)!==0x4c415346)bad('Not a LAS point cloud.');
  const minor=d.getUint8(25),header=d.getUint16(94,true),start=d.getUint32(96,true);
  if(d.getUint8(24)!==1||!Object.hasOwn(HDR,minor))bad('LAS versions 1.1 through 1.4 are supported.');
  if(header<HDR[minor]||header>start||start>=d.byteLength)bad('LAS point data offset is incomplete.');
  const code=d.getUint8(104),format=code&63,stride=d.getUint16(105,true);
  const compressed=(code&128)!==0;
  if(code&64)bad('This LAS/LAZ record coding is not supported.');
  if(compressed&&ext!=='laz')bad('This cloud is compressed LAZ; select it as a .laz file.');
  if(!compressed&&ext==='laz')bad('This file contains uncompressed LAS, not LAZ.');
  if(compressed&&!DECODE_FORMATS.includes(format))bad('LAZ export supports compressed point-record formats 0–3 and 6–8.');
  if(LENGTH[format]===undefined||SINCE[format]>minor||stride<LENGTH[format])bad('Unsupported LAS point record format.');
  const legacy=d.getUint32(107,true);
  let count=legacy;
  if(minor===4){
    const extended=d.getBigUint64(247,true);
    if(legacy&&extended&&BigInt(legacy)!==extended)bad('LAS header point counts disagree.');
    if(!legacy||format>=6){if(extended>BigInt(POINTS))bad('LAS input is limited to 500,000 points.');count=Number(extended);}
  }
  if(!count||count>POINTS)bad('LAS needs between 1 and 500,000 stored points.');
  if(!compressed&&start+stride*count>d.byteLength)bad('LAS point records are incomplete.');
  if(compressed&&stride*count>RAW_CAP)bad('The LAZ point records exceed the 64 MB output limit.');
  const scale=[0,1,2].map(i=>d.getFloat64(131+8*i,true));
  const offset=[0,1,2].map(i=>d.getFloat64(155+8*i,true));
  if(scale.some(v=>!Number.isFinite(v)||v<=0)||offset.some(v=>!Number.isFinite(v)))bad('LAS coordinate scales or offsets are invalid.');
  return {d,start,stride,count,scale,offset,c:RGB_AT[format],modern:format>=6,compressed,format,header};
}
function rows({d,start,stride,count,scale:s,offset:o,c,modern},emit){
  for(let i=0,p=start;i<count;i++,p+=stride){
    const x=d.getInt32(p,true)*s[0]+o[0],y=d.getInt32(p+4,true)*s[1]+o[1],z=d.getInt32(p+8,true)*s[2]+o[2];
    if(!Number.isFinite(x)||!Number.isFinite(y)||!Number.isFinite(z))bad('LAS coordinate arithmetic is out of range.');
    const flags=d.getUint8(p+14),cur=d.getUint8(p+(modern?16:15)),cclass=modern?cur:cur&31;
    const rets=modern?[flags&15,flags>>>4]:[flags&7,(flags>>>3)&7];
    emit(x||0,y||0,z||0,d.getUint16(p+12,true),cclass,rets[0],rets[1],
      c?d.getUint16(p+c,true):0,c?d.getUint16(p+c+2,true):0,c?d.getUint16(p+c+4,true):0);
  }
}
function out(h,target){
  const color=!!h.c;
  if(target==='csv'){
    const result=['x,y,z,intensity,classification,return_number,number_of_returns'+(color?',red16,green16,blue16':'')+'\n'];let chunk=[];
    rows(h,(x,y,z,v,c,r,n,red,green,blue)=>{
      chunk.push(`${x},${y},${z},${v},${c},${r},${n}`+(color?`,${red},${green},${blue}`:'')+'\n');
      if(chunk.length===2048){result.push(chunk.join(''));chunk=[];}
    });
    if(chunk.length)result.push(chunk.join(''));
    return new Blob(result,{type:'text/csv;charset=utf-8'});
  }
  if(target!=='ply')bad('Unsupported LAS export.');
  const bytes=color?32:29,d=new DataView(new ArrayBuffer(bytes*h.count));let p=0;
  rows(h,(x,y,z,v,c,r,n,red,green,blue)=>{
    d.setFloat64(p,x,true);d.setFloat64(p+8,y,true);d.setFloat64(p+16,z,true);d.setUint16(p+24,v,true);
    d.setUint8(p+26,c);d.setUint8(p+27,r);d.setUint8(p+28,n);
    if(color){d.setUint8(p+29,Math.round(red/257));d.setUint8(p+30,Math.round(green/257));d.setUint8(p+31,Math.round(blue/257));}
    p+=bytes;
  });
  const rgb=color?'property uchar red\nproperty uchar green\nproperty uchar blue\n':'';
  const header=`ply\nformat binary_little_endian 1.0\nelement vertex ${h.count}\nproperty double x\nproperty double y\nproperty double z\nproperty ushort intensity\nproperty uchar classification\nproperty uchar return_number\nproperty uchar number_of_returns\n${rgb}end_header\n`;
  return new Blob([header,d.buffer],{type:'application/octet-stream'});
}
async function fetchResource(name,expected){
  const req=await fetch(DECODER+name,{credentials:'omit',referrerPolicy:'no-referrer'});
  if(!req.ok)bad('Could not download the on-device LAZ decoder.');
  const data=await req.arrayBuffer(),digest=await crypto.subtle.digest('SHA-256',data);
  const hash=Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join('');
  if(hash!==expected)bad('Could not verify the on-device LAZ decoder.');
  return data;
}
function verifyVlr(h){
  const num=h.d.getUint32(100,true);if(num<1||num>2048)bad('The LAZ compression record is missing or unsupported.');
  const b=new Uint8Array(h.d.buffer),text=new TextDecoder();let found=false,pos=h.header;
  for(let i=0;i<num;i++){
    if(pos+54>h.start)bad('Incomplete LAZ header record.');
    const name=text.decode(b.subarray(pos+2,pos+18)).split('\0')[0].trim(),type=h.d.getUint16(pos+18,true),len=h.d.getUint16(pos+20,true);
    pos+=54;if(pos+len>h.start)bad('Incomplete LAZ header record.');
    if(name==='laszip encoded'&&type===22204&&len>=34)found=true;
    pos+=len;
  }
  if(!found)bad('The LAZ compression record is missing or unsupported.');
}
async function unpack(h){
  verifyVlr(h);
  const [js,wasm]=await Promise.all([fetchResource('laz-perf.js','9c2ac7225aa514430b308aeb1fd38d16ce5a5356205d1d8646498594063e8552'),fetchResource('laz-perf.wasm','9c1802bc31b567dd4aa1ce9ab010e7e51e095dc42af8379b474ae6f221a9327f')]);
  const url=URL.createObjectURL(new Blob([js],{type:'text/javascript'}));
  try{importScripts(url);}finally{URL.revokeObjectURL(url);}
  const module=await createLazPerf({wasmBinary:new Uint8Array(wasm),print(){},printErr(){}});
  const input=new Uint8Array(h.d.buffer),src=module._malloc(input.length),ptr=module._malloc(h.stride);
  if(!src||!ptr)bad('Not enough memory for this LAZ file.');
  const decoder=new module.LASZip();
  try{
    module.HEAPU8.set(input,src);decoder.open(src,input.length);
    if(decoder.getCount()!==h.count||decoder.getPointLength()!==h.stride||decoder.getPointFormat()!==h.format)bad('The LAZ decoder did not match the stored point layout.');
    const plain=new Uint8Array(h.stride*h.count);
    for(let i=0,pos=0;i<h.count;i++,pos+=h.stride){decoder.getPoint(ptr);plain.set(module.HEAPU8.subarray(ptr,ptr+h.stride),pos);}
    return Object.assign(h,{d:new DataView(plain.buffer),start:0});
  }catch(e){if(e instanceof Error)throw e;bad('Could not decompress this LAZ file.');}
  finally{decoder.delete();module._free(ptr);module._free(src);}
}
self.onmessage=async ev=>{
  try{
    const {buffer,target,ext}=ev.data;
    const h=parse(buffer,ext);self.postMessage({blob:out(h.compressed?await unpack(h):h,target)});
  }catch(e){self.postMessage({error:e instanceof Error?e.message.slice(0,200):'Invalid LAS or LAZ data.'});}
};
