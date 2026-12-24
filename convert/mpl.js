// MPL2 subtitles (.mpl): "[start][end]text" in tenths of a second, to SRT, VTT or plain text on this device
(function(){
  const LIMIT=4*1024*1024;
  const bad=m=>{throw Error(m||'This is not an MPL2 subtitle file.');};
  function decode(b){
    const bom=b[0]===255&&b[1]===254?'utf-16le':b[0]===254&&b[1]===255?'utf-16be':null;
    try{return new TextDecoder(bom||'utf-8',{fatal:true}).decode(b);}catch{return new TextDecoder('windows-1250').decode(b);}
  }
  window.ConvertMpl=async function(file,target){
    if(file.size>LIMIT)bad('This subtitle file is too large.');
    const lines=decode(new Uint8Array(await file.arrayBuffer())).split(/\r\n|\r|\n/),cues=[];
    for(let i=0;i<lines.length;i++){
      const line=lines[i].trim();if(!line)continue;
      const m=/^\[(\d{1,7})\]\[(\d{0,7})\](.*)$/.exec(line);
      if(!m)bad('Line '+(i+1)+' is not in the MPL2 [start][end] form.');
      // a leading slash marks an italic line
      const text=m[3].split('|').map(x=>x.replace(/^\s*\/\s*/,'').replace(/\{[^{}]*\}/g,'').trim()).filter(Boolean).join('\n');
      cues.push({start:+m[1]*100,end:m[2]===''?null:+m[2]*100,text});
    }
    // a missing end means "until the next line"
    cues.forEach((c,i)=>{if(c.end===null)c.end=cues[i+1]?Math.max(c.start,cues[i+1].start):c.start+3000;});
    const out=cues.filter(c=>c.text&&c.end>c.start);
    if(!out.length)bad();
    if(target==='txt')return new Blob([out.map(c=>c.text).join('\n\n')+'\n'],{type:'text/plain'});
    const vtt=target==='vtt',p=(n,l=2)=>String(n).padStart(l,'0');
    const time=t=>p(Math.floor(t/3600000))+':'+p(Math.floor(t/60000)%60)+':'+p(Math.floor(t/1000)%60)+(vtt?'.':',')+p(t%1000,3);
    const esc=s=>vtt?s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;'):s;
    return new Blob([(vtt?'WEBVTT\n\n':'')+out.map((c,i)=>(vtt?'':(i+1)+'\n')+time(c.start)+' --> '+time(c.end)+'\n'+esc(c.text)+'\n').join('\n')],{type:vtt?'text/vtt':'application/x-subrip'});
  };
})();
