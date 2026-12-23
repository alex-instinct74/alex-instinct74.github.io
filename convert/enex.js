// Evernote exports (.enex): notes to Markdown (with attachments), plain text or JSON, read on this device
(function(){
  const LIMIT=80*1024*1024;
  const bad=m=>{throw Error(m||'This Evernote export is damaged or cut off.');};
  function md5(u8){
    const s=[7,12,17,22,5,9,14,20,4,11,16,23,6,10,15,21],K=Array.from({length:64},(_,i)=>(Math.abs(Math.sin(i+1))*4294967296)>>>0);
    const len=((u8.length+8>>>6)+1)*64,b=new Uint8Array(len);b.set(u8);b[u8.length]=128;
    const v=new DataView(b.buffer);v.setUint32(len-8,(u8.length*8)>>>0,true);v.setUint32(len-4,Math.floor(u8.length/536870912),true);
    let a0=0x67452301,b0=0xefcdab89,c0=0x98badcfe,d0=0x10325476;
    for(let o=0;o<len;o+=64){
      let A=a0,B=b0,C=c0,D=d0;
      for(let i=0;i<64;i++){
        let F,g,r=i>>4;
        if(r===0){F=(B&C)|(~B&D);g=i;}else if(r===1){F=(D&B)|(~D&C);g=(5*i+1)&15;}else if(r===2){F=B^C^D;g=(3*i+5)&15;}else{F=C^(B|~D);g=(7*i)&15;}
        F=(F+A+K[i]+v.getUint32(o+g*4,true))>>>0;A=D;D=C;C=B;const n=s[r*4+(i&3)];B=(B+((F<<n)|(F>>>(32-n))))>>>0;
      }
      a0=(a0+A)>>>0;b0=(b0+B)>>>0;c0=(c0+C)>>>0;d0=(d0+D)>>>0;
    }
    return [a0,b0,c0,d0].map(x=>[0,8,16,24].map(n=>((x>>>n)&255).toString(16).padStart(2,'0')).join('')).join('');
  }
  const EXT={'image/png':'png','image/jpeg':'jpg','image/gif':'gif','image/webp':'webp','image/svg+xml':'svg','application/pdf':'pdf','audio/mpeg':'mp3','audio/wav':'wav','audio/amr':'amr','audio/mp4':'m4a','video/mp4':'mp4','text/plain':'txt'};
  const safe=n=>n.replace(/[\\/:*?"<>|\u0000-\u001f]+/g,'-').replace(/^[.\s]+|[.\s]+$/g,'').slice(0,80);
  const unique=(used,stem,ext)=>{let n=stem+ext,i=2;while(used.has(n.toLowerCase()))n=stem+' ('+i++ +')'+ext;used.add(n.toLowerCase());return n;};
  const kid=(el,tag)=>Array.from(el.children).find(c=>c.tagName===tag);
  const txt=(el,tag)=>kid(el,tag)?.textContent.trim()||'';
  const when=s=>{const m=/^(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)(\d\d)Z$/.exec(s);return m?`${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}Z`:s;};
  function resource(el){
    const data=kid(el,'data');let bytes=new Uint8Array(0);
    if(data){const b64=data.textContent.replace(/\s+/g,'');if(b64){try{bytes=Uint8Array.from(atob(b64),c=>c.charCodeAt(0));}catch{bad('An attachment in this export is damaged.');}}}
    const attrs=kid(el,'resource-attributes');
    return {bytes,mime:txt(el,'mime'),name:attrs?txt(attrs,'file-name'):'',hash:bytes.length?md5(bytes):''};
  }
  // ENML is XHTML; the HTML parser keeps it inert (nothing loads or runs)
  function markdown(enml,media,tasks){
    const src=enml.replace(/<\?xml[^>]*\?>|<!DOCTYPE[^>]*>/gi,'').replace(/<(en-media|en-todo|en-crypt)\b([^>]*?)\/>/gi,'<$1$2></$1>');
    const doc=new DOMParser().parseFromString(src,'text/html');
    const root=doc.querySelector('en-note')||doc.body;
    const BLOCK=/^(div|p|h[1-6]|ul|ol|li|table|blockquote|pre|hr|en-note|section|article|figure)$/;
    const walk=(n,ctx)=>{
      if(n.nodeType===3)return ctx.pre?n.nodeValue:n.nodeValue.replace(/[ \t\r\n]+/g,' ');
      if(n.nodeType!==1)return '';
      const group=/--en-task-group:\s*true/.test(n.getAttribute('style')||'')&&/--en-id:\s*([0-9a-f-]+)/i.exec(n.getAttribute('style'));
      // newer Evernote keeps checklists as <task> records and leaves a placeholder block in the note
      if(group){const list=tasks(group[1]);if(list)return '\n\n'+list+'\n\n';}
      const t=n.tagName.toLowerCase(),inner=(c=ctx)=>Array.from(n.childNodes,x=>walk(x,c)).join('');
      const wrap=m=>{const s=inner(),x=s.trim();return x?s.replace(x,()=>m+x+m):s;};
      if(t==='br')return '\n';
      if(t==='en-todo')return (n.getAttribute('checked')==='true'?'[x] ':'[ ] ')+inner();
      if(t==='en-crypt')return '*(encrypted section, not readable without its passphrase)*';
      if(t==='en-media')return media((n.getAttribute('hash')||'').toLowerCase())+inner();
      if(t==='script'||t==='style')return '';
      if(t==='hr')return '\n\n---\n\n';
      if(/^h[1-6]$/.test(t))return '\n\n'+'#'.repeat(+t[1])+' '+inner().trim()+'\n\n';
      if(t==='b'||t==='strong')return wrap('**');
      if(t==='i'||t==='em')return wrap('*');
      if(t==='s'||t==='strike'||t==='del')return wrap('~~');
      if(t==='a'){const h=n.getAttribute('href')||'',s=inner().trim();return /^(https?:|mailto:|evernote:)/i.test(h)?'['+(s||h)+']('+h.replace(/[()\s]/g,c=>encodeURIComponent(c).replace('(','%28').replace(')','%29'))+')':s;}
      if(t==='img'){const h=n.getAttribute('src')||'';return /^https?:/i.test(h)?'['+(n.getAttribute('alt')||'image')+']('+h.replace(/[()\s]/g,encodeURIComponent)+')':'';}
      if(t==='pre'){return '\n\n```\n'+inner({pre:true}).replace(/\n+$/,'')+'\n```\n\n';}
      if(t==='ul'||t==='ol'){let i=0;const rows=Array.from(n.children,c=>{if(c.tagName!=='LI')return walk(c,ctx).trim();const mark=t==='ol'?(++i)+'. ':'- ';return mark+walk(c,ctx).trim().replace(/\n{2,}/g,'\n').replace(/\n/g,'\n'+' '.repeat(mark.length));});return '\n\n'+rows.filter(Boolean).join('\n')+'\n\n';}
      if(t==='table'){const rows=Array.from(n.querySelectorAll('tr'),tr=>Array.from(tr.children,c=>walk(c,ctx).trim().replace(/\s*\n\s*/g,' ').replace(/\|/g,'\\|')));if(!rows.length)return inner();const w=Math.max(...rows.map(r=>r.length));const line=r=>'| '+Array.from({length:w},(_,i)=>r[i]||'').join(' | ')+' |';return '\n\n'+[line(rows[0]),line(Array(w).fill('---')),...rows.slice(1).map(line)].join('\n')+'\n\n';}
      if(t==='blockquote')return '\n\n'+inner().trim().split('\n').map(l=>'> '+l).join('\n')+'\n\n';
      const s=inner();
      return BLOCK.test(t)?'\n'+s+'\n':s;
    };
    return walk(root,{}).replace(/\u00a0/g,' ').replace(/[ \t]+\n/g,'\n').replace(/\n{3,}/g,'\n\n').trim();
  }
  async function read(file){
    if(file.size>LIMIT)bad('This export is too large to read here. Export fewer notes at a time.');
    const doc=new DOMParser().parseFromString((await file.text()).replace(/^\uFEFF/,'').replace(/<!DOCTYPE[^>\[]*>/i,''),'application/xml');
    if(doc.getElementsByTagName('parsererror').length)bad('This Evernote export is not valid XML. It may be damaged or cut off.');
    if(doc.documentElement.tagName!=='en-export')bad('This is not an Evernote export.');
    const notes=Array.from(doc.documentElement.children).filter(c=>c.tagName==='note');
    if(!notes.length)bad('This export has no notes.');
    const names=new Set(),files=new Set(),out=[],assets=[];
    for(const note of notes){
      const title=txt(note,'title')||'Untitled',resources=Array.from(note.children).filter(c=>c.tagName==='resource').map(resource).filter(r=>r.bytes.length);
      for(const r of resources){const dot=r.name.lastIndexOf('.');const stem=safe(dot>0?r.name.slice(0,dot):r.name)||r.hash.slice(0,12);const ext=safe(dot>0?r.name.slice(dot+1):'')||EXT[r.mime]||'bin';r.saved=unique(files,stem,'.'+ext);assets.push(r);}
      const used=new Set(),placed=new Set();
      const tasks=Array.from(note.children).filter(c=>c.tagName==='task').map(t=>({title:txt(t,'title'),done:txt(t,'taskStatus')==='completed',due:when(txt(t,'dueDate')),group:txt(t,'taskGroupNoteLevelID'),order:txt(t,'sortWeight')})).sort((a,b)=>a.order<b.order?-1:a.order>b.order?1:0);
      // far-future placeholder dates mean no due date
      for(const t of tasks)if(!/^(19|20|21)\d\d-/.test(t.due))t.due='';
      const rows=list=>list.map(t=>{placed.add(t);return (t.done?'[x] ':'[ ] ')+t.title+(t.due?' (due '+t.due+')':'');}).join('\n\n');
      const link=r=>(r.mime.startsWith('image/')?'!':'')+'['+r.saved.replace(/[\[\]]/g,'')+'](attachments/'+encodeURIComponent(r.saved).replace(/\(/g,'%28').replace(/\)/g,'%29')+')';
      let body=markdown(txt(note,'content'),h=>{const r=resources.find(x=>x.hash===h);if(!r)return '*(missing attachment)*';used.add(r);return link(r);},id=>rows(tasks.filter(t=>t.group===id)));
      const loose=tasks.filter(t=>!placed.has(t));if(loose.length)body+=(body?'\n\n':'')+rows(loose);
      const rest=resources.filter(r=>!used.has(r));if(rest.length)body+=(body?'\n\n':'')+rest.map(link).join('\n');
      out.push({file:unique(names,safe(title)||'Untitled','.md'),title,created:when(txt(note,'created')),updated:when(txt(note,'updated')),tags:Array.from(note.children).filter(c=>c.tagName==='tag').map(c=>c.textContent.trim()),sourceUrl:kid(note,'note-attributes')?txt(kid(note,'note-attributes'),'source-url'):'',markdown:body,tasks:tasks.map(({title,done,due})=>({title,done,due})),attachments:resources.map(r=>({file:r.saved,mime:r.mime,bytes:r.bytes.length}))});
    }
    return {notes:out,assets};
  }
  const header=n=>'# '+n.title+'\n\n'+[n.created&&'Created: '+n.created,n.updated&&'Updated: '+n.updated,n.tags.length&&'Tags: '+n.tags.join(', '),n.sourceUrl&&'Source: '+n.sourceUrl].filter(Boolean).join('  \n');
  const page=n=>(header(n).trim()+'\n\n'+n.markdown).trim()+'\n';
  window.ConvertEnex=async function(file,target){
    const {notes,assets}=await read(file);
    if(target==='json')return new Blob([JSON.stringify({notes:notes.map(({file,...n})=>n)},null,1)],{type:'application/json'});
    if(target==='txt')return new Blob([notes.map(page).join('\n---\n\n')],{type:'text/plain'});
    const zip=new window.JSZip();
    for(const n of notes)zip.file(n.file,page(n));
    for(const a of assets)zip.file('attachments/'+a.saved,a.bytes,{createFolders:false});
    return zip.generateAsync({type:'blob',compression:'DEFLATE'});
  };
})();
