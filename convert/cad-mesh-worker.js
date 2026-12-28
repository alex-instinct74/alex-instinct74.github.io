/* CAD tessellation stays in this worker. Only a pinned, unmodified decoder is fetched.
 * Source and licenses: https://github.com/kovacsv/occt-import-js/tree/0.0.23
 * Package: https://www.npmjs.com/package/occt-import-js/v/0.0.23 */
'use strict';
const BASE='https://cdn.jsdelivr.net/npm/occt-import-js@0.0.23/dist/';
const ASSETS=[['occt-import-js.js',96871,'3fb44ce11d00611f9b3f3c5775d520ebab48930c1f08279b7b1316f05f0d3379'],['occt-import-js.wasm',7604031,'33391fc9d94ea5c869a6718488bf0a9a464222bac9bdc764dfe1690cef281952']];
const MAX=8*1024*1024, TRIS=250000, LIMIT=1e10;
const fail=s=>{throw Error(s);};
async function verified([name,size,hash]){
  const res=await fetch(BASE+name,{credentials:'omit',referrerPolicy:'no-referrer',redirect:'error'});
  if(!res.ok||!res.body)fail('Could not load the on-device CAD decoder.');
  const body=res.body.getReader(),bytes=new Uint8Array(size);let pos=0;
  try{for(;;){const {value,done}=await body.read();if(done)break;if(pos+value.length>size)fail('CAD decoder file was larger than expected.');bytes.set(value,pos);pos+=value.length;}}
  finally{await body.cancel().catch(()=>{});}
  if(pos!==size)fail('CAD decoder download was incomplete.');
  const digest=new Uint8Array(await crypto.subtle.digest('SHA-256',bytes));
  if(Array.from(digest,v=>v.toString(16).padStart(2,'0')).join('')!==hash)fail('CAD decoder integrity check failed.');
  return bytes;
}
function inspect(b,ext){
  if(!b.length||b.length>MAX)fail('CAD mesh input is limited to 8 MB.');
  const d=new TextDecoder('latin1'),head=d.decode(b.subarray(0,512));
  if(ext==='step'){
    if(!/^\s*ISO-10303-21;\s*HEADER\s*;/i.test(head)||!/END-ISO-10303-21;\s*$/i.test(d.decode(b.subarray(Math.max(0,b.length-512)))))fail('Expected a complete STEP Part 21 text file.');
    const s=d.decode(b);
    if(/(?:^|;)\s*(?:REFERENCE|ANCHOR)\s*;|\b(?:EXTERNALLY_DEFINED_ITEM|EXTERNAL_SOURCE)\s*\(/i.test(s))fail('STEP files with externally referenced parts are not supported.');
    return 'ReadStepFile';
  }
  if(ext==='iges'){
    const lines=d.decode(b).replace(/\r\n?/g,'\n').trimEnd().split('\n');
    if(lines.length<6||lines.length>105000||!lines[0].startsWith('S',72)||lines.at(-1)[72]!=='T'||!lines.every(l=>l.length===80&&/^[SGDPT][ \d]{7}$/.test(l.slice(72))))fail('Expected an 80-column text IGES file.');
    return 'ReadIgesFile';
  }
  if(ext==='brep'){
    if(!/^\s*(?:DBRep_DrawableShape\s+)?CASCADE Topology V[123],/i.test(head))fail('Expected an ASCII Open CASCADE BREP V1–V3 file.');
    return 'ReadBrepFile';
  }
  fail('Unsupported CAD input.');
}
function geometry(result){
  if(!result?.success||!Array.isArray(result.meshes)||!result.meshes.length||result.meshes.length>8192)fail('Could not find supported surface geometry in this CAD file.');
  let tris=0;const validate=[];
  for(const mesh of result.meshes){
    const p=mesh?.attributes?.position?.array,idx=mesh?.index?.array;
    if(!Array.isArray(p)||!Array.isArray(idx)||p.length%3||idx.length%3||p.length>TRIS*9||(tris+=idx.length/3)>TRIS)fail('CAD export is limited to 250,000 triangles.');
    if(p.some(n=>!Number.isFinite(n)||Math.abs(n)>LIMIT)||idx.some(n=>!Number.isSafeInteger(n)||n<0||n>=p.length/3))fail('Invalid CAD mesh positions or indices.');
    if(idx.length)validate.push([p,idx]);
  }
  if(!tris)fail('No tessellated surfaces found; wire-only CAD files are unsupported.');
  const pos=new Float32Array(9*tris);let n=0;
  for(const [p,idx] of validate)for(const i of idx){const j=i*3;pos[n++]=p[j];pos[n++]=p[j+1];pos[n++]=p[j+2];}
  return pos;
}
// Several BREP shapes (a FreeCAD project), each with its parents' placement as a 3x4 matrix.
function many(occt,shapes,options){
  const parts=[];let total=0;
  for(const {buffer,matrix} of shapes){
    const bytes=new Uint8Array(buffer),read=inspect(bytes,'brep');
    let pos;
    try{pos=geometry(occt[read](bytes,options));}catch(e){if(/No tessellated surfaces|Could not find supported/.test(e.message))continue;throw e;}
    if(matrix)for(let i=0;i<pos.length;i+=3){const x=pos[i],y=pos[i+1],z=pos[i+2];for(let r=0;r<3;r++)pos[i+r]=matrix[r*4]*x+matrix[r*4+1]*y+matrix[r*4+2]*z+matrix[r*4+3];}
    if((total+=pos.length)>TRIS*18)fail('This project is limited to 500,000 triangles.');
    parts.push(pos);
  }
  if(!total)fail('No solid or surface shapes found; sketches and drawings alone cannot be exported.');
  const all=new Float32Array(total);let n=0;
  for(const p of parts){all.set(p,n);n+=p.length;}
  return all;
}
self.onmessage=async ({data})=>{
  try{
    const bytes=data.shapes?null:new Uint8Array(data.buffer),read=data.shapes?null:inspect(bytes,data.ext);
    const [js,wasm]=await Promise.all(ASSETS.map(verified));
    const script=URL.createObjectURL(new Blob([js],{type:'text/javascript'}));
    try{importScripts(script);}finally{URL.revokeObjectURL(script);}
    if(typeof occtimportjs!=='function')fail('The CAD decoder did not initialize.');
    const occt=await occtimportjs({wasmBinary:wasm,print(){},printErr(){}});
    const options={linearUnit:'millimeter',linearDeflectionType:'bounding_box_ratio',linearDeflection:0.001,angularDeflection:0.35};
    const pos=data.shapes?many(occt,data.shapes,options):geometry(occt[read](bytes,options));self.postMessage({buffer:pos.buffer},[pos.buffer]);
  }catch(e){self.postMessage({error:e instanceof Error?e.message.slice(0,180):'Could not open this CAD file.'});}
};
