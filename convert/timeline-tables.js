/* Read-only timeline tables. Media links and external XML definitions are never opened. */
(()=>{
  'use strict';
  const LIMIT=8*1024*1024, MAX=16000;
  const noNamespace=x=>!x.namespaceURI;
  const direct=(n,name)=>Array.from(n?.children||[]).filter(x=>noNamespace(x)&&x.localName===name);
  const one=(n,name)=>direct(n,name)[0];
  const val=(n,key)=>n?.getAttribute(key)||'';
  const fcCols=['sequence','timeline','kind','name','reference','lane','offset','start','duration','timecode_origin','timecode_mode','enabled'];
  const edlCols=['title','timecode_mode','event','reel','tracks','edit','transition_frames','source_in','source_out','record_in','record_out','from_clip','to_clip'];
  const rational=/^-?\d{1,19}(?:\/[1-9]\d{0,9})?s$/;
  const time=(node,key)=>{
    const s=val(node,key);
    if(s&&!rational.test(s)) throw Error('Invalid FCPXML time in '+key+'.');
    return s;
  };
  function fcpx(text){
    if(/<!ENTITY/i.test(text)) throw Error('FCPXML external definitions are not supported.');
    text=text.replace(/<!DOCTYPE\s+fcpxml\s*>/i,'');
    if(/<!DOCTYPE/i.test(text)) throw Error('FCPXML external definitions are not supported.');
    const doc=new DOMParser().parseFromString(text,'application/xml'), root=doc.documentElement;
    if(root?.localName!=='fcpxml'||root.namespaceURI||!/^1\.\d{1,2}$/.test(val(root,'version'))||doc.querySelector('parsererror')) throw Error('Not a readable FCPXML project.');
    const res=new Map();
    for(const node of one(root,'resources')?.children||[]){
      const id=val(node,'id'); if(!id||!noNamespace(node)) continue;
      if(res.has(id)) throw Error('Duplicate FCPXML resource ID.');
      res.set(id,node);
    }
    const candidates=[];
    for(const project of root.getElementsByTagName('project')){
      if(!noNamespace(project)) continue;
      const seq=one(project,'sequence'); if(seq)candidates.push([val(project,'name'),seq]);
    }
    if(!candidates.length){
      const events=[root,...Array.from(root.getElementsByTagName('event')).filter(noNamespace)];
      const seen=new Set();
      for(const event of events) for(const clip of direct(event,'ref-clip')){
        const id=val(clip,'ref'), node=res.get(id), seq=node?.localName==='media'?one(node,'sequence'):null;
        if(seq&&!seen.has(id)){seen.add(id);candidates.push([val(clip,'name')||val(node,'name'),seq]);}
      }
    }
    const rows=[];
    const story=new Set(['asset-clip','clip','ref-clip','mc-clip','sync-clip','gap','transition','video','audio','title','audition','live-drawing','caption','spine']);
    for(const [idx,[label,seq]] of candidates.entries()){
      const spine=one(seq,'spine');
      for(const node of spine?.children||[]){
        if(!noNamespace(node)||!story.has(node.localName))continue;
        const ref=val(node,'ref');
        rows.push({sequence:idx+1,timeline:label,kind:node.localName,name:val(node,'name')||val(res.get(ref),'name'),reference:ref,lane:val(node,'lane'),offset:time(node,'offset'),start:time(node,'start'),duration:time(node,'duration'),timecode_origin:time(seq,'tcStart'),timecode_mode:val(seq,'tcFormat'),enabled:val(node,'enabled')});
        if(rows.length>MAX)throw Error('Timeline has more than 16,000 rows.');
      }
    }
    if(!rows.length)throw Error('No FCPXML primary storyline found.');
    return {format:'FCPXML',rows};
  }
  const tc=/^\d\d:[0-5]\d:[0-5]\d[:;]\d\d$/;
  function cmx(text){
    let title='', mode='', last;
    const rows=[];
    for(const full of text.split(/\r\n|\n|\r/)){
      const line=full.trim(); let m;
      if((m=/^TITLE:\s*(.*)$/i.exec(line))){title=m[1];last=null;continue;}
      if((m=/^FCM:\s*(NON[- ]DROP FRAME|DROP FRAME)\s*$/i.exec(line))){mode=m[1].toUpperCase().replace('NON ','NON-');continue;}
      if((m=/^\*\s*(FROM|TO) CLIP NAME:\s*(.*)$/i.exec(line))){if(last)last[m[1].toUpperCase()==='FROM'?'from_clip':'to_clip']=m[2];continue;}
      if(!/^\d+(?:\s|$)/.test(line))continue;
      const cols=line.split(/\s+/), [event,reel,tracks,edit]=cols;
      const editUpper=edit?.toUpperCase(), cut=editUpper==='C';
      const timings=cols.slice(cut?4:5);
      if(!/^\d{1,6}$/.test(event)||!reel||!/^[-A-Z0-9/]+$/i.test(tracks||'')||!(/^(?:C|D|K|W\d{3})$/.test(editUpper||''))||(!cut&&!/^\d{1,6}$/.test(cols[4]||''))||timings.length!==4||timings.some(s=>!tc.test(s))) throw Error('Unsupported or incomplete CMX EDL event '+event+'.');
      const [source_in,source_out,record_in,record_out]=timings;
      last={title,timecode_mode:mode,event,reel,tracks,edit:editUpper,transition_frames:cut?null:Number(cols[4]),source_in,source_out,record_in,record_out,from_clip:'',to_clip:''};
      rows.push(last);
      if(rows.length>MAX)throw Error('Timeline has more than 16,000 rows.');
    }
    if(!rows.length)throw Error('No CMX EDL event lines found.');
    return {format:'CMX 3600',rows};
  }
  const cueCols=['album','album_performer','file','file_type','track','mode','title','performer','isrc','index00','index01','index01_frame','indices','pregap','postgap'];
  const otioCols=['timeline','path','kind','name','track_kind','enabled','start_value','start_rate','duration_value','duration_rate','transition_type','transition_in_value','transition_in_rate','transition_out_value','transition_out_rate','timeline_origin_value','timeline_origin_rate'];
  const knownItem=new Set(['Stack.1','Track.1','Clip.1','Clip.2','Gap.1','Transition.1']);
  const str=v=>typeof v==='string'?v:'';
  function cue(text){
    const rows=[];
    let title='',performer='',source='',type='',track=null,number=0,previousFrame=-1;
    const field=s=>s.startsWith('"')?(s.endsWith('"')&&s.length>=2?s.slice(1,-1):null):s;
    const stamp=/^(\d{2,5}):([0-5]\d):([0-6]\d|7[0-4])$/;
    const frames=s=>{const t=stamp.exec(s);return t?(Number(t[1])*60+Number(t[2]))*75+Number(t[3]):null;};
    function close(){
      if(!track)return;
      const start=track.index.get('01');
      if(start===undefined)throw Error('CUE track '+track.track+' is missing INDEX 01.');
      rows.push({...track,index00:track.index.get('00')||'',index01:start,index01_frame:frames(start),indices:[...track.index].map(([k,v])=>k+'='+v).join(';')});
      delete rows.at(-1).index;
      previousFrame=track.lastFrame;
      delete rows.at(-1).lastFrame;
      track=null;
    }
    for(const full of text.split(/\r\n|\r|\n/)){
      const row=/^(\S+)(?:\s+(.+))?$/.exec(full.trim());if(!row)continue;
      const key=row[1].toUpperCase(), data=row[2]||'';
      if(key==='TITLE'||key==='PERFORMER'||key==='ISRC'){
        const name=field(data);if(name===null)throw Error('Incomplete CUE '+key+' text.');
        if(track)track[key.toLowerCase()]=name;
        else if(key==='TITLE')title=name;
        else if(key==='PERFORMER')performer=name;
      }else if(key==='FILE'){
        close();previousFrame=-1;
        const m=/^(?:"([^"]+)"|(\S+))\s+([A-Z0-9]+)$/i.exec(data);
        if(!m)throw Error('Invalid CUE FILE entry.');
        source=(m[1]||m[2]).split(/[\\/]/).at(-1);type=m[3].toUpperCase();
        if(!source)throw Error('Invalid CUE file name.');
      }else if(key==='TRACK'){
        close();
        const m=/^(\d{2})\s+(AUDIO|CDG|CDI\/\d+|MODE[1-2]\/\d+)$/i.exec(data);
        if(!m||Number(m[1])<=number)throw Error('Invalid or out-of-order CUE track number or mode.');
        number=Number(m[1]);
        track={album:title,album_performer:performer,file:source,file_type:type,track:number,mode:m[2].toUpperCase(),title:'',performer:'',isrc:'',index:new Map(),lastFrame:previousFrame,pregap:'',postgap:''};
      }else if(key==='INDEX'){
        const m=/^(\d{2})\s+(\S+)$/.exec(data), t=m?frames(m[2]):null;
        const k=m?.[1], prev=track?.index.size?[...track.index.keys()].at(-1):null;
        if(!track||!m||t===null||t<track.lastFrame||(prev!==null?k<=prev:k!=='00'&&k!=='01'))throw Error('Invalid or out-of-order CUE INDEX entry.');
        track.index.set(k,m[2]);track.lastFrame=t;
      }else if(key==='PREGAP'||key==='POSTGAP'){
        if(!track||frames(data)===null||track[key.toLowerCase()])throw Error('Invalid CUE '+key+' entry.');
        track[key.toLowerCase()]=data;
      }
    }
    close();
    if(!rows.length)throw Error('No CUE tracks with INDEX 01 found.');
    return {format:'CUE sheet',rows};
  }
  function otio(text){
    let root;
    try{root=JSON.parse(text);}catch(_){throw Error('OTIO requires standard JSON without NaN or Infinity.');}
    if(root?.OTIO_SCHEMA!=='Timeline.1'||root.tracks?.OTIO_SCHEMA!=='Stack.1'||!Array.isArray(root.tracks.children)) throw Error('Not a supported OpenTimelineIO Timeline.');
    function pair(t){
      if(t==null)return [null,null];
      if(t.OTIO_SCHEMA!=='RationalTime.1'||!Number.isFinite(t.value)||Math.abs(t.value)>Number.MAX_SAFE_INTEGER||!Number.isFinite(t.rate)||t.rate<=0)throw Error('Unsupported OpenTimelineIO time value.');
      return [t.value,t.rate];
    }
    const origin=pair(root.global_start_time), rows=[];
    function walk(children, parent, track, depth){
      if(!Array.isArray(children)||depth>64)throw Error('Invalid or excessively nested OpenTimelineIO track.');
      for(const [i,node] of children.entries()){
        const schema=node?.OTIO_SCHEMA;
        if(!knownItem.has(schema)) throw Error('Unsupported OpenTimelineIO timeline item.');
        const kind=schema.split('.')[0], path=parent?parent+'.'+(i+1):String(i+1), trackKind=kind==='Track'?str(node.kind):track;
        const range=node.source_range;
        if(range!=null&&range.OTIO_SCHEMA!=='TimeRange.1')throw Error('Unsupported OpenTimelineIO time range.');
        const [start_value,start_rate]=pair(range?.start_time), [duration_value,duration_rate]=pair(range?.duration);
        const [transition_in_value,transition_in_rate]=pair(kind==='Transition'?node.in_offset:null), [transition_out_value,transition_out_rate]=pair(kind==='Transition'?node.out_offset:null);
        rows.push({timeline:str(root.name),path,kind,name:str(node.name),track_kind:trackKind,enabled:typeof node.enabled==='boolean'?node.enabled:null,start_value,start_rate,duration_value,duration_rate,transition_type:kind==='Transition'?str(node.transition_type):'',transition_in_value,transition_in_rate,transition_out_value,transition_out_rate,timeline_origin_value:origin[0],timeline_origin_rate:origin[1]});
        if(rows.length>MAX)throw Error('Timeline has more than 16,000 rows.');
        if(kind==='Stack'||kind==='Track')walk(node.children,path,trackKind,depth+1);
      }
    }
    walk(root.tracks.children,'','',0);
    if(!rows.length)throw Error('No OpenTimelineIO tracks or clips found.');
    return {format:'OpenTimelineIO',rows};
  }
  function cell(value){
    let s=value==null?'':String(value);
    if(typeof value==='string'&&(/^[\t\n\r]/.test(s)||/^\s*[=+@-]/.test(s)))s="'"+s;
    return /[",\n\r]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s;
  }
  window.ConvertTimelineTable=async function(file, ext, target){
    if(!file.size||file.size>LIMIT)throw Error('Timeline tables are limited to 8 MB.');
    const b=new Uint8Array(await file.arrayBuffer());
    const enc=b[0]===255&&b[1]===254?'utf-16le':b[0]===254&&b[1]===255?'utf-16be':'utf-8';
    let s;
    try{s=new TextDecoder(enc,{fatal:true}).decode(b);}catch(_){throw Error('Timeline file is not readable UTF-8 or BOM-marked UTF-16.');}
    const output=ext==='fcpxml'?fcpx(s):ext==='edl'?cmx(s):ext==='cue'?cue(s):otio(s);
    if(target==='json')return new Blob([JSON.stringify(output,null,2)+'\n'],{type:'application/json'});
    const fields=ext==='fcpxml'?fcCols:ext==='edl'?edlCols:ext==='cue'?cueCols:otioCols;
    return new Blob([fields.join(','),'\r\n',output.rows.map(row=>fields.map(k=>cell(row[k])).join(',')).join('\r\n'),'\r\n'],{type:'text/csv'});
  };
})();
