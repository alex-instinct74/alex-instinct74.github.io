// JACOsub (.jss), Phoenix Japanimation (.pjs), RealText (.rt) and AQTitle (.aqt) subtitles to SRT, VTT or text
(function(){
  const LIMIT=4*1024*1024;
  const bad=m=>{throw Error(m||'No subtitle lines were found in this file.');};
  function decode(b){
    const bom=b[0]===255&&b[1]===254?'utf-16le':b[0]===254&&b[1]===255?'utf-16be':null;
    try{return new TextDecoder(bom||'utf-8',{fatal:true}).decode(b);}catch{return new TextDecoder('windows-1250').decode(b);}
  }
  function jss(src){
    const lines=[];let held='';
    for(const raw of src.split(/\r\n|\r|\n/)){
      const line=held?raw.replace(/^\s+/,''):raw;
      if(/\\$/.test(line)&&!/\\\\$/.test(line)){held+=line.slice(0,-1);continue;}
      lines.push(held+line);held='';
    }
    if(held)lines.push(held);
    let res=30,shift=0;const cues=[];
    const clock=t=>{const m=/^(?:(\d+):)?(?:(\d+):)?(\d+)(?:\.(\d+))?$/.exec(t);if(!m)return null;
      const h=m[2]!==undefined?+m[1]||0:0,mi=m[2]!==undefined?+m[2]:+m[1]||0;return (h*3600+mi*60+ +m[3])*1000+(+m[4]||0)*1000/res;};
    for(const line of lines){
      let m=/^#\s*T(?:IMERES)?\s+(\d+)/i.exec(line);if(m){res=+m[1]||30;continue;}
      m=/^#\s*S(?:HIFT)?\s+(-?)([\d:.]+)/i.exec(line);if(m){const v=clock(m[2]);if(v!==null)shift=m[1]?-v:v;continue;}
      m=/^\s*(?:(\d+:\d\d:\d\d\.\d+)\s+(\d+:\d\d:\d\d\.\d+)|@(\d+)\s+@(\d+))\s+(\S+)(?:\s+(.*))?$/.exec(line);
      if(!m)continue;
      const start=m[1]?clock(m[1]):+m[3]*1000/res,end=m[2]?clock(m[2]):+m[4]*1000/res;
      const text=(m[6]||'').replace(/\\([\\{}~])|\{[^{}]*\}|\\n|\\[CcFf]\d*|\\[BbIiUuNnDT]|~/g,(x,lit)=>lit?lit:x==='\\n'?'\n':x==='~'?' ':'');
      cues.push({start,end,text});
    }
    cues.forEach(c=>{c.start=Math.max(0,c.start+shift);c.end=Math.max(0,c.end+shift);});
    return cues;
  }
  function pjs(src){
    const cues=[];
    for(const line of src.split(/\r\n|\r|\n/)){
      if(!line.trim())continue;
      const m=/^\s*(\d{1,8})\s*,\s*(\d{1,8})\s*,\s*"(.*)"\s*$/.exec(line);
      if(!m)bad('This is not a PJS subtitle file.');
      cues.push({start:+m[1]*100,end:+m[2]*100,text:m[3].replace(/\|/g,'\n')});
    }
    return cues;
  }
  function realtext(src){
    if(!/<window[\s>]|<time\s/i.test(src))bad('This is not a RealText subtitle file.');
    const when=v=>{if(v===undefined)return null;const p=v.trim().split(':');if(p.length>4||!p.every(x=>/^\d+(\.\d+)?$/.test(x)))return null;
      const scale=[1,60,3600,86400];return Math.round(p.reverse().reduce((s,x,i)=>s+ +x*scale[i],0)*1000);};
    const attr=(tag,n)=>{const m=new RegExp('\\b'+n+'\\s*=\\s*(?:"([^"]*)"|\'([^\']*)\'|([^\\s/>]+))','i').exec(tag);return m?m[1]??m[2]??m[3]:undefined;};
    let total=null,cur={start:0,end:null,text:''};const cues=[cur];
    const names={amp:'&',lt:'<',gt:'>',quot:'"',apos:"'",nbsp:' '};
    for(const t of src.replace(/<!--[\s\S]*?-->/g,'').match(/<[^<>]*>|[^<]+|</g)||[]){
      if(t[0]!=='<'||t==='<'){cur.text+=t.replace(/\s+/g,' ').replace(/&(#x?[0-9a-f]+|\w+);/gi,(x,e)=>e[0]==='#'?String.fromCodePoint(Math.min(0x10ffff,e[1]==='x'||e[1]==='X'?parseInt(e.slice(2),16):+e.slice(1))):names[e.toLowerCase()]??x);continue;}
      const name=(/^<\/?\s*([a-z]+)/i.exec(t)||[])[1]?.toLowerCase();
      if(name==='window'&&t[1]!=='/')total=when(attr(t,'duration'));
      else if(name==='time'){const s=when(attr(t,'begin'));if(s!==null){cur={start:s,end:when(attr(t,'end')),text:''};cues.push(cur);}}
      else if(name==='br'||name==='p'||name==='clear')cur.text+='\n';
    }
    const out=cues.map(c=>({...c,text:c.text.split('\n').map(x=>x.trim()).filter(Boolean).join('\n')})).filter(c=>c.text).sort((a,b)=>a.start-b.start);
    // without an end, a line stays until the next one starts
    out.forEach((c,i)=>{if(c.end===null){const next=out.slice(i+1).find(n=>n.start>c.start);c.end=next?next.start:total>c.start?total:c.start+4000;}});
    return out;
  }
  function aqt(src){
    const cues=[];let cur=null;
    for(const line of src.split(/\r\n|\r|\n/)){
      const m=/^-->>\s*(\d{1,8})/.exec(line);
      if(m){const t=+m[1]*40;if(cur){cur.end=t;cues.push(cur);}cur={start:t,end:null,text:''};}
      else if(cur&&line.trim())cur.text+=(cur.text?'\n':'')+line.trim();
    }
    if(!cur)bad('This is not an AQTitle subtitle file.');
    cur.end=cur.start+3000;cues.push(cur);
    return cues;
  }
  window.ConvertClassicSubs=async function(file,ext,target){
    if(file.size>LIMIT)bad('This subtitle file is too large.');
    const read={jss,pjs,rt:realtext,aqt}[ext];
    const out=read(decode(new Uint8Array(await file.arrayBuffer())).replace(/^\ufeff/,''))
      .map(c=>({...c,text:c.text.split('\n').map(x=>x.trim()).filter(Boolean).join('\n')})).filter(c=>c.text&&c.end>c.start).sort((a,b)=>a.start-b.start);
    if(!out.length)bad();
    if(target==='txt')return new Blob([out.map(c=>c.text).join('\n\n')+'\n'],{type:'text/plain'});
    const vtt=target==='vtt',p=(n,l=2)=>String(n).padStart(l,'0');
    const time=ms=>{const t=Math.round(ms);return p(Math.floor(t/3600000))+':'+p(Math.floor(t/60000)%60)+':'+p(Math.floor(t/1000)%60)+(vtt?'.':',')+p(t%1000,3);};
    const esc=s=>vtt?s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;'):s;
    return new Blob([(vtt?'WEBVTT\n\n':'')+out.map((c,i)=>(vtt?'':(i+1)+'\n')+time(c.start)+' --> '+time(c.end)+'\n'+esc(c.text)+'\n').join('\n')],{type:vtt?'text/vtt':'application/x-subrip'});
  };
})();
