// Roche .sff reads to FASTQ/FASTA; GROMACS .gro and Tripos .mol2 structures to PDB, SDF, XYZ or CSV; on device
(function(){
  const fail=m=>{throw Error(m);};
  const cell=v=>{v=String(v);return /[",\r\n]/.test(v)?'"'+v.replace(/"/g,'""')+'"':v;};
  const text=(parts,type)=>new Blob(parts,{type:type||'text/plain'});
  function sff(b,target){
    const damaged='This SFF file is damaged or cut off.';
    if(b.length<31||String.fromCharCode(b[0],b[1],b[2],b[3])!=='.sff'||b[7]!==1)fail('This is not an SFF read file.');
    const d=new DataView(b.buffer,b.byteOffset,b.byteLength),td=new TextDecoder('latin1');
    const indexAt=d.getUint32(8)*4294967296+d.getUint32(12),indexLen=d.getUint32(16),reads=d.getUint32(20),headLen=d.getUint16(24),flows=d.getUint16(28);
    const pad=n=>n+(8-n%8)%8,out=[];let p=headLen,buf='';
    for(let r=0;r<reads;r++){
      if(indexLen&&p===indexAt)p+=pad(indexLen);
      if(p+16>b.length)fail(damaged);
      const rh=d.getUint16(p),nameLen=d.getUint16(p+2),n=d.getUint32(p+4),ql=d.getUint16(p+8),qr=d.getUint16(p+10),al=d.getUint16(p+12),ar=d.getUint16(p+14);
      const data=p+rh,size=pad(flows*2+n*3);
      if(rh<16+nameLen||data+flows*2+n*3>b.length)fail(damaged);
      const name=td.decode(b.subarray(p+16,p+16+nameLen));
      const from=Math.max(1,ql,al)-1,to=Math.min(qr||n,ar||n,n),at=data+flows*2+n;
      const seq=td.decode(b.subarray(at+from,at+Math.max(from,to)));
      if(target==='fasta')buf+='>'+name+'\n'+seq.replace(/.{1,60}/g,'$&\n');
      else{let q='';for(let i=from;i<to;i++)q+=String.fromCharCode(33+Math.min(93,b[at+n+i]));buf+='@'+name+'\n'+seq+'\n+\n'+q+'\n';}
      p=data+size;
      if(buf.length>1<<20){out.push(new Blob([buf]));buf='';}
    }
    if(!reads)fail('This SFF file holds no reads.');
    out.push(buf);return text(out);
  }
  const SYMBOLS=new Set('H He Li Be B C N O F Ne Na Mg Al Si P S Cl Ar K Ca Sc Ti V Cr Mn Fe Co Ni Cu Zn Ga Ge As Se Br Kr Rb Sr Y Zr Nb Mo Tc Ru Rh Pd Ag Cd In Sn Sb Te I Xe Cs Ba W Re Os Ir Pt Au Hg Tl Pb Bi'.split(' '));
  const cap=s=>s?s[0].toUpperCase()+s.slice(1).toLowerCase():'';
  function guess(name,res){
    const n=name.replace(/[^A-Za-z]/g,'');if(!n)return 'X';
    if(n.length>1&&n.toUpperCase()===res.replace(/[^A-Za-z]/g,'').toUpperCase()&&SYMBOLS.has(cap(n.slice(0,2))))return cap(n.slice(0,2));
    const one=n[0].toUpperCase();return SYMBOLS.has(one)?one:SYMBOLS.has(cap(n.slice(0,2)))?cap(n.slice(0,2)):'X';
  }
  function gro(s){
    const lines=s.split(/\r?\n/),frames=[];let i=0,total=0;
    const damaged='This GROMACS .gro file is damaged or cut off.';
    while(i<lines.length&&!(lines.slice(i).length<3&&lines.slice(i).every(l=>!l.trim()))){
      const title=lines[i].trim(),count=Number((lines[i+1]||'').trim());
      if(!Number.isInteger(count)||count<0||i+2+count>=lines.length)fail(frames.length?damaged:'This is not a GROMACS .gro structure.');
      const atoms=[],bonds=[];
      for(let k=0;k<count;k++){
        const l=lines[i+2+k],a=l.indexOf('.',20),z=l.indexOf('.',a+1),w=z-a;
        if(a<0||z<0)fail(damaged);
        const v=[0,1,2].map(c=>Number(l.slice(20+c*w,20+(c+1)*w))*10);
        if(!v.every(Number.isFinite))fail(damaged);
        const res=l.slice(5,10).trim(),name=l.slice(10,15).trim();
        atoms.push({id:k+1,name,res,resn:Number(l.slice(0,5))||0,el:guess(name,res),x:+v[0].toFixed(5),y:+v[1].toFixed(5),z:+v[2].toFixed(5)});
      }
      total+=count;if(total>2e6)fail('This structure file has too many atoms to convert here.');
      const box=(lines[i+2+count]||'').trim().split(/\s+/).map(Number);
      if(box.length<3||!box.every(Number.isFinite))fail(damaged);
      frames.push({title,atoms,bonds,box});i+=3+count;
    }
    if(!frames.length||!frames.some(f=>f.atoms.length))fail('No atoms were found in this file.');
    return frames;
  }
  function mol2(s){
    const mols=[];let m=null,section='',header=0,total=0;
    const damaged='This MOL2 file is damaged or cut off.';
    for(const raw of s.split(/\r?\n/)){
      const l=raw.trim();
      if(l.startsWith('@<TRIPOS>')){
        section=l.slice(9);
        if(section==='MOLECULE'){m={title:'',atoms:[],bonds:[],want:null};mols.push(m);header=0;}
        continue;
      }
      if(!m||l.startsWith('#'))continue;
      if(section==='MOLECULE'){if(header===0)m.title=l;else if(header===1)m.want=l.split(/\s+/).map(Number);header++;continue;}
      if(!l)continue;
      const f=l.split(/\s+/);
      if(section==='ATOM'){
        if(f.length<6)fail(damaged);
        const base=f[5].split('.')[0],el=/^[A-Z]/.test(base)&&SYMBOLS.has(cap(base))?cap(base):guess(f[1],(f[7]||'').replace(/\d+$/,''));
        const x=Number(f[2]),y=Number(f[3]),z=Number(f[4]);if(![x,y,z].every(Number.isFinite))fail(damaged);
        m.atoms.push({id:Number(f[0]),name:f[1],x,y,z,type:f[5],el,resn:Number(f[6])||1,res:(f[7]||'UNL').replace(/\d+$/,'')||'UNL',charge:f[8]===undefined?0:Number(f[8])||0});
        if(++total>1e6)fail('This file has too many atoms to convert here.');
      }else if(section==='BOND'){if(f.length<4)fail(damaged);m.bonds.push({a:Number(f[1]),b:Number(f[2]),type:f[3]});}
    }
    if(!mols.length)fail('This is not a Tripos MOL2 file.');
    for(const x of mols){
      if(x.want&&x.want[0]!==x.atoms.length)fail(damaged);
      if(x.want&&x.want.length>1&&x.want[1]!==x.bonds.length)fail(damaged);
      const ids=new Map(x.atoms.map((a,i)=>[a.id,i+1]));
      for(const b of x.bonds){b.a=ids.get(b.a);b.b=ids.get(b.b);if(!b.a||!b.b)fail(damaged);}
    }
    if(!mols.some(x=>x.atoms.length))fail('No atoms were found in this file.');
    return mols;
  }
  const num=(v,w,p)=>{const s=v.toFixed(p);if(s.length>w)fail('Coordinates are too large for this output. Try XYZ or CSV.');return s.padStart(w);};
  function pdb(frames){
    const out=[];
    frames.forEach((f,i)=>{
      if(frames.length>1)out.push('MODEL     '+String(i+1).padStart(4)+'\n');
      if(f.box&&f.box[0]>0){const v=f.box,a=[v[0],v[3]||0,v[4]||0],b=[v[5]||0,v[1],v[6]||0],c=[v[7]||0,v[8]||0,v[2]],len=x=>Math.hypot(...x),ang=(p,q)=>Math.acos((p[0]*q[0]+p[1]*q[1]+p[2]*q[2])/(len(p)*len(q)||1))*180/Math.PI;
        out.push('CRYST1'+[a,b,c].map(x=>num(len(x)*10,9,3)).join('')+[ang(b,c),ang(a,c),ang(a,b)].map(x=>num(x||90,7,2)).join('')+' P 1           1\n');}
      f.atoms.forEach((a,k)=>{
        const name=a.name.length<4&&a.el.length<2?(' '+a.name).padEnd(4):a.name.slice(0,4).padEnd(4);
        out.push('HETATM'+String((k+1)%100000).padStart(5)+' '+name+' '+a.res.slice(0,3).padStart(3)+' A'+String(a.resn%10000).padStart(4)+'    '+num(a.x,8,3)+num(a.y,8,3)+num(a.z,8,3)+'  1.00  0.00          '+(a.el==='X'?'':a.el.toUpperCase()).padStart(2)+'\n');
      });
      if(f.atoms.length<100000){const near=new Map();for(const b of f.bonds){for(const [x,y] of [[b.a,b.b],[b.b,b.a]]){if(!near.has(x))near.set(x,[]);near.get(x).push(y);}}
        for(const [x,ys] of near)for(let j=0;j<ys.length;j+=4)out.push('CONECT'+[x,...ys.slice(j,j+4)].map(n=>String(n).padStart(5)).join('')+'\n');}
      if(frames.length>1)out.push('ENDMDL\n');
    });
    out.push('END\n');return text(out,'chemical/x-pdb');
  }
  const ORDER={'1':1,'2':2,'3':3,ar:4,am:1};
  function sdf(mols){
    const out=[];
    for(const m of mols){
      const bonds=m.bonds.filter(b=>b.type!=='nc'),n=m.atoms.length,nb=bonds.length;
      out.push((m.title||'molecule').slice(0,80)+'\n  converter\n\n');
      if(n<1000&&nb<1000){
        out.push(String(n).padStart(3)+String(nb).padStart(3)+'  0  0  0  0  0  0  0  0999 V2000\n');
        for(const a of m.atoms)out.push(num(a.x,10,4)+num(a.y,10,4)+num(a.z,10,4)+' '+(a.el==='X'?'*':a.el).padEnd(3)+' 0  0  0  0  0  0  0  0  0  0  0  0\n');
        for(const b of bonds)out.push(String(b.a).padStart(3)+String(b.b).padStart(3)+String(ORDER[b.type]||1).padStart(3)+'  0\n');
      }else{
        out.push('  0  0  0     0  0            999 V3000\nM  V30 BEGIN CTAB\nM  V30 COUNTS '+n+' '+nb+' 0 0 0\nM  V30 BEGIN ATOM\n');
        m.atoms.forEach((a,i)=>out.push('M  V30 '+(i+1)+' '+(a.el==='X'?'*':a.el)+' '+a.x.toFixed(4)+' '+a.y.toFixed(4)+' '+a.z.toFixed(4)+' 0\n'));
        out.push('M  V30 END ATOM\nM  V30 BEGIN BOND\n');
        bonds.forEach((b,i)=>out.push('M  V30 '+(i+1)+' '+(ORDER[b.type]||1)+' '+b.a+' '+b.b+'\n'));
        out.push('M  V30 END BOND\nM  V30 END CTAB\n');
      }
      out.push('M  END\n$$$$\n');
    }
    return text(out,'chemical/x-mdl-sdfile');
  }
  window.ConvertStructure=async function(file,ext,target){
    if(file.size>192*1024*1024)fail('This file is too large to convert here.');
    if(ext==='sff')return sff(new Uint8Array(await file.arrayBuffer()),target);
    const s=await file.text(),frames=ext==='gro'?gro(s):mol2(s);
    if(target==='pdb')return pdb(frames);
    if(target==='sdf')return sdf(frames);
    if(target==='xyz')return text(frames.map(f=>f.atoms.length+'\n'+f.title+'\n'+f.atoms.map(a=>a.el+' '+a.x.toFixed(5)+' '+a.y.toFixed(5)+' '+a.z.toFixed(5)).join('\n')+'\n'),'chemical/x-xyz');
    const g=ext==='gro',out=[(g?'frame,atom,name,residue,residue_number,element,x_angstrom,y_angstrom,z_angstrom':'molecule,atom,name,type,residue,residue_number,element,x_angstrom,y_angstrom,z_angstrom,charge')+'\n'];
    frames.forEach((f,i)=>{for(const a of f.atoms)out.push((g?[i+1,a.id,a.name,a.res,a.resn,a.el,a.x,a.y,a.z]:[f.title||i+1,a.id,a.name,a.type,a.res,a.resn,a.el,a.x,a.y,a.z,a.charge]).map(cell).join(',')+'\n');});
    return text(out,'text/csv');
  };
})();
