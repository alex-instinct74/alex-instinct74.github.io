// Microsoft Access databases (.mdb, .accdb) to XLSX, one CSV per table, or JSON, on device
(function(){
  const fail=m=>{throw Error(m);};
  const isBytes=v=>v instanceof Uint8Array;
  const b64=u=>{let s='';for(let i=0;i<u.length;i+=32768)s+=String.fromCharCode.apply(null,u.subarray(i,i+32768));return btoa(s);};
  const plain=v=>v===null||v===undefined?null:v instanceof Date?(Number.isNaN(v.getTime())?null:v.toISOString().replace('.000Z','').replace(/Z$/,'')):isBytes(v)?{base64:b64(v)}:typeof v==='bigint'?String(v):v;
  const flat=v=>{const p=plain(v);return p===null?'':isBytes(v)?'[binary, '+v.length+' bytes]':typeof p==='object'?JSON.stringify(p):p;};
  window.ConvertAccess=async function(file,target){
    if(file.size>192*1024*1024)fail('This database is too large to convert here.');
    const bytes=new Uint8Array(await file.arrayBuffer());
    const magic=String.fromCharCode.apply(null,bytes.subarray(4,19));
    if(magic!=='Standard Jet DB'&&magic!=='Standard ACE DB')fail('This is not an Access database.');
    let db,names;
    try{db=window.MdbReaderLib(bytes);names=db.getTableNames();}
    catch(e){fail(/password|key|decrypt|encrypt/i.test(e.message)?'This database is password-protected, which is not supported.':'Could not read this database. It may be damaged or use an unsupported version.');}
    if(!names.length)fail('This database has no tables to convert.');
    const tables=[];let cells=0;
    for(const name of names){
      let cols,rows;
      try{const t=db.getTable(name);cols=t.getColumnNames();cells+=t.rowCount*cols.length;if(cells>3e6)fail('limit');rows=t.getData();}
      catch(e){fail(e.message==='limit'?'This database has too much data to convert here.':'Could not read the table "'+name+'". The database may be damaged.');}
      tables.push({name,cols,rows});
    }
    if(target==='json')return new Blob([JSON.stringify({tables:tables.map(t=>({name:t.name,columns:t.cols,rows:t.rows.map(r=>t.cols.map(c=>plain(r[c])))}))},null,1)],{type:'application/json'});
    const used=new Set();
    const unique=(base,max)=>{let n=base.slice(0,max),i=2;while(used.has(n.toLowerCase()))n=base.slice(0,max-String(i).length-1)+' '+i++;used.add(n.toLowerCase());return n;};
    if(target==='zip'){
      const zip=new window.JSZip(),cell=v=>{v=String(v);return /[",\r\n]/.test(v)?'"'+v.replace(/"/g,'""')+'"':v;};
      for(const t of tables)zip.file(unique(t.name.replace(/[\\\/:*?"<>|\x00-\x1f]/g,'_').replace(/^\.+/,'_')||'table',100)+'.csv',[t.cols.map(cell).join(','),...t.rows.map(r=>t.cols.map(c=>cell(flat(r[c]))).join(','))].join('\r\n')+'\r\n');
      return zip.generateAsync({type:'blob',compression:'DEFLATE'});
    }
    const X=window.XLSX,book=X.utils.book_new();
    for(const t of tables){
      if(t.rows.length>1048575||t.cols.length>16384)fail('A table is too big for a spreadsheet. Use ZIP for CSV files.');
      const aoa=[t.cols,...t.rows.map(r=>t.cols.map(c=>{let v=flat(r[c]);return typeof v==='string'&&v.length>32767?v.slice(0,32767):v;}))];
      X.utils.book_append_sheet(book,X.utils.aoa_to_sheet(aoa),unique(t.name.replace(/[\[\]:*?\/\\]/g,'_').replace(/^'|'$/g,'_')||'Sheet',31));
    }
    return new Blob([X.write(book,{type:'array',bookType:'xlsx'})],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});
  };
})();
