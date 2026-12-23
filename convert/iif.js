// QuickBooks interchange files (.iif), read on this device
(function(){
  const LIMIT=20*1024*1024;
  const bad=m=>{throw Error(m);};
  const cell=v=>{v=String(v??'');if(/^[=+\-@\t\r]/.test(v)&&!/^[+-]?[\d,]*\.?\d+$/.test(v))v="'"+v;return /[",\r\n]/.test(v)?'"'+v.replace(/"/g,'""')+'"':v;};
  // tab-separated, with the spreadsheet habit of quoting fields that hold commas or quotes
  function table(s){
    const rows=[];let row=[],v='',i=0;const n=s.length;
    while(i<n){
      const c=s[i];
      if(c==='"'&&v===''){
        let j=i+1,q='';
        for(;j<n&&s[j]!=='\n'&&s[j]!=='\r';j++){if(s[j]==='"'){if(s[j+1]==='"'){q+='"';j++;continue;}break;}q+=s[j];}
        if(s[j]==='"'&&(j+1>=n||'\t\r\n'.includes(s[j+1]))){v=q;i=j+1;continue;}
      }
      if(c==='\t'){row.push(v);v='';i++;}
      else if(c==='\r'||c==='\n'){row.push(v);rows.push(row);row=[];v='';i+=c==='\r'&&s[i+1]==='\n'?2:1;}
      else{v+=c;i++;}
    }
    if(v!==''||row.length){row.push(v);rows.push(row);}
    return rows;
  }
  function parse(s){
    const layouts=new Map(),records=[],seen=[];let transaction=0,open=false;
    const rows=table(s);
    for(let i=0;i<rows.length;i++){
      const r=rows[i],key=(r[0]||'').trim();
      if(r.every(x=>!x.trim()))continue;
      if(key[0]==='!'){
        const names=r.slice(1).map(x=>x.trim());while(names.length&&!names[names.length-1])names.pop();
        layouts.set(key.slice(1).toUpperCase(),names);continue;
      }
      const type=key.toUpperCase();
      if(type==='ENDTRNS'){if(!open)bad('Line '+(i+1)+' ends a transaction that never started.');open=false;continue;}
      const names=layouts.get(type);
      if(!names)bad('Line '+(i+1)+' has no matching "!'+type.slice(0,12)+'" header, so this is not a readable IIF file.');
      if(r.slice(names.length+1).some(x=>x.trim()))bad('Line '+(i+1)+' has more values than its header names.');
      const fields={};names.forEach((n,k)=>{if(n)fields[n]=r[k+1]??'';});
      if(type==='TRNS'){if(open)bad('A transaction before line '+(i+1)+' is missing ENDTRNS.');transaction++;open=true;}
      else if(type==='SPL'&&!open)bad('Line '+(i+1)+' is a split line outside a transaction.');
      records.push({record:type,...(type==='TRNS'||type==='SPL'?{transaction}:{}),fields});
      for(const n of names)if(n&&!seen.includes(n))seen.push(n);
      if(records.length>200000)bad('This file has too many records to read here.');
    }
    if(open)bad('The last transaction is missing ENDTRNS; the file may be cut off.');
    if(!records.length)bad('No records were found in this IIF file.');
    return {records,columns:seen};
  }
  window.ConvertIif=async function(file,target){
    if(file.size>LIMIT)bad('This file is too large to read here.');
    const b=new Uint8Array(await file.arrayBuffer());
    if(b.includes(0))bad('This is not a text file.');
    let s;try{s=new TextDecoder('utf-8',{fatal:true}).decode(b);}catch(e){s=new TextDecoder('windows-1252').decode(b);}
    const d=parse(s.replace(/^\uFEFF/,''));
    if(target==='json')return new Blob([JSON.stringify({records:d.records},null,1)],{type:'application/json'});
    const extra=k=>k==='record'||k==='transaction'?'field_'+k:k;
    const rows=[['record','transaction',...d.columns.map(extra)],...d.records.map(r=>[r.record,r.transaction??'',...d.columns.map(c=>Object.hasOwn(r.fields,c)?r.fields[c]:'')])];
    return new Blob([rows.map(r=>r.map(cell).join(',')).join('\r\n')+'\r\n'],{type:'text/csv'});
  };
})();
