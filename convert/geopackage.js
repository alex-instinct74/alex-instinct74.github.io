// GeoPackage (.gpkg), KMZ and Chrome .crx containers, read on this device
(function(){
  function wkb(v,o){
    const le=v.getUint8(o.i++)===1,u=()=>{const n=v.getUint32(o.i,le);o.i+=4;return n;},d=()=>{const n=v.getFloat64(o.i,le);o.i+=8;return n;};
    let t=u(),z=!!(t&0x80000000),m=!!(t&0x40000000);if(t&0x20000000)o.i+=4;t&=0x0fffffff;
    if(t>=1000){const k=Math.floor(t/1000);z=k===1||k===3;m=k===2||k===3;t%=1000;}
    const point=()=>{const p=[d(),d()];if(z)p.push(d());if(m)d();return p;},count=()=>{const n=u();if(n>(v.byteLength-o.i)/4)throw Error('This GeoPackage has a damaged shape.');return n;};
    const line=()=>Array.from({length:count()},point),parts=()=>Array.from({length:count()},()=>wkb(v,o));
    if(t===1){const p=point();return {type:'Point',coordinates:isNaN(p[0])?[]:p};}
    if(t===2)return {type:'LineString',coordinates:line()};
    if(t===3)return {type:'Polygon',coordinates:Array.from({length:count()},line)};
    if(t===4||t===5||t===6)return {type:['MultiPoint','MultiLineString','MultiPolygon'][t-4],coordinates:parts().map(g=>g.coordinates)};
    if(t===7)return {type:'GeometryCollection',geometries:parts()};
    throw Error('This GeoPackage uses curved shapes, which are not supported.');
  }
  function geometry(blob){
    if(!blob||blob.length<8||blob[0]!==71||blob[1]!==80)return null;
    if(blob[3]&0x10)return null;
    const env=[0,32,48,48,64][(blob[3]>>1)&7];if(env===undefined)throw Error('This GeoPackage has a damaged shape.');
    return wkb(new DataView(blob.buffer,blob.byteOffset,blob.byteLength),{i:8+env});
  }
  const move=(g,f)=>{if(!g)return g;if(g.geometries)return {...g,geometries:g.geometries.map(x=>move(x,f))};const walk=c=>typeof c[0]==='number'?[...f([c[0],c[1]]),...c.slice(2)]:c.map(walk);return {...g,coordinates:walk(g.coordinates)};};
  const nums=c=>c.map(n=>String(n)).join(' ');
  function wkt(g){
    if(!g)return '';const list=c=>'('+c.map(nums).join(', ')+')',rings=c=>'('+c.map(list).join(', ')+')';
    if(g.type==='GeometryCollection')return 'GEOMETRYCOLLECTION ('+g.geometries.map(wkt).join(', ')+')';
    const c=g.coordinates,N=g.type.toUpperCase();if(!c.length)return N+' EMPTY';
    return N+' '+(g.type==='Point'?'('+nums(c)+')':g.type==='LineString'?list(c):g.type==='Polygon'?rings(c):g.type==='MultiPoint'?list(c):g.type==='MultiLineString'?rings(c):'('+c.map(rings).join(', ')+')');
  }
  const q=s=>'"'+String(s).replace(/"/g,'""')+'"';
  const cell=v=>{v=v===null?'':String(v);if(/^[=+@\t\r]|^-(?![\d.])/.test(v))v="'"+v;return /[",\r\n]/.test(v)?'"'+v.replace(/"/g,'""')+'"':v;};
  async function gpkg(db,target){
    const rows=sql=>{const r=db.exec(sql);return r.length?r[0].values:[];};
    let layers;try{layers=rows("SELECT c.table_name,g.column_name,g.srs_id FROM gpkg_contents c JOIN gpkg_geometry_columns g ON g.table_name=c.table_name WHERE c.data_type='features' ORDER BY c.table_name");}catch{throw Error('This is not a GeoPackage file.');}
    if(!layers.length)throw Error('This GeoPackage has no vector layers (it may hold only map tiles).');
    const features=[];let proj4=null;
    for(const [table,column,srs] of layers){
      let f=null;
      if(srs!==4326&&srs!==0&&srs!==-1){
        const def=rows('SELECT organization,organization_coordsys_id,definition FROM gpkg_spatial_ref_sys WHERE srs_id='+Number(srs))[0];
        if(!def)throw Error('A layer uses a map projection that is not described in the file.');
        if(!(String(def[0]).toUpperCase()==='EPSG'&&def[1]===4326)){
          proj4=proj4||(await import('https://cdn.jsdelivr.net/npm/proj4@2.15.0/+esm')).default;
          try{const t=String(def[0]).toUpperCase()==='EPSG'&&def[1]===3857?proj4('EPSG:3857','EPSG:4326'):proj4(def[2],'EPSG:4326');f=c=>t.forward(c);f([0,0]);}
          catch{throw Error('The map projection of layer "'+table+'" is not supported.');}
        }
      }
      const res=db.exec('SELECT * FROM '+q(table));if(!res.length)continue;
      const cols=res[0].columns,gi=cols.findIndex(c=>c.toLowerCase()===String(column).toLowerCase());
      for(const r of res[0].values){
        if(features.length>=200000)throw Error('This GeoPackage has more than 200,000 features.');
        let g=geometry(r[gi]);if(g&&f)g=move(g,f);
        const props={};cols.forEach((c,i)=>{if(i!==gi)props[c]=r[i] instanceof Uint8Array?null:r[i];});
        features.push({type:'Feature',layer:table,geometry:g,properties:props});
      }
    }
    if(!features.length)throw Error('The layers in this GeoPackage are empty.');
    if(target==='geojson')return new Blob([JSON.stringify({type:'FeatureCollection',features:features.map(x=>({type:'Feature',geometry:x.geometry,properties:layers.length>1?{layer:x.layer,...x.properties}:x.properties}))})+'\n'],{type:'application/geo+json'});
    const keys=[...new Set(features.flatMap(x=>Object.keys(x.properties)))];
    const table=[['layer',...keys,'geometry_wkt'],...features.map(x=>[x.layer,...keys.map(k=>x.properties[k]??null),wkt(x.geometry)])];
    return new Blob([table.map(r=>r.map(cell).join(',')).join('\r\n')+'\r\n'],{type:'text/csv'});
  }
  window.ConvertGeoPackage=async function(file,SQL,target){
    if(file.size>48*1024*1024)throw Error('GeoPackage files are limited to 48 MB.');
    let db;try{db=new SQL.Database(new Uint8Array(await file.arrayBuffer()));return await gpkg(db,target);}
    finally{if(db)db.close();}
  };
  window.ReadKmz=async function(file){
    let zip;try{zip=await window.JSZip.loadAsync(await file.arrayBuffer());}catch{throw Error('This is not a KMZ file.');}
    const names=Object.keys(zip.files).filter(n=>/\.kml$/i.test(n)&&!zip.files[n].dir).sort((a,b)=>(b.toLowerCase()==='doc.kml')-(a.toLowerCase()==='doc.kml')||a.split('/').length-b.split('/').length);
    if(!names.length)throw Error('This KMZ has no KML map inside.');
    return zip.files[names[0]].async('uint8array');
  };
  // a .crx is a signed header followed by an ordinary ZIP
  window.StripCrx=async function(file){
    const h=new Uint8Array(await file.slice(0,16).arrayBuffer()),v=new DataView(h.buffer);
    if(h.length<12||String.fromCharCode(h[0],h[1],h[2],h[3])!=='Cr24')throw Error('This is not a Chrome extension (.crx) file.');
    const version=v.getUint32(4,true),start=version===3?12+v.getUint32(8,true):version===2?16+v.getUint32(8,true)+v.getUint32(12,true):0;
    if(!start||start>=file.size)throw Error('This .crx file is not supported or is cut off.');
    return file.slice(start);
  };
})();
