// Indoor trainer workouts: Zwift .zwo and .erg to MRC, ZWO or CSV. Runs only on this device.
(function(){
  const bad=m=>{throw new Error(m||'This workout file could not be read.');};
  const trim=(v,n=4)=>String(+v.toFixed(n));
  const out=(s,type)=>new Blob([s],{type:type||'text/plain'});
  // segments: {sec, from, to} with from/to as fractions of FTP, or null where the file sets no power
  function zwo(text){
    const doc=new DOMParser().parseFromString(text.replace(/^\uFEFF/,''),'application/xml');
    if(doc.getElementsByTagName('parsererror').length||doc.documentElement.localName!=='workout_file')bad('This is not a Zwift .zwo workout.');
    const w=Array.from(doc.documentElement.children).find(e=>e.localName==='workout');if(!w)bad();
    const segs=[];
    for(const e of w.children){
      const a=n=>{const v=(e.getAttribute(n)||'').trim();return v!==''&&isFinite(+v)?+v:null;};
      const mid=(...n)=>{for(const k of n){if(Array.isArray(k)){const x=a(k[0]),y=a(k[1]);if(x!==null&&y!==null)return (x+y)/2;}else if(a(k)!==null)return a(k);}return null;};
      const add=(kind,sec,from,to)=>{if(!(sec>0&&sec<=86400))bad('This workout has a block with a missing or impossible duration.');segs.push({kind,sec,from,to});};
      const name=e.localName.toLowerCase();
      if(name==='warmup'||name==='cooldown'||name==='ramp'){const lo=a('PowerLow'),hi=a('PowerHigh');if(lo===null||hi===null){const p=mid('Power');add(e.localName,a('Duration'),p,p);}else add(e.localName,a('Duration'),lo,hi);}
      else if(name==='steadystate'){const p=mid('Power',['PowerLow','PowerHigh']);add(e.localName,a('Duration'),p,p);}
      else if(name==='intervalst'){
        const n=a('Repeat');if(!(n>0&&n<=1000))bad();
        const on=mid('OnPower',['PowerOnLow','PowerOnHigh'],'PowerOnLow'),off=mid('OffPower',['PowerOffLow','PowerOffHigh'],'PowerOffLow');
        for(let i=0;i<n;i++){add('Interval on',a('OnDuration'),on,on);add('Interval off',a('OffDuration'),off,off);}
      }else if(name==='freeride'||name==='maxeffort')add(e.localName,a('Duration'),null,null);
      else if(name!=='textevent')bad('This workout uses a block type that is not supported: '+e.localName.slice(0,40));
      if(segs.length>5000)bad('This workout has too many blocks.');
    }
    if(!segs.length)bad('This workout has no blocks.');
    return segs;
  }
  function erg(text){
    const lines=text.replace(/^\uFEFF/,'').split(/\r\n|\r|\n/).map(l=>l.trim());
    let part='',unit=null,ftp=null;const points=[];
    for(const l of lines){
      const tag=/^\[(.*)\]$/.exec(l);if(tag){part=tag[1].toUpperCase();continue;}
      if(part==='COURSE HEADER'){
        const f=/^FTP\s*=\s*(\d+(\.\d+)?)/i.exec(l);if(f&&+f[1]>0)ftp=+f[1];
        const u=/^MINUTES\s+(WATTS|PERCENT)/i.exec(l);if(u)unit=u[1].toUpperCase();
      }else if(part==='COURSE DATA'&&l&&!/\bLAP\b/i.test(l)){
        const p=l.split(/[\s,;]+/).map(Number);
        if(p.length<2||!isFinite(p[0])||!isFinite(p[1]))bad('This .erg file has a damaged data line.');
        if(points.length&&p[0]<points[points.length-1][0])bad('The times in this .erg file go backwards.');
        points.push([p[0],p[1]]);if(points.length>100000)bad('This workout is too long.');
      }
    }
    if(!unit||points.length<2)bad('This is not an .erg workout with a MINUTES WATTS or MINUTES PERCENT table.');
    return {unit,ftp,points};
  }
  const mrc=(segs,name)=>{
    let t=0;const rows=[];
    for(const s of segs){rows.push(trim(t/60)+'\t'+trim((s.from??0)*100,2));t+=s.sec;rows.push(trim(t/60)+'\t'+trim((s.to??0)*100,2));}
    return out(['[COURSE HEADER]','VERSION = 2','UNITS = ENGLISH','FILE NAME = '+name,'MINUTES PERCENT','[END COURSE HEADER]','[COURSE DATA]',...rows,'[END COURSE DATA]',''].join('\r\n'));
  };
  const csv=(head,rows)=>out([head,...rows].map(r=>r.join(',')).join('\r\n')+'\r\n','text/csv');
  window.ConvertTrainer=async function(file,target){
    if(file.size>2*1024*1024)bad('This file is too large for a workout.');
    const text=await file.text(),name=file.name.replace(/\.[^.]+$/,'').replace(/[\r\n]/g,' ')+'.mrc';
    if(/\.zwo$/i.test(file.name)){
      const segs=zwo(text);
      if(target==='mrc')return mrc(segs,name);
      let t=0;const pc=v=>v===null?'':trim(v*100,2);
      return csv(['Start (s)','Duration (s)','Block','Start power (% FTP)','End power (% FTP)'],segs.map(s=>{const r=[trim(t,2),trim(s.sec,2),s.kind,pc(s.from),pc(s.to)];t+=s.sec;return r;}));
    }
    const d=erg(text),watts=d.unit==='WATTS';
    if(target==='csv')return csv(['Minutes',watts?'Power (W)':'Power (% FTP)'],d.points.map(p=>[trim(p[0]),trim(p[1],2)]));
    if(watts&&!d.ftp)bad('This .erg file gives watts but no FTP value, so it cannot be turned into FTP percentages. Choose CSV instead.');
    const frac=v=>v/(watts?d.ftp:100),segs=[];
    for(let i=1;i<d.points.length;i++){const [a,p]=d.points[i-1],[b,q]=d.points[i];const sec=Math.round(b*60)-Math.round(a*60); // rounding the clock, not each block, keeps long workouts from drifting
      if(sec>0)segs.push({sec,from:frac(p),to:frac(q)});}
    if(!segs.length)bad('This workout has no duration.');
    // MRC keeps the file's own times
    if(target==='mrc')return mrc(d.points.slice(1).map((p,i)=>({sec:(p[0]-d.points[i][0])*60,from:frac(d.points[i][1]),to:frac(p[1])})).filter(s=>s.sec>0),name);
    // join neighbouring steady blocks of the same power
    const joined=[];for(const s of segs){const l=joined[joined.length-1];if(l&&l.from===l.to&&s.from===s.to&&l.to===s.from)l.sec+=s.sec;else joined.push({...s});}
    const esc=x=>x.replace(/&/g,'&amp;').replace(/</g,'&lt;');
    const blocks=joined.map(s=>s.from===s.to?'    <SteadyState Duration="'+s.sec+'" Power="'+trim(s.from)+'"/>':'    <Ramp Duration="'+s.sec+'" PowerLow="'+trim(s.from)+'" PowerHigh="'+trim(s.to)+'"/>');
    return out('<workout_file>\n  <name>'+esc(name.slice(0,-4))+'</name>\n  <sportType>bike</sportType>\n  <workout>\n'+blocks.join('\n')+'\n  </workout>\n</workout_file>\n','application/xml');
  };
})();
