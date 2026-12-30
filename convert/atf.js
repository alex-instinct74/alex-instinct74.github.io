// Axon Text File (.atf) tables, as written by pCLAMP, GenePix and related software, to CSV or JSON.
(function(){
  const bad=m=>{throw new Error(m);};
  const NUM=/^\s*([+-]?(\d+(\.\d*)?|\.\d+)([eE][+-]?\d+)?|[+-]?(inf|nan))\s*$/i;
  function parse(text){
    const lines=text.split(/\r\n|\n|\r/);
    if(!/^\s*ATF[\t ,]+[\d.]+/.test(lines[0]||''))bad('This is not an Axon Text File (.atf).');
    const m=/^\s*(\d+)[\t ,]+(\d+)/.exec(lines[1]||'');if(!m)bad('This file is missing its ATF size line.');
    const count=+m[1],width=+m[2];if(lines.length<count+3)bad('This file is cut off before its column titles.');
    const unquote=s=>{s=s.trim();return s.length>1&&s[0]==='"'&&s[s.length-1]==='"'?s.slice(1,-1).replace(/""/g,'"'):s;};
    const sep=(lines[count+2]||'').includes('\t')?'\t':',';
    const split=line=>{const out=[];let cell='',quoted=false;for(const ch of line){if(ch==='"'){quoted=!quoted;cell+=ch;}else if(ch===sep&&!quoted){out.push(unquote(cell));cell='';}else cell+=ch;}out.push(unquote(cell));return out;};
    const records=lines.slice(2,2+count).map(unquote);
    const columns=split(lines[count+2]);
    while(columns.length>width&&columns[columns.length-1]==='')columns.pop();
    if(columns.length!==width)bad('The column titles do not match the column count in this file.');
    const rows=[];
    for(let i=count+3;i<lines.length;i++){
      if(!lines[i].trim())continue;
      const row=split(lines[i]);while(row.length>width&&row[row.length-1]==='')row.pop();
      if(row.length>width)bad('Line '+(i+1)+' has more values than there are columns.');
      while(row.length<width)row.push('');
      rows.push(row);
    }
    return {records,columns,rows};
  }
  const q=x=>{let s=x;if(/^[=+\-@\t\r]/.test(s)&&!NUM.test(s))s="'"+s;return /[",\r\n]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s;};
  window.ConvertAtf=async function(file,target){
    if(file.size>100*1024*1024)bad('This file is too large to convert here.');
    const bytes=new Uint8Array(await file.arrayBuffer());
    let text;try{text=new TextDecoder('utf-8',{fatal:true}).decode(bytes);}catch(e){text=new TextDecoder('windows-1252').decode(bytes);}
    const d=parse(text);
    if(target==='json'){
      const val=c=>c===''?null:NUM.test(c)&&Number.isFinite(Number(c))?Number(c):c;
      return new Blob([JSON.stringify({records:d.records,columns:d.columns,rows:d.rows.map(r=>r.map(val))})+'\n'],{type:'application/json'});
    }
    const out=[d.columns.map(q).join(',')+'\r\n'];
    for(const r of d.rows)out.push(r.map(q).join(',')+'\r\n');
    return new Blob(out,{type:'text/csv'});
  };
})();
