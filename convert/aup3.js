// Audacity projects (.aup3) to a mixed-down WAV or one WAV per track (ZIP), on device
(function(){
  const fail=m=>{throw Error(m);};
  const LIMIT=80e6;
  // Audacity's binary XML: a name table (dict) followed by tagged records (doc)
  function parse(bytes){
    const d=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);let p=0,size=1,names=[],nodes=0;
    const root={name:'',attrs:{},kids:[]},stack=[root];
    const u8=()=>d.getUint8(p++),u16=()=>{const v=d.getUint16(p,true);p+=2;return v;},i32=()=>{const v=d.getInt32(p,true);p+=4;return v;};
    const text=n=>{if(n<0||p+n>bytes.length)fail('The project record inside this file is damaged.');let s='';if(size===1)s=new TextDecoder().decode(bytes.subarray(p,p+n));else for(let i=0;i<n;i+=size)s+=String.fromCodePoint(size===2?d.getUint16(p+i,true):d.getUint32(p+i,true));p+=n;return s;};
    const name=id=>{if(!(id in names))fail('The project record inside this file is damaged.');return names[id];};
    const set=(k,v)=>{stack[stack.length-1].attrs[k]=v;};
    try{
      while(p<bytes.length){
        const t=u8();
        if(t===0)size=u8();
        else if(t===1){const n={name:name(u16()),attrs:{},kids:[]};stack[stack.length-1].kids.push(n);stack.push(n);if(++nodes>2e6||stack.length>64)fail('This project is too complex to read here.');}
        else if(t===2){p+=2;if(stack.length>1)stack.pop();}
        else if(t===3){const k=name(u16()),n=i32();set(k,text(n));}
        else if(t===4||t===6){const k=name(u16());set(k,i32());}
        else if(t===5){const k=name(u16());set(k,u8());}
        else if(t===7){const k=name(u16());set(k,Number(d.getBigInt64(p,true)));p+=8;}
        else if(t===8){const k=name(u16());set(k,d.getUint32(p,true));p+=4;}
        else if(t===9){const k=name(u16());set(k,d.getFloat32(p,true));p+=8;}
        else if(t===10){const k=name(u16());set(k,d.getFloat64(p,true));p+=12;}
        else if(t===11||t===12){const n=i32();text(n);}
        else if(t===13||t===14){}
        else if(t===15){const id=u16(),n=u16();names[id]=text(n);}
        else fail('The project record inside this file is damaged.');
      }
    }catch(e){if(e instanceof RangeError)fail('The project record inside this file is damaged.');throw e;}
    return root;
  }
  const kids=(n,k)=>n.kids.filter(c=>c.name===k);
  const num=(v,d)=>{const x=Number(v===undefined?d:v);if(!Number.isFinite(x))fail('This project has a broken number in it.');return x;};
  function wav(channels,rate){
    const n=channels[0].length,c=channels.length,out=new DataView(new ArrayBuffer(44+n*c*2));
    const tag=(o,s)=>{for(let i=0;i<4;i++)out.setUint8(o+i,s.charCodeAt(i));};
    tag(0,'RIFF');out.setUint32(4,36+n*c*2,true);tag(8,'WAVE');tag(12,'fmt ');out.setUint32(16,16,true);out.setUint16(20,1,true);out.setUint16(22,c,true);out.setUint32(24,rate,true);out.setUint32(28,rate*c*2,true);out.setUint16(32,c*2,true);out.setUint16(34,16,true);tag(36,'data');out.setUint32(40,n*c*2,true);
    for(let i=0,o=44;i<n;i++)for(let k=0;k<c;k++,o+=2)out.setInt16(o,Math.max(-32768,Math.min(32767,Math.round(channels[k][i]*32768))),true);
    return out.buffer;
  }
  function read(db){
    const rows=(sql,args)=>{const s=db.prepare(sql),out=[];try{if(args)s.bind(args);while(s.step())out.push(s.get());}finally{s.free();}return out;};
    let rec;
    try{rec=rows('select dict,doc from autosave')[0]||rows('select dict,doc from project')[0];}catch(e){fail('This is not an Audacity .aup3 project, or it is damaged.');}
    if(!rec)fail('No saved project was found. Save and close it in Audacity, then try again.');
    const both=new Uint8Array(rec[0].length+rec[1].length);both.set(rec[0]);both.set(rec[1],rec[0].length);
    const project=kids(parse(both),'project')[0];if(!project)fail('No project was found in this file.');
    const projectRate=num(project.attrs.rate,44100),tempo=project.attrs.time_signature_tempo;
    function block(id){
      const r=rows('select sampleformat,samples from sampleblocks where blockid=?',[id])[0];if(!r)fail('Some audio is missing from this project file.');
      const [format,b]=r,c=new Uint8Array(b),d=new DataView(c.buffer);
      if(format===0x00020001)return Float32Array.from({length:c.length/2},(_,i)=>d.getInt16(i*2,true)/32768);
      if(format===0x00040001)return Float32Array.from({length:c.length/4},(_,i)=>d.getInt32(i*4,true)/8388608);
      if(format===0x0004000F)return Float32Array.from({length:c.length/4},(_,i)=>d.getFloat32(i*4,true));
      fail('This project stores audio in a format that is not supported here.');
    }
    let total=0;
    const tracks=kids(project,'wavetrack').map(t=>{
      const rate=num(t.attrs.rate,projectRate);if(!(rate>=1&&rate<=768000))fail('This project has an unusable sample rate.');
      const clips=kids(t,'waveclip').map(c=>{
        const stretch=num(c.attrs.clipStretchRatio,1),raw=num(c.attrs.rawAudioTempo,0);
        if(Math.abs(stretch-1)>1e-9||(raw>0&&tempo!==undefined&&Math.abs(raw-Number(tempo))>1e-6)||num(c.attrs.centShift,0)!==0)fail('This project has time-stretched or pitch-shifted clips. Export it from Audacity instead.');
        const seq=kids(c,'sequence')[0];if(!seq)return null;
        const offset=num(c.attrs.offset,0),trimL=num(c.attrs.trimLeft,0),trimR=num(c.attrs.trimRight,0);
        const length=num(seq.attrs.numsamples,0),first=Math.round(trimL*rate),last=length-Math.round(trimR*rate);
        if(length<0||length>LIMIT)fail('This project is too long to convert here.');
        if(length>0&&last<=first)fail('A clip in this project is trimmed past its own length for its sample rate, so it cannot be read reliably. Export it from Audacity instead.');
        const env=kids(c,'envelope')[0],points=env?kids(env,'controlpoint').map(q=>[num(q.attrs.t,0),num(q.attrs.val,1)]):[];
        return {start:Math.round((offset+trimL)*rate),first,last,length,points,blocks:kids(seq,'waveblock').map(w=>({start:num(w.attrs.start,0),id:num(w.attrs.blockid,0)}))};
      }).filter(c=>c&&c.last>c.first);
      return {name:String(t.attrs.name||'Track'),rate,linked:num(t.attrs.linked,0),gain:num(t.attrs.gain,1),pan:num(t.attrs.pan,0),mute:!!num(t.attrs.mute,0),solo:!!num(t.attrs.solo,0),clips};
    });
    // audio dragged to before 0:00 is kept: every track shifts by the earliest clip
    const shift=Math.min(0,...tracks.flatMap(t=>t.clips.map(c=>c.start/t.rate)));
    for(const t of tracks){
      const by=Math.round(shift*t.rate);for(const c of t.clips)c.start-=by;
      t.end=t.clips.reduce((m,c)=>Math.max(m,c.start+c.last-c.first),0);
      total+=t.end;if(total>LIMIT)fail('This project is too long to convert here.');
    }
    if(!tracks.some(t=>t.end))fail('This project has no audio in it.');
    for(const t of tracks){
      t.samples=new Float32Array(t.end);
      for(const c of t.clips){
        const data=new Float32Array(c.length);
        for(const b of c.blocks){
          if(b.id<=0)continue; // silent block
          const s=block(b.id);if(b.start<0||b.start+s.length>c.length)fail('The audio blocks in this project do not fit together.');data.set(s,b.start);
        }
        // volume envelope: times are seconds from the start of the clip's stored audio
        const pts=c.points;let k=0;
        for(let i=c.first;i<c.last;i++){
          let g=1;
          if(pts.length){const at=i/t.rate;while(k<pts.length&&pts[k][0]<=at)k++;
            if(!k)g=pts[0][1];else if(k===pts.length)g=pts[k-1][1];else{const a=pts[k-1],z=pts[k];g=a[1]+(z[1]-a[1])*(at-a[0])/(z[0]-a[0]);}}
          const o=c.start+i-c.first;if(o>=0&&o<t.end)t.samples[o]+=data[i]*g;
        }
      }
    }
    // join left/right pairs into one stereo track
    const out=[];
    for(let i=0;i<tracks.length;i++){
      const a=tracks[i],b=tracks[i+1];
      if(a.linked&&b){out.push({...a,channels:[a.samples,b.samples],stereo:true,end:Math.max(a.end,b.end),rate:a.rate});if(b.rate!==a.rate)fail('This stereo track has two different sample rates.');i++;}
      else out.push({...a,channels:[a.samples],stereo:false});
    }
    return {rate:projectRate,tracks:out};
  }
  window.ConvertAup3=async function(file,target,SQL){
    if(file.size>400*1024*1024)fail('This file is too large to convert here.');
    const bytes=new Uint8Array(await file.arrayBuffer());
    if(bytes.length<100||new TextDecoder().decode(bytes.subarray(0,15))!=='SQLite format 3')fail('This is not an Audacity .aup3 project, or it is damaged.');
    bytes[18]=1;bytes[19]=1; // open the write-ahead-log database as a plain one
    let db,p;try{db=new SQL.Database(bytes);p=read(db);}finally{if(db)db.close();}
    const pad=(a,n)=>{const x=new Float32Array(n);x.set(a.subarray(0,n));return x;};
    if(target==='zip'){
      const zip=new window.JSZip();let i=0;
      for(const t of p.tracks){if(!t.end)continue;zip.file(String(++i).padStart(2,'0')+'_'+t.name.replace(/[^\p{L}\p{N} _-]+/gu,'_').slice(0,60)+'.wav',wav(t.channels.map(c=>pad(c,t.end)),t.rate));}
      return zip.generateAsync({type:'blob',compression:'DEFLATE',compressionOptions:{level:3}});
    }
    const solo=p.tracks.some(t=>t.solo),live=p.tracks.filter(t=>t.end&&(solo?t.solo:!t.mute));
    if(!live.length)fail('Every track is muted. Choose ZIP to get each track.');
    const rate=live[0].rate;if(live.some(t=>t.rate!==rate))fail('The tracks use different sample rates. Choose ZIP to get each one at its own rate.');
    const n=Math.max(...live.map(t=>t.end)),stereo=live.some(t=>t.stereo||t.pan!==0),mix=[new Float32Array(n)];
    if(stereo)mix.push(new Float32Array(n));
    for(const t of live){
      for(let side=0;side<mix.length;side++){
        const src=t.channels[t.stereo?side:0];
        const g=t.gain*(stereo?Math.min(1,side===0?1-t.pan:1+t.pan):1),m=mix[side];
        for(let i=0;i<src.length;i++)m[i]+=src[i]*g;
      }
    }
    return new Blob([wav(mix,rate)],{type:'audio/wav'});
  };
})();
