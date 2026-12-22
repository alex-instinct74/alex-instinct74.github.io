(function(){
  'use strict';
  const MAX_FILE=8*1024*1024,MAX_XML=20*1024*1024,MAX_NOTES=20000,TPQ=480;
  const STEP={C:0,D:2,E:4,F:5,G:7,A:9,B:11};
  const bad=m=>{throw Error(m||'Expected a MusicXML score (score-partwise).');};
  const kid=(n,t)=>{for(const c of n.children)if(c.localName===t)return c;return null;};
  const text=(n,t)=>{const c=n&&kid(n,t);return c?c.textContent.trim():null;};
  const num=(n,t,d)=>{const s=text(n,t);if(s===null)return d;const x=Number(s);if(!s||!Number.isFinite(x))bad('Invalid '+t+' value in this score.');return x;};
  const xml=s=>{
    if(/<!ENTITY/i.test(s)||/<!DOCTYPE[^>]*\[/i.test(s))bad('MusicXML cannot contain entity declarations.');
    const d=new DOMParser().parseFromString(s,'application/xml');
    if(d.getElementsByTagName('parsererror').length)bad('This XML is damaged or incomplete.');
    return d.documentElement;
  };
  const decode=u=>{
    const enc=u[0]===0xFF&&u[1]===0xFE?'utf-16le':u[0]===0xFE&&u[1]===0xFF?'utf-16be':'utf-8';
    try{return new TextDecoder(enc,{fatal:true}).decode(u);}catch{bad('This score is not valid UTF-8 or UTF-16 text.');}
  };
  async function unzip(buf){
    let zip;try{zip=await window.JSZip.loadAsync(buf);}catch{bad('This .mxl is not a readable ZIP container.');}
    const read=async name=>{
      const e=zip.file(name);if(!e)bad('This .mxl is missing '+name+'.');
      if(e._data&&e._data.uncompressedSize>MAX_XML)bad('The score inside this .mxl is too large.');
      return e.async('uint8array');
    };
    const root=xml(decode(await read('META-INF/container.xml'))).getElementsByTagName('rootfile')[0];
    const path=root&&root.getAttribute('full-path');if(!path)bad('This .mxl does not name its score.');
    return read(path);
  }
  function score(root){
    if(root.localName==='score-timewise')bad('Timewise MusicXML is not supported. Export as partwise.');
    if(root.localName!=='score-partwise')bad();
    const parts=Array.from(root.children).filter(n=>n.localName==='part');
    if(!parts.length)bad('This score has no parts.');
    if(parts.length>64)bad('Scores are limited to 64 parts.');
    const notes=[],tempos=[];let skipped=0;
    parts.forEach((part,index)=>{
      let divisions=1,transpose=0,start=0;const open=new Map();
      for(const measure of part.children){
        if(measure.localName!=='measure')continue;
        let at=0,last=0,width=0;
        const tempo=el=>{const t=el.getAttribute('tempo');if(t===null)return;const bpm=Number(t);if(!(bpm>=4&&bpm<=1000))bad('Unsupported tempo in this score.');tempos.push({beat:start+at,bpm});};
        for(const el of measure.children){
          const tag=el.localName;
          if(tag==='attributes'){
            divisions=num(el,'divisions',divisions);if(!(divisions>0))bad('Invalid divisions value in this score.');
            const t=kid(el,'transpose');if(t)transpose=num(t,'chromatic',0)+12*num(t,'octave-change',0);
          }else if(tag==='sound')tempo(el);
          else if(tag==='direction'){const s=kid(el,'sound');if(s)tempo(s);}
          else if(tag==='backup'){at-=num(el,'duration',0)/divisions;if(at<-1e-9)bad('A measure moves before its own start.');}
          else if(tag==='forward'){at+=num(el,'duration',0)/divisions;width=Math.max(width,at);}
          else if(tag==='note'){
            if(kid(el,'grace')||kid(el,'cue'))continue;
            const length=num(el,'duration',0)/divisions;if(length<0)bad('A note has a negative duration.');
            const chord=!!kid(el,'chord'),begin=chord?last:at;
            if(!chord){last=at;at+=length;}
            width=Math.max(width,begin+length,at);
            const pitch=kid(el,'pitch');
            if(!pitch){if(kid(el,'unpitched'))skipped++;continue;}
            const step=STEP[text(pitch,'step')];if(step===undefined)bad('A note has no valid pitch step.');
            const midi=Math.round(12*(num(pitch,'octave',4)+1)+step+num(pitch,'alter',0))+transpose;
            if(midi<0||midi>127)bad('A note is outside the MIDI pitch range.');
            const ties=Array.from(el.children).filter(c=>c.localName==='tie').map(c=>c.getAttribute('type'));
            const onset=start+begin;let note=null;
            if(ties.includes('stop')){const held=open.get(midi);if(held){const i=held.findIndex(n=>Math.abs(n.onset+n.length-onset)<1e-6);if(i>=0){note=held.splice(i,1)[0];note.length+=length;}}}
            if(!note){
              if(!length)continue;
              if(notes.length>=MAX_NOTES)bad('Scores are limited to 20,000 notes.');
              note={part:index,pitch:midi,onset,length};notes.push(note);
            }
            if(ties.includes('start')){if(!open.has(midi))open.set(midi,[]);open.get(midi).push(note);}
          }
        }
        start+=width;
        if(start>40000)bad('This score is too long.');
      }
    });
    if(!notes.length)bad('This score has no pitched notes.');
    return {notes,tempos,parts:parts.length,skipped};
  }
  function toMidi(s){
    const channel=i=>{const c=i%15;return c>=9?c+1:c;};
    const tracks=[[]];
    const seenTempo=new Map();for(const t of s.tempos)seenTempo.set(Math.round(t.beat*TPQ),t.bpm);
    for(const [tick,bpm] of seenTempo){const us=Math.round(6e7/bpm);tracks[0].push({tick,order:1,bytes:[0xFF,0x51,3,us>>16&255,us>>8&255,us&255]});}
    for(let i=0;i<s.parts;i++)tracks.push([]);
    for(const n of s.notes){
      const on=Math.round(n.onset*TPQ),off=Math.max(on+1,Math.round((n.onset+n.length)*TPQ)),ch=channel(n.part);
      tracks[n.part+1].push({tick:on,order:1,bytes:[0x90|ch,n.pitch,80]},{tick:off,order:0,bytes:[0x80|ch,n.pitch,0]});
    }
    const u32=n=>[n>>>24&255,n>>>16&255,n>>>8&255,n&255];
    const vlq=n=>{const b=[n&127];while(n>>>=7)b.unshift(n&127|128);return b;};
    const out=[0x4D,0x54,0x68,0x64,...u32(6),0,1,0,tracks.length,TPQ>>8,TPQ&255];
    for(const events of tracks){
      events.sort((a,b)=>a.tick-b.tick||a.order-b.order);
      const body=[];let last=0;
      for(const e of events){for(const b of vlq(e.tick-last))body.push(b);for(const b of e.bytes)body.push(b);last=e.tick;}
      body.push(0,0xFF,0x2F,0);
      out.push(0x4D,0x54,0x72,0x6B,...u32(body.length));for(const b of body)out.push(b);
    }
    return new Blob([new Uint8Array(out)],{type:'audio/midi'});
  }
  window.ConvertMusicXML=async function(file,ext){
    if(file.size>MAX_FILE)throw Error('MusicXML files are limited to 8 MB.');
    let bytes=new Uint8Array(await file.arrayBuffer());
    if(ext==='mxl')bytes=await unzip(bytes);
    if(bytes.length>MAX_XML)throw Error('The score is too large.');
    return toMidi(score(xml(decode(bytes))));
  };
})();
