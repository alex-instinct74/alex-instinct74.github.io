/* PCL PCD -> plain point-cloud PLY/CSV. Coordinates stay in the stored frame. */
const IN_CAP=32*1024*1024, RAW_CAP=64*1024*1024, MAX_POINTS=500000;
const decoder=new TextDecoder(), encoder=new TextEncoder();
const integer=/^(?:0|[1-9]\d*)$/;
const numeric=/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i;
const nonfinite=/^[+-]?(?:nan|inf(?:inity)?)$/i;
function bad(msg){throw Error(msg||'Invalid PCD header or point data.');}
function nat(str,max){if(!integer.test(str??''))bad();const n=Number(str);if(n<1||n>max)bad('PCD dimension or point count is not supported.');return n;}
function header(buf){
  const b=new Uint8Array(buf), h=Object.create(null), max=Math.min(b.length,65536);
  let p=0,encoding;
  while(p<max){
    let e=p;while(e<max&&b[e]!==10)e++;
    if(e===max)break;
    const line=decoder.decode(b.subarray(p,e)).trim();p=e+1;
    if(!line||line[0]==='#')continue;
    const [raw,...parts]=line.split(/\s+/);const k=raw.toUpperCase();
    if(k==='DATA'){if(parts.length!==1)bad();encoding=parts[0].toLowerCase();break;}
    if(h[k])bad();h[k]=parts;
  }
  if(!['ascii','binary','binary_compressed'].includes(encoding))bad('Unsupported PCD storage mode.');
  if(h.VERSION?.length!==1||!/^0?\.[567]$/.test(h.VERSION[0]))bad('Expected a PCD v0.5, v0.6 or v0.7 header.');
  const fields=h.FIELDS;
  if(!fields||fields.length>64||!h.SIZE||!h.TYPE||fields.length!==h.SIZE.length||fields.length!==h.TYPE.length||(h.COUNT&&h.COUNT.length!==fields.length))bad();
  const width=nat(h.WIDTH?.[0],MAX_POINTS),height=nat(h.HEIGHT?.[0]??'1',MAX_POINTS);
  if(h.WIDTH.length!==1||(h.HEIGHT&&h.HEIGHT.length!==1)||(h.POINTS&&(h.POINTS.length!==1||nat(h.POINTS[0],MAX_POINTS)!==width*height)))bad();
  const points=width*height;if(points>MAX_POINTS)bad('PCD input is limited to 500,000 points.');
  let offset=0, compressed=0, columns=0;
  const names=Object.create(null);
  fields.forEach((field,i)=>{
    const name=field.toLowerCase(),size=nat(h.SIZE[i],8),type=h.TYPE[i].toUpperCase(),count=nat(h.COUNT?.[i]??'1',1024);
    if(!(/^[a-z0-9_][a-z0-9_.-]*$/i.test(name))||(name!=='_'&&names[name])||!(type==='F'?[4,8].includes(size):['I','U'].includes(type)&&[1,2,4,8].includes(size)))bad();
    if(name!=='_')names[name]={size,type,count,offset,comp:compressed*points,column:columns};
    offset+=size*count;if(name!=='_')compressed+=size*count;columns+=count;
  });
  const xyz=['x','y','z'].map(k=>names[k]);
  if(xyz.some(f=>!f||f.count!==1||(f.type!=='F'&&f.size===8)))bad('PCD needs three supported scalar coordinate fields: x, y and z.');
  const packed=names.rgba||names.rgb;
  const color=packed?.size===4&&packed.count===1?packed:null;
  return {encoding,points,offset:p,record:offset,compressed,columns,xyz,color,alpha:!!color&&color===names.rgba};
}
function unlzf(input,count){
  const out=new Uint8Array(count);let i=0,o=0;
  while(i<input.length){
    const ctrl=input[i++];
    if(ctrl<32){
      const len=ctrl+1;if(i+len>input.length||o+len>out.length)bad('Incomplete PCD point data.');
      out.set(input.subarray(i,i+len),o);i+=len;o+=len;
    }else{
      let len=ctrl>>5, back=(ctrl&31)<<8;
      if(len===7){if(i>=input.length)bad();len+=input[i++];}
      if(i>=input.length)bad();back+=input[i++]+1;len+=2;
      if(back>o||o+len>out.length)bad('Invalid PCD compressed point data.');
      for(let j=0;j<len;j++,o++)out[o]=out[o-back];
    }
  }
  if(o!==count)bad('Incomplete PCD point data.');return out;
}
function typed(d,p,f){
  if(f.type==='F')return f.size===4?d.getFloat32(p,true):d.getFloat64(p,true);
  if(f.type==='I')return f.size===1?d.getInt8(p):f.size===2?d.getInt16(p,true):d.getInt32(p,true);
  return f.size===1?d.getUint8(p):f.size===2?d.getUint16(p,true):d.getUint32(p,true);
}
function asciiFloat(token,f){
  if(nonfinite.test(token))return NaN;
  if(!numeric.test(token))bad('Invalid numeric coordinate in PCD.');
  const n=Number(token);if(f.type==='F')return f.size===4?Math.fround(n):n;
  const signed=f.type==='I', lim=2**(8*f.size-(signed?1:0));
  if(!Number.isInteger(n)||n>=lim||n<(signed?-lim:0))bad('PCD integer coordinate is outside its declared type.');return n;
}
function pointData(buf,h,emit){
  let count=0;
  function push(x,y,z,c){if(Number.isFinite(x)&&Number.isFinite(y)&&Number.isFinite(z)){emit(x||0,y||0,z||0,c);count++;}}
  if(h.encoding==='ascii'){
    const text=decoder.decode(new Uint8Array(buf,h.offset)), lines=text.matchAll(/[^\r\n]+/g), bits=new DataView(new ArrayBuffer(4));let i=0;
    for(const [line] of lines){
      const t=line.trim();if(!t||t[0]==='#')continue;
      const cols=t.split(/\s+/);if(cols.length!==h.columns||i++>=h.points)bad('PCD point rows do not match their header.');
      let c=0;if(h.color){
        const token=cols[h.color.column];
        if(h.color.type==='F'){
          if(!numeric.test(token)&&!nonfinite.test(token))bad('Invalid packed PCD color.');
          bits.setFloat32(0,numeric.test(token)?Number(token):NaN,true);c=nonfinite.test(token)?0:bits.getUint32(0,true);
        }else{const n=asciiFloat(token,h.color);c=Number.isFinite(n)?n>>>0:0;}
      }
      push(...h.xyz.map(f=>asciiFloat(cols[f.column],f)),c);
    }
    if(i!==h.points)bad('PCD point rows do not match their header.');
  }else{
    let d,at;
    if(h.encoding==='binary'){
      if(h.points*h.record!==buf.byteLength-h.offset)bad('PCD binary size does not match its header.');
      d=new DataView(buf,h.offset);at=(f,i)=>h.record*i+f.offset;
    }else{
      if(buf.byteLength-h.offset<8)bad('Incomplete PCD compressed point data.');
      const prefix=new DataView(buf,h.offset,8),compressed=prefix.getUint32(0,true), raw=prefix.getUint32(4,true);
      const tail=buf.byteLength-h.offset-8-compressed;
      if(raw!==h.points*h.compressed||raw>RAW_CAP||!compressed||tail<0||tail>65536)bad('PCD compressed sizes do not match their header.');
      // Some PCL writers leave the unused part of their mapped page as zeros.
      if(tail&&new Uint8Array(buf,h.offset+8+compressed,tail).some(v=>v!==0))bad('Unexpected bytes after the PCD point data.');
      const data=unlzf(new Uint8Array(buf,h.offset+8,compressed),raw);
      d=new DataView(data.buffer);at=(f,i)=>f.comp+f.size*f.count*i;
    }
    const [a,b,c]=h.xyz;
    for(let i=0;i<h.points;i++)push(typed(d,at(a,i),a),typed(d,at(b,i),b),typed(d,at(c,i),c),h.color?d.getUint32(at(h.color,i),true):0);
  }
  if(!count)bad('No valid x, y, z points found in this PCD file.');return count;
}
function exportTo(buf,target){
  const h=header(buf),components=h.color?(h.alpha?4:3):0;
  if(target==='ply'){
    const stride=24+components, data=new ArrayBuffer(h.points*stride), d=new DataView(data);let p=0;
    const count=pointData(buf,h,(x,y,z,c)=>{
      d.setFloat64(p,x,true);d.setFloat64(p+8,y,true);d.setFloat64(p+16,z,true);
      if(components){d.setUint8(p+24,c>>>16);d.setUint8(p+25,c>>>8);d.setUint8(p+26,c);if(h.alpha)d.setUint8(p+27,c>>>24);}
      p+=stride;
    });
    const color=h.color?'property uchar red\nproperty uchar green\nproperty uchar blue\n'+(h.alpha?'property uchar alpha\n':''):'';
    const hdr=`ply\nformat binary_little_endian 1.0\nelement vertex ${count}\nproperty double x\nproperty double y\nproperty double z\n${color}end_header\n`;
    return new Blob([encoder.encode(hdr),new Uint8Array(data,0,p)],{type:'application/octet-stream'});
  }
  if(target!=='csv')bad('Unsupported PCD export.');
  const out=['x,y,z'+(h.color?(h.alpha?',red,green,blue,alpha':',red,green,blue'):'')+'\n'];let pending=[];
  pointData(buf,h,(x,y,z,c)=>{
    pending.push(`${x},${y},${z}`+(h.color?`,${(c>>>16)&255},${(c>>>8)&255},${c&255}`+(h.alpha?`,${c>>>24}`:''):'')+'\n');
    if(pending.length===2048){out.push(pending.join(''));pending=[];}
  });
  if(pending.length)out.push(pending.join(''));
  return new Blob(out,{type:'text/csv;charset=utf-8'});
}
self.onmessage=ev=>{
  try{
    const {buffer,target}=ev.data;
    if(buffer.byteLength>IN_CAP||buffer.byteLength<20)bad('Expected a PCD file up to 32 MB.');
    self.postMessage({blob:exportTo(buffer,target)});
  }catch(e){self.postMessage({error:e instanceof Error?e.message.slice(0,200):'Invalid PCD data.'});}
};
