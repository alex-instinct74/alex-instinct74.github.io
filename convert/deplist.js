// Developer project files (.csproj .vbproj .fsproj .vcxproj .nuspec and Maven .pom) to a list of
// their packages, references and source files, read on this device.
(function(){
  const bad=m=>{throw Error(m||'This is not a readable project file.');};
  const q=v=>{let s=String(v);if(/^[=+\-@\t\r]/.test(s))s="'"+s;return /[",\n\r]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s;};
  const kids=(e,n)=>[...e.children].filter(c=>c.localName===n),kid=(e,n)=>kids(e,n)[0],txt=(e,n)=>kid(e,n)?.textContent.trim()||'';
  const all=(e,n)=>[...e.getElementsByTagNameNS('*',n)];
  const row=(kind,name,version,group,scope,condition)=>({kind,name,version:version||'',group:group||'',scope:scope||'',condition:condition||''});
  function pom(root){
    if(root.localName!=='project')bad('This is not a Maven POM.');
    const props=new Map(),parent=kid(root,'parent');
    for(const p of kids(root,'properties'))for(const c of p.children)props.set(c.localName,c.textContent.trim());
    const own=n=>txt(root,n)||(parent?txt(parent,n):'');
    props.set('project.version',own('version'));props.set('project.groupId',own('groupId'));props.set('project.artifactId',txt(root,'artifactId'));
    // fill in ${...} placeholders that this file defines itself
    const fill=(s,depth=0)=>s.replace(/\$\{([^}]+)\}/g,(m,k)=>props.has(k)&&depth<5?fill(props.get(k),depth+1):m);
    const out=[row('project',txt(root,'artifactId'),fill(own('version')),own('groupId'),txt(root,'packaging')||'jar')];
    if(parent)out.push(row('parent',txt(parent,'artifactId'),txt(parent,'version'),txt(parent,'groupId')));
    const deps=(holder,kind,condition)=>{for(const list of kids(holder,'dependencies'))for(const d of kids(list,'dependency'))out.push(row(kind,fill(txt(d,'artifactId')),fill(txt(d,'version')),fill(txt(d,'groupId')),[txt(d,'scope'),txt(d,'optional')==='true'?'optional':''].filter(Boolean).join(' '),condition));};
    const section=(holder,condition)=>{
      deps(holder,'dependency',condition);
      for(const m of kids(holder,'dependencyManagement'))deps(m,'managed dependency',condition);
      for(const build of kids(holder,'build'))for(const list of [...kids(build,'plugins'),...kids(build,'pluginManagement').flatMap(m=>kids(m,'plugins'))])for(const p of kids(list,'plugin'))out.push(row('plugin',fill(txt(p,'artifactId')),fill(txt(p,'version')),fill(txt(p,'groupId'))||'org.apache.maven.plugins','',condition));
    };
    section(root,'');
    for(const ps of kids(root,'profiles'))for(const p of kids(ps,'profile'))section(p,'profile '+txt(p,'id'));
    return out;
  }
  function nuspec(root){
    const meta=kid(root,'metadata');if(root.localName!=='package'||!meta)bad('This is not a NuGet package description.');
    const out=[row('package',txt(meta,'id'),txt(meta,'version'))];
    for(const d of all(meta,'dependency'))out.push(row('dependency',d.getAttribute('id'),d.getAttribute('version'),'','',d.parentElement.localName==='group'?d.parentElement.getAttribute('targetFramework'):''));
    for(const r of all(meta,'frameworkAssembly'))out.push(row('framework reference',r.getAttribute('assemblyName'),'','','',r.getAttribute('targetFramework')));
    for(const f of kids(root,'files').flatMap(x=>kids(x,'file')))out.push(row('file',f.getAttribute('src'),'',f.getAttribute('target')));
    return out;
  }
  const KINDS={PackageReference:'package',PackageVersion:'package version',ProjectReference:'project reference',Reference:'reference',FrameworkReference:'framework reference',COMReference:'COM reference',Compile:'source',ClCompile:'source',ClInclude:'header',ResourceCompile:'resource',EmbeddedResource:'resource',Content:'content',None:'other file',Page:'page'};
  function msbuild(root){
    if(root.localName!=='Project')bad('This is not an MSBuild project file.');
    const out=[];
    if(root.getAttribute('Sdk'))out.push(row('sdk',root.getAttribute('Sdk')));
    const cond=e=>[e.parentElement?.getAttribute('Condition'),e.getAttribute('Condition')].filter(Boolean).join(' and ');
    for(const e of root.getElementsByTagNameNS('*','*')){
      const n=e.localName,group=e.parentElement?.localName;
      if(group==='PropertyGroup'&&/^(TargetFrameworks?|TargetFrameworkVersion|OutputType|PlatformToolset|ConfigurationType|WindowsTargetPlatformVersion|AssemblyName|RootNamespace|Version)$/.test(n)){out.push(row('setting',n,e.textContent.trim(),'','',cond(e)));continue;}
      if(group!=='ItemGroup'||!(n in KINDS))continue;
      const name=e.getAttribute('Include')||e.getAttribute('Update');if(!name)continue;
      out.push(row(KINDS[n],name,e.getAttribute('Version')||e.getAttribute('VersionOverride')||txt(e,'Version'),'',e.getAttribute('PrivateAssets')||txt(e,'PrivateAssets'),cond(e)));
    }
    return out;
  }
  window.ConvertDepList=async function(file,target){
    if(file.size>5*1024*1024)bad('This file is too large to read here.');
    const d=new DOMParser().parseFromString((await file.text()).replace(/^\uFEFF/,''),'application/xml'),root=d.documentElement;
    if(d.getElementsByTagName('parsererror').length)bad('This project file is not valid XML.');
    const ext=file.name.split('.').pop().toLowerCase(),list=(ext==='pom'?pom:ext==='nuspec'?nuspec:msbuild)(root);
    if(!list.length)bad('This project file lists no packages, references or files.');
    if(target==='json')return new Blob([JSON.stringify(list,null,2)],{type:'application/json'});
    const head=['kind','name','version','group','scope','condition'];
    return new Blob(['\uFEFF'+[head,...list.map(r=>head.map(k=>r[k]??''))].map(r=>r.map(q).join(',')).join('\r\n')+'\r\n'],{type:'text/csv'});
  };
})();
