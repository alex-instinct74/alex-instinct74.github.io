// Clone Hero / Moonscraper charts (.chart) to the matching game MIDI or a note list (CSV), on device
(function(){
  const fail=m=>{throw Error(m);};
  const PARTS={Single:'PART GUITAR',DoubleGuitar:'PART GUITAR COOP',DoubleBass:'PART BASS',DoubleRhythm:'PART RHYTHM',Keyboard:'PART KEYS'};
  const BASE={Easy:60,Medium:72,Hard:84,Expert:96},COLOR=['green','red','yellow','blue','orange'];
  function read(text){
    const sections={};let name=null,open=false;
    for(const raw of text.split(/\r\n|\n|\r/)){
      const line=raw.trim();let m;
      if(!line)continue;
      if((m=/^\[(.+)\]$/.exec(line))){name=m[1];sections[name]=sections[name]||[];open=false;}
      else if(line==='{')open=true;else if(line==='}'){open=false;name=null;}
      else if(open&&name&&(m=/^(.+?)\s*=\s*(.*)$/.exec(line)))sections[name].push([m[1],m[2]]);
    }
    if(!sections.SyncTrack)fail('This is not a Clone Hero .chart file.');
    const song=Object.fromEntries(sections.Song||[]),resolution=Number(song.Resolution||192);
    if(!(resolution>0&&resolution<32768&&Number.isInteger(resolution)))fail('This chart has an unusable resolution.');
    const tick=k=>{const t=Number(k);if(!(Number.isInteger(t)&&t>=0&&t<0x0fffffff))fail('This chart has a broken note position.');return t;};
    const tempos=[],signatures=[],markers=[],tracks=[],other=[];
    for(const [k,v] of sections.SyncTrack){
      const p=v.split(/\s+/);
      if(p[0]==='B'){const bpm=Number(p[1])/1000;if(!(bpm>3.6))fail('This chart has a broken tempo.');tempos.push({tick:tick(k),bpm});}
      else if(p[0]==='TS'){const n=Number(p[1]),pow=p[2]===undefined?2:Number(p[2]);if(n>0&&n<256&&pow>=0&&pow<8)signatures.push({tick:tick(k),n,pow});}
    }
    tempos.sort((a,b)=>a.tick-b.tick);if(!tempos.length||tempos[0].tick>0)tempos.unshift({tick:0,bpm:120});
    for(const [k,v] of sections.Events||[]){const m=/^E\s+"(.*)"$/.exec(v);if(m)markers.push({tick:tick(k),text:m[1]});}
    let count=0;
    for(const [title,lines] of Object.entries(sections)){
      if(['Song','SyncTrack','Events'].includes(title))continue;
      const m=/^(Easy|Medium|Hard|Expert)(.+)$/.exec(title);
      if(!m||!PARTS[m[2]]){if(lines.some(l=>/^N /.test(l[1])))other.push(title);continue;}
      const at=new Map(),power=[],events=[];
      for(const [k,v] of lines){
        const p=v.split(/\s+/),t=tick(k);
        if(p[0]==='N'){
          const fret=Number(p[1]),len=tick(p[2]);if(++count>300000)fail('This chart has too many notes to convert here.');
          const n=at.get(t)||{tick:t,frets:new Map(),forced:false,tap:false};at.set(t,n);
          if(fret===5)n.forced=true;else if(fret===6)n.tap=true;else if(fret<=4||fret===7)n.frets.set(fret,len);
        }else if(p[0]==='S'&&p[1]==='2')power.push({tick:t,len:tick(p[2])});
        else if(p[0]==='E')events.push({tick:t,text:v.slice(2).replace(/^"|"$/g,'')});
      }
      const notes=[...at.values()].filter(n=>n.frets.size).sort((a,b)=>a.tick-b.tick);
      if(notes.length)tracks.push({difficulty:m[1],instrument:m[2],notes,power,events});
    }
    if(other.length)fail('This chart has drum or six-fret parts ('+other.slice(0,3).join(', ')+'), which are not supported yet.');
    if(!tracks.length)fail('No five-fret notes were found in this chart.');
    return {resolution,tempos,signatures,markers,tracks,title:String(song.Name||'').replace(/^"|"$/g,'')};
  }
  const varint=(out,v)=>{const s=[v&127];while((v>>>=7))s.unshift(v&127|128);out.push(...s);};
  const meta=(type,text)=>{const b=new TextEncoder().encode(text),out=[0xff,type];varint(out,b.length);out.push(...b);return out;};
  function chunk(events){
    events.sort((a,b)=>a[0]-b[0]||a[1]-b[1]);const body=[];let last=0;
    for(const [at,,data] of events){varint(body,at-last);last=at;for(const x of data)body.push(x);}
    body.push(0,0xff,0x2f,0);const n=body.length;
    return new Uint8Array([77,84,114,107,n>>>24,n>>16&255,n>>8&255,n&255,...body]);
  }
  function midi(c){
    const out=[];
    const sync=[[0,0,meta(3,c.title||'chart')]];
    for(const t of c.tempos){const us=Math.round(6e7/t.bpm);sync.push([t.tick,1,[0xff,0x51,3,us>>16&255,us>>8&255,us&255]]);}
    for(const s of c.signatures)sync.push([s.tick,1,[0xff,0x58,4,s.n,s.pow,24,8]]);
    out.push(chunk(sync));
    if(c.markers.length)out.push(chunk([[0,0,meta(3,'EVENTS')],...c.markers.map(m=>[m.tick,1,meta(1,'['+m.text+']')])]));
    const hopo=Math.floor(65*c.resolution/192);
    for(const instrument of Object.keys(PARTS)){
      const mine=c.tracks.filter(t=>t.instrument===instrument);if(!mine.length)continue;
      const spans=new Map(),events=[[0,0,meta(3,PARTS[instrument])]];
      const add=(key,on,len)=>{let l=spans.get(key);if(!l)spans.set(key,l=new Map());l.set(on,Math.max(l.get(on)||0,Math.max(1,len)));};
      let opens=false;
      for(const t of mine){
        const base=BASE[t.difficulty];let prev=null;
        for(const n of t.notes){
          let longest=0;
          for(const [fret,len] of n.frets){if(fret===7){opens=true;add(base-1,n.tick,len);}else add(base+fret,n.tick,len);longest=Math.max(longest,len);}
          // "forced" in a chart flips what the note would be; MIDI says which one it becomes
          if(n.forced&&prev){const [only]=n.frets.keys(),natural=n.frets.size===1&&n.tick-prev.tick<=hopo&&!(prev.frets.size===1&&prev.frets.has(only));add(base+(natural?6:5),n.tick,1);}
          if(n.tap)add(104,n.tick,Math.max(1,longest));
          prev=n;
        }
        for(const s of t.power)add(116,s.tick,s.len);
        for(const e of t.events)if(e.text==='solo')add(103,e.tick,(t.events.find(x=>x.text==='soloend'&&x.tick>e.tick)||e).tick-e.tick+1);
      }
      if(opens)events.push([0,0,meta(1,'[ENHANCED_OPENS]')]);
      for(const [key,l] of spans){
        const starts=[...l.keys()].sort((a,b)=>a-b);
        starts.forEach((on,i)=>{const off=Math.min(on+l.get(on),i+1<starts.length?starts[i+1]:Infinity);events.push([on,3,[0x90,key,100]],[off,2,[0x80,key,0]]);});
      }
      out.push(chunk(events));
    }
    const head=new Uint8Array([77,84,104,100,0,0,0,6,0,1,0,out.length,c.resolution>>8,c.resolution&255]);
    return new Blob([head,...out],{type:'audio/midi'});
  }
  function csv(c){
    const beats=[];let sec=0;
    c.tempos.forEach((t,i)=>{if(i)sec+=(t.tick-c.tempos[i-1].tick)/c.resolution*60/c.tempos[i-1].bpm;beats.push(sec);});
    const time=x=>{let i=0;while(i+1<c.tempos.length&&c.tempos[i+1].tick<=x)i++;return beats[i]+(x-c.tempos[i].tick)/c.resolution*60/c.tempos[i].bpm;};
    let out='instrument,difficulty,tick,seconds,frets,sustain_ticks,forced,tap\n';
    for(const t of c.tracks)for(const n of t.notes)out+=[t.instrument,t.difficulty,n.tick,time(n.tick).toFixed(3),[...n.frets.keys()].sort().map(f=>f===7?'open':COLOR[f]).join('+'),Math.max(...n.frets.values()),n.forced?'yes':'',n.tap?'yes':''].join(',')+'\n';
    return new Blob([out],{type:'text/csv'});
  }
  window.ConvertChart=async function(file,target){
    if(file.size>16*1024*1024)fail('This file is too large to convert here.');
    const b=new Uint8Array(await file.arrayBuffer());
    const code=b[0]===0xff&&b[1]===0xfe?'utf-16le':b[0]===0xfe&&b[1]===0xff?'utf-16be':'utf-8';
    const c=read(new TextDecoder(code).decode(b));
    return target==='mid'?midi(c):csv(c);
  };
})();
