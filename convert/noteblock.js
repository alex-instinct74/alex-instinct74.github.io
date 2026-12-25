// Note Block Studio songs (.nbs) to MIDI or a note list (CSV), on device
(function(){
  const fail=m=>{throw Error(m);};
  const NAMES=['Harp','Double bass','Bass drum','Snare','Click','Guitar','Flute','Bell','Chime','Xylophone','Iron xylophone','Cow bell','Didgeridoo','Bit','Banjo','Pling'];
  // General MIDI program per built-in sound, or a drum key; octave is how far the Minecraft sound sits from the written key
  const PROGRAM=[0,32,null,null,null,24,73,9,14,13,11,null,58,80,105,4];
  const DRUM={2:36,3:38,4:37,11:56};
  const OCTAVE=[0,-2,0,0,0,-1,1,2,2,2,0,0,-2,0,0,0];
  function read(bytes){
    const d=new DataView(bytes.buffer);let p=0;
    const need=n=>{if(p+n>bytes.length)fail('This song file is cut off or is not a Note Block Studio song.');};
    const u8=()=>(need(1),bytes[p++]);
    const i16=()=>{need(2);const v=d.getInt16(p,true);p+=2;return v;};
    const i32=()=>{need(4);const v=d.getInt32(p,true);p+=4;return v;};
    const str=()=>{const n=i32();if(n<0||n>1e6)fail('This is not a Note Block Studio song.');need(n);const s=new TextDecoder('windows-1252').decode(bytes.subarray(p,p+n));p+=n;return s;};
    let version=0,vanilla=10;
    if(i16()===0){version=u8();vanilla=u8();if(version>=3)i16();}
    if(version>5)fail('This song was saved by a newer Note Block Studio than this converter supports.');
    const layerCount=i16();if(layerCount<0)fail('This is not a Note Block Studio song.');
    const song={version,vanilla,title:str(),author:str()};str();str();
    song.tempo=i16()/100;if(!(song.tempo>0))fail('This is not a Note Block Studio song.');
    u8();u8();song.beats=u8();for(let i=0;i<5;i++)i32();str();
    if(version>=4){u8();u8();i16();}
    const notes=[];let tick=-1;
    for(let jump=i16();jump;jump=i16()){
      if(jump<0)fail('This song file is damaged.');tick+=jump;let layer=-1;
      for(let step=i16();step;step=i16()){
        if(step<0)fail('This song file is damaged.');layer+=step;
        const n={tick,layer,instrument:u8(),key:u8(),velocity:100,pan:0,pitch:0};
        if(version>=4){n.velocity=u8();n.pan=u8()-100;n.pitch=i16();}
        notes.push(n);if(notes.length>400000)fail('This song has too many notes to convert here.');
      }
    }
    const layers=[],custom=[];
    if(p<bytes.length){
      for(let i=0;i<layerCount;i++){const l={name:str(),volume:100};if(version>=4)u8();l.volume=u8();if(version>=2)u8();layers.push(l);}
      if(p<bytes.length){const n=u8();for(let i=0;i<n;i++){custom.push(str());str();u8();u8();}}
    }
    return Object.assign(song,{notes,layers,custom});
  }
  const varint=(out,v)=>{const s=[v&127];while((v>>>=7))s.unshift(v&127|128);out.push(...s);};
  function midi(song){
    const STEP=120,LENGTH=480,events=[],byKey=new Map(),channel=new Map(),free=[0,1,2,3,4,5,6,7,8,10,11,12,13,14,15];
    const tempo=(tick,tps)=>{const us=Math.round(4e6/tps);if(us>0xffffff)fail('This song is too slow to write as MIDI.');events.push([tick*STEP,0,[0xff,0x51,3,us>>16&255,us>>8&255,us&255]]);};
    tempo(0,song.tempo);
    for(const n of song.notes){
      const custom=n.instrument>=song.vanilla?song.custom[n.instrument-song.vanilla]:null;
      if(custom==='Tempo Changer'){if(n.pitch)tempo(n.tick,Math.abs(n.pitch)/15);continue;}
      const volume=(song.layers[n.layer]||{volume:100}).volume;
      const vel=Math.min(127,Math.round(n.velocity*volume/10000*127));if(vel<1)continue;
      const sound=custom===null?n.instrument:-1;
      let ch,key;
      if(sound in DRUM){ch=9;key=DRUM[sound];}
      else{
        const program=sound>=0&&sound<16?PROGRAM[sound]:0;
        if(!channel.has(program)){const c=free.shift();if(c===undefined){channel.set(program,0);}else{channel.set(program,c);events.push([0,1,[0xc0|c,program]]);}}
        ch=channel.get(program);
        key=n.key+21+Math.round(n.pitch/100)+12*(OCTAVE[sound]||0);
      }
      if(key<0||key>127)continue;
      const id=ch*128+key,on=n.tick*STEP,prev=byKey.get(id);
      if(prev&&prev.on===on){prev.vel=Math.max(prev.vel,vel);continue;}
      if(prev&&prev.off>on)prev.off=on;
      const note={ch,key,on,off:on+LENGTH,vel};byKey.set(id,note);events.push(note);
    }
    const flat=[];
    for(const e of events){if(Array.isArray(e))flat.push(e);else flat.push([e.on,3,[0x90|e.ch,e.key,e.vel]],[e.off,2,[0x80|e.ch,e.key,0]]);}
    flat.sort((a,b)=>a[0]-b[0]||a[1]-b[1]);
    const body=[];let last=0;
    for(const [at,,data] of flat){varint(body,at-last);last=at;for(const b of data)body.push(b);}
    body.push(0,0xff,0x2f,0);
    const n=body.length;
    return new Blob([new Uint8Array([77,84,104,100,0,0,0,6,0,0,0,1,1,224,77,84,114,107,n>>>24,n>>16&255,n>>8&255,n&255]),new Uint8Array(body)],{type:'audio/midi'});
  }
  window.ConvertNoteBlock=async function(file,target){
    if(file.size>16*1024*1024)fail('This file is too large to convert here.');
    const song=read(new Uint8Array(await file.arrayBuffer()));
    if(!song.notes.length)fail('This song has no notes.');
    if(target==='mid')return midi(song);
    const cell=v=>{v=String(v);return /[",\r\n]/.test(v)||/^[=+\-@]/.test(v)&&isNaN(v)?'"'+(/^[=+\-@]/.test(v)?"'":'')+v.replace(/"/g,'""')+'"':v;};
    const name=i=>i<song.vanilla?NAMES[i]||'Instrument '+i:song.custom[i-song.vanilla]||'Custom '+(i-song.vanilla+1);
    return new Blob(['tick,layer,layer_name,instrument,key,velocity,panning,fine_pitch\n'+song.notes.map(n=>[n.tick,n.layer+1,(song.layers[n.layer]||{}).name||'',name(n.instrument),n.key,n.velocity,n.pan,n.pitch].map(cell).join(',')+'\n').join('')],{type:'text/csv'});
  };
})();
