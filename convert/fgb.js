// FlatGeobuf (.fgb) map layers to GeoJSON or CSV (WKT geometry). Measure values are not carried over.
(function(){
  const bad=m=>{throw new Error(m||'This FlatGeobuf file is damaged or cut off.');};
  const TYPES=['Unknown','Point','LineString','Polygon','MultiPoint','MultiLineString','MultiPolygon','GeometryCollection'];
  function read(buf){
    const u=new Uint8Array(buf),v=new DataView(buf),utf=new TextDecoder();
    if(u.length<12||u[0]!==0x66||u[1]!==0x67||u[2]!==0x62||u[3]!==3||u[4]!==0x66||u[5]!==0x67||u[6]!==0x62)bad('This is not a FlatGeobuf (version 3) file.');
    const need=(p,n)=>{if(p<0||p+n>u.length)bad();};
    const u32=p=>{need(p,4);return v.getUint32(p,true);};
    const field=(t,i)=>{need(t,4);const vt=t-v.getInt32(t,true);need(vt,4);const len=v.getUint16(vt,true);if(4+2*i>=len)return 0;need(vt+4+2*i,2);const o=v.getUint16(vt+4+2*i,true);return o?t+o:0;};
    const table=p=>p+u32(p);
    const vector=(t,i,size)=>{const p=field(t,i);if(!p)return null;const at=p+u32(p),n=u32(at);need(at+4,n*size);return {at:at+4,n};};
    const string=(t,i)=>{const s=vector(t,i,1);return s?utf.decode(u.subarray(s.at,s.at+s.n)):undefined;};
    const byte=(t,i,d)=>{const p=field(t,i);if(!p)return d;need(p,1);return u[p];};
    const columnList=(t,i)=>{const s=vector(t,i,4);return s?Array.from({length:s.n},(_,k)=>{const c=table(s.at+4*k);return {name:string(c,0)||'column_'+(k+1),type:byte(c,1,0)};}):null;};
    const headerSize=u32(8),h=table(12),headerEnd=12+headerSize;need(12,headerSize);
    const columns=columnList(h,7)||[],geometryType=byte(h,2,0);
    const countAt=field(h,8),count=countAt?Number(v.getBigUint64(countAt,true)):0;
    const nodeAt=field(h,9),node=nodeAt?v.getUint16(nodeAt,true):16;
    let crs=null;const crsAt=field(h,10);if(crsAt){const c=table(crsAt),code=field(c,1);crs={org:string(c,0),code:code?v.getInt32(code,true):0,name:string(c,2),wkt:string(c,4)};}
    let at=headerEnd;
    if(node>0&&count>0){let n=count,total=n;const size=Math.max(2,node);do{n=Math.ceil(n/size);total+=n;}while(n!==1);at+=total*40;if(at>u.length)bad();}
    let points=0;
    function geometry(g,hint,hasZ,depth){
      if(depth>8)bad();
      const type=byte(g,6,0)||hint;if(type>7)bad('This layer holds curved or surface geometry, which GeoJSON cannot express.');
      if(type===6||type===7){
        const parts=vector(g,7,4),list=parts?Array.from({length:parts.n},(_,k)=>geometry(table(parts.at+4*k),type===6?3:0,hasZ,depth+1)):[];
        return type===6?{type:'MultiPolygon',coordinates:list.map(p=>p.coordinates)}:{type:'GeometryCollection',geometries:list};
      }
      const xy=vector(g,1,8),z=hasZ?vector(g,2,8):null,n=xy?xy.n/2:0;
      if((points+=n)>5e6)bad('This layer is too large to convert here.');
      const list=Array.from({length:n},(_,k)=>{const p=[v.getFloat64(xy.at+16*k,true),v.getFloat64(xy.at+16*k+8,true)];if(z&&k<z.n)p.push(v.getFloat64(z.at+8*k,true));return p;});
      const ends=vector(g,0,4),split=()=>{if(!ends||!ends.n)return [list];let from=0;return Array.from({length:ends.n},(_,k)=>{const to=u32(ends.at+4*k);if(to<from||to>n)bad();const part=list.slice(from,to);from=to;return part;});};
      if(type===1)return {type:'Point',coordinates:list[0]||[]};
      if(type===2)return {type:'LineString',coordinates:list};
      if(type===4)return {type:'MultiPoint',coordinates:list};
      if(type===3)return {type:'Polygon',coordinates:split()};
      if(type===5)return {type:'MultiLineString',coordinates:split()};
      bad('This layer holds a geometry type this converter cannot read.');
    }
    function properties(f,cols){
      const out={},data=vector(f,1,1);
      for(const c of cols)out[c.name]=null;
      if(!data)return out;
      let p=data.at;const end=data.at+data.n;
      const take=n=>{if(p+n>end)bad();const at=p;p+=n;return at;};
      // some writers leave one padding byte inside the property block
      while(p+2<=end){
        const c=cols[v.getUint16(take(2),true)];if(!c)bad();
        let x;const t=c.type;
        if(t===0)x=v.getInt8(take(1));else if(t===1)x=u[take(1)];else if(t===2)x=!!u[take(1)];else if(t===3)x=v.getInt16(take(2),true);else if(t===4)x=v.getUint16(take(2),true);
        else if(t===5)x=v.getInt32(take(4),true);else if(t===6)x=v.getUint32(take(4),true);
        else if(t===7||t===8){const b=t===7?v.getBigInt64(take(8),true):v.getBigUint64(take(8),true);x=Number.isSafeInteger(Number(b))?Number(b):String(b);}
        else if(t===9){const f32=v.getFloat32(take(4),true);x=f32;for(let d=1;d<10;d++){const s=Number(f32.toPrecision(d));if(Math.fround(s)===f32){x=s;break;}}}
        else if(t===10)x=v.getFloat64(take(8),true);
        else if(t>=11&&t<=14){const n=v.getUint32(take(4),true),a=take(n),bytes=u.subarray(a,a+n);
          if(t===14){let s='';for(let i=0;i<bytes.length;i+=8192)s+=String.fromCharCode(...bytes.subarray(i,i+8192));x=btoa(s);}
          else{x=utf.decode(bytes);if(t===12){try{x=JSON.parse(x);}catch(e){}}}}
        else bad('This layer uses a column type this converter cannot read.');
        out[c.name]=x;
      }
      return out;
    }
    const hasZ=!!byte(h,3,0),features=[];
    while(at<u.length){
      const size=u32(at);need(at+4,size);const f=table(at+4),g=field(f,0),own=columnList(f,2)||columns;
      features.push({type:'Feature',properties:properties(f,own),geometry:g?geometry(table(g),geometryType,hasZ,0):null});
      at+=4+size;
      if(features.length>1e6)bad('This layer is too large to convert here.');
    }
    if(count&&features.length!==count)bad();
    return {name:string(h,0),title:string(h,11),crs,columns,features};
  }
  const pos=p=>p.join(' ');
  const ring=a=>'('+a.map(pos).join(', ')+')';
  function wkt(g){
    if(!g)return '';
    const name=g.type.toUpperCase();
    if(g.type==='GeometryCollection')return g.geometries.length?name+' ('+g.geometries.map(wkt).join(', ')+')':name+' EMPTY';
    const c=g.coordinates;if(!c.length)return name+' EMPTY';
    const z=a=>Array.isArray(a[0])?z(a[0]):a.length>2;
    const head=name+(z(c)?' Z':'')+' ';
    if(g.type==='Point')return head+'('+pos(c)+')';
    if(g.type==='LineString'||g.type==='MultiPoint')return head+ring(c);
    if(g.type==='Polygon'||g.type==='MultiLineString')return head+'('+c.map(ring).join(', ')+')';
    return head+'('+c.map(p=>'('+p.map(ring).join(', ')+')').join(', ')+')';
  }
  const q=x=>{if(x===null||x===undefined)return '';if(typeof x==='number'||typeof x==='boolean')return String(x);let s=typeof x==='object'?JSON.stringify(x):String(x);if(/^[=+\-@\t\r]/.test(s)&&Number.isNaN(Number(s)))s="'"+s;return /[",\r\n]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s;};
  window.ConvertFgb=async function(file,target){
    if(file.size>150*1024*1024)bad('This file is too large to convert here.');
    let d;try{d=read(await file.arrayBuffer());}catch(e){if(e instanceof RangeError)bad();throw e;}
    if(target==='csv'){
      const names=[...new Set([...d.columns.map(c=>c.name),...d.features.flatMap(f=>Object.keys(f.properties))])];
      let geom='geometry_wkt';while(names.includes(geom))geom+='_';
      const out=[[...names,geom].map(q).join(',')+'\r\n'];
      for(const f of d.features)out.push([...names.map(n=>q(f.properties[n])),q(wkt(f.geometry))].join(',')+'\r\n');
      return new Blob(out,{type:'text/csv'});
    }
    const head={type:'FeatureCollection'};if(d.name)head.name=d.name;
    // GeoJSON assumes longitude/latitude; other systems are named so the numbers are not misread
    if(d.crs&&d.crs.code&&d.crs.code!==4326)head.crs={type:'name',properties:{name:'urn:ogc:def:crs:'+(d.crs.org||'EPSG')+'::'+d.crs.code}};
    const parts=[JSON.stringify(head).slice(0,-1)+',"features":['];
    d.features.forEach((f,i)=>parts.push((i?',\n':'\n')+JSON.stringify(f)));
    parts.push('\n]}\n');return new Blob(parts,{type:'application/geo+json'});
  };
})();
