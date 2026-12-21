(()=>{
  'use strict';
  const MB=1<<20, MAX_MARKUP=8*MB;
  const invalid=()=>Error('This file contains an invalid or unsupported Apple property list.');
  const decoder=(encoding='utf-8')=>new TextDecoder(encoding,{fatal:true});
  function textBytes(bytes){
    const enc=bytes[0]===255&&bytes[1]===254?'utf-16le':bytes[0]===254&&bytes[1]===255?'utf-16be':'utf-8';
    try {return decoder(enc).decode(bytes);} catch {throw Error('Only UTF-8 and BOM-marked UTF-16 text files are supported.');}
  }
  function plistBinary(b){
    if(b.length<42)throw invalid();
    const trailer=b.length-32, os=b[trailer+6], rs=b[trailer+7];
    function uint(at,size,end){
      if(size<1||size>8||at<0||at+size>end)throw invalid();
      let v=0;for(let i=0;i<size;i++){v=v*256+b[at+i];if(!Number.isSafeInteger(v))throw invalid();}return v;
    }
    const count=uint(trailer+8,8,b.length), root=uint(trailer+16,8,b.length), table=uint(trailer+24,8,b.length);
    if(!os||os>8||!rs||rs>8||!count||count>100000||root>=count||table<9||table+count*os!==trailer)throw invalid();
    const offsets=new Uint32Array(count), bounds=new Map();
    for(let i=0;i<count;i++){const o=uint(table+i*os,os,trailer);if(o<8||o>=table||bounds.has(o))throw invalid();offsets[i]=o;bounds.set(o,0);}
    const sorted=Array.from(bounds.keys()).sort((a,z)=>a-z);sorted.forEach((o,i)=>bounds.set(o,sorted[i+1]??table));
    function object(id){
      if(id>=count)throw invalid();
      const start=offsets[id], end=bounds.get(start), kind=b[start]>>4;
      let len=b[start]&15, at=start+1;
      if(len===15){if(at>=end||(b[at]>>4)!==1||(b[at]&15)>3)throw invalid();const width=1<<(b[at++]&15);len=uint(at,width,end);at+=width;}
      return {kind,len,at,end};
    }
    function scalar(id){
      const {kind,len,at,end}=object(id);
      if(![4,5,6,7].includes(kind))return undefined;
      const n=len*(kind===6?2:1);if(n>MAX_MARKUP||at+n>end)throw invalid();
      const sub=b.subarray(at,at+n);
      if(kind===4)return sub;
      if(kind===5&&sub.some(x=>x>127))throw invalid();
      try{return decoder(kind===6?'utf-16be':'utf-8').decode(sub);}catch{throw invalid();}
    }
    function lookup(id){
      const {kind,len,at,end}=object(id);
      if(kind!==13||len>100000||at+2*len*rs>end)throw invalid();
      const map=new Map();
      for(let i=0;i<len;i++){
        const key=scalar(uint(at+i*rs,rs,end));if(typeof key!=='string'||map.has(key))throw invalid();
        const value=uint(at+(len+i)*rs,rs,end);if(value>=count)throw invalid();map.set(key,value);
      }
      return {
        v(key){return map.has(key)?scalar(map.get(key)):undefined;},
        d(key){if(!map.has(key)||map.get(key)===id)throw invalid();return lookup(map.get(key));}
      };
    }
    return lookup(root);
  }
  function plistXml(b){
    const s=textBytes(b).replace(/<!DOCTYPE\s+plist\s+PUBLIC\s+(['"])-\/\/Apple(?: Computer)?\/\/DTD PLIST 1\.0\/\/EN\1\s+(['"])https?:\/\/www\.apple\.com\/DTDs\/PropertyList-1\.0\.dtd\2\s*>/i,'');
    if(/<!DOCTYPE\b|<!ENTITY\b/i.test(s))throw invalid();
    const root=new DOMParser().parseFromString(s,'application/xml').documentElement;
    const is=(e,n)=>e&&e.namespaceURI===null&&e.localName===n;
    if(!is(root,'plist')||root.children.length!==1||!is(root.firstElementChild,'dict'))throw invalid();
    function lookup(d){
      if(!is(d,'dict'))throw invalid();const map=new Map();
      for(let p=d.firstElementChild;p;){
        const v=p.nextElementSibling;if(!is(p,'key')||p.children.length||!v||map.has(p.textContent))throw invalid();
        map.set(p.textContent,v);p=v.nextElementSibling;
      }
      return {
        v(key){
          const e=map.get(key);if(!e||e.children.length)return undefined;
          if(is(e,'string'))return e.textContent;
          if(is(e,'data')){
            const s=e.textContent.replace(/[\t\r\n ]+/g,'');
            if(s.length>4*Math.ceil(MAX_MARKUP/3))throw Error('The saved main page is too large.');
            try{return Uint8Array.from(atob(s),x=>x.charCodeAt(0));}catch{throw invalid();}
          }
        },
        d(key){return lookup(map.get(key));}
      };
    }
    return lookup(root.firstElementChild);
  }
  function plist(b){return b.length>=8&&String.fromCharCode(...b.subarray(0,8))==='bplist00'?plistBinary(b):plistXml(b);}
  function internetShortcut(b){
    let inSection=false, value;
    for(const line of textBytes(b).split(/\r\n?|\n/)){
      const s=line.trim();if(s.startsWith('[')){inSection=s.toLowerCase()==='[internetshortcut]';continue;}
      if(!inSection)continue;
      const m=/^URL\s*=\s*(.*)$/i.exec(s);
      if(m){if(value!==undefined)throw Error('This Internet Shortcut contains multiple URL values.');value=m[1];}
    }
    return value;
  }
  function savedURL(s){
    if(typeof s!=='string'||s.length>16384||/[\u0000-\u0020\u007f]/.test(s)||!/^https?:\/\//i.test(s))throw Error('This shortcut does not contain a supported HTTP or HTTPS address.');
    let u;try{u=new URL(s);}catch{throw Error('The shortcut contains an invalid web address.');}
    if(!u.hostname||u.username||u.password)throw Error('Web addresses with embedded credentials are unsupported.');
    return s;
  }
  const block=new Set('address article aside blockquote dd details dialog div dl dt fieldset figcaption figure footer form h1 h2 h3 h4 h5 h6 header hr li main nav ol p pre section summary table tr ul'.split(' '));
  const skip=new Set('audio canvas head iframe link math meta noscript object script style svg template video'.split(' '));
  const clean=s=>s.replace(/[\t\f\u00a0 ]+/g,' ').replace(/ *\n */g,'\n').replace(/\n{3,}/g,'\n\n').trim();
  function readMarkup(s){
    const t=document.createElement('template');
    // A detached template never loads resources or runs script. Do not insert it into the document.
    t.innerHTML=s;
    const title=clean(t.content.querySelector('title')?.textContent||''), out=[], path=[];
    const append=(node)=>{if(node)path.push(node);};
    for(let n=t.content.lastChild;n;n=n.previousSibling)append(n);
    while(path.length){
      const n=path.pop();
      if(n===false){out.push('\n');continue;}
      if(n.nodeType===3){out.push(n.nodeValue.replace(/[\t\r\n\f ]+/g,' '));continue;}
      if(n.nodeType!==1||n.namespaceURI!=='http://www.w3.org/1999/xhtml')continue;
      const tag=n.localName;
      if(tag==='title'||skip.has(tag)||n.hasAttribute('hidden'))continue;
      if(tag==='img'){const alt=n.getAttribute('alt');if(alt)out.push(' ',alt.replace(/\s+/g,' '),' ');continue;}
      if(tag==='br'){out.push('\n');continue;}
      if(tag==='td'||tag==='th')out.push(' ');
      if(block.has(tag)){out.push('\n');path.push(false);}
      for(let c=n.lastChild;c;c=c.previousSibling)append(c);
    }
    const body=clean(out.join(''));
    if(!body)throw Error('The saved main page has no readable text. Images, embedded pages and styles are not included.');
    return title&&title!==body&&!body.startsWith(title+'\n')?title+'\n\n'+body:body;
  }
  function webArchive(b){
    const main=plist(b).d('WebMainResource'), enc=main.v('WebResourceTextEncodingName'), type=main.v('WebResourceMIMEType'), content=main.v('WebResourceData');
    if(typeof type!=='string'||!['text/html','application/xhtml+xml','text/plain'].includes(type.toLowerCase().trim()))throw Error('Only saved HTML and plain-text main pages are supported.');
    let s;if(typeof content==='string'){if(content.length>MAX_MARKUP)throw Error('The saved main page is too large.');s=content;}
    else if(content instanceof Uint8Array&&content.length<=MAX_MARKUP){
      try{s=decoder(typeof enc==='string'&&enc.trim()?enc:'utf-8').decode(content);}catch{throw Error('The saved main page has an invalid or unsupported text encoding.');}
    }else throw Error('The saved main page is missing or too large.');
    if(type.toLowerCase().trim()==='text/plain'){s=s.trim();if(!s)throw Error('The saved main page has no readable text.');return s;}
    return readMarkup(s);
  }
  window.ConvertWebFiles=async function(file,ext){
    if(file.size>(ext==='webarchive'?24*MB:64*1024))throw Error(ext==='webarchive'?'Safari Web Archives are limited to 24 MB.':'Web shortcuts are limited to 64 KB.');
    const b=new Uint8Array(await file.arrayBuffer());
    const out=ext==='webarchive'?webArchive(b):savedURL(ext==='url'?internetShortcut(b):plist(b).v('URL'));
    return new Blob([out+'\n'],{type:'text/plain'});
  };
})();
