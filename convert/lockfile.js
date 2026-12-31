// Package manager lock files (.lock, go.sum, Swift Package.resolved) to a list of exact
// versions, read on this device.
(function(){
  const bad=m=>{throw Error(m||'This is not a lock file of a kind that is recognised.');};
  const q=v=>{let s=String(v);if(/^[=+\-@\t\r]/.test(s))s="'"+s;return /[",\n\r]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s;};
  const row=(name,version,scope,source)=>({name,version:version==null?'':String(version),scope:scope||'',source:source||''});
  const unquote=s=>s.trim().replace(/^["']|["']$/g,'');
  // Cargo.lock, poetry.lock, uv.lock: TOML [[package]] tables
  function toml(text){
    const out=[];let cur=null,top=false;
    for(const line of text.split(/\r?\n/)){
      let m;
      if(line==='[[package]]'){cur=row('','');out.push(cur);top=true;continue;}
      if(line.startsWith('[')){top=false;if(cur&&line.startsWith('[package.source]'))top='source';continue;}
      if(top===true&&(m=/^(name|version)\s*=\s*"([^"]*)"/.exec(line)))cur[m[1]]=m[2];
      else if(top===true&&(m=/^category\s*=\s*"([^"]*)"/.exec(line)))cur.scope=m[1];
      else if(top===true&&(m=/^source\s*=\s*(.*)$/.exec(line)))cur.source=(/(?:registry|git|url|path|editable|virtual)\s*=\s*"([^"]*)"/.exec(m[1])||[])[1]||unquote(m[1]);
      else if(top==='source'&&(m=/^url\s*=\s*"([^"]*)"/.exec(line)))cur.source=m[1];
    }
    return out.filter(r=>r.name);
  }
  function yarn(text){
    const out=[];let cur=null;
    for(const line of text.split(/\r?\n/)){
      let m;
      if(line&&!/^[\s#]/.test(line)&&line.endsWith(':')){
        const spec=unquote(line.slice(0,-1)).split(',')[0].replace(/"/g,'').trim();
        const at=spec.indexOf('@',1);
        cur=spec==='__metadata'||at<0?null:row(spec.slice(0,at),'');
        if(cur)out.push(cur);
      }else if(cur&&(m=/^  version:?\s+(.*)$/.exec(line)))cur.version=unquote(m[1]);
      else if(cur&&(m=/^  (?:resolved|resolution:)\s+(.*)$/.exec(line)))cur.source=unquote(m[1]);
    }
    return out;
  }
  function gemfile(text){
    const out=[],direct=new Set();let section='',remote='';
    for(const line of text.split(/\r?\n/)){
      let m;
      if(/^\S/.test(line)){section=line.trim();remote='';}
      else if((m=/^  remote:\s*(.*)$/.exec(line)))remote=m[1];
      else if(/^(GEM|GIT|PATH|PLUGIN SOURCE)$/.test(section)&&(m=/^    (\S+) \(([^)]*)\)/.exec(line)))out.push(row(m[1],m[2],'',remote));
      else if(section==='DEPENDENCIES'&&(m=/^  ([^\s(!]+)/.exec(line)))direct.add(m[1]);
    }
    out.forEach(r=>{if(direct.has(r.name))r.scope='direct';});
    return out;
  }
  function podfile(text){
    const out=[];let inside=false;
    for(const line of text.split(/\r?\n/)){
      let m;
      if(/^\S/.test(line))inside=line==='PODS:';
      else if(inside&&(m=/^  - "?([^\s("]+) \(([^)]*)\)/.exec(line)))out.push(row(m[1],m[2]));
    }
    return out;
  }
  function pubspec(text){
    const out=[];let inside=false,cur=null;
    for(const line of text.split(/\r?\n/)){
      let m;
      if(/^\S/.test(line))inside=line==='packages:';
      else if(!inside)continue;
      else if((m=/^  (\S+):\s*$/.exec(line))){cur=row(unquote(m[1]),'');out.push(cur);}
      else if(cur&&(m=/^    (version|dependency|source):\s*(.*)$/.exec(line)))cur[m[1]==='dependency'?'scope':m[1]]=unquote(m[2]);
    }
    return out;
  }
  function json(d){
    if(Array.isArray(d.packages)&&('content-hash' in d||'packages-dev' in d))return [...d.packages.map(p=>row(p.name,p.version,'',p.source?.url||p.dist?.url)),...(d['packages-dev']||[]).map(p=>row(p.name,p.version,'dev',p.source?.url||p.dist?.url))];
    if(d._meta&&d.default)return ['default','develop'].flatMap(k=>Object.entries(d[k]||{}).map(([n,v])=>row(n,String(v.version||v.ref||'').replace(/^==/,''),k==='develop'?'dev':'',v.git||v.path||v.index)));
    if(d.nodes&&d.root){const direct=new Set(Object.values(d.nodes[d.root]?.inputs||{}).flat());return Object.entries(d.nodes).filter(([n,v])=>v.locked).map(([n,v])=>row(n,v.locked.rev||v.locked.narHash,direct.has(n)?'direct':'',v.locked.url||[v.locked.type,v.locked.owner,v.locked.repo].filter(Boolean).join('/')));}
    const pins=d.pins||d.object?.pins;
    if(Array.isArray(pins))return pins.map(p=>row(p.identity||p.package,p.state?.version||p.state?.branch||p.state?.revision,'',p.location||p.repositoryURL));
    return bad();
  }
  function gosum(text){
    const seen=new Map();
    for(const line of text.split(/\r?\n/)){
      const m=/^(\S+) (v[^\s/]+)(\/go\.mod)? (h1:\S+)$/.exec(line);if(!m){if(line.trim())bad('This .sum file is not a Go checksum list.');continue;}
      const key=m[1]+' '+m[2];let r=seen.get(key);
      // a version listed only for its go.mod was looked at but not downloaded
      if(!r)seen.set(key,r=row(m[1],m[2],'go.mod only'));
      if(!m[3]){r.scope='';r.source=m[4];}
    }
    return [...seen.values()];
  }
  window.ConvertLockFile=async function(file,target){
    if(file.size>15*1024*1024)bad('This file is too large to read here.');
    const text=(await file.text()).replace(/^\uFEFF/,''),ext=file.name.split('.').pop().toLowerCase();
    let list;
    if(ext==='sum')list=gosum(text);
    else if(/^\s*\{/.test(text)){let d;try{d=JSON.parse(text);}catch(e){bad('This lock file is not valid JSON.');}list=json(d);}
    else if(/^\[\[package\]\]\r?$/m.test(text))list=toml(text);
    else if(/^# yarn lockfile|^__metadata:/m.test(text))list=yarn(text);
    else if(/^PODS:\r?$/m.test(text))list=podfile(text);
    else if(/^(GEM|GIT|PATH)\r?\n\s+remote:/m.test(text))list=gemfile(text);
    else if(/^packages:\r?$/m.test(text)&&/^sdks:/m.test(text))list=pubspec(text);
    else bad();
    if(!list.length)bad('This lock file lists no packages.');
    if(target==='json')return new Blob([JSON.stringify(list,null,2)],{type:'application/json'});
    return new Blob(['\uFEFFname,version,scope,source\r\n'+list.map(r=>[r.name,r.version,r.scope,r.source].map(q).join(',')).join('\r\n')+'\r\n'],{type:'text/csv'});
  };
})();
