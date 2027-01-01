// VASP POSCAR/CONTCAR, CASTEP cell, DFTB+ gen, XCrySDen XSF and AutoDock PDBQT structures to CIF, PDB, XYZ or CSV
(function(){
  const bad=m=>{throw Error(m);};
  const EL='X H He Li Be B C N O F Ne Na Mg Al Si P S Cl Ar K Ca Sc Ti V Cr Mn Fe Co Ni Cu Zn Ga Ge As Se Br Kr Rb Sr Y Zr Nb Mo Tc Ru Rh Pd Ag Cd In Sn Sb Te I Xe Cs Ba La Ce Pr Nd Pm Sm Eu Gd Tb Dy Ho Er Tm Yb Lu Hf Ta W Re Os Ir Pt Au Hg Tl Pb Bi Po At Rn Fr Ra Ac Th Pa U Np Pu Am Cm Bk Cf Es Fm Md No Lr Rf Db Sg Bh Hs Mt Ds Rg Cn Nh Fl Mc Lv Ts Og'.split(' ');
  const symbol=s=>{if(!s)return null;const t=s[0].toUpperCase()+s.slice(1).toLowerCase();return EL.indexOf(t)>0?t:null;};
  const NUM=/^[+-]?(\d+\.?\d*|\.\d+)([eEdD][+-]?\d+)?$/;
  const num=s=>s!==undefined&&NUM.test(s)?Number(s.replace(/[dD]/,'e')):NaN;
  const words=l=>(l||'').trim().split(/\s+/).filter(Boolean);
  const triple=(l,what)=>{const v=words(l).slice(0,3).map(num);if(v.length<3||v.some(Number.isNaN))bad('Could not read '+what+'.');return v;};
  const mul=(f,m)=>[0,1,2].map(i=>f[0]*m[0][i]+f[1]*m[1][i]+f[2]*m[2][i]);
  const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
  const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
  const volume=m=>dot(m[0],cross(m[1],m[2]));
  const fractional=(p,m)=>{const v=volume(m);return [dot(p,cross(m[1],m[2]))/v,dot(p,cross(m[2],m[0]))/v,dot(p,cross(m[0],m[1]))/v];};
  function poscar(lines){
    const title=(lines[0]||'').trim();
    const scale=words(lines[1]).map(num).filter(v=>!Number.isNaN(v));
    if(scale.length!==1&&scale.length!==3)bad('This is not a POSCAR file (no scale factor on line 2).');
    let cell=[2,3,4].map(i=>triple(lines[i],'the lattice vectors'));
    let k=scale;
    if(scale.length===1){const s=scale[0]<0?Math.cbrt(-scale[0]/Math.abs(volume(cell))):scale[0];k=[s,s,s];}
    cell=cell.map(v=>v.map((x,i)=>x*k[i]));
    if(!(Math.abs(volume(cell))>1e-9))bad('The lattice vectors do not span a volume.');
    let i=5,names=null;
    if(!/^\d+$/.test(words(lines[i])[0]||'')){names=words(lines[i]);i++;}
    const counts=[];for(const w of words(lines[i])){if(!/^\d+$/.test(w))break;counts.push(Number(w));}
    if(!counts.length)bad('No atom counts were found.');
    i++;
    if(!names){names=words(title).slice(0,counts.length);if(names.length!==counts.length||!names.every(symbol))bad('This VASP 4 file does not name its elements, so they cannot be known.');}
    const species=names.map(n=>symbol(n.split(/[_\/.]/)[0]));
    if(species.length<counts.length||species.slice(0,counts.length).some(s=>!s))bad('The element names line could not be read.');
    if(/^\s*s/i.test(lines[i]||''))i++;
    const cartesian=/^\s*[ck]/i.test(lines[i]||'');i++;
    const total=counts.reduce((a,b)=>a+b,0);
    if(total>500000)bad('This structure is too large to convert here.');
    const atoms=[];
    counts.forEach((n,s)=>{for(let j=0;j<n;j++){const v=triple(lines[i++],'all '+total+' atom positions');atoms.push({element:species[s],p:cartesian?v.map((x,a)=>x*k[a]):mul(v,cell)});}});
    return [{title,cell,atoms}];
  }
  function xsf(lines){
    const L=lines.map(l=>l.trim()).filter(l=>l&&l[0]!=='#');
    const frames=[];let cell=null,title='';
    const atom=w=>{const v=w.slice(1,4).map(num),el=/^\d+$/.test(w[0])?EL[Number(w[0])]:symbol(w[0]);if(!el||v.length<3||v.some(Number.isNaN))bad('Could not read an atom line.');return {element:el,p:v};};
    for(let i=0;i<L.length;i++){
      const [key]=words(L[i]);
      if(key==='PRIMVEC'){cell=[1,2,3].map(j=>triple(L[i+j],'the lattice vectors'));i+=3;}
      else if(key==='PRIMCOORD'){
        const n=Number(words(L[i+1])[0]);if(!Number.isInteger(n)||n<1||n>500000)bad('Could not read the atom count.');
        const atoms=[];for(let j=0;j<n;j++)atoms.push(atom(words(L[i+2+j])));
        frames.push({title,cell,atoms});i+=1+n;
      }else if(key==='ATOMS'){
        const atoms=[];while(i+1<L.length&&/^([A-Z][a-z]?|\d+)\s+[-+.\d]/.test(L[i+1]))atoms.push(atom(words(L[++i])));
        if(atoms.length)frames.push({title,cell:null,atoms});
      }else if(key.startsWith('BEGIN_BLOCK')||key.startsWith('BEGIN_DATAGRID')){
        const end=key.replace('BEGIN','END');while(i<L.length&&words(L[i])[0]!==end)i++;
      }
    }
    if(!frames.length)bad('No atom positions were found in this XSF file.');
    return frames;
  }
  function castep(lines){
    const L=lines.map(l=>l.split(/[#!;]/)[0].trim()).filter(Boolean),blocks={};
    for(let i=0;i<L.length;i++){
      const m=/^%block\s+(\S+)/i.exec(L[i]);if(!m)continue;
      const body=[];for(i++;i<L.length&&!/^%endblock/i.test(L[i]);i++)body.push(L[i]);
      if(i>=L.length)bad('A %BLOCK in this file is never closed.');
      blocks[m[1].toLowerCase()]=body;
    }
    const units=body=>{if(body.length&&!/\d/.test(body[0])){const u=body.shift().toLowerCase();if(u==='bohr'||u==='a0')return 0.529177210903;if(u!=='ang')bad('Unsupported length unit "'+u+'".');}return 1;};
    let cell;
    if(blocks.lattice_cart){
      const b=blocks.lattice_cart,k=units(b);
      cell=[0,1,2].map(i=>triple(b[i],'the lattice vectors').map(v=>v*k));
    }else if(blocks.lattice_abc){
      const b=blocks.lattice_abc,k=units(b),len=triple(b[0],'the cell lengths').map(v=>v*k),ang=triple(b[1],'the cell angles').map(v=>v*Math.PI/180);
      const [ca,cb,cg]=ang.map(Math.cos),sg=Math.sin(ang[2]),cy=(ca-cb*cg)/sg;
      cell=[[len[0],0,0],[len[1]*cg,len[1]*sg,0],[len[2]*cb,len[2]*cy,len[2]*Math.sqrt(1-cb*cb-cy*cy)]];
    }else bad('This is not a CASTEP cell file (no lattice block).');
    if(!(Math.abs(volume(cell))>1e-9))bad('The lattice vectors do not span a volume.');
    const frac=blocks.positions_frac,abs=blocks.positions_abs;
    if(!frac&&!abs)bad('No POSITIONS block was found.');
    const body=frac||abs,k=frac?1:units(body);
    const atoms=body.map(l=>{
      const w=words(l),el=/^\d+$/.test(w[0])?EL[Number(w[0])]:symbol(w[0].split(/[:_]/)[0]);
      const v=w.slice(1,4).map(num);if(!el||v.length<3||v.some(Number.isNaN))bad('Could not read an atom position.');
      return {element:el,p:frac?mul(v,cell):v.map(x=>x*k)};
    });
    return [{title:'',cell,atoms}];
  }
  // DFTB+ geometry
  function gen(lines){
    const L=lines.map(l=>l.split('#')[0].trim()).filter(Boolean);
    const [n,kind]=words(L[0]),total=Number(n),k=(kind||'').toUpperCase();
    if(!Number.isInteger(total)||total<1||total>500000||!['C','S','F'].includes(k))bad('This is not a supported DFTB+ .gen file.');
    const names=words(L[1]).map(symbol);
    if(!names.length||names.some(s=>!s))bad('The element names line could not be read.');
    const raw=[];
    for(let i=0;i<total;i++){const w=words(L[2+i]);const el=names[Number(w[1])-1],v=w.slice(2,5).map(num);if(!el||v.length<3||v.some(Number.isNaN))bad('Could not read an atom line.');raw.push({element:el,p:v});}
    let cell=null;
    if(k!=='C'){
      const origin=triple(L[2+total],'the origin');
      cell=[0,1,2].map(i=>triple(L[3+total+i],'the lattice vectors'));
      if(!(Math.abs(volume(cell))>1e-9))bad('The lattice vectors do not span a volume.');
      // fractional positions count from the origin
      if(k==='F')for(const a of raw)a.p=mul(a.p,cell).map((v,i)=>v+origin[i]);
    }
    return [{title:'',cell,atoms:raw}];
  }
  const AD={A:'C',NA:'N',NS:'N',OA:'O',OS:'O',SA:'S',HD:'H',HS:'H',G:'C',GA:'C',J:'C',Q:'C'};
  function pdbqt(lines){
    const frames=[];let atoms=[];
    const end=()=>{if(atoms.length){frames.push({title:'',cell:null,atoms});atoms=[];}};
    for(const line of lines){
      if(/^(MODEL|ENDMDL)/.test(line)){end();continue;}
      if(!/^(ATOM  |HETATM)/.test(line))continue;
      const p=[30,38,46].map(a=>num(line.slice(a,a+8).trim()));
      if(p.some(Number.isNaN))bad('Could not read an atom position.');
      const type=line.slice(77,80).trim();
      const element=symbol(AD[type.toUpperCase()]||type)||bad('Unknown AutoDock atom type "'+type+'".');
      atoms.push({element,p,line,type,charge:line.slice(70,76).trim()});
      if(atoms.length>500000)bad('This structure is too large to convert here.');
    }
    end();
    if(!frames.length)bad('No ATOM records were found.');
    return frames;
  }
  const f8=v=>v.toFixed(8);
  function xyz(frames){
    return frames.map(f=>f.atoms.length+'\n'+(f.cell?'Lattice="'+f.cell.flat().map(f8).join(' ')+'" Properties=species:S:1:pos:R:3':f.title.replace(/[\r\n]+/g,' '))+'\n'+f.atoms.map(a=>a.element+' '+a.p.map(f8).join(' ')).join('\n')+'\n').join('');
  }
  function cif(frames){
    return frames.map((f,n)=>{
      if(!f.cell)bad('This structure has no unit cell, so it cannot be written as CIF. Choose XYZ or CSV.');
      const len=f.cell.map(v=>Math.hypot(...v));
      const angle=(i,j)=>Math.acos(dot(f.cell[i],f.cell[j])/(len[i]*len[j]))*180/Math.PI;
      const count={};
      return ['data_structure_'+(n+1),...['a','b','c'].map((k,i)=>'_cell_length_'+k+' '+len[i].toFixed(8)),
        '_cell_angle_alpha '+angle(1,2).toFixed(8),'_cell_angle_beta '+angle(0,2).toFixed(8),'_cell_angle_gamma '+angle(0,1).toFixed(8),
        "_symmetry_space_group_name_H-M 'P 1'",'_symmetry_Int_Tables_number 1','loop_','_symmetry_equiv_pos_as_xyz',"'x, y, z'",
        'loop_','_atom_site_label','_atom_site_type_symbol','_atom_site_fract_x','_atom_site_fract_y','_atom_site_fract_z',
        ...f.atoms.map(a=>{count[a.element]=(count[a.element]||0)+1;return a.element+count[a.element]+' '+a.element+' '+fractional(a.p,f.cell).map(f8).join(' ');})].join('\n')+'\n';
    }).join('\n');
  }
  // keep the PDB columns, drop the AutoDock charge and type, write the element
  const pdb=frames=>frames.map((f,n)=>(frames.length>1?'MODEL     '+String(n+1).padStart(4)+'\n':'')+f.atoms.map(a=>a.line.slice(0,66).padEnd(76)+a.element.toUpperCase().padStart(2)).join('\n')+'\n'+(frames.length>1?'ENDMDL\n':'')).join('')+'END\n';
  window.ConvertAtomistic=async function(file,target){
    if(file.size>100*1024*1024)bad('This file is too large (100 MB limit).');
    const bytes=new Uint8Array(await file.arrayBuffer());
    if(bytes.subarray(0,4096).includes(0))bad('This is a binary file, not a text structure.');
    const ext=file.name.split('.').pop().toLowerCase();
    const lines=new TextDecoder().decode(bytes).replace(/^\uFEFF/,'').split(/\r\n?|\n/);
    const frames=(ext==='pdbqt'?pdbqt:ext==='xsf'||ext==='axsf'?xsf:ext==='cell'?castep:ext==='gen'?gen:poscar)(lines);
    if(!frames[0].atoms.length)bad('No atoms were found.');
    if(target==='xyz')return new Blob([xyz(frames)],{type:'chemical/x-xyz'});
    if(target==='cif')return new Blob([cif(frames)],{type:'chemical/x-cif'});
    if(target==='pdb')return new Blob([pdb(frames)],{type:'chemical/x-pdb'});
    const q=ext==='pdbqt';
    const rows=[['frame','element','x','y','z',...(q?['charge','autodock_type']:[])]];
    frames.forEach((f,n)=>{for(const a of f.atoms)rows.push([n+1,a.element,...a.p.map(v=>Number(v.toFixed(8))),...(q?[a.charge,a.type]:[])]);});
    return new Blob([rows.map(r=>r.join(',')).join('\r\n')+'\r\n'],{type:'text/csv'});
  };
})();
