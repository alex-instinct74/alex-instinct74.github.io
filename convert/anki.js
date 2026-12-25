// Anki decks (.apkg .colpkg) and collections (.anki2) to CSV, tab-separated text or JSON, on device
(function(){
  const fail=m=>{throw Error(m);};
  const cell=v=>{v=String(v??'');return /[",\r\n]/.test(v)?'"'+v.replace(/"/g,'""')+'"':v;};
  function plain(html){
    const s=String(html).replace(/<img\b[^>]*?src\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))[^>]*>/gi,(m,a,b,c)=>'[image: '+(a||b||c)+']')
      .replace(/<(style|script)\b[\s\S]*?<\/\1\s*>/gi,'').replace(/<br\b[^>]*>/gi,'\n').replace(/<(div|p|li|tr|h[1-6])\b[^>]*>/gi,'\n$&');
    return new DOMParser().parseFromString('<!doctype html><body>'+s,'text/html').body.textContent.replace(/\u00a0/g,' ').replace(/[ \t]*\n\s*/g,'\n').trim();
  }
  function read(db){
    const q=sql=>{const r=db.exec(sql);return r.length?r[0].values:[];};
    const tables=new Set(q("SELECT name FROM sqlite_master WHERE type='table'").map(r=>r[0]));
    if(!tables.has('notes')||!tables.has('cards'))fail('This is not an Anki collection, or it is from a very old Anki version.');
    const types=new Map(),decks=new Map();
    if(tables.has('notetypes')){
      for(const [id,name] of q('SELECT CAST(id AS TEXT),name FROM notetypes NOT INDEXED'))types.set(id,{name,fields:[]});
      for(const [id,ord,name] of q('SELECT CAST(ntid AS TEXT),ord,name FROM fields'))if(types.has(id))types.get(id).fields[ord]=name;
      for(const [id,name] of q('SELECT CAST(id AS TEXT),name FROM decks NOT INDEXED'))decks.set(id,name.split('\u001f').join('::'));
    }else{
      const [models,dk]=q('SELECT models,decks FROM col')[0]||fail('This Anki collection is empty.');
      // ids can be larger than a safe number: the object keys keep them exact
      for(const [id,m] of Object.entries(JSON.parse(models||'{}')))types.set(id,{name:m.name,fields:(m.flds||[]).slice().sort((a,b)=>a.ord-b.ord).map(f=>f.name)});
      for(const [id,d] of Object.entries(JSON.parse(dk||'{}')))decks.set(id,d.name);
    }
    const where=new Map();
    for(const [nid,did,n] of q('SELECT CAST(nid AS TEXT),CAST(CASE WHEN odid!=0 THEN odid ELSE did END AS TEXT),count(*) FROM cards GROUP BY nid'))where.set(nid,{deck:decks.get(did)||'',cards:n});
    if((q('SELECT count(*) FROM notes')[0]||[0])[0]>200000)fail('This collection has too many notes to convert here.');
    return q('SELECT CAST(id AS TEXT),CAST(mid AS TEXT),tags,flds FROM notes ORDER BY id').map(([id,mid,tags,flds])=>{
      const t=types.get(mid)||{name:'',fields:[]},w=where.get(id)||{deck:'',cards:0};
      const fields=String(flds).split('\u001f').map((v,i)=>[t.fields[i]||'Field '+(i+1),v]);
      return {deck:w.deck,noteType:t.name,tags:String(tags).trim().split(/\s+/).filter(Boolean),cards:w.cards,fields};
    });
  }
  window.ConvertAnki=async function(file,ext,target,libs){
    if(file.size>300*1024*1024)fail('This file is too large to convert here.');
    let bytes=new Uint8Array(await file.arrayBuffer()),media=0;
    if(ext!=='anki2'){
      let zip;try{zip=await window.JSZip.loadAsync(bytes);}catch(e){fail('This Anki package is damaged or not a package at all.');}
      // newer Anki keeps the real data in collection.anki21b and leaves a placeholder collection.anki2 beside it
      const name=['collection.anki21b','collection.anki21','collection.anki2'].find(n=>zip.file(n));
      if(!name)fail('No Anki collection was found inside this package.');
      media=Object.keys(zip.files).filter(n=>/^\d+$/.test(n)).length;
      bytes=await zip.file(name).async('uint8array');
      if(name==='collection.anki21b'){const unzstd=await libs.zstd();try{bytes=unzstd(bytes);}catch(e){fail('The collection inside this package is damaged.');}}
    }
    if(bytes.length>400*1024*1024)fail('This collection is too large to convert here.');
    if(String.fromCharCode(...bytes.subarray(0,15))!=='SQLite format 3')fail('This is not an Anki collection (no database found).');
    if(bytes[18]===2){bytes[18]=1;bytes[19]=1;} // journal mode flag: the in-memory reader cannot open WAL files
    const SQL=await libs.sql();let db,notes;
    try{db=new SQL.Database(bytes);notes=read(db);}catch(e){if(/^(This|No)/.test(e.message))throw e;fail('This Anki database could not be read. It may be damaged or from a very old pre-release of Anki.');}finally{if(db)db.close();}
    if(!notes.length)fail('This file has no notes.');
    if(target==='json')return new Blob([JSON.stringify({mediaFiles:media,notes:notes.map(n=>({deck:n.deck,noteType:n.noteType,tags:n.tags,cards:n.cards,fields:Object.fromEntries(n.fields)}))},null,2)+'\n'],{type:'application/json'});
    if(target==='txt')return new Blob([notes.map(n=>n.fields.slice(0,2).map(f=>plain(f[1]).replace(/[\t\n]+/g,' ')).join('\t')).join('\n')+'\n'],{type:'text/plain'});
    const names=[];for(const n of notes)for(const [k] of n.fields)if(!names.includes(k)){names.push(k);if(names.length>200)fail('This collection has too many different fields for CSV. Try JSON.');}
    const rows=[['deck','note type','tags',...names]];
    for(const n of notes){const f=new Map(n.fields);rows.push([n.deck,n.noteType,n.tags.join(' '),...names.map(k=>f.has(k)?plain(f.get(k)):'')]);}
    return new Blob([rows.map(r=>r.map(cell).join(',')).join('\n')+'\n'],{type:'text/csv'});
  };
})();
