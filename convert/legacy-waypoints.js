(function(){
  'use strict';
  const maxBytes=8*1024*1024,maxPoints=60000, decimal=/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/;
  const control=/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/;
  const ansi=new TextDecoder('windows-1252'), utf=new TextDecoder('utf-8',{fatal:true});
  function decode(bytes,isXML){
    if(bytes[0]===255&&bytes[1]===254||bytes[0]===254&&bytes[1]===255){
      return new TextDecoder(bytes[0]===255?'utf-16le':'utf-16be',{fatal:true}).decode(bytes);
    }
    if(isXML){
      const encoding=/^<\?xml\s[^?]*?\bencoding\s*=\s*['"]([^'"]+)['"]/i.exec(ansi.decode(bytes.subarray(0,240)))?.[1].toLowerCase();
      if(['windows-1252','cp1252'].includes(encoding)) return ansi.decode(bytes);
      if(encoding==='iso-8859-1'){
        let text='';for(let i=0;i<bytes.length;i+=8192)text+=String.fromCharCode(...bytes.subarray(i,i+8192));
        return text;
      }
      if(encoding&&!['utf-8','utf8','us-ascii','ascii'].includes(encoding)) throw Error('Unsupported Geocaching LOC character encoding.');
      return utf.decode(bytes);
    }
    try{return utf.decode(bytes);}catch(_){return ansi.decode(bytes);}
  }
  function num(s,where){
    s=(s??'').trim();const n=Number(s);
    if(!decimal.test(s)||!Number.isFinite(n))throw Error('Invalid number in '+where+'.');
    return n||0;
  }
  function key(s,where){
    const t=(s??'').trim();
    if(!/^-?\d{1,9}$/.test(t))throw Error('Invalid record number in '+where+'.');
    return String(Number(t));
  }
  function pos(lat,lon,where){
    const a=num(lat,where),b=num(lon,where);
    if(Math.abs(a)>90||Math.abs(b)>180)throw Error('Coordinates out of range in '+where+'.');
    return {lat:a,lon:b};
  }
  function word(s){return (s||'').replace(/\u00d1/g,',');}
  function readOzi(text,route){
    const lines=text.split(/\r\n|\n|\r/);
    const header=route?/^OziExplorer Route File Version 1\.0$/i:/^OziExplorer Waypoint File Version 1\.1$/i;
    const label=route?'OziExplorer RTE 1.0':'OziExplorer WPT 1.1';
    if(lines.length<4||!header.test(lines[0].trim()))throw Error('Expected '+label+', not another '+(route?'RTE':'WPT')+' format.');
    if(!/^WGS\s*84$/i.test(lines[1].trim()))throw Error(label+' requires WGS 84 coordinates.');
    if(control.test(text))throw Error('Invalid control character in '+label+'.');
    const points=[], routes=[], seen=new Set(); let current=null,count=0;
    for(let i=4;i<lines.length;i++){
      if(!lines[i].trim())continue;
      const f=lines[i].split(','), where=label+' line '+(i+1);
      if(route&&f[0].trim()==='R'){
        const id=key(f[1],where);
        if(Number(id)<0)throw Error('Negative route number in '+where+'.');
        if(seen.has(id))throw Error('Duplicate route number in '+where+'.');
        if(routes.length>=maxPoints)throw Error('OziExplorer RTE is limited to 60,000 routes.');
        current={id,name:word(f[2]),desc:word(f[3]),points:[]}; routes.push(current); seen.add(id);continue;
      }
      if(++count>maxPoints)throw Error('Waypoint export is limited to 60,000 points.');
      if(route){
        if(f[0].trim()!=='W'||!current||key(f[1],where)!==current.id)throw Error('Unexpected route or waypoint record in '+where+'.');
        current.points.push({...pos(f[5],f[6],where),id:key(f[3],where),name:word(f[4]),desc:word(f[13])});
      }else{
        const feet=f[14]?.trim()?num(f[14],where):null,m=feet===null||feet===-777?null:feet*0.3048;
        if(m!==null&&Math.abs(m)>1e7)throw Error('Elevation out of range in '+where+'.');
        points.push({...pos(f[2],f[3],where),id:key(f[0],where),name:word(f[1]),desc:word(f[10]),ele:m});
      }
    }
    if(!count)throw Error('No points found in '+label+'.');
    return route?routes:points;
  }
  function locChild(parent,tag,required){
    const found=Array.from(parent.children).filter(e=>e.localName===tag&&!e.namespaceURI);
    if(found.length>1||required&&!found.length||found[0]?.children.length)throw Error('Invalid '+tag+' in a Geocaching LOC waypoint.');
    return found[0];
  }
  function readLOC(text){
    if(/<!DOCTYPE/i.test(text))throw Error('Geocaching LOC cannot contain a document type declaration.');
    const doc=new DOMParser().parseFromString(text,'application/xml'), r=doc.documentElement;
    if(!r||doc.getElementsByTagNameNS('*','parsererror').length||r.localName!=='loc'||r.namespaceURI||r.getAttribute('version')!=='1.0')throw Error('Expected Geocaching LOC 1.0 XML, not another LOC format.');
    const points=[];
    for(const p of r.children){
      if(p.localName!=='waypoint'||p.namespaceURI)continue;
      if(points.length>=maxPoints)throw Error('Waypoint export is limited to 60,000 points.');
      const coords=locChild(p,'coord',true),name=locChild(p,'name',true),type=locChild(p,'type',false);
      points.push({...pos(coords.getAttribute('lat'),coords.getAttribute('lon'),'Geocaching LOC waypoint '+(points.length+1)),id:name.getAttribute('id')||'',name:name.textContent,type:type?.textContent||''});
    }
    if(!points.length)throw Error('No waypoints found in Geocaching LOC.');
    return points;
  }
  function csvText(s){
    if(/^[\s\u0000-\u001f]*[=+\-@]|^[\t\r\n]/u.test(s))s="'"+s;
    return '"'+s.replace(/"/g,'""')+'"';
  }
  function xml(t){return t.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/\r/g,'&#13;');}
  function elem(tag,value){return value?'<'+tag+'>'+xml(value)+'</'+tag+'>':'';}
  function dec(v){return v.toFixed(13).replace(/\.?0+$/,'')||'0';}
  function ele(v){return v.toFixed(6).replace(/\.?0+$/,'')||'0';}
  function gpxPoint(p,tag,loc){
    const lon=dec(p.lon);
    return '<'+tag+' lat="'+dec(p.lat)+'" lon="'+(lon==='180'?'-180':lon)+'">'+
      (p.ele==null?'':'<ele>'+ele(p.ele)+'</ele>')+elem('name',loc?p.id:p.name)+elem('desc',loc?p.name:p.desc)+(loc?elem('type',p.type):'')+'</'+tag+'>';
  }
  window.ConvertLegacyWaypoints=async function(file,ext,target){
    if(file.size>maxBytes)throw Error('Waypoint files are limited to 8 MB.');
    const loc=ext==='loc',route=ext==='rte',bytes=new Uint8Array(await file.arrayBuffer());
    let text;
    try{text=decode(bytes,loc);}
    catch(err){if(err instanceof TypeError)throw Error(loc?'Expected Geocaching LOC XML in a supported text encoding, not binary LOC.':'Invalid OziExplorer waypoint text encoding.');throw err;}
    const data=loc?readLOC(text):readOzi(text,route);
    if(target==='csv'){
      const header=loc?'point,id,name,latitude,longitude,type':route?'route,route_name,route_description,stop,waypoint_id,name,latitude,longitude,description':'point,waypoint_id,name,latitude,longitude,elevation_m,description';
      const rows=[];
      if(route){
        for(const r of data){
          const prefix=[r.id,csvText(r.name),csvText(r.desc)];
          if(!r.points.length)rows.push([...prefix,'','','','','',''].join(','));
          else r.points.forEach((p,i)=>rows.push([...prefix,i+1,p.id,csvText(p.name),p.lat,p.lon,csvText(p.desc)].join(',')));
        }
      }
      else data.forEach((p,i)=>rows.push((loc?[i+1,csvText(p.id),csvText(p.name),p.lat,p.lon,csvText(p.type)]:[i+1,p.id,csvText(p.name),p.lat,p.lon,p.ele==null?'':ele(p.ele),csvText(p.desc)]).join(',')));
      return new Blob([header,'\r\n',rows.join('\r\n'),'\r\n'],{type:'text/csv;charset=utf-8'});
    }
    const body=route?data.map(r=>'<rte>'+elem('name',r.name)+elem('desc',r.desc)+'<number>'+Number(r.id)+'</number>\n'+r.points.map(p=>gpxPoint(p,'rtept',false)).join('\n')+'\n</rte>').join('\n'):data.map(p=>gpxPoint(p,'wpt',loc)).join('\n');
    return new Blob(['<?xml version="1.0" encoding="UTF-8"?>\n<gpx xmlns="http://www.topografix.com/GPX/1/1" version="1.1" creator="Convert">\n',body,'\n</gpx>\n'],{type:'application/gpx+xml;charset=utf-8'});
  };
})();
