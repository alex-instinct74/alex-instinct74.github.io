// Primavera P6 exports (.xer) to Excel, one CSV per table (ZIP) or JSON, on device
(function(){
  const fail=m=>{throw Error(m);};
  function parse(text){
    if(!/^ERMHDR\t/.test(text))fail('This is not a Primavera P6 .xer export.');
    const lines=text.split(/\r?\n/),header=lines[0].split('\t').slice(1),tables=[];let table=null,row=null,cells=0;
    for(let i=1;i<lines.length;i++){
      const line=lines[i],tag=line.slice(0,2);
      if(tag==='%T'){table={name:line.split('\t')[1]||'TABLE'+(tables.length+1),fields:[],rows:[]};tables.push(table);row=null;}
      else if(tag==='%F'&&table){table.fields=line.split('\t').slice(1);row=null;}
      else if(tag==='%R'&&table&&table.fields.length){
        row=line.split('\t').slice(1);
        if(row.length>table.fields.length&&row.slice(table.fields.length).some(v=>v!==''))fail('A row in table '+table.name+' has more values than columns, so the file looks damaged.');
        while(row.length<table.fields.length)row.push('');row.length=table.fields.length;table.rows.push(row);
        cells+=row.length;if(cells>5e6)fail('This schedule is too large to convert here.');
      }
      else if(tag==='%E'){break;}
      else if(row&&line!=='')row[row.length-1]+='\n'+line; // a value that runs onto the next line
    }
    if(!tables.length)fail('No schedule tables were found in this file.');
    return {header,tables};
  }
  window.ConvertXer=async function(file,target){
    if(file.size>100*1024*1024)fail('This file is too large to convert here.');
    const bytes=new Uint8Array(await file.arrayBuffer());let text;
    try{text=new TextDecoder('utf-8',{fatal:true}).decode(bytes);}catch(e){text=new TextDecoder('windows-1252').decode(bytes);}
    const doc=parse(text.replace(/^\ufeff/,''));
    if(target==='json')return new Blob([JSON.stringify(doc,null,1)+'\n'],{type:'application/json'});
    const used=new Set(),unique=(n,max)=>{const base=n.replace(/[^\w-]+/g,'_').slice(0,max)||'table';let s=base,i=1;while(used.has(s.toLowerCase()))s=base.slice(0,max-4)+'_'+(++i);used.add(s.toLowerCase());return s;};
    if(target==='zip'){
      const zip=new window.JSZip();
      const cell=v=>{if(/^[=+\-@]/.test(v)&&isNaN(v))v="'"+v;return /[",\r\n]/.test(v)?'"'+v.replace(/"/g,'""')+'"':v;};
      for(const t of doc.tables)zip.file(unique(t.name,60)+'.csv','\ufeff'+[t.fields,...t.rows].map(r=>r.map(cell).join(',')+'\r\n').join(''));
      return zip.generateAsync({type:'blob',compression:'DEFLATE'});
    }
    const X=window.XLSX,book=X.utils.book_new();
    for(const t of doc.tables){
      if(t.rows.length>1048575||t.fields.length>16384||t.rows.some(r=>r.some(v=>v.length>32767)))fail('Table '+t.name+' is too big for an Excel sheet. Choose ZIP to get CSV files instead.');
      X.utils.book_append_sheet(book,X.utils.aoa_to_sheet([t.fields,...t.rows]),unique(t.name,31));
    }
    return new Blob([X.write(book,{type:'array',bookType:'xlsx',compression:true})],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});
  };
})();
