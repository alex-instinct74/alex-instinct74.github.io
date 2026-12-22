(function(){
  'use strict';
  const MAX=4*1024*1024;
  const BASIC={0x2A:'á',0x5C:'é',0x5E:'í',0x5F:'ó',0x60:'ú',0x7B:'ç',0x7C:'÷',0x7D:'Ñ',0x7E:'ñ',0x7F:'█'};
  const SPECIAL=['®','°','½','¿','™','¢','£','♪','à',' ','è','â','ê','î','ô','û'];
  const EXT2=['Á','É','Ó','Ú','Ü','ü','‘','¡','*',"'",'—','©','℠','•','“','”','À','Â','Ç','È','Ê','Ë','ë','Î','Ï','ï','Ô','Ù','ù','Û','«','»'];
  const EXT3=['Ã','ã','Í','Ì','ì','Ò','ò','Õ','õ','{','}','\\','^','_','|','~','Ä','ä','Ö','ö','ß','¥','¤','│','Å','å','Ø','ø','┌','┐','└','┘'];
  const PAC_ROWS={0x11:1,0x12:3,0x15:5,0x16:7,0x17:9,0x10:11,0x13:12,0x14:14};

  function decode(text){
    const lines=text.replace(/^\uFEFF/,'').split(/\r\n|\r|\n/);
    if(!/^Scenarist_SCC V1\.0\s*$/.test(lines[0]||''))throw Error('Expected a Scenarist .scc caption file.');
    let shown=new Map(),hidden=new Map(),mode='pop',rows=2,row=15,col=0,channel=1,last=null,since=null,frame=0,words=0,plain=false;
    const cues=[];
    const content=m=>[...m.keys()].sort((a,b)=>a-b).map(r=>Array.from(m.get(r),c=>c||' ').join('').replace(/\s+/g,' ').trim()).filter(Boolean).join('\n');
    // roll-up screens repeat earlier lines, so a roll-up cue holds only the line just written
    const visible=()=>mode==='roll'?content(new Map(shown.has(row)?[[row,shown.get(row)]]:[])):content(shown);
    const flush=now=>{const t=visible();if(t&&since!==null&&now>since)cues.push({start:since,end:now,text:t});since=null;};
    const target=()=>mode==='pop'?hidden:shown;
    const put=ch=>{
      if(mode==='text')return;
      const m=target();if(!m.has(row))m.set(row,[]);
      m.get(row)[col]=ch;col=Math.min(127,col+1); // keep text from files that overrun 32 columns
      if(mode!=='pop'&&since===null&&ch.trim())since=frame;
    };
    const erase=()=>{const m=target(),r=m.get(row);if(r&&col>0){col--;r[col]='';}};
    for(const line of lines.slice(1)){
      if(!line.trim())continue;
      const m=/^(\d\d):([0-5]\d):([0-5]\d)([:;.,])(\d\d)\s+((?:[0-9a-fA-F]{4}\s*)+)$/.exec(line.trim());
      if(!m||+m[5]>29)throw Error('This .scc file has a damaged caption line.');
      const minutes=+m[1]*60+ +m[2];
      let start=(minutes*60+ +m[3])*30+ +m[5];
      if(m[4]===';'||m[4]===',')start-=2*(minutes-Math.floor(minutes/10));
      frame=Math.max(start,frame);
      for(const word of m[6].trim().split(/\s+/)){
        if(++words>400000)throw Error('This .scc file is too long.');
        const n=parseInt(word,16),a=(n>>8)&127,b=n&127;
        frame++;
        if(a>=0x10&&a<=0x1F){
          if(n===last){last=null;continue;}
          last=n;channel=a&8?2:1;if(channel!==1)continue;
          if((a===0x14||a===0x15)&&b>=0x20&&b<=0x2F){
            if(b===0x20){mode='pop';}
            else if(b===0x21)erase();
            else if(b===0x24){const r=target().get(row);if(r)r.length=col;}
            else if(b>=0x25&&b<=0x27){
              if(mode==='pop'||mode==='paint'){flush(frame);shown=new Map();hidden=new Map();}
              mode='roll';rows=b-0x23;row=15;col=0;
            }else if(b===0x29){flush(frame);mode='paint';if(content(shown))since=frame;}
            else if(b===0x2A||b===0x2B){mode='text';}
            else if(b===0x2C){flush(frame);shown=new Map();}
            else if(b===0x2D){
              if(mode==='roll'){
                flush(frame);
                const next=new Map();for(const [r,v] of shown)if(r-1>row-rows&&r<=row)next.set(r-1,v);
                shown=next;col=0;
              }
            }else if(b===0x2E){hidden=new Map();}
            else if(b===0x2F){flush(frame);[shown,hidden]=[hidden,shown];mode='pop';if(content(shown))since=frame;}
          }else if(a===0x17&&b>=0x21&&b<=0x23){col=Math.min(31,col+b-0x20);}
          else if(b>=0x40){
            const base=PAC_ROWS[a];if(base===undefined)continue;
            let next=base+(a!==0x10&&b&0x20?1:0);
            if(mode==='roll'&&next!==row){
              const moved=new Map();for(const [r,v] of shown)moved.set(r+next-row,v);shown=moved;
            }
            row=next;const low=b&0x1F;col=low>=0x10?((low&0x0E)>>1)*4:0;
          }else if(a===0x11&&b>=0x30){put(SPECIAL[b-0x30]);plain=false;}
          else if(a===0x11&&b>=0x20){put(' ');}
          else if((a===0x12||a===0x13)&&b>=0x20&&b<=0x3F){if(plain)erase();put((a===0x12?EXT2:EXT3)[b-0x20]);plain=false;} // replaces the plain fallback letter sent first
          continue;
        }
        last=null;
        if(a>0&&a<0x10){channel=0;continue;}
        if(channel!==1)continue;
        for(const c of [a,b])if(c>=0x20){put(BASIC[c]||String.fromCharCode(c));plain=true;}
      }
    }
    flush(Math.max(frame,(since===null?frame:since+90)));
    if(!cues.length)throw Error('No channel 1 captions were found in this .scc file.');
    return cues;
  }

  window.ConvertSCC=async function(file,target){
    if(file.size>MAX)throw Error('SCC files are limited to 4 MB.');
    const cues=decode(await file.text());
    const stamp=(frames,sep)=>{
      const ms=Math.round(frames*1001/30);const p=(n,w=2)=>String(n).padStart(w,'0');
      return p(Math.floor(ms/3600000))+':'+p(Math.floor(ms/60000)%60)+':'+p(Math.floor(ms/1000)%60)+sep+p(ms%1000,3);
    };
    let out;
    if(target==='txt')out=cues.map(c=>c.text).join('\n\n')+'\n';
    else if(target==='vtt')out='WEBVTT\n\n'+cues.map(c=>stamp(c.start,'.')+' --> '+stamp(c.end,'.')+'\n'+c.text.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;')).join('\n\n')+'\n';
    else out=cues.map((c,i)=>(i+1)+'\n'+stamp(c.start,',')+' --> '+stamp(c.end,',')+'\n'+c.text).join('\n\n')+'\n';
    return new Blob([out],{type:target==='vtt'?'text/vtt':'text/plain'});
  };
})();
