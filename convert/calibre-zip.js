// Calibre zipped books: .htmlz to a single HTML file or text, .txtz to text
(function(){
  const bad=m=>{throw Error(m);};
  const MIME={png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg',gif:'image/gif',webp:'image/webp',svg:'image/svg+xml',bmp:'image/bmp'};
  function resolve(from,href){
    let h=href.split(/[#?]/)[0];if(!h||/^[a-z][a-z0-9+.\-]*:|^\/\//i.test(h))return null;
    try{h=decodeURIComponent(h);}catch(e){}
    const parts=h.startsWith('/')?[]:from.split('/').slice(0,-1);
    for(const p of h.split('/')){if(p==='..')parts.pop();else if(p&&p!=='.')parts.push(p);}
    return parts.join('/');
  }
  const decode=b=>{
    if(b[0]===255&&b[1]===254)return new TextDecoder('utf-16le').decode(b);
    try{return new TextDecoder('utf-8',{fatal:true}).decode(b);}catch(e){return new TextDecoder('windows-1252').decode(b);}
  };
  function plain(doc){
    const out=[];
    const block=/^(p|div|h[1-6]|li|tr|blockquote|pre|section|article|header|footer|table|ul|ol|hr|dt|dd|figcaption)$/;
    const walk=(n,pre)=>{
      if(n.nodeType===3){
        if(pre){out.push(n.nodeValue);return;}
        let v=n.nodeValue.replace(/[ \t\r\n]+/g,' ');
        const last=out.length?out[out.length-1]:'\n';
        if(last.endsWith('\n')||last.endsWith(' '))v=v.replace(/^ /,'');
        if(v)out.push(v);return;
      }
      if(n.nodeType!==1)return;
      const t=n.localName;
      if(t==='script'||t==='style'||t==='head'||t==='template')return;
      if(t==='br'){out.push('\n');return;}
      const b=block.test(t);
      if(b)out.push('\n');
      for(const c of n.childNodes)walk(c,pre||t==='pre');
      if(t==='td'||t==='th')out.push('\t');
      if(b)out.push('\n');
    };
    walk(doc.body,false);
    return out.join('').replace(/[ \t]+\n/g,'\n').replace(/\n{3,}/g,'\n\n').replace(/^\n+/,'').trimEnd()+'\n';
  }
  window.ConvertCalibreZip=async function(file,target){
    if(file.size>100*1024*1024)bad('This book is too large (100 MB limit).');
    const ext=file.name.split('.').pop().toLowerCase();
    let zip;try{zip=await window.JSZip.loadAsync(await file.arrayBuffer());}catch(e){bad('This .'+ext+' file is damaged or not a zipped book.');}
    const names=Object.keys(zip.files).filter(n=>!zip.files[n].dir);
    let total=0;
    const bytes=async n=>{const b=await zip.file(n).async('uint8array');total+=b.length;if(total>150*1024*1024)bad('This book is too large to convert here.');return b;};
    const pick=(preferred,re)=>names.includes(preferred)?preferred:names.filter(n=>re.test(n)).sort((a,b)=>a.split('/').length-b.split('/').length||a.localeCompare(b))[0];
    if(ext==='txtz'){
      const main=pick('index.txt',/\.(txt|text|md|markdown|textile)$/i);
      if(!main)bad('No text was found inside this TXTZ book.');
      return new Blob([decode(await bytes(main)).replace(/^\uFEFF/,'')],{type:'text/plain'});
    }
    const main=pick('index.html',/\.x?html?$/i);
    if(!main)bad('No HTML page was found inside this HTMLZ book.');
    const doc=new DOMParser().parseFromString(decode(await bytes(main)),'text/html');
    if(target==='txt'){
      const text=plain(doc);
      if(!text.trim())bad('This book has no text.');
      return new Blob([text],{type:'text/plain'});
    }
    // one self-contained page: styles and pictures move inside it, scripts are dropped
    for(const el of Array.from(doc.querySelectorAll('script,iframe,object,embed,base,meta[http-equiv],meta[charset]')))el.remove();
    for(const el of Array.from(doc.querySelectorAll('*')))for(const a of Array.from(el.attributes)){
      if(/^on/i.test(a.name)||(/(href|src|action)$/i.test(a.name)&&/^[\s\u0000-\u001f]*(javascript|vbscript):/i.test(a.value)))el.removeAttribute(a.name);
    }
    const uri=async(path)=>{
      const type=MIME[path.split('.').pop().toLowerCase()];if(!type||!zip.file(path))return null;
      const b=await bytes(path);let s='';for(let i=0;i<b.length;i+=32768)s+=String.fromCharCode.apply(null,b.subarray(i,i+32768));
      return 'data:'+type+';base64,'+btoa(s);
    };
    for(const link of Array.from(doc.querySelectorAll('link[rel~="stylesheet"]'))){
      const path=resolve(main,link.getAttribute('href')||'');
      if(path&&zip.file(path)){const style=doc.createElement('style');style.textContent=decode(await bytes(path)).replace(/<\/style/gi,'<\\/style');link.replaceWith(style);}
    }
    for(const el of Array.from(doc.querySelectorAll('img[src],image'))){
      const attr=el.localName==='img'?'src':el.hasAttribute('xlink:href')?'xlink:href':'href';
      const path=resolve(main,el.getAttribute(attr)||'');if(!path)continue;
      const data=await uri(path);if(data)el.setAttribute(attr,data);
    }
    const meta=doc.createElement('meta');meta.setAttribute('charset','utf-8');doc.head.prepend(meta);
    return new Blob(['<!DOCTYPE html>\n'+doc.documentElement.outerHTML+'\n'],{type:'text/html'});
  };
})();
