// GraphQL schema and query files (.graphql, .gql) to a JSON outline or a CSV member list. Runs only on this device.
// Uses the reference parser graphql-js (graphql-lib.js, MIT). Nothing is sent to any server.
(function(){
  const bad=m=>{throw Error(m||'This is not a readable GraphQL file.');};
  let lib;
  const KIND={ObjectType:'type',InterfaceType:'interface',InputObjectType:'input',EnumType:'enum',UnionType:'union',ScalarType:'scalar'};
  function read(doc,print){
    const out={types:[],directives:[],operations:[],fragments:[]},schema={};
    const text=n=>n?n.value:undefined;
    const value=n=>n?print(n):undefined;
    const marks=d=>{const x=(d.directives||[]).map(print);return x.length?x:undefined;};
    const arg=a=>({name:a.name.value,type:print(a.type),default:value(a.defaultValue),description:text(a.description),directives:marks(a)});
    const field=f=>({name:f.name.value,type:f.type?print(f.type):undefined,args:f.arguments&&f.arguments.length?f.arguments.map(arg):undefined,default:value(f.defaultValue),description:text(f.description),directives:marks(f)});
    // the names a selection asks for, with nested ones in dotted form
    const selections=(set,pre,into,depth)=>{if(!set||depth>60)return into;for(const s of set.selections){
      if(s.kind==='Field'){const n=pre+(s.alias?s.alias.value+': ':'')+s.name.value;into.push(n);selections(s.selectionSet,n+'.',into,depth+1);}
      else if(s.kind==='FragmentSpread')into.push(pre+'...'+s.name.value);
      else selections(s.selectionSet,pre+(s.typeCondition?'(on '+s.typeCondition.name.value+').':''),into,depth+1);
      if(into.length>100000)bad('This file is too large to outline.');}return into;};
    for(const d of doc.definitions){
      const k=d.kind,t=/^(\w+?)(Definition|Extension)$/.exec(k);
      if(k==='OperationDefinition')out.operations.push({operation:d.operation,name:d.name&&d.name.value,variables:(d.variableDefinitions||[]).map(v=>({name:'$'+v.variable.name.value,type:print(v.type),default:value(v.defaultValue)})),fields:selections(d.selectionSet,'',[],0)});
      else if(k==='FragmentDefinition')out.fragments.push({name:d.name.value,on:d.typeCondition.name.value,fields:selections(d.selectionSet,'',[],0)});
      else if(k==='SchemaDefinition'||k==='SchemaExtension')for(const o of d.operationTypes||[])schema[o.operation]=o.type.name.value;
      else if(k==='DirectiveDefinition')out.directives.push({name:'@'+d.name.value,args:(d.arguments||[]).map(arg),repeatable:d.repeatable||undefined,locations:d.locations.map(l=>l.value),description:text(d.description)});
      else if(t&&KIND[t[1]]){
        const e={kind:KIND[t[1]],name:d.name.value,extension:t[2]==='Extension'||undefined,description:text(d.description),directives:marks(d)};
        if(d.interfaces&&d.interfaces.length)e.implements=d.interfaces.map(i=>i.name.value);
        if(d.fields)e.fields=d.fields.map(field);
        if(d.values)e.values=d.values.map(v=>({name:v.name.value,description:text(v.description),directives:marks(v)}));
        if(d.types)e.members=d.types.map(x=>x.name.value);
        out.types.push(e);
      }
    }
    if(Object.keys(schema).length)out.schema=schema;
    for(const key of ['types','directives','operations','fragments'])if(!out[key].length)delete out[key];
    return out;
  }
  function rows(o){
    const out=[['kind','container','member','type','arguments','description']];
    const args=a=>(a||[]).map(x=>x.name+': '+x.type+(x.default!==undefined?' = '+x.default:'')).join(', ');
    for(const t of o.types||[]){
      for(const f of t.fields||[])out.push([t.kind,t.name,f.name,f.type,args(f.args),f.description||'']);
      for(const v of t.values||[])out.push([t.kind,t.name,v.name,'','',v.description||'']);
      for(const m of t.members||[])out.push([t.kind,t.name,m,'','','']);
      if(t.kind==='scalar')out.push([t.kind,t.name,'','','',t.description||'']);
    }
    for(const d of o.directives||[])out.push(['directive',d.name,'','',args(d.args),d.description||'']);
    for(const p of o.operations||[])for(const f of p.fields)out.push([p.operation,p.name||'',f,'',args(p.variables),'']);
    for(const p of o.fragments||[])for(const f of p.fields)out.push(['fragment',p.name,f,p.on,'','']);
    return out;
  }
  window.ConvertGraphql=async function(file,target){
    if(file.size>2*1024*1024)bad('This GraphQL file is too large (2 MB limit).');
    lib=lib||await import(new URL('graphql-lib.js?v=1',document.baseURI).href);
    let doc;
    try{doc=lib.parse((await file.text()).replace(/^\uFEFF/,''),{noLocation:true});}
    catch(e){bad('This is not readable GraphQL: '+String(e.message||e).slice(0,160));}
    const o=read(doc,lib.print);
    if(target==='json')return new Blob([JSON.stringify(o,null,2)+'\n'],{type:'application/json'});
    const cell=v=>{let s=String(v===undefined?'':v);if(/^[=+\-@\t\r]/.test(s))s="'"+s;return /[",\r\n]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s;};
    return new Blob([rows(o).map(r=>r.map(cell).join(',')).join('\r\n')+'\r\n'],{type:'text/csv'});
  };
})();
