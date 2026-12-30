// Linguistics and interview transcripts: Praat .TextGrid, ELAN .eaf, EXMARaLDA .exb,
// Transcriber .trs and CHAT .cha, turned into subtitles, plain text or a CSV table on this device.
(function(){
  const bad=m=>{throw Error(m||'This is not a readable transcript file.');};
  const num=v=>{if(v===null||v===undefined||v==='')return null;const x=Number(v);if(!Number.isFinite(x))bad('A time in this file cannot be read.');return x;};
  const squash=t=>String(t||'').replace(/\s+/g,' ').trim();
  function decode(buf){
    const b=new Uint8Array(buf);
    if(b[0]===0xFF&&b[1]===0xFE)return new TextDecoder('utf-16le').decode(b);
    if(b[0]===0xFE&&b[1]===0xFF)return new TextDecoder('utf-16be').decode(b);
    const head=String.fromCharCode.apply(null,b.subarray(0,200));
    const enc=/<\?xml[^>]*encoding=["']([\w.:-]+)["']/i.exec(head);
    if(enc&&!/^utf-?8$/i.test(enc[1])){try{return new TextDecoder(enc[1]).decode(b);}catch(e){bad('This file uses a text encoding this browser cannot read.');}}
    try{return new TextDecoder('utf-8',{fatal:true}).decode(b);}catch(e){return new TextDecoder('windows-1252').decode(b);}
  }
  function xml(text,root){
    const d=new DOMParser().parseFromString(text.replace(/<!DOCTYPE[^>[]*>/i,''),'application/xml');
    if(d.getElementsByTagName('parsererror').length||d.documentElement.localName!==root)bad();
    return d.documentElement;
  }
  const all=(e,n)=>Array.from(e.getElementsByTagName(n));
  function textgrid(text){
    if(/^ooBinaryFile/.test(text))bad('This is a binary TextGrid. In Praat, save it as a text file first.');
    const tok=[],re=/"((?:[^"]|"")*)"|\[\s*\d*\s*\]|<(\w+)>|![^\n]*|([^\s"=\[<!]+)/g;
    let m;
    while((m=re.exec(text))){
      if(m[1]!==undefined)tok.push({s:m[1].replace(/""/g,'"')});
      else if(m[2]!==undefined)tok.push({f:m[2]});
      else if(m[3]!==undefined&&/^[+-]?(\d+(\.\d*)?|\.\d+)([eE][+-]?\d+)?$/.test(m[3]))tok.push({n:Number(m[3])});
    }
    let i=0;
    const take=k=>{const t=tok[i++];if(!t||t[k]===undefined)bad('This TextGrid is incomplete or damaged.');return t[k];};
    if(take('s')!=='ooTextFile'&&tok[0].s!=='ooTextFile short')bad();
    if(take('s')!=='TextGrid')bad('This Praat file is not a TextGrid.');
    take('n');take('n');
    if(take('f')!=='exists')return [];
    const tiers=take('n'),out=[];
    for(let k=0;k<tiers;k++){
      const kind=take('s'),name=take('s');take('n');take('n');
      const n=take('n');
      if(kind!=='IntervalTier'&&kind!=='TextTier')bad('This TextGrid has an unknown tier type.');
      for(let j=0;j<n;j++){
        const start=take('n'),end=kind==='IntervalTier'?take('n'):start,t=take('s');
        out.push({tier:name,start,end,text:t,point:kind==='TextTier'});
      }
    }
    return out;
  }
  function eaf(text){
    const root=xml(text,'ANNOTATION_DOCUMENT');
    const unit=(all(root,'HEADER')[0]||{getAttribute:()=>null}).getAttribute('TIME_UNITS');
    if(unit&&unit!=='milliseconds')bad('This ELAN file uses a time unit that is not supported.');
    const slots=new Map(all(root,'TIME_SLOT').map(s=>{const v=num(s.getAttribute('TIME_VALUE'));return [s.getAttribute('TIME_SLOT_ID'),v===null?null:v/1000];}));
    const rows=[],byId=new Map();
    for(const tier of all(root,'TIER')){
      for(const a of all(tier,'ANNOTATION')){
        const e=a.firstElementChild;if(!e)continue;
        const row={tier:tier.getAttribute('TIER_ID'),text:(all(e,'ANNOTATION_VALUE')[0]||{textContent:''}).textContent,start:null,end:null};
        if(e.localName==='ALIGNABLE_ANNOTATION'){row.start=slots.get(e.getAttribute('TIME_SLOT_REF1'))??null;row.end=slots.get(e.getAttribute('TIME_SLOT_REF2'))??null;}
        else row.ref=e.getAttribute('ANNOTATION_REF');
        byId.set(e.getAttribute('ANNOTATION_ID'),row);rows.push(row);
      }
    }
    // an annotation that refers to another one takes that one's times
    for(const row of rows){
      let p=row;const seen=new Set();
      while(p&&p.ref&&!seen.has(p)){seen.add(p);p=byId.get(p.ref);}
      if(p&&p!==row){row.start=p.start;row.end=p.end;}
    }
    return rows;
  }
  function trs(text){
    const root=xml(text,'Trans');
    const names=new Map(all(root,'Speaker').map(s=>[s.getAttribute('id'),s.getAttribute('name')||s.getAttribute('id')]));
    const rows=[];
    for(const turn of all(root,'Turn')){
      const speakers=String(turn.getAttribute('speaker')||'').split(/\s+/).filter(Boolean).map(id=>names.get(id)||id);
      const end=num(turn.getAttribute('endTime'));
      let start=num(turn.getAttribute('startTime')),who=0,parts=new Map(),group=[];
      const add=t=>{parts.set(who,(parts.get(who)||'')+t);};
      const flush=to=>{
        for(const [w,t] of parts){const v=squash(t);if(v)group.push({tier:(w?speakers[w-1]:speakers.join(' + '))||'',start,end:to,text:v});}
        rows.push(...group);group=[];parts=new Map();who=0;
      };
      const walk=node=>{
        for(const c of node.childNodes){
          if(c.nodeType===3||c.nodeType===4)add(c.nodeValue);
          else if(c.nodeType===1){
            const n=c.localName;
            if(n==='Sync'){const t=num(c.getAttribute('time'));flush(t);start=t;}
            else if(n==='Who')who=Number(c.getAttribute('nb'))||0;
            else if(n==='Event'){
              const type=c.getAttribute('type')||'noise';
              if(type==='noise'&&c.getAttribute('extent')!=='end')add(' ['+(c.getAttribute('desc')||'noise')+'] ');
            }
            else if(n!=='Comment'&&n!=='Background')walk(c);
            else add(' ');
          }
        }
      };
      walk(turn);flush(end);
    }
    return rows;
  }
  function cha(text){
    const lines=[];
    for(const l of text.split(/\r\n?|\n/)){
      if(/^\t/.test(l)&&lines.length)lines[lines.length-1]+=' '+l.slice(1);else lines.push(l);
    }
    if(!lines.some(l=>/^@(Begin|Participants|UTF8)/.test(l)))bad('This is not a CHAT transcript.');
    const rows=[];
    for(const l of lines){
      const m=/^\*([^:]+):[\t ]*(.*)$/.exec(l);if(!m)continue;
      let start=null,end=null;
      const said=m[2].replace(/\x15([^\x15]*)\x15/g,(all,inner)=>{
        const t=/(?:^|_)(\d+)_(\d+)-?$/.exec(inner);
        if(t){if(start===null)start=t[1]/1000;end=t[2]/1000;}
        return ' ';
      });
      rows.push({tier:m[1],start,end,text:squash(said)});
    }
    return rows;
  }
  function exb(text){
    const root=xml(text,'basic-transcription');
    const times=new Map(all(root,'tli').map(t=>[t.getAttribute('id'),num(t.getAttribute('time'))]));
    const rows=[];
    for(const tier of all(root,'tier')){
      const name=tier.getAttribute('display-name')||tier.getAttribute('category')||tier.getAttribute('id');
      for(const e of all(tier,'event')){
        // the words are the event's own text, not its attached metadata
        const said=Array.from(e.childNodes).filter(n=>n.nodeType===3||n.nodeType===4).map(n=>n.nodeValue).join('');
        rows.push({tier:name,start:times.get(e.getAttribute('start'))??null,end:times.get(e.getAttribute('end'))??null,text:said});
      }
    }
    return rows;
  }
  function stamp(s,comma){
    const ms=Math.round(s*1000),p=(v,n)=>String(v).padStart(n,'0');
    return p(Math.floor(ms/3600000),2)+':'+p(Math.floor(ms/60000)%60,2)+':'+p(Math.floor(ms/1000)%60,2)+comma+p(ms%1000,3);
  }
  const READ={textgrid,eaf,trs,cha,exb};
  window.ConvertAnnot=async function(file,target){
    if(file.size>40*1024*1024)bad('This file is too large to read here.');
    const ext=file.name.split('.').pop().toLowerCase();
    let rows=READ[ext](decode(await file.arrayBuffer()).replace(/^\uFEFF/,''));
    rows=rows.filter(r=>squash(r.text));
    if(!rows.length)bad('This transcript has no written annotations.');
    // time order; rows with no time keep their place in the file
    if(rows.every(r=>r.start!==null))rows.sort((a,b)=>a.start-b.start);
    const many=new Set(rows.map(r=>r.tier)).size>1,label=r=>many&&r.tier?r.tier+': ':'';
    let out;
    if(target==='csv'){
      const q=v=>{let s=String(v);if(/^[=+\-@\t\r]/.test(s))s="'"+s;return /[",\n\r]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s;};
      const t=v=>v===null?'':String(+v.toFixed(6));
      out='\uFEFF'+[(ext==='trs'||ext==='cha'?'speaker':'tier')+',start_seconds,end_seconds,text'].concat(rows.map(r=>[q(r.tier),t(r.start),t(r.end),q(r.text)].join(','))).join('\r\n')+'\r\n';
    }else if(target==='txt'){
      out=rows.map(r=>(r.start===null?'':'['+stamp(r.start,'.')+'] ')+(r.tier?r.tier+': ':'')+squash(r.text)).join('\n')+'\n';
    }else{
      const cues=rows.filter(r=>r.start!==null&&r.end!==null&&r.end>r.start);
      if(!cues.length)bad('This transcript has no timed text, so it cannot become subtitles. Choose TXT or CSV.');
      const vtt=target==='vtt',esc=s=>vtt?s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;'):s;
      out=(vtt?'WEBVTT\n\n':'')+cues.map((r,i)=>(i+1)+'\n'+stamp(r.start,vtt?'.':',')+' --> '+stamp(r.end,vtt?'.':',')+'\n'+esc(label(r)+squash(r.text))+'\n').join('\n');
    }
    return new Blob([out],{type:target==='csv'?'text/csv':target==='vtt'?'text/vtt':'text/plain'});
  };
})();
