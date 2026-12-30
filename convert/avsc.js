// Avro schemas (.avsc) to a CSV field list, or an example record as JSON. Runs only on this device.
(function(){
  const bad=m=>{throw Error(m||'This is not a readable Avro schema.');};
  const PRIM=new Set(['null','boolean','int','long','float','double','bytes','string']);
  function read(root){
    const named=new Map();
    const full=(name,ns)=>name.includes('.')||!ns?name:ns+'.'+name;
    let nodes=0;
    // turns the schema into a tree with every name resolved
    function parse(s,ns,depth){
      if(++nodes>100000||depth>60)bad('This schema is too large or too deeply nested.');
      if(Array.isArray(s))return {type:'union',branches:s.map(x=>parse(x,ns,depth+1))};
      if(typeof s==='string'){
        if(PRIM.has(s))return {type:s};
        const n=named.get(full(s,ns))||named.get(s);if(!n)bad('The schema refers to "'+s+'", which it does not define.');return n;
      }
      if(!s||typeof s!=='object')bad();
      const t=s.type;
      if(t==='record'||t==='error'||t==='enum'||t==='fixed'){
        if(typeof s.name!=='string')bad('A '+t+' has no name.');
        const name=full(s.name,s.namespace!==undefined?s.namespace:ns),inner=name.includes('.')?name.slice(0,name.lastIndexOf('.')):'';
        const node={type:t==='error'?'record':t,name,doc:s.doc,logical:s.logicalType,size:s.size,symbols:s.symbols,precision:s.precision,scale:s.scale};
        named.set(name,node);
        if(node.type==='record'){if(!Array.isArray(s.fields))bad('The record '+name+' has no fields.');node.fields=s.fields.map(f=>{if(!f||typeof f.name!=='string')bad('A field in '+name+' has no name.');return {name:f.name,type:parse(f.type,inner,depth+1),hasDefault:'default' in f,default:f.default,doc:f.doc};});}
        if(node.type==='enum'&&!(Array.isArray(s.symbols)&&s.symbols.length))bad('The enum '+name+' has no symbols.');
        if(node.type==='fixed'&&!(s.size>=0&&s.size<=4096))bad('The fixed type '+name+' has no usable size.');
        return node;
      }
      if(t==='array')return {type:'array',items:parse(s.items,ns,depth+1)};
      if(t==='map')return {type:'map',values:parse(s.values,ns,depth+1)};
      if(typeof t==='string'&&PRIM.has(t))return {type:t,logical:s.logicalType,precision:s.precision,scale:s.scale};
      return parse(t,ns,depth+1);
    }
    return parse(root,'',0);
  }
  const label=n=>n.type==='union'?n.branches.map(label).join(' | '):n.type==='array'?'array<'+label(n.items)+'>':n.type==='map'?'map<'+label(n.values)+'>':n.name?n.name:n.logical?n.type+' ('+n.logical+(n.precision?' '+n.precision+','+(n.scale||0):'')+')':n.type;
  function rows(root){
    const out=[['record','field','type','default','doc']],seen=new Set();
    const visit=n=>{
      if(n.type==='union')return n.branches.forEach(visit);
      if(n.type==='array')return visit(n.items);
      if(n.type==='map')return visit(n.values);
      if(!n.name||seen.has(n.name))return;seen.add(n.name);
      if(n.type==='enum')n.symbols.forEach(x=>out.push([n.name,x,'enum symbol','',n.doc||'']));
      else if(n.type==='fixed')out.push([n.name,'','fixed '+n.size+' bytes','',n.doc||'']);
      else{for(const f of n.fields)out.push([n.name,f.name,label(f.type),f.hasDefault?JSON.stringify(f.default):'',f.doc||'']);n.fields.forEach(f=>visit(f.type));}
    };
    visit(root);
    if(out.length===1)out.push(['','',label(root),'','']);
    return out;
  }
  // an example value in Avro's plain (not union-tagged) JSON shape
  function example(n,open){
    let budget=20000;
    const make=(n,open)=>{
      if(--budget<0)bad('The example for this schema would be too large.');
      switch(n.type){
        case 'null':return null;case 'boolean':return false;case 'int':case 'long':return 0;case 'float':case 'double':return 0;
        case 'string':return n.logical==='uuid'?'00000000-0000-0000-0000-000000000000':'string';
        case 'bytes':return '';case 'fixed':return '\u0000'.repeat(n.size);case 'enum':return n.symbols[0];
        case 'union':{const pick=n.branches.find(b=>b.type!=='null'&&!open.has(b.name))||n.branches.find(b=>b.type==='null')||n.branches[0];return pick?make(pick,open):null;}
        case 'array':return n.items.name&&open.has(n.items.name)?[]:[make(n.items,open)];
        case 'map':return n.values.name&&open.has(n.values.name)?{}:{key:make(n.values,open)};
        default:{
          if(open.has(n.name))bad('The record '+n.name+' contains itself with no way to stop, so no example can be made. Try CSV.');
          open.add(n.name);const o={};for(const f of n.fields)Object.defineProperty(o,f.name,{value:make(f.type,open),enumerable:true});open.delete(n.name);return o;
        }
      }
    };
    return make(n,open);
  }
  window.ConvertAvsc=async function(file,target){
    if(file.size>2*1024*1024)bad('This schema is too large (2 MB limit).');
    let json;try{json=JSON.parse((await file.text()).replace(/^\uFEFF/,''));}catch(e){bad('This schema is not valid JSON.');}
    const root=read(json);
    if(target==='json')return new Blob([JSON.stringify(example(root,new Set()),null,2)+'\n'],{type:'application/json'});
    const cell=v=>{let s=String(v);if(/^[=+\-@\t\r]/.test(s)&&!/^-?\d+(\.\d+)?$/.test(s))s="'"+s;return /[",\r\n]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s;};
    return new Blob([rows(root).map(r=>r.map(cell).join(',')).join('\r\n')+'\r\n'],{type:'text/csv'});
  };
})();
