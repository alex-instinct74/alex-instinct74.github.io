// Ableton Live sets (.als): tempo, tracks, devices and clips, read on this device
(function(){
  const LIMIT=50*1024*1024;
  const bad=m=>{throw Error(m||'This is not a readable Ableton Live set.');};
  const kid=(e,...path)=>{for(const n of path){e=e&&[...e.children].find(c=>c.tagName===n);}return e||null;};
  const val=(e,...path)=>kid(e,...path)?.getAttribute('Value')??'';
  const num=(e,...path)=>{const v=val(e,...path);return v===''?null:Number(v);};
  async function xml(file){
    let size=0;const parts=[];
    try{const r=file.stream().pipeThrough(new DecompressionStream('gzip')).getReader();
      for(;;){const {done,value}=await r.read();if(done)break;if((size+=value.length)>4*LIMIT)bad('This Live set is too large to read here.');parts.push(value);}}
    catch(e){if(/too large/.test(e.message))throw e;bad('This is not an Ableton Live set, or the file is cut off.');}
    const doc=new DOMParser().parseFromString(await new Blob(parts).text(),'application/xml');
    if(doc.getElementsByTagName('parsererror').length||doc.documentElement.tagName!=='Ableton')bad();
    return doc.documentElement;
  }
  function device(d){
    const info=kid(d,'PluginDesc');
    if(info){const p=info.children[0];return {name:val(p,'PlugName')||val(p,'Name'),type:{VstPluginInfo:'VST',Vst3PluginInfo:'VST3',AuPluginInfo:'Audio Unit'}[p?.tagName]||'plug-in',...(val(p,'Manufacturer')?{manufacturer:val(p,'Manufacturer')}:{})};}
    return {name:val(d,'UserName')||d.tagName,type:d.tagName.startsWith('Mx')?'Max for Live':'Live device'};
  }
  function clip(c,where){
    const kind=c.tagName==='MidiClip'?'MIDI':'audio';
    const out={name:val(c,'Name'),kind,where,startBeat:where==='arrangement'?num(c,'CurrentStart'):null,endBeat:where==='arrangement'?num(c,'CurrentEnd'):null,lengthBeats:(num(c,'CurrentEnd')??0)-(num(c,'CurrentStart')??0),looped:val(c,'Loop','LoopOn')==='true'};
    if(kind==='MIDI')out.notes=c.getElementsByTagName('MidiNoteEvent').length;
    else{const ref=kid(c,'SampleRef','FileRef');out.sample=val(ref,'Name')||(val(ref,'RelativePath')||val(ref,'Path')).split(/[\\/]/).pop();}
    return out;
  }
  function track(t){
    const chain=kid(t,'DeviceChain'),seq=kid(chain,'MainSequencer'),clips=[];
    const events=kid(seq,'ClipTimeable','ArrangerAutomation','Events')||kid(seq,'Sample','ArrangerAutomation','Events');
    for(const c of events?.children||[])if(c.tagName==='MidiClip'||c.tagName==='AudioClip')clips.push(clip(c,'arrangement'));
    [...(kid(seq,'ClipSlotList')?.children||[])].forEach((slot,i)=>{const c=kid(slot,'ClipSlot','Value')?.children[0];if(c&&(c.tagName==='MidiClip'||c.tagName==='AudioClip'))clips.push({...clip(c,'session'),scene:i+1});});
    return {name:val(t,'Name','EffectiveName'),type:{MidiTrack:'MIDI',AudioTrack:'audio',GroupTrack:'group',ReturnTrack:'return'}[t.tagName]||t.tagName,devices:[...(kid(chain,'DeviceChain','Devices')?.children||[])].map(device),clips};
  }
  window.ConvertAbleton=async function(file,target){
    if(file.size>LIMIT)throw Error('These files are limited to 50 MB.');
    const root=await xml(file),set=kid(root,'LiveSet');if(!set)bad();
    const main=kid(set,'MainTrack')||kid(set,'MasterTrack'),mixer=kid(main,'DeviceChain','Mixer');
    const sig=num(mixer,'TimeSignature','Manual');
    const doc={createdWith:root.getAttribute('Creator')||'',tempo:num(mixer,'Tempo','Manual'),timeSignature:sig===null?null:(sig%99+1)+'/'+2**Math.floor(sig/99),
      tracks:[...(kid(set,'Tracks')?.children||[])].map(track),
      locators:[...(kid(set,'Locators','Locators')?.children||[])].map(l=>({name:val(l,'Name'),beat:num(l,'Time')})).sort((a,b)=>a.beat-b.beat)};
    if(target==='json')return new Blob([JSON.stringify(doc,null,2)+'\n'],{type:'application/json'});
    const cell=v=>{v=String(v??'');if(/^[=+\-@\t\r]/.test(v)&&isNaN(v))v="'"+v;return /[",\r\n]/.test(v)?'"'+v.replace(/"/g,'""')+'"':v;};
    const rows=[['track','track type','devices','view','clip','clip type','start beat','length beats','notes','sample']];
    for(const t of doc.tracks){
      const devices=t.devices.map(d=>d.name).join('; ');
      if(!t.clips.length)rows.push([t.name,t.type,devices]);
      for(const c of t.clips)rows.push([t.name,t.type,devices,c.where,c.name,c.kind,c.startBeat,c.lengthBeats,c.notes,c.sample]);
    }
    return new Blob([rows.map(r=>r.map(cell).join(',')).join('\r\n')+'\r\n'],{type:'text/csv'});
  };
})();
