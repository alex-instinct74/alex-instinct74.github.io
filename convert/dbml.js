// DBML database diagrams (.dbml) to PostgreSQL, JSON or CSV
(function(){
  const bad=m=>{throw Error(m||'This DBML file is damaged or cut off.');};
  function lex(s){
    const t=[];let i=0,line=1,space=false;
    const push=(k,v)=>{t.push({k,v,line,space});space=false;if(t.length>600000)bad('This diagram is too large to convert here.');};
    const id=/[\p{L}\p{M}\p{N}_$]+(?:\.\d+)?/uy;
    while(i<s.length){
      const c=s[i];
      if(c==='\n'){push('nl','\n');line++;i++;continue;}
      if(c===' '||c==='\t'||c==='\r'){space=true;i++;continue;}
      if(c==='/'&&s[i+1]==='/'){while(i<s.length&&s[i]!=='\n')i++;continue;}
      if(c==='/'&&s[i+1]==='*'){const e=s.indexOf('*/',i+2);if(e<0)bad();for(let j=i;j<e;j++)if(s[j]==='\n')line++;i=e+2;space=true;continue;}
      if(s.startsWith("'''",i)){
        let j=i+3,out='';for(;;){if(j>=s.length)bad('A long note is never closed.');if(s.startsWith("'''",j))break;if(s[j]==='\\'&&j+1<s.length){if(s[j+1]!=='\n')out+=s[j+1]==='\\'||s[j+1]==="'"?s[j+1]:'\\'+s[j+1];j+=2;continue;}out+=s[j++];}
        // strip the shared indentation
        const lines=out.split('\n');while(lines.length&&!lines[0].trim())lines.shift();while(lines.length&&!lines[lines.length-1].trim())lines.pop();
        const pad=Math.min(...lines.filter(x=>x.trim()).map(x=>x.length-x.trimStart().length));
        for(let k=i;k<j;k++)if(s[k]==='\n')line++;
        push('str',lines.map(x=>x.slice(pad||0)).join('\n'));i=j+3;continue;
      }
      if(c==="'"||c==='"'||c==='`'){
        let j=i+1,out='';for(;;){if(j>=s.length||(c!=='`'&&s[j]==='\n'))bad('Line '+line+' has a quote that is never closed.');if(s[j]===c)break;if(c!=='`'&&s[j]==='\\'&&j+1<s.length){out+=s[j+1];j+=2;continue;}if(s[j]==='\n')line++;out+=s[j++];}
        push(c==="'"?'str':c==='"'?'qid':'expr',out);i=j+1;continue;
      }
      id.lastIndex=i;const m=id.exec(s);
      if(m){push('id',m[0]);i=id.lastIndex;continue;}
      if(c==='<'&&s[i+1]==='>'){push('p','<>');i+=2;continue;}
      if(c==='#'){let j=i+1;while(/[0-9A-Fa-f]/.test(s[j]||''))j++;push('id',s.slice(i,j));i=j;continue;}
      push('p',c);i++;
    }
    push('eof','');return t;
  }
  function parse(text){
    const t=lex(text);let p=0;
    const peek=(o=0)=>t[p+o],next=()=>t[p++];
    const fail=()=>bad('Line '+peek().line+' is not DBML this page reads.');
    const is=v=>peek().k==='p'&&peek().v===v;
    const take=v=>{if(is(v)){p++;return true;}return false;};
    const expect=v=>{if(!take(v))fail();};
    const nl=()=>{while(peek().k==='nl')p++;};
    const name=()=>{const x=next();if(x.k!=='id'&&x.k!=='qid'){p--;fail();}return x.v;};
    const qualified=()=>{const parts=[name()];while(take('.'))parts.push(name());return parts;};
    const word=()=>peek().k==='id'?peek().v.toLowerCase():'';
    const skipBlock=()=>{nl();expect('{');let d=1;while(d){const x=next();if(x.k==='eof')bad();if(x.k==='p'&&x.v==='{')d++;else if(x.k==='p'&&x.v==='}')d--;}};
    const note=()=>{ // after the word Note
      if(take(':')){nl();const x=next();if(x.k!=='str'&&x.k!=='qid')fail();return x.v;}
      nl();expect('{');nl();const x=next();if(x.k!=='str'&&x.k!=='qid')fail();nl();expect('}');return x.v;
    };
    // [a, key: value, ...] as a list of [key words, value tokens]
    const settings=()=>{
      const out=[];if(!take('['))return out;
      for(;;){
        nl();if(take(']'))break;
        const key=[];while(peek().k==='id'){key.push(next().v.toLowerCase());nl();}
        const value=[];
        if(take(':')){nl();let d=0;while(d||!(is(',')||is(']'))){const x=next();if(x.k==='eof')bad();if(x.k==='nl')continue;if(x.v==='('&&x.k==='p')d++;if(x.v===')'&&x.k==='p')d--;value.push(x);}}
        if(!key.length)fail();
        out.push([key.join(' '),value]);nl();if(!take(',')){nl();expect(']');break;}
      }
      return out;
    };
    const literal=v=>{
      if(!v.length)return null;const a=v[0];
      if(a.k==='str'||(a.k==='qid'&&v.length===1))return {type:'string',value:a.v};
      if(a.k==='expr')return {type:'expression',value:a.v};
      // schema.enum.value written as a default
      if(v.length>2&&v.every((x,i)=>i%2?x.k==='p'&&x.v==='.':x.k==='id'||x.k==='qid')&&!/^\d/.test(a.v))return {type:'string',value:v[v.length-1].v};
      const raw=v.map(x=>x.v).join('');
      if(/^-?\d+(\.\d+)?(e[+-]?\d+)?$/i.test(raw))return {type:'number',value:raw};
      if(/^(true|false)$/i.test(raw))return {type:'boolean',value:raw.toLowerCase()};
      if(/^null$/i.test(raw))return {type:'null',value:'null'};
      return {type:'expression',value:raw};
    };
    const endpoint=parts=>{ // [schema.]table.column or [schema.]table.(a, b)
      let columns;
      if(take('(')){columns=[];do{nl();columns.push(name());nl();}while(take(','));expect(')');}
      else{if(parts.length<2)fail();columns=[parts.pop()];}
      if(!parts.length||parts.length>2)fail();
      return {schema:parts.length===2?parts[0]:'public',table:parts[parts.length-1],columns};
    };
    const readEndpoint=()=>{const parts=[name()];while(take('.')){if(is('('))break;parts.push(name());}return endpoint(parts);};
    const operator=()=>{take('?');let op;if(take('<>'))op='<>';else if(take('<'))op='<';else if(take('>'))op='>';else if(take('-'))op='-';else fail();take('?');return op;};
    const out={project:null,enums:[],tables:[],refs:[],tableGroups:[]},partials=new Map();
    const column=()=>{
      const c={name:name(),type:'',pk:false,unique:false,notNull:false,increment:false,default:null,note:null,checks:[]};
      let type=name();while(take('.'))type+='.'+name();
      if(is('(')){let d=0,a='';do{const x=next();if(x.k==='eof')bad();if(x.k==='nl')continue;if(x.v==='(')d++;else if(x.v===')')d--;a+=x.v===','?', ':(x.k==='str'?"'"+x.v.replace(/'/g,"''")+"'":x.v);}while(d);type+=a;}
      while(is('[')&&peek(1).k==='p'&&peek(1).v===']'){p+=2;type+='[]';}
      c.type=type;
      // old style: pk and unique written without brackets
      while(word()==='pk'||word()==='unique'){if(next().v.toLowerCase()==='pk')c.pk=true;else c.unique=true;}
      for(const [key,v] of settings()){
        if(key==='pk'||key==='primary key')c.pk=true;
        else if(key==='unique')c.unique=true;
        else if(key==='not null')c.notNull=true;
        else if(key==='increment')c.increment=true;
        else if(key==='default')c.default=literal(v);
        else if(key==='note')c.note=v[0]?.v??null;
        else if(key==='check')c.checks.push(v[0]?.v??'');
        else if(key==='ref'){
          let i=0;const sub=v.slice();let op='';while(sub.length&&sub[0].k==='p'&&['<>','<','>','-','?'].includes(sub[0].v)){const x=sub.shift().v;if(x!=='?')op=x;}
          const parts=sub.filter(x=>!(x.k==='p'&&(x.v==='.'||x.v==='?'))).map(x=>x.v);
          if(!op||parts.length<2||parts.length>3)fail();
          c.ref={op,schema:parts.length===3?parts[0]:'public',table:parts[parts.length-2],column:parts[parts.length-1]};
        }
      }
      if(peek().k!=='nl'&&peek().k!=='eof'&&!is('}'))fail();
      return c;
    };
    const tableBody=table=>{
      nl();expect('{');
      for(;;){
        nl();if(take('}'))break;
        const w=word(),after=peek(1);
        if(w==='note'&&after.k==='p'&&(after.v===':'||after.v==='{')){p++;table.note=note();}
        else if(w==='indexes'&&(after.v==='{'||after.k==='nl')){
          p++;nl();expect('{');
          for(;;){
            nl();if(take('}'))break;
            const columns=[];
            const one=inside=>{const x=next();let item;if(x.k==='expr')item={expression:x.v};else if(x.k==='id'||x.k==='qid')item={column:x.v};else{p--;fail();}
              if(inside)for(const [key] of settings()){if(key==='desc'||key==='asc')item.order=key;else fail();}columns.push(item);};
            if(take('(')){do{nl();one(true);nl();}while(take(','));expect(')');}else one(false);
            const ix={columns,pk:false,unique:false,name:null,type:null};
            for(const [key,v] of settings()){if(key==='desc'||key==='asc')columns[0].order=key;else if(key==='pk'||key==='primary key')ix.pk=true;else if(key==='unique')ix.unique=true;else if(key==='name')ix.name=v[0]?.v??null;else if(key==='type')ix.type=v[0]?.v??null;}
            table.indexes.push(ix);
          }
        }else if(w==='checks'&&(after.v==='{'||after.k==='nl')){
          p++;nl();expect('{');
          for(;;){nl();if(take('}'))break;const x=next();if(x.k!=='expr')fail();const k={expression:x.v,name:null};for(const [key,v] of settings())if(key==='name')k.name=v[0]?.v??null;table.checks.push(k);}
        }else if(w==='records'){p++;while(peek().k!=='eof'&&!is('{'))p++;skipBlock();}
        else if(take('~')){const n=name();table.partials.push(n);table.columns.push({inject:n});}
        else table.columns.push(column());
        if(table.columns.length>5000)bad('This diagram is too large to convert here.');
      }
    };
    for(;;){
      nl();if(peek().k==='eof')break;
      const w=word();
      if(w==='table'||w==='tablepartial'){
        p++;const parts=qualified();if(parts.length>2)fail();
        const table={schema:parts.length===2?parts[0]:'public',name:parts[parts.length-1],alias:null,note:null,columns:[],indexes:[],checks:[],partials:[]};
        if(word()==='as'){p++;table.alias=name();}
        for(const [key,v] of settings())if(key==='note')table.note=v[0]?.v??null;
        tableBody(table);
        if(w==='table')out.tables.push(table);else partials.set(table.name,table);
      }else if(w==='enum'){
        p++;const parts=qualified(),e={schema:parts.length===2?parts[0]:'public',name:parts[parts.length-1],values:[]};
        nl();expect('{');
        for(;;){nl();if(take('}'))break;const x=next();if(!['id','qid','str'].includes(x.k))fail();const v={name:x.v,note:null};for(const [key,val] of settings())if(key==='note')v.note=val[0]?.v??null;e.values.push(v);}
        out.enums.push(e);
      }else if(w==='ref'){
        p++;if(peek().k==='id'||peek().k==='qid')qualified();
        const one=()=>{const from=readEndpoint(),op=operator(),to=readEndpoint(),r={from,op,to,onDelete:null,onUpdate:null};for(const [key,v] of settings()){const x=v.map(a=>a.v).join(' ').toUpperCase();if(key==='delete')r.onDelete=x;else if(key==='update')r.onUpdate=x;}out.refs.push(r);};
        if(take(':')){nl();one();}else{nl();expect('{');for(;;){nl();if(take('}'))break;one();}}
      }else if(w==='project'){p++;const n=peek().k==='id'||peek().k==='qid'?name():null;out.project={name:n};skipBlock();}
      else if(w==='tablegroup'){
        p++;const n=name();settings();nl();expect('{');const tables=[];
        for(;;){nl();if(take('}'))break;if(word()==='note'&&(peek(1).v===':'||peek(1).v==='{')){p++;note();continue;}tables.push(qualified().join('.'));}
        out.tableGroups.push({name:n,tables});
      }else if(['note','records','diagramview','metadata','dep'].includes(w)){
        p++;while(peek().k!=='eof'&&peek().k!=='nl'&&!is('{'))p++;
        nl();if(is('{'))skipBlock();
      }
      else fail();
    }
    if(!out.tables.length&&!out.enums.length)bad('This file defines no tables.');
    // expand partials, then resolve aliases and inline references
    for(const table of out.tables){
      // columns written in the table win; otherwise the partial injected last wins
      const own=new Set(table.columns.filter(c=>!c.inject).map(c=>c.name)),cols=[],injected=new Map();
      for(const c of table.columns){
        if(!c.inject)continue;
        const part=partials.get(c.inject);if(!part)bad('The table '+table.name+' uses a partial that is not defined: '+c.inject);
        for(const pc of part.columns)if(!pc.inject&&!own.has(pc.name))injected.set(pc.name,{from:c,column:pc});
        table.indexes.push(...part.indexes);table.checks.push(...part.checks);
      }
      for(const c of table.columns){
        if(!c.inject){cols.push(c);continue;}
        for(const x of injected.values())if(x.from===c)cols.push({...x.column});
      }
      table.columns=cols;delete table.partials;
    }
    const alias=new Map();for(const t of out.tables)if(t.alias)alias.set(t.alias,t);
    const fix=e=>{if(e.schema==='public'&&alias.has(e.table)){const t=alias.get(e.table);e.schema=t.schema;e.table=t.name;}return e;};
    for(const table of out.tables)for(const c of table.columns)if(c.ref){const r=c.ref;delete c.ref;out.refs.push({from:{schema:table.schema,table:table.name,columns:[c.name]},op:r.op,to:{schema:r.schema,table:r.table,columns:[r.column]},onDelete:null,onUpdate:null});}
    for(const r of out.refs){fix(r.from);fix(r.to);}
    return out;
  }
  const q=n=>'"'+String(n).replace(/"/g,'""')+'"';
  const lit=s=>"'"+String(s).replace(/'/g,"''")+"'";
  function sql(d){
    const out=[],full=(s,n)=>(s==='public'?'':q(s)+'.')+q(n);
    for(const s of new Set([...d.enums,...d.tables].map(x=>x.schema)))if(s!=='public')out.push('CREATE SCHEMA IF NOT EXISTS '+q(s)+';');
    const enums=new Map();for(const e of d.enums){enums.set(e.schema+'.'+e.name,e);out.push('CREATE TYPE '+full(e.schema,e.name)+' AS ENUM ('+e.values.map(v=>lit(v.name)).join(', ')+');');}
    const typeOf=c=>{const m=/^(.*?)((?:\[\])*)$/.exec(c.type),base=m[1],e=enums.get(base.includes('.')?base:'public.'+base);if(e)return full(e.schema,e.name)+m[2];return /^[A-Za-z_][\w$]*( [A-Za-z_]\w*)*(\s*\([^;]*\))?( [A-Za-z_]\w*)*$/.test(base)?c.type:q(base)+m[2];};
    const tables=new Map(d.tables.map(t=>[t.schema+'.'+t.name,t]));
    const index=i=>i.columns.map(c=>(c.expression!==undefined?'('+c.expression+')':q(c.column))+(c.order==='desc'?' DESC':'')).join(', ');
    const comments=[];
    for(const t of d.tables){
      const pk=t.columns.filter(c=>c.pk).map(c=>q(c.name)),pkIndex=t.indexes.find(i=>i.pk);
      const lines=t.columns.map(c=>{
        let s='  '+q(c.name)+' '+typeOf(c);
        if(c.increment&&/^(int|integer|int2|int4|int8|bigint|smallint)$/i.test(c.type))s+=' GENERATED BY DEFAULT AS IDENTITY';
        else if(c.default&&c.default.type!=='null'){const v=c.default;s+=' DEFAULT '+(v.type==='string'?lit(v.value):v.type==='expression'?'('+v.value+')':v.value.toUpperCase());}
        if(pk.length===1&&c.pk)s+=' PRIMARY KEY';
        if(c.unique&&!(c.pk&&pk.length===1))s+=' UNIQUE';
        if(c.notNull)s+=' NOT NULL';
        for(const k of c.checks)s+=' CHECK ('+k+')';
        if(c.note)comments.push('COMMENT ON COLUMN '+full(t.schema,t.name)+'.'+q(c.name)+' IS '+lit(c.note)+';');
        return s;
      });
      if(pk.length>1)lines.push('  PRIMARY KEY ('+pk.join(', ')+')');else if(!pk.length&&pkIndex)lines.push('  PRIMARY KEY ('+index(pkIndex)+')');
      for(const k of t.checks)lines.push('  '+(k.name?'CONSTRAINT '+q(k.name)+' ':'')+'CHECK ('+k.expression+')');
      out.push('CREATE TABLE '+full(t.schema,t.name)+' (\n'+lines.join(',\n')+'\n);');
      for(const i of t.indexes)if(!i.pk)out.push('CREATE '+(i.unique?'UNIQUE ':'')+'INDEX '+(i.name?q(i.name)+' ':'')+'ON '+full(t.schema,t.name)+(i.type&&/^(btree|hash|gin|gist|brin)$/i.test(i.type)?' USING '+i.type.toUpperCase():'')+' ('+index(i)+');');
      if(t.note)comments.push('COMMENT ON TABLE '+full(t.schema,t.name)+' IS '+lit(t.note)+';');
    }
    const action=a=>a&&/^(CASCADE|RESTRICT|NO ACTION|SET NULL|SET DEFAULT)$/.test(a)?a:null;
    const links=[],taken=new Set(d.tables.map(t=>t.name));
    for(const r of d.refs){
      for(const e of [r.from,r.to])if(!tables.has(e.schema+'.'+e.table))bad('A reference points to a table that is not defined: '+e.table);
      if(r.op==='<>'){
        // many-to-many needs a joining table
        let name=r.from.table+'_'+r.to.table,k=0;const base=name;while(taken.has(name))name=base+'('+(++k)+')';taken.add(name);
        const sides=[r.from,r.to].map(e=>({e,cols:e.columns.map(c=>({c,as:e.table+'_'+c,type:typeOf(tables.get(e.schema+'.'+e.table).columns.find(x=>x.name===c)||bad('A reference names a column that is not defined: '+c))}))}));
        const all=sides.flatMap(s=>s.cols);
        out.push('CREATE TABLE '+full(r.from.schema,name)+' (\n'+all.map(c=>'  '+q(c.as)+' '+c.type+' NOT NULL').join(',\n')+',\n  PRIMARY KEY ('+all.map(c=>q(c.as)).join(', ')+')\n);');
        for(const s of sides)links.push('ALTER TABLE '+full(r.from.schema,name)+' ADD FOREIGN KEY ('+s.cols.map(c=>q(c.as)).join(', ')+') REFERENCES '+full(s.e.schema,s.e.table)+' ('+s.cols.map(c=>q(c.c)).join(', ')+');');
        continue;
      }
      const [child,parent]=r.op==='<'?[r.to,r.from]:[r.from,r.to];
      links.push('ALTER TABLE '+full(child.schema,child.table)+' ADD FOREIGN KEY ('+child.columns.map(q).join(', ')+') REFERENCES '+full(parent.schema,parent.table)+' ('+parent.columns.map(q).join(', ')+')'+(action(r.onDelete)?' ON DELETE '+r.onDelete:'')+(action(r.onUpdate)?' ON UPDATE '+r.onUpdate:'')+';');
    }
    return '-- PostgreSQL\n'+[...out,...links,...comments].join('\n\n')+'\n';
  }
  window.ConvertDbml=async function(file,target){
    if(file.size>4*1024*1024)bad('This diagram is too large (4 MB limit).');
    const d=parse((await file.text()).replace(/^\uFEFF/,''));
    if(target==='json')return new Blob([JSON.stringify(d,null,2)],{type:'application/json'});
    if(target==='sql')return new Blob([sql(d)],{type:'application/sql'});
    const cell=v=>{let s=v===null||v===undefined?'':String(v);if(/^[=+\-@\t\r]/.test(s)&&!/^-?\d+(\.\d+)?$/.test(s))s="'"+s;return /[",\r\n]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s;};
    const rows=[['table','column','type','pk','unique','not_null','default','references','note']];
    for(const t of d.tables)for(const c of t.columns){
      const refs=[];for(const r of d.refs){const [a,b]=r.op==='<'?[r.to,r.from]:[r.from,r.to];if(a.schema===t.schema&&a.table===t.name&&a.columns.includes(c.name))refs.push((b.schema==='public'?'':b.schema+'.')+b.table+'.'+b.columns[a.columns.indexOf(c.name)]);}
      rows.push([(t.schema==='public'?'':t.schema+'.')+t.name,c.name,c.type,c.pk,c.unique,c.notNull,c.default?.value,refs.join(' '),c.note]);
    }
    return new Blob([rows.map(r=>r.map(cell).join(',')).join('\r\n')+'\r\n'],{type:'text/csv'});
  };
})();
