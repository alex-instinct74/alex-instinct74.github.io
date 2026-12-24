// Windows help files (.chm): every page and picture to a ZIP, or the topic text in one file
(function(){
  const bad=m=>{throw Error(m||'No pages were found in this help file.');};
  function decode(u){
    const head=String.fromCharCode.apply(null,u.subarray(0,2048));
    const cs=/charset\s*=\s*["']?\s*([\w-]+)/i.exec(head);
    if(cs){try{return new TextDecoder(cs[1]).decode(u);}catch{}}
    try{return new TextDecoder('utf-8',{fatal:true}).decode(u);}catch{return new TextDecoder('windows-1252').decode(u);}
  }
  // DOMParser builds an inert document: nothing in the page runs or loads
  function textOf(html){
    const d=new DOMParser().parseFromString(html,'text/html');
    d.querySelectorAll('script,style,noscript').forEach(n=>n.remove());
    d.querySelectorAll('br').forEach(n=>n.replaceWith('\n'));
    d.querySelectorAll('p,div,li,tr,h1,h2,h3,h4,h5,h6,pre,table,ul,ol,dt,dd,blockquote').forEach(n=>{n.prepend('\n');n.append('\n');});
    d.querySelectorAll('td,th').forEach(n=>n.append('\t'));
    const body=d.body?d.body.textContent:'';
    return {title:(d.title||'').trim(),text:body.replace(/\r/g,'').replace(/\u00a0/g,' ').replace(/[ \t]+\n/g,'\n').replace(/\n[ \t]+/g,'\n').replace(/\n{3,}/g,'\n\n').trim()};
  }
  window.ConvertChm=async function(entries,target){
    // names starting with # or $ are the help viewer's own indexes
    const files=entries.filter(e=>!/^[#$]/.test(e.name));
    if(!files.length)bad();
    if(target==='zip'){
      const zip=new window.JSZip();
      for(const e of files)zip.file(e.name.split('/').map(p=>p.replace(/[\\:*?"<>|]/g,'_')).filter(p=>p&&p!=='.'&&p!=='..').join('/'),e.data,{createFolders:false});
      return zip.generateAsync({type:'blob',compression:'DEFLATE'});
    }
    const pages=new Map(files.filter(e=>/\.x?html?$/i.test(e.name)).map(e=>[e.name.toLowerCase(),e]));
    if(!pages.size)bad();
    // follow the table of contents when there is one, then add whatever it leaves out
    const order=[],seen=new Set(),take=k=>{if(pages.has(k)&&!seen.has(k)){seen.add(k);order.push(pages.get(k));}};
    for(const toc of files.filter(e=>/\.hhc$/i.test(e.name))){
      const d=new DOMParser().parseFromString(decode(toc.data),'text/html');
      for(const p of d.querySelectorAll('param')){
        if((p.getAttribute('name')||'').toLowerCase()!=='local')continue;
        let v=(p.getAttribute('value')||'').split('#')[0].replace(/\\/g,'/').replace(/^\.?\//,'');
        take(v.toLowerCase());try{take(decodeURIComponent(v).toLowerCase());}catch{}
      }
    }
    [...pages.keys()].sort().forEach(take);
    const out=[];
    for(const e of order){const {title,text}=textOf(decode(e.data));if(text)out.push('=== '+(title||e.name)+' ['+e.name+'] ===\n\n'+text);}
    if(!out.length)bad();
    return new Blob([out.join('\n\n')+'\n'],{type:'text/plain'});
  };
})();
