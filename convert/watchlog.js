// Watch and logbook XML: Suunto .sml and SportTracks .fitlog to CSV or GPX. Runs only on this device.
(function(){
  const bad=m=>{throw new Error(m||'This workout file could not be read. It may be damaged or a different format.');};
  const kids=(e,n)=>Array.from(e.children).filter(c=>c.localName===n),one=(e,n)=>kids(e,n)[0];
  const txt=(e,n)=>{const c=one(e,n);return c&&!c.children.length?c.textContent.trim():'';};
  const num=v=>+v.toFixed(3),has=v=>v!==''&&isFinite(+v);
  const esc=s=>s.replace(/&/g,'&amp;').replace(/</g,'&lt;');
  const quote=s=>{if(/^[=+@\t\r]|^-(?![\d.])/.test(s))s="'"+s;return /[",\r\n]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s;};
  const csv=(head,rows)=>new Blob([[head,...rows].map(r=>r.map(v=>quote(String(v))).join(',')).join('\r\n')+'\r\n'],{type:'text/csv'});
  const point=p=>'<trkpt lat="'+p.lat+'" lon="'+p.lon+'">'+(has(p.ele)?'<ele>'+p.ele+'</ele>':'')+(p.time?'<time>'+esc(p.time)+'</time>':'')+'</trkpt>';
  const gpx=segments=>{
    const list=segments.filter(s=>s.length);
    if(!list.length)bad('This workout has no GPS positions. Choose CSV instead.');
    return new Blob(['<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="Convert" xmlns="http://www.topografix.com/GPX/1/1">\n<trk>\n'+list.map(s=>'<trkseg>\n'+s.map(point).join('\n')+'\n</trkseg>').join('\n')+'\n</trk>\n</gpx>\n'],{type:'application/gpx+xml'});
  };
  const parse=text=>{const d=new DOMParser().parseFromString(text,'application/xml');if(d.getElementsByTagName('parsererror').length)bad();return d.documentElement;};
  // Suunto stores angles in radians, heart rate and cadence per second, temperature in kelvin
  const deg=v=>+(v*180/Math.PI).toFixed(7),per=v=>+(v*60).toFixed(1);
  const SML=[['UTC','Time (UTC)'],['Time','Elapsed (s)'],['Latitude','Latitude',deg],['Longitude','Longitude',deg],['Altitude','Altitude (m)'],['GPSAltitude','GPS altitude (m)'],['Distance','Distance (m)'],['Speed','Speed (m/s)'],['HR','Heart rate (bpm)',per],['Cadence','Cadence (per minute)',per],['BikePower','Power (W)'],['Temperature','Temperature (C)',v=>num(v-273.15)],['VerticalSpeed','Vertical speed (m/s)'],['AbsPressure','Air pressure (Pa)']];
  function sml(text,target){
    const root=parse(text);
    if(root.localName!=='sml')bad('This is not a Suunto .sml workout file.');
    const list=Array.from(root.getElementsByTagName('*')).filter(e=>e.localName==='Sample'&&e.parentElement.localName==='Samples');
    const rows=[];
    for(const s of list){
      const r=SML.map(([tag,,f])=>{const v=txt(s,tag);return v===''?'':f&&has(v)?f(+v):v;});
      if(r.slice(2).some(v=>v!==''))rows.push(r);
    }
    if(!rows.length)bad('This Suunto file holds no recorded samples.');
    if(target==='gpx')return gpx([rows.filter(r=>r[2]!==''&&r[3]!=='').map(r=>({lat:r[2],lon:r[3],ele:r[5]!==''?r[5]:r[4],time:r[0]}))]);
    const used=SML.map((_,i)=>rows.some(r=>r[i]!==''));
    return csv(SML.filter((_,i)=>used[i]).map(c=>c[1]),rows.map(r=>r.filter((_,i)=>used[i])));
  }
  function fitlog(text,target){
    const root=parse(text);
    if(root.localName!=='FitnessWorkbook')bad('This is not a SportTracks .fitlog file.');
    const names=[],activities=[];
    for(const a of Array.from(root.getElementsByTagName('*')).filter(e=>e.localName==='Activity'&&e.parentElement.localName==='AthleteLog')){
      const track=one(a,'Track');if(!track)continue;
      const began=Date.parse(track.getAttribute('StartTime')||a.getAttribute('StartTime')||'');
      const title=(one(a,'Name')||{textContent:''}).textContent.trim()||a.getAttribute('StartTime')||'';
      const points=kids(track,'pt').map(p=>{
        const o={};for(const at of p.attributes){o[at.name]=at.value;if(!names.includes(at.name))names.push(at.name);}
        o.time=isFinite(began)&&has(o.tm||'')?new Date(began+ +o.tm*1000).toISOString().replace('.000Z','Z'):'';
        return o;
      });
      if(points.length)activities.push({title,points});
    }
    if(!activities.length)bad('This logbook holds no recorded tracks, only activity summaries.');
    if(target==='gpx')return gpx(activities.map(a=>a.points.filter(p=>has(p.lat||'')&&has(p.lon||''))));
    const LABEL={tm:'Elapsed (s)',lat:'Latitude',lon:'Longitude',ele:'Elevation (m)',hr:'Heart rate (bpm)',cadence:'Cadence',power:'Power (W)',dist:'Distance (m)'};
    return csv(['Activity','Time (UTC)',...names.map(n=>LABEL[n]||n)],activities.flatMap(a=>a.points.map(p=>[a.title,p.time,...names.map(n=>p[n]??'')])));
  }
  window.ConvertWatchLog=async function(file,target){
    if(file.size>60*1024*1024)bad('This file is too large to convert here.');
    const text=(await file.text()).replace(/^\uFEFF/,'');
    return /\.sml$/i.test(file.name)?sml(text,target):fitlog(text,target);
  };
})();
