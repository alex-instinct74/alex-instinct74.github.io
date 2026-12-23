// Crystallography and structure files (.cif, .mmcif), read on this device
(function(){
  const LIMIT=20*1024*1024;
  const bad=m=>{throw Error(m);};
  const cell=v=>{v=String(v??'');if(/^[=+\-@\t\r]/.test(v)&&!/^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?(\(\d+\))?$/.test(v)&&v!=='-'&&v!=='+')v="'"+v;return /[",\r\n]/.test(v)?'"'+v.replace(/"/g,'""')+'"':v;};
  function* tokens(s){
    let i=0;const n=s.length;
    while(i<n){
      const c=s[i];
      if(c===' '||c==='\t'||c==='\n'){i++;continue;}
      if(c==='#'){const e=s.indexOf('\n',i);i=e<0?n:e;continue;}
      if(c===';'&&(i===0||s[i-1]==='\n')){
        const e=s.indexOf('\n;',i);if(e<0)bad('This CIF file has an unclosed text field.');
        yield {v:s.slice(i+1,e).replace(/^\n/,''),q:true};i=e+2;continue;
      }
      if(c==="'"||c==='"'){
        // a quote closes only when followed by white space
        let e=i+1;while(e<n&&s[e]!=='\n'&&!(s[e]===c&&(e+1>=n||/\s/.test(s[e+1]))))e++;
        if(s[e]!==c)bad('This CIF file has an unclosed quote.');
        yield {v:s.slice(i+1,e),q:true};i=e+1;continue;
      }
      let e=i;while(e<n&&s[e]!==' '&&s[e]!=='\t'&&s[e]!=='\n')e++;
      yield {v:s.slice(i,e),q:false};i=e;
    }
  }
  function parse(s){
    const blocks=[];let block=null,frame=null,loop=null,tag=null,count=0;
    const target=()=>frame||block||bad('This is not a CIF file: it has no data_ block.');
    const endLoop=()=>{
      if(!loop)return;
      if(!loop.tags.length||!loop.values.length||loop.values.length%loop.tags.length)bad('A table in this CIF file is incomplete.');
      const rows=[];for(let i=0;i<loop.values.length;i+=loop.tags.length)rows.push(loop.values.slice(i,i+loop.tags.length));
      target().loops.push({tags:loop.tags,rows});loop=null;
    };
    for(const t of tokens(s)){
      if(++count>3000000)bad('This file is too large to read here.');
      const w=t.q?'':t.v.toLowerCase();
      if(!t.q&&(w.startsWith('data_')||w.startsWith('save_')||w==='loop_'||w==='global_'||w==='stop_'||t.v[0]==='_')){
        if(tag!==null)bad('The item '+tag+' has no value.');
        if(t.v[0]==='_'){
          if(loop&&!loop.values.length){loop.tags.push(t.v);continue;}
          endLoop();target();tag=t.v;continue;
        }
        endLoop();
        if(w.startsWith('data_')){block={name:t.v.slice(5),items:new Map(),loops:[],frames:[]};blocks.push(block);frame=null;}
        else if(w==='save_')frame=null;
        else if(w.startsWith('save_')){target();frame={name:t.v.slice(5),items:new Map(),loops:[]};block.frames.push(frame);}
        else if(w==='loop_'){target();loop={tags:[],values:[]};}
        continue;
      }
      // unquoted . and ? mean "not applicable" and "unknown"
      const v=!t.q&&(t.v==='.'||t.v==='?')?null:t.v;
      if(tag!==null){target().items.set(tag,v);tag=null;}
      else if(loop&&loop.tags.length)loop.values.push(v);
      else bad('This is not a readable CIF file (unexpected value "'+t.v.slice(0,20)+'").');
    }
    if(tag!==null)bad('The item '+tag+' has no value.');
    endLoop();
    if(!blocks.length)bad('This is not a CIF file: it has no data_ block.');
    return blocks;
  }
  window.ConvertCif=async function(file,target){
    if(file.size>LIMIT)bad('This file is too large to read here.');
    const b=new Uint8Array(await file.arrayBuffer());
    if(b.includes(0))bad('This is not a text CIF file.');
    const blocks=parse(new TextDecoder().decode(b).replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n'));
    if(target==='json'){
      const plain=x=>({name:x.name,items:Object.fromEntries(x.items),loops:x.loops.map(l=>({columns:l.tags,rows:l.rows})),...(x.frames?.length?{saveFrames:x.frames.map(plain)}:{})});
      return new Blob([JSON.stringify({blocks:blocks.map(plain)},null,1)],{type:'application/json'});
    }
    // one table: the atom positions where present, else the longest loop, else the single items
    const sites=blocks.flatMap(x=>x.loops.filter(l=>l.tags.some(t=>/^_atom_site[._](label|fract_x|cartn_x|id)/i.test(t))&&l.tags.some(t=>/(fract|cartn)_x/i.test(t))).map(l=>({x,l})));
    let picked=sites;
    // ligand definitions keep their atoms under _chem_comp_atom instead
    if(!picked.length)picked=blocks.flatMap(x=>x.loops.filter(l=>l.tags.some(t=>/^_chem_comp_atom\./i.test(t))).map(l=>({x,l})));
    if(!picked.length){const all=blocks.flatMap(x=>x.loops.map(l=>({x,l})));all.sort((a,b)=>b.l.rows.length-a.l.rows.length);picked=all.slice(0,1);}
    let rows;
    if(picked.length){
      const cols=[...new Set(picked.flatMap(p=>p.l.tags))],many=picked.length>1;
      rows=[[...(many?['data_block']:[]),...cols],...picked.flatMap(({x,l})=>{const at=cols.map(c=>l.tags.indexOf(c));return l.rows.map(r=>[...(many?[x.name]:[]),...at.map(i=>i<0?'':r[i])]);})];
    }else{
      rows=[['data_block','item','value'],...blocks.flatMap(x=>[...x.items].map(([k,v])=>[x.name,k,v]))];
      if(rows.length<2)bad('There is no data in this CIF file.');
    }
    return new Blob([rows.map(r=>r.map(cell).join(',')).join('\r\n')+'\r\n'],{type:'text/csv'});
  };
})();
