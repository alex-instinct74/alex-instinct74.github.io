// GenBank and EMBL records (.gb .gbk .genbank .embl) and sequence alignments (.sto .stockholm .aln .clustal .phy), on device
(function(){
  const fail=m=>{throw Error(m);};
  const cell=v=>{v=String(v===undefined||v===null?'':v);if(/^[=+\-@]/.test(v)&&!/^-?[\d.]+$/.test(v))v="'"+v;return /[",\r\n]/.test(v)?'"'+v.replace(/"/g,'""')+'"':v;};
  const blob=(s,t)=>new Blob([s],{type:t||'text/plain'});
  const wrap=s=>s.replace(/.{1,70}/g,'$&\n');
  const spaceless=new Set(['translation','anticodon_seq','transl_except_seq']);
  function addQualifier(f,buf){
    if(!f||buf===null)return;
    const m=/^\/([^=\s]+)(?:=([\s\S]*))?$/.exec(buf);if(!m)return;
    const key=m[1];let v=m[2];
    if(v===undefined)v=true;
    else{if(v.startsWith('"'))v=v.slice(1).replace(/"$/,'').replace(/""/g,'"');v=spaceless.has(key)?v.replace(/\n/g,''):v.replace(/\n/g,' ');}
    (f.qualifiers[key]=f.qualifiers[key]||[]).push(v);
  }
  // feature table lines, already stripped of the line prefix: key at column 0, location/qualifiers at column 16
  function features(lines){
    const out=[];let f=null,q=null,quoted=false;
    for(const l of lines){
      const key=l.slice(0,16).trim(),rest=l.slice(16).trim();
      if(key){addQualifier(f,q);q=null;f={type:key,location:rest,qualifiers:{}};out.push(f);quoted=false;continue;}
      if(!f||!rest)continue;
      const open=q!==null&&/^\/[^=]+="/.test(q)&&((q.slice(q.indexOf('"')).match(/"/g)||[]).length%2===1);
      if(rest[0]==='/'&&!open){addQualifier(f,q);q=rest;}
      else if(q!==null)q+='\n'+rest;
      else f.location+=rest;
    }
    addQualifier(f,q);
    return out;
  }
  function genbank(text){
    const records=[];let r=null,section='',table=[],seq=[];
    for(const l of text.split(/\r?\n/)){
      if(l.startsWith('LOCUS')){r={id:'',name:l.split(/\s+/)[1]||'',description:'',accession:'',version:'',organism:'',topology:/\bcircular\b/i.test(l)?'circular':'linear',features:[],sequence:''};section='LOCUS';table=[];seq=[];continue;}
      if(!r)continue;
      if(l.startsWith('//')){r.features=features(table);r.sequence=seq.join('');r.id=r.version||r.accession||r.name;records.push(r);r=null;continue;}
      const top=/^([A-Z][A-Z ]*?)(?:\s+(.*))?$/.exec(l.slice(0,12).trim()?l:'');
      if(l[0]!==' '&&l.trim()){
        section=l.split(/\s+/)[0];const rest=l.slice(section.length).trim();
        if(section==='DEFINITION')r.description=rest;else if(section==='ACCESSION')r.accession=rest.split(/\s+/)[0]||'';else if(section==='VERSION')r.version=rest.split(/\s+/)[0]||'';
        continue;
      }
      if(section==='DEFINITION')r.description+=' '+l.trim();
      else if(section==='FEATURES')table.push(l.slice(5));
      else if(section==='ORIGIN')seq.push(l.replace(/[\d\s]/g,''));
      else if(section==='SOURCE'&&/^\s+ORGANISM/.test(l))r.organism=l.replace(/^\s+ORGANISM\s+/,'');
    }
    if(r)fail('This GenBank file is cut off (no closing // line).');
    if(!records.length)fail('This is not a GenBank record file. A .gb Game Boy ROM cannot be converted here.');
    return records;
  }
  function embl(text){
    const records=[];let r=null,table=[],seq=[],inSeq=false;
    for(const l of text.split(/\r?\n/)){
      const tag=l.slice(0,2);
      if(tag==='ID'){const parts=l.slice(5).split(';').map(s=>s.trim());r={id:'',name:parts[0].split(/\s+/)[0],description:'',accession:'',version:/^SV /.test(parts[1]||'')?parts[0].split(/\s+/)[0]+'.'+parts[1].slice(3):'',organism:'',topology:/circular/i.test(l)?'circular':'linear',features:[],sequence:''};table=[];seq=[];inSeq=false;continue;}
      if(!r)continue;
      if(l.startsWith('//')){r.features=features(table);r.sequence=seq.join('');r.description=r.description.trim();r.id=r.version||r.accession||r.name;records.push(r);r=null;inSeq=false;continue;}
      const rest=l.slice(5);
      if(inSeq)seq.push(l.replace(/[\d\s]/g,''));
      else if(tag==='DE')r.description+=' '+rest.trim();
      else if(tag==='AC'&&!r.accession)r.accession=rest.split(';')[0].trim();
      else if(tag==='SV'&&!r.version)r.version=rest.trim();
      else if(tag==='OS'&&!r.organism)r.organism=rest.trim();
      else if(tag==='FT')table.push(rest);
      else if(tag==='SQ')inSeq=true;
    }
    if(r)fail('This EMBL file is cut off (no closing // line).');
    if(!records.length)fail('This is not an EMBL record file.');
    return records;
  }
  // flatten join/order/complement into 1-based segments with a strand
  function segments(location){
    const out=[];
    (function walk(s,strand){
      s=s.replace(/\s/g,'');
      let m=/^complement\((.*)\)$/.exec(s);if(m)return walk(m[1],strand==='+'?'-':'+');
      m=/^(?:join|order|bond)\((.*)\)$/.exec(s);
      if(m){let depth=0,from=0;for(let i=0;i<=m[1].length;i++){const c=m[1][i];if(c==='(')depth++;else if(c===')')depth--;else if((c===','&&!depth)||i===m[1].length){walk(m[1].slice(from,i),strand);from=i+1;}}return;}
      if(s.includes(':'))return; // points into another record
      m=/^(?:one-of\()?[<>]?\(?(\d+)[^.^]*?(?:(\.\.|\^)[<>]?\(?(?:[\d.]*\.)?(\d+)\)?)?\)?$/.exec(s);
      if(m){const a=+m[1],b=m[3]?+m[3]:a;out.push([Math.min(a,b),Math.max(a,b),strand]);}
    })(location,'+');
    return out;
  }
  function records(list,target){
    if(target==='json')return blob(JSON.stringify({records:list},null,1),'application/json');
    if(target==='fasta'){const s=list.filter(r=>r.sequence).map(r=>'>'+r.id+(r.description?' '+r.description:'')+'\n'+wrap(r.sequence.toUpperCase())).join('');if(!s)fail('These records hold no sequence letters. Try CSV or GFF3 for the features.');return blob(s);}
    const name=f=>{const q=f.qualifiers;return (q.gene||q.locus_tag||q.label||q.product||q.standard_name||q.note||[''])[0];};
    if(target==='csv'){
      let s='record,type,location,start,end,strand,gene,locus_tag,product,protein_id,note,translation\n';
      for(const r of list)for(const f of r.features){const g=segments(f.location),q=f.qualifiers,one=k=>q[k]?q[k].map(v=>v===true?'yes':v).join('; '):'';
        s+=[r.id,f.type,f.location,g.length?Math.min(...g.map(x=>x[0])):'',g.length?Math.max(...g.map(x=>x[1])):'',g.length?(g.every(x=>x[2]==='-')?'-':g.every(x=>x[2]==='+')?'+':'mixed'):'',one('gene'),one('locus_tag'),one('product'),one('protein_id'),one('note'),one('translation')].map(cell).join(',')+'\n';}
      return blob(s,'text/csv');
    }
    const esc=v=>String(v).replace(/[%;=&,\t\n\r]/g,c=>'%'+c.charCodeAt(0).toString(16).toUpperCase().padStart(2,'0'));
    const seqid=v=>String(v).replace(/[^a-zA-Z0-9.:^*$@!+_?|-]/g,c=>encodeURIComponent(c));
    const out=['##gff-version 3\n'];let n=0;
    for(const r of list){if(r.sequence)out.push('##sequence-region '+seqid(r.id)+' 1 '+r.sequence.length+'\n');
      for(const f of r.features){const g=segments(f.location);n++;const label=name(f);
        const attrs='ID='+esc(f.type)+'_'+n+(label&&label!==true?';Name='+esc(label):'')+Object.entries(f.qualifiers).filter(([k])=>k!=='translation').map(([k,v])=>';'+esc(k.toLowerCase()==='id'||/^[A-Z]/.test(k)?k.toLowerCase():k)+'='+v.map(x=>esc(x===true?'true':x)).join(',')).join('');
        let done=0;const total=g.reduce((a,x)=>a+x[1]-x[0]+1,0),start=f.qualifiers.codon_start?Number(f.qualifiers.codon_start[0])-1:0;
        const ordered=g.every(x=>x[2]==='-')?g.slice().sort((a,b)=>b[0]-a[0]):g;
        for(const [a,b,strand] of ordered){const phase=f.type==='CDS'?((3-(done-start)%3)%3+3)%3:'.';done+=b-a+1;out.push([seqid(r.id),'record',esc(f.type),a,b,'.',strand,phase,attrs].join('\t')+'\n');}
      }}
    if(!n)fail('These records have no features to write as GFF3.');
    return new Blob(out,{type:'text/plain'});
  }
  function stockholm(text){
    const lines=text.split(/\r?\n/);if(!/^# STOCKHOLM 1\./.test(lines[0]||''))fail('This is not a Stockholm alignment.');
    const sets=[];let m=new Map(),closed=false;
    for(const l of lines){
      if(l==='//'){if(m.size)sets.push(m);m=new Map();closed=true;continue;}
      if(!l.trim()||l[0]==='#')continue;
      closed=false;const p=/^(\S+)\s+(\S.*?)\s*$/.exec(l);if(!p)fail('This alignment file is damaged.');
      m.set(p[1],(m.get(p[1])||'')+p[2].replace(/\s/g,''));
    }
    if(m.size||!closed&&!sets.length)fail('This Stockholm file is cut off (no closing // line).');
    return sets;
  }
  function clustal(text){
    const lines=text.split(/\r?\n/);
    if(!/^(CLUSTAL|MUSCLE|PROBCONS|MSAPROBS|Kalign)/i.test(lines.find(l=>l.trim())||''))fail('This is not a Clustal alignment.');
    const m=new Map();let header=false;
    for(const l of lines){
      if(!header){if(l.trim())header=true;continue;}
      if(!l.trim()||/^\s/.test(l))continue;
      const p=/^(\S+)\s+([^\d\s]+(?:\s[^\d\s]+)*)(?:\s+\d+)?\s*$/.exec(l);if(!p)fail('This alignment file is damaged.');
      m.set(p[1],(m.get(p[1])||'')+p[2].replace(/\s/g,''));
    }
    return [m];
  }
  function phylip(text){
    const lines=text.split(/\r?\n/).filter(l=>l.trim()),head=/^\s*(\d+)\s+(\d+)/.exec(lines[0]||'');
    if(!head)fail('This is not a PHYLIP alignment (the first line should give the number of sequences and their length).');
    const n=+head[1],len=+head[2],body=lines.slice(1);
    if(!(n>0&&len>0)||n*len>5e7||body.length<n)fail('This PHYLIP file is damaged or too large.');
    const clean=s=>s.replace(/\s/g,'');
    const split={strict:l=>[l.slice(0,10).trim(),clean(l.slice(10))],relaxed:l=>{const p=/^\s*(\S+)\s+(.*)$/.exec(l);return p?[p[1],clean(p[2])]:['',''];}};
    const valid=a=>a.length===n&&a.every(x=>x[0]&&x[1].length===len&&!/[^A-Za-z\-.?*~!]/.test(x[1]));
    for(const how of ['relaxed','strict']){
      const inter=body.slice(0,n).map(split[how]);
      if((body.length-n)%n===0){for(let i=n;i<body.length;i++)inter[(i-n)%n][1]+=clean(body[i]);if(valid(inter))return [new Map(inter)];}
      const seq=[];let i=0;
      while(i<body.length&&seq.length<n){const x=split[how](body[i++]);while(x[1].length<len&&i<body.length)x[1]+=clean(body[i++]);seq.push(x);}
      if(i===body.length&&valid(seq))return [new Map(seq)];
    }
    fail('Could not read this PHYLIP file. The sequence lengths do not match its first line.');
  }
  function alignment(sets,target){
    if(!sets.length||!sets[0].size)fail('No sequences were found in this file.');
    if(target==='fasta')return blob(sets.map(m=>[...m].map(([k,v])=>'>'+k+'\n'+wrap(v)).join('')).join(''));
    if(target==='json')return blob(JSON.stringify({alignments:sets.map(m=>[...m].map(([name,sequence])=>({name,sequence})))},null,1),'application/json');
    let s='alignment,name,aligned_length,residues,sequence\n';
    sets.forEach((m,i)=>{for(const [k,v] of m)s+=[i+1,k,v.length,v.replace(/[-.~]/g,'').length,v].map(cell).join(',')+'\n';});
    return blob(s,'text/csv');
  }
  window.ConvertBioSeq=async function(file,ext,target){
    if(file.size>96*1024*1024)fail('This file is too large to convert here.');
    const text=await file.text();
    if(text.slice(0,4000).includes('\u0000'))fail(ext==='gb'?'This looks like a Game Boy ROM, not a GenBank record file.':'This is a binary file, not a text sequence file.');
    if(ext==='gb'||ext==='gbk'||ext==='genbank')return records(genbank(text),target);
    if(ext==='embl')return records(embl(text),target);
    return alignment(ext==='phy'?phylip(text):ext==='aln'||ext==='clustal'?clustal(text):stockholm(text),target);
  };
})();
