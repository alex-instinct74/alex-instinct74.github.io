// DMN decision models (.dmn) to printable HTML tables, CSV or JSON, read on this device.
// Rules are shown as written; nothing is evaluated.
(function(){
  const bad=m=>{throw Error(m||'This is not a readable DMN decision model.');};
  const kids=(e,name)=>e?[...e.children].filter(c=>c.localName===name):[];
  const kid=(e,name)=>kids(e,name)[0];
  const text=e=>{const t=kid(e,'text');return t?t.textContent.trim():'';};
  const EXPR=['decisionTable','literalExpression','context','invocation','relation','list','functionDefinition','conditional','for','every','some','filter'];
  let cells=0;
  function table(t){
    const inputs=kids(t,'input').map(i=>{const x=kid(i,'inputExpression');return {label:i.getAttribute('label')||text(x),expression:text(x),type:x&&x.getAttribute('typeRef')||''};});
    const outs=kids(t,'output');
    const outputs=outs.map(o=>({label:o.getAttribute('label')||o.getAttribute('name')||'output',name:o.getAttribute('name')||'',type:o.getAttribute('typeRef')||''}));
    const annotations=kids(t,'annotation').map(a=>a.getAttribute('name')||'annotation');
    const rules=kids(t,'rule').map(r=>{
      const row={conditions:kids(r,'inputEntry').map(text),results:kids(r,'outputEntry').map(text)};
      const notes=kids(r,'annotationEntry').map(text),d=kid(r,'description');
      if(d)row.description=d.textContent.trim();
      if(notes.length)row.annotations=notes;
      cells+=row.conditions.length+row.results.length;if(cells>500000)bad('This model has too many rules to convert here.');
      return row;
    });
    return {kind:'decisionTable',hitPolicy:t.getAttribute('hitPolicy')||'UNIQUE',aggregation:t.getAttribute('aggregation')||'',inputs,outputs,annotations,rules};
  }
  function expression(e,depth){
    if(!e)return null;if(depth>40)bad('This model is nested too deeply.');
    const n=e.localName,sub=p=>expression([...(p?p.children:[])].find(c=>EXPR.includes(c.localName)),depth+1);
    if(n==='decisionTable')return table(e);
    if(n==='literalExpression')return {kind:n,text:text(e)};
    if(n==='context')return {kind:n,entries:kids(e,'contextEntry').map(c=>({name:kid(c,'variable')?.getAttribute('name')||'(result)',value:sub(c)}))};
    if(n==='invocation')return {kind:n,calls:sub(e)?.text||'',bindings:kids(e,'binding').map(b=>({parameter:kid(b,'parameter')?.getAttribute('name')||'',value:sub(b)}))};
    if(n==='relation')return {kind:n,columns:kids(e,'column').map(c=>c.getAttribute('name')||''),rows:kids(e,'row').map(r=>[...r.children].filter(c=>EXPR.includes(c.localName)).map(c=>expression(c,depth+1)))};
    if(n==='list')return {kind:n,items:[...e.children].filter(c=>EXPR.includes(c.localName)).map(c=>expression(c,depth+1))};
    if(n==='functionDefinition')return {kind:n,parameters:kids(e,'formalParameter').map(p=>p.getAttribute('name')||''),body:sub(e)};
    // conditional and iterator boxes: keep each named part
    const parts={};for(const c of e.children){if(c.localName==='description'||c.localName==='extensionElements')continue;parts[c.localName]=sub(c);}
    return {kind:n,parts};
  }
  function read(src){
    const doc=new DOMParser().parseFromString(src,'application/xml');
    if(doc.getElementsByTagName('parsererror').length)bad('This DMN file is not well-formed XML.');
    const root=doc.documentElement;if(!root||root.localName!=='definitions'||!/DMN/i.test([...root.attributes].map(a=>a.value).join(' ')))bad();
    cells=0;
    const names=new Map();for(const e of root.children)if(e.getAttribute('id'))names.set(e.getAttribute('id'),e.getAttribute('name')||e.getAttribute('id'));
    const needs=e=>{const out=[];for(const k of ['informationRequirement','knowledgeRequirement'])for(const r of kids(e,k))for(const c of r.children){const h=(c.getAttribute('href')||'').split('#').pop();if(h)out.push(names.get(h)||h);}return out;};
    const logic=e=>expression([...(e?e.children:[])].find(c=>EXPR.includes(c.localName)),0);
    const decisions=kids(root,'decision').map(d=>({name:d.getAttribute('name')||d.getAttribute('id')||'decision',question:kid(d,'question')?.textContent.trim()||'',requires:needs(d),logic:logic(d)}));
    const functions=kids(root,'businessKnowledgeModel').map(b=>{const f=kid(b,'encapsulatedLogic');return {name:b.getAttribute('name')||'',requires:needs(b),parameters:kids(f,'formalParameter').map(p=>p.getAttribute('name')||''),logic:logic(f)};});
    if(!decisions.length&&!functions.length)bad('This DMN file holds no decisions.');
    return {name:root.getAttribute('name')||'',inputData:kids(root,'inputData').map(i=>i.getAttribute('name')||''),decisions,functions};
  }
  // every decision table in the model, including ones boxed inside other logic
  function tables(model){
    const out=[];
    const walk=(x,name)=>{
      if(!x||typeof x!=='object')return;
      if(x.kind==='decisionTable'){out.push({name,t:x});return;}
      if(x.kind==='context')for(const e of x.entries)walk(e.value,name+' / '+e.name);
      else for(const v of Object.values(x))if(Array.isArray(v))v.forEach(i=>walk(i&&i.kind?i:i&&i.value?i.value:i,name));else walk(v,name);
    };
    for(const d of [...model.decisions,...model.functions])walk(d.logic,d.name);
    return out;
  }
  const cell=v=>{let s=String(v);if(/^[=+\-@\t\r]/.test(s)&&!/^-\d*\.?\d+$/.test(s)&&s!=='-')s="'"+s;return /[",\r\n]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s;};
  const line=a=>a.map(cell).join(',');
  function csv(model){
    const all=tables(model);if(!all.length)bad('This model has no decision tables. Try HTML or JSON.');
    const out=[];
    if(all.length===1){
      const t=all[0].t;out.push(line(['rule',...t.inputs.map(i=>i.label),...t.outputs.map(o=>o.label),...t.annotations]));
      t.rules.forEach((r,i)=>out.push(line([i+1,...r.conditions,...r.results,...(r.annotations||[])])));
    }else{
      out.push('decision,hit_policy,rule,role,column,value');
      for(const {name,t} of all)t.rules.forEach((r,i)=>{
        const put=(role,cols,vals)=>vals.forEach((v,k)=>out.push(line([name,t.hitPolicy+(t.aggregation?' '+t.aggregation:''),i+1,role,cols[k]??'',v])));
        put('input',t.inputs.map(x=>x.label),r.conditions);put('output',t.outputs.map(x=>x.label),r.results);put('annotation',t.annotations,r.annotations||[]);
      });
    }
    return out.join('\n')+'\n';
  }
  const esc=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
  const grid=(head,rows)=>'<table>'+(head?'<thead>'+head+'</thead>':'')+'<tbody>'+rows.map(r=>'<tr>'+r+'</tr>').join('')+'</tbody></table>';
  const td=(v,c)=>'<td'+(c?' class="'+c+'"':'')+'>'+v+'</td>';
  function show(x){
    if(!x)return '<p class="none">No logic is defined.</p>';
    if(x.kind==='literalExpression')return '<pre>'+esc(x.text)+'</pre>';
    if(x.kind==='decisionTable'){
      const th=(a,c)=>a.map(v=>'<th class="'+c+'">'+esc(v.label??v)+(v.type?'<small>'+esc(v.type)+'</small>':'')+'</th>').join('');
      return '<p class="hit">Hit policy: '+esc(x.hitPolicy+(x.aggregation?' '+x.aggregation:''))+'</p>'+grid('<tr><th>#</th>'+th(x.inputs,'in')+th(x.outputs,'out')+th(x.annotations,'')+'</tr>',
        x.rules.map((r,i)=>td(i+1)+r.conditions.map(v=>td(esc(v||'-'),'in')).join('')+r.results.map(v=>td(esc(v),'out')).join('')+x.annotations.map((_,k)=>td(esc((r.annotations||[])[k]||''))).join('')));
    }
    if(x.kind==='context')return grid('',x.entries.map(e=>'<th>'+esc(e.name)+'</th>'+td(show(e.value))));
    if(x.kind==='invocation')return '<p>Calls <code>'+esc(x.calls)+'</code></p>'+grid('',x.bindings.map(b=>'<th>'+esc(b.parameter)+'</th>'+td(show(b.value))));
    if(x.kind==='relation')return grid('<tr>'+x.columns.map(c=>'<th>'+esc(c)+'</th>').join('')+'</tr>',x.rows.map(r=>r.map(v=>td(show(v))).join('')));
    if(x.kind==='list')return grid('',x.items.map(v=>td(show(v))));
    if(x.kind==='functionDefinition')return '<p>Function ('+esc(x.parameters.join(', '))+')</p>'+show(x.body);
    return grid('',Object.entries(x.parts).map(([k,v])=>'<th>'+esc(k)+'</th>'+td(show(v))));
  }
  function html(m,title){
    const block=(d,kind)=>'<section><h2>'+esc(d.name)+' <small>'+kind+'</small></h2>'+(d.question?'<p>'+esc(d.question)+'</p>':'')+(d.parameters?.length?'<p>Parameters: '+esc(d.parameters.join(', '))+'</p>':'')+(d.requires.length?'<p class="hit">Uses: '+esc(d.requires.join(', '))+'</p>':'')+show(d.logic)+'</section>';
    return '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'+esc(title)+'</title><style>body{font:14px/1.45 system-ui,sans-serif;margin:24px;color:#1b1b1b}h1{font-size:22px}h2{font-size:17px;margin:28px 0 6px}small{font-weight:400;color:#666;margin-left:6px}th small{display:block;margin:0}table{border-collapse:collapse;margin:6px 0}th,td{border:1px solid #bbb;padding:5px 9px;text-align:left;vertical-align:top}th{background:#eee}th.in{background:#e3eefb}th.out{background:#e5f4e3}pre{background:#f6f6f6;padding:8px;white-space:pre-wrap;margin:4px 0}.hit{color:#555;margin:4px 0}section{overflow-x:auto}</style><h1>'+esc(m.name||title)+'</h1>'+(m.inputData.length?'<p>Input data: '+esc(m.inputData.join(', '))+'</p>':'')+m.decisions.map(d=>block(d,'decision')).join('')+m.functions.map(d=>block(d,'business knowledge')).join('');
  }
  window.ConvertDmn=async function(file,target){
    if(file.size>10*1024*1024)bad('This model is too large (10 MB limit).');
    const m=read((await file.text()).replace(/^\uFEFF/,''));
    if(target==='csv')return new Blob([csv(m)],{type:'text/csv'});
    if(target==='html')return new Blob([html(m,file.name.replace(/\.[^.]*$/,''))],{type:'text/html'});
    return new Blob([JSON.stringify(m,null,1)],{type:'application/json'});
  };
})();
