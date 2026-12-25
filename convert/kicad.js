// KiCad boards (.kicad_pcb) and schematics (.kicad_sch) to a component list as CSV or JSON, on device
(function(){
  const fail=m=>{throw Error(m);};
  function parse(text){
    const re=/\s*(?:(\()|(\))|"((?:[^"\\]|\\[\s\S])*)"|([^\s()"]+))/y;
    const root=[],stack=[root];let m,count=0;const end=text.replace(/\s+$/,'').length;re.lastIndex=0;
    while(re.lastIndex<end){
      if(!(m=re.exec(text)))fail('This file is damaged or cut off.');
      if(m[1]){const l=[];stack[stack.length-1].push(l);stack.push(l);if(stack.length>200)fail('This file is nested too deeply.');}
      else if(m[2]){if(stack.length<2)fail('This file has unbalanced brackets.');stack.pop();}
      else stack[stack.length-1].push(m[3]!==undefined?m[3].replace(/\\([\s\S])/g,(x,c)=>c==='n'?'\n':c==='t'?'\t':c):m[4]);
      if(++count>8e6)fail('This file is too large to convert here.');
    }
    if(stack.length!==1)fail('This file is cut off.');
    return root[0];
  }
  const all=(n,key)=>n.filter(c=>Array.isArray(c)&&c[0]===key);
  const one=(n,key)=>n.find(c=>Array.isArray(c)&&c[0]===key);
  const val=(n,key)=>{const c=one(n,key);return c&&typeof c[1]==='string'?c[1]:'';};
  const props=n=>{const o=new Map();for(const p of all(n,'property'))if(typeof p[1]==='string'&&typeof p[2]==='string')o.set(p[1],p[2]);return o;};
  const natural=(a,b)=>a.reference.localeCompare(b.reference,'en',{numeric:true});
  function board(doc){
    const rows=[];
    for(const f of doc.filter(c=>Array.isArray(c)&&(c[0]==='footprint'||c[0]==='module'))){
      const p=props(f),text={};for(const t of all(f,'fp_text'))if(t[1]==='reference'||t[1]==='value')text[t[1]]=t[2];
      const at=one(f,'at')||[];const attr=(one(f,'attr')||[]).slice(1);
      const layer=val(f,'layer');
      rows.push({reference:p.get('Reference')??text.reference??'',value:p.get('Value')??text.value??'',footprint:typeof f[1]==='string'?f[1]:'',side:/^B\.|bottom|back/i.test(layer)?'bottom':/^F\.|top|front/i.test(layer)?'top':layer,
        x_mm:Number(at[1]||0),y_down_mm:Number(at[2]||0),rotation:Number(at[3]||0),type:attr.includes('smd')?'smd':attr.includes('through_hole')?'through_hole':'',
        dnp:attr.includes('dnp')?'yes':'',in_bom:attr.includes('exclude_from_bom')||attr.includes('virtual')?'no':'yes'});
    }
    return rows;
  }
  function schematic(doc){
    const byRef=new Map();const rows=[];
    for(const s of all(doc,'symbol')){
      const p=props(s),ref=p.get('Reference')??'';
      if(!val(s,'lib_id')&&!val(s,'lib_name'))continue;
      if(ref.startsWith('#'))continue; // power symbols and flags
      if(byRef.has(ref)&&!ref.includes('?'))continue; // other units of the same part
      const extra={};for(const [k,v] of p)if(!['Reference','Value','Footprint','Datasheet'].includes(k)&&!/^(ki_|Sheet)/.test(k)&&v&&v!=='~')extra[k]=v;
      const d=p.get('Datasheet')||'';
      const row={reference:ref,value:p.get('Value')??'',footprint:p.get('Footprint')??'',datasheet:d==='~'?'':d,dnp:val(s,'dnp')==='yes'?'yes':'',in_bom:val(s,'in_bom')==='no'?'no':'yes',library:val(s,'lib_id'),extra};
      byRef.set(ref,row);rows.push(row);
    }
    return rows;
  }
  window.ConvertKicad=async function(file,ext,target){
    if(file.size>40*1024*1024)fail('This file is too large to convert here.');
    const text=(await file.text()).replace(/^\uFEFF/,'');
    const kind=ext==='kicad_pcb'?'kicad_pcb':'kicad_sch';
    if(!new RegExp('^\\s*\\('+kind+'\\b').test(text))fail('This is not a KiCad '+(ext==='kicad_pcb'?'board':'schematic')+' file.');
    const doc=parse(text);
    const rows=(ext==='kicad_pcb'?board(doc):schematic(doc)).sort(natural);
    if(!rows.length)fail(ext==='kicad_pcb'?'This board has no footprints yet.':'This sheet has no components (parts on child sheets are in their own files).');
    if(target==='json')return new Blob([JSON.stringify({components:rows},null,2)+'\n'],{type:'application/json'});
    const extras=[];if(ext==='kicad_sch')for(const r of rows)for(const k in r.extra)if(!extras.includes(k)){extras.push(k);if(extras.length>100)fail('This schematic has too many custom fields for CSV. Try JSON.');}
    const cols=Object.keys(rows[0]).filter(k=>k!=='extra');
    const cell=v=>{v=String(v??'');return /[",\r\n]/.test(v)?'"'+v.replace(/"/g,'""')+'"':v;};
    const head=cols.concat(extras.map(k=>cols.includes(k.toLowerCase())?'field '+k:k));
    return new Blob([[head,...rows.map(r=>cols.map(c=>r[c]).concat(extras.map(k=>r.extra[k])))].map(r=>r.map(cell).join(',')).join('\n')+'\n'],{type:'text/csv'});
  };
})();
