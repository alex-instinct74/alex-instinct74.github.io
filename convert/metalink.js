// Metalink download descriptions (.meta4 and .metalink) to CSV, JSON or a plain URL list
(function(){
  const bad=m=>{throw Error(m||'This is not a Metalink file this page reads.');};
  const HASH=['md5','sha1','sha256','sha512'];
  function parse(text){
    const doc=new DOMParser().parseFromString(text,'application/xml'),root=doc.documentElement;
    if(doc.getElementsByTagName('parsererror').length||!root||root.localName!=='metalink')bad();
    const v4=root.namespaceURI==='urn:ietf:params:xml:ns:metalink';
    const kids=(el,n)=>[...(el?.children||[])].filter(c=>c.localName===n&&c.namespaceURI===root.namespaceURI);
    const value=(el,n)=>(kids(el,n)[0]?.textContent||'').trim();
    const list=v4?kids(root,'file'):kids(root,'files').flatMap(f=>kids(f,'file'));
    if(!list.length)bad('This Metalink file lists no files.');
    if(list.length>50000)bad('This Metalink file is too large to convert here.');
    const files=list.map(f=>{
      const check=v4?f:kids(f,'verification')[0],links=v4?f:kids(f,'resources')[0];
      const hashes={};for(const h of kids(check,'hash'))hashes[(h.getAttribute('type')||'').toLowerCase().replace('-','')]=h.textContent.trim().toLowerCase();
      const pieces=kids(check,'pieces')[0];
      const urls=[...kids(links,'url').map(u=>({url:u.textContent.trim(),torrent:false,el:u})),...(v4?kids(f,'metaurl').map(u=>({url:u.textContent.trim(),torrent:true,el:u})):[])].map(({url,torrent,el})=>{
        const priority=el.getAttribute('priority'),preference=el.getAttribute('preference');
        return {url,kind:torrent?el.getAttribute('mediatype')||'torrent':el.getAttribute('type')||(url.split(':')[0].toLowerCase()),location:el.getAttribute('location')||'',priority:priority!==null?Number(priority):null,preference:preference!==null?Number(preference):null};
      });
      // version 4 ranks by priority (1 first), version 3 by preference (100 first)
      urls.sort((a,b)=>v4?(a.priority??999999)-(b.priority??999999):(b.preference??0)-(a.preference??0));
      const size=value(f,'size');
      return {name:f.getAttribute('name')||'',size:size===''?null:Number(size),hashes,piece_length:pieces?Number(pieces.getAttribute('length')):null,piece_count:pieces?kids(pieces,'hash').length:0,urls};
    });
    return {version:v4?4:3,published:value(root,'published')||root.getAttribute('pubdate')||'',files};
  }
  window.ConvertMetalink=async function(file,target){
    if(file.size>20*1024*1024)bad('This Metalink file is too large (20 MB limit).');
    const m=parse(await file.text());
    if(target==='json')return new Blob([JSON.stringify(m,null,2)],{type:'application/json'});
    if(target==='txt'){
      const urls=m.files.flatMap(f=>f.urls.map(u=>u.url)).filter(u=>!/\s/.test(u));
      if(!urls.length)bad('This Metalink file has no links.');
      return new Blob([urls.join('\n')+'\n'],{type:'text/plain'});
    }
    const cell=v=>{let s=v===null||v===undefined?'':String(v);if(/^[=+\-@\t\r]/.test(s))s="'"+s;return /[",\r\n]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s;};
    const rows=[['file','size',...HASH,'url','kind','location','priority','preference']];
    for(const f of m.files)for(const u of f.urls.length?f.urls:[{}])rows.push([f.name,f.size,...HASH.map(h=>f.hashes[h]),u.url,u.kind,u.location,u.priority,u.preference]);
    return new Blob([rows.map(r=>r.map(cell).join(',')).join('\r\n')+'\r\n'],{type:'text/csv'});
  };
})();
