// GraphPad Prism XML data tables (.pzfx) to XLSX, CSV or JSON
(function(){
  const bad=m=>{throw Error(m||'This is not a readable GraphPad Prism .pzfx file.');};
  const kids=(el,name)=>Array.from(el.children).filter(c=>c.localName===name);
  const label=el=>el?el.textContent.replace(/\s+/g,' ').trim():'';
  // what each sub-column holds, by the table's Y format
  const ROLES={SD:['mean','SD'],SDN:['mean','SD','N'],SE:['mean','SEM'],SEN:['mean','SEM','N'],CV:['mean','%CV'],CVN:['mean','%CV','N'],'low-high':['mean','+error','-error'],'upper-lower-limits':['mean','upper limit','lower limit']};
  function read(text){
    const doc=new DOMParser().parseFromString(text,'application/xml');
    if(doc.getElementsByTagName('parsererror').length||!doc.documentElement||doc.documentElement.localName!=='GraphPadPrismFile')bad();
    const found=Array.from(doc.documentElement.children).filter(c=>c.localName==='Table'||c.localName==='HugeTable');
    if(!found.length)bad('No data tables were found in this Prism file.');
    let cells=0;
    return found.map((t,index)=>{
      const xf=t.getAttribute('XFormat')||'',yf=t.getAttribute('YFormat')||'',columns=[];
      const add=(col,kind,fallback,roles)=>{
        const title=label(kids(col,'Title')[0])||fallback,subs=kids(col,'Subcolumn');
        subs.forEach((s,i)=>{
          const values=kids(s,'d').map(d=>({text:d.textContent.trim(),excluded:d.getAttribute('Excluded')==='1'}));
          cells+=values.length;if(cells>1500000)bad('These tables are too large to convert here.');
          const suffix=roles&&roles[i]?' '+roles[i]:subs.length>1?' '+(i+1):'';
          columns.push({name:title+suffix,kind,values});
        });
      };
      const titles=kids(t,'RowTitlesColumn')[0];
      if(titles&&Array.from(titles.getElementsByTagName('d')).some(d=>d.textContent.trim()))add(titles,'row_title','Row title');
      const x=kids(t,'XColumn')[0],dates=kids(t,'XAdvancedColumn')[0];
      if(xf!=='none'){
        // date tables keep the typed dates in XAdvancedColumn and elapsed time in XColumn
        if(xf==='date'&&dates)add(dates,'x','Date');
        if(x&&x.getElementsByTagName('d').length){add(x,'x','X',xf==='error'?['value','error']:null);if(xf==='date'&&dates){const last=columns[columns.length-1];if(columns.some(c=>c!==last&&c.name===last.name))last.name+=' (elapsed)';}}
      }
      let n=0;for(const y of kids(t,'YColumn'))add(y,'y','Y'+(++n),ROLES[yf]);
      const rows=columns.reduce((m,c)=>Math.max(m,c.values.length),0);
      // Prism pads tables with empty rows at the end
      let used=rows;while(used>0&&columns.every(c=>!(c.values[used-1]&&c.values[used-1].text)))used--;
      return {name:label(kids(t,'Title')[0])||'Table '+(index+1),type:t.getAttribute('TableType')||'',x_format:xf,y_format:yf,columns,rows:used};
    });
  }
  const NUM=/^[+-]?(\d+(\.\d*)?|\.\d+)([eE][+-]?\d+)?$/,COMMA=/^[+-]?\d+,\d+$/;
  // a value excluded in Prism stays in the output, marked with an asterisk as Prism shows it
  function cell(column,i){
    const v=column.values[i];if(!v||!v.text)return null;
    let s=v.text;
    if(column.kind!=='row_title'){
      if(COMMA.test(s))s=s.replace(',','.');
      if(NUM.test(s)&&!v.excluded){const n=Number(s);if(Number.isFinite(n)&&!/^[+-]?0\d/.test(s))return n;}
    }
    if(!v.excluded)return s;
    return (column.kind!=='row_title'&&NUM.test(s)?String(Number(s)):s)+'*';
  }
  const grid=t=>[t.columns.map(c=>c.name),...Array.from({length:t.rows},(_,i)=>t.columns.map(c=>cell(c,i)))];
  window.ConvertPzfx=async function(file,target){
    if(file.size>60*1024*1024)bad('This file is too large to convert here.');
    const bytes=new Uint8Array(await file.arrayBuffer());
    const enc=bytes[0]===0xff&&bytes[1]===0xfe?'utf-16le':bytes[0]===0xfe&&bytes[1]===0xff?'utf-16be':(/encoding=["'](windows-1252|iso-8859-1)["']/i.exec(new TextDecoder('latin1').decode(bytes.subarray(0,200)))||[])[1]||'utf-8';
    const tables=read(new TextDecoder(enc).decode(bytes));
    if(target==='json')return new Blob([JSON.stringify({tables:tables.map(t=>{const [header,...rows]=grid(t);return {name:t.name,type:t.type,x_format:t.x_format,y_format:t.y_format,columns:header,rows};})})+'\n'],{type:'application/json'});
    if(target==='csv'){
      const full=tables.filter(t=>t.rows);
      if(full.length>1)bad('This file has '+full.length+' data tables. Choose XLSX to get one sheet per table.');
      const t=full[0]||tables[0];
      const q=v=>{if(v===null)return '';if(typeof v==='number')return String(v);let s=v;if(/^[=+\-@\t\r]/.test(s)&&!/^-?[\d.]+\*?$/.test(s))s="'"+s;return /[",\r\n]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s;};
      return new Blob([grid(t).map(r=>r.map(q).join(',')).join('\r\n')+'\r\n'],{type:'text/csv'});
    }
    const wb=window.XLSX.utils.book_new(),used=new Set();
    for(const t of tables){
      const base=t.name.replace(/[\[\]:*?\/\\]/g,' ').replace(/^'+|'+$/g,'').trim().slice(0,31)||'Table';
      let name=base;for(let n=2;used.has(name.toLowerCase())||name.toLowerCase()==='history';n++)name=base.slice(0,31-String(n).length-1)+' '+n;
      used.add(name.toLowerCase());
      window.XLSX.utils.book_append_sheet(wb,window.XLSX.utils.aoa_to_sheet(grid(t)),name);
    }
    return new Blob([window.XLSX.write(wb,{bookType:'xlsx',type:'array'})],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});
  };
})();
