// Reaper projects (.rpp): tempo, markers, tracks, effects and media items, read on this device
(function(){
  const LIMIT=50*1024*1024;
  const bad=m=>{throw Error(m||'This Reaper project is damaged or cut off.');};
  const cell=v=>{v=String(v??'');if(/^[=+\-@\t\r]/.test(v)&&!/^-?\d+(\.\d+)?$/.test(v))v="'"+v;return /[",\r\n]/.test(v)?'"'+v.replace(/"/g,'""')+'"':v;};
  // words on a line; a word may be wrapped in double quotes, single quotes or backticks
  const words=s=>Array.from(s.matchAll(/"([^"]*)"|'([^']*)'|`([^`]*)`|(\S+)/g),m=>m[1]??m[2]??m[3]??m[4]);
  function tree(text){
    const stack=[],lines=text.split(/\r\n|\r|\n/);let root=null;
    for(let line of lines){
      line=line.trim();if(!line)continue;
      if(line[0]==='<'){
        const w=words(line.slice(1)),node={tag:w[0],args:w.slice(1),lines:[],children:[]};
        if(stack.length)stack[stack.length-1].children.push(node);else if(root)bad();else root=node;
        stack.push(node);if(stack.length>60)bad();
      }else if(line==='>'){if(!stack.pop())bad();}
      else if(stack.length)stack[stack.length-1].lines.push(line);
      else bad('This is not a Reaper project.');
    }
    if(!root||root.tag!=='REAPER_PROJECT')bad('This is not a Reaper project.');
    if(stack.length)bad();
    return root;
  }
  const line=(node,key)=>{const l=node.lines.find(x=>x===key||x.startsWith(key+' '));return l?words(l).slice(1):null;};
  const num=x=>x===undefined||x===null||x===''||!Number.isFinite(Number(x))?null:Number(x);
  const kids=(node,tag)=>node.children.filter(c=>c.tag===tag);
  function effects(track){
    return ['FXCHAIN','FXCHAIN_REC'].flatMap(t=>kids(track,t)).flatMap(chain=>chain.children.filter(c=>['VST','JS','AU','CLAP','DX','LV2','VIDEO_EFFECT'].includes(c.tag)).map(c=>({type:c.tag,name:c.args[0]||''})));
  }
  function item(node){
    const source=kids(node,'SOURCE')[0];
    // a section or reversed source keeps the real media one level further down
    let media=source;while(media&&!line(media,'FILE')&&kids(media,'SOURCE')[0])media=kids(media,'SOURCE')[0];
    const out={name:line(node,'NAME')?.[0]||'',position:num(line(node,'POSITION')?.[0]),length:num(line(node,'LENGTH')?.[0]),muted:line(node,'MUTE')?.[0]==='1',type:media?.args[0]||'',file:(media&&line(media,'FILE')?.[0])||''};
    if(out.type==='MIDI')out.midiNotes=media.lines.filter(l=>/^[Ee] \d+ 9[0-9a-f] [0-9a-f]{2} (?!00)[0-9a-f]{2}/i.test(l)).length;
    return out;
  }
  function project(root){
    const t=line(root,'TEMPO')||[];
    const markers=[];
    for(const l of root.lines)if(l.startsWith('MARKER ')){
      const w=words(l).slice(1),id=num(w[0]),at=num(w[1]),region=(Number(w[3])&1)===1;
      // a region is written as two lines with the same number: its start, then its end
      const open=region&&markers.find(m=>m.region&&m.id===id&&m.end===null);
      if(open)open.end=at;else markers.push({id,position:at,name:w[2]||'',region,...(region?{end:null}:{})});
    }
    const tracks=kids(root,'TRACK').map((tr,i)=>({number:i+1,name:line(tr,'NAME')?.[0]||'',volume:num(line(tr,'VOLPAN')?.[0]),pan:num(line(tr,'VOLPAN')?.[1]),muted:line(tr,'MUTESOLO')?.[0]==='1',soloed:(Number(line(tr,'MUTESOLO')?.[1])||0)>0,effects:effects(tr),items:kids(tr,'ITEM').map(item)}));
    return {reaperVersion:root.args[1]||'',tempo:num(t[0]),timeSignature:t.length>2?t[1]+'/'+t[2]:'',sampleRate:num(line(root,'SAMPLERATE')?.[0]),markers,tracks};
  }
  window.ConvertRpp=async function(file,target){
    if(file.size>LIMIT)bad('This project is too large to read here.');
    const d=project(tree((await file.text()).replace(/^\uFEFF/,'')));
    if(target==='json')return new Blob([JSON.stringify(d,null,1)],{type:'application/json'});
    if(!d.tracks.length)bad('This project has no tracks to list. Choose JSON for its settings.');
    const cols=['track','trackName','effects','item','itemName','startSeconds','lengthSeconds','type','file','muted'];
    const rows=d.tracks.flatMap(t=>{const head=[t.number,t.name,t.effects.map(e=>e.name).join(' ; ')];return t.items.length?t.items.map((m,i)=>[...head,i+1,m.name,m.position,m.length,m.type,m.file,m.muted]):[[...head,'','','','','','',t.muted]];});
    return new Blob([[cols,...rows].map(r=>r.map(cell).join(',')).join('\r\n')+'\r\n'],{type:'text/csv'});
  };
})();
