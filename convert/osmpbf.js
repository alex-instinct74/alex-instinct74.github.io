// OpenStreetMap extracts (.osm.pbf) to GeoJSON or OSM XML, read on this device
(function(){
  const bad=m=>{throw Error(m||'This is not an OpenStreetMap .osm.pbf file. (Map vector tiles, which also use .pbf, are not supported.)');};
  const dec=new TextDecoder();
  // minimal protobuf reader over one message
  function reader(b){
    let p=0;
    const varint=()=>{let x=0,m=1;for(;;){if(p>=b.length)bad();const c=b[p++];x+=(c&127)*m;if(c<128)return x;m*=128;if(m>2**70)bad();}};
    return {
      more:()=>p<b.length,varint,
      key(){const k=varint();return [Math.floor(k/8),k&7];},
      bytes(){const n=varint();if(p+n>b.length)bad();const s=b.subarray(p,p+n);p+=n;return s;},
      skip(t){if(t===0)varint();else if(t===2)this.bytes();else if(t===5)p+=4;else if(t===1)p+=8;else bad();}
    };
  }
  const zig=u=>u%2?-(u+1)/2:u/2;
  // int64 fields are two's complement; only small negatives occur
  const signed=u=>u>=2**63?u-2**64:u;
  const packed=(b,f)=>{const r=reader(b),out=[];while(r.more())out.push(f?f(r.varint()):r.varint());return out;};
  const delta=b=>{let a=0;return packed(b,u=>a+=zig(u));};
  async function inflate(z,size){
    const s=new Blob([z]).stream().pipeThrough(new DecompressionStream('deflate'));
    const out=new Uint8Array(await new Response(s).arrayBuffer());if(out.length!==size)bad('A block in this file is damaged.');return out;
  }
  const TYPES=['node','way','relation'];
  async function read(file){
    const buf=await file.arrayBuffer(),v=new DataView(buf),u8=new Uint8Array(buf);
    const nodes=[],ways=[],relations=[];let p=0,blocks=0,count=0;
    const limit=()=>{if(++count>3e6)bad('This extract has more than 3 million objects, too many to convert in a browser. Try a smaller area.');};
    while(p+4<=u8.length){
      const hl=v.getUint32(p);p+=4;if(hl>65536||p+hl>u8.length)bad();
      let type='',size=0;const h=reader(u8.subarray(p,p+hl));p+=hl;
      while(h.more()){const [f,t]=h.key();if(f===1)type=dec.decode(h.bytes());else if(f===3)size=h.varint();else h.skip(t);}
      if(!blocks&&type!=='OSMHeader')bad();
      if(size>33554432||p+size>u8.length)bad('This file is cut off or damaged.');
      const br=reader(u8.subarray(p,p+size));p+=size;blocks++;
      let raw=null,zdata=null,rawSize=0;
      while(br.more()){const [f,t]=br.key();if(f===1)raw=br.bytes();else if(f===2)rawSize=br.varint();else if(f===3)zdata=br.bytes();else if(f>=4&&f<=7)bad('This file uses a compression this converter does not read.');else br.skip(t);}
      if(rawSize>67108864)bad();
      const data=raw||(zdata?await inflate(zdata,rawSize):bad());
      if(type==='OSMHeader'){
        const r=reader(data);while(r.more()){const [f,t]=r.key();if(f===4){const s=dec.decode(r.bytes());if(!['OsmSchema-V0.6','DenseNodes','HistoricalInformation'].includes(s))bad('This file needs a feature this converter does not have: '+s);}else r.skip(t);}
        continue;
      }
      if(type!=='OSMData')continue;
      let strings=[],groups=[],gran=100,latOff=0,lonOff=0;
      const pb=reader(data);
      while(pb.more()){const [f,t]=pb.key();
        if(f===1){const s=reader(pb.bytes());while(s.more()){const [g,u]=s.key();if(g===1)strings.push(dec.decode(s.bytes()));else s.skip(u);}}
        else if(f===2)groups.push(pb.bytes());else if(f===17)gran=pb.varint();else if(f===19)latOff=signed(pb.varint());else if(f===20)lonOff=signed(pb.varint());else pb.skip(t);}
      const str=i=>strings[i]??bad();
      const coord=(off,x)=>Math.round((off+gran*x)/100)/1e7;
      const tagsOf=(k,vals)=>{const o=[];for(let i=0;i<k.length;i++)o.push([str(k[i]),str(vals[i])]);return o;};
      for(const g of groups){
        const gr=reader(g);
        while(gr.more()){const [f,t]=gr.key();if(t!==2){gr.skip(t);continue;}
          const m=reader(gr.bytes());
          if(f===2){ // dense nodes
            let ids=[],lats=[],lons=[],kv=[];
            while(m.more()){const [a,u]=m.key();if(a===1)ids=delta(m.bytes());else if(a===8)lats=delta(m.bytes());else if(a===9)lons=delta(m.bytes());else if(a===10)kv=packed(m.bytes());else m.skip(u);}
            if(lats.length!==ids.length||lons.length!==ids.length)bad();
            let k=0;
            for(let i=0;i<ids.length;i++){const tags=[];if(kv.length){while(kv[k]){tags.push([str(kv[k]),str(kv[k+1])]);k+=2;}k++;}limit();nodes.push({id:ids[i],lat:coord(latOff,lats[i]),lon:coord(lonOff,lons[i]),tags});}
          }else{
            let id=0,k=[],vals=[],lat=0,lon=0,refs=[],roles=[],types=[];
            while(m.more()){const [a,u]=m.key();
              if(a===1)id=f===1?zig(m.varint()):signed(m.varint());else if(a===2)k=packed(m.bytes());else if(a===3)vals=packed(m.bytes());
              else if(f===1&&a===8)lat=zig(m.varint());else if(f===1&&a===9)lon=zig(m.varint());
              else if(f===3&&a===8&&u===2)refs=delta(m.bytes());else if(f===4&&a===8&&u===2)roles=packed(m.bytes());else if(f===4&&a===9)refs=delta(m.bytes());else if(f===4&&a===10)types=packed(m.bytes());else m.skip(u);}
            limit();
            if(f===1)nodes.push({id,lat:coord(latOff,lat),lon:coord(lonOff,lon),tags:tagsOf(k,vals)});
            else if(f===3)ways.push({id,refs,tags:tagsOf(k,vals)});
            else if(f===4)relations.push({id,members:refs.map((ref,i)=>({type:TYPES[types[i]]||bad(),ref,role:str(roles[i])})),tags:tagsOf(k,vals)});
          }
        }
      }
    }
    if(!blocks)bad();
    if(!nodes.length&&!ways.length&&!relations.length)bad('This extract has no map objects.');
    return {nodes,ways,relations};
  }
  const x=s=>String(s).replace(/[^\t\n\r\x20-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu,'').replace(/[&<>"\t\n\r]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;','\t':'&#9;','\n':'&#10;','\r':'&#13;'}[c]));
  const AREA=['building','landuse','leisure','amenity','natural','water','shop','tourism','man_made','area'];
  function geojson(d){
    const where=new Map(d.nodes.map(n=>[n.id,[n.lon,n.lat]]));
    const parts=['{"type":"FeatureCollection","features":['];let chunk=[],first=true;
    const add=(type,id,tags,geometry)=>{chunk.push(JSON.stringify({type:'Feature',id:type+'/'+id,properties:Object.fromEntries(tags),geometry}));if(chunk.length===5000)flush();};
    const flush=()=>{if(chunk.length){parts.push((first?'\n':',\n')+chunk.join(',\n'));first=false;chunk=[];}};
    for(const n of d.nodes)if(n.tags.length)add('node',n.id,n.tags,{type:'Point',coordinates:[n.lon,n.lat]});
    for(const w of d.ways){
      const c=w.refs.map(r=>where.get(r)).filter(Boolean);if(c.length<2)continue;
      const t=Object.fromEntries(w.tags),closed=c.length>3&&w.refs.length===c.length&&w.refs[0]===w.refs[w.refs.length-1];
      const area=closed&&t.area!=='no'&&AREA.some(k=>t[k]&&!(k==='natural'&&t[k]==='coastline'));
      add('way',w.id,w.tags,area?{type:'Polygon',coordinates:[c]}:{type:'LineString',coordinates:c});
    }
    flush();parts.push('\n]}\n');
    return new Blob(parts,{type:'application/geo+json'});
  }
  function osmXml(d){
    const parts=['<?xml version="1.0" encoding="UTF-8"?>\n<osm version="0.6" generator="Convert">\n'];let chunk=[];
    const add=s=>{chunk.push(s);if(chunk.length===5000){parts.push(chunk.join(''));chunk=[];}};
    const tags=t=>t.map(([k,v])=>'    <tag k="'+x(k)+'" v="'+x(v)+'"/>\n').join('');
    const el=(name,attrs,body)=>add('  <'+name+attrs+(body?'>\n'+body+'  </'+name+'>\n':'/>\n'));
    for(const n of d.nodes)el('node',' id="'+n.id+'" lat="'+n.lat.toFixed(7)+'" lon="'+n.lon.toFixed(7)+'"',tags(n.tags));
    for(const w of d.ways)el('way',' id="'+w.id+'"',w.refs.map(r=>'    <nd ref="'+r+'"/>\n').join('')+tags(w.tags));
    for(const r of d.relations)el('relation',' id="'+r.id+'"',r.members.map(m=>'    <member type="'+m.type+'" ref="'+m.ref+'" role="'+x(m.role)+'"/>\n').join('')+tags(r.tags));
    parts.push(chunk.join(''),'</osm>\n');
    return new Blob(parts,{type:'application/xml'});
  }
  window.ConvertOsmPbf=async function(file,target){
    if(file.size>60*1024*1024)bad('Extracts are limited to 60 MB here. Try a smaller area.');
    const d=await read(file);
    return target==='osm'?osmXml(d):geojson(d);
  };
})();
