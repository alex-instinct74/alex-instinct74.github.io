(()=>{
  'use strict';
  const TCX='http://www.garmin.com/xmlschemas/TrainingCenterDatabase/v2', EXT='http://www.garmin.com/xmlschemas/ActivityExtension/v2';
  const MAX=60000, cols=['time_utc','latitude_deg','longitude_deg','altitude_m','distance_m','heart_rate_bpm','cadence_per_min_as_recorded','speed_m_per_s','power_w','segment'];
  const nsChild=(n,t,ns=TCX)=>Array.from(n?.children||[]).filter(e=>e.namespaceURI===ns&&e.localName===t);
  const one=(n,t,ns=TCX)=>nsChild(n,t,ns)[0];
  function num(v,min=-Infinity,max=Infinity){
    if(typeof v==='string'){const s=v.trim();v=/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(s)?Number(s):null;}
    return Number.isFinite(v)&&v>=min&&v<=max?v:null;
  }
  function instant(s){
    if(typeof s!=='string')return null;
    s=s.trim();const p=/^(\d{4})-(\d\d)-(\d\d)T(\d\d):(\d\d):(\d\d)(?:\.\d{1,9})?(Z|[+-]\d\d:\d\d)$/i.exec(s);
    if(!p)return null;
    const [,yr,mo,day,h,m,sec]=p.map((x,i)=>i&&i<7?Number(x):x);
    if(yr<1980||mo<1||mo>12||day<1||day>new Date(Date.UTC(yr,mo,0)).getUTCDate()||h>23||m>59||sec>59)return null;
    const t=Date.parse(s);return Number.isFinite(t)?new Date(t).toISOString():null;
  }
  function clean(row,segment){
    const [t,lat,lon,alt,dist,hr,cad,speed,pow]=row;
    return [instant(t),num(lat,-90,90),num(lon,-180,180),num(alt),num(dist,0),num(hr,0),num(cad,0),num(speed,0),num(pow,0),segment];
  }
  async function tcx(file){
    const bytes=new Uint8Array(await file.arrayBuffer()), enc=bytes[0]===255&&bytes[1]===254?'utf-16le':bytes[0]===254&&bytes[1]===255?'utf-16be':'utf-8';
    let s;try{s=new TextDecoder(enc,{fatal:true}).decode(bytes);}catch{throw Error('Unsupported TCX text encoding.');}
    if(/<!DOCTYPE\b|<!ENTITY\b/i.test(s))throw Error('Custom XML declarations are not supported in activity files.');
    const d=new DOMParser().parseFromString(s,'application/xml'), root=d.documentElement;
    if(root.localName!=='TrainingCenterDatabase'||root.namespaceURI!==TCX||d.querySelector('parsererror'))throw Error('Not a supported Garmin Training Center activity file.');
    const activities=one(root,'Activities'), rows=[];let segment=0;
    const v=(p,k,ns)=>one(p,k,ns)?.textContent;
    for(const a of nsChild(activities,'Activity'))for(const l of nsChild(a,'Lap'))for(const t of nsChild(l,'Track')){
      segment++;
      for(const p of nsChild(t,'Trackpoint')){
        const xy=one(p,'Position'),tpx=one(one(p,'Extensions'),'TPX',EXT);
        const row=clean([v(p,'Time'),v(xy,'LatitudeDegrees'),v(xy,'LongitudeDegrees'),v(p,'AltitudeMeters'),v(p,'DistanceMeters'),v(one(p,'HeartRateBpm'),'Value'),v(p,'Cadence')??v(tpx,'RunCadence',EXT),v(tpx,'Speed',EXT),v(tpx,'Watts',EXT)],segment);
        if(row.slice(0,9).some(x=>x!==null))rows.push(row);
        if(rows.length>MAX)throw Error('Activities are limited to 60,000 trackpoints.');
      }
    }
    return rows;
  }
  async function fit(file){
    const bytes=await file.arrayBuffer();
    const data=await new Promise((ok,no)=>{
      const w=new Worker(new URL('fit-activity-worker.js?v=13n',location.href),{type:'module'}), timer=setTimeout(()=>done(Error('This FIT activity took too long to read.')),10000);
      function done(e,r){clearTimeout(timer);w.terminate();if(e)no(e);else ok(r);}
      w.onmessage=e=>{const m=e.data;if(m?.r&&m?.laps)done(null,m);else done(Error(m?.error||'Could not read this FIT activity.'));};
      w.onerror=e=>{e.preventDefault();done(Error('The local FIT reader could not start.'));};
      try{w.postMessage(bytes,[bytes]);}catch(e){done(e);}
    });
    const laps=Array.from(new Set(data.laps));
    function seg(t){
      if(!t)return 1;let a=0,b=laps.length;
      while(a<b){const mid=(a+b)>>>1;if(laps[mid]<=t)a=mid+1;else b=mid;}
      return Math.max(1,a);
    }
    return data.r.map(r=>clean(r,seg(r[0]))).filter(r=>r.slice(0,9).some(x=>x!==null));
  }
  function toGPX(rows){
    const chunks=['<?xml version="1.0" encoding="UTF-8"?>\n<gpx xmlns="http://www.topografix.com/GPX/1/1" version="1.1" creator="Convert"><trk>'];
    let group=0,open=false,points=0;
    for(const [time,lat,lon,alt,,,,,,id] of rows){
      if((group!==id||lat===null||lon===null)&&open){chunks.push('</trkseg>\n');open=false;}
      if(lat===null||lon===null)continue;
      if(!open){chunks.push('<trkseg>\n');open=true;group=id;}
      const coordinate=n=>n.toFixed(8).replace(/\.?0+$/,'')||'0';
      const elevation=alt!==null&&Math.abs(alt)<1e12?coordinate(alt):null;
      chunks.push('<trkpt lat="'+coordinate(lat)+'" lon="'+coordinate(lon)+'">',elevation===null?'':'<ele>'+elevation+'</ele>',time===null?'':'<time>'+time+'</time>','</trkpt>\n');points++;
    }
    if(!points)throw Error('No GPS positions found. You can export saved activity data as CSV.');
    if(open)chunks.push('</trkseg>\n');chunks.push('</trk></gpx>\n');return new Blob(chunks,{type:'application/gpx+xml'});
  }
  window.ConvertActivityTrack=async function(file,ext,target){
    if(file.size>8*1024*1024)throw Error('Activity files are limited to 8 MB.');
    const rows=await (ext==='tcx'?tcx(file):fit(file));
    if(!rows.length)throw Error('No recorded trackpoints were found in this activity.');
    if(target==='gpx')return toGPX(rows);
    return new Blob([cols.join(',')+'\r\n',rows.map(r=>r.join(',')).join('\r\n')+'\r\n'],{type:'text/csv'});
  };
})();
