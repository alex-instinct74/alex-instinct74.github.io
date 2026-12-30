// Well-Known Binary geometry (.wkb, raw or hex text, ISO and PostGIS variants) to GeoJSON or WKT.
(function(){
  const bad=m=>{throw Error(m||'This is not readable Well-Known Binary geometry.');};
  const NAMES=['','Point','LineString','Polygon','MultiPoint','MultiLineString','MultiPolygon','GeometryCollection'];
  function decode(bytes){
    const v=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
    let p=0,total=0;
    const need=k=>{if(p+k>v.byteLength)bad('The geometry data is cut short.');};
    function geometry(depth){
      if(depth>16)bad();
      need(5);const order=v.getUint8(p++);if(order>1)bad();const le=order===1;
      const u32=()=>{need(4);const x=v.getUint32(p,le);p+=4;return x;};
      let code=u32(),z=!!(code&0x80000000),m=!!(code&0x40000000),srid=null;
      if(code&0x20000000)srid=u32();
      code&=0x1fffffff;
      const iso=Math.floor(code/1000);if(iso===1||iso===3)z=true;if(iso===2||iso===3)m=true;if(iso>3)bad('This geometry type (curves or surfaces) is not supported.');
      const type=code%1000;if(type<1||type>7)bad('This geometry type (curves or surfaces) is not supported.');
      const dims=2+(z?1:0)+(m?1:0);
      const point=()=>{need(8*dims);const c=[];for(let i=0;i<dims;i++){c.push(v.getFloat64(p,le));p+=8;}total+=dims;if(total>4e6)bad('This file holds too many coordinates to convert here.');return c;};
      const count=min=>{const n=u32();if(n*min>v.byteLength-p)bad('The geometry data is cut short.');return n;};
      const line=()=>Array.from({length:count(8*dims)},point);
      const g={type:NAMES[type],z,m};if(srid!==null)g.srid=srid;
      if(type===1){const c=point();g.coordinates=c.every(Number.isNaN)?[]:c;}
      else if(type===2)g.coordinates=line();
      else if(type===3)g.coordinates=Array.from({length:count(4)},line);
      else{
        g.parts=Array.from({length:count(5)},()=>geometry(depth+1));
        if(type<7&&g.parts.some(x=>x.type!==NAMES[type-3]))bad('A multi-part geometry holds the wrong kind of part.');
      }
      return g;
    }
    const out=[];
    while(p<v.byteLength){out.push(geometry(0));if(out.length>500000)bad('This file holds too many geometries.');}
    return out;
  }
  function read(bytes){
    if(!bytes.length)bad('This file is empty.');
    let list;
    if(bytes[0]===0||bytes[0]===1)list=decode(bytes);
    else{
      // hex text, one or more geometries, optionally as PostgreSQL prints them
      const words=new TextDecoder().decode(bytes).split(/[\s,;]+/).map(w=>w.replace(/^["']+|["']+$/g,'').replace(/^(\\\\?x|0x)/i,'')).filter(Boolean);
      list=[];
      for(const w of words){
        if(!/^0[01][0-9a-fA-F]+$/.test(w)||w.length%2)bad('This is neither binary WKB nor hex text.');
        const b=new Uint8Array(w.length/2);for(let i=0;i<b.length;i++)b[i]=parseInt(w.substr(i*2,2),16);
        list.push(...decode(b));
      }
    }
    if(!list.length)bad();
    return list;
  }
  function wktBody(g){
    const pt=c=>c.map(x=>String(x)).join(' '),line=l=>l.length?'('+l.map(pt).join(', ')+')':'EMPTY';
    const rings=r=>r.length?'('+r.map(line).join(', ')+')':'EMPTY';
    if(g.type==='Point')return g.coordinates.length?'('+pt(g.coordinates)+')':'EMPTY';
    if(g.type==='LineString')return line(g.coordinates);
    if(g.type==='Polygon')return rings(g.coordinates);
    if(!g.parts.length)return 'EMPTY';
    return '('+g.parts.map(x=>g.type==='GeometryCollection'?wkt(x,true):wktBody(x)).join(', ')+')';
  }
  const wkt=(g,inner)=>(!inner&&g.srid!==undefined?'SRID='+g.srid+';':'')+g.type.toUpperCase()+(g.z||g.m?' '+(g.z?'Z':'')+(g.m?'M':''):'')+' '+wktBody(g);
  // GeoJSON positions hold x, y and height; measure values have no place there
  function geo(g){
    if(g.type==='GeometryCollection')return {type:g.type,geometries:g.parts.map(geo)};
    const pos=c=>{const out=c.slice(0,g.z?3:2);if(out.some(x=>!Number.isFinite(x)))bad('A coordinate is not a finite number, which GeoJSON cannot hold. Try WKT.');return out;};
    if(g.parts){const sub=g.parts.map(x=>geo(x).coordinates);return {type:g.type,coordinates:sub.filter(c=>c.length)};}
    const c=g.coordinates;
    return {type:g.type,coordinates:g.type==='Point'?(c.length?pos(c):[]):g.type==='LineString'?c.map(pos):c.map(r=>r.map(pos))};
  }
  window.ConvertWkb=async function(file,target){
    if(file.size>30*1024*1024)bad('This file is too large (30 MB limit).');
    const list=read(new Uint8Array(await file.arrayBuffer()));
    if(target==='wkt')return new Blob([list.map(g=>wkt(g)).join('\n')+'\n'],{type:'text/plain'});
    const features=list.map(g=>({type:'Feature',properties:g.srid!==undefined?{srid:g.srid}:{},geometry:geo(g)}));
    return new Blob([JSON.stringify({type:'FeatureCollection',features})],{type:'application/geo+json'});
  };
})();
