// SoundFonts (.sf2, .sf3): every sample as audio in a ZIP, or the preset list as CSV/JSON, read on this device
(function(){
  const LIMIT=200*1024*1024;
  const bad=m=>{throw Error(m||'This SoundFont is damaged or cut off.');};
  const cell=v=>{v=String(v??'');if(/^[=+\-@\t\r]/.test(v)&&!/^-?\d+(\.\d+)?$/.test(v))v="'"+v;return /[",\r\n]/.test(v)?'"'+v.replace(/"/g,'""')+'"':v;};
  function parse(u8){
    const v=new DataView(u8.buffer,u8.byteOffset,u8.byteLength);
    const id=o=>String.fromCharCode(u8[o],u8[o+1],u8[o+2],u8[o+3]);
    if(u8.length<12||id(0)!=='RIFF'||id(8)!=='sfbk')bad('This is not a SoundFont.');
    const chunks={};
    const walk=(from,to)=>{for(let o=from;o+8<=to;){const tag=id(o),size=v.getUint32(o+4,true),end=o+8+size;if(end>to)bad();if(tag==='LIST'){if(size<4)bad();walk(o+12,end);}else chunks[tag]={at:o+8,size};o=end+(size&1);}};
    const end=8+v.getUint32(4,true);if(end>u8.length)bad();walk(12,end);
    const str=(o,n)=>{let e=o;while(e<o+n&&u8[e])e++;return new TextDecoder('windows-1252').decode(u8.subarray(o,e)).trim();};
    const table=(tag,size,read)=>{const c=chunks[tag];if(!c||c.size%size||c.size<size)bad();return Array.from({length:c.size/size},(_,i)=>read(c.at+i*size));};
    const phdr=table('phdr',38,o=>({name:str(o,20),preset:v.getUint16(o+20,true),bank:v.getUint16(o+22,true),bag:v.getUint16(o+24,true)}));
    const inst=table('inst',22,o=>({name:str(o,20),bag:v.getUint16(o+20,true)}));
    const bag=o=>v.getUint16(o,true),gen=o=>({op:v.getUint16(o,true),amount:v.getUint16(o+2,true)});
    const pbag=table('pbag',4,bag),pgen=table('pgen',4,gen),ibag=table('ibag',4,bag),igen=table('igen',4,gen);
    const shdr=table('shdr',46,o=>({name:str(o,20),start:v.getUint32(o+20,true),end:v.getUint32(o+24,true),loopStart:v.getUint32(o+28,true),loopEnd:v.getUint32(o+32,true),rate:v.getUint32(o+36,true),root:u8[o+40],cents:v.getInt8(o+41),type:v.getUint16(o+44,true)}));
    // the last record of each table only marks where the previous one ends
    const links=(list,bags,gens,op)=>list.slice(0,-1).map((x,i)=>{const out=new Set();for(let b=x.bag;b<list[i+1].bag;b++){if(b+1>=bags.length)bad();for(let g=bags[b];g<bags[b+1];g++){if(!gens[g])bad();if(gens[g].op===op)out.add(gens[g].amount);}}return [...out];});
    const used=links(inst,ibag,igen,53),refs=links(phdr,pbag,pgen,41);
    const samples=shdr.slice(0,-1);
    const presets=phdr.slice(0,-1).map((p,i)=>{const ins=refs[i].filter(n=>n<inst.length-1);return {bank:p.bank,preset:p.preset,name:p.name,instruments:ins.map(n=>inst[n].name),samples:[...new Set(ins.flatMap(n=>used[n]))].filter(n=>n<samples.length).map(n=>samples[n].name)};}).sort((a,b)=>a.bank-b.bank||a.preset-b.preset);
    const info={};for(const [tag,key] of [['INAM','name'],['IENG','engineer'],['ICOP','copyright'],['ICMT','comment'],['ICRD','created'],['IPRD','product'],['ISFT','software']])if(chunks[tag])info[key]=str(chunks[tag].at,chunks[tag].size);
    const ver=chunks.ifil&&chunks.ifil.size>=4?v.getUint16(chunks.ifil.at,true)+'.'+String(v.getUint16(chunks.ifil.at+2,true)).padStart(2,'0'):'';
    return {info:{...info,version:ver},presets,instruments:inst.length-1,samples,data:chunks.smpl};
  }
  function wav(pcm,s){
    const loop=s.loopEnd>s.loopStart&&s.loopStart>=s.start&&s.loopEnd<=s.end,n=pcm.length,size=44+n+(loop?68:0);
    const out=new Uint8Array(size),v=new DataView(out.buffer),tag=(o,t)=>{for(let i=0;i<4;i++)out[o+i]=t.charCodeAt(i);};
    tag(0,'RIFF');v.setUint32(4,size-8,true);tag(8,'WAVE');tag(12,'fmt ');v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,1,true);v.setUint32(24,s.rate,true);v.setUint32(28,s.rate*2,true);v.setUint16(32,2,true);v.setUint16(34,16,true);tag(36,'data');v.setUint32(40,n,true);out.set(pcm,44);
    // a smpl chunk keeps the loop and root key for samplers
    if(loop){const o=44+n;tag(o,'smpl');v.setUint32(o+4,60,true);v.setUint32(o+16,Math.round(1e9/s.rate),true);v.setUint32(o+20,s.root<128?s.root:60,true);v.setUint32(o+36,1,true);v.setUint32(o+52,s.loopStart-s.start,true);v.setUint32(o+56,s.loopEnd-s.start-1,true);}
    return out;
  }
  window.ConvertSoundFont=async function(file,target){
    if(file.size>LIMIT)bad('This SoundFont is too large to read here.');
    const u8=new Uint8Array(await file.arrayBuffer()),d=parse(u8);
    if(target==='json')return new Blob([JSON.stringify({info:d.info,instrumentCount:d.instruments,presets:d.presets,samples:d.samples.map(s=>({name:s.name,sampleRate:s.rate,rootKey:s.root,centsCorrection:s.cents,compressed:!!(s.type&16),rom:!!(s.type&0x8000),...(s.type&16?{bytes:s.end-s.start}:{frames:s.end-s.start})}))},null,1)],{type:'application/json'});
    if(target==='csv')return new Blob([[['bank','preset','name','instruments','samples'],...d.presets.map(p=>[p.bank,p.preset,p.name,p.instruments.join(' ; '),p.samples.length])].map(r=>r.map(cell).join(',')).join('\r\n')+'\r\n'],{type:'text/csv'});
    const zip=new window.JSZip(),names=new Set();let added=0;
    for(let i=0;i<d.samples.length;i++){
      const s=d.samples[i];
      // ROM samples live in the sound card, not in the file
      if(s.type&0x8000||s.end<=s.start)continue;
      if(!d.data)bad();
      const packed=s.type&16,from=d.data.at+s.start*(packed?1:2),to=d.data.at+s.end*(packed?1:2);
      if(to>d.data.at+d.data.size||(!packed&&!s.rate))bad();
      const bytes=u8.subarray(from,to);
      if(packed&&String.fromCharCode(...bytes.subarray(0,4))!=='OggS')bad('This SoundFont uses a sample compression this page does not read.');
      const stem=String(i+1).padStart(String(d.samples.length).length,'0')+' '+(s.name.replace(/[\\/:*?"<>|\u0000-\u001f]+/g,'-').replace(/[.\s]+$/,'')||'sample');
      let name=stem+(packed?'.ogg':'.wav');while(names.has(name.toLowerCase()))name='_'+name;names.add(name.toLowerCase());
      zip.file(name,packed?bytes:wav(bytes,s));added++;
    }
    if(!added)bad('This SoundFont has no samples stored inside it.');
    return zip.generateAsync({type:'blob',compression:'DEFLATE'});
  };
})();
