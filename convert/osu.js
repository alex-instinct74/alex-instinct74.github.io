// osu! beatmaps (.osu): hit objects as CSV, or the whole chart as JSON, read on this device
(function(){
  const LIMIT=30*1024*1024;
  const bad=m=>{throw Error(m||'This beatmap is damaged or cut off.');};
  const cell=v=>{v=String(v??'');if(/^[=+\-@\t\r]/.test(v)&&!/^-?\d+(\.\d+)?$/.test(v))v="'"+v;return /[",\r\n]/.test(v)?'"'+v.replace(/"/g,'""')+'"':v;};
  const num=s=>{const n=Number(s);if(s===undefined||String(s).trim()===''||!Number.isFinite(n))bad();return n;};
  const MODES=['osu!','taiko','catch','mania'];
  function parse(text){
    const lines=text.replace(/^\uFEFF/,'').split(/\r\n|\r|\n/);
    const first=lines.find(l=>l.trim())||'',head=/^\s*osu file format v(\d+)/.exec(first);if(!head)bad('This is not an osu! beatmap.');
    const sec={General:{},Editor:{},Metadata:{},Difficulty:{}},timing=[],objects=[],events=[];let at='';
    for(const raw of lines){
      const line=raw.trim();if(!line||line.startsWith('//'))continue;
      if(line[0]==='['&&line.endsWith(']')){at=line.slice(1,-1);continue;}
      if(sec[at]){const i=line.indexOf(':');if(i>0)sec[at][line.slice(0,i).trim()]=line.slice(i+1).trim();}
      else if(at==='Events')events.push(line.split(','));
      else if(at==='TimingPoints'){const p=line.split(',');if(p.length<2)bad();const ms=Number(p[1]),red=p[6]===undefined?ms>0:p[6].trim()!=='0';timing.push({time:num(p[0]),beatLength:Number.isFinite(ms)?ms:null,meter:p[2]?num(p[2]):4,uninherited:red,...(red&&ms>0?{bpm:Math.round(60000/ms*1000)/1000}:ms<0?{sliderVelocity:Math.round(-100/ms*1000)/1000}:{})});}
      else if(at==='HitObjects'){
        const p=line.split(',');if(p.length<4)bad();
        const x=num(p[0]),y=num(p[1]),time=num(p[2]),type=num(p[3]),o={time,type:'',x,y,newCombo:!!(type&4),hitSound:p[4]?num(p[4]):0};
        if(type&1)o.type='circle';
        else if(type&2){o.type='slider';if(p.length<8)bad();const c=p[5].split('|');o.curve=c[0];o.points=c.slice(1).map(s=>s.includes(':')?s.split(':').map(Number):s);o.slides=num(p[6]);o.length=num(p[7]);}
        else if(type&8){o.type='spinner';o.endTime=num(p[5]);}
        else if(type&128){o.type='hold';o.endTime=num((p[5]||'').split(':')[0]);}
        else bad();
        objects.push(o);
      }
    }
    if(!at)bad('This beatmap is empty.');
    const mode=Number(sec.General.Mode||0),keys=mode===3?Math.round(Number(sec.Difficulty.CircleSize)):0;
    if(keys>0)for(const o of objects)o.column=Math.min(keys-1,Math.max(0,Math.floor(o.x*keys/512)))+1;
    const background=events.find(e=>e[0]==='0'&&e[2])?.[2].replace(/^"|"$/g,'')||'';
    return {formatVersion:+head[1],mode:MODES[mode]||String(mode),general:sec.General,editor:sec.Editor,metadata:sec.Metadata,difficulty:sec.Difficulty,background,breaks:events.filter(e=>e[0]==='2'||e[0]==='Break').map(e=>({start:Number(e[1]),end:Number(e[2])})),timingPoints:timing,hitObjects:objects};
  }
  window.ConvertOsu=async function(file,target){
    if(file.size>LIMIT)bad('This beatmap is too large to read here.');
    const d=parse(await file.text());
    if(target==='json')return new Blob([JSON.stringify(d,null,1)],{type:'application/json'});
    if(!d.hitObjects.length)bad('This beatmap has no hit objects to list. Choose JSON for its settings.');
    const cols=['timeMs','type','x','y','endTimeMs','column','newCombo','hitSound','curve','slides','pixelLength'];
    const rows=d.hitObjects.map(o=>[o.time,o.type,o.x,o.y,o.endTime,o.column,o.newCombo,o.hitSound,o.curve,o.slides,o.length]);
    return new Blob([[cols,...rows].map(r=>r.map(cell).join(',')).join('\r\n')+'\r\n'],{type:'text/csv'});
  };
})();
