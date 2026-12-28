// V8 / Chrome CPU profiles (.cpuprofile) to a per-function CSV or folded stacks for flame graphs
(function(){
  const bad=m=>{throw Error(m||'This is not a readable .cpuprofile file.');};
  window.ConvertCpuprofile=async function(file,target){
    if(file.size>200*1024*1024)bad('This file is too large to convert here.');
    let p;try{p=JSON.parse((await file.text()).replace(/^\uFEFF/,''));}catch{bad();}
    let nodes=p&&p.nodes;
    if(!nodes&&p&&p.head){ // older nested form
      nodes=[];const stack=[p.head];while(stack.length){const n=stack.pop();nodes.push({...n,callFrame:n,children:(n.children||[]).map(c=>c.id)});stack.push(...(n.children||[]));}
    }
    if(!Array.isArray(nodes)||!nodes.length)bad();
    const byId=new Map(nodes.map(n=>[n.id,n])),parent=new Map();
    for(const n of nodes)for(const c of n.children||[])parent.set(c,n.id);
    for(const n of nodes)if(n.parent!==undefined&&!parent.has(n.id))parent.set(n.id,n.parent);
    const self=new Map(),samples=p.samples||[],deltas=p.timeDeltas||(p.timestamps||[]).map((t,i,a)=>i+1<a.length?a[i+1]-t:0),timed=samples.length>0&&deltas.length>0;
    if(samples.length)for(let i=0;i<samples.length;i++)self.set(samples[i],(self.get(samples[i])||0)+(timed?Math.max(0,deltas[i]||0):1));
    else for(const n of nodes)if(n.hitCount)self.set(n.id,n.hitCount);
    if(!self.size)bad('This profile has no samples.');
    const label=n=>{const f=n.callFrame||{},name=f.functionName||'(anonymous)',line=f.lineNumber>=0?f.lineNumber+1:0;return {name,url:f.url||'',line};};
    const funcs=new Map(),folded=new Map();let total=0;
    for(const [id,time] of self){
      const chain=[];const seen=new Set();for(let k=id;byId.has(k)&&!seen.has(k);k=parent.get(k)){seen.add(k);chain.push(label(byId.get(k)));}
      if(!chain.length)continue;total+=time;chain.reverse();
      const once=new Set();
      chain.forEach((f,i)=>{if(f.name==='(root)')return;const key=f.name+'\0'+f.url+'\0'+f.line;let r=funcs.get(key);if(!r)funcs.set(key,r={...f,self:0,total:0});if(i===chain.length-1)r.self+=time;if(!once.has(key)){once.add(key);r.total+=time;}});
      const line=chain.filter(f=>f.name!=='(root)').map(f=>(f.url?f.name+' ('+f.url.split('/').pop()+(f.line?':'+f.line:'')+')':f.name).replace(/[;\r\n]/g,' ')).join(';');
      if(line)folded.set(line,(folded.get(line)||0)+time);
    }
    if(target==='txt')return new Blob([[...folded].map(([k,v])=>k+' '+v).join('\n')+'\n'],{type:'text/plain'});
    const unit=timed?'ms':'samples',val=v=>timed?(v/1000).toFixed(3):v,pct=v=>total?(v/total*100).toFixed(2):'0.00';
    const cell=v=>{let s=String(v);if(/^[=+\-@\t\r]/.test(s))s="'"+s;return /[",\r\n]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s;};
    const rows=[...funcs.values()].sort((a,b)=>b.self-a.self||b.total-a.total);
    return new Blob(['\uFEFF'+['function,url,line,self_'+unit+',self_pct,total_'+unit+',total_pct',...rows.map(r=>[cell(r.name),cell(r.url),r.line||'',val(r.self),pct(r.self),val(r.total),pct(r.total)].join(','))].join('\r\n')+'\r\n'],{type:'text/csv'});
  };
})();
