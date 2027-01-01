// logfmt (.logfmt) and Labeled Tab-separated Values (.ltsv) logs to CSV or JSON
(function(){
  const bad=m=>{throw Error(m);};
  function ltsv(line,n){
    return line.split('\t').filter(f=>f!=='').map(f=>{
      const c=f.indexOf(':');if(c<1)bad('Line '+n+' is not LTSV (every field needs "label:value").');
      return [f.slice(0,c),f.slice(c+1)];
    });
  }
  function logfmt(line,n){
    const out=[];let i=0;const fail=()=>bad('Line '+n+' is not valid logfmt.');
    while(i<line.length){
      if(line[i]<=' '){i++;continue;}
      let k=i;while(i<line.length&&line[i]>' '&&line[i]!=='='&&line[i]!=='"')i++;
      const key=line.slice(k,i);if(!key||line[i]==='"')fail();
      if(line[i]!=='='){out.push([key,true]);continue;}
      i++;
      if(line[i]==='"'){
        let j=i+1;while(j<line.length&&line[j]!=='"')j+=line[j]==='\\'?2:1;
        if(j>=line.length)fail();
        const v=line.slice(i+1,j).replace(/\\(u[0-9a-fA-F]{4}|[\s\S])/g,(x,c)=>c.length>1?String.fromCharCode(parseInt(c.slice(1),16)):({n:'\n',t:'\t',r:'\r'}[c]??c));
        out.push([key,v]);i=j+1;
        if(i<line.length&&line[i]>' ')fail();
      }else{
        let v=i;while(i<line.length&&line[i]>' ')i++;
        out.push([key,line.slice(v,i)]);
      }
    }
    return out;
  }
  window.ConvertKeyValueLogs=async function(file,target){
    if(file.size>50*1024*1024)bad('This log is too large (50 MB limit).');
    const bytes=new Uint8Array(await file.arrayBuffer());
    if(bytes.subarray(0,4096).includes(0))bad('This is not a text log.');
    const isLtsv=/\.ltsv$/i.test(file.name),lines=new TextDecoder().decode(bytes).replace(/^\uFEFF/,'').split(/\r\n?|\n/);
    const rows=[];
    for(let n=0;n<lines.length;n++){
      if(!lines[n].trim())continue;
      rows.push((isLtsv?ltsv:logfmt)(lines[n],n+1));
      if(rows.length>500000)bad('This log has too many lines to convert here.');
    }
    if(!rows.length||rows.every(r=>!r.length))bad('No fields were found.');
    // a log of bare words only is ordinary text, not logfmt
    if(!isLtsv&&rows.every(r=>r.every(f=>f[1]===true)))bad('No key=value pairs were found, so this does not look like logfmt.');
    if(target==='json'){
      const out=rows.map(r=>{const m=new Map();for(const [k,v] of r)m.set(k,m.has(k)?[].concat(m.get(k),v):v);return Object.fromEntries(m);});
      return new Blob([JSON.stringify(out,null,2)],{type:'application/json'});
    }
    const keys=new Set();for(const r of rows)for(const [k] of r)keys.add(k);
    const all=Array.from(keys);
    if(all.length>500||all.length*rows.length>5e6)bad('This log has too many different keys for a table. Try JSON instead.');
    const cell=v=>{let c=String(v);if(/^[=+\-@\t\r]/.test(c)&&!/^(-|-?\d+(\.\d+)?)$/.test(c))c="'"+c;return /[",\r\n]/.test(c)?'"'+c.replace(/"/g,'""')+'"':c;};
    const table=[all,...rows.map(r=>{const m=new Map();for(const [k,v] of r)m.set(k,m.has(k)?m.get(k)+'; '+v:String(v));return all.map(k=>m.get(k)??'');})];
    return new Blob([table.map(r=>r.map(cell).join(',')).join('\r\n')+'\r\n'],{type:'text/csv'});
  };
})();
