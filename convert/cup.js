// SeeYou waypoint files (.cup) to GPX, KML or a decimal-degree CSV
(function(){
  const bad=m=>{throw Error(m||'This is not a SeeYou .cup waypoint file.');};
  const fields=l=>{const out=[];let s='',q=false;for(let i=0;i<l.length;i++){const c=l[i];if(q){if(c==='"'){if(l[i+1]==='"'){s+='"';i++;}else q=false;}else s+=c;}else if(c==='"'&&!s.trim()){q=true;s='';}else if(c===','){out.push(s.trim());s='';}else s+=c;}out.push(s.trim());return out;};
  const coord=(v,deg,pos,neg)=>{const m=new RegExp('^(\\d{'+deg+'})(\\d\\d(?:\\.\\d+)?)\\s*(['+pos+neg+'])$','i').exec(v);if(!m||+m[2]>=60)return null;const x=+m[1]+ +m[2]/60;return +(m[3].toUpperCase()===neg?-x:x).toFixed(6);};
  const metres=v=>{const m=/^(-?\d+(?:\.\d+)?)\s*(m|ft|nm|ml|km)?$/i.exec(v);if(!m)return null;return +(+m[1]*({ft:0.3048,nm:1852,ml:1609.344,km:1000}[(m[2]||'m').toLowerCase()]||1)).toFixed(1);};
  const STYLES=['unknown','waypoint','grass airfield','outlanding','gliding airfield','solid airfield','mountain pass','mountain top','transmitter mast','VOR','NDB','cooling tower','dam','tunnel','bridge','power plant','castle','intersection','marker','control point','PG take off','PG landing'];
  async function read(file){
    const buf=await file.arrayBuffer();let text;
    // older exports are Windows-1252 rather than UTF-8
    try{text=new TextDecoder('utf-8',{fatal:true}).decode(buf);}catch{text=new TextDecoder('windows-1252').decode(buf);}
    const lines=text.replace(/^\uFEFF/,'').split(/\r\n|\r|\n/);
    let cols=['name','code','country','lat','lon','elev','style','rwdir','rwlen','freq','desc'],first=true;
    const points=[];let skipped=0;
    for(const line of lines){
      if(/^-+\s*Related Tasks\s*-+/i.test(line.trim()))break;
      if(!line.trim()||line.startsWith('*'))continue;
      const f=fields(line);
      if(first){first=false;const h=f.map(x=>x.toLowerCase());if(h.includes('lat')&&h.includes('lon')){cols=h;continue;}}
      const get=k=>{const i=cols.indexOf(k);return i<0?'':f[i]||'';};
      const lat=coord(get('lat'),2,'N','S'),lon=coord(get('lon'),3,'E','W');
      if(lat===null||lon===null||Math.abs(lat)>90||Math.abs(lon)>180){skipped++;continue;}
      const style=get('style');
      points.push({name:get('name'),code:get('code'),country:get('country'),latitude:lat,longitude:lon,elevation_m:metres(get('elev')),style:STYLES[+style]||style,
        runway_direction:get('rwdir'),runway_length_m:metres(get('rwlen')),runway_width_m:metres(get('rwwidth')),frequency:get('freq'),description:get('desc')});
    }
    if(!points.length)bad();
    if(skipped>points.length)bad('Most rows in this file do not have readable coordinates.');
    return {points,skipped};
  }
  const x=s=>String(s).replace(/[^\t\n\r\x20-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu,'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
  const about=p=>[p.style,p.runway_length_m?'runway '+p.runway_length_m+' m'+(p.runway_direction?' heading '+p.runway_direction:''):'',p.frequency?'frequency '+p.frequency:'',p.description].filter(Boolean).join('; ');
  window.ConvertCup=async function(file,target){
    if(file.size>30*1024*1024)bad('This file is too large to convert here.');
    const {points}=await read(file);
    if(target==='gpx')return new Blob(['<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="Convert" xmlns="http://www.topografix.com/GPX/1/1">\n'+points.map(p=>'  <wpt lat="'+p.latitude+'" lon="'+p.longitude+'">'+(p.elevation_m===null?'':'<ele>'+p.elevation_m+'</ele>')+'<name>'+x(p.name)+'</name>'+(p.code?'<cmt>'+x(p.code)+'</cmt>':'')+'<desc>'+x(about(p))+'</desc></wpt>').join('\n')+'\n</gpx>\n'],{type:'application/gpx+xml'});
    if(target==='kml')return new Blob(['<?xml version="1.0" encoding="UTF-8"?>\n<kml xmlns="http://www.opengis.net/kml/2.2"><Document>\n'+points.map(p=>'  <Placemark><name>'+x(p.name)+'</name><description>'+x(about(p))+'</description><Point><coordinates>'+p.longitude+','+p.latitude+(p.elevation_m===null?'':','+p.elevation_m)+'</coordinates></Point></Placemark>').join('\n')+'\n</Document></kml>\n'],{type:'application/vnd.google-earth.kml+xml'});
    const cols=Object.keys(points[0]);
    const cell=v=>{let s=String(v??'');if(typeof v==='string'&&/^[=+\-@\t\r]/.test(s))s="'"+s;return /[",\r\n]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s;};
    return new Blob(['\uFEFF'+[cols.join(','),...points.map(p=>cols.map(c=>cell(p[c])).join(','))].join('\r\n')+'\r\n'],{type:'text/csv'});
  };
})();
