// Genome annotation tables (.gff, .gff3, .gtf, .bed), read on this device
(function(){
  const LIMIT=40*1024*1024;
  const bad=m=>{throw Error(m);};
  // a lone strand sign or a plain number is not a formula
  const cell=v=>{v=String(v??'');if(/^[=+\-@\t\r]/.test(v)&&!/^([+-]|-?\d+(\.\d+)?([eE][+-]?\d+)?)$/.test(v))v="'"+v;return /[",\r\n]/.test(v)?'"'+v.replace(/"/g,'""')+'"':v;};
  const GFF=['seqid','source','type','start','end','score','strand','phase'];
  const BED=['chrom','chromStart','chromEnd','name','score','strand','thickStart','thickEnd','itemRgb','blockCount','blockSizes','blockStarts'];
  const unpct=s=>{try{return decodeURIComponent(s);}catch(e){return s;}};
  function attributes(s,gtf){
    const a=new Map();
    const add=(k,v)=>a.has(k)?a.get(k).push(v):a.set(k,[v]);
    if(s==='.'||!s)return a;
    if(gtf){for(const m of s.matchAll(/\s*([^\s;=]+)[ =]+(?:"([^"]*)"|([^;]*))\s*(;|$)/g))add(m[1],m[2]??m[3].trim());}
    else for(const part of s.split(';')){if(!part.trim())continue;const e=part.indexOf('=');if(e<0){add(unpct(part.trim()),'');continue;}
      const k=unpct(part.slice(0,e).trim());for(const v of part.slice(e+1).split(','))add(k,unpct(v));}
    return a;
  }
  window.ConvertGenome=async function(file,ext,target){
    if(file.size>LIMIT)bad('This file is too large to read here.');
    const b=new Uint8Array(await file.arrayBuffer());
    if(b[0]===31&&b[1]===139)bad('This file is gzip-compressed. Unpack it first.');
    if(b.subarray(0,65536).includes(0))bad('This is not a text file.');
    const lines=new TextDecoder().decode(b).split(/\r\n|\r|\n/);
    const rows=[];
    for(let i=0;i<lines.length;i++){
      const l=lines[i];
      if(ext!=='bed'&&(l.startsWith('##FASTA')||l[0]==='>'))break;
      if(!l.trim()||l[0]==='#')continue;
      const wrong=()=>bad('Line '+(i+1)+' is not a valid '+ext.toUpperCase()+' record.');
      if(ext==='bed'){
        if(/^(track|browser)(\s|$)/.test(l))continue;
        const f=l.includes('\t')?l.split('\t'):l.trim().split(/\s+/);
        if(f.length<3||!/^\d+$/.test(f[1])||!/^\d+$/.test(f[2])||+f[2]<+f[1])wrong();
        rows.push(f);
      }else{
        const f=l.split('\t');
        if(f.length<8||f.length>9&&f.slice(9).some(x=>x.trim()&&x[0]!=='#')||!/^(\d+|\.)$/.test(f[3])||!/^(\d+|\.)$/.test(f[4]))wrong();
        rows.push(f.slice(0,9));
      }
      if(rows.length>500000)bad('This file has too many records to read here.');
    }
    if(!rows.length)bad('No records were found in this file.');
    let cols,recs;
    if(ext==='bed'){
      const width=rows.reduce((m,r)=>Math.max(m,r.length),0);
      cols=Array.from({length:width},(_,i)=>BED[i]||'column'+(i+1));
      recs=rows.map(r=>Object.fromEntries(r.map((v,i)=>[cols[i],v])));
      if(target==='json')return new Blob([JSON.stringify({records:recs},null,1)],{type:'application/json'});
    }else{
      // GTF writes key "value"; pairs. Some .gff files do too, so look at the line itself.
      recs=rows.map(r=>{const s=r[8]||'';return {...Object.fromEntries(GFF.map((k,i)=>[k,r[i]])),attributes:s,parsed:attributes(s,ext==='gtf'||/^\s*[^\s=;]+\s+"/.test(s))};});
      if(target==='json')return new Blob([JSON.stringify({records:recs.map(r=>({...r,attributes:Object.fromEntries([...r.parsed].map(([k,v])=>[k,v.length>1?v:v[0]])),parsed:undefined}))},null,1)],{type:'application/json'});
      const keys=new Set();for(const r of recs)for(const k of r.parsed.keys())keys.add(k);
      const extra=keys.size<=60?[...keys]:[];
      cols=[...GFF,...extra.map(k=>GFF.includes(k)||k==='attributes'?'attr_'+k:k),'attributes'];
      recs=recs.map(r=>Object.fromEntries([...GFF.map(k=>[k,r[k]]),...extra.map(k=>[GFF.includes(k)||k==='attributes'?'attr_'+k:k,(r.parsed.get(k)||[]).join(',')]),['attributes',r.attributes]]));
    }
    return new Blob([[cols,...recs.map(r=>cols.map(c=>r[c]))].map(r=>r.map(cell).join(',')).join('\r\n')+'\r\n'],{type:'text/csv'});
  };
})();
