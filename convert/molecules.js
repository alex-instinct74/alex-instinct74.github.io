// Molecule files (.mol, .sdf, .xyz), read on this device
(function(){
  const LIMIT=30*1024*1024;
  const bad=m=>{throw Error(m);};
  const cell=v=>{v=String(v??'');if(/^[=+\-@\t\r]/.test(v)&&!/^-?\d+(\.\d+)?([eE][+-]?\d+)?$/.test(v))v="'"+v;return /[",\r\n]/.test(v)?'"'+v.replace(/"/g,'""')+'"':v;};
  const csv=rows=>new Blob([rows.map(r=>r.map(cell).join(',')).join('\r\n')+'\r\n'],{type:'text/csv'});
  const json=o=>new Blob([JSON.stringify(o,null,1)],{type:'application/json'});
  const NUM=/^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/;
  // element counts as listed in the file, carbon and hydrogen first
  function formula(atoms){
    const n=new Map();for(const a of atoms)n.set(a.element,(n.get(a.element)||0)+1);
    const keys=[...n.keys()].sort();
    if(n.has('C'))keys.sort((a,b)=>(a==='C'?0:a==='H'?1:2)-(b==='C'?0:b==='H'?1:2)||(a<b?-1:a>b?1:0));
    return keys.map(k=>k+(n.get(k)>1?n.get(k):'')).join('');
  }
  function molfile(L,at){
    const wrong=()=>bad('Molecule '+at+' is damaged or is not a molfile.');
    if(L.length<4)wrong();
    const counts=L[3],atoms=[],bonds=[];
    let version='V2000';
    if(/V3000/.test(counts)){
      version='V3000';
      const lines=[];
      for(let i=4;i<L.length;i++){
        if(!L[i].startsWith('M  V30 '))continue;
        let s=L[i].slice(7);while(s.endsWith('-')&&i+1<L.length)s=s.slice(0,-1)+L[++i].slice(7);
        lines.push(s.trim());
      }
      let block='',depth=0,want=null;
      for(const s of lines){
        let m;
        if((m=s.match(/^BEGIN (\S+)/))){if(!depth&&(m[1]==='RGROUP'||m[1]==='TEMPLATE'))break;block=m[1];depth++;continue;}
        if(/^END /.test(s)){depth--;block=depth?'CTAB':'';continue;}
        if(/^COUNTS /.test(s)&&!want){want=s.split(/\s+/).slice(1,3).map(Number);continue;}
        const f=s.match(/\[[^\]]*\]|"[^"]*"|\S+/g)||[];
        if(block==='ATOM'){
          // "NOT [N,O]" is an atom list
          const k=f[1]==='NOT'?1:0;
          if(f.length<5+k||![f[2+k],f[3+k],f[4+k]].every(v=>NUM.test(v)))wrong();
          atoms.push({index:Number(f[0]),element:(k?'NOT ':'')+f[1+k],x:Number(f[2+k]),y:Number(f[3+k]),z:Number(f[4+k]),charge:Number(s.match(/\bCHG=(-?\d+)/)?.[1]||0)});
        }else if(block==='BOND'){if(f.length<4)wrong();bonds.push({from:Number(f[2]),to:Number(f[3]),type:Number(f[1])});}
      }
      if(!want||atoms.length!==want[0]||bonds.length!==want[1])wrong();
    }else{
      const na=Number(counts.slice(0,3)),nb=Number(counts.slice(3,6));
      if(!counts.slice(0,3).trim()||!Number.isInteger(na)||!Number.isInteger(nb)||na<0||nb<0||L.length<4+na+nb)wrong();
      const code={1:3,2:2,3:1,5:-1,6:-2,7:-3};
      for(let i=0;i<na;i++){
        const l=L[4+i],x=l.slice(0,10).trim(),y=l.slice(10,20).trim(),z=l.slice(20,30).trim(),element=l.slice(31,34).trim();
        if(![x,y,z].every(v=>NUM.test(v))||!element)wrong();
        atoms.push({index:i+1,element,x:Number(x),y:Number(y),z:Number(z),charge:code[Number(l.slice(36,39))]||0});
      }
      for(let i=0;i<nb;i++){
        const l=L[4+na+i],from=Number(l.slice(0,3)),to=Number(l.slice(3,6)),type=Number(l.slice(6,9));
        if(!(from>=1&&from<=na&&to>=1&&to<=na&&type>=1))wrong();
        bonds.push({from,to,type});
      }
      // any M  CHG line replaces all charges from the atom block
      const chg=L.filter(l=>l.startsWith('M  CHG'));
      if(chg.length){
        for(const a of atoms)a.charge=0;
        for(const l of chg){const f=l.slice(6).trim().split(/\s+/).map(Number);for(let i=1;i+1<f.length;i+=2)if(atoms[f[i]-1])atoms[f[i]-1].charge=f[i+1];}
      }
    }
    return {name:L[0].trim(),version,atomCount:atoms.length,bondCount:bonds.length,formula:formula(atoms),charge:atoms.reduce((s,a)=>s+a.charge,0),atoms,bonds};
  }
  function sdf(lines){
    const mols=[];let start=0;
    for(let i=0;i<=lines.length;i++){
      if(i<lines.length&&!/^\$\$\$\$/.test(lines[i]))continue;
      const block=lines.slice(start,i);start=i+1;
      if(block.every(l=>!l.trim()))continue;
      const end=block.findIndex(l=>/^M  END/.test(l));
      const mol=molfile(end<0?block:block.slice(0,end+1),mols.length+1);
      const data=new Map();
      for(let j=end<0?block.length:end+1;j<block.length;j++){
        const m=block[j][0]==='>'&&block[j].match(/<([^>]*)>/);
        if(!m)continue;
        const v=[];while(j+1<block.length&&block[j+1]!=='')v.push(block[++j]);
        data.set(m[1],v.join('\n'));
      }
      mol.data=Object.fromEntries(data);mols.push(mol);
      if(mols.length>50000)bad('This file has too many molecules to read here.');
    }
    if(!mols.length)bad('No molecules were found in this file.');
    return mols;
  }
  function xyz(lines){
    const frames=[];let i=0;
    while(i<lines.length){
      if(!lines[i].trim()){i++;continue;}
      if(!/^\s*\d+\s*$/.test(lines[i]))return frames.length?bad('Line '+(i+1)+' is not a valid XYZ atom count.'):null;
      const n=Number(lines[i]),comment=(lines[i+1]||'').trim(),atoms=[];
      if(!n||i+2+n>lines.length)bad('This XYZ file is cut off.');
      for(let k=0;k<n;k++){
        const f=lines[i+2+k].trim().split(/\s+/);
        if(f.length<4||!f.slice(1,4).every(v=>NUM.test(v)))bad('Line '+(i+3+k)+' is not a valid XYZ atom.');
        atoms.push({element:f[0],x:Number(f[1]),y:Number(f[2]),z:Number(f[3]),extra:f.slice(4).join(' ')});
      }
      frames.push({comment,formula:formula(atoms),atoms});i+=2+n;
    }
    return frames.length?frames:null;
  }
  window.ConvertMolecule=async function(file,ext,target){
    if(file.size>LIMIT)bad('This file is too large to read here.');
    const b=new Uint8Array(await file.arrayBuffer());
    if(b.includes(0))bad('This is not a text molecule file.');
    const lines=new TextDecoder().decode(b).replace(/^\uFEFF/,'').split(/\r\n|\r|\n/);
    if(ext==='xyz'){
      const frames=xyz(lines);
      if(frames){
        if(target==='json')return json({frames});
        return csv([['frame','atom','element','x','y','z','extra'],...frames.flatMap((f,i)=>f.atoms.map((a,k)=>[i+1,k+1,a.element,a.x,a.y,a.z,a.extra]))]);
      }
      // otherwise a plain point list: three or more numbers on every line
      const points=lines.filter(l=>l.trim()&&!/^\s*(#|\/\/)/.test(l)).map(l=>l.trim().split(/[\s,;]+/));
      if(!points.length||!points.every(f=>f.length>=3&&f.every(v=>NUM.test(v))))bad('This is neither a molecule XYZ file nor a list of x y z points.');
      const width=points.reduce((m,f)=>Math.max(m,f.length),0),cols=Array.from({length:width},(_,i)=>['x','y','z'][i]||'column'+(i+1));
      if(target==='json')return json({points:points.map(f=>Object.fromEntries(f.map((v,i)=>[cols[i],Number(v)])))});
      return csv([cols,...points]);
    }
    const mols=ext==='mol'?[molfile(lines,1)]:sdf(lines);
    if(target==='json')return json({molecules:mols});
    const keys=[...new Set(mols.flatMap(m=>Object.keys(m.data||{})))];
    const base=['name','formula','atomCount','bondCount','charge','version'];
    return csv([[...base,...keys.map(k=>base.includes(k)?'data_'+k:k)],...mols.map(m=>[...base.map(k=>m[k]),...keys.map(k=>m.data?.[k]??'')])]);
  };
})();
