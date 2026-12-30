// LabVIEW Measurement (.lvm) text files to CSV or JSON. Values are copied as written; only the decimal comma becomes a point.
(function(){
  const bad=m=>{throw new Error(m);};
  const NUM=/^\s*([+-]?(\d+([.,]\d*)?|[.,]\d+)([eE][+-]?\d+)?|[+-]?(inf|nan))\s*$/i;
  function parse(text){
    const lines=text.split(/\r\n|\n|\r/);
    if(!/^LabVIEW Measurement/.test(lines[0]||''))bad('This is not a LabVIEW measurement (.lvm) file.');
    let sep='\t',dec='.',at=0;const header={},segments=[];let seg=null,columns=null;
    const trim=c=>{while(c.length&&c[c.length-1]==='')c.pop();return c;};
    function fileHeader(into){
      for(at++;at<lines.length&&!lines[at].startsWith('***End_of_Header***');at++){
        const line=lines[at];if(!line.trim())continue;
        const m=/^([^\t,]+)([\t,])(.*)$/.exec(line);if(!m)continue;
        const value=trim(m[3].split(m[2])).join(m[2]);into[m[1]]=value;
        if(m[1]==='Separator')sep=/comma/i.test(value)?',':'\t';
        if(m[1]==='Decimal_Separator')dec=value===','?',':'.';
      }
      if(at>=lines.length)bad('This measurement file has no end of header. It may be cut off.');
      at++;
    }
    // A block header is a run of named lines that reaches ***End_of_Header*** before any line of numbers.
    function headerEnd(from){
      for(let i=from;i<lines.length;i++){
        if(lines[i].startsWith('***End_of_Header***'))return i;
        const first=lines[i].split(sep)[0];
        if(i>from&&(NUM.test(first)||(first===''&&lines[i].split(sep).some(c=>NUM.test(c)))))return -1;
        if(/^X_Value$/.test(first)||/^LabVIEW Measurement/.test(first))return -1;
      }
      return -1;
    }
    fileHeader(header);
    let pending={};
    while(at<lines.length){
      const line=lines[at];
      if(!line.trim()){at++;continue;}
      if(/^LabVIEW Measurement/.test(line)){const h={};fileHeader(h);pending={file_header:h};seg=null;columns=null;continue;}
      const cells=line.split(sep),first=cells[0];
      const end=first!==''&&!NUM.test(first)&&first!=='X_Value'?headerEnd(at):-1;
      if(end>=0){
        const info=pending;pending={};
        for(;at<end;at++){const c=trim(lines[at].split(sep));if(!c.length||/^\*\*\*/.test(c[0]))continue;const k=c.shift()||'Note';const v=c.length===1?c[0]:c;if(k in info)info[k]=[].concat(info[k],v);else info[k]=v;}
        at=end+1;seg={header:info,columns:null,rows:[]};segments.push(seg);
        continue;
      }
      if(first==='X_Value'){
        columns=trim(cells.slice());
        if(!seg||seg.columns){seg={header:pending,columns:null,rows:[]};pending={};segments.push(seg);}
        seg.columns=columns.slice();at++;continue;
      }
      if(!seg){seg={header:pending,columns:null,rows:[]};pending={};segments.push(seg);}
      if(!seg.columns)seg.columns=columns?columns.slice():[];
      const row=trim(cells.slice());
      if(dec===',')for(let i=0;i<row.length;i++)if(NUM.test(row[i]))row[i]=row[i].replace(',','.');
      while(seg.columns.length<row.length)seg.columns.push('Column '+(seg.columns.length+1));
      seg.rows.push(row);at++;
    }
    const full=segments.filter(s=>s.rows.length);
    if(!full.length)bad('This measurement file holds no data rows.');
    return {header,segments:full};
  }
  const q=x=>{let s=x===undefined?'':String(x);if(/^[=+\-@\t\r]/.test(s)&&!NUM.test(s))s="'"+s;return /[",\r\n]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s;};
  window.ConvertLvm=async function(file,target){
    if(file.size>100*1024*1024)bad('This file is too large to convert here.');
    const bytes=new Uint8Array(await file.arrayBuffer());
    let text;try{text=new TextDecoder('utf-8',{fatal:true}).decode(bytes);}catch(e){text=new TextDecoder('windows-1252').decode(bytes);}
    const d=parse(text);
    if(target==='json'){
      const val=c=>c===''||c===undefined?null:NUM.test(c)&&Number.isFinite(Number(c))?Number(c):c;
      return new Blob([JSON.stringify({header:d.header,segments:d.segments.map(s=>({header:s.header,columns:s.columns,rows:s.rows.map(r=>s.columns.map((_,i)=>val(r[i])))}))})+'\n'],{type:'application/json'});
    }
    const base=file.name.replace(/\.[^.]+$/,'');
    const files=d.segments.map((s,n)=>{
      const out=[s.columns.map(q).join(',')+'\r\n'];
      for(const r of s.rows)out.push(s.columns.map((_,i)=>q(r[i])).join(',')+'\r\n');
      return {name:base+(d.segments.length>1?'-segment'+(n+1):'')+'.csv',blob:new Blob(out,{type:'text/csv'})};
    });
    return files.length===1?files[0].blob:{multi:files};
  };
})();
