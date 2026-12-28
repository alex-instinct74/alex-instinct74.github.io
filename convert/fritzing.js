// Fritzing sketches (.fzz): grouped parts list as CSV or JSON, read on this device
(function(){
  const bad=m=>{throw Error(m||'This is not a readable Fritzing .fzz sketch.');};
  // drawing aids and net symbols are not parts you can buy
  const SKIP=/^(WireModuleID|NoteModuleID|SchematicFrameModuleID|RulerModuleID|ViaModuleID|HoleModuleID|GroundModuleID|PowerModuleID|PowerLabelModuleID|NetLabelModuleID|JumperModuleID|GroundPlaneModuleID)$|LogoTextModuleID|LogoImageModuleID|LogoModuleID|NetLabel/;
  const cell=v=>{let s=String(v??'');if(typeof v==='string'&&/^[=+\-@\t\r]/.test(s))s="'"+s;return /[",\r\n]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s;};
  const xml=s=>{const d=new DOMParser().parseFromString(s.replace(/^\uFEFF/,''),'application/xml');if(d.getElementsByTagName('parsererror').length)bad();return d.documentElement;};
  const kids=(el,n)=>el?[...el.children].filter(c=>c.localName===n):[];
  window.ConvertFritzing=async function(file,target){
    if(file.size>60*1024*1024)bad('This file is too large to convert here.');
    let z;try{z=await window.JSZip.loadAsync(await file.arrayBuffer());}catch{bad();}
    const sketch=z.file(/\.fz$/i)[0];if(!sketch)bad('No Fritzing sketch was found inside this file.');
    const read=async f=>{const s=await f.async('string');if(s.length>40*1024*1024)bad('This file is too large to convert here.');return s;};
    const root=xml(await read(sketch));if(root.localName!=='module')bad();
    const titles=new Map();
    for(const f of z.file(/^part\..*\.fzp$/i).slice(0,500)){try{const t=kids(xml(await read(f)),'title')[0]?.textContent.trim();if(t)titles.set(f.name.slice(5).toLowerCase(),t);}catch{}}
    const groups=new Map();
    for(const i of kids(kids(root,'instances')[0],'instance')){
      const id=i.getAttribute('moduleIdRef')||'';if(SKIP.test(id))continue;
      const base=(i.getAttribute('path')||'').split(/[\\/]/).pop();
      const part=titles.get(base.replace(/^part\./i,'').toLowerCase())||base.replace(/^part\./,'').replace(/\.fzp$/i,'').replace(/_/g,' ')||id;
      const props=kids(i,'property').map(p=>[p.getAttribute('name'),p.getAttribute('value')]).filter(p=>p[0]&&p[1]);
      const spec=props.map(p=>p[0]+': '+p[1]).join('; '),key=id+'\n'+spec;
      if(!groups.has(key))groups.set(key,{quantity:0,part,properties:Object.fromEntries(props),spec,labels:[]});
      const g=groups.get(key);g.quantity++;g.labels.push(kids(i,'title')[0]?.textContent.trim()||'');
    }
    const parts=[...groups.values()];if(!parts.length)bad('This sketch has no parts to list.');
    if(target==='json')return new Blob([JSON.stringify({parts:parts.map(({spec,...p})=>p)},null,2)],{type:'application/json'});
    return new Blob(['\uFEFFquantity,part,properties,labels\r\n'+parts.map(p=>[p.quantity,p.part,p.spec,p.labels.join(' ')].map(cell).join(',')).join('\r\n')+'\r\n'],{type:'text/csv'});
  };
})();
