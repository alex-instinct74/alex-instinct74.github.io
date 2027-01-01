// Simulink models and libraries (.slx) to a block list (CSV) or blocks and connections (JSON)
(function(){
  const bad=m=>{throw Error(m);};
  const kids=(e,tag)=>Array.from(e?e.children:[]).filter(c=>c.tagName===tag);
  const flat=s=>String(s).replace(/\s*\n\s*/g,' ');
  const LAYOUT=new Set(['Position','ZOrder','BlockRotation','BlockMirror','NameLocation','NamePlacement','ForegroundColor','BackgroundColor','ShowName','HideAutomaticName','FontName','FontSize','FontWeight','FontAngle','DropShadow','Orientation','Ports','LibraryVersion','SimscapeInstrumentationVariables']);
  const params=el=>{const o={};for(const p of kids(el,'P')){const n=p.getAttribute('Name');if(n)o[n]=p.hasAttribute('Ref')?'('+p.getAttribute('Ref')+')':p.textContent;}return o;};
  function xml(text){
    const d=new DOMParser().parseFromString(text,'text/xml');
    if(d.getElementsByTagName('parsererror').length)bad('The model inside this file is damaged.');
    return d.documentElement;
  }
  window.ConvertSlx=async function(file,target){
    if(file.size>100*1024*1024)bad('This model is too large (100 MB limit).');
    let zip;try{zip=await window.JSZip.loadAsync(await file.arrayBuffer());}catch(e){bad('This is not a Simulink .slx model or it is damaged.');}
    let total=0;
    const read=async name=>{const f=zip.file(name);if(!f)return null;const t=await f.async('string');total+=t.length;if(total>200*1024*1024)bad('This model is too large to convert here.');return xml(t);};
    let root=await read('simulink/systems/system_root.xml');
    let diagram=await read('simulink/blockdiagram.xml');
    if(!root&&diagram){const m=kids(diagram,'Model')[0]||kids(diagram,'Library')[0]||diagram;root=kids(m,'System')[0];}
    if(!root)bad('No Simulink block diagram was found in this file.');
    const blocks=[],connections=[],seen=new Set();
    async function walk(system,path,depth){
      const ref=system.getAttribute('Ref');
      if(ref){
        if(!/^system_[\w-]+$/.test(ref)||seen.has(ref))return;
        seen.add(ref);system=await read('simulink/systems/'+ref+'.xml');if(!system)return;
      }
      if(depth>60)bad('This model is nested too deeply to convert.');
      const bySid=new Map();
      for(const b of kids(system,'Block')){
        const all=params(b);for(const data of kids(b,'InstanceData'))Object.assign(all,params(data));
        const name=flat(b.getAttribute('Name')||''),sid=b.getAttribute('SID')||all.SID||'';
        delete all.SID;
        if(sid)bySid.set(sid,name);
        blocks.push({system:path||'(root)',name,type:b.getAttribute('BlockType')||'',source:flat(all.SourceBlock||''),sid,parameters:all});
        if(blocks.length>200000)bad('This model has too many blocks to convert here.');
        for(const sub of kids(b,'System'))await walk(sub,(path?path+'/':'')+name,depth+1);
      }
      for(const line of kids(system,'Line')){
        const end=(p,side)=>{
          if(p[side]!==undefined){const m=/^([^#]+)#(.+)$/.exec(p[side]);return m?{block:bySid.get(m[1])??('SID '+m[1]),port:m[2]}:{block:p[side],port:''};}
          if(p[side+'Block']!==undefined)return {block:flat(p[side+'Block']),port:p[side+'Port']||''};
          return null;
        };
        const top=params(line),from=end(top,'Src'),signal=flat(top.Name||'');
        const visit=el=>{
          const p=params(el),to=end(p,'Dst');
          if(to)connections.push({system:path||'(root)',from:from?from.block:'',fromPort:from?from.port:'',to:to.block,toPort:to.port,signal});
          for(const br of kids(el,'Branch'))visit(br);
        };
        visit(line);
      }
    }
    await walk(root,'',0);
    if(!blocks.length)bad('This model has no blocks to list.');
    if(target==='json'){
      const info=await read('metadata/mwcoreProperties.xml');
      const release=info?(info.getElementsByTagName('matlabRelease')[0]?.textContent||''):'';
      return new Blob([JSON.stringify({release,blocks,connections},null,2)],{type:'application/json'});
    }
    const cell=v=>{let c=String(v);if(/^[=+\-@\t\r]/.test(c))c="'"+c;return /[",\r\n]/.test(c)?'"'+c.replace(/"/g,'""')+'"':c;};
    const rows=[['system','block','type','library_source','sid','parameters']];
    for(const b of blocks)rows.push([b.system,b.name,b.type,b.source,b.sid,Object.entries(b.parameters).filter(([k])=>!LAYOUT.has(k)&&k!=='SourceBlock').map(([k,v])=>k+'='+flat(v)).join('; ')]);
    return new Blob([rows.map(r=>r.map(cell).join(',')).join('\r\n')+'\r\n'],{type:'text/csv'});
  };
})();
