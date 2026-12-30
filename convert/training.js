// Cycling and heart-rate training logs: TrainingPeaks .pwx, Polar .hrm and SRM .srm. Runs only on this device.
(function(){
  const bad=m=>{throw new Error(m||'This training file could not be read. It may be damaged or a different format.');};
  const p2=v=>String(v).padStart(2,'0');
  // times are the device's local clock, so no time zone is added
  const stamp=ms=>{const d=new Date(ms),f=d.getUTCMilliseconds();return d.getUTCFullYear()+'-'+p2(d.getUTCMonth()+1)+'-'+p2(d.getUTCDate())+'T'+p2(d.getUTCHours())+':'+p2(d.getUTCMinutes())+':'+p2(d.getUTCSeconds())+(f?'.'+String(f).padStart(3,'0'):'');};
  const quote=s=>{if(/^[=+@\t\r]|^-(?![\d.])/.test(s))s="'"+s;return /[",\r\n]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s;};
  const csv=(head,rows)=>new Blob([[head,...rows].map(r=>r.map(v=>quote(String(v))).join(',')).join('\r\n')+'\r\n'],{type:'text/csv'});
  const num=v=>+v.toFixed(3);
  function hrm(text){
    const sections={};let cur=null;
    for(const line of text.split(/\r\n|\r|\n/)){const m=/^\[(.+)\]\s*$/.exec(line);if(m){cur=sections[m[1]]=[];}else if(cur&&line.trim())cur.push(line.trim());}
    const params=Object.fromEntries((sections.Params||[]).map(l=>[l.split('=')[0],l.slice(l.indexOf('=')+1)]));
    const data=sections.HRData;if(!data||!data.length||!params.Interval)bad('This is not a Polar .hrm file with recorded samples.');
    const interval=+params.Interval,rr=interval===238;if(!(interval>0))bad();
    const has={speed:false,cadence:false,altitude:false,power:false,balance:false,pressure:false};let us=false;
    const s=params.SMode,mode=params.Mode;
    if(s){[has.speed,has.cadence,has.altitude,has.power,has.balance]=[0,1,2,3,4].map(i=>s[i]==='1');us=s[7]==='1';has.pressure=s[8]==='1';}
    else if(mode){has.cadence=mode[0]==='0';has.altitude=mode[0]==='1';has.speed=mode[1]==='1';us=mode[2]==='1';}
    const d=/^(\d{4})(\d\d)(\d\d)$/.exec(params.Date||''),t=/^(\d+):(\d\d):(\d\d(?:\.\d+)?)/.exec(params.StartTime||'');
    const start=d&&t?Date.UTC(+d[1],+d[2]-1,+d[3],+t[1],+t[2])+Math.round(+t[3]*1000):null;
    const cols=[['speed',us?'Speed (mph)':'Speed (km/h)',v=>num(v/10)],['cadence','Cadence (rpm)'],['altitude',us?'Altitude (ft)':'Altitude (m)'],['power','Power (W)'],['balance','Power balance / pedalling index'],['pressure','Air pressure']].filter(c=>has[c[0]]);
    const head=['Time','Elapsed (s)','Heart rate (bpm)',...(rr?['R-R interval (ms)']:[]),...cols.map(c=>c[1])];
    let elapsed=0;
    const rows=data.map(line=>{
      const v=line.split(/\s+/).map(Number);if(v.some(x=>!isFinite(x)))bad('This .hrm file has a damaged data line.');
      // R-R files time each row by the beat length itself; fixed-interval rows are stamped at the end of their interval
      elapsed+=rr?v[0]/1000:interval;
      return [start===null?'':stamp(start+Math.round(elapsed*1000)),num(elapsed),...(rr?[v[0]?num(60000/v[0]):'',v[0]]:[v[0]]),...cols.map((c,i)=>v[i+1]===undefined?'':c[2]?c[2](v[i+1]):v[i+1])];
    });
    return csv(head,rows);
  }
  function srm(buf){
    const v=new DataView(buf),u=new Uint8Array(buf),size=buf.byteLength;let o=0;
    const need=n=>{if(o+n>size)bad('This SRM file is cut off.');const a=o;o+=n;return a;};
    const u8=()=>u[need(1)],u16=()=>v.getUint16(need(2),true),i16=()=>v.getInt16(need(2),true),u32=()=>v.getUint32(need(4),true),i32=()=>v.getInt32(need(4),true);
    if(String.fromCharCode(u[0],u[1],u[2])!=='SRM')bad('This is not an SRM training file.');
    need(4);const version=u[3]-48;if(![5,6,7,9].includes(version))bad('This SRM file version is not supported.');
    const days=u16();u16();const r1=u8(),r2=u8(),blocks=u16(),markers=u16();u8();u8();need(70);
    if(!r1||!r2)bad();
    const wide=version>=9,count=()=>wide?u32():u16();
    for(let i=0;i<=markers;i++){need(version<6?3:255);u8();count();count();need(10);}
    const list=[];for(let i=0;i<blocks;i++){const h=u32();list.push({start:h*10,n:count()});}
    u16();u16();const total=count();u8();
    if(!list.length)list.push({start:0,n:total});
    const day=Date.UTC(1880,0,1)+days*86400000,step=r1/r2*1000,record=version<7?5:version===9?22:14;
    const rows=[];let block=0,inBlock=0;
    const n=Math.min(Math.max(total,list.reduce((a,b)=>a+b.n,0)),Math.floor((size-o)/record));
    if(!n)bad('This SRM file holds no samples.');
    if(n>2000000)bad('This SRM file is too long to convert here.');
    for(let i=0;i<n;i++){
      while(block<list.length-1&&inBlock>=list[block].n){block++;inBlock=0;}
      const time=stamp(day+list[block].start+Math.round(inBlock*step));inBlock++;
      const elapsed=num(i*step/1000);
      if(version<7){
        const a=need(3),p0=u[a],p1=u[a+1],p2b=u[a+2],cad=u8(),hr=u8();
        rows.push([time,elapsed,(p1&15)|(p2b<<4),hr,cad,num((((p1&0xf0)<<3)|(p0&0x7f))*3/26)]);
      }else{
        const watts=u16(),cad=u8(),hr=u8(),speed=i32(),alt=i32(),temp=i16();
        const row=[time,elapsed,watts,hr,cad,speed<0?0:num(speed*3.6/1000),alt,num(temp/10)];
        if(version===9){const lat=i32(),lon=i32();row.push(+(lat*180/0x7fffffff).toFixed(7),+(lon*180/0x7fffffff).toFixed(7));}
        rows.push(row);
      }
    }
    const head=['Time','Elapsed (s)','Power (W)','Heart rate (bpm)','Cadence (rpm)','Speed (km/h)',...(version>=7?['Altitude (m)','Temperature (C)']:[]),...(version===9?['Latitude','Longitude']:[])];
    return csv(head,rows);
  }
  function pwx(text,target){
    const doc=new DOMParser().parseFromString(text,'application/xml');
    if(doc.getElementsByTagName('parsererror').length||doc.documentElement.localName!=='pwx')bad('This is not a TrainingPeaks .pwx workout file.');
    const kids=(e,n)=>Array.from(e.children).filter(c=>c.localName===n),one=(e,n)=>{const c=kids(e,n)[0];return c?c.textContent.trim():'';};
    const names=[],samples=[];
    for(const w of kids(doc.documentElement,'workout')){
      const time=one(w,'time'),m=/^(\d{4})-(\d\d)-(\d\d)T(\d\d):(\d\d):(\d\d(?:\.\d+)?)/.exec(time),start=m?Date.UTC(+m[1],+m[2]-1,+m[3],+m[4],+m[5])+Math.round(+m[6]*1000):null,zone=(/(Z|[+-]\d\d:?\d\d)$/.exec(time)||[''])[0];
      for(const s of kids(w,'sample')){
        const row={};for(const c of s.children){if(c.children.length)continue;row[c.localName]=c.textContent.trim();if(!names.includes(c.localName))names.push(c.localName);}
        if(start!==null&&row.timeoffset!==undefined)row.time=stamp(start+Math.round(+row.timeoffset*1000))+zone;
        samples.push(row);if(samples.length>1000000)bad('This workout is too long to convert here.');
      }
    }
    if(!samples.length)bad('This workout file holds no recorded samples.');
    if(target==='gpx'){
      const esc=s=>s.replace(/&/g,'&amp;').replace(/</g,'&lt;');
      const points=samples.filter(s=>isFinite(parseFloat(s.lat))&&isFinite(parseFloat(s.lon))).map(s=>'<trkpt lat="'+parseFloat(s.lat)+'" lon="'+parseFloat(s.lon)+'">'+(isFinite(parseFloat(s.alt))?'<ele>'+parseFloat(s.alt)+'</ele>':'')+(s.time?'<time>'+esc(s.time)+'</time>':'')+'</trkpt>');
      if(!points.length)bad('This workout has no GPS positions. Choose CSV instead.');
      return new Blob(['<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="Convert" xmlns="http://www.topografix.com/GPX/1/1">\n<trk><trkseg>\n'+points.join('\n')+'\n</trkseg></trk>\n</gpx>\n'],{type:'application/gpx+xml'});
    }
    const LABEL={timeoffset:'Elapsed (s)',hr:'Heart rate (bpm)',spd:'Speed (m/s)',pwr:'Power (W)',torq:'Torque (Nm)',cad:'Cadence (rpm)',dist:'Distance (m)',lat:'Latitude',lon:'Longitude',alt:'Altitude (m)',temp:'Temperature (C)'};
    return csv(['Time',...names.map(n=>LABEL[n]||n)],samples.map(s=>[s.time||'',...names.map(n=>s[n]??'')]));
  }
  window.ConvertTraining=async function(file,target){
    if(file.size>60*1024*1024)bad('This file is too large to convert here.');
    const ext=file.name.split('.').pop().toLowerCase(),buf=await file.arrayBuffer();
    if(ext==='srm')return srm(buf);
    let text;try{text=new TextDecoder('utf-8',{fatal:true}).decode(buf);}catch(e){text=new TextDecoder('windows-1252').decode(buf);}
    return ext==='pwx'?pwx(text,target):hrm(text);
  };
})();
