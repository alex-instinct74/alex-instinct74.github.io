(function(){
  'use strict';
  const cap=8*1024*1024,max=60000,day=86400000;
  const number=/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i;
  function date(dd,mm,yy){
    const year=+yy+(+yy<70?2000:1900),ms=Date.UTC(year,+mm-1,+dd),d=new Date(ms);
    if(d.getUTCFullYear()!==year||d.getUTCMonth()!==+mm-1||d.getUTCDate()!==+dd)throw Error('Invalid date in IGC track.');
    return ms;
  }
  function coord(raw,hemi,whole,extension){
    const deg=Number(raw.slice(0,whole)), minutes=Number(raw.slice(whole,whole+2)+'.'+raw.slice(whole+2)+extension);
    const v=deg+minutes/60,sign=(hemi==='S'||hemi==='W')?-1:1;
    if(minutes>=60||v>(whole===2?90:180))throw Error('An IGC fix has invalid latitude or longitude.');
    return v*sign||0;
  }
  function precision(pattern,line){
    if(!pattern)return '';
    const v=line.slice(pattern[0],pattern[1]);
    if(v.length!==pattern[1]-pattern[0]||!/^\d{1,3}$/.test(v))throw Error('Missing IGC coordinate precision digits.');
    return v;
  }
  function igc(lines){
    if(!/^A[A-Z0-9]{6}/i.test(lines[0]||''))throw Error('Not an IGC flight recorder log.');
    const fixes=[]; let stamp=null,last=null,breakTrack=false,undated=false,seg=1, ext=Object.create(null);
    for(const line of lines){
      let m;
      if((m=/^H[FOP]DTE(?:DATE)?\s*:?\s*(\d{2})(\d{2})(\d{2})(?:\s*,\d{1,2})?\s*$/i.exec(line))){
        const d=date(m[1],m[2],m[3]);
        if(stamp!==null&&stamp!==d){if(fixes.length)breakTrack=true;last=null;undated=false;}
        stamp=d;
      }else if(/^H[FOP]DTM/i.test(line)){
        if(!/^H[FOP]DTM100/i.test(line)&&!/WGS[- ]?(?:19)?84/i.test(line))throw Error('Only WGS 84 IGC coordinates can be exported.');
      }else if(/^I\d{2}/.test(line)){
        ext=Object.create(null);
        const n=Number(line.slice(1,3));if(line.length<3+n*7)throw Error('Incomplete IGC fix extension definition.');
        for(let i=0;i<n;i++){
          const p=3+i*7,code=line.slice(p+4,p+7);
          if(!['LAD','LOD'].includes(code))continue;
          const start=+line.slice(p,p+2)-1,end=+line.slice(p+2,p+4);
          if(start<35||end<=start||end-start>3||ext[code])throw Error('Unsupported IGC coordinate precision definition.');
          ext[code]=[start,end];
        }
      }else if(line.startsWith('B')){
        m=/^B(\d{2})(\d{2})(\d{2})(\d{7})([NS])(\d{8})([EW])([AV])(-\d{4}|\d{5})(-\d{4}|\d{5})/.exec(line);
        if(!m||stamp===null)throw Error('An IGC fix is missing required time, date or coordinate fields.');
        const hrs=+m[1],mins=+m[2],secs=+m[3];
        if(hrs>23||mins>59||secs>59)throw Error('Invalid time in IGC track.');
        const t=hrs*3600+mins*60+secs;
        let time=null;
        if(last!==null&&t<last&&last-t<43200){
          // Retain coordinates, but do not invent a date for out-of-order fix times.
          if(!undated)breakTrack=true;
          undated=true;
        }else{
          if(last!==null&&t<last)stamp+=day;
          if(undated)breakTrack=true;
          undated=false;last=t;time=new Date(stamp+t*1000).toISOString();
        }
        if(breakTrack){seg++;breakTrack=false;}
        const valid=m[8]==='A';
        fixes.push({time,lat:coord(m[4],m[5],2,precision(ext.LAD,line)),lon:coord(m[6],m[7],3,precision(ext.LOD,line)),gps:valid?+m[10]:null,pressure:+m[9],rawGps:+m[10],valid,seg});
        if(fixes.length>max)throw Error('GPS tracks are limited to 60,000 points.');
      }
    }
    return fixes;
  }
  function scalar(v){if(!number.test(v))throw Error('Invalid number in OziExplorer PLT track.');const n=Number(v);if(!Number.isFinite(n))throw Error('Invalid number in OziExplorer PLT track.');return n||0;}
  function plt(lines){
    if(!/^OziExplorer Track Point File Version 2\.1$/i.test(lines[0]||'')||lines.length<7)throw Error('Expected an OziExplorer PLT version 2.1 track, not a plotter file.');
    if(!/^WGS\s*84$/i.test(lines[1])||!/^Altitude is in Feet$/i.test(lines[2]))throw Error('PLT export requires a WGS 84 track with altitude declared in feet.');
    const fixes=[];let seg=1;
    for(const line of lines.slice(6)){
      if(!line)continue;
      const [a,b,code='',feet='',serial='']=line.split(',').map(s=>s.trim()),lat=scalar(a),lon=scalar(b);
      if(Math.abs(lat)>90||Math.abs(lon)>180||!/^(?:0|1)?$/.test(code))throw Error('Invalid position or segment in OziExplorer PLT track.');
      if(fixes.length&&code==='1')seg++;
      const altitude=feet===''?null:scalar(feet),sd=serial===''?null:scalar(serial);
      let time=null;
      if(sd!==null&&sd>25569){
        if(sd>=2958466)throw Error('Date outside the supported OziExplorer PLT range.');
        time=new Date(Math.round((sd-25569)*day)).toISOString();
      }
      const gps=altitude===null||altitude===-777?null:altitude*.3048;
      fixes.push({lat,lon,gps,time,valid:true,seg});
      if(fixes.length>max)throw Error('GPS tracks are limited to 60,000 points.');
    }
    return fixes;
  }
  function nmea(lines){
    const frames=[];let current=null,last=null,relative=0,breakNext=false,seg=1;
    function date4(y,m,d){
      if(y<1980||y>9999)return null;
      const n=Date.UTC(y,m-1,d),s=new Date(n);return s.getUTCFullYear()===y&&s.getUTCMonth()===m-1&&s.getUTCDate()===d?n:null;
    }
    function clock(v){
      const m=/^(\d{2})(\d{2})(\d{2})(?:\.(\d{1,9}))?$/.exec(v||'');
      if(!m||+m[1]>23||+m[2]>59||+m[3]>59)return null;
      const frac=(m[4]||'').replace(/0+$/,''),label=`${m[1]}:${m[2]}:${m[3]}${frac?'.'+frac:''}`;
      return {label,sec:+m[1]*3600+60*m[2]+ +m[3]+ +(frac?'0.'+frac:0)};
    }
    function coordinate(value,hemi,lat){
      const re=lat?/^(\d{2})(\d{2}(?:\.\d+)?)$/:/^(\d{3})(\d{2}(?:\.\d+)?)$/;
      const m=re.exec(value||''),limit=lat?90:180;
      if(!m||!(lat?/^[NS]$/:/^[EW]$/).test(hemi||'')||+m[2]>=60||+m[1]>limit||+m[1]===limit&&+m[2]!==0)return null;
      return ((+m[1]+m[2]/60)*(hemi==='S'||hemi==='W'?-1:1))||0;
    }
    function decimal(raw,min,max){if(!/^[+-]?\d{1,12}(?:\.\d{1,12})?$/.test(raw||''))return null;const x=Number(raw);return x>=min&&x<=max?x:null;}
    function makePoint(values,start){
      const lat=coordinate(values[start],values[start+1],true),lon=coordinate(values[start+2],values[start+3],false);
      return lat!==null&&lon!==null?{lat,lon}:null;
    }
    for(const line of lines){
      const m=/^\$([A-Z]{2})(RMC|GGA|ZDA),([\x20-\x29\x2b-\x7e]{0,220})(?:\*([0-9a-f]{2}))?$/i.exec(line);
      if(!m)continue;
      const type=m[2].toUpperCase();
      if(m[4]){let c=0;for(let i=1;i<line.length-3;i++)c^=line.charCodeAt(i);if(c!==parseInt(m[4],16))continue;}
      else if(type==='RMC')continue;
      const f=m[3].split(','),t=clock(f[0]);if(!t)continue;
      const talker=m[1].toUpperCase();let stamp=null,r=null,g=null,invalid=false;
      if(type==='ZDA'){
        if(!/^\d{2}$/.test(f[1]||'')||!/^\d{2}$/.test(f[2]||'')||!/^\d{4}$/.test(f[3]||''))continue;
        stamp=date4(+f[3],+f[2],+f[1]);if(stamp===null)continue;
      }else if(type==='RMC'){
        if(f[1]!=='A'||f[11]==='N')invalid=true;
        else{
          r=makePoint(f,2);if(!r)continue;
          const dt=/^(\d{2})(\d{2})(\d{2})$/.exec(f[8]||'');
          if(dt)stamp=date4(+dt[3]+(+dt[3]<80?2000:1900),+dt[2],+dt[1]);
          r.speed=decimal(f[6],0,100000);r.course=decimal(f[7],0,360);
        }
      }else{
        const q=/^[0-8]$/.test(f[5]||'')?Number(f[5]):null;
        if(q===null)continue;
        if(!q)invalid=true;
        else{g=makePoint(f,1);if(!g)continue;g.gps=f[9]==='M'?decimal(f[8],-20000,100000):null;g.quality=q;g.sat=decimal(f[6],0,999);}
      }
      if(!current||current.t.label!==t.label){
        if(last!==null&&t.sec<last){if(last-t.sec>=43200)relative++;else breakNext=true;}
        if(breakNext&&frames.length){seg++;breakNext=false;}
        current={t,relative,seg,stamp:null,conflict:false,records:new Map()};frames.push(current);last=t.sec;
        if(frames.length>max)throw Error('NMEA logs are limited to 60,000 recorded epochs.');
      }
      if(stamp!==null){if(current.stamp!==null&&current.stamp!==stamp)current.conflict=true;current.stamp=stamp;}
      if(type!=='ZDA'){
        let it=current.records.get(talker);if(!it){it={};current.records.set(talker,it);}
        if(invalid)it.invalid=true;
        else if(r)it.r=r;
        else if(g)it.g=g;
      }
    }
    // Only assign dates when anchors agree with the observed midnight rollovers.
    // A conflicting day is not inferred for undated epochs in that log.
    const bases=new Set(frames.filter(v=>v.stamp!==null&&!v.conflict).map(v=>v.stamp-v.relative*day));
    const base=bases.size===1&&frames.every(v=>!v.conflict)?[...bases][0]:null,fixes=[];
    let broken=false,section=1,prevSeg=null;
    for(const e of frames){
      const d=e.conflict?null:e.stamp??(base===null?null:base+e.relative*day);
      const time=d===null?null:new Date(d).toISOString().slice(0,10)+'T'+e.t.label+'Z';
      if(e.records.size===0)continue;
      const points=Array.from(e.records.values()).filter(v=>!v.invalid&&(v.g||v.r));
      // Prefer a combined GN fix where receivers log it alongside per-system fixes.
      const gn=e.records.get('GN'),choice=gn&&!gn.invalid&&(gn.g||gn.r)?gn:points[0];
      if(!choice){broken=true;continue;}
      const p=choice.g??choice.r;
      const r=choice.r,close=choice.g&&r&&Math.abs(r.lat-p.lat)<.00002&&Math.abs(r.lon-p.lon)<.00002;
      if(fixes.length&&(broken||e.seg!==prevSeg))section++;
      broken=false;prevSeg=e.seg;
      fixes.push({time,tod:e.t.label,lat:p.lat,lon:p.lon,gps:choice.g?.gps??null,quality:choice.g?.quality??null,sat:choice.g?.sat??null,speed:!choice.g||close?r?.speed??null:null,course:!choice.g||close?r?.course??null:null,valid:true,seg:section});
    }
    return fixes;
  }
  function clean8(v){return +v.toFixed(8)||0;}
  function gpx(rows){
    const chunks=['<?xml version="1.0" encoding="UTF-8"?>\n<gpx xmlns="http://www.topografix.com/GPX/1/1" version="1.1" creator="Convert"><trk>\n'];let open=false,idx=0,seen=0;
    for(const r of rows){
      if(open&&(!r.valid||r.seg!==idx)){chunks.push('</trkseg>\n');open=false;}
      if(!r.valid)continue;
      if(!open){chunks.push('<trkseg>\n');open=true;idx=r.seg;}
      chunks.push(`<trkpt lat="${clean8(r.lat)}" lon="${clean8(r.lon)}">`,r.gps===null?'':`<ele>${clean8(r.gps)}</ele>`,r.time===null?'':`<time>${r.time}</time>`,'</trkpt>\n');seen++;
    }
    if(!seen)throw Error('No usable GPS fixes for GPX. Try CSV to see the stored fix status.');
    if(open)chunks.push('</trkseg>\n');chunks.push('</trk></gpx>\n');return new Blob(chunks,{type:'application/gpx+xml'});
  }
  function csv(rows,ext){
    if(ext==='nmea'){
      const header='time_utc,time_of_day_utc,lat,lon,elevation_m,fix_quality,satellites,speed_knots,course_true_deg,segment\r\n';
      const values=rows.map(r=>[r.time??'',r.tod,clean8(r.lat),clean8(r.lon),r.gps??'',r.quality??'',r.sat??'',r.speed??'',r.course??'',r.seg].join(','));
      return new Blob([header,values.join('\r\n'),'\r\n'],{type:'text/csv;charset=utf-8'});
    }
    const flight=ext==='igc';
    const header=flight?'time_utc,lat,lon,fix_validity,pressure_altitude_m,gps_altitude_reported_m,segment':'time_utc,lat,lon,elevation_m,segment';
    const values=rows.map(r=>[r.time??'',clean8(r.lat),clean8(r.lon),...(flight?[r.valid?'A':'V',r.pressure,r.rawGps]:[r.gps===null?'':clean8(r.gps)]),r.seg].join(','));
    return new Blob([header,'\r\n',values.join('\r\n'),'\r\n'],{type:'text/csv;charset=utf-8'});
  }
  window.ConvertLegacyGPS34=async function(file,ext,target){
    if(!file.size||file.size>cap)throw Error('GPS track files are limited to 8 MB.');
    const lines=(await file.text()).replace(/^\uFEFF/,'').trimStart().split(/\r\n?|\n/).map(l=>l.trim());
    const rows=ext==='igc'?igc(lines):ext==='nmea'?nmea(lines):plt(lines);
    if(!rows.length)throw Error('No recorded points found.');
    return target==='gpx'?gpx(rows):csv(rows,ext);
  };
})();
