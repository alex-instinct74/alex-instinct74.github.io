// Sequence alignments (.sam) to a table, read on this device
(function(){
  const LIMIT=40*1024*1024;
  const bad=m=>{throw Error(m);};
  const cell=v=>{v=String(v??'');if(/^[=+\-@\t\r]/.test(v)&&!/^-?\d+$/.test(v))v="'"+v;return /[",\r\n]/.test(v)?'"'+v.replace(/"/g,'""')+'"':v;};
  const COLS=['qname','flag','rname','pos','mapq','cigar','rnext','pnext','tlen','seq','qual'];
  const NUM=new Set(['flag','pos','mapq','pnext','tlen']);
  window.ConvertSam=async function(file,target){
    if(file.size>LIMIT)bad('This file is too large to read here.');
    const b=new Uint8Array(await file.arrayBuffer());
    if(b[0]===31&&b[1]===139)bad('This file is compressed (BAM or gzip). Only plain-text SAM is read here.');
    if(b.subarray(0,65536).includes(0))bad('This is not a text SAM file.');
    const header=[],records=[];
    const lines=new TextDecoder().decode(b).split(/\r\n|\r|\n/);
    for(let i=0;i<lines.length;i++){
      const l=lines[i];if(!l)continue;
      if(l[0]==='@'&&!records.length&&/^@[A-Z]{2}(\t|$)/.test(l)){header.push(l);continue;}
      const f=l.split('\t');
      const wrong=()=>bad('Line '+(i+1)+' is not a valid SAM record.');
      if(f.length<11||!/^\d+$/.test(f[1])||!/^\d+$/.test(f[3])||!/^\d+$/.test(f[4])||!/^\d+$/.test(f[7])||!/^-?\d+$/.test(f[8])||!/^(\*|(\d+[MIDNSHP=XB])+)$/.test(f[5]))wrong();
      const tags=f.slice(11).filter(Boolean).map(t=>{const m=t.match(/^([^\s:]{2}):([AifZHB]):(.*)$/);if(!m)wrong();return m;});
      records.push({f,tags});
      if(records.length>300000)bad('This file has too many records to read here.');
    }
    if(!records.length&&!header.length)bad('No SAM header or records were found.');
    if(target==='json'){
      const rows=records.map(r=>({...Object.fromEntries(COLS.map((c,i)=>[c,NUM.has(c)?Number(r.f[i]):r.f[i]])),tags:Object.fromEntries(r.tags.map(m=>[m[1],m[2]==='i'||m[2]==='f'?(Number.isFinite(Number(m[3]))?Number(m[3]):m[3]):m[3]]))}));
      return new Blob([JSON.stringify({header,records:rows},null,1)],{type:'application/json'});
    }
    if(!records.length)bad('This SAM file has a header but no records. Choose JSON to keep the header.');
    const rows=records.map(r=>[...r.f.slice(0,11),r.f.slice(11).join(' ; ')]);
    return new Blob([[[...COLS,'tags'],...rows].map(r=>r.map(cell).join(',')).join('\r\n')+'\r\n'],{type:'text/csv'});
  };
})();
