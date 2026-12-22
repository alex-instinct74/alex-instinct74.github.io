(function(){
  'use strict';
  const RATE=44100,MAX_BYTES=2*1024*1024,MAX_NOTES=20000,MAX_EVENTS=300000,MAX_SECONDS=600;
  const NAMES=['C','C#','D','D#','E','F','F#','G','G#','A','A#','B'];
  const bad=m=>{throw Error(m||'This MIDI file is damaged or incomplete.');};

  function unwrap(u){
    const tag=(o,n=4)=>String.fromCharCode(...u.subarray(o,o+n));
    if(tag(0)!=='RIFF')return u;
    if(tag(8)!=='RMID')bad('Expected a standard MIDI or RIFF MIDI (.rmi) file.');
    for(let o=12;o+8<=u.length;){
      const len=u[o+4]+u[o+5]*256+u[o+6]*65536+u[o+7]*16777216;
      if(o+8+len>u.length)bad();
      if(tag(o)==='data')return u.subarray(o+8,o+8+len);
      o+=8+len+(len&1);
    }
    bad('This .rmi has no MIDI data.');
  }

  function parse(u){
    let p=0;
    const need=n=>{if(p+n>u.length)bad();};
    const u16=()=>{need(2);const v=u[p]*256+u[p+1];p+=2;return v;};
    const u32=()=>u16()*65536+u16();
    const id=()=>{need(4);const s=String.fromCharCode(u[p],u[p+1],u[p+2],u[p+3]);p+=4;return s;};
    if(u.length<14||id()!=='MThd')bad('Expected a Standard MIDI File (.mid).');
    const hlen=u32();if(hlen<6)bad();
    const format=u16(),ntracks=u16(),division=u16();p+=hlen-6;
    if(format>1)bad('MIDI format 2 (independent sequences) is not supported.');
    if(!ntracks||ntracks>256||!division)bad();
    const events=[];let seen=0,order=0;
    while(seen<ntracks){
      const type=id(),len=u32();need(len);
      if(type!=='MTrk'){p+=len;continue;}
      const end=p+len,track=seen++;let tick=0,running=0;
      const byte=()=>{if(p>=end)bad();return u[p++];};
      const vlq=()=>{let v=0;for(let i=0;i<4;i++){const b=byte();v=v*128+(b&127);if(b<128)return v;}bad();};
      while(p<end){
        tick+=vlq();let status=byte();
        if(events.length>=MAX_EVENTS)bad('This MIDI file has too many events.');
        if(status===0xFF){
          const meta=byte(),n=vlq();if(p+n>end)bad();
          if(meta===0x01||meta===0x05)events.push({tick,track,order:order++,meta,text:u.slice(p,p+n)});
          if(meta===0x51&&n===3)events.push({tick,track,order:order++,tempo:u[p]*65536+u[p+1]*256+u[p+2]});
          p+=n;running=0;if(meta===0x2F)break;
          continue;
        }
        if(status===0xF0||status===0xF7){const n=vlq();if(p+n>end)bad();p+=n;running=0;continue;}
        if(status<128){if(!running)bad();p--;status=running;}else if(status>=0xF0)bad();else running=status;
        const kind=status>>4,a=byte(),b=kind===12||kind===13?0:byte();
        if(a>127||b>127)bad();
        events.push({tick,track,order:order++,kind,channel:status&15,a,b});
      }
      events.push({tick,track,order:order++,end:true});
      p=end;
    }
    return {format,tracks:ntracks,division,events};
  }

  function notesOf(midi){
    const {division,events}=midi;
    events.sort((x,y)=>x.tick-y.tick||x.track-y.track||x.order-y.order);
    let perTick,smpte=false;
    if(division&0x8000){
      let fps=256-(division>>8);if(fps===29)fps=30000/1001;const tpf=division&255;if(!tpf)bad();
      perTick=1/(fps*tpf);smpte=true;
    }else perTick=0.5/division;
    let lastTick=0,time=0;const tempos=[];
    const channels=Array.from({length:16},()=>({program:0,volume:100,expression:127,pan:64,pedal:false}));
    const open=new Map(),held=Array.from({length:16},()=>[]),notes=[],words=[];
    const finish=(n,tick,t)=>{n.soundEnd=t;};
    const release=(key,tick,t)=>{
      const list=open.get(key);if(!list||!list.length)return;
      const n=list.shift();n.duration=t-n.start;n.durationTicks=tick-n.tick;
      if(channels[n.channel-1].pedal)held[n.channel-1].push(n);else finish(n,tick,t);
    };
    for(const e of events){
      time+=(e.tick-lastTick)*perTick;lastTick=e.tick;
      if(time>MAX_SECONDS)bad('MIDI conversion is limited to 10 minutes.');
      if(e.tempo!==undefined){if(!e.tempo)bad();if(!smpte)perTick=e.tempo/1e6/division;tempos.push({tick:e.tick,seconds:time,bpm:+(6e7/e.tempo).toFixed(3)});continue;}
      if(e.end)continue;
      if(e.text){words.push({meta:e.meta,track:e.track,bytes:e.text,time});continue;}
      const c=channels[e.channel],key=e.track+':'+e.channel+':'+e.a;
      if(e.kind===9&&e.b){
        if(notes.length>=MAX_NOTES)bad('MIDI conversion is limited to 20,000 notes.');
        const n={track:e.track+1,channel:e.channel+1,pitch:e.a,note:NAMES[e.a%12]+(Math.floor(e.a/12)-1),velocity:e.b,program:c.program+1,start:time,duration:0,tick:e.tick,durationTicks:0,soundEnd:null,gain:(c.volume/127)*(c.expression/127),pan:c.pan};
        notes.push(n);if(!open.has(key))open.set(key,[]);open.get(key).push(n);
      }else if(e.kind===8||e.kind===9)release(key,e.tick,time);
      else if(e.kind===12)c.program=e.a;
      else if(e.kind===11){
        if(e.a===7)c.volume=e.b;else if(e.a===11)c.expression=e.b;else if(e.a===10)c.pan=e.b;
        else if(e.a===64){c.pedal=e.b>=64;if(!c.pedal){for(const n of held[e.channel])finish(n,e.tick,time);held[e.channel]=[];}}
      }
    }
    for(const list of open.values())for(const n of list){n.duration=time-n.start;n.durationTicks=lastTick-n.tick;n.soundEnd=time;}
    for(const n of notes)if(n.soundEnd===null)n.soundEnd=time;
    if(!notes.length)bad('This MIDI file has no notes.');
    return {notes,tempos,words,seconds:time};
  }

  async function render(notes){
    const tail=0.4;
    let end=0;for(const n of notes)end=Math.max(end,n.soundEnd);
    const length=Math.ceil((end+tail)*RATE),L=new Float32Array(length),R=new Float32Array(length);
    const SIZE=4096,table=new Float32Array(SIZE);
    for(let i=0;i<SIZE;i++){const x=2*Math.PI*i/SIZE;table[i]=(Math.sin(x)+0.35*Math.sin(2*x)+0.15*Math.sin(3*x))/1.3;}
    let budget=0,seed=1;
    for(const n of notes){
      const drum=n.channel===10;
      const from=Math.round(n.start*RATE),hold=drum?0.12:Math.min(Math.max(n.soundEnd-n.start,0.03),30);
      const rel=drum?0.02:0.15,total=Math.min(Math.ceil((hold+rel)*RATE),length-from);
      const amp=(n.velocity/127)*n.gain*0.22,pan=n.pan/127,l=amp*Math.cos(pan*Math.PI/2),r=amp*Math.sin(pan*Math.PI/2);
      const step=440*Math.pow(2,(n.pitch-69)/12)*SIZE/RATE,attack=0.006*RATE,holdN=hold*RATE,relN=rel*RATE,decay=Math.exp(-1/((drum?0.035:1.2)*RATE));
      let phase=0,level=1;
      for(let i=0;i<total;i++){
        let env=level;level*=decay;
        if(i<attack)env*=i/attack;
        if(i>holdN)env*=Math.max(0,1-(i-holdN)/relN);
        let s;
        if(drum){seed=(Math.imul(seed,1664525)+1013904223)|0;s=seed/2147483648;}
        else{s=table[phase&(SIZE-1)];phase+=step;}
        L[from+i]+=s*env*l;R[from+i]+=s*env*r;
      }
      budget+=total;if(budget>4e6){budget=0;await new Promise(ok=>setTimeout(ok));}
    }
    let peak=0;for(let i=0;i<length;i++)peak=Math.max(peak,Math.abs(L[i]),Math.abs(R[i]));
    const scale=peak>0?0.89/peak:1;
    const out=new DataView(new ArrayBuffer(44+length*4));
    const tag=(o,s)=>{for(let i=0;i<4;i++)out.setUint8(o+i,s.charCodeAt(i));};
    tag(0,'RIFF');out.setUint32(4,36+length*4,true);tag(8,'WAVE');tag(12,'fmt ');out.setUint32(16,16,true);out.setUint16(20,1,true);out.setUint16(22,2,true);out.setUint32(24,RATE,true);out.setUint32(28,RATE*4,true);out.setUint16(32,4,true);out.setUint16(34,16,true);tag(36,'data');out.setUint32(40,length*4,true);
    for(let i=0;i<length;i++){out.setInt16(44+i*4,Math.round(L[i]*scale*32767),true);out.setInt16(46+i*4,Math.round(R[i]*scale*32767),true);}
    return new Blob([out],{type:'audio/wav'});
  }

  // Karaoke words: lyric events if present, otherwise the track with the most text events.
  function lyrics(words){
    const join=list=>{const a=new Uint8Array(list.reduce((n,w)=>n+w.bytes.length,0));let o=0;for(const w of list){a.set(w.bytes,o);o+=w.bytes.length;}return a;};
    let utf=true;try{new TextDecoder('utf-8',{fatal:true}).decode(join(words));}catch{utf=false;}
    const dec=new TextDecoder(utf?'utf-8':'windows-1252');
    const all=words.map(w=>({...w,s:dec.decode(w.bytes)}));
    const title=(all.find(w=>w.s.startsWith('@T'))||{s:''}).s.slice(2).trim();
    let sung=all.filter(w=>w.meta===5);
    if(!sung.length){
      const byTrack=new Map();
      for(const w of all)if(w.meta===1&&!w.s.startsWith('@')){if(!byTrack.has(w.track))byTrack.set(w.track,[]);byTrack.get(w.track).push(w);}
      sung=[...byTrack.values()].sort((a,b)=>b.length-a.length)[0]||[];
      if(sung.length<2)sung=[];
    }
    const lines=[];let line=null,fresh=true,gap=false;
    for(const w of sung){
      let s=w.s;
      if(s[0]==='\\'){fresh=true;gap=lines.length>0;s=s.slice(1);}else if(s[0]==='/'){fresh=true;s=s.slice(1);}
      const pieces=s.split(/\r\n|\r|\n/);
      pieces.forEach((part,i)=>{
        if(i)fresh=true;
        if(!part)return;
        if(fresh){line={time:w.time,text:'',gap};lines.push(line);fresh=false;gap=false;}
        line.text+=part;
      });
    }
    const out=lines.map(l=>({...l,text:l.text.replace(/\s+/g,' ').trim()})).filter(l=>l.text);
    if(!out.length)bad('No karaoke lyrics are stored in this file.');
    return {title,lines:out};
  }

  window.ConvertMidi=async function(file,target){
    if(file.size>MAX_BYTES)throw Error('MIDI files are limited to 2 MB.');
    const midi=parse(unwrap(new Uint8Array(await file.arrayBuffer()))),data=notesOf(midi);
    if(target==='mid')return new Blob([unwrap(new Uint8Array(await file.arrayBuffer()))],{type:'audio/midi'});
    if(target==='txt'||target==='lrc'){
      const k=lyrics(data.words);
      if(target==='txt')return new Blob([k.lines.map((l,i)=>(l.gap&&i?'\n':'')+l.text).join('\n')+'\n'],{type:'text/plain'});
      const stamp=t=>{const c=Math.round(t*100);return String(Math.floor(c/6000)).padStart(2,'0')+':'+String(Math.floor(c/100)%60).padStart(2,'0')+'.'+String(c%100).padStart(2,'0');};
      return new Blob([(k.title?'[ti:'+k.title.replace(/[\[\]\r\n]/g,' ')+']\n':'')+k.lines.map(l=>'['+stamp(l.time)+']'+l.text).join('\n')+'\n'],{type:'text/plain'});
    }
    const r=x=>+x.toFixed(6);
    if(target==='csv'){
      const rows=['track,channel,pitch,note,velocity,program,start_seconds,duration_seconds,start_tick,duration_ticks'];
      for(const n of data.notes)rows.push([n.track,n.channel,n.pitch,n.note,n.velocity,n.program,r(n.start),r(n.duration),n.tick,n.durationTicks].join(','));
      return new Blob([rows.join('\n')+'\n'],{type:'text/csv'});
    }
    if(target==='json')return new Blob([JSON.stringify({format:midi.format,tracks:midi.tracks,division:midi.division,seconds:r(data.seconds),tempos:data.tempos,notes:data.notes.map(n=>({track:n.track,channel:n.channel,pitch:n.pitch,note:n.note,velocity:n.velocity,program:n.program,start:r(n.start),duration:r(n.duration),tick:n.tick,durationTicks:n.durationTicks}))},null,2)+'\n'],{type:'application/json'});
    return render(data.notes);
  };
})();
