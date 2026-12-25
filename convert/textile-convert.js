// Textile markup (.textile) to HTML or plain text, on device (parser: textile-js, MIT)
(function(){
  const fail=m=>{throw Error(m);};
  window.ConvertTextile=async function(file,target){
    if(file.size>2*1024*1024)fail('This file is too large to convert here.');
    const src=await file.text();
    if(src.indexOf('\u0000')>=0)fail('This is not a text file.');
    if(!src.trim())fail('This file is empty.');
    const html=window.textile.parse(src.replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n'));
    // the markup may carry raw HTML: drop anything that can run or load code
    const doc=new DOMParser().parseFromString('<!doctype html><body>'+html,'text/html');
    doc.querySelectorAll('script,iframe,frame,object,embed,applet,base,meta,link,form,style,svg,math,template,noscript').forEach(e=>e.remove());
    for(const e of doc.body.querySelectorAll('*'))for(const a of Array.from(e.attributes)){
      const v=a.value.replace(/[\u0000-\u0020]/g,'').toLowerCase();
      if(a.name.startsWith('on')||a.name==='srcdoc'||a.name==='formaction'||/^(javascript|vbscript|data:text)/.test(v)||(a.name==='style'&&/url\(|expression/.test(v)))e.removeAttribute(a.name);
    }
    if(target==='html')return new Blob(['<!doctype html>\n<meta charset="utf-8">\n<body>\n'+doc.body.innerHTML+'\n</body>\n'],{type:'text/html'});
    const walk=n=>{
      if(n.nodeType===3)return n.parentNode.closest('pre')?n.nodeValue:n.nodeValue.replace(/\s+/g,' ');
      if(n.nodeType!==1)return '';
      const t=n.localName,inner=Array.from(n.childNodes).map(walk).join('');
      if(t==='br')return '\n';
      if(t==='img')return n.getAttribute('alt')||'';
      if(t==='a'){const u=n.getAttribute('href')||'';return u&&u!==inner.trim()&&u[0]!=='#'?inner+' ('+u+')':inner;}
      if(t==='li'){let depth=0;for(let p=n.parentElement.parentElement;p;p=p.parentElement)if(p.localName==='li')depth++;const ol=n.parentElement.localName==='ol';const i=Array.from(n.parentElement.children).indexOf(n)+1;return '\n'+'  '.repeat(depth)+(ol?i+'. ':'- ')+inner.trim();}
      if(t==='tr')return Array.from(n.children).map(c=>walk(c).trim()).join('\t')+'\n';
      if(t==='table'||t==='tbody'||t==='thead')return (t==='table'?'\n\n':'')+Array.from(n.children).map(walk).join('')+(t==='table'?'\n':'');
      if(/^(p|h[1-6]|blockquote|pre|ul|ol|table|div|dl|dt|dd|hr)$/.test(t))return (t==='ul'||t==='ol')&&n.parentElement.localName==='li'?inner:'\n\n'+inner+'\n\n';
      return inner;
    };
    return new Blob([walk(doc.body).replace(/\n[ ]+(?![ -]|\d+\. )/g,'\n').replace(/[ \t]+\n/g,'\n').replace(/\n{3,}/g,'\n\n').trim()+'\n'],{type:'text/plain'});
  };
})();
