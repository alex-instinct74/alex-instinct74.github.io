// Prisma schemas (.prisma): models, fields, enums and relations to JSON or CSV
(function(){
  const bad=m=>{throw Error(m||'This Prisma schema is damaged or cut off.');};
  const SCALARS=new Set(['String','Boolean','Int','BigInt','Float','Decimal','DateTime','Json','Bytes']);
  // split a line into code and trailing comment, respecting strings
  function split(line){
    let q=false;
    for(let i=0;i<line.length;i++){const c=line[i];if(q){if(c==='\\')i++;else if(c==='"')q=false;}else if(c==='"')q=true;else if(c==='/'&&line[i+1]==='/')return [line.slice(0,i),line.slice(i)];}
    return [line,''];
  }
  const depthOf=s=>{let d=0,q=false;for(let i=0;i<s.length;i++){const c=s[i];if(q){if(c==='\\')i++;else if(c==='"')q=false;}else if(c==='"')q=true;else if(c==='('||c==='[')d++;else if(c===')'||c===']')d--;}return d;};
  function top(s){ // comma separated arguments at depth 0
    const out=[];let d=0,q=false,from=0;
    for(let i=0;i<s.length;i++){const c=s[i];if(q){if(c==='\\')i++;else if(c==='"')q=false;}else if(c==='"')q=true;else if(c==='('||c==='['||c==='{')d++;else if(c===')'||c===']'||c==='}')d--;else if(c===','&&!d){out.push(s.slice(from,i));from=i+1;}}
    out.push(s.slice(from));return out.map(x=>x.trim()).filter(Boolean);
  }
  const unquote=v=>{if(v===undefined)return v;if(/^"(?:[^"\\]|\\.)*"$/.test(v)){try{return JSON.parse(v);}catch(e){return v.slice(1,-1);}}return v;};
  const list=v=>v&&v[0]==='['?top(v.slice(1,-1)):v?[v]:[];
  function attributes(s){
    const out=[];let i=0;
    while(i<s.length){
      if(/\s/.test(s[i])){i++;continue;}
      const m=/^@@?[A-Za-z_][\w.]*/.exec(s.slice(i));if(!m)bad('An attribute in this schema could not be read: '+s.slice(i,i+40));
      i+=m[0].length;const a={name:m[0].replace(/^@+/,''),args:[],named:{}};
      if(s[i]==='('){
        let d=0,q=false,j=i;
        for(;j<s.length;j++){const c=s[j];if(q){if(c==='\\')j++;else if(c==='"')q=false;}else if(c==='"')q=true;else if(c==='(')d++;else if(c===')'&&!--d)break;}
        if(d)bad();
        for(const arg of top(s.slice(i+1,j))){const n=/^([A-Za-z_]\w*)\s*:\s*([\s\S]*)$/.exec(arg);if(n)a.named[n[1]]=n[2];else a.args.push(arg);}
        i=j+1;
      }
      out.push(a);
    }
    return out;
  }
  function parse(text){
    const lines=text.split(/\r\n?|\n/),blocks=[];let block=null,docs=[];
    for(let n=0;n<lines.length;n++){
      let [code,comment]=split(lines[n]);code=code.trim();
      const doc=comment.startsWith('///')?comment.slice(3).replace(/^ /,''):null;
      if(!code){if(doc!==null)docs.push(doc);else if(!comment)docs=[];continue;}
      if(!block){
        const m=/^(model|enum|datasource|generator|type|view)\s+([A-Za-z_]\w*)\s*\{\s*(\})?$/.exec(code);
        if(!m)bad('Line '+(n+1)+' is not a Prisma schema block.');
        block={keyword:m[1],name:m[2],documentation:docs.join('\n'),lines:[]};docs=[];
        if(m[3]){blocks.push(block);block=null;}
        continue;
      }
      if(code==='}'){blocks.push(block);block=null;docs=[];continue;}
      // arguments may run over several lines
      while(depthOf(code)>0&&n+1<lines.length)code+=' '+split(lines[++n])[0].trim();
      if(doc!==null)docs.push(doc);
      block.lines.push({code,documentation:docs.join('\n'),line:n+1});docs=[];
    }
    if(block)bad('This schema ends in the middle of a block.');
    return blocks;
  }
  function schema(text){
    const blocks=parse(text),out={datasources:[],generators:[],enums:[],models:[]};
    const enums=new Set(blocks.filter(b=>b.keyword==='enum').map(b=>b.name)),models=new Set(blocks.filter(b=>b.keyword==='model'||b.keyword==='view'||b.keyword==='type').map(b=>b.name));
    for(const b of blocks){
      if(b.keyword==='datasource'||b.keyword==='generator'){
        const o={name:b.name};for(const l of b.lines){const m=/^(\w+)\s*=\s*([\s\S]+)$/.exec(l.code);if(!m)bad('Line '+l.line+' is not a setting.');o[m[1]]=m[2][0]==='['?list(m[2]).map(unquote):unquote(m[2]);}
        out[b.keyword+'s'].push(o);continue;
      }
      if(b.keyword==='enum'){
        const e={name:b.name,documentation:b.documentation,values:[]};
        for(const l of b.lines){
          if(l.code.startsWith('@@')){const m=attributes(l.code).find(a=>a.name==='map');if(m)e.dbName=unquote(m.args[0]??m.named.name);continue;}
          const m=/^([A-Za-z_]\w*)\s*([\s\S]*)$/.exec(l.code);if(!m)bad('Line '+l.line+' is not an enum value.');
          const v={name:m[1]},map=attributes(m[2]).find(a=>a.name==='map');if(map)v.dbName=unquote(map.args[0]??map.named.name);
          e.values.push(v);
        }
        out.enums.push(e);continue;
      }
      const model={name:b.name,kind:b.keyword,documentation:b.documentation,dbName:null,primaryKey:null,uniques:[],indexes:[],fields:[]};
      for(const l of b.lines){
        if(l.code.startsWith('@@')){
          for(const a of attributes(l.code)){
            const fields=list(a.args[0]??a.named.fields);
            if(a.name==='map')model.dbName=unquote(a.args[0]??a.named.name);
            else if(a.name==='id')model.primaryKey=fields;
            else if(a.name==='unique')model.uniques.push(fields);
            else if(a.name==='index'||a.name==='fulltext')model.indexes.push(fields);
          }
          continue;
        }
        const m=/^([A-Za-z_]\w*)\s+([A-Za-z_]\w*|Unsupported\("(?:[^"\\]|\\.)*"\))(\[\])?(\?)?\s*([\s\S]*)$/.exec(l.code);
        if(!m)bad('Line '+l.line+' is not a field this page reads.');
        const attrs=attributes(m[5]),get=n=>attrs.find(a=>a.name===n),type=m[2];
        const f={name:m[1],type,list:!!m[3],optional:!!m[4],kind:SCALARS.has(type)?'scalar':enums.has(type)?'enum':models.has(type)?'object':type.startsWith('Unsupported')?'unsupported':bad('Line '+l.line+' uses the type '+type+', which this file does not define.'),isId:!!get('id'),isUnique:!!get('unique'),isUpdatedAt:!!get('updatedAt')};
        const def=get('default');if(def)f.default=def.args[0]??def.named.value??null;
        const map=get('map');if(map)f.dbName=unquote(map.args[0]??map.named.name);
        const native=attrs.find(a=>a.name.startsWith('db.'));if(native)f.nativeType=native.name.slice(3)+(native.args.length?'('+native.args.join(', ')+')':'');
        const rel=get('relation');
        if(rel)f.relation={name:unquote(rel.args[0]??rel.named.name)??null,fields:list(rel.named.fields),references:list(rel.named.references),onDelete:rel.named.onDelete??null,onUpdate:rel.named.onUpdate??null};
        if(l.documentation)f.documentation=l.documentation;
        model.fields.push(f);
      }
      // a one-field @@unique makes that field unique too
      for(const u of model.uniques)if(u.length===1)for(const f of model.fields)if(f.name===u[0].split('(')[0])f.isUnique=true;
      out.models.push(model);
    }
    if(!blocks.length)bad('No Prisma schema blocks were found.');
    return out;
  }
  window.ConvertPrisma=async function(file,target){
    if(file.size>8*1024*1024)bad('This schema is too large (8 MB limit).');
    const s=schema((await file.text()).replace(/^\uFEFF/,''));
    if(target==='json')return new Blob([JSON.stringify(s,null,2)],{type:'application/json'});
    const cell=v=>{let t=v===undefined||v===null?'':String(v);if(/^[=+\-@\t\r]/.test(t)&&!/^-?\d+(\.\d+)?$/.test(t))t="'"+t;return /[",\r\n]/.test(t)?'"'+t.replace(/"/g,'""')+'"':t;};
    const rows=[['model','field','type','list','optional','id','unique','default','relation','column']];
    for(const m of s.models)for(const f of m.fields){
      const r=f.relation,id=f.isId||(m.primaryKey||[]).some(x=>x.split('(')[0]===f.name);
      rows.push([m.name,f.name,f.type,f.list,f.optional,id,f.isUnique,f.default,r&&r.fields.length?r.fields.join(' ')+' -> '+f.type+'.'+r.references.join(' '):'',f.kind==='object'?'':f.dbName||f.name]);
    }
    if(rows.length===1)bad('This schema has no models. The JSON option lists its other blocks.');
    return new Blob([rows.map(r=>r.map(cell).join(',')).join('\r\n')+'\r\n'],{type:'text/csv'});
  };
})();
