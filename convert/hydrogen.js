// Hydrogen drum machine songs (.h2song): the arranged patterns as a MIDI drum file or a CSV
// note list, built on this device. Swing and humanize settings are not applied.
(function(){
  const bad=m=>{throw Error(m||'This is not a readable Hydrogen song.');};
  const kids=(e,n)=>e?[...e.children].filter(c=>c.localName===n):[],kid=(e,n)=>kids(e,n)[0];
  const txt=(e,n,d='')=>{const c=kid(e,n);return c?c.textContent.trim():d;};
  const num=(e,n,d)=>{const v=txt(e,n);if(v==='')return d;const x=Number(v);if(!Number.isFinite(x))bad('A number in this song cannot be read.');return x;};
  const KEYS=['C','Cs','D','Ef','E','F','Fs','G','Af','A','Bf','B'];
  function read(text){
    const d=new DOMParser().parseFromString(text,'application/xml'),song=d.documentElement;
    if(d.getElementsByTagName('parsererror').length||song.localName!=='song')bad();
    const bpm=num(song,'bpm',120);if(!(bpm>=10&&bpm<=1000))bad('This song has a tempo out of range.');
    const instruments=new Map(kids(kid(song,'instrumentList'),'instrument').map((e,i)=>{
      const note=num(e,'midiOutNote',36+i),channel=num(e,'midiOutChannel',-1);
      return [txt(e,'id'),{name:txt(e,'name'),note,channel:channel>=0&&channel<16?channel:9,muted:txt(e,'isMuted')==='true'}];
    }));
    const patterns=new Map(kids(kid(song,'patternList'),'pattern').map(p=>{
      const name=txt(p,'name')||txt(p,'pattern_name');
      const list=kid(p,'noteList');
      if(!list&&kid(p,'sequenceList'))bad('This song was saved by a very old Hydrogen. Open and save it in a newer one first.');
      return [name,{name,size:num(p,'size',192),notes:kids(list,'note')}];
    }));
    const virtual=new Map(kids(kid(song,'virtualPatternList'),'pattern').map(p=>[txt(p,'name'),kids(p,'virtual').map(v=>v.textContent.trim())]));
    const sequence=kid(song,'patternSequence');
    let columns=kids(sequence,'group').map(g=>kids(g,'patternID').map(x=>x.textContent.trim()));
    if(!columns.length)columns=kids(sequence,'patternID').map(x=>[x.textContent.trim()]);
    if(columns.length>10000)bad('This song is too long to convert here.');
    const notes=[];let start=0;
    for(const column of columns){
      const names=new Set(),add=n=>{if(names.has(n))return;names.add(n);(virtual.get(n)||[]).forEach(add);};
      column.forEach(add);
      const used=[...names].map(n=>patterns.get(n)).filter(Boolean);
      const length=used.length?Math.max(...used.map(p=>p.size)):192;
      for(const p of used)for(const n of p.notes){
        const position=num(n,'position',0);
        if(position<0||position>=p.size||txt(n,'note_off')==='true')continue;
        const inst=instruments.get(txt(n,'instrument'));if(!inst)continue;
        const key=/^([A-G][sf]?)(-?\d)$/.exec(txt(n,'key','C0')),offset=key&&KEYS.includes(key[1])?KEYS.indexOf(key[1])+12*Number(key[2]):0;
        const velocity=num(n,'velocity',0.8),pitch=inst.note+offset;
        if(!(velocity>0)||pitch<0||pitch>127)continue;
        notes.push({tick:start+position,length:num(n,'length',-1),pitch,velocity:Math.max(1,Math.min(127,Math.round(velocity*127))),channel:inst.channel,instrument:inst.name,muted:inst.muted,pattern:p.name});
        if(notes.length>500000)bad('This song has too many notes to convert here.');
      }
      start+=length;
    }
    if(!notes.length)bad(columns.length?'The arranged song has no notes.':'This song has no patterns placed on its timeline.');
    notes.sort((a,b)=>a.tick-b.tick||a.pitch-b.pitch);
    return {bpm,name:txt(song,'name'),notes,end:start};
  }
  const varlen=n=>{const o=[n&127];while((n>>>=7))o.unshift(128|(n&127));return o;};
  // 48 ticks per quarter note, the same as Hydrogen
  function midi(song){
    const events=[],next=new Map();
    const heard=song.notes.filter(n=>!n.muted);
    if(!heard.length)bad('Every instrument with notes is muted in this song.');
    for(let i=heard.length-1;i>=0;i--){
      const n=heard[i],id=n.channel*128+n.pitch;
      let length=n.length>0?n.length:12;
      const later=next.get(id);if(later!==undefined&&later>n.tick)length=Math.min(length,later-n.tick);
      next.set(id,n.tick);
      events.push([n.tick,1,[0x90|n.channel,n.pitch,n.velocity]],[n.tick+length,0,[0x80|n.channel,n.pitch,0]]);
    }
    events.sort((a,b)=>a[0]-b[0]||a[1]-b[1]);
    const us=Math.round(60000000/song.bpm),name=[...new TextEncoder().encode(song.name)];
    const body=[0,0xff,0x51,3,us>>>16&255,us>>>8&255,us&255];
    if(name.length)body.push(0,0xff,3,...varlen(name.length),...name);
    let at=0;
    for(const [tick,,bytes] of events){for(const b of varlen(tick-at))body.push(b);for(const b of bytes)body.push(b);at=tick;}
    body.push(...varlen(Math.max(0,song.end-at)),0xff,0x2f,0);
    const head=[0x4d,0x54,0x68,0x64,0,0,0,6,0,0,0,1,0,48,0x4d,0x54,0x72,0x6b,body.length>>>24,body.length>>>16&255,body.length>>>8&255,body.length&255];
    return new Blob([new Uint8Array(head),new Uint8Array(body)],{type:'audio/midi'});
  }
  window.ConvertHydrogen=async function(file,target){
    if(file.size>20*1024*1024)bad('This file is too large to read here.');
    const song=read((await file.text()).replace(/^\uFEFF/,''));
    if(target==='mid')return midi(song);
    const q=v=>{let s=String(v);if(/^[=+\-@\t\r]/.test(s))s="'"+s;return /[",\n\r]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s;};
    const rows=song.notes.map(n=>[+(n.tick/48).toFixed(4),+(n.tick*60/48/song.bpm).toFixed(4),q(n.instrument),n.pitch,n.velocity,q(n.pattern),n.muted?'yes':''].join(','));
    return new Blob(['\uFEFFbeat,seconds,instrument,midi_note,velocity,pattern,muted\r\n'+rows.join('\r\n')+'\r\n'],{type:'text/csv'});
  };
})();
