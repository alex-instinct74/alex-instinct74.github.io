// SHELX crystal structures (.res .ins) to CIF, XYZ or CSV
(function(){
  const bad=m=>{throw Error(m);};
  const KEY=new Set('TITL CELL ZERR LATT SYMM SFAC DISP UNIT LAUE REM MORE TIME OMIT SHEL BASF TWIN EXTI SWAT HOPE MERG SPEC RESI MOVE ANIS AFIX HFIX FRAG FEND EXYZ EADP EQIV PART CONN BIND FREE DFIX DANG BUMP SAME SADI CHIV FLAT DELU SIMU DEFS ISOR NCSY SUMP L.S. CGLS BLOC DAMP STIR WPDB FCF BOND CONF MPLA RTAB HTAB LIST ACTA SIZE TEMP WGHT FVAR BEDE LONE HKLF END RIGU NEUT WIGL ANSC ANSR ABIN PLAN FMAP GRID TREF PATT TEXP PSEE HPLC TRIK PHAN VECT NTRY ESEL EGEN INIT ANSR SOLE MIND FIND SEED PSMF SKIP'.split(' '));
  const EL='X H He Li Be B C N O F Ne Na Mg Al Si P S Cl Ar K Ca Sc Ti V Cr Mn Fe Co Ni Cu Zn Ga Ge As Se Br Kr Rb Sr Y Zr Nb Mo Tc Ru Rh Pd Ag Cd In Sn Sb Te I Xe Cs Ba La Ce Pr Nd Pm Sm Eu Gd Tb Dy Ho Er Tm Yb Lu Hf Ta W Re Os Ir Pt Au Hg Tl Pb Bi Po At Rn Fr Ra Ac Th Pa U Np Pu Am Cm Bk Cf D'.split(' ');
  const symbol=s=>{const m=/^\$?([A-Za-z]{1,2})/.exec(s);if(!m)return null;const t=m[1][0].toUpperCase()+m[1].slice(1).toLowerCase();return EL.indexOf(t)>0?t:null;};
  const NUM=/^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/;
  const CENTRE={1:[[0,0,0]],2:[[0,0,0],[6,6,6]],3:[[0,0,0],[8,4,4],[4,8,8]],4:[[0,0,0],[0,6,6],[6,0,6],[6,6,0]],5:[[0,0,0],[0,6,6]],6:[[0,0,0],[6,0,6]],7:[[0,0,0],[6,6,0]]};
  // a symmetry operator such as "0.5-X, Y, Z+1/2" as a rotation and a shift in twelfths
  function operator(text){
    const rows=text.split(',');if(rows.length!==3)bad('Could not read a SYMM line.');
    return rows.map(row=>{
      const r=[0,0,0];let t=0,used=0;const s=row.replace(/\s+/g,'').toUpperCase();
      for(const m of s.matchAll(/([+-]?)(?:([XYZ])|(\d+(?:\.\d+)?|\.\d+)(?:\/(\d+))?)/g)){
        used+=m[0].length;const sign=m[1]==='-'?-1:1;
        if(m[2])r['XYZ'.indexOf(m[2])]+=sign;else t+=sign*Number(m[3])/(m[4]?Number(m[4]):1);
      }
      if(used!==s.length||!r.some(v=>v))bad('Could not read a SYMM line.');
      return [...r,((Math.round(t*12)%12)+12)%12];
    });
  }
  const FRACTION=['','1/12','1/6','1/4','1/3','5/12','1/2','7/12','2/3','3/4','5/6','11/12'];
  const format=op=>op.map(([a,b,c,t])=>{
    let s='';[a,b,c].forEach((v,i)=>{if(v)s+=(v<0?'-':s?'+':'')+'xyz'[i];});
    return t?s+'+'+FRACTION[t]:s;
  }).join(', ');
  function read(text){
    const lines=[];
    const raw=text.replace(/^\uFEFF/,'').split(/\r\n?|\n/);
    for(let i=0;i<raw.length;i++){
      let l=raw[i];
      if(/^\s/.test(l)||!l)continue;
      if(!/^(TITL|REM)/i.test(l)){
        l=l.split('!')[0].trimEnd();
        while(l.endsWith('=')&&i+1<raw.length)l=l.slice(0,-1)+' '+raw[++i].split('!')[0].trimEnd();
      }
      lines.push(l);
    }
    let cell=null,latt=1,title='',sfac=[],residue=0,part=0;const symm=[],atoms=[],fvar=[];
    for(const line of lines){
      const w=line.trim().split(/\s+/),key=w[0].toUpperCase().split('_')[0];
      if(key==='END'||key==='HKLF')break;
      if(key==='TITL')title=line.slice(4).trim();
      else if(key==='CELL'){cell=w.slice(2,8).map(Number);if(cell.length!==6||cell.some(v=>!(v>0)))bad('The CELL line could not be read.');}
      else if(key==='LATT'){latt=Number(w[1]);if(!CENTRE[Math.abs(latt)])bad('The LATT line could not be read.');}
      else if(key==='SYMM')symm.push(operator(line.trim().slice(4)));
      else if(key==='SFAC'){
        if(w.length>2&&NUM.test(w[2]))sfac.push(symbol(w[1]));
        else for(const s of w.slice(1))sfac.push(symbol(s));
      }else if(key==='FVAR')fvar.push(...w.slice(1).map(Number));
      else if(key==='RESI'){const n=w.slice(1).find(v=>/^-?\d+$/.test(v));residue=n?Number(n):0;}
      else if(key==='PART')part=Number(w[1])||0;
      else if(!KEY.has(key)&&w.length>=5&&/^-?\d+$/.test(w[1])&&w.slice(2,5).every(v=>NUM.test(v))){
        const element=sfac[Math.abs(Number(w[1]))-1];
        if(!element)bad('Atom '+w[0]+' refers to an element that SFAC does not name.');
        // 10+value fixes a parameter; 10m+p ties it to free variable m
        const value=v=>{
          const m=Math.round(v/10);if(m===0)return v;const p=v-10*m;
          if(Math.abs(m)===1)return p;
          const f=fvar[Math.abs(m)-1];if(f===undefined)bad('Atom '+w[0]+' uses a free variable that FVAR does not give.');
          return m>0?p*f:p*(f-1);
        };
        const u=w.slice(6).map(Number);
        atoms.push({label:w[0]+(residue?'_'+residue:''),element,fract:w.slice(2,5).map(v=>Number(value(Number(v)).toFixed(6))),
          occupancy:w.length>5?Number(value(Number(w[5])).toFixed(5)):1,
          uiso:u.length===1&&u[0]>0&&u[0]<5?u[0]:null,uaniso:u.length===6?u:null,part});
      }
      if(atoms.length>100000)bad('This structure is too large to convert here.');
    }
    if(!cell)bad('This is not a SHELX structure file (no CELL line).');
    if(!atoms.length)bad('No atoms were found.');
    let ops=[[[1,0,0,0],[0,1,0,0],[0,0,1,0]],...symm];
    if(latt>0)ops=ops.concat(ops.map(op=>op.map(([a,b,c,t])=>[-a||0,-b||0,-c||0,(12-t)%12])));
    const all=[];for(const shift of CENTRE[Math.abs(latt)])for(const op of ops)all.push(op.map((r,i)=>[r[0],r[1],r[2],(r[3]+shift[i])%12]));
    return {title,cell,operators:all.map(format),atoms};
  }
  // fractional to Cartesian, with a along x and b in the xy plane
  function cartesian([a,b,c,al,be,ga]){
    const [ca,cb,cg]=[al,be,ga].map(v=>Math.cos(v*Math.PI/180)),sg=Math.sin(ga*Math.PI/180);
    const cy=c*(ca-cb*cg)/sg,cx=c*cb;
    return f=>[a*f[0]+b*cg*f[1]+cx*f[2],b*sg*f[1]+cy*f[2],Math.sqrt(c*c-cx*cx-cy*cy)*f[2]];
  }
  const f6=v=>v.toFixed(6);
  window.ConvertShelx=async function(file,target){
    if(file.size>20*1024*1024)bad('This file is too large (20 MB limit).');
    const bytes=new Uint8Array(await file.arrayBuffer());
    if(bytes.includes(0))bad('This is a binary file, not a SHELX structure.');
    const s=read(new TextDecoder().decode(bytes));
    if(target==='xyz'){
      const at=cartesian(s.cell);
      return new Blob([s.atoms.length+'\n'+(s.title.replace(/[\r\n]+/g,' ')+' (asymmetric unit)').trim()+'\n'+s.atoms.map(a=>a.element+' '+at(a.fract).map(f6).join(' ')).join('\n')+'\n'],{type:'chemical/x-xyz'});
    }
    const quote=v=>/[\s'"#_$;\[\]]/.test(v)?"'"+v.replace(/'/g,'')+"'":v;
    if(target==='cif'){
      const aniso=s.atoms.filter(a=>a.uaniso);
      return new Blob([['data_shelx',...['length_a','length_b','length_c','angle_alpha','angle_beta','angle_gamma'].map((k,i)=>'_cell_'+k+' '+s.cell[i]),
        'loop_','_symmetry_equiv_pos_as_xyz',...s.operators.map(o=>"'"+o+"'"),
        'loop_','_atom_site_label','_atom_site_type_symbol','_atom_site_fract_x','_atom_site_fract_y','_atom_site_fract_z','_atom_site_occupancy','_atom_site_U_iso_or_equiv',
        ...s.atoms.map(a=>[quote(a.label),a.element,...a.fract.map(f6),a.occupancy,a.uiso??'.'].join(' ')),
        ...(aniso.length?['loop_','_atom_site_aniso_label','_atom_site_aniso_U_11','_atom_site_aniso_U_22','_atom_site_aniso_U_33','_atom_site_aniso_U_23','_atom_site_aniso_U_13','_atom_site_aniso_U_12',...aniso.map(a=>[quote(a.label),...a.uaniso].join(' '))]:[])].join('\n')+'\n'],{type:'chemical/x-cif'});
    }
    const cell=v=>{let c=String(v);if(typeof v==='string'&&/^[=+\-@\t\r]/.test(c))c="'"+c;return /[",\r\n]/.test(c)?'"'+c.replace(/"/g,'""')+'"':c;};
    return new Blob([[['label','element','fract_x','fract_y','fract_z','occupancy','u_iso','part'],...s.atoms.map(a=>[a.label,a.element,...a.fract,a.occupancy,a.uiso??'',a.part])].map(r=>r.map(cell).join(',')).join('\r\n')+'\r\n'],{type:'text/csv'});
  };
})();
