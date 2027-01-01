// SnapGene DNA files (.dna) to FASTA or GenBank
(function(){
  const bad=m=>{throw Error(m);};
  const strip=s=>String(s).replace(/<[^>]+>/g,'').replace(/\r\n|\r|\n/g,' ').trim();
  const text=b=>new TextDecoder().decode(b);
  function xml(b){
    const d=new DOMParser().parseFromString(text(b),'text/xml');
    if(d.getElementsByTagName('parsererror').length)bad('The annotations inside this file are damaged.');
    return d;
  }
  const tags=(n,name)=>Array.from(n.getElementsByTagName(name));
  const attr=(n,name,d)=>n.hasAttribute(name)?strip(n.getAttribute(name)):d;
  function read(bytes){
    if(bytes.length<19||bytes[0]!==9||text(bytes.subarray(5,13))!=='SnapGene')bad('This is not a SnapGene .dna file.');
    const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
    let seq=null,circular=false,notes=null,featureData=null,primerData=null;
    for(let at=0;at<bytes.length;){
      if(at+5>bytes.length)bad('This file is cut off.');
      const type=bytes[at],n=view.getUint32(at+1);at+=5;
      if(at+n>bytes.length)bad('This file is cut off.');
      const data=bytes.subarray(at,at+n);at+=n;
      if(type===0){circular=!!(data[0]&1);seq=text(data.subarray(1));}
      else if(type===5)primerData=data;
      else if(type===6)notes=data;
      else if(type===10)featureData=data;
    }
    if(!seq)bad('No DNA sequence was found (SnapGene protein files are not supported).');
    if(!/^[A-Za-z*\-]+$/.test(seq))bad('The DNA sequence inside this file is damaged.');
    const length=seq.length;
    const span=(range,shift)=>{
      const m=/^(\d+)-(\d+)$/.exec(range||'');if(!m)bad('A feature has an unreadable position.');
      let start=Number(m[1])-1+shift,end=Number(m[2])+shift;
      // a range that wraps past the end of a circular sequence becomes two pieces
      return start>=end?[[start,length],[0,end]]:[[start,end]];
    };
    const features=[];
    if(featureData)for(const f of tags(xml(featureData),'Feature')){
      const parts=[];
      for(const s of tags(f,'Segment'))if(attr(s,'type','standard')!=='gap')parts.push(...span(attr(s,'range'),0));
      if(!parts.length)continue;
      const qualifiers=[];
      for(const q of tags(f,'Q'))for(const v of tags(q,'V')){
        if(v.hasAttribute('int'))qualifiers.push([q.getAttribute('name'),Number(v.getAttribute('int'))]);
        else if(v.hasAttribute('text')||v.hasAttribute('predef'))qualifiers.push([q.getAttribute('name'),strip(v.getAttribute(v.hasAttribute('text')?'text':'predef'))]);
      }
      const name=attr(f,'name','');
      if(name){
        const labels=qualifiers.filter(q=>q[0]==='label');
        if(!labels.length)qualifiers.push(['label',name]);else if(!labels.some(q=>q[1]===name))qualifiers.push(['name',name]);
      }
      features.push({type:attr(f,'type','misc_feature'),reverse:attr(f,'directionality','1')==='2',parts,qualifiers});
    }
    if(primerData){
      const d=xml(primerData);let minLength=0,minTm=0;
      for(const p of tags(d,'HybridizationParams')){minLength=Number(attr(p,'minContinuousMatchLen','0'));minTm=Number(attr(p,'minMeltingTemperature','0'));}
      for(const p of tags(d,'Primer')){
        const name=attr(p,'name',''),seen=new Set();
        for(const site of tags(p,'BindingSite')){
          const reverse=attr(site,'boundStrand','0')==='1',parts=span(attr(site,'location'),1),key=JSON.stringify([parts,reverse]);
          if(attr(site,'simplified','0')==='1'&&seen.has(key))continue;
          const annealed=attr(site,'annealedBases'),tm=attr(site,'meltingTemperature');
          if((annealed!==undefined&&annealed.length<minLength)||(tm!==undefined&&Number(tm)<minTm))continue;
          seen.add(key);
          features.push({type:'primer_bind',reverse,parts,qualifiers:name?[['label',name]]:[]});
        }
      }
    }
    const note=name=>{if(!notes)return '';const e=tags(xml(notes),name)[0];return e?strip(e.textContent):'';};
    return {seq,circular,features,synthetic:note('Type')==='Synthetic',accession:note('AccessionNumber'),comment:note('Comments'),modified:note('LastModified')};
  }
  function wrap(first,rest,value){
    const out=[];let s=value,head=first;
    while(s.length){
      const room=80-head.length-1;
      let cut=s.length<=room?s.length:s.lastIndexOf(' ',room);
      if(cut<=0)cut=Math.min(room,s.length);
      out.push(head+s.slice(0,cut));s=s.slice(cut).replace(/^ /,'');head=rest;
    }
    return out.length?out:[first];
  }
  function genbank(r,name){
    const months=['JAN','FEB','MAR','APR','MAY','JUN','JUL','AUG','SEP','OCT','NOV','DEC'];
    const m=/^(\d{4})\.(\d{1,2})\.(\d{1,2})/.exec(r.modified);
    const date=m&&months[m[2]-1]?m[3].padStart(2,'0')+'-'+months[m[2]-1]+'-'+m[1]:'01-JAN-1980';
    const locus=(name.replace(/[^A-Za-z0-9_.\-]+/g,'_')||'sequence').slice(0,16),size=String(r.seq.length);
    const out=['LOCUS       '+locus.padEnd(16)+' '+size.padStart(Math.max(11,size.length))+' bp    DNA     '+(r.circular?'circular':'linear  ')+' '+(r.synthetic?'SYN':'UNC')+' '+date];
    out.push(...wrap('DEFINITION  ','            ',(r.comment||name)+'.'));
    out.push('ACCESSION   '+(r.accession||locus).split(/\s+/)[0],'FEATURES             Location/Qualifiers');
    const pad=' '.repeat(21);
    for(const f of r.features){
      const ranges=f.parts.map(([a,b])=>b-a===1?String(a+1):(a+1)+'..'+b);
      let loc=ranges.length>1?'join('+ranges.join(',')+')':ranges[0];
      if(f.reverse)loc='complement('+loc+')';
      // long locations break after a comma
      const head='     '+f.type.replace(/\s+/g,'_').slice(0,15).padEnd(16);
      let line=head;
      for(const piece of loc.split(/(?<=,)/)){if(line.length+piece.length>80&&line.trim().length>0){out.push(line);line=pad;}line+=piece;}
      out.push(line);
      for(const [k,v] of f.qualifiers){
        const q=typeof v==='number'?'/'+k+'='+v:'/'+k+'="'+String(v).replace(/"/g,'""')+'"';
        out.push(...wrap(pad,pad,q));
      }
    }
    out.push('ORIGIN');
    const seq=r.seq.toLowerCase();
    for(let i=0;i<seq.length;i+=60){
      const groups=[];for(let j=i;j<Math.min(i+60,seq.length);j+=10)groups.push(seq.slice(j,Math.min(j+10,i+60)));
      out.push(String(i+1).padStart(9)+' '+groups.join(' '));
    }
    out.push('//');
    return out.join('\n')+'\n';
  }
  window.ConvertSnapGene=async function(file,target){
    if(file.size>60*1024*1024)bad('This file is too large (60 MB limit).');
    const r=read(new Uint8Array(await file.arrayBuffer()));
    const name=file.name.replace(/\.dna$/i,'');
    if(target==='fasta')return new Blob(['>'+(name.replace(/\s+/g,'_')||'sequence')+(r.circular?' circular':'')+'\n'+r.seq.match(/.{1,60}/g).join('\n')+'\n'],{type:'text/plain'});
    return new Blob([genbank(r,name)],{type:'text/plain'});
  };
})();
