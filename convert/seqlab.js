// Lab instrument files on device: flow cytometry (.fcs, .lmd) Sanger traces (.ab1) and fragment analysis runs (.fsa)
(function(){
  const fail=m=>{throw Error(m);};
  const cell=v=>{v=String(v);return /[",\r\n]/.test(v)?'"'+v.replace(/"/g,'""')+'"':v;};
  const blob=(s,t)=>new Blob([s],{type:t});
  const json=o=>blob(JSON.stringify(o,null,2),'application/json');
  const ascii=(b,a,z)=>String.fromCharCode.apply(null,b.subarray(a,z));

  function fcsText(b,a,z){
    let s=new TextDecoder().decode(b.subarray(a,z+1));
    const d=s[0],parts=[];let cur='';
    for(let i=1;i<s.length;i++){
      if(s[i]===d){if(s[i+1]===d){cur+=d;i++;}else{parts.push(cur);cur='';}}else cur+=s[i];
    }
    if(cur.trim())parts.push(cur);
    const k=Object.create(null);for(let i=0;i+1<parts.length;i+=2)k[parts[i].trim().toUpperCase()]=parts[i+1];
    return k;
  }
  function fcs(b,target){
    const damaged='This flow cytometry file is damaged or cut off.';
    const version=ascii(b,0,6);
    if(b.length<58||!/^FCS[1-4]\.\d$/.test(version))fail('This is not an FCS flow cytometry file.');
    const num=(a)=>parseInt(ascii(b,a,a+8).trim()||'0',10);
    const t0=num(10),t1=num(18);if(!(t0>=58&&t1>t0&&t1<b.length))fail(damaged);
    const k=fcsText(b,t0,t1);
    const P=parseInt(k['$PAR'],10),N=parseInt(k['$TOT'],10);
    if(!(P>0&&P<=2000&&N>=0))fail(damaged);
    if((k['$MODE']||'L').trim().toUpperCase()!=='L')fail('This FCS file stores histograms instead of events, which is not supported.');
    const params=[];for(let i=1;i<=P;i++)params.push({name:(k['$P'+i+'N']||'P'+i).trim(),stain:(k['$P'+i+'S']||'').trim(),bits:parseInt(k['$P'+i+'B'],10),range:Number(k['$P'+i+'R'])});
    const more=parseInt(k['$NEXTDATA']||'0',10)>0;
    if(target==='json')return json({format:version,events:N,parameters:params,hasMoreDatasets:more,keywords:Object.assign({},k)});
    const type=(k['$DATATYPE']||'').trim().toUpperCase();
    if(!['I','F','D'].includes(type))fail('This FCS number type is not supported.');
    const order=(k['$BYTEORD']||'').replace(/\s/g,'');
    let le;if(order==='1'||order.startsWith('1,2')||order==='1,2,3,4')le=true;else if(order==='4,3,2,1'||order==='2,1')le=false;else fail('This FCS byte order is not supported.');
    if(order.startsWith('1,2')&&order!=='1,2'&&order!=='1,2,3,4'&&order!=='1,2,3,4,5,6,7,8')fail('This FCS byte order is not supported.');
    const width=params.map(p=>type==='F'?4:type==='D'?8:p.bits/8);
    if(width.some(w=>![1,2,3,4,8].includes(w)))fail('This FCS bit width is not supported.');
    const mask=params.map(p=>type==='I'&&p.range>0&&p.range<Math.pow(2,p.bits)?Math.pow(2,Math.ceil(Math.log2(p.range))):0);
    let at=num(26);if(!at)at=parseInt(k['$BEGINDATA']||'0',10);
    const row=width.reduce((a,c)=>a+c,0);
    if(N*P>12e6)fail('This file has too many events to write as CSV here. JSON still works for the settings.');
    if(!(at>0&&at+row*N<=b.length))fail(damaged);
    const d=new DataView(b.buffer,b.byteOffset,b.byteLength);
    const out=[params.map(p=>cell(p.stain&&p.stain!==p.name?p.name+' ('+p.stain+')':p.name)).join(',')];
    let o=at;const vals=new Array(P);
    for(let r=0;r<N;r++){
      for(let c=0;c<P;c++){
        const w=width[c];let v;
        if(type==='F'){v=d.getFloat32(o,le);v=Number.isFinite(v)?+v.toPrecision(9):v;}
        else if(type==='D')v=d.getFloat64(o,le);
        else{v=0;for(let j=0;j<w;j++)v=v*256+b[o+(le?w-1-j:j)];if(mask[c])v%=mask[c];}
        vals[c]=v;o+=w;
      }
      out.push(vals.join(','));
    }
    return blob(out.join('\n')+'\n','text/csv');
  }

  function abif(b){
    const damaged='This trace file is damaged or cut off.';
    if(b.length<128||ascii(b,0,4)!=='ABIF')fail('This is not an ABIF (.ab1 or .fsa) trace file.');
    const d=new DataView(b.buffer,b.byteOffset,b.byteLength);
    const count=d.getInt32(18),at=d.getInt32(26);
    if(!(count>0&&at>0&&at+count*28<=b.length))fail(damaged);
    const tags=new Map();
    for(let i=0;i<count;i++){
      const e=at+i*28,size=d.getInt32(e+16),off=size<=4?e+20:d.getInt32(e+20);
      tags.set(ascii(b,e,e+4)+d.getInt32(e+4),{type:d.getInt16(e+8),n:d.getInt32(e+12),off,size});
    }
    const raw=key=>{const t=tags.get(key);if(!t)return null;if(!(t.off>=0&&t.size>=0&&t.off+t.size<=b.length))fail(damaged);return b.subarray(t.off,t.off+t.size);};
    const shorts=key=>{const r=raw(key);if(!r)return null;const v=new DataView(r.buffer,r.byteOffset,r.byteLength),a=[];for(let i=0;i+1<r.length;i+=2)a.push(v.getInt16(i));return a;};
    return {raw,shorts};
  }
  function ab1(b,target,name){
    const f=abif(b);
    const seqRaw=f.raw('PBAS2')||f.raw('PBAS1');
    const seq=seqRaw?ascii(seqRaw,0,seqRaw.length).replace(/\0+$/,''):'';
    const qual=f.raw('PCON2')||f.raw('PCON1');
    const sm=f.raw('SMPL1');
    const id=((sm&&sm.length>1?new TextDecoder('windows-1252').decode(sm.subarray(1,1+sm[0])):name.replace(/\.[^.]+$/,'')).replace(/\s+/g,'_'))||'trace';
    if(target==='fasta'){if(!seq)fail('This trace has no base calls. Try CSV for the signal.');return blob('>'+id+'\n'+seq.replace(/.{1,70}/g,'$&\n'),'text/plain');}
    if(target==='fastq'){
      if(!seq)fail('This trace has no base calls. Try CSV for the signal.');
      if(!qual||qual.length<seq.length)fail('This trace has no quality scores. Use FASTA instead.');
      let q='';for(let i=0;i<seq.length;i++)q+=String.fromCharCode(33+Math.min(93,qual[i]));
      return blob('@'+id+'\n'+seq+'\n+\n'+q+'\n','text/plain');
    }
    const lanes=[9,10,11,12].map(i=>f.shorts('DATA'+i));
    if(lanes.some(l=>!l))fail('This file has no processed trace channels.');
    const fwo=f.raw('FWO_1'),order=fwo?ascii(fwo,0,4):'';
    const names=[0,1,2,3].map(i=>/^[ACGT]{4}$/.test(order)?order[i]:'channel'+(i+1));
    const peaks=f.shorts('PLOC2')||f.shorts('PLOC1')||[],at=new Map();
    for(let i=0;i<peaks.length&&i<seq.length;i++)at.set(peaks[i],i);
    const n=Math.max(...lanes.map(l=>l.length)),out=['point,'+names.join(',')+',base,quality'];
    for(let p=0;p<n;p++){
      const i=at.get(p);
      out.push(p+','+lanes.map(l=>l[p]===undefined?'':l[p]).join(',')+','+(i===undefined?',':cell(seq[i])+','+(qual&&i<qual.length?qual[i]:'')));
    }
    return blob(out.join('\n')+'\n','text/csv');
  }
  // fragment analysis (.fsa): one column per dye, DATA1-4 and DATA105 raw, DATA9-12 and DATA205 analyzed
  function fsa(b,target){
    const f=abif(b);
    const text=key=>{const r=f.raw(key);return r&&r.length>1?new TextDecoder('windows-1252').decode(r.subarray(1,1+r[0])):'';};
    const channels=[],used=new Set();
    for(const [set,label] of [[[1,2,3,4,105],''],[[9,10,11,12,205],' analyzed']])set.forEach((tag,i)=>{
      const values=f.shorts('DATA'+tag);if(!values||!values.length)return;
      let name=(text('DyeN'+(i+1))||'channel'+(i+1))+label;while(used.has(name))name+='_'+(i+1);used.add(name);
      channels.push({name,data_tag:'DATA'+tag,values});
    });
    if(!channels.length)fail('This file has no fluorescence traces.');
    if(target==='json')return blob(JSON.stringify({sample:text('SpNm1'),tube:text('TUBE1'),dye_set:text('DySN1'),instrument_model:text('MODL1')||undefined,channels})+'\n','application/json');
    const n=Math.max(...channels.map(c=>c.values.length)),out=[['scan',...channels.map(c=>cell(c.name))].join(',')];
    for(let p=0;p<n;p++)out.push(p+','+channels.map(c=>c.values[p]===undefined?'':c.values[p]).join(','));
    return blob(out.join('\n')+'\n','text/csv');
  }
  window.ConvertSeqLab=async function(file,ext,target){
    if(file.size>256*1024*1024)fail('This file is too large to open here.');
    const b=new Uint8Array(await file.arrayBuffer());
    return ext==='ab1'?ab1(b,target,file.name):ext==='fsa'?fsa(b,target):fcs(b,target);
  };
})();
