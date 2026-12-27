// Metasequoia .mqo to OBJ/STL, AmigaGuide to HTML/text, GanttProject .gan to CSV/JSON
(function(){
  const bad=m=>{throw Error(m||'This file is damaged or cut off.');};
  const blob=(s,type)=>new Blob([s],{type:type+';charset=utf-8'});
  const esc=s=>s.replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
  function mqo(bytes){
    const s=new TextDecoder('shift_jis').decode(bytes);
    if(!/^Metasequoia Document/.test(s))bad('This is not a Metasequoia .mqo model.');
    const lines=s.split(/\r\n?|\n/),materials=[],objects=[];
    let i=1;
    // skip a block we do not need, counting nested braces
    const skip=()=>{for(let depth=1;++i<lines.length;){const t=lines[i].trim();if(t.endsWith('{'))depth++;else if(t==='}'&&!--depth)return;}};
    const rows=(fn)=>{for(;++i<lines.length;){const t=lines[i].trim();if(t==='}')return;if(t)fn(t);}bad();};
    const nums=t=>t.split(/\s+/).map(Number);
    for(;i<lines.length;i++){
      const t=lines[i].trim();
      if(/^Material \d+ \{$/.test(t))rows(r=>{const c=/col\(([^)]*)\)/.exec(r);materials.push(c?nums(c[1]).slice(0,3):null);});
      else if(/^Object ".*" \{$/.test(t)){
        const o={name:t.slice(8,-3),v:[],f:[],mirror:0,axis:1,color:null,visible:15};
        for(;++i<lines.length;){
          const u=lines[i].trim();if(u==='}')break;
          let m;
          if(/^BVertex /.test(u))bad('This model stores its points in the binary BVertex form, which is not supported.');
          else if(/^vertex \d+ \{$/.test(u))rows(r=>{const p=nums(r);if(p.length!==3||!p.every(isFinite))bad();o.v.push(p);});
          else if(/^face \d+ \{$/.test(u))rows(r=>{const v=/V\(([^)]*)\)/.exec(r),mm=/\bM\((\d+)\)/.exec(r);if(v)o.f.push({v:nums(v[1].trim()),m:mm?+mm[1]:-1});});
          else if(u.endsWith('{'))skip();
          else if((m=/^(visible|mirror|mirror_axis) (\d+)/.exec(u)))o[m[1]==='mirror_axis'?'axis':m[1]]=+m[2];
          else if((m=/^color (\S+) (\S+) (\S+)/.exec(u)))o.color=[+m[1],+m[2],+m[3]];
        }
        objects.push(o);
      }else if(t.endsWith('{'))skip();
    }
    const parts=[];let total=0;
    for(const o of objects){
      if(!o.visible||!o.f.length)continue;
      let v=o.v,f=o.f.filter(x=>x.v.length>=3&&x.v.every(k=>Number.isInteger(k)&&k>=0&&k<o.v.length));
      // Metasequoia faces run clockwise; OBJ and STL expect the opposite
      f=f.map(x=>({v:x.v.slice().reverse(),m:x.m}));
      if(o.mirror)for(let bit=0;bit<3;bit++)if(o.axis&(1<<bit)){
        const n=v.length;
        v=v.concat(v.map(p=>{const q=p.slice();q[bit]=-q[bit];return q;}));
        f=f.concat(f.map(x=>({v:x.v.map(k=>k+n).reverse(),m:x.m})));
      }
      total+=f.length;if(total>2e6)bad('This model is too large to convert on this device.');
      if(f.length)parts.push({name:o.name,v,f,color:o.color});
    }
    if(!parts.length)bad('No 3D faces were found in this model.');
    return {parts,materials};
  }
  function mqoOut(bytes,target){
    const {parts,materials}=mqo(bytes);
    if(target==='stl'){
      let s='solid mqo\n';
      for(const p of parts)for(const f of p.f)for(let k=2;k<f.v.length;k++){
        const q=[p.v[f.v[0]],p.v[f.v[k-1]],p.v[f.v[k]]],a=q[1].map((x,j)=>x-q[0][j]),b=q[2].map((x,j)=>x-q[0][j]);
        const n=[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]],len=Math.hypot(...n)||1;
        s+='facet normal '+n.map(x=>+(x/len).toFixed(6)).join(' ')+'\nouter loop\n'+q.map(c=>'vertex '+c.join(' ')+'\n').join('')+'endloop\nendfacet\n';
      }
      return blob(s+'endsolid mqo\n','model/stl');
    }
    // one color per point, so points shared by differently colored faces are written once per color
    let s='# Converted from Metasequoia\n',next=1;
    for(const p of parts){
      s+='o '+(p.name.replace(/\s+/g,'_')||'object')+'\n';const made=new Map();
      for(const f of p.f){
        const c=materials[f.m]||p.color||[.8,.8,.8];
        const ids=f.v.map(k=>{const key=k+':'+c.join();let id=made.get(key);if(!id){id=next++;made.set(key,id);s+='v '+p.v[k].join(' ')+' '+c.join(' ')+'\n';}return id;});
        s+='f '+ids.join(' ')+'\n';
      }
    }
    return blob(s,'model/obj');
  }
  function guide(bytes,target){
    const s=new TextDecoder('windows-1252').decode(bytes);
    if(!/^@database\b/i.test(s))bad('This is not an AmigaGuide document (it should start with @database).');
    const nodes=[];let node=null,title='',intro=[];
    for(const line of s.split(/\r\n?|\n/)){
      let m;
      if((m=/^@node\s+(?:"([^"]*)"|(\S+))\s*(?:"([^"]*)"|(.*))?$/i.exec(line))){const name=m[1]??m[2];node={name,title:(m[3]??m[4]??'').trim()||name,lines:[]};nodes.push(node);}
      else if(/^@endnode\b/i.test(line))node=null;
      else if((m=/^@title\s+"?([^"]*)"?/i.exec(line))){if(node)node.title=m[1];}
      else if((m=/^@database\s+"?([^"]*)"?/i.exec(line)))title=m[1];
      else if(/^@[^{]/.test(line))continue;
      else (node?node.lines:intro).push(line);
    }
    const ids=new Map(nodes.map((n,i)=>[n.name.toLowerCase(),'n'+i]));
    const TOK=/\\([\\@])|@\{\s*"([^"]*)"\s*([^}]*)\}|@\{([^}]*)\}/g;
    const render=(line,html)=>{
      let out='',at=0,m;TOK.lastIndex=0;
      const put=t=>{out+=html?esc(t):t;};
      while((m=TOK.exec(line))){
        put(line.slice(at,m.index));at=TOK.lastIndex;
        if(m[1])put(m[1]);
        else if(m[2]!==undefined){
          const link=/^(?:link|alink)\s+(?:"([^"]*)"|(\S+))/i.exec(m[3].trim()),to=link&&ids.get((link[1]??link[2]).toLowerCase());
          if(html&&to)out+='<a href="#'+to+'">'+esc(m[2])+'</a>';else put(m[2]);
        }else if(html){const a=m[4].trim().toLowerCase(),tag={b:'<b>',ub:'</b>',i:'<i>',ui:'</i>',u:'<u>',uu:'</u>'}[a];if(tag)out+=tag;}
      }
      put(line.slice(at));return out;
    };
    const body=(lines,html)=>lines.map(l=>render(l,html)).join('\n');
    if(!nodes.length&&!intro.some(l=>l.trim()))bad('This guide has no text in it.');
    if(target==='txt')return blob([intro.some(l=>l.trim())?body(intro):'',...nodes.map(n=>'=== '+n.title+' ===\n'+body(n.lines))].filter(Boolean).join('\n\n')+'\n','text/plain');
    // unclosed bold or italic is closed by the enclosing block
    return blob('<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>'+esc(title||'AmigaGuide')+'</title><style>body{font:14px/1.35 monospace;margin:24px;color:#111}pre{white-space:pre-wrap;font:inherit}h2{font-size:16px;border-bottom:1px solid #999;padding-bottom:4px;margin-top:32px}</style></head><body><h1>'+esc(title||'AmigaGuide')+'</h1>'+(intro.some(l=>l.trim())?'<div><pre>'+body(intro,true)+'</pre></div>':'')+nodes.map((n,i)=>'<section id="n'+i+'"><h2>'+esc(n.title)+'</h2><pre>'+body(n.lines,true)+'</pre></section>').join('')+'</body></html>','text/html');
  }
  function gan(bytes,target){
    const doc=new DOMParser().parseFromString(new TextDecoder().decode(bytes),'application/xml');
    if(doc.querySelector('parsererror')||doc.documentElement.nodeName!=='project'||!doc.querySelector('project > tasks'))bad('This is not a GanttProject .gan file.');
    const people=new Map([...doc.querySelectorAll('project > resources > resource')].map(r=>[r.getAttribute('id'),r.getAttribute('name')||'']));
    const who=new Map();
    for(const a of doc.querySelectorAll('project > allocations > allocation')){const t=a.getAttribute('task-id'),n=people.get(a.getAttribute('resource-id'));if(n){if(!who.has(t))who.set(t,[]);who.get(t).push(n);}}
    const tasks=[],before=new Map();
    const walk=(parent,level)=>{
      for(const t of parent.children){
        if(t.nodeName!=='task')continue;
        const id=t.getAttribute('id'),note=[...t.children].find(c=>c.nodeName==='notes');
        tasks.push({id,level,name:t.getAttribute('name')||'',start:t.getAttribute('start')||'',durationDays:+t.getAttribute('duration')||0,percentComplete:+t.getAttribute('complete')||0,milestone:t.getAttribute('meeting')==='true',notes:note?note.textContent.trim():''});
        // a <depend> inside a task names a task that follows it
        for(const d of t.children)if(d.nodeName==='depend'){const k=d.getAttribute('id');if(!before.has(k))before.set(k,[]);before.get(k).push(id);}
        walk(t,level+1);
      }
    };
    walk(doc.querySelector('project > tasks'),1);
    for(const t of tasks){t.predecessors=before.get(t.id)||[];t.resources=who.get(t.id)||[];}
    if(target==='json')return blob(JSON.stringify({name:doc.documentElement.getAttribute('name')||'',tasks},null,1),'application/json');
    const cell=v=>{let s=String(v);if(/^[=+\-@\t]/.test(s))s="'"+s;return /[",\r\n]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s;};
    return blob('\ufeff'+[['ID','Outline level','Task','Start','Duration (working days)','Complete %','Milestone','Predecessor IDs','Resources','Notes'],...tasks.map(t=>[t.id,t.level,t.name,t.start,t.durationDays,t.percentComplete,t.milestone?'yes':'',t.predecessors.join('; '),t.resources.join('; '),t.notes])].map(r=>r.map(cell).join(',')).join('\r\n')+'\r\n','text/csv');
  }
  window.ConvertProject=async(file,ext,target)=>{
    if(file.size>64<<20)bad('These files are limited to 64 MB.');
    const b=new Uint8Array(await file.arrayBuffer());
    return ext==='mqo'?mqoOut(b,target):ext==='guide'?guide(b,target):gan(b,target);
  };
})();
