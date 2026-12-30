// Sigma bike computer logs (.slf) to CSV. Three layouts written by Sigma Data Center are read. Runs only on this device.
(function(){
  const bad=m=>{throw new Error(m||'This is not a readable Sigma .slf log.');};
  const quote=s=>{if(/^[=+@\t\r]|^-(?![\d.])/.test(s))s="'"+s;return /[",\r\n]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s;};
  const num=(v,d)=>v!==''&&isFinite(+v)?String(+(+v/d).toFixed(3)):v;
  window.ConvertSigma=async function(file){
    if(file.size>40*1024*1024)bad('This file is too large to convert here.');
    const doc=new DOMParser().parseFromString((await file.text()).replace(/^\uFEFF/,''),'application/xml');
    const root=doc.documentElement;
    if(doc.getElementsByTagName('parsererror').length||!['Log','Activity'].includes(root.localName))bad();
    const sec=n=>Array.from(root.children).find(e=>e.localName===n);
    const list=(n,c)=>{const s=sec(n);return s?Array.from(s.children).filter(e=>e.localName===c):[];};
    let cols,rows;
    const current=list('Entries','Entry'),middle=list('LogEntries','LogEntry'),old=list('LogEintraege','Eintrag');
    if(current.length){
      // altitude is stored in millimetres, training time in hundredths of a second, speed in metres per second
      const all=[];for(const e of current)for(const a of e.attributes)if(!all.includes(a.name))all.push(a.name);
      const KNOWN={trainingTimeAbsolute:['Training time (s)',100],distanceAbsolute:['Distance (m)',1],speed:['Speed (m/s)',1],heartrate:['Heart rate (bpm)',1],cadence:['Cadence (rpm)',1],power:['Power (W)',1],altitude:['Altitude (m)',1000],temperature:['Temperature (C)',1],incline:['Incline (%)',1],latitude:['Latitude',0],longitude:['Longitude',0]};
      const keys=Object.keys(KNOWN).filter(k=>all.includes(k));
      cols=keys.map(k=>KNOWN[k][0]);
      rows=current.map(e=>keys.map(k=>{const v=e.getAttribute(k)??'';return KNOWN[k][1]?num(v,KNOWN[k][1]):v;}));
    }else if(middle.length){
      const KNOWN={RideTime:'Ride time (s)',Distance:'Distance in interval (m)',Speed:'Speed (m/s)',Heartrate:'Heart rate (bpm)',Cadence:'Cadence (rpm)',Power:'Power (W)',Altitude:'Altitude (m)',Temperature:'Temperature (C)',Incline:'Incline (%)',Latitude:'Latitude',Longitude:'Longitude',IsPause:'Pause',PauseTime:'Pause time'};
      const present=new Set();for(const e of middle)for(const c of e.children)present.add(c.localName);
      const keys=Object.keys(KNOWN).filter(k=>present.has(k));
      cols=keys.map(k=>KNOWN[k]);
      rows=middle.map(e=>{const m={};for(const c of e.children)m[c.localName]=c.textContent.trim();return keys.map(k=>m[k]??'');});
    }else if(old.length){
      const info=sec('Information'),get=n=>{const e=info&&Array.from(info.children).find(x=>x.localName===n);return e?e.textContent.trim():'';};
      const unit=get('Einheit')||'kmh',step=+get('SamplingRate')||0;
      const KNOWN={Speed:'Speed ('+(unit==='kmh'?'km/h':unit)+')',Puls:'Heart rate (bpm)',Hoehe:'Altitude (m)',Temp:'Temperature (C)',Steigung:'Incline (%)',RPLAbs:'RPLAbs'};
      cols=[...(step?['Elapsed (s)']:[]),...Object.values(KNOWN),'Pause'];
      rows=old.map((e,i)=>{const m={};for(const c of e.children)m[c.localName]=c.textContent.trim();return [...(step?[String(i*step)]:[]),...Object.keys(KNOWN).map(k=>m[k]??''),e.getAttribute('pause')||''];});
    }else bad('This Sigma log holds no recorded samples.');
    return new Blob([[cols,...rows].map(r=>r.map(v=>quote(String(v))).join(',')).join('\r\n')+'\r\n'],{type:'text/csv'});
  };
})();
