// Protocol Buffers schemas (.proto) to a JSON outline or a CSV field list. Runs only on this device.
// The file is read on its own: imported files are listed, not followed.
(function(){
  const bad=(m,line)=>{throw Error(m||'This is not a readable Protocol Buffers schema'+(line?' (problem near line '+line+').':'.'));};
  function lex(src){
    const re=/(\s+)|(\/\/[^\n]*)|(\/\*[\s\S]*?\*\/)|("(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*')|([A-Za-z_][A-Za-z0-9_.]*|\.[A-Za-z_][A-Za-z0-9_.]*)|([-+]?(?:0[xX][0-9a-fA-F]+|\d+(?:\.\d*)?(?:[eE][-+]?\d+)?|\.\d+(?:[eE][-+]?\d+)?|inf\b|nan\b))|([{}\[\]()<>=;,:\/+-])/y;
    const out=[];let line=1,m;
    while(re.lastIndex<src.length){
      const at=re.lastIndex;m=re.exec(src);if(!m)bad(undefined,line);
      if(m[4]!==undefined)out.push({s:m[4],line,str:true});else if(m[5]!==undefined||m[6]!==undefined||m[7]!==undefined)out.push({s:m[0],line});
      for(let i=at;i<re.lastIndex;i++)if(src.charCodeAt(i)===10)line++;
      if(out.length>2000000)bad('This schema is too large.');
    }
    return out;
  }
  function parse(src){
    const t=lex(src);let p=0;
    const peek=()=>t[p]&&t[p].s,line=()=>(t[p]||t[t.length-1]||{}).line;
    const next=()=>{if(p>=t.length)bad('This schema ends in the middle of a definition.');return t[p++].s;};
    const eat=s=>{if(peek()===s&&!t[p].str){p++;return true;}return false;};
    const want=s=>{if(!eat(s))bad(undefined,line());};
    const name=()=>{const s=next();if(!/^\.?[A-Za-z_]/.test(s))bad(undefined,t[p-1].line);return s;};
    const int=()=>{let s=next();let sign=1;if(s==='-'){sign=-1;s=next();}const neg=s[0]==='-';s=s.replace(/^[-+]/,'');
      const v=/^0[xX]/.test(s)?parseInt(s,16):/^0\d+$/.test(s)?parseInt(s,8):/^\d+$/.test(s)?Number(s):NaN;if(Number.isNaN(v))bad(undefined,t[p-1].line);return v*sign*(neg?-1:1);};
    const unquote=s=>s.slice(1,-1).replace(/\\(.)/g,(_,c)=>({n:'\n',t:'\t',r:'\r'})[c]||c);
    // everything up to the closing ; or a matching bracket, kept as written
    function value(stops){
      let depth=0;const parts=[];
      while(p<t.length){
        const s=t[p].s;
        if(!t[p].str){
          if(depth===0&&stops.includes(s))break;
          if(s==='{'||s==='['||s==='<')depth++;else if(s==='}'||s===']'||s==='>'){if(!depth)break;depth--;}
        }
        parts.push(t[p++]);
      }
      if(parts.length&&parts.every(x=>x.str))return parts.map(x=>unquote(x.s)).join('');
      return parts.map(x=>x.s).join(' ').replace(/^([-+]) /,'$1');
    }
    function optionName(){let n='';while(p<t.length&&peek()!=='=')n+=next();return n;}
    function option(into){const n=optionName();want('=');into[n]=value([';']);want(';');}
    function fieldOptions(){const o={};if(!eat('['))return undefined;do{const n=optionName();want('=');o[n]=value([',',']']);}while(eat(','));want(']');return o;}
    function field(label,oneof,fields,nested,depth){
      let type=name(),key,val;
      if(type==='group'){
        const n=name();want('=');const number=int(),opts=fieldOptions();
        fields.push({name:n.toLowerCase(),number,type:n,label,group:true,oneof,options:opts});
        want('{');nested.push(body(n,depth+1));return;
      }
      if(type==='map'&&eat('<')){key=name();want(',');val=name();want('>');type='map<'+key+', '+val+'>';}
      const n=name();want('=');const number=int(),options=fieldOptions();want(';');
      fields.push({name:n,number,type,label,oneof,options});
    }
    function ranges(){
      const out=[];
      do{ if(t[p]&&t[p].str){out.push(unquote(next()));continue;}
        if(/^[A-Za-z_]/.test(peek()||'')){out.push(next());continue;}
        const a=int();if(eat('to'))out.push(a+' to '+(eat('max')?'max':int()));else out.push(a);
      }while(eat(','));
      return out;
    }
    function body(n,depth){
      if(depth>40)bad('This schema is nested too deeply.');
      const m={name:n,fields:[]},nested=[],enums=[],extends_=[],options={},reserved=[],extensions=[];
      while(!eat('}')){
        if(eat(';'))continue;
        const s=peek(),after=t[p+1]&&t[p+1].s;
        // a keyword is only a keyword when a type name does not follow it as a field
        const isField=t[p+2]&&t[p+2].s==='=';
        if(s==='message'&&!isField){p++;const c=name();want('{');nested.push(body(c,depth+1));}
        else if(s==='enum'&&!isField){p++;enums.push(enumeration());}
        else if(s==='extend'&&!isField){p++;extends_.push(extension(depth));}
        else if(s==='oneof'&&!isField){p++;const o=name();want('{');while(!eat('}')){if(eat(';'))continue;if(peek()==='option'){p++;option(options);continue;}field(undefined,o,m.fields,nested,depth);}}
        else if(s==='option'&&!isField&&after!==undefined){p++;option(options);}
        else if(s==='reserved'&&!isField){p++;reserved.push(...ranges());want(';');}
        else if(s==='extensions'&&!isField){p++;extensions.push(...ranges());fieldOptions();want(';');}
        else{
          let label;if((s==='optional'||s==='required'||s==='repeated')&&!isField){p++;label=s;}
          field(label,undefined,m.fields,nested,depth);
        }
      }
      if(nested.length)m.messages=nested;if(enums.length)m.enums=enums;if(extends_.length)m.extensions_of=extends_;
      if(reserved.length)m.reserved=reserved;if(extensions.length)m.extension_ranges=extensions;if(Object.keys(options).length)m.options=options;
      return m;
    }
    function enumeration(){
      const e={name:name(),values:[]},options={};want('{');
      while(!eat('}')){
        if(eat(';'))continue;
        const isValue=t[p+1]&&t[p+1].s==='=';
        if(peek()==='option'&&!isValue){p++;option(options);continue;}
        if(peek()==='reserved'&&!isValue){p++;(e.reserved=e.reserved||[]).push(...ranges());want(';');continue;}
        const n=name();want('=');const number=int(),o=fieldOptions();want(';');e.values.push({name:n,number,options:o});
      }
      if(Object.keys(options).length)e.options=options;
      return e;
    }
    function extension(depth){
      const x={extends:name(),fields:[]},nested=[];want('{');
      while(!eat('}')){if(eat(';'))continue;let label;const s=peek();if(s==='optional'||s==='required'||s==='repeated'){p++;label=s;}field(label,undefined,x.fields,nested,depth);}
      if(nested.length)x.messages=nested;
      return x;
    }
    const f={syntax:'proto2',package:'',imports:[],options:{},messages:[],enums:[],services:[],extensions:[]};
    while(p<t.length){
      if(eat(';'))continue;
      const s=next();
      if(s==='syntax'){want('=');f.syntax=value([';']);want(';');}
      else if(s==='edition'){want('=');f.syntax='edition '+value([';']);want(';');}
      else if(s==='package'){f.package=name();want(';');}
      else if(s==='import'){const kind=(peek()==='public'||peek()==='weak')?next():undefined;const path=value([';']);want(';');f.imports.push(kind?kind+' '+path:path);}
      else if(s==='option')option(f.options);
      else if(s==='message'){const n=name();want('{');f.messages.push(body(n,0));}
      else if(s==='enum')f.enums.push(enumeration());
      else if(s==='extend')f.extensions.push(extension(0));
      else if(s==='service'){
        const svc={name:name(),methods:[]};want('{');
        while(!eat('}')){
          if(eat(';'))continue;
          const w=next();
          if(w==='option'){option(svc.options=svc.options||{});continue;}
          if(w!=='rpc')bad(undefined,t[p-1].line);
          const m={name:name()};
          const side=()=>{want('(');const stream=peek()==='stream'&&t[p+1]&&t[p+1].s!==')';if(stream)p++;const type=name();want(')');return [type,stream];};
          [m.request,m.client_streaming]=side();want('returns');[m.response,m.server_streaming]=side();
          if(eat('{')){while(!eat('}')){if(eat(';'))continue;want('option');option(m.options=m.options||{});}}else want(';');
          svc.methods.push(m);
        }
        f.services.push(svc);
      }else bad(undefined,t[p-1].line);
    }
    if(!f.messages.length&&!f.enums.length&&!f.services.length&&!f.extensions.length&&!f.imports.length)bad('This .proto file defines no messages, enums or services.');
    for(const k of ['imports','messages','enums','services','extensions'])if(!f[k].length)delete f[k];
    if(!Object.keys(f.options).length)delete f.options;
    return f;
  }
  function rows(f){
    const out=[['kind','container','name','number','type','label','oneof']];
    const join=(a,b)=>a?a+'.'+b:b;
    const msg=(m,pre)=>{const q=join(pre,m.name);for(const x of m.fields)out.push(['field',q,x.name,x.number,x.type,x.label||'',x.oneof||'']);(m.enums||[]).forEach(e=>enm(e,q));(m.messages||[]).forEach(c=>msg(c,q));(m.extensions_of||[]).forEach(e=>ext(e));};
    const enm=(e,pre)=>e.values.forEach(v=>out.push(['enum value',join(pre,e.name),v.name,v.number,'','','']));
    const ext=e=>e.fields.forEach(x=>out.push(['extension',e.extends,x.name,x.number,x.type,x.label||'','']));
    (f.messages||[]).forEach(m=>msg(m,f.package));(f.enums||[]).forEach(e=>enm(e,f.package));(f.extensions||[]).forEach(ext);
    for(const s of f.services||[])for(const m of s.methods)out.push(['rpc',join(f.package,s.name),m.name,'',(m.client_streaming?'stream ':'')+m.request+' returns '+(m.server_streaming?'stream ':'')+m.response,'','']);
    return out;
  }
  window.ConvertProto=async function(file,target){
    if(file.size>4*1024*1024)bad('This schema is too large (4 MB limit).');
    const f=parse((await file.text()).replace(/^\uFEFF/,''));
    if(target==='json')return new Blob([JSON.stringify(f,null,2)+'\n'],{type:'application/json'});
    const cell=v=>{let s=String(v);if(/^[=+\-@\t\r]/.test(s)&&typeof v!=='number')s="'"+s;return /[",\r\n]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s;};
    return new Blob([rows(f).map(r=>r.map(cell).join(',')).join('\r\n')+'\r\n'],{type:'text/csv'});
  };
})();
