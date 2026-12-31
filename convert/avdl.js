// Avro IDL (.avdl) to Avro protocol/schema JSON, or a CSV field list
(function(){
  const bad=m=>{throw Error(m||'This Avro IDL file is damaged or cut off.');};
  const PRIMITIVE=['null','boolean','int','long','float','double','bytes','string'];
  const LOGICAL={date:['int','date'],time_ms:['int','time-millis'],timestamp_ms:['long','timestamp-millis'],local_timestamp_ms:['long','local-timestamp-millis'],uuid:['string','uuid']};
  function lex(s){
    const t=[];let i=0,line=1,doc=null;
    const id=/[\p{L}_$][\p{L}\p{M}\p{N}_$]*(?:[.\-][\p{L}_$][\p{L}\p{M}\p{N}_$]*)*/uy,num=/-?(?:Infinity|NaN|0x[0-9a-fA-F]+[lL]?|\d+(?:\.\d*)?(?:[eE][+-]?\d+)?[lLfFdD]?|\.\d+)/y;
    const push=(k,v)=>{t.push({k,v,line,doc});doc=null;if(t.length>400000)bad('This file is too large to convert here.');};
    while(i<s.length){
      const c=s[i];
      if(c==='\n'){line++;i++;continue;}
      if(/\s/.test(c)){i++;continue;}
      if(c==='/'&&s[i+1]==='/'){while(i<s.length&&s[i]!=='\n')i++;continue;}
      if(c==='/'&&s[i+1]==='*'){
        const e=s.indexOf('*/',i+2);if(e<0)bad('A comment is never closed.');
        if(s[i+2]==='*'&&e>i+2){
          const lines=s.slice(i+3,e).split(/\r?\n/);
          const star=lines.slice(1).filter(x=>x.trim()).every(x=>/^\s*\*/.test(x));
          const indent=Math.min(...lines.slice(1).filter(x=>x.trim()).map(x=>x.length-x.trimStart().length));
          doc=lines.map((x,n)=>!n?x:star?x.replace(/^\s*\* ?/,''):x.slice(indent)).join('\n').trim();
        }
        for(let j=i;j<e;j++)if(s[j]==='\n')line++;i=e+2;continue;
      }
      if(c==='"'){
        let j=i+1;while(j<s.length&&s[j]!=='"'){if(s[j]==='\\')j++;if(s[j]==='\n')bad('Line '+line+' has a string that is never closed.');j++;}
        const raw=s.slice(i+1,j);let v;try{v=JSON.parse('"'+raw.replace(/\\'/g,"'").replace(/\t/g,'\\t')+'"');}catch(e){bad('Line '+line+' has a string this page cannot read.');}
        push('str',v);i=j+1;continue;
      }
      if(c==='`'){const j=s.indexOf('`',i+1);if(j<0)bad();let v=s.slice(i+1,j);i=j+1;while(s[i]==='.'){id.lastIndex=i+1;const m=id.exec(s);if(!m)break;v+='.'+m[0];i=id.lastIndex;}push('quoted',v);continue;}
      id.lastIndex=i;let m=id.exec(s);
      if(m){
        let v=m[0];i=id.lastIndex;
        while(s[i]==='.'&&s[i+1]==='`'){const j=s.indexOf('`',i+2);v+='.'+s.slice(i+2,j);i=j+1;}
        push('id',v);continue;
      }
      num.lastIndex=i;m=num.exec(s);if(m){push('num',m[0]);i=num.lastIndex;continue;}
      push('p',c);i++;
    }
    push('eof','');return t;
  }
  function parse(text){
    const t=lex(text);let p=0,depth=0;
    const peek=(o=0)=>t[Math.min(p+o,t.length-1)],next=()=>{const x=peek();p++;return x;};
    const fail=()=>bad('Line '+peek().line+' is not Avro IDL this page reads.');
    const is=v=>peek().k==='p'&&peek().v===v;
    const take=v=>{if(is(v)){p++;return true;}return false;};
    const expect=v=>{if(!take(v))fail();};
    const word=()=>peek().k==='id'?peek().v:'';
    const ident=()=>{const x=next();if(x.k!=='id'&&x.k!=='quoted'){p--;fail();}return x.v;};
    const json=()=>{
      if(++depth>60)fail();let v;const x=next();
      if(x.k==='str')v=x.v;
      else if(x.k==='num'){const n=x.v.replace(/[lLfFdD]$/,'');v=/Infinity|NaN/.test(n)?n:Number(n);}
      else if(x.k==='id'&&(x.v==='true'||x.v==='false'))v=x.v==='true';
      else if(x.k==='id'&&x.v==='null')v=null;
      else if(x.k==='id'&&(x.v==='NaN'||x.v==='Infinity'))v=x.v;
      else if(x.k==='p'&&x.v==='['){v=[];if(!take(']')){do v.push(json());while(take(','));expect(']');}}
      else if(x.k==='p'&&x.v==='{'){v={};if(!take('}')){do{const k=next();if(k.k!=='str'){p--;fail();}expect(':');v[k.v]=json();}while(take(','));expect('}');}}
      else{p--;fail();}
      depth--;return v;
    };
    // @name(value) annotations; returns the doc comment that sat in front of them too
    const annotations=()=>{
      const props={};let doc=null;
      while(is('@')){doc=peek().doc??doc;p++;const n=ident();expect('(');props[n]=json();expect(')');}
      return {props,doc};
    };
    const named=new Map(),order=[];
    const full=(name,space)=>name.includes('.')||!space?name:space+'.'+name;
    const extra=(target,props,skip)=>{for(const k of Object.keys(props))if(!skip.includes(k))target[k]=props[k];return target;};
    function type(space){
      if(++depth>60)fail();
      const a=annotations();let out;
      const w=peek().k==='quoted'?null:word();
      if(w==='array'||w==='map'){p++;expect('<');const inner=type(space);expect('>');out=w==='array'?{type:'array',items:inner}:{type:'map',values:inner};}
      else if(w==='union'){p++;expect('{');out=[];do out.push(type(space));while(take(','));expect('}');}
      else if(w==='decimal'){p++;expect('(');const precision=json();let scale=0;if(take(','))scale=json();expect(')');out={type:'bytes',logicalType:'decimal',precision,scale};}
      else if(w&&LOGICAL[w]){p++;out={type:LOGICAL[w][0],logicalType:LOGICAL[w][1]};}
      else if(w&&PRIMITIVE.includes(w)){p++;out=w;}
      else{const n=ident();out={ref:n,space};}
      if(Object.keys(a.props).length){
        if(typeof out==='string')out=extra({type:out},a.props,[]);
        else if(!Array.isArray(out)&&!out.ref)extra(out,a.props,[]);
      }
      if(take('?'))out={optional:out};
      depth--;return out;
    }
    const settle=(ty,value,has)=>{ // T? becomes a union whose order suits the default
      if(ty&&ty.optional!==undefined){const inner=ty.optional;return has&&value!==null?[inner,'null']:['null',inner];}
      return ty;
    };
    function variables(space,base,doc,single){
      const out=[];
      do{
        const a=annotations();
        const vdoc=peek().doc??a.doc??doc;
        const name=ident(),f={name};
        let has=false,value;if(take('=')){has=true;value=json();}
        f.type=settle(base,value,has);
        if(vdoc)f.doc=vdoc;
        if(has)f.default=value;
        extra(f,a.props,[]);
        out.push(f);
      }while(!single&&take(','));
      return out;
    }
    function declaration(space,doc,a){
      const kind=next().v;
      if(a.props.namespace!==undefined)space=a.props.namespace;
      doc=doc??a.doc;
      let name=ident();
      if(name.includes('.')){space=name.slice(0,name.lastIndexOf('.'));name=name.slice(name.lastIndexOf('.')+1);}
      const s={type:kind,name,space};if(doc)s.doc=doc;
      const key=full(name,space);if(named.has(key))bad('The type '+name+' is defined twice.');
      named.set(key,s);order.push(s);
      if(kind==='record'||kind==='error'){
        expect('{');s.fields=[];
        while(!take('}')){
          const fdoc=peek().doc,fa=annotations();
          // annotations in front of a field type belong to the type
          const ty=type(space);let base=ty;
          if(Object.keys(fa.props).length){const inner=base&&base.optional!==undefined?base.optional:base;const merged=typeof inner==='string'?extra({type:inner},fa.props,[]):Array.isArray(inner)||inner.ref?inner:extra({...inner},fa.props,[]);base=base&&base.optional!==undefined?{optional:merged}:merged;}
          s.fields.push(...variables(space,base,fdoc??fa.doc));expect(';');
          if(s.fields.length>20000)bad('This file is too large to convert here.');
        }
      }else if(kind==='enum'){
        expect('{');s.symbols=[];
        do{if(is('}'))break;s.symbols.push(ident());}while(take(','));
        expect('}');
        if(take('=')){s.default=ident();take(';');}
      }else{expect('(');s.size=json();expect(')');expect(';');}
      extra(s,a.props,['namespace']);
      take(';');
    }
    const isDecl=()=>['record','error','enum','fixed'].includes(word());
    // ---- top level ----
    let protocol=null,schema=null,space='';
    const messages={};
    let doc=peek().doc,a=annotations();
    if(word()==='protocol'){
      p++;doc=doc??a.doc;
      let name=ident();space=a.props.namespace??'';
      if(name.includes('.')){space=name.slice(0,name.lastIndexOf('.'));name=name.slice(name.lastIndexOf('.')+1);}
      protocol={name,space,doc,props:a.props};
      expect('{');
      while(!take('}')){
        if(word()==='import')bad('This file imports other files, which are not available here.');
        const d=peek().doc,an=annotations();
        if(isDecl()&&peek(1).k!=='p'){declaration(space,d,an);continue;}
        const response=word()==='void'?(p++,'null'):type(space);
        const mname=ident(),m={};
        const mdoc=d??an.doc;if(mdoc)m.doc=mdoc;
        extra(m,an.props,[]);
        expect('(');m.request=[];
        if(!take(')')){
          do{const pd=peek().doc,pa=annotations();const ty=type(space);const v=variables(space,ty,pd??pa.doc,true);extra(v[0],pa.props,[]);m.request.push(v[0]);}while(take(','));
          expect(')');
        }
        m.response=response&&response.optional!==undefined?['null',response.optional]:response;
        if(word()==='oneway'){p++;m['one-way']=true;}
        else if(word()==='throws'){p++;m.errors=[];do m.errors.push({ref:ident(),space});while(take(','));}
        if(!take(';')&&!is('}'))fail();messages[mname]=m;
      }
    }else{
      // schema syntax: namespace x; schema T; followed by declarations
      for(;;){
        if(word()==='namespace'){p++;space=ident();expect(';');}
        else if(word()==='schema'){p++;schema=type(space);expect(';');}
        else if(word()==='import')bad('This file imports other files, which are not available here.');
        else if(isDecl())declaration(space,doc??a.doc,a);
        else if(peek().k==='eof')break;
        else fail();
        doc=peek().doc;a=annotations();
      }
    }
    if(peek().k!=='eof')fail();
    if(!protocol&&!schema&&!order.length)bad('No Avro definitions were found.');
    // ---- serialise: a named type is written out in full where it is first used ----
    const written=new Set();
    function emit(ty,around){
      if(typeof ty==='string')return ty;
      if(Array.isArray(ty))return ty.map(x=>emit(x,around));
      if(ty.optional!==undefined)return ['null',emit(ty.optional,around)];
      if(ty.ref){
        const local=full(ty.ref,ty.space),s=named.get(local)||named.get(ty.ref);
        if(!s)bad('The type '+ty.ref+' is not defined in this file.');
        return define(s,around);
      }
      const out={...ty};
      if(out.type==='array')out.items=emit(ty.items,around);
      if(out.type==='map')out.values=emit(ty.values,around);
      return out;
    }
    function define(s,around){
      if(written.has(s))return s.space===around?s.name:full(s.name,s.space);
      written.add(s);
      if(++depth>200)bad('The types in this file are nested too deeply.');
      const out={type:s.type,name:s.name};
      if((s.space||'')!==(around||''))out.namespace=s.space||'';
      for(const k of Object.keys(s))if(!['type','name','space','fields'].includes(k))out[k]=s[k];
      if(s.fields)out.fields=s.fields.map(f=>({...f,type:emit(f.type,s.space)}));
      depth--;return out;
    }
    if(protocol){
      const out={protocol:protocol.name};
      if(protocol.space)out.namespace=protocol.space;
      if(protocol.doc)out.doc=protocol.doc;
      extra(out,protocol.props,['namespace']);
      out.types=[];
      for(const s of order)if(!written.has(s))out.types.push(define(s,protocol.space));
      out.messages={};
      for(const [name,m] of Object.entries(messages)){
        const o={...m};
        o.request=m.request.map(f=>({...f,type:emit(f.type,protocol.space)}));
        o.response=emit(m.response,protocol.space);
        if(m.errors)o.errors=m.errors.map(e=>emit(e,protocol.space));
        out.messages[name]=o;
      }
      return {json:out,order};
    }
    let out;
    if(schema)out=emit(schema,'');
    else{const all=[];for(const s of order)if(!written.has(s))all.push(define(s,''));out=all.length===1?all[0]:all;}
    return {json:out,order};
  }
  const typeName=ty=>typeof ty==='string'?ty:Array.isArray(ty)?ty.map(typeName).join(' | '):ty.optional!==undefined?typeName(ty.optional)+'?':ty.ref?ty.ref:ty.logicalType?ty.logicalType:ty.type==='array'?'array<'+typeName(ty.items)+'>':ty.type==='map'?'map<'+typeName(ty.values)+'>':ty.type;
  window.ConvertAvdl=async function(file,target){
    if(file.size>4*1024*1024)bad('This file is too large (4 MB limit).');
    const r=parse((await file.text()).replace(/^\uFEFF/,''));
    if(target==='json')return new Blob([JSON.stringify(r.json,null,2)+'\n'],{type:'application/json'});
    const cell=v=>{let s=v===undefined?'':String(v);if(/^[=+\-@\t\r]/.test(s)&&!/^-?\d+(\.\d+)?$/.test(s))s="'"+s;return /[",\r\n]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s;};
    const rows=[['namespace','type_name','kind','field','field_type','default','doc']];
    for(const s of r.order){
      if(s.fields)for(const f of s.fields)rows.push([s.space,s.name,s.type,f.name,typeName(f.type),'default' in f?JSON.stringify(f.default):undefined,f.doc]);
      else if(s.symbols)for(const x of s.symbols)rows.push([s.space,s.name,'enum',x,'',undefined,undefined]);
      else rows.push([s.space,s.name,s.type,'',String(s.size),undefined,s.doc]);
    }
    if(rows.length===1)bad('This file defines no records, enums or fixed types. The JSON option shows what it holds.');
    return new Blob([rows.map(x=>x.map(cell).join(',')).join('\r\n')+'\r\n'],{type:'text/csv'});
  };
})();
