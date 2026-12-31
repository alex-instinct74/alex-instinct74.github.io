// FlatBuffers schemas (.fbs) to JSON or a CSV field list
(function(){
  const bad=m=>{throw Error(m||'This FlatBuffers schema is damaged or cut off.');};
  const SCALAR=new Set('bool byte ubyte short ushort int uint float long ulong double int8 uint8 int16 uint16 int32 uint32 int64 uint64 float32 float64 string'.split(' '));
  function lex(s){
    const t=[];let i=0,line=1,doc=[];
    const re=/[\p{L}_][\p{L}\p{M}\p{N}_]*(?:\.[\p{L}_][\p{L}\p{M}\p{N}_]*)*|[+-]?(?:0[xX][0-9a-fA-F]+(?:\.[0-9a-fA-F]*)?(?:[pP][+-]?\d+)?|(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?|nan|inf(?:inity)?\b)|[+-][A-Za-z_]+/uy;
    const push=(k,v)=>{t.push({k,v,line,doc});doc=[];if(t.length>600000)bad('This schema is too large to convert here.');};
    while(i<s.length){
      const c=s[i];
      if(c==='\n'){line++;i++;continue;}
      if(/\s/.test(c)){i++;continue;}
      if(s.startsWith('//',i)){let e=s.indexOf('\n',i);if(e<0)e=s.length;if(s[i+2]==='/')doc.push(s.slice(i+3,e).replace(/^ /,'').trimEnd());i=e;continue;}
      if(s.startsWith('/*',i)){const e=s.indexOf('*/',i+2);if(e<0)bad('A comment is never closed.');for(let j=i;j<e;j++)if(s[j]==='\n')line++;i=e+2;continue;}
      if(c==='"'||c==="'"){let j=i+1,v='';while(j<s.length&&s[j]!==c){if(s[j]==='\\')v+=s[j++];if(s[j]==='\n')bad('Line '+line+' has a string that is never closed.');v+=s[j++];}if(j>=s.length)bad();push('str',v);i=j+1;continue;}
      re.lastIndex=i;const m=re.exec(s);
      if(m){push(/^[\p{L}_]/u.test(m[0])&&!/^(nan|inf|infinity)$/.test(m[0])?'id':'num',m[0]);i=re.lastIndex;continue;}
      push('p',c);i++;
    }
    push('eof','');return t;
  }
  function parse(text){
    const t=lex(text);let p=0,space='';
    const peek=()=>t[p],next=()=>{const x=t[p];if(x.k!=='eof')p++;return x;};
    const fail=()=>bad('Line '+peek().line+' is not FlatBuffers schema syntax this page reads.');
    const is=v=>peek().k==='p'&&peek().v===v;
    const take=v=>{if(is(v)){p++;return true;}return false;};
    const expect=v=>{if(!take(v))fail();};
    const ident=()=>{const x=next();if(x.k!=='id'&&x.k!=='str')fail();return x.v;};
    const scalarValue=()=>{const x=next();if(x.k==='num'||x.k==='id'||x.k==='str')return x.v;
      if(x.k==='p'&&x.v==='['){expect(']');return '[]';}if(x.k==='p'&&x.v==='{'){expect('}');return '{}';}p--;fail();};
    const metadata=()=>{const out={};if(take('(')){while(!take(')')){const k=ident();out[k]=take(':')?scalarValue():true;if(!take(',')){expect(')');break;}}}return out;};
    const type=()=>{
      if(take('[')){const element=type();let length=null;if(take(':'))length=Number(next().v);expect(']');return length===null?'['+element+']':'['+element+':'+length+']';}
      const x=next();if(x.k!=='id')fail();return x.v;
    };
    const out={namespaces:[],includes:[],attributes:[],types:[],enums:[],unions:[],services:[],root_type:null,file_identifier:null,file_extension:null};
    const end=()=>{expect(';');};
    while(peek().k!=='eof'){
      const x=next(),doc=x.doc.join('\n');
      if(x.k==='p'&&x.v==='{')bad('This file holds JSON data alongside the schema, which this page does not read.');
      if(x.k==='p'&&x.v===';')continue;
      if(x.k!=='id'){p--;fail();}
      const documented=o=>{if(doc)o.documentation=doc;return o;};
      switch(x.v){
        case 'include':case 'native_include':{const n=next();if(n.k!=='str')fail();out.includes.push(n.v);end();break;}
        case 'namespace':{space=is(';')?'':ident();out.namespaces.push(space);end();break;}
        case 'attribute':out.attributes.push(ident());end();break;
        case 'root_type':out.root_type=ident();end();break;
        case 'file_identifier':out.file_identifier=ident();end();break;
        case 'file_extension':out.file_extension=ident();end();break;
        case 'table':case 'struct':{
          const o=documented({name:ident(),namespace:space,kind:x.v,attributes:{},fields:[]});o.attributes=metadata();expect('{');
          while(!take('}')){
            const first=next();if(first.k!=='id')fail();expect(':');
            const f={name:first.v,type:type()};
            if(take('='))f.default=scalarValue();
            f.attributes=metadata();if(first.doc.length)f.documentation=first.doc.join('\n');
            o.fields.push(f);end();
          }
          out.types.push(o);break;
        }
        case 'enum':{
          const o=documented({name:ident(),namespace:space,underlying_type:null,attributes:{},values:[]});
          if(take(':'))o.underlying_type=type();o.attributes=metadata();expect('{');
          const flags='bit_flags' in o.attributes;let following=0n;
          while(!take('}')){
            const n=next();if(n.k!=='id'&&n.k!=='str')fail();
            let value=following;
            if(take('=')){const v=next();try{value=v.v[0]==='-'?-BigInt(v.v.slice(1)):BigInt(v.v.replace(/^\+/,''));}catch(e){fail();}}
            following=value+1n;
            const real=flags?1n<<value:value;
            const item={name:n.v,value:real>9007199254740991n||real<-9007199254740991n?String(real):Number(real)};
            metadata();if(n.doc.length)item.documentation=n.doc.join('\n');o.values.push(item);
            if(!take(',')){expect('}');break;}
          }
          out.enums.push(o);break;
        }
        case 'union':{
          const o=documented({name:ident(),namespace:space,attributes:{},members:[]});if(take(':'))o.underlying_type=type();o.attributes=metadata();expect('{');let following=1;
          while(!take('}')){
            const first=next();if(first.k!=='id')fail();
            const m={name:first.v.replace(/\./g,'_'),type:first.v};
            if(take(':'))m.type=type();
            if(take('='))following=Number(next().v);
            m.value=following++;metadata();o.members.push(m);
            if(!take(',')){expect('}');break;}
          }
          out.unions.push(o);break;
        }
        case 'rpc_service':{
          const o=documented({name:ident(),namespace:space,methods:[]});expect('{');
          while(!take('}')){
            const first=next();if(first.k!=='id')fail();expect('(');const request=ident();expect(')');expect(':');const response=ident();
            const m={name:first.v,request,response,attributes:metadata()};if(first.doc.length)m.documentation=first.doc.join('\n');o.methods.push(m);end();
          }
          out.services.push(o);break;
        }
        default:p--;fail();
      }
    }
    if(!out.types.length&&!out.enums.length&&!out.unions.length&&!out.services.length&&!out.includes.length)bad('No FlatBuffers definitions were found.');
    return out;
  }
  window.ConvertFbs=async function(file,target){
    if(file.size>8*1024*1024)bad('This schema is too large (8 MB limit).');
    const s=parse((await file.text()).replace(/^\uFEFF/,''));
    if(target==='json')return new Blob([JSON.stringify(s,null,2)],{type:'application/json'});
    const cell=v=>{let c=String(v??'');if(/^[=+\-@\t\r]/.test(c)&&!/^-?\d+(\.\d+)?$/.test(c))c="'"+c;return /[",\r\n]/.test(c)?'"'+c.replace(/"/g,'""')+'"':c;};
    const attrs=a=>Object.entries(a||{}).map(([k,v])=>v===true?k:k+': '+v).join('; ');
    const rows=[['namespace','name','kind','field','type','default_or_value','attributes','documentation']];
    for(const o of s.types)for(const f of o.fields)rows.push([o.namespace,o.name,o.kind,f.name,f.type,f.default,attrs(f.attributes),f.documentation]);
    for(const o of s.enums)for(const v of o.values)rows.push([o.namespace,o.name,'enum',v.name,o.underlying_type,v.value,'',v.documentation]);
    for(const o of s.unions)for(const m of o.members)rows.push([o.namespace,o.name,'union',m.name,m.type,m.value,'','']);
    for(const o of s.services)for(const m of o.methods)rows.push([o.namespace,o.name,'rpc',m.name,m.request+' -> '+m.response,'',attrs(m.attributes),m.documentation]);
    if(rows.length===1)bad('This schema only pulls in other files. The JSON option lists them.');
    return new Blob([rows.map(r=>r.map(cell).join(',')).join('\r\n')+'\r\n'],{type:'text/csv'});
  };
})();
