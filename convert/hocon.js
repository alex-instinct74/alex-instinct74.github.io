// HOCON configuration (.hocon, as used by Typesafe/Lightbend Config) to JSON, on this device.
// Substitutions are resolved from the file itself; other files it includes cannot be read.
(function(){
  const bad=m=>{throw Error(m);};
  const STOP='$"{}[]:=,+#`^?!@*&\\';
  function parse(s){
    let p=0,depth=0;const includes=[];
    const fail=()=>bad('This file cannot be read near line '+(s.slice(0,p).split('\n').length)+'.');
    const comment=()=>s[p]==='#'||s.startsWith('//',p);
    const inline=()=>{const at=p;while(p<s.length&&s[p]!=='\n'&&/[\s\uFEFF]/.test(s[p]))p++;return s.slice(at,p);};
    const skip=()=>{for(;;){while(p<s.length&&/[\s\uFEFF]/.test(s[p]))p++;if(comment()){while(p<s.length&&s[p]!=='\n')p++;continue;}return;}};
    function quoted(){
      if(s.startsWith('"""',p)){
        let end=s.indexOf('"""',p+3);if(end<0)fail();while(s[end+3]==='"')end++;
        const out=s.slice(p+3,end);p=end+3;return out;
      }
      let q=p+1;while(q<s.length&&s[q]!=='"'){if(s[q]==='\n')fail();q+=s[q]==='\\'?2:1;}
      if(q>=s.length)fail();
      let out;try{out=JSON.parse(s.slice(p,q+1).replace(/\t/g,'\\t'));}catch(e){fail();}
      p=q+1;return out;
    }
    const unquoted=()=>{const at=p;while(p<s.length&&!STOP.includes(s[p])&&!/[\s\uFEFF]/.test(s[p])&&!s.startsWith('//',p))p++;return s.slice(at,p);};
    // a key or substitution path: dots split it, except inside quotes
    function path(){
      const keys=[];let cur='',space='',any=false;
      for(;;){
        if(s[p]==='"'){cur+=space+quoted();any=true;}
        else{const w=unquoted();if(!w)break;const bits=w.split('.');cur+=space+bits[0];any=any||bits[0]!=='';
          for(let i=1;i<bits.length;i++){if(!any)fail();keys.push(cur);cur=bits[i];any=bits[i]!=='';}}
        space=inline();
      }
      if(!any)fail();keys.push(cur);return keys;
    }
    function value(){
      const parts=[];let space='';
      for(;;){
        if(p>=s.length||s[p]==='\n'||s[p]===','||s[p]==='}'||s[p]===']'||comment())break;
        let v;
        if(s[p]==='{')v=object();
        else if(s[p]==='[')v=array();
        else if(s[p]==='"')v={t:'lit',v:quoted(),raw:null};
        else if(s.startsWith('${',p)){
          p+=2;const optional=s[p]==='?';if(optional)p++;inline();const keys=path();inline();if(s[p]!=='}')fail();p++;
          v={t:'sub',path:keys,optional};
        }else{
          const w=unquoted();if(!w)fail();
          const n=/^-?(\d+(\.\d+)?|\.\d+)([eE][+-]?\d+)?$/.test(w)?Number(w):NaN;
          v={t:'lit',v:w==='true'?true:w==='false'?false:w==='null'?null:Number.isFinite(n)&&(Number.isSafeInteger(n)||/[.eE]/.test(w))?n:w,raw:w};
        }
        parts.push({v,space});space=inline();
      }
      if(!parts.length)fail();
      return parts.length===1?parts[0].v:{t:'concat',parts};
    }
    function array(){
      if(++depth>100)fail();p++;const items=[];
      for(;;){skip();if(s[p]===']'){p++;break;}if(p>=s.length)fail();items.push(value());skip();if(s[p]===',')p++;}
      depth--;return {t:'arr',items};
    }
    function fields(close){
      const list=[];
      for(;;){
        skip();
        if(close&&s[p]==='}'){p++;break;}
        if(p>=s.length){if(close)bad('This file ends early.');break;}
        const inc=/^include\s+(?=["a-z])/.exec(s.slice(p,p+200));
        if(inc){
          p+=inc[0].length;let target='',required=false;
          for(;p<s.length&&s[p]!=='\n'&&!comment()&&s[p]!==','&&s[p]!=='}';){
            if(s[p]==='"'){target=quoted();}else{if(s.startsWith('required',p))required=true;p++;}
          }
          if(required)bad('This file requires another file ('+target+'), which cannot be read from here.');
          includes.push(target);
        }else{
          const keys=path();skip();let op=':';
          if(s[p]==='='||s[p]===':')p++;else if(s.startsWith('+=',p)){p+=2;op='+=';}else if(s[p]!=='{')fail();
          skip();list.push({keys,op,value:value()});
        }
        inline();if(comment())continue;
        if(s[p]===',')p++;else if(p<s.length&&s[p]!=='\n'&&s[p]!=='}')fail();
      }
      return list;
    }
    function object(){if(++depth>100)fail();p++;const f=fields(true);depth--;return {t:'obj',fields:f};}
    skip();let root;
    if(s[p]==='[')root=array();
    else if(s[p]==='{')root=object();
    else root={t:'obj',fields:fields(false)};
    skip();if(p<s.length)fail();
    return {root,includes};
  }
  function resolve(ast){
    let work=0;
    const tick=()=>{if(++work>1e6)bad('This configuration refers to itself too many times to resolve.');};
    const isMap=v=>v&&v.t==='map';
    // merge the parsed fields into a tree; values that need resolving remember what they replaced
    function build(node){
      tick();
      if(node.t==='obj'){
        const out={t:'map',map:new Map()};
        for(const f of node.fields){
          let holder=out;
          for(const k of f.keys.slice(0,-1)){
            let next=holder.map.get(k);
            if(!isMap(next)){
              const made={t:'map',map:new Map()};
              // an object written on top of a substitution has to be merged after it is resolved
              if(next&&next.t!=='lit'&&next.t!=='arr'){const d={t:'delayed',value:made,prev:next};holder.map.set(k,d);next=made;}
              else{holder.map.set(k,made);next=made;}
            }
            holder=next;
          }
          const key=f.keys[f.keys.length-1];
          let value=f.value;
          if(f.op==='+=')value={t:'concat',parts:[{v:{t:'sub',path:null,self:true,optional:true},space:''},{v:{t:'arr',items:[value]},space:''}]};
          assign(holder,key,build(value));
        }
        return out;
      }
      if(node.t==='arr')return {t:'arr',items:node.items.map(build)};
      if(node.t==='concat')return {t:'concat',parts:node.parts.map(x=>({v:build(x.v),space:x.space}))};
      return node;
    }
    function assign(holder,key,value){
      const old=holder.map.get(key);
      if(old===undefined){holder.map.set(key,value.t==='sub'||value.t==='concat'?{t:'delayed',value,prev:undefined}:value);return;}
      if(isMap(value)&&isMap(old)){for(const [k,v] of value.map)assign(old,k,v);return;}
      if(value.t==='lit'||value.t==='arr'){holder.map.set(key,value);return;}
      if(isMap(value)&&(old.t==='lit'||old.t==='arr')){holder.map.set(key,value);return;}
      holder.map.set(key,{t:'delayed',value,prev:old});
    }
    const root=build(ast),active=[];
    const plain=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
    const merge=(a,b)=>{tick();const out=Object.assign(Object.create(null),a);for(const k of Object.keys(b))out[k]=plain(out[k])&&plain(b[k])?merge(out[k],b[k]):b[k];return out;};
    function evaluate(node){
      tick();
      if(node===undefined)return undefined;
      switch(node.t){
        case 'lit':return node.v;
        case 'map':{const o=Object.create(null);for(const [k,v] of node.map){const x=evaluate(v);if(x!==undefined)o[k]=x;}return o;}
        case 'arr':return node.items.map(evaluate).filter(x=>x!==undefined);
        case 'delayed':{
          // while a value is being worked out, references back to it see what it replaced
          if(active.some(a=>a.node===node))return evaluate(node.prev);
          active.push({node});let v,prev;
          try{v=evaluate(node.value);}finally{active.pop();}
          if(v===undefined)return evaluate(node.prev);
          if(plain(v)&&node.prev!==undefined){prev=evaluate(node.prev);if(plain(prev))return merge(prev,v);}
          return v;
        }
        case 'sub':return substitute(node);
        case 'concat':{
          const all=node.parts.map(x=>({v:evaluate(x.v),space:x.space,raw:x.v.raw}));
          const parts=all.filter(x=>x.v!==undefined);
          if(!parts.length)return undefined;
          if(parts.length===1&&all.length===1)return parts[0].v;
          if(parts.some(x=>Array.isArray(x.v))){if(!parts.every(x=>Array.isArray(x.v)))bad('This file joins a list with something that is not a list.');return parts.flatMap(x=>x.v);}
          if(parts.some(x=>plain(x.v))){if(!parts.every(x=>plain(x.v)))bad('This file joins an object with something that is not an object.');return parts.map(x=>x.v).reduce(merge);}
          // a missing optional reference counts as an empty string; the spaces around it stay
          let out='';all.forEach((x,i)=>{if(i)out+=x.space;if(x.v!==undefined)out+=x.raw!=null?x.raw:String(x.v);if(out.length>1e6)bad('A value in this file grows too long to resolve.');});
          return out;
        }
      }
    }
    function substitute(sub){
      if(sub.self){
        // "key += value": the earlier value of the same key
        for(let i=active.length-1;i>=0;i--){const prev=active[i].node.prev;return prev===undefined?undefined:evaluate(prev);}
        return undefined;
      }
      let node=root,value,done=false;
      for(const key of sub.path){
        if(!done){
          while(node&&node.t==='delayed'&&active.some(a=>a.node===node))node=node.prev;
          if(isMap(node)){node=node.map.get(key);continue;}
          value=evaluate(node);done=true;
        }
        value=plain(value)?value[key]:undefined;
      }
      if(!done){
        if(node&&node.t==='sub'&&node===sub)bad('${'+sub.path.join('.')+'} refers to itself.');
        value=evaluate(node);
      }
      if(value===undefined&&!sub.optional)bad('This file uses ${'+sub.path.join('.')+'} but does not define it (it may come from an environment variable or an included file).');
      return value;
    }
    return evaluate(root);
  }
  window.ConvertHocon=async function(file){
    if(file.size>2*1024*1024)bad('This file is too large to read here.');
    const {root,includes}=parse((await file.text()).replace(/^\uFEFF/,''));
    let out=resolve(root);
    // say so rather than silently leaving settings out
    if(includes.length&&!Array.isArray(out))out=Object.assign(Object.create(null),{__included_files_not_read__:includes},out);
    return new Blob([JSON.stringify(out,null,2)],{type:'application/json'});
  };
})();
