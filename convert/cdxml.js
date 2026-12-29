// ChemDraw XML drawings (.cdxml) to SDF or MOL structure files
(function(){
  const bad=m=>{throw Error(m||'This is not a readable ChemDraw .cdxml drawing.');};
  const SYM='* H He Li Be B C N O F Ne Na Mg Al Si P S Cl Ar K Ca Sc Ti V Cr Mn Fe Co Ni Cu Zn Ga Ge As Se Br Kr Rb Sr Y Zr Nb Mo Tc Ru Rh Pd Ag Cd In Sn Sb Te I Xe Cs Ba La Ce Pr Nd Pm Sm Eu Gd Tb Dy Ho Er Tm Yb Lu Hf Ta W Re Os Ir Pt Au Hg Tl Pb Bi Po At Rn Fr Ra Ac Th Pa U Np Pu Am Cm Bk Cf Es Fm Md No Lr Rf Db Sg Bh Hs Mt Ds Rg Cn Nh Fl Mc Lv Ts Og'.split(' ');
  const kids=(el,n)=>[...el.children].filter(c=>c.localName===n);
  const at=(el,n)=>el.getAttribute(n);
  const label=n=>kids(n,'t').map(t=>t.textContent).join('').trim();
  // flatten one drawn fragment, expanding abbreviations such as Ph or Boc from the structure stored inside them
  function build(fragment,depth){
    if(depth>12)bad('The abbreviations in this drawing are nested too deeply.');
    const atoms=[],bonds=[],byId=new Map(),ends=[];
    for(const n of kids(fragment,'n')){
      const type=at(n,'NodeType')||'Element',inner=kids(n,'fragment')[0];
      if(type==='ExternalConnectionPoint'&&depth>0){const a={external:+(at(n,'ExternalConnectionNum')||0)};byId.set(at(n,'id'),a);ends.push(a);continue;}
      if(type==='MultiAttachment'||type==='VariableAttachment'||type==='LinkNode')bad('This drawing uses query features (variable attachment or link nodes) that a molecule file cannot hold.');
      if(inner&&(type==='Fragment'||type==='Nickname')){
        const sub=build(inner,depth+1);
        for(const a of sub.atoms)atoms.push(a);for(const b of sub.bonds)bonds.push(b);
        byId.set(at(n,'id'),{group:sub,used:0,order:(at(n,'BondOrdering')||'').split(/\s+/).filter(Boolean)});continue;
      }
      const p=(at(n,'p')||at(n,'xyz')||'0 0').split(/\s+/).map(Number);
      const num=+(at(n,'Element')||6);
      const a={symbol:SYM[num]||bad('Unknown element number '+num+'.'),x:p[0],y:p[1],charge:+(at(n,'Charge')||0),isotope:+(at(n,'Isotope')||0),h:at(n,'NumHydrogens'),radical:{Singlet:1,Doublet:2,Triplet:3}[at(n,'Radical')]||0,alias:''};
      if(type==='ExternalConnectionPoint'){a.symbol='*';a.h=null;}
      else if(type!=='Element'){
        // R-groups and unexpanded labels stay visible as named placeholder atoms
        a.symbol='*';a.alias=label(n)||type;a.h=null;
      }
      atoms.push(a);byId.set(at(n,'id'),a);
    }
    const resolve=(id,bondId)=>{
      const x=byId.get(id);if(!x)bad('A bond in this drawing points to a missing atom.');
      if(!x.group)return x;
      const ordered=x.group.ends.slice().sort((a,b)=>a.external-b.external);
      const i=x.order.indexOf(bondId),end=ordered[i>=0&&i<ordered.length?i:x.used];x.used++;
      if(!end||!end.atom)bad('An abbreviation in this drawing has no attachment point this converter can follow.');
      return end.atom;
    };
    for(const b of kids(fragment,'b')){
      const raw=at(b,'Order')||'1',display=at(b,'Display')||'';
      const type={'1':1,'2':2,'3':3,'1.5':4,any:8}[raw]||bad('This drawing has a '+raw+' bond, which this converter cannot write to a molecule file.');
      let a=resolve(at(b,'B'),at(b,'id')),e=resolve(at(b,'E'),at(b,'id')),stereo=0;
      if(a.external!==undefined){a.atom=e;continue;}
      if(e.external!==undefined){e.atom=a;continue;}
      // the first atom of a MOL stereo bond is the narrow end of the wedge
      if(/^(Wedge|WedgedHash|Hollow)/.test(display)&&type===1){stereo=display.startsWith('WedgedHash')?6:1;if(display.endsWith('End'))[a,e]=[e,a];}
      else if(display==='Wavy'&&type===1)stereo=4;
      bonds.push({a,b:e,type,stereo});
    }
    return {atoms,bonds,ends};
  }
  function read(text){
    const d=new DOMParser().parseFromString(text.replace(/^\uFEFF/,'').replace(/<!DOCTYPE[^>]*>/i,''),'application/xml'),root=d.documentElement;
    if(d.getElementsByTagName('parsererror').length||root.localName!=='CDXML')bad();
    const found=[];
    (function walk(el,depth){if(depth>40)bad();for(const c of el.children){if(c.localName==='fragment')found.push(c);else if(c.localName!=='n')walk(c,depth+1);}})(root,0);
    if(found.length>2000)bad('This drawing has too many separate structures to convert here.');
    const mols=found.map(f=>build(f,0)).filter(m=>m.atoms.length);
    if(!mols.length)bad('This drawing contains no chemical structures.');
    let sum=0,n=0;for(const m of mols)for(const b of m.bonds){const l=Math.hypot(b.a.x-b.b.x,b.a.y-b.b.y);if(l>0){sum+=l;n++;}}
    return {mols,scale:n?1.5/(sum/n):0.1};
  }
  const pad=(v,w)=>String(v).padStart(w);
  const ORGANIC=new Set('H B C N O F Si P S Cl Br I Se *'.split(' '));
  function molblock(m,scale){
    if(m.atoms.length>999||m.bonds.length>999)bad('A structure here has more than 999 atoms or bonds, too large for a MOL file.');
    const index=new Map(m.atoms.map((a,i)=>[a,i+1]));
    let s='\n  Convert          2D\n\n'+pad(m.atoms.length,3)+pad(m.bonds.length,3)+'  0  0  '+(m.bonds.some(b=>b.stereo===1||b.stereo===6)?1:0)+'  0  0  0  0  0999 V2000\n';
    for(const a of m.atoms){
      let valence=0;
      // a bare atom or ion drawn with no hydrogens must not gain implicit ones
      if(a.h!==null&&+a.h===0&&!m.bonds.some(b=>b.a===a||b.b===a))valence=15;
      else if(a.h!==null&&!ORGANIC.has(a.symbol)){const v=+a.h+m.bonds.reduce((t,b)=>t+(b.a===a||b.b===a?b.type:0),0);valence=v===0?15:Math.min(v,14);}
      s+=pad((a.x*scale).toFixed(4),10)+pad((-a.y*scale).toFixed(4),10)+pad('0.0000',10)+' '+a.symbol.padEnd(3)+' 0  0  0  0  0'+pad(valence,3)+'  0  0  0  0  0  0\n';
    }
    for(const b of m.bonds)s+=pad(index.get(b.a),3)+pad(index.get(b.b),3)+pad(b.type,3)+pad(b.stereo,3)+'\n';
    const prop=(code,list)=>{for(let i=0;i<list.length;i+=8){const part=list.slice(i,i+8);s+='M  '+code+pad(part.length,3)+part.map(([k,v])=>pad(k,4)+pad(v,4)).join('')+'\n';}};
    for(const a of m.atoms)if(a.alias)s+='A  '+pad(index.get(a),3)+'\n'+a.alias.replace(/\s+/g,' ')+'\n';
    prop('CHG',m.atoms.filter(a=>a.charge).map(a=>[index.get(a),a.charge]));
    prop('ISO',m.atoms.filter(a=>a.isotope).map(a=>[index.get(a),a.isotope]));
    prop('RAD',m.atoms.filter(a=>a.radical).map(a=>[index.get(a),a.radical]));
    return s+'M  END\n';
  }
  window.ConvertCdxml=async function(file,target){
    if(file.size>20*1024*1024)bad('This file is too large to convert here.');
    const {mols,scale}=read(await file.text());
    if(target==='mol'){if(mols.length>1)bad('This drawing has '+mols.length+' separate structures. Choose SDF to keep all of them.');return new Blob([molblock(mols[0],scale)],{type:'chemical/x-mdl-molfile'});}
    return new Blob([mols.map(m=>molblock(m,scale)+'$$$$\n').join('')],{type:'chemical/x-mdl-sdfile'});
  };
})();
