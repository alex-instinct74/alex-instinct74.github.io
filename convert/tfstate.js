// Terraform and OpenTofu state (.tfstate) to a resource inventory. Runs only on this device.
// Only addresses and identifiers are listed; resource attributes and sensitive outputs are left out.
(function(){
  const bad=m=>{throw new Error(m||'This is not a readable Terraform state file.');};
  const COLS=['address','module','mode','type','name','index','id','provider','status'];
  const text=v=>typeof v==='string'||typeof v==='number'?v:'';
  function address(module,mode,type,name,key){
    return (module?module+'.':'')+(mode==='data'?'data.':'')+type+'.'+name+(key===undefined?'':'['+JSON.stringify(key)+']');
  }
  function row(module,mode,type,name,key,id,provider,status){
    return {address:address(module,mode,type,name,key),module:module||'',mode,type,name,index:key===undefined?'':key,id,provider:provider||'',status:status||''};
  }
  function read(s){
    if(!s||typeof s!=='object'||typeof s.version!=='number')bad();
    const rows=[],outputs=[];
    const out=(module,o)=>{for(const [k,v] of Object.entries(o||{})){
      const r={name:(module?module+'.':'')+k};
      if(v&&v.sensitive){r.sensitive=true;r.value='(sensitive, not shown)';}else r.value=v&&v.value;
      outputs.push(r);}};
    if(Array.isArray(s.resources)){
      out('',s.outputs);
      for(const r of s.resources)for(const i of r.instances||[]){
        const a=i.attributes||i.attributes_flat||{};
        const hidden=(i.sensitive_attributes||[]).some(p=>Array.isArray(p)&&p[0]&&p[0].value==='id');
        rows.push(row(r.module,r.mode==='data'?'data':'managed',r.type,r.name,i.index_key,hidden?'(sensitive)':text(a.id),r.provider,i.deposed?'deposed':i.status));
      }
    }else if(Array.isArray(s.modules)){
      // the older layout used before Terraform 0.12
      for(const m of s.modules){
        const module=(m.path||[]).slice(1).map(p=>'module.'+p).join('.');
        out(module,m.outputs);
        for(const [k,r] of Object.entries(m.resources||{})){
          const p=k.split('.'),mode=p[0]==='data'?'data':'managed';if(mode==='data')p.shift();
          const key=p.length>2?(/^\d+$/.test(p[2])?Number(p[2]):p[2]):undefined;
          rows.push(row(module,mode,p[0],p[1],key,text(r.primary&&r.primary.id),r.provider,r.primary&&r.primary.tainted?'tainted':''));
        }
      }
    }else bad();
    return {state_version:s.version,terraform_version:s.terraform_version||'',serial:s.serial,outputs,resources:rows};
  }
  const cell=v=>{let s=String(v);if(/^[=+\-@\t\r]/.test(s)&&typeof v!=='number')s="'"+s;return /[",\r\n]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s;};
  window.ConvertTfstate=async function(file,target){
    if(file.size>40*1024*1024)bad('This state file is too large to open in a browser (40 MB limit).');
    let s;try{s=JSON.parse((await file.text()).replace(/^\uFEFF/,''));}catch(e){bad();}
    const d=read(s);
    if(target==='json')return new Blob([JSON.stringify(d,null,2)],{type:'application/json'});
    if(!d.resources.length)bad('This state file has no resources. Try JSON to see its outputs.');
    return new Blob([COLS.join(',')+'\r\n'+d.resources.map(r=>COLS.map(c=>cell(r[c])).join(',')).join('\r\n')+'\r\n'],{type:'text/csv'});
  };
})();
