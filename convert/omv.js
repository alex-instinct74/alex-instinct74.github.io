// jamovi data files (.omv) to CSV or JSON. Category codes are written with their labels, as jamovi shows them.
(function(){
  const bad=m=>{throw new Error(m);};
  const q=x=>{if(x===null||x===undefined)return '';if(typeof x==='number')return String(x);let s=String(x);if(/^[=+\-@\t\r]/.test(s)&&Number.isNaN(Number(s)))s="'"+s;return /[",\r\n]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s;};
  window.ConvertOmv=async function(file,target){
    if(file.size>150*1024*1024)bad('This file is too large to convert here.');
    let zip;try{zip=await window.JSZip.loadAsync(await file.arrayBuffer());}catch(e){bad('This is not a jamovi data file, or it is damaged.');}
    const json=async n=>{const f=zip.file(n);if(!f)return null;try{return JSON.parse(await f.async('string'));}catch(e){bad('This jamovi file is damaged.');}};
    const meta=await json('metadata.json');
    if(!meta||!meta.dataSet||!Array.isArray(meta.dataSet.fields))bad('This is not a jamovi data file (no data description inside).');
    const xdata=await json('xdata.json')||{},rows=meta.dataSet.rowCount,fields=meta.dataSet.fields;
    if(!(rows>=0)||rows*Math.max(1,fields.length)>2e7)bad('This data set is too large to convert here.');
    const bin=zip.file('data.bin')?await zip.file('data.bin').async('uint8array'):new Uint8Array(0);
    const strings=zip.file('strings.bin')?await zip.file('strings.bin').async('uint8array'):null;
    const v=new DataView(bin.buffer,bin.byteOffset,bin.byteLength),utf=new TextDecoder();
    const MISSING=-2147483648;let at=0;const columns=[];
    for(const f of fields){
      const type=f.dataType||(f.type==='number'?'Decimal':f.type==='string'?'Text':'Integer'),dec=type==='Decimal',width=dec?8:4;
      if(at+width*rows>bin.length){if(f.columnType==='None')continue;bad('This jamovi file is cut off or damaged.');}
      const extra=xdata[f.name]||xdata[String(f.id)]||{},labels=new Map((extra.labels||f.labels||[]).map(l=>[l[0],l[1]]));
      const values=new Array(rows);
      for(let r=0;r<rows;r++,at+=width){
        if(dec){const x=v.getFloat64(at,true);values[r]=Number.isNaN(x)?null:Number.isFinite(x)?x:String(x);continue;}
        const x=v.getInt32(at,true);
        if(x===MISSING){values[r]=null;continue;}
        if(type==='Text'&&f.measureType==='ID'){
          if(!strings){values[r]=String(x);continue;}
          const end=strings.indexOf(0,x);if(x<0||x>=strings.length||end<0)bad('This jamovi file is damaged.');values[r]=utf.decode(strings.subarray(x,end));continue;
        }
        const label=labels.get(x);values[r]=label===undefined?x:type==='Integer'&&label===String(x)?x:label;
      }
      if(f.columnType!=='None')columns.push({name:f.name,description:f.description||undefined,data_type:type,measure_type:f.measureType||undefined,formula:f.formula||undefined,missing_value_rules:f.missingValues&&f.missingValues.length?f.missingValues:undefined,values});
    }
    if(!columns.length)bad('This jamovi file holds no data columns.');
    if(target==='json')return new Blob([JSON.stringify({rows,columns})+'\n'],{type:'application/json'});
    const out=[columns.map(c=>q(c.name)).join(',')+'\r\n'];
    for(let r=0;r<rows;r++)out.push(columns.map(c=>q(c.values[r])).join(',')+'\r\n');
    return new Blob(out,{type:'text/csv'});
  };
})();
