// Apache Thrift interface files (.thrift) to a JSON outline or CSV member list. Runs only on this device.
// The file is read on its own: included files are listed, not followed.
(function(){
  const fail=(m,line)=>{throw Error(m||'This is not a readable Thrift file'+(line?' (problem near line '+line+').':'.'));};
  function lex(src){
    const re=/(\s+)|((?:\/\/|#)[^\n]*)|(\/\*[\s\S]*?\*\/)|("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*')|([A-Za-z_][A-Za-z0-9_.]*)|([-+]?(?:0[xX][0-9a-fA-F]+|\d+(?:\.\d*)?(?:[eE][-+]?\d+)?|\.\d+(?:[eE][-+]?\d+)?))|([{}\[\]()<>=;,:&*])/y;
    const out=[];let line=1,m,doc=null;
    while(re.lastIndex<src.length){
      const at=re.lastIndex;m=re.exec(src);if(!m)fail(undefined,line);
      if(m[3]&&m[3].startsWith('/**'))doc=m[3].slice(3,-2).split('\n').map(l=>l.replace(/^\s*\*\s?/,'')).join('\n').trim()||null;
      else if(m[4]!==undefined){out.push({s:m[4],str:true,line,doc});doc=null;}
      else if(m[5]!==undefined||m[6]!==undefined||m[7]!==undefined){out.push({s:m[0],line,doc});doc=null;}
      for(let i=at;i<re.lastIndex;i++)if(src.charCodeAt(i)===10)line++;
      if(out.length>1000000)fail('This file is too large.');
    }
    return out;
  }
  function parse(src){
    const t=lex(src);let p=0;
    const peek=()=>t[p]&&!t[p].str?t[p].s:undefined;
    const take=()=>{if(p>=t.length)fail('This Thrift file ends in the middle of a definition.');return t[p++];};
    const eat=s=>{if(peek()===s){p++;return true;}return false;};
    const want=s=>{if(!eat(s))fail(undefined,(t[p]||t[t.length-1]||{}).line);};
    const name=()=>{const x=take();if(x.str||!/^[A-Za-z_]/.test(x.s))fail(undefined,x.line);return x.s;};
    const sep=()=>{if(!eat(','))eat(';');};
    const unquote=s=>s.slice(1,-1).replace(/\\(.)/g,(_,c)=>({n:'\n',t:'\t',r:'\r'})[c]||c);
    function annotations(){if(!eat('('))return undefined;const o={};while(!eat(')')){const k=name();o[k]=eat('=')?unquote(take().s):'1';sep();}return o;}
    function type(depth){
      if(depth>30)fail('A type is nested too deeply.');
      let s=name();
      if(s==='map'||s==='list'||s==='set'){
        if(eat('cpp_type'))take();
        want('<');let inner=type(depth+1);if(s==='map'){want(',');inner+=', '+type(depth+1);}want('>');
        if(eat('cpp_type'))take();
        s+='<'+inner+'>';
      }
      annotations();return s;
    }
    // constants are kept as written
    function value(depth){
      if(depth>30)fail();
      const x=take();
      if(x.str)return JSON.stringify(unquote(x.s));
      if(x.s==='['){const a=[];while(!eat(']')){a.push(value(depth+1));sep();}return '['+a.join(', ')+']';}
      if(x.s==='{'){const a=[];while(!eat('}')){const k=value(depth+1);want(':');a.push(k+': '+value(depth+1));sep();}return '{'+a.join(', ')+'}';}
      if(/^[-+.\w]/.test(x.s))return x.s;
      fail(undefined,x.line);
    }
    function fields(close){
      const out=[];let auto=-1;
      while(!eat(close)){
        const doc=t[p]&&t[p].doc;
        let id;if(t[p+1]&&t[p+1].s===':'&&/^[-+]?(0x)?\d/i.test(peek()||'')){id=Number(take().s);p++;}else id=auto--;
        const requiredness=(peek()==='required'||peek()==='optional')?take().s:undefined;
        const f={id,name:'',type:type(0),requiredness};
        eat('&');f.name=name();
        if(eat('='))f.default=value(0);
        f.annotations=annotations();if(doc)f.doc=doc;
        sep();out.push(f);
      }
      return out;
    }
    const f={namespaces:{},includes:[],typedefs:[],constants:[],enums:[],structs:[],services:[]};
    while(p<t.length){
      const x=take(),doc=x.doc||undefined,k=x.s;
      if(k==='include'||k==='cpp_include'){f.includes.push(unquote(take().s));}
      else if(k==='namespace'){const scope=peek()==='*'?take().s:name();f.namespaces[scope]=take().s.replace(/^["']|["']$/g,'');annotations();}
      else if(k==='typedef'){const ty=type(0);f.typedefs.push({name:name(),type:ty,doc});annotations();}
      else if(k==='const'){const ty=type(0),n=name();want('=');f.constants.push({name:n,type:ty,value:value(0),doc});}
      else if(k==='enum'){
        const e={name:name(),doc,values:[]};want('{');let next=0;
        while(!eat('}')){const d=t[p]&&t[p].doc,n=name();const v=eat('=')?Number(take().s):next;if(!Number.isInteger(v))fail('An enum value is not a whole number.');next=v+1;annotations();sep();e.values.push({name:n,value:v,doc:d||undefined});}
        e.annotations=annotations();f.enums.push(e);
      }
      else if(k==='struct'||k==='union'||k==='exception'){
        const s={kind:k,name:name(),doc};eat('xsd_all');want('{');s.fields=fields('}');s.annotations=annotations();f.structs.push(s);
      }
      else if(k==='service'){
        const s={name:name(),doc,extends:undefined,methods:[]};if(eat('extends'))s.extends=name();want('{');
        while(!eat('}')){
          const d=t[p]&&t[p].doc,oneway=eat('oneway'),returns=type(0),n=name();want('(');
          const args=fields(')'),m={name:n,oneway:oneway||undefined,returns,args,doc:d||undefined};
          if(eat('throws')){want('(');m.throws=fields(')');}
          m.annotations=annotations();sep();s.methods.push(m);
        }
        annotations();f.services.push(s);
      }
      else if(k!==';'&&k!==',')fail(undefined,x.line);
    }
    if(!Object.keys(f.namespaces).length)delete f.namespaces;
    for(const k of ['includes','typedefs','constants','enums','structs','services'])if(!f[k].length)delete f[k];
    if(!Object.keys(f).length)fail('This file defines nothing.');
    return f;
  }
  function rows(f){
    const out=[['kind','container','name','id','type','requiredness','default']];
    for(const x of f.typedefs||[])out.push(['typedef','',x.name,'',x.type,'','']);
    for(const x of f.constants||[])out.push(['const','',x.name,'',x.type,'',x.value]);
    for(const e of f.enums||[])for(const v of e.values)out.push(['enum value',e.name,v.name,v.value,'','','']);
    for(const s of f.structs||[])for(const x of s.fields)out.push([s.kind+' field',s.name,x.name,x.id,x.type,x.requiredness||'',x.default||'']);
    for(const s of f.services||[])for(const m of s.methods)out.push(['method',s.name,m.name,'',(m.oneway?'oneway ':'')+m.returns+' ('+m.args.map(a=>a.id+': '+a.type+' '+a.name).join(', ')+')'+(m.throws?' throws ('+m.throws.map(a=>a.type+' '+a.name).join(', ')+')':''),'','']);
    return out;
  }
  window.ConvertThrift=async function(file,target){
    if(file.size>4*1024*1024)fail('This file is too large (4 MB limit).');
    const f=parse((await file.text()).replace(/^\uFEFF/,''));
    if(target==='json')return new Blob([JSON.stringify(f,null,2)+'\n'],{type:'application/json'});
    const cell=v=>{let s=String(v);if(/^[=+\-@\t\r]/.test(s)&&typeof v!=='number')s="'"+s;return /[",\r\n]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s;};
    return new Blob([rows(f).map(r=>r.map(cell).join(',')).join('\r\n')+'\r\n'],{type:'text/csv'});
  };
})();
