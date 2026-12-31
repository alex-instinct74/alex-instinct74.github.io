// Xcode project files (project.pbxproj): the whole project as JSON, or its files and targets as CSV
(function(){
  const bad=m=>{throw Error(m||'This Xcode project file is damaged or cut off.');};
  function parse(s){
    let p=0,depth=0;
    const skip=()=>{for(;;){
      while(p<s.length&&/\s/.test(s[p]))p++;
      if(s[p]==='/'&&s[p+1]==='*'){const e=s.indexOf('*/',p+2);if(e<0)bad();p=e+2;}
      else if(s[p]==='/'&&s[p+1]==='/'){const e=s.indexOf('\n',p);p=e<0?s.length:e+1;}
      else return;
    }};
    const ESC={a:'\x07',b:'\b',f:'\f',n:'\n',r:'\r',t:'\t',v:'\v'};
    const bare=/[A-Za-z0-9_$\/:.\-+]+/y;
    function string(){
      skip();const q=s[p];
      if(q==='"'||q==="'"){
        p++;let out='';
        for(;;){
          if(p>=s.length)bad();const c=s[p++];
          if(c===q)return out;
          if(c!=='\\'){out+=c;continue;}
          const e=s[p++];
          if(e==='U'||e==='u'){out+=String.fromCharCode(parseInt(s.substr(p,4),16));p+=4;}
          else if(e>='0'&&e<='7'){let o=e;while(o.length<3&&s[p]>='0'&&s[p]<='7')o+=s[p++];out+=String.fromCharCode(parseInt(o,8));}
          else out+=ESC[e]??e;
        }
      }
      bare.lastIndex=p;const m=bare.exec(s);if(!m)bad();p=bare.lastIndex;return m[0];
    }
    const expect=c=>{skip();if(s[p]!==c)bad();p++;};
    function value(){
      skip();const c=s[p];
      if(c==='{'){
        if(++depth>60)bad();p++;const o=Object.create(null);
        for(;;){skip();if(s[p]==='}'){p++;break;}const k=string();expect('=');o[k]=value();expect(';');}
        depth--;return o;
      }
      if(c==='('){
        if(++depth>60)bad();p++;const a=[];
        for(;;){skip();if(s[p]===')'){p++;break;}a.push(value());skip();if(s[p]===',')p++;else if(s[p]!==')')bad();}
        depth--;return a;
      }
      if(c==='<'){const e=s.indexOf('>',p);if(e<0)bad();const hex=s.slice(p+1,e).replace(/\s/g,'');p=e+1;return '<'+hex+'>';}
      return string();
    }
    const root=value();skip();if(p<s.length)bad();return root;
  }
  function rows(project){
    const objects=project.objects||bad('This is not an Xcode project file.');
    const get=id=>objects[id]||null,main=get(get(project.rootObject)?.mainGroup);
    if(!main)bad('This is not an Xcode project file.');
    const paths=new Map(),seen=new Set();
    (function walk(id,node,base,level){
      if(!node||level>60||seen.has(id))return;seen.add(id);
      const tree=node.sourceTree||'<group>',own=node.path||'';
      let at=base;
      if(tree==='<group>')at=own?(base?base+'/':'')+own:base;
      else if(tree==='SOURCE_ROOT')at=own;
      else if(tree==='<absolute>')at=own;
      else at='$('+tree+')'+(own?'/'+own:'');
      if(node.children){for(const child of node.children)walk(child,get(child),at,level+1);}
      else paths.set(id,at||node.name||'');
    })('main',main,'',0);
    const member=new Map();
    for(const target of get(project.rootObject).targets||[]){
      const t=get(target);if(!t)continue;
      for(const ph of t.buildPhases||[]){
        const phase=get(ph);if(!phase)continue;
        const label=phase.name||String(phase.isa||'').replace(/^PBX|BuildPhase$/g,'');
        for(const b of phase.files||[]){
          const ref=get(b)?.fileRef;if(!ref)continue;
          // localised resources are a group of per-language files
          const stack=[ref];
          while(stack.length){const id=stack.pop(),kids=get(id)?.children;if(kids)stack.push(...kids.slice().reverse());else{if(!member.has(id))member.set(id,[]);member.get(id).push([t.name||'',label]);}}
        }
      }
    }
    const out=[];
    for(const [id,path] of paths){
      const f=get(id),type=f.lastKnownFileType||f.explicitFileType||'';
      for(const [target,phase] of member.get(id)||[['','']])out.push([path,f.name||path.split('/').pop(),type,target,phase]);
    }
    return out.sort((a,b)=>a[3].localeCompare(b[3])||a[0].localeCompare(b[0]));
  }
  window.ConvertPbxproj=async function(file,target){
    if(file.size>30*1024*1024)bad('This project file is too large (30 MB limit).');
    const text=(await file.text()).replace(/^\uFEFF/,'');
    if(/^\s*<\?xml/.test(text))bad('This project is saved as an XML property list; use the plist converter for it.');
    const project=parse(text);
    if(target==='json')return new Blob([JSON.stringify(project,null,2)],{type:'application/json'});
    const cell=v=>{let s=String(v);if(/^[=+\-@\t\r]/.test(s))s="'"+s;return /[",\r\n]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s;};
    const list=rows(project);if(!list.length)bad('This project lists no files.');
    return new Blob([[['path','name','file_type','target','build_phase'],...list].map(r=>r.map(cell).join(',')).join('\r\n')+'\r\n'],{type:'text/csv'});
  };
})();
