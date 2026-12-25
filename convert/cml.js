// Chemical Markup Language (.cml) to SDF, XYZ, CSV or JSON, on device
(function(){
  const fail=m=>{throw Error(m);};
  const cell=v=>{v=String(v===undefined||v===null?'':v);return /[",\r\n]/.test(v)?'"'+v.replace(/"/g,'""')+'"':v;};
  function parseXml(text){
    const P=new DOMParser();
    let d=P.parseFromString(text,'application/xml');
    if(d.getElementsByTagName('parsererror').length){
      // some tools write several <molecule> elements with no wrapper
      d=P.parseFromString('<cml>'+text.replace(/^\uFEFF?\s*<\?xml[^>]*\?>/,'')+'</cml>','application/xml');
      if(d.getElementsByTagName('parsererror').length)fail('This file is not valid XML. It may be damaged or cut off.');
    }
    return d;
  }
  const kids=(e,n)=>Array.from(e.children).filter(c=>c.localName===n);
  const words=s=>s.trim().split(/\s+/);
  // atoms and bonds may be child elements, or parallel space-separated lists on the array element
  function items(arr,tag,names){
    if(!arr)return [];
    const list=kids(arr,tag);
    if(list.length)return list.map(e=>{const o={};for(const a of e.attributes)o[a.name]=a.value;return o;});
    const cols=names.filter(n=>arr.hasAttribute(n)).map(n=>[n,words(arr.getAttribute(n))]);
    if(!cols.length)return [];
    if(cols.some(c=>c[1].length!==cols[0][1].length))fail('The lists in this CML file have different lengths. It may be damaged.');
    return cols[0][1].map((_,i)=>Object.fromEntries(cols.map(c=>[c[0],c[1][i]])));
  }
  const num=v=>{const x=Number(v);if(v===''||!Number.isFinite(x))fail('This CML file has a bad number.');return x;};
  function molecule(m,n){
    const raw=items(kids(m,'atomArray')[0],'atom',['atomID','elementType','x3','y3','z3','x2','y2','formalCharge','isotope','isotopeNumber','hydrogenCount']);
    if(!raw.length)return null;
    if(raw.length>2e5)fail('This molecule is too large to convert here.');
    const ids=new Map();
    const atoms=raw.map((a,i)=>{
      const id=a.id||a.atomID||'a'+(i+1);if(ids.has(id))fail('This CML file repeats an atom id.');ids.set(id,i);
      if(!a.elementType||!/^[A-Za-z*]{1,3}$/.test(a.elementType))fail('An atom in this file has no element.');
      const three=a.x3!==undefined,two=a.x2!==undefined;
      return {id,element:a.elementType,dim:three?3:two?2:0,x:three?num(a.x3):two?num(a.x2):0,y:three?num(a.y3):two?num(a.y2):0,z:three?num(a.z3):0,
        charge:a.formalCharge===undefined?0:num(a.formalCharge),isotope:a.isotope===undefined&&a.isotopeNumber===undefined?0:Math.round(num(a.isotopeNumber!==undefined?a.isotopeNumber:a.isotope)),hydrogens:a.hydrogenCount===undefined?undefined:num(a.hydrogenCount)};
    });
    const orders={'1':1,S:1,'2':2,D:2,'3':3,T:3,A:4,'1.5':4};
    const bonds=items(kids(m,'bondArray')[0],'bond',['atomRef1','atomRef2','order']).map(b=>{
      const refs=b.atomRefs2!==undefined?words(b.atomRefs2):[b.atomRef1,b.atomRef2];
      if(refs.length!==2||!ids.has(refs[0])||!ids.has(refs[1]))fail('A bond in this file points to an atom that is not there.');
      const order=b.order===undefined?1:orders[b.order.trim()];if(!order)fail('This file has a bond type that is not supported ('+String(b.order).slice(0,8)+').');
      return {a:ids.get(refs[0]),b:ids.get(refs[1]),order};
    });
    const name=m.getAttribute('title')||(kids(m,'name')[0]||{}).textContent||m.getAttribute('id')||'molecule_'+n;
    return {name:name.replace(/\s+/g,' ').trim(),atoms,bonds};
  }
  function sdf(mols){
    const out=[];
    for(const m of mols){
      if(m.atoms.length>999||m.bonds.length>999)fail('SDF here holds at most 999 atoms and bonds per molecule. Try XYZ, CSV or JSON.');
      const dim=m.atoms.some(a=>a.dim===3)?'3D':'2D';
      const f=v=>{const s=v.toFixed(4);if(s.length>10)fail('A coordinate is too large for SDF. Try CSV.');return s.padStart(10);};
      const i3=v=>String(v).padStart(3);
      out.push(m.name.slice(0,80),'  Convert           '+dim,'',i3(m.atoms.length)+i3(m.bonds.length)+'  0  0  0  0  0  0  0  0999 V2000');
      for(const a of m.atoms)out.push(f(a.x)+f(a.y)+f(a.z)+' '+a.element.padEnd(3)+' 0  0  0  0  0  0  0  0  0  0  0  0');
      for(const b of m.bonds)out.push(i3(b.a+1)+i3(b.b+1)+i3(b.order)+'  0');
      for(const [tag,key] of [['CHG','charge'],['ISO','isotope']]){const l=m.atoms.map((a,i)=>[i+1,a[key]]).filter(x=>x[1]);for(let i=0;i<l.length;i+=8){const c=l.slice(i,i+8);out.push('M  '+tag+i3(c.length)+c.map(x=>' '+i3(x[0])+' '+i3(x[1])).join(''));}}
      out.push('M  END','$$$$');
    }
    return out.join('\n')+'\n';
  }
  window.ConvertCml=async function(file,target){
    if(file.size>32*1024*1024)fail('This file is too large to convert here.');
    const doc=parseXml(await file.text());
    const mols=[];for(const m of Array.from(doc.getElementsByTagName('*')).filter(e=>e.localName==='molecule')){const r=molecule(m,mols.length+1);if(r)mols.push(r);}
    if(!mols.length)fail('No molecules with atoms were found in this file.');
    if(target==='sdf')return new Blob([sdf(mols)],{type:'chemical/x-mdl-sdfile'});
    if(target==='xyz'){
      if(mols.some(m=>m.atoms.some(a=>a.dim!==3)))fail('This file has no 3D coordinates, so XYZ is not possible. Try SDF or CSV.');
      return new Blob([mols.map(m=>m.atoms.length+'\n'+m.name+'\n'+m.atoms.map(a=>a.element+' '+a.x+' '+a.y+' '+a.z+'\n').join('')).join('')],{type:'chemical/x-xyz'});
    }
    if(target==='json')return new Blob([JSON.stringify({molecules:mols.map(m=>({name:m.name,atoms:m.atoms.map(a=>({id:a.id,element:a.element,x:a.dim?a.x:null,y:a.dim?a.y:null,z:a.dim===3?a.z:null,charge:a.charge,isotope:a.isotope||null,hydrogenCount:a.hydrogens===undefined?null:a.hydrogens})),bonds:m.bonds.map(b=>({from:m.atoms[b.a].id,to:m.atoms[b.b].id,order:b.order===4?'aromatic':b.order}))}))})],{type:'application/json'});
    let s='molecule,atom,element,x,y,z,charge,bonded_to\n';
    for(const m of mols){const nb=m.atoms.map(()=>[]);for(const b of m.bonds){nb[b.a].push(m.atoms[b.b].id);nb[b.b].push(m.atoms[b.a].id);}
      m.atoms.forEach((a,i)=>{s+=[m.name,a.id,a.element,a.dim?a.x:'',a.dim?a.y:'',a.dim===3?a.z:'',a.charge,nb[i].join(' ')].map(cell).join(',')+'\n';});}
    return new Blob([s],{type:'text/csv'});
  };
})();
