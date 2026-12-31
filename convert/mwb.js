// MySQL Workbench models (.mwb) to SQL schema, CSV column list, or JSON
(function(){
  const bad=m=>{throw Error(m);};
  const kids=(e,tag)=>Array.from(e?e.children:[]).filter(c=>!tag||c.tagName===tag);
  const at=(e,key)=>kids(e).find(c=>c.getAttribute('key')===key);
  const str=(e,key)=>{const v=at(e,key);return v?v.textContent:'';};
  const num=(e,key,d)=>{const v=str(e,key);return v===''?d:Number(v);};
  const list=(e,key)=>kids(at(e,key));
  const id=n=>'`'+String(n).replace(/`/g,'``')+'`';
  const lit=s=>"'"+String(s).replace(/\\/g,'\\\\').replace(/'/g,"''").replace(/\n/g,'\\n').replace(/\r/g,'\\r')+"'";
  function read(xml){
    const doc=new DOMParser().parseFromString(xml,'text/xml');
    if(doc.getElementsByTagName('parsererror').length||doc.documentElement.tagName!=='data')bad('The model inside this file is damaged.');
    const all=Array.from(doc.getElementsByTagName('value'));
    const catalogs=all.filter(v=>/^db\.[a-z.]*Catalog$/.test(v.getAttribute('struct-name')||''));
    if(!catalogs.length)bad('No database model was found in this file.');
    const byId=new Map();for(const v of all)if(v.id)byId.set(v.id,v);
    const out=[];
    for(const catalog of catalogs){
      const userTypes=new Map(list(catalog,'userDatatypes').map(u=>[u.id,str(u,'name')]));
      const nameOf=i=>{const v=byId.get(i);return v?str(v,'name'):'';};
      for(const s of list(catalog,'schemata')){
        const tables=list(s,'tables').filter(t=>!num(t,'isStub',0)).map(t=>{
          const columns=list(t,'columns').map(c=>{
            const link=str(c,'userType')||str(c,'simpleType')||str(c,'structuredType');
            let type=userTypes.get(link)||(byId.has(link)?nameOf(link):link.split('.').pop().replace(/_f$/,''));
            type=(type||'').toUpperCase();
            const isUser=userTypes.has(link);
            const params=str(c,'datatypeExplicitParams'),len=num(c,'length',-1),p=num(c,'precision',-1),sc=num(c,'scale',-1);
            if(!isUser){
              if(params)type+=params.startsWith('(')?params:'('+params+')';
              else if(len>=0)type+='('+len+')';
              else if(p>=0)type+='('+p+(sc>=0?','+sc:'')+')';
            }
            const flags=list(c,'flags').map(f=>f.textContent.toUpperCase());
            let def=str(c,'defaultValue');if(!def&&num(c,'defaultValueIsNull',0))def='NULL';
            return {id:c.id,name:str(c,'name'),type,flags:isUser?[]:flags,charset:str(c,'characterSetName'),collation:str(c,'collationName'),nullable:!num(c,'isNotNull',0),default:def===''?null:def,
              autoIncrement:!!num(c,'autoIncrement',0),generated:num(c,'generated',0)?{expression:str(c,'expression'),storage:str(c,'generatedStorage')||'VIRTUAL'}:null,comment:str(c,'comment')};
          });
          const indexes=list(t,'indices').map(i=>({name:str(i,'name'),type:(str(i,'indexType')||'INDEX').toUpperCase(),
            columns:list(i,'columns').map(ic=>({name:nameOf(str(ic,'referencedColumn')),length:num(ic,'columnLength',0),descending:!!num(ic,'descend',0),expression:str(ic,'expression')}))}));
          const foreignKeys=list(t,'foreignKeys').map(f=>{
            const rt=byId.get(str(f,'referencedTable'));
            return {name:str(f,'name'),columns:list(f,'columns').map(l=>nameOf(l.textContent)),
              referencedSchema:rt&&byId.get(str(rt,'owner'))?nameOf(str(rt,'owner')):str(s,'name'),referencedTable:rt?str(rt,'name'):'',
              referencedColumns:list(f,'referencedColumns').map(l=>nameOf(l.textContent)),onDelete:str(f,'deleteRule'),onUpdate:str(f,'updateRule')};
          }).filter(f=>f.columns.length&&f.referencedTable);
          const triggers=list(t,'triggers').map(x=>({name:str(x,'name'),sql:str(x,'sqlDefinition')})).filter(x=>x.sql);
          return {name:str(t,'name'),engine:str(t,'tableEngine'),charset:str(t,'defaultCharacterSetName'),comment:str(t,'comment'),columns,indexes,foreignKeys,triggers};
        });
        const views=list(s,'views').map(v=>({name:str(v,'name'),sql:str(v,'sqlDefinition')}));
        const routines=list(s,'routines').map(v=>({name:str(v,'name'),type:str(v,'routineType'),sql:str(v,'sqlDefinition')}));
        if(tables.length||views.length||routines.length)out.push({schema:str(s,'name'),tables,views,routines});
      }
    }
    if(!out.length)bad('This model has no tables, views or routines.');
    return out;
  }
  function sql(schemas){
    const out=['-- Generated from a MySQL Workbench model. Table rows (inserts) are not included.','SET FOREIGN_KEY_CHECKS = 0;',''],later=[],fks=[];
    const block=q=>'DELIMITER $$\n'+q.trim().replace(/(\$\$|;)+$/,'')+'$$\nDELIMITER ;\n';
    const stmt=q=>q.trim().replace(/;+$/,'')+';\n';
    for(const s of schemas){
      out.push('CREATE SCHEMA IF NOT EXISTS '+id(s.schema)+';','USE '+id(s.schema)+';','');
      for(const t of s.tables){
        const lines=t.columns.map(c=>{
          let l=id(c.name)+' '+c.type;
          for(const f of c.flags)l+=' '+f;
          if(/^\w+$/.test(c.charset))l+=' CHARACTER SET '+c.charset;
          if(/^\w+$/.test(c.collation))l+=' COLLATE '+c.collation;
          if(c.generated)l+=' GENERATED ALWAYS AS ('+c.generated.expression+') '+c.generated.storage.toUpperCase();
          l+=c.nullable?' NULL':' NOT NULL';
          if(!c.generated&&c.default!==null)l+=' DEFAULT '+c.default;
          if(c.autoIncrement)l+=' AUTO_INCREMENT';
          if(c.comment)l+=' COMMENT '+lit(c.comment);
          return l;
        });
        for(const i of t.indexes){
          const cols='('+i.columns.map(c=>(c.expression?'('+c.expression+')':id(c.name)+(c.length>0?'('+c.length+')':''))+(c.descending?' DESC':'')).join(', ')+')';
          if(i.type==='FOREIGN'&&!i.columns.length)continue;
          if(i.type==='PRIMARY')lines.push('PRIMARY KEY '+cols);
          else lines.push((['UNIQUE','FULLTEXT','SPATIAL'].includes(i.type)?i.type+' ':'')+'KEY '+id(i.name)+' '+cols);
        }
        out.push('CREATE TABLE IF NOT EXISTS '+id(s.schema)+'.'+id(t.name)+' (\n  '+lines.join(',\n  ')+'\n)'+(t.engine?' ENGINE = '+t.engine:'')+(t.charset?' DEFAULT CHARACTER SET = '+t.charset:'')+(t.comment?' COMMENT = '+lit(t.comment):'')+';','');
        for(const f of t.foreignKeys){
          const rule=r=>/^(RESTRICT|CASCADE|SET NULL|NO ACTION|SET DEFAULT)$/i.test(r)?r.toUpperCase():'';
          fks.push('ALTER TABLE '+id(s.schema)+'.'+id(t.name)+' ADD CONSTRAINT '+id(f.name)+' FOREIGN KEY ('+f.columns.map(id).join(', ')+') REFERENCES '+id(f.referencedSchema)+'.'+id(f.referencedTable)+' ('+f.referencedColumns.map(id).join(', ')+')'+(rule(f.onDelete)?' ON DELETE '+rule(f.onDelete):'')+(rule(f.onUpdate)?' ON UPDATE '+rule(f.onUpdate):'')+';');
        }
      }
      const use='USE '+id(s.schema)+';\n';
      for(const v of s.views)if(v.sql)later.push(use+stmt(v.sql));
      for(const r of s.routines)if(r.sql)later.push(use+block(r.sql));
      for(const t of s.tables)for(const g of t.triggers)later.push(use+block(g.sql));
    }
    if(fks.length)out.push(...fks,'');
    out.push(...later,'SET FOREIGN_KEY_CHECKS = 1;','');
    return out.join('\n');
  }
  window.ConvertMwb=async function(file,target){
    if(file.size>50*1024*1024)bad('This model is too large (50 MB limit).');
    let zip;try{zip=await window.JSZip.loadAsync(await file.arrayBuffer());}catch(e){bad('This is not a MySQL Workbench model (.mwb) or it is damaged.');}
    const entry=zip.file('document.mwb.xml');if(!entry)bad('No Workbench model was found inside this file.');
    const xml=await entry.async('string');
    if(xml.length>150*1024*1024)bad('This model is too large to convert here.');
    const schemas=read(xml);
    if(target==='sql')return new Blob([sql(schemas)],{type:'application/sql'});
    if(target==='json')return new Blob([JSON.stringify(schemas,(k,v)=>k==='id'?undefined:v,2)],{type:'application/json'});
    const cell=v=>{let c=String(v);if(/^[=+\-@\t\r]/.test(c))c="'"+c;return /[",\r\n]/.test(c)?'"'+c.replace(/"/g,'""')+'"':c;};
    const rows=[['schema','table','column','type','nullable','default','auto_increment','primary_key','references','comment']];
    for(const s of schemas)for(const t of s.tables){
      const pk=new Set(t.indexes.filter(i=>i.type==='PRIMARY').flatMap(i=>i.columns.map(c=>c.name)));
      for(const c of t.columns){
        const refs=t.foreignKeys.flatMap(f=>f.columns.map((n,k)=>n===c.name?f.referencedSchema+'.'+f.referencedTable+'.'+f.referencedColumns[k]:null)).filter(Boolean);
        rows.push([s.schema,t.name,c.name,[c.type,...c.flags].join(' '),c.nullable?'yes':'no',c.default===null?'':c.default,c.autoIncrement?'yes':'no',pk.has(c.name)?'yes':'no',refs.join('; '),c.comment]);
      }
    }
    if(rows.length<2)bad('This model has no table columns to list.');
    return new Blob([rows.map(r=>r.map(cell).join(',')).join('\r\n')+'\r\n'],{type:'text/csv'});
  };
})();
