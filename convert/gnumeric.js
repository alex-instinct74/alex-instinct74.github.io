/* Gnumeric workbook reader. Stored values are exported; formulas are kept as text and never calculated. */
(()=>{
  'use strict';
  const LIMIT=20*1024*1024, XML_MAX=80*1024*1024, CELLS=400000, GRID=4e6, TEXT=60*1024*1024;
  const colNum=s=>{let n=0;for(const c of s)n=n*26+c.charCodeAt(0)-64;return n-1;};
  const colName=n=>{let s='';for(n++;n;n=Math.floor((n-1)/26))s=String.fromCharCode(65+(n-1)%26)+s;return s;};
  // Shared formulas are stored once; move their relative A1 references to each later cell.
  function shift(f,dr,dc){
    return f.split(/("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*')/).map((p,i)=>i%2?p:p.replace(/(?<![A-Za-z0-9_.])(\$?)([A-Z]{1,3})(\$?)(\d{1,7})(?![A-Za-z0-9_(!])/g,(all,ac,c,ar,r)=>{
      const col=ac?colNum(c):colNum(c)+dc, row=ar?+r:+r+dr;
      return col<0||row<1?'#REF!':ac+colName(col)+ar+row;
    })).join('');
  }
  const bare=f=>f.replace(/"[^"]*"|\[[^\]]*\]|\\.|_.|\*./g,'');
  const isDate=f=>{if(!f||/^general$/i.test(f))return false;const s=bare(f.split(';')[0]);return /[yd]/i.test(s)||/h.*:|:.*s|mmm/i.test(s);};
  function iso(v){
    if(!(v>=1&&v<2958466))return null;
    // Spreadsheet serial days: day 60 is the fictitious 1900-02-29.
    const ms=Math.round((v-(v<60?25568:25569))*86400)*1000, t=new Date(ms).toISOString();
    return v%1===0?t.slice(0,10):t.slice(0,19).replace('T',' ');
  }
  const kids=(e,n)=>e?[...e.children].filter(c=>c.localName===n):[];
  async function unpack(file){
    if(!file.size||file.size>LIMIT)throw Error('Gnumeric workbooks are limited to 20 MB.');
    const head=new Uint8Array(await file.slice(0,2).arrayBuffer());
    const gz=head[0]===31&&head[1]===139;
    const reader=(gz?file.stream().pipeThrough(new DecompressionStream('gzip')):file.stream()).getReader();
    const parts=[];let n=0;
    try{for(;;){const {done,value}=await reader.read();if(done)break;n+=value.length;if(n>XML_MAX){reader.cancel();throw Error('big');}parts.push(value);}}
    catch(e){throw Error(e.message==='big'?'This workbook expands past the 80 MB limit.':'This Gnumeric file is damaged and cannot be unpacked.');}
    return new Blob(parts).text();
  }
  function read(xml){
    if(/<!DOCTYPE\b|<!ENTITY\b/i.test(xml.slice(0,4096)))throw Error('Custom XML declarations are not supported.');
    const root=new DOMParser().parseFromString(xml,'application/xml').documentElement;
    if(root.localName!=='Workbook'||!/gnumeric/i.test(root.namespaceURI||''))throw Error('Not a readable Gnumeric workbook.');
    let total=0;
    return kids(kids(root,'Sheets')[0],'Sheet').map(sh=>{
      const styles=kids(kids(sh,'Styles')[0],'StyleRegion').map(r=>({r0:+r.getAttribute('startRow'),r1:+r.getAttribute('endRow'),c0:+r.getAttribute('startCol'),c1:+r.getAttribute('endCol'),f:kids(r,'Style')[0]?.getAttribute('Format')||''})).filter(s=>isDate(s.f));
      const shared=new Map(), cells=[];
      for(const c of kids(kids(sh,'Cells')[0],'Cell')){
        if(++total>CELLS)throw Error('Gnumeric tables are limited to 400,000 cells.');
        const r=+c.getAttribute('Row'), col=+c.getAttribute('Col'), type=+c.getAttribute('ValueType')||0, id=c.getAttribute('ExprID');
        if(!Number.isInteger(r)||!Number.isInteger(col)||r<0||col<0||r>=1048576||col>=16384)throw Error('A cell position is out of range.');
        const s=c.textContent;let v=s,date=null;
        if(type===20)v=/^true$/i.test(s);
        else if(type===30||type===40){
          const num=Number(s);
          if(s.trim()&&Number.isFinite(num)){
            v=num;
            const f=c.getAttribute('ValueFormat')||styles.find(x=>r>=x.r0&&r<=x.r1&&col>=x.c0&&col<=x.c1)?.f;
            if(isDate(f))date=iso(num);
          }
        }else if(!type&&id){
          if(s)shared.set(id,{s,r,col});
          else{const o=shared.get(id);v=o?shift(o.s,r-o.r,col-o.col):'';}
        }
        cells.push({r,c:col,v,date});
      }
      return {name:kids(sh,'Name')[0]?.textContent||'Sheet',cells};
    });
  }
  function grid(sheet){
    let h=0,w=0;for(const c of sheet.cells){h=Math.max(h,c.r+1);w=Math.max(w,c.c+1);}
    if(h*w>GRID)throw Error('A sheet spans too large a range to convert.');
    const g=Array.from({length:h},()=>new Array(w).fill(null));
    for(const c of sheet.cells)if(c.v!=='')g[c.r][c.c]=c;
    return g;
  }
  window.ConvertGnumeric=async function(file,target){
    const sheets=read(await unpack(file)).filter(s=>s.cells.some(c=>c.v!==''));
    if(!sheets.length)throw Error('This workbook has no cell values.');
    const value=c=>c===null?null:c.date??c.v;
    if(target==='xlsx'){
      const X=window.XLSX,wb=X.utils.book_new(),used=new Set();
      for(const s of sheets){
        const ws=X.utils.aoa_to_sheet(grid(s).map(row=>row.map(c=>c===null?null:c.v)),{sheetStubs:false});
        for(const c of s.cells)if(c.date){const x=ws[X.utils.encode_cell(c)];if(x)x.z=c.date.length>10?'yyyy-mm-dd hh:mm:ss':'yyyy-mm-dd';}
        let base=s.name.replace(/[\\\/?*\[\]:]/g,'_').slice(0,31)||'Sheet',name=base,i=2;
        while(used.has(name.toLowerCase()))name=base.slice(0,27)+' '+i++;
        used.add(name.toLowerCase());X.utils.book_append_sheet(wb,ws,name);
      }
      return new Blob([X.write(wb,{bookType:'xlsx',type:'array'})],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});
    }
    if(target==='json'){
      const out=JSON.stringify({sheets:sheets.map(s=>({name:s.name,rows:grid(s).map(r=>r.map(value))}))});
      if(out.length>TEXT)throw Error('The output would be too large.');
      return new Blob([out,'\n'],{type:'application/json'});
    }
    const sep=target==='tsv'?'\t':',';
    const q=v=>{if(v===null)return '';const s=typeof v==='boolean'?String(v).toUpperCase():String(v);return s.includes(sep)||/["\r\n]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s;};
    const out=grid(sheets[0]).map(r=>r.map(c=>q(value(c))).join(sep)+'\r\n').join('');
    if(out.length>TEXT)throw Error('The output would be too large.');
    return new Blob([out],{type:target==='tsv'?'text/tab-separated-values':'text/csv'});
  };
})();
