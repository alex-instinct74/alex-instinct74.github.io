// JASP files (.jasp, JASP 0.18 and newer): the data set to CSV or JSON. Category codes are written with their labels.
(function(){
  const bad=m=>{throw new Error(m);};
  const q=x=>{if(x===null||x===undefined)return '';if(typeof x==='number')return String(x);let s=String(x);if(/^[=+\-@\t\r]/.test(s)&&Number.isNaN(Number(s)))s="'"+s;return /[",\r\n]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s;};
  window.ConvertJasp=async function(file,target,SQL){
    if(file.size>150*1024*1024)bad('This file is too large to convert here.');
    let zip;try{zip=await window.JSZip.loadAsync(await file.arrayBuffer());}catch(e){bad('This is not a JASP file, or it is damaged.');}
    const entry=zip.file('internal.sqlite');
    if(!entry)bad(zip.file('data.bin')?'This file was saved by an older JASP (before 0.18). Open and save it again in a newer JASP, then convert it.':'This JASP file holds no data set.');
    let db;try{db=new SQL.Database(await entry.async('uint8array'));}catch(e){bad('The data inside this JASP file is damaged.');}
    try{
      const all=(sql,p)=>{const s=db.prepare(sql);try{if(p)s.bind(p);const out=[];while(s.step())out.push(s.getAsObject());return out;}finally{s.free();}};
      const sets=all('SELECT id FROM DataSets ORDER BY id');
      if(!sets.length)bad('This JASP file holds no data set.');
      const id=Number(sets[0].id),have=new Set(all('PRAGMA table_info(DataSet_'+id+')').map(c=>c.name));
      const cols=all('SELECT * FROM Columns WHERE dataSet=? ORDER BY colIdx,id',[id]);
      const count=all('SELECT count(*) n FROM DataSet_'+id)[0].n;
      if(!cols.length)bad('This JASP file holds no data columns.');
      if(count*cols.length>5e6)bad('This data set is too large to convert here.');
      const columns=cols.map(c=>{
        const type=String(c.columnType||''),scale=type==='scale',base='Column_'+Number(c.id);
        const pick=have.has(base)?base:scale?base+'_DBL':base+'_INT';
        if(!have.has(pick))bad('This JASP file uses a data layout this converter cannot read.');
        const labels=new Map();
        for(const l of all('SELECT value,label,originalValueJson FROM Labels WHERE columnId=? ORDER BY ordering',[c.id])){
          let shown=l.label;
          if((shown===null||shown==='')&&l.originalValueJson){try{shown=JSON.parse(l.originalValueJson);}catch(e){shown=l.originalValueJson.trim();}}
          if(shown!==null&&shown!==''&&!labels.has(l.value))labels.set(l.value,shown);
        }
        const values=all('SELECT '+pick+' v FROM DataSet_'+id+' ORDER BY rowNumber').map(r=>{
          let x=r.v;
          if(x===null||x===-2147483648)return null;
          if(!scale&&labels.has(x))return labels.get(x);
          if(typeof x==='string'){const t=x.toLowerCase();if(t==='nan')return null;if(t==='inf')return 'Inf';if(t==='-inf')return '-Inf';}
          if(typeof x==='number'&&!Number.isFinite(x))return String(x);
          return x;
        });
        return {name:c.name,title:c.title&&c.title!==c.name?c.title:undefined,description:c.description||undefined,type,values};
      });
      if(target==='json')return new Blob([JSON.stringify({rows:count,columns})+'\n'],{type:'application/json'});
      const out=[columns.map(c=>q(c.name)).join(',')+'\r\n'];
      for(let r=0;r<count;r++)out.push(columns.map(c=>q(c.values[r])).join(',')+'\r\n');
      return new Blob(out,{type:'text/csv'});
    }catch(e){if(/no such|malformed|not a database/i.test(e.message))bad('The data inside this JASP file is damaged or uses a layout this converter cannot read.');throw e;}
    finally{db.close();}
  };
})();
