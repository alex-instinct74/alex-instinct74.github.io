(()=>{
  'use strict';
  const TT='http://www.w3.org/ns/ttml', P=TT+'#parameter', XML='http://www.w3.org/XML/1998/namespace';
  const MAX=10*24*60*60*1000;
  const is=(e,tag)=>e?.namespaceURI===TT&&e.localName===tag;
  const textClean=s=>s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g,'').replace(/\r\n?/g,'\n').split('\n').map(x=>x.trim()).filter(Boolean).join('\n');
  function decoder(b,ext){
    const utf16=b[0]===255&&b[1]===254?'utf-16le':b[0]===254&&b[1]===255?'utf-16be':null;
    const head=new TextDecoder().decode(b.subarray(0,8192));
    const charset=ext==='smi'?head.match(/<meta\b[^>]*?\bcharset\s*=\s*['"\s]*([A-Za-z0-9_-]+)/i)?.[1]:head.match(/^<\?xml\s[^?]*?\bencoding\s*=\s*['"]([A-Za-z0-9_-]+)/i)?.[1];
    try{return new TextDecoder(utf16||charset||'utf-8',{fatal:true}).decode(b);}catch{
      if(ext==='smi'&&!utf16&&!charset)return new TextDecoder('windows-1252').decode(b);
      throw Error('The subtitle character encoding is invalid or unsupported.');
    }
  }
  function ttml(s){
    if(/<!DOCTYPE\b|<!ENTITY\b/i.test(s))throw Error('Custom XML declarations are not supported in captions.');
    const d=new DOMParser().parseFromString(s,'application/xml'), root=d.documentElement;
    if(!is(root,'tt')||d.querySelector('parsererror'))throw Error('Not a supported TTML document.');
    const take=k=>root.getAttributeNS(P,k);
    // iTunes Timed Text uses non-drop SMPTE timecode: every HH:MM:SS:FF counts frames at the nominal rate.
    const smpte=take('timeBase')==='smpte';
    if(!['media','smpte',null].includes(take('timeBase'))||!['nonDrop',null].includes(take('dropMode')))throw Error('This converter supports TTML media time and non-drop SMPTE timecode.');
    function positive(v,max){const n=Number(v);if(!/^\d+$/.test(v)||n<1||n>max)throw Error('Invalid TTML timing parameters.');return n;}
    const base=positive(take('frameRate')||'30',1000), m=(take('frameRateMultiplier')||'1 1').trim().split(/\s+/);
    if(m.length!==2)throw Error('Invalid TTML frame rate multiplier.');
    const fps=base*positive(m[0],100000)/positive(m[1],100000), sub=positive(take('subFrameRate')||'1',1000), tick=take('tickRate');
    function time(expr){
      const raw=expr.trim();let n, q;
      // Some IMSC exports spell a carry as 00:00:60.xxx; normalize that second.
      if((q=/^(\d{2,5}):([0-5]\d):([0-5]\d|60)(?:\.(\d{1,9}))?$/.exec(raw)))n=(+q[1]*3600 + +q[2]*60 + +q[3] + (q[4]?Number('0.'+q[4]):0))*1000;
      else if((q=/^(\d{2,5}):([0-5]\d):([0-5]\d):(\d{2,3})(?:\.(\d{1,3}))?$/.exec(raw))&&+q[4]<base&&Number(q[5]||0)<sub)n=smpte?((+q[1]*3600 + +q[2]*60 + +q[3])*base + +q[4]+Number(q[5]||0)/sub)/fps*1000:(+q[1]*3600 + +q[2]*60 + +q[3] + (+q[4]+Number(q[5]||0)/sub)/fps)*1000;
      else if((q=/^(\d+(?:\.\d+)?)(ms|h|m|s|f|t)$/.exec(raw))){
        const factor={h:3600000,m:60000,s:1000,ms:1,f:1000/fps,t:tick?1000/positive(tick,100000000):NaN}[q[2]];n=Number(q[1])*factor;
      }
      if(!Number.isFinite(n)||n<0||n>MAX)throw Error('An unsupported or invalid TTML timestamp was found.');return n;
    }
    const out=[], langs=new Set();let size=0;
    const stack=Array.from(root.children).filter(e=>is(e,'body')).reverse().map(e=>[e,0,Infinity,root.getAttributeNS(XML,'lang'),'default']);
    if(stack.length!==1)throw Error('TTML needs one subtitle body.');
    while(stack.length){
      const [e,parentStart,parentEnd,parentLang,parentSpace]=stack.pop();
      if(!['par',null].includes(e.getAttribute('timeContainer')))throw Error('Sequential TTML timing is unsupported.');
      const start=parentStart+time(e.getAttribute('begin')||'0s');
      let end=parentEnd;
      if(e.hasAttribute('end'))end=Math.min(end,parentStart+time(e.getAttribute('end')));
      if(e.hasAttribute('dur'))end=Math.min(end,start+time(e.getAttribute('dur')));
      const lang=e.getAttributeNS(XML,'lang')??parentLang, space=e.getAttributeNS(XML,'space')??parentSpace;
      if(is(e,'p')){
        const text=ttText(e,space);if(!text)continue;
        if(lang){langs.add(lang.toLowerCase());if(langs.size>1)throw Error('This TTML has more than one language track. Export one language at a time.');}
        if(!Number.isFinite(end)||end>MAX||start>=end)throw Error('A TTML subtitle has no valid end time.');
        if(Math.round(start)>=Math.round(end))continue;
        size+=text.length;if(out.length>=30000||size>4*1024*1024)throw Error('This subtitle file has too much text or too many cues.');
        out.push({start:Math.round(start),end:Math.round(end),text});
      }else for(let n=e.lastElementChild;n;n=n.previousElementSibling)if(is(n,'div')||is(n,'p'))stack.push([n,start,end,lang,space]);
    }
    return out;
  }
  function ttText(p,space){
    const todo=[], out=[];let keptSpace=false;
    const add=(n,v)=>{for(let c=n.lastChild;c;c=c.previousSibling)todo.push([c,v]);};add(p,space);
    while(todo.length){
      const [n,v]=todo.pop();
      if(n.nodeType===3||n.nodeType===4){if(v==='preserve')keptSpace=true;out.push(v==='preserve'?n.nodeValue:n.nodeValue.replace(/\s+/g,' '));continue;}
      if(n.nodeType!==1||n.namespaceURI!==TT)continue;
      if(is(n,'br')){out.push('\n');continue;}
      if(is(n,'span')){
        if(['begin','end','dur','timeContainer'].some(k=>n.hasAttribute(k)))throw Error('Word-by-word TTML timing is unsupported.');
        add(n,n.getAttributeNS(XML,'space')??v);
      }
    }
    const s=out.join('');return textClean(keptSpace?s:s.replace(/ {2,}/g,' '));
  }
  function htmlText(s){
    const tpl=document.createElement('template');tpl.innerHTML=s;
    const out=[], todo=[], split=new Set(['br','p','div','tr','li']);
    const add=n=>{for(let c=n.lastChild;c;c=c.previousSibling)todo.push(c);}; add(tpl.content);
    while(todo.length){
      const n=todo.pop();if(n===false){out.push('\n');continue;}
      if(n.nodeType===3){out.push(n.nodeValue.replace(/\s+/g,' '));continue;}
      if(n.nodeType!==1||n.namespaceURI!=='http://www.w3.org/1999/xhtml')continue;
      const name=n.localName;if(['script','style','template','noscript','iframe','object'].includes(name))continue;
      if(split.has(name)){out.push('\n');if(name!=='br')todo.push(false);}
      if(name==='td'||name==='th')out.push(' ');
      add(n);
    }
    return textClean(out.join('').split('\n').map(x=>x.replace(/[ \t\u00a0]+/g,' ')).join('\n'));
  }
  function sami(s){
    s=s.replace(/<!--[\s\S]*?-->/g,'');
    let last=0, open=null, plain='';
    for(const t of s.matchAll(/<(\/)?(script|style)\b[^>]*>/gi)){
      if(!open&&!t[1]){plain+=s.slice(last,t.index);open=t[2].toLowerCase();}
      else if(t[1]&&open===t[2].toLowerCase()){open=null;last=t.index+t[0].length;}
    }
    s=plain+(open?'':s.slice(last));
    if(!/^\s*<(?:!doctype\s+sami\s*>\s*<)?sami(?:\s|>)/i.test(s))throw Error('Not a supported SAMI subtitle file.');
    const body=/<body\b[^>]*>/i.exec(s);if(!body)throw Error('No SAMI subtitle body found.');
    s=s.slice(body.index+body[0].length).split(/<\/body\s*>/i)[0];
    const sync=[], pattern=/<sync\s([^>]*)>/gi;let previous=-1;
    for(const m of s.matchAll(pattern)){
      const start=Number(m[1].match(/(?:^|\s)start\s*=\s*["']?(\d+)(?:["'\s]|$)/i)?.[1]);
      if(!Number.isSafeInteger(start)||start<previous||start>MAX||sync.length>30000)throw Error('Invalid or unordered SAMI timestamps.');
      sync.push({start,at:m.index,end:m.index+m[0].length});previous=start;
    }
    const result=[];let chosen;
    for(let i=0;i<sync.length;i++){
      const q=sync[i],n=sync[i+1], next=n?.start??q.start+3000;if(next<=q.start)continue;
      const block=s.slice(q.end,n?.at??s.length), p=Array.from(block.matchAll(/<p\b([^>]*)>/gi));
      if(p.length>50)throw Error('A SAMI cue has too many text blocks.');
      const paras=p.length?p.map((m,k)=>[
        (m[1].match(/(?:^|\s)class\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i)?.slice(1).find(a=>a!==undefined)||'').trim().toLowerCase(),
        htmlText(block.slice(m.index+m[0].length,p[k+1]?.index??block.length))
      ]):[['',htmlText(block)]];
      if(chosen===undefined)chosen=paras.find(t=>t[1])?.[0];
      const text=paras.filter(t=>t[0]===chosen&&t[1]).map(t=>t[1]).join('\n');
      if(text)result.push({start:q.start,end:next,text});
    }
    return result;
  }
  function stamps(t,comma){
    const pad=(n,l)=>String(n).padStart(l,'0');
    return pad(Math.floor(t/3600000),2)+':'+pad(Math.floor(t/60000)%60,2)+':'+pad(Math.floor(t/1000)%60,2)+(comma?',':'.')+pad(t%1000,3);
  }
  window.ConvertTimedCaptions=async function(file,ext,target){
    if(file.size>4*1024*1024)throw Error('Timed captions are limited to 4 MB.');
    const text=decoder(new Uint8Array(await file.arrayBuffer()),ext), cues=(ext==='smi'?sami(text):ttml(text)).sort((a,b)=>a.start-b.start||a.end-b.end);
    if(!cues.length)throw Error('No readable timed captions were found.');
    if(target==='txt')return new Blob([cues.map(q=>q.text).join('\n\n')+'\n'],{type:'text/plain'});
    const srt=target==='srt', esc=s=>s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
    return new Blob([srt?'':'WEBVTT\n\n',cues.map((q,i)=>(srt?(i+1)+'\n':'')+stamps(q.start,srt)+' --> '+stamps(q.end,srt)+'\n'+(srt?q.text:esc(q.text))).join('\n\n')+'\n'],{type:srt?'text/plain':'text/vtt'});
  };
})();
