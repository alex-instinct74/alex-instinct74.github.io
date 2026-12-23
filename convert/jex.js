// Joplin exports (.jex): notebooks to Markdown folders with attachments, or JSON, read on this device
(function(){
  const LIMIT=200*1024*1024;
  const bad=m=>{throw Error(m||'This Joplin export is damaged or cut off.');};
  const dec=new TextDecoder();
  function untar(u8){
    const files=new Map();let o=0,ended=false;
    const field=(at,n)=>{let e=at;while(e<at+n&&u8[e])e++;return dec.decode(u8.subarray(at,e));};
    while(o+512<=u8.length){
      if(!u8[o]){ended=true;break;}
      let sum=0;for(let i=0;i<512;i++)sum+=i>=148&&i<156?32:u8[o+i];
      if(sum!==parseInt(field(o+148,8).trim(),8))bad(o?undefined:'This is not a Joplin .jex export.');
      const size=parseInt(field(o+124,12).trim()||'0',8),type=u8[o+156];
      if(!Number.isInteger(size)||o+512+size>u8.length)bad();
      const prefix=field(o+257,6).startsWith('ustar')?field(o+345,155):'';
      if(type===48||type===0)files.set(((prefix?prefix+'/':'')+field(o,100)).replace(/^\.\//,''),u8.subarray(o+512,o+512+size));
      o+=512+Math.ceil(size/512)*512;
    }
    // a whole tar ends in a zero block; without one the file was cut short
    if(!ended)bad(files.size?undefined:'This is not a Joplin .jex export.');
    return files;
  }
  // an item is: title, blank line, body, blank line, then "key: value" lines that start at the last "id:" line
  function item(text,id){
    const at=text.lastIndexOf('id: '+id);if(at<0||(at&&text[at-1]!=='\n'))return null;
    const meta={};for(const line of text.slice(at).split('\n')){const i=line.indexOf(':');if(i>0)meta[line.slice(0,i)]=line.slice(i+1).replace(/^ /,'');}
    const head=text.slice(0,at).replace(/\n\n$/,''),cut=head.indexOf('\n');
    return {...meta,title:cut<0?head:head.slice(0,cut),body:cut<0?'':head.slice(cut+1).replace(/^\n/,'')};
  }
  const safe=n=>n.replace(/[\\/:*?"<>|\u0000-\u001f]+/g,'-').replace(/^[.\s]+|[.\s]+$/g,'').slice(0,80);
  const unique=(used,path,ext)=>{let n=path+ext,i=2;while(used.has(n.toLowerCase()))n=path+' ('+(i++)+')'+ext;used.add(n.toLowerCase());return n;};
  const link=p=>p.split('/').map(s=>s==='..'?s:encodeURIComponent(s).replace(/\(/g,'%28').replace(/\)/g,'%29')).join('/');
  function read(u8){
    const files=untar(u8),items=new Map();
    for(const [name,data] of files){const m=/^([0-9a-f]{32})\.md$/.exec(name);if(!m)continue;const it=item(dec.decode(data),m[1]);if(it)items.set(m[1],it);}
    if(!items.size)bad('This is not a Joplin .jex export.');
    const all=[...items.values()],of=t=>all.filter(x=>x.type_===t);
    const notes=of('1');
    if(!notes.length)bad(all.some(x=>x.encryption_applied==='1')?'This export is end-to-end encrypted. Decrypt it in Joplin and export again.':'This export has no notes.');
    const trail=id=>{const out=[];const seen=new Set();for(let f=items.get(id);f&&f.type_==='2'&&!seen.has(f.id);f=items.get(f.parent_id)){seen.add(f.id);out.unshift(f.title||'Untitled notebook');}return out;};
    const used=new Set(),noteFile=new Map(),resFile=new Map(),assets=[];
    for(const n of notes){
      n.notebook=trail(n.parent_id);
      const dirs=[...(Number(n.deleted_time)>0?['Trash']:[]),...n.notebook.map(d=>safe(d)||'Untitled notebook')];
      noteFile.set(n.id,unique(used,[...dirs,safe(n.title)||'Untitled'].join('/'),n.markup_language==='2'?'.html':'.md'));
    }
    for(const r of of('4')){
      const data=[...files.keys()].find(k=>k===('resources/'+r.id+(r.file_extension?'.'+r.file_extension:'')))||[...files.keys()].find(k=>k.startsWith('resources/'+r.id+'.')||k==='resources/'+r.id);
      if(!data)continue;
      const title=r.title||r.id,dot=title.lastIndexOf('.'),ext=safe(r.file_extension||(dot>0?title.slice(dot+1):''))||'bin';
      const stem=safe(dot>0?title.slice(0,dot):title)||r.id;
      const file=unique(used,'attachments/'+stem,'.'+ext);resFile.set(r.id,file);assets.push({file,data:files.get(data),mime:r.mime||''});
    }
    const tags=new Map();for(const t of of('6')){const name=items.get(t.tag_id)?.title;if(name)(tags.get(t.note_id)||tags.set(t.note_id,[]).get(t.note_id)).push(name);}
    const out=notes.map(n=>{
      const file=noteFile.get(n.id),up='../'.repeat(file.split('/').length-1),attached=[];
      const body=n.encryption_applied==='1'?'(This note is encrypted. Decrypt it in Joplin and export again.)':n.body.replace(/:\/([0-9a-f]{32})/g,(all,id)=>{
        if(resFile.has(id)){attached.push(resFile.get(id));return up+link(resFile.get(id));}
        return noteFile.has(id)?up+link(noteFile.get(id)):all;
      });
      return {file,title:n.title,notebook:n.notebook,created:n.user_created_time||n.created_time||'',updated:n.user_updated_time||n.updated_time||'',tags:(tags.get(n.id)||[]).sort(),sourceUrl:n.source_url||'',todo:n.is_todo==='1'?{done:Number(n.todo_completed)>0}:null,inTrash:Number(n.deleted_time)>0,markup:n.markup_language==='2'?'html':'markdown',body,attachments:[...new Set(attached)]};
    });
    return {notes:out,assets};
  }
  function page(n){
    if(n.markup==='html')return n.body;
    const info=[n.created&&'Created: '+n.created,n.updated&&'Updated: '+n.updated,n.tags.length&&'Tags: '+n.tags.join(', '),n.sourceUrl&&'Source: '+n.sourceUrl,n.todo&&'To-do: '+(n.todo.done?'done':'open')].filter(Boolean).join('  \n');
    return ['# '+(n.title||'Untitled'),info,n.body].filter(Boolean).join('\n\n')+'\n';
  }
  window.ConvertJex=async function(file,target){
    if(file.size>LIMIT)bad('This export is too large to read here.');
    const {notes,assets}=read(new Uint8Array(await file.arrayBuffer()));
    if(target==='json')return new Blob([JSON.stringify({notes,attachments:assets.map(a=>({file:a.file,mime:a.mime,bytes:a.data.length}))},null,1)],{type:'application/json'});
    const zip=new window.JSZip();
    for(const n of notes)zip.file(n.file,page(n),{createFolders:false});
    for(const a of assets)zip.file(a.file,a.data,{createFolders:false});
    return zip.generateAsync({type:'blob',compression:'DEFLATE'});
  };
})();
