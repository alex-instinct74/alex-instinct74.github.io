// Premiere Pro projects (.prproj): timeline clip list to CSV or JSON
(function(){
  const bad=m=>{throw Error(m||'This Premiere project is damaged or cut off.');};
  const TICKS=254016000000,MAXXML=400e6;
  async function inflate(bytes){
    if(bytes[0]!==31||bytes[1]!==139)return bytes;
    const reader=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip')).getReader(),parts=[];let size=0;
    try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>MAXXML)bad('This project is too large to read here.');parts.push(value);}}
    catch(e){if(/too large/.test(e.message))throw e;bad();}
    return new Uint8Array(await new Blob(parts).arrayBuffer());
  }
  const kid=(el,...path)=>{for(const name of path){if(!el)return null;let c=el.firstElementChild;while(c&&c.nodeName!==name)c=c.nextElementSibling;el=c;}return el;};
  const text=(el,...path)=>{const c=kid(el,...path);return c?c.textContent:'';};
  const round=v=>Math.round(v*1000)/1000;
  async function parse(file){
    if(file.size>100e6)bad('This project is too large to read here.');
    const xml=new TextDecoder().decode(await inflate(new Uint8Array(await file.arrayBuffer())));
    const doc=new DOMParser().parseFromString(xml,'application/xml');
    const root=doc.documentElement;
    if(doc.getElementsByTagName('parsererror').length||!root||root.nodeName!=='PremiereData')bad('This is not a Premiere Pro project this page reads.');
    const byId=new Map(),sequences=[];
    for(let el=root.firstElementChild;el;el=el.nextElementSibling){
      for(const a of ['ObjectID','ObjectUID'])if(el.hasAttribute(a))byId.set(el.getAttribute(a),el);
      if(el.nodeName==='Sequence'&&el.hasAttribute('ObjectUID'))sequences.push(el);
    }
    const ref=el=>el?byId.get(el.getAttribute('ObjectRef')||el.getAttribute('ObjectURef'))||null:null;
    const markers=owner=>{
      const box=ref(kid(owner,'MarkerOwner','Markers'))||ref(kid(owner,'Node','MarkerOwner','Markers'))||ref(kid(owner,'MarkerOwner','Markers'));
      const out=[];
      for(const m of kid(box,'Markers')?.children||[]){
        const raw=text(ref(kid(m,'Second')),'DVAMarker');if(!raw)continue;
        let d;try{d=JSON.parse(raw).DVAMarker;}catch(e){continue;}
        if(d)out.push({name:d.mName||'',comment:d.mComment||'',type:d.mType||'',start:round((d.mStartTime?.ticks||0)/TICKS),duration:round((d.mDuration?.ticks||0)/TICKS)});
      }
      return out.sort((a,b)=>a.start-b.start);
    };
    const out=[];let total=0;
    for(const seq of sequences){
      const result={name:text(seq,'Name'),frame_rate:null,clips:[],markers:markers(seq)};
      const groups=[];
      for(const g of kid(seq,'TrackGroups')?.children||[]){const t=ref(kid(g,'Second'));if(t)groups.push(t);}
      for(const group of groups){
        const video=group.nodeName==='VideoTrackGroup';
        if(!video&&group.nodeName!=='AudioTrackGroup')continue;
        const ticks=Number(text(group,'TrackGroup','FrameRate'));
        if(video&&ticks>0)result.frame_rate=round(TICKS/ticks);
        let number=0;
        for(const t of kid(group,'TrackGroup','Tracks')?.children||[]){
          const track=ref(t);number++;
          for(const slot of kid(track,'ClipTrack','ClipItems','TrackItems')?.children||[]){
            const item=ref(slot),body=kid(item,'ClipTrackItem');if(!body)continue;
            if(++total>100000)bad('This project has too many clips to list here.');
            const sub=ref(kid(body,'SubClip')),clip=ref(kid(sub,'Clip')),inner=kid(clip,'Clip'),source=ref(kid(inner,'Source'));
            const media=ref(kid(source,'MediaSource','Media'));
            const nested=ref(kid(source,'SequenceSource','Sequence'));
            let path=media?text(media,'ActualMediaFilePath')||text(media,'FilePath'):'';
            if(!/[\\/]/.test(path))path='';
            const speed=Number(text(inner,'PlaybackSpeed')||1);
            result.clips.push({
              track:(video?'V':'A')+number,
              name:text(sub,'Name')||(nested?text(nested,'Name'):media?text(media,'Title'):''),
              start:round(Number(text(body,'TrackItem','Start')||0)/TICKS),
              end:round(Number(text(body,'TrackItem','End')||0)/TICKS),
              source_in:round(Number(text(inner,'InPoint')||0)/TICKS),
              source_out:round(Number(text(inner,'OutPoint')||0)/TICKS),
              speed:(text(inner,'PlayBackwards')==='true'?-1:1)*speed,
              enabled:text(body,'IsMuted')!=='true',
              nested_sequence:nested?text(nested,'Name'):'',
              media_path:path});
          }
        }
      }
      result.clips.sort((a,b)=>a.track[0]===b.track[0]?Number(a.track.slice(1))-Number(b.track.slice(1))||a.start-b.start:a.track[0]==='V'?-1:1);
      out.push(result);
    }
    if(!out.length)bad('This project has no sequences.');
    return out;
  }
  window.ConvertPrproj=async function(file,target){
    const sequences=await parse(file);
    if(target==='json')return new Blob([JSON.stringify({time_unit:'seconds',sequences},null,2)],{type:'application/json'});
    const cell=v=>{let s=String(v);if(/^[=+\-@\t\r]/.test(s)&&!/^-?\d+(\.\d+)?$/.test(s))s="'"+s;return /[",\r\n]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s;};
    const head=['sequence','track','name','start','end','source_in','source_out','speed','enabled','nested_sequence','media_path'];
    const rows=[head];for(const s of sequences)for(const c of s.clips)rows.push(head.map(k=>k==='sequence'?s.name:c[k]));
    if(rows.length===1)bad('The sequences in this project have no clips on their timelines.');
    return new Blob([rows.map(r=>r.map(cell).join(',')).join('\r\n')+'\r\n'],{type:'text/csv'});
  };
})();
