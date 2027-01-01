// Molecular structures from Gaussian input (.gjf .com), formatted checkpoint (.fchk), Molden (.molden) and PQR (.pqr)
(function(){
  const bad=m=>{throw Error(m);};
  const BOHR=0.529177210903;
  const EL='X H He Li Be B C N O F Ne Na Mg Al Si P S Cl Ar K Ca Sc Ti V Cr Mn Fe Co Ni Cu Zn Ga Ge As Se Br Kr Rb Sr Y Zr Nb Mo Tc Ru Rh Pd Ag Cd In Sn Sb Te I Xe Cs Ba La Ce Pr Nd Pm Sm Eu Gd Tb Dy Ho Er Tm Yb Lu Hf Ta W Re Os Ir Pt Au Hg Tl Pb Bi Po At Rn Fr Ra Ac Th Pa U Np Pu Am Cm Bk Cf Es Fm Md No Lr Rf Db Sg Bh Hs Mt Ds Rg Cn Nh Fl Mc Lv Ts Og'.split(' ');
  const symbol=s=>{const t=s[0].toUpperCase()+s.slice(1).toLowerCase();const i=EL.indexOf(t);return i>0?t:null;};
  const NUM=/^[+-]?(\d+\.?\d*|\.\d+)([eEdD][+-]?\d+)?$/;
  const num=s=>NUM.test(s)?Number(s.replace(/[dD]/,'e')):NaN;
  function gaussian(lines){
    let i=0;
    while(i<lines.length&&(!lines[i].trim()||lines[i].trim()[0]==='%'||lines[i].startsWith('!')))i++;
    if(!lines[i]||lines[i].trim()[0]!=='#')bad('This is not a Gaussian input file (no "#" route line).');
    let route='';while(i<lines.length&&lines[i].trim())route+=' '+lines[i++].trim();
    if(/geom\s*=\s*\(?[^\s)]*(allcheck|check|read)/i.test(route))bad('The geometry of this job is read from a checkpoint file, not written in the input.');
    i++;
    const title=[];while(i<lines.length&&lines[i].trim())title.push(lines[i++].trim());
    i++;
    if(!/^\s*-?\d+[\s,]+\d+/.test(lines[i]||''))bad('No charge and multiplicity line was found.');
    const factor=/units?\s*=?\s*\(?[^\s)]*(au|bohr)/i.test(route)?BOHR:1;
    const atoms=[];
    for(i++;i<lines.length&&lines[i].trim();i++){
      const f=lines[i].trim().split(/[\s,]+/);
      const m=/^([A-Za-z]{1,2}|\d{1,3})(?:-[^\s(]*)?(?:\([^)]*\))?$/.exec(f[0]);
      // an optional freeze flag can sit between the element and the coordinates
      let c=f.slice(1);if(c.length>=4&&/^-?\d+$/.test(c[0]))c=c.slice(1);
      const el=m&&(/^\d/.test(m[1])?EL[Number(m[1])]:symbol(m[1])||(/^(x|bq)$/i.test(m[1])?'X':null));
      const xyz=c.slice(0,3).map(num);
      if(!el||xyz.length<3||xyz.some(Number.isNaN))bad('Only Cartesian coordinates are supported (Z-matrix or unreadable atom line: "'+lines[i].trim().slice(0,60)+'").');
      atoms.push({element:el,x:xyz[0]*factor,y:xyz[1]*factor,z:xyz[2]*factor});
    }
    return {title:title.join(' '),atoms};
  }
  function fchk(lines){
    const block=label=>{
      const at=lines.findIndex(l=>l.startsWith(label));if(at<0)return null;
      const m=/N=\s*(\d+)\s*$/.exec(lines[at]);if(!m)return null;
      const n=Number(m[1]),out=[];if(n>3e6)bad('This checkpoint is too large to convert here.');
      for(let i=at+1;i<lines.length&&out.length<n;i++)for(const t of lines[i].trim().split(/\s+/))out.push(num(t));
      if(out.length!==n||out.some(Number.isNaN))bad('This checkpoint file is cut off or damaged.');
      return out;
    };
    const z=block('Atomic numbers'),c=block('Current cartesian coordinates');
    if(!z||!c||c.length!==3*z.length)bad('No molecular geometry was found in this formatted checkpoint.');
    return {title:(lines[0]||'').trim(),atoms:z.map((n,i)=>({element:EL[n]||'X',x:c[3*i]*BOHR,y:c[3*i+1]*BOHR,z:c[3*i+2]*BOHR}))};
  }
  function molden(lines){
    if(!lines.some(l=>/^\s*\[Molden Format\]/i.test(l)))bad('This is not a Molden file.');
    const at=lines.findIndex(l=>/^\s*\[Atoms\]/i.test(l));
    if(at<0)bad('This Molden file has no [Atoms] section.');
    const factor=/angs/i.test(lines[at])?1:BOHR;
    const t=lines.findIndex(l=>/^\s*\[Title\]/i.test(l));
    const atoms=[];
    for(let i=at+1;i<lines.length&&lines[i].trim()[0]!=='[';i++){
      const f=lines[i].trim().split(/\s+/);if(!f[0])continue;
      const n=Number(f[2]),xyz=f.slice(3,6).map(num);
      const el=symbol(f[0].replace(/[^A-Za-z].*$/,'')||'X')||EL[n];
      if(f.length<6||!el||xyz.some(Number.isNaN))bad('Could not read an atom line in the [Atoms] section.');
      atoms.push({element:el,x:xyz[0]*factor,y:xyz[1]*factor,z:xyz[2]*factor});
    }
    return {title:t>=0?(lines[t+1]||'').trim():'',atoms};
  }
  const IONS=new Set(['Na','Cl','Mg','Ca','Zn','Fe','Mn','Cu','Li','Br','K']);
  function pqr(lines){
    const atoms=[];
    for(const line of lines){
      if(!/^(ATOM|HETATM)/.test(line))continue;
      // wide serial numbers can run into the record name
      const f=line.replace(/^(ATOM|HETATM)/,'$1 ').trim().split(/\s+/);
      const v=f.slice(-5).map(num);
      if(f.length<10||v.some(Number.isNaN))bad('Could not read an ATOM line: fields must be separated by spaces.');
      const serial=f[1],name=f[2],residue=f[3],chain=f.length>10?f[4]:'',number=f[f.length-6];
      const letters=name.replace(/[^A-Za-z]/g,''),two=symbol(letters.slice(0,2)||'X');
      // ions are named like their residue; otherwise the first letter of the atom name is the element
      const element=two&&IONS.has(two)&&residue.replace(/[^A-Za-z]/g,'').toUpperCase()===letters.toUpperCase()?two:symbol(letters[0]||'X')||'X';
      atoms.push({record:f[0],serial,name,residue,chain,residue_number:number,element,x:v[0],y:v[1],z:v[2],charge:v[3],radius:v[4]});
    }
    return {title:'',atoms};
  }
  window.ConvertQuantumGeometry=async function(file,target){
    if(file.size>100*1024*1024)bad('This file is too large (100 MB limit).');
    const bytes=new Uint8Array(await file.arrayBuffer());
    if(bytes.subarray(0,4096).includes(0))bad('This is a binary file, not a text molecular structure.');
    const ext=file.name.split('.').pop().toLowerCase();
    const lines=new TextDecoder().decode(bytes).replace(/^\uFEFF/,'').split(/\r\n?|\n/);
    const read={gjf:gaussian,com:gaussian,fchk,fch:fchk,molden,pqr}[ext];
    const mol=read(lines);
    if(!mol.atoms.length)bad('No atoms were found.');
    if(mol.atoms.length>500000)bad('This structure is too large to convert here.');
    const fx=v=>v.toFixed(ext==='pqr'?4:8);
    if(target==='xyz')return new Blob([mol.atoms.length+'\n'+mol.title.replace(/[\r\n]+/g,' ')+'\n'+mol.atoms.map(a=>a.element+' '+fx(a.x)+' '+fx(a.y)+' '+fx(a.z)).join('\n')+'\n'],{type:'chemical/x-xyz'});
    const keys=ext==='pqr'?['record','serial','name','residue','chain','residue_number','element','x','y','z','charge','radius']:['element','x','y','z'];
    const cell=v=>{let c=String(v);if(typeof v==='string'&&/^[=+\-@\t\r]/.test(c))c="'"+c;return /[",\r\n]/.test(c)?'"'+c.replace(/"/g,'""')+'"':c;};
    return new Blob([[keys.join(','),...mol.atoms.map(a=>keys.map(k=>cell(k==='x'||k==='y'||k==='z'?Number(fx(a[k])):a[k])).join(','))].join('\r\n')+'\r\n'],{type:'text/csv'});
  };
})();
