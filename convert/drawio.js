// draw.io / diagrams.net files (.drawio, .dio): shape text and connections, read on this device
(function(){
  const LIMIT=30*1024*1024;
  const bad=m=>{throw Error(m||'This is not a readable draw.io diagram.');};
  const cell=v=>{v=String(v??'');if(/^[=+\-@\t\r]/.test(v)&&!/^-?\d+(\.\d+)?$/.test(v))v="'"+v;return /[",\r\n]/.test(v)?'"'+v.replace(/"/g,'""')+'"':v;};
  const parse=text=>{const d=new DOMParser().parseFromString(text,'application/xml');if(d.getElementsByTagName('parsererror').length)bad();return d.documentElement;};
  // older pages are stored as base64 of raw deflate of a percent-encoded XML string
  async function unpack(text){
    let bytes;try{bytes=Uint8Array.from(atob(text.replace(/\s+/g,'')),c=>c.charCodeAt(0));}catch(e){bad('A page in this diagram is damaged.');}
    const parts=[];let size=0;
    try{const r=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
      for(;;){const {done,value}=await r.read();if(done)break;if((size+=value.length)>4*LIMIT)bad('This diagram is too large to read here.');parts.push(value);}
      return decodeURIComponent(await new Blob(parts).text());}
    catch(e){bad(/too large/.test(e.message)?e.message:'A page in this diagram is damaged.');}
  }
  // labels are often HTML; only their text is kept, and nothing in them is run or loaded
  function plain(label,html){
    if(!html)return label;
    const d=new DOMParser().parseFromString(label.replace(/<br\s*\/?>|<\/(div|p|li|h\d|tr)>/gi,'$&\n'),'text/html');
    return d.body.textContent.replace(/\u00a0/g,' ').replace(/[ \t]*\n\s*/g,'\n').trim();
  }
  function cells(model){
    const root=model.getElementsByTagName('root')[0];if(!root)bad();
    const out=[];
    for(const e of root.children){
      let c=e,id=e.getAttribute('id'),label=e.getAttribute('value')||'',data={};
      if(e.tagName==='object'||e.tagName==='UserObject'){
        c=e.getElementsByTagName('mxCell')[0];if(!c)continue;
        label=e.getAttribute('label')||'';
        for(const a of e.attributes)if(!['id','label','placeholders','tooltip'].includes(a.name))data[a.name]=a.value;
      }else if(e.tagName!=='mxCell')continue;
      const vertex=c.getAttribute('vertex')==='1',edge=c.getAttribute('edge')==='1';
      const style=c.getAttribute('style')||'',g=[...c.children].find(x=>x.tagName==='mxGeometry');
      const shape=style.match(/(?:^|;)shape=([^;]+)/)?.[1]||style.match(/^([A-Za-z][\w.]*)(?:;|$)/)?.[1]||(edge?'connector':'rectangle');
      out.push({id,kind:vertex?'shape':edge?'connector':'layer',label:plain(label,/(^|;)html=1/.test(style)||/<[a-z!\/][^>]*>/i.test(label)),shape,parent:c.getAttribute('parent')||'',source:c.getAttribute('source')||'',target:c.getAttribute('target')||'',
        ...(vertex&&g?{x:Number(g.getAttribute('x')||0),y:Number(g.getAttribute('y')||0),width:Number(g.getAttribute('width')||0),height:Number(g.getAttribute('height')||0)}:{}),...(Object.keys(data).length?{data}:{})});
    }
    return out;
  }
  async function pages(file){
    if(file.size>LIMIT)bad('This diagram is too large to read here.');
    const root=parse((await file.text()).replace(/^\uFEFF/,''));
    if(root.tagName==='mxGraphModel')return [{name:'Page 1',cells:cells(root)}];
    if(root.tagName!=='mxfile')bad();
    const out=[];
    for(const d of root.getElementsByTagName('diagram')){
      let model=d.getElementsByTagName('mxGraphModel')[0];
      if(!model){const t=d.textContent.trim();model=t?parse(await unpack(t)):null;}
      out.push({name:d.getAttribute('name')||'Page '+(out.length+1),cells:model?cells(model):[]});
    }
    if(!out.length)bad('This diagram has no pages.');
    return out;
  }
  window.ConvertDrawio=async function(file,target){
    const list=await pages(file);
    const named=list.map(p=>{
      const byId=new Map(p.cells.map(c=>[c.id,c]));
      // connector captions are stored as child cells of the connector
      for(const c of p.cells){const up=byId.get(c.parent);if(c.kind==='shape'&&up?.kind==='connector'){if(c.label)up.label=[up.label,c.label].filter(Boolean).join(' / ');c.kind='caption';}}
      const name=id=>{const c=byId.get(id);return c?c.label.replace(/\s+/g,' ').trim()||c.shape+' '+c.id:'';};
      return {name:p.name,items:p.cells.filter(c=>c.kind==='shape'||c.kind==='connector'),nameOf:name};
    });
    if(!named.some(p=>p.items.length))bad('This diagram has no shapes.');
    if(target==='md'){
      const out=[];
      for(const p of named){
        out.push('# '+p.name);
        const shapes=p.items.filter(c=>c.kind==='shape'&&c.label.trim()).sort((a,b)=>(a.y||0)-(b.y||0)||(a.x||0)-(b.x||0));
        if(shapes.length)out.push('## Shapes',shapes.map(c=>'- '+c.label.trim().replace(/\n/g,' / ')).join('\n'));
        const links=p.items.filter(c=>c.kind==='connector'&&(c.source||c.target));
        if(links.length)out.push('## Connections',links.map(c=>'- '+(p.nameOf(c.source)||'(loose end)')+' → '+(p.nameOf(c.target)||'(loose end)')+(c.label.trim()?' ('+c.label.trim().replace(/\n/g,' ')+')':'')).join('\n'));
      }
      return new Blob([out.join('\n\n')+'\n'],{type:'text/markdown'});
    }
    const cols=['page','id','kind','label','shape','from','to','x','y','width','height','data'];
    const rows=named.flatMap(p=>p.items.map(c=>[p.name,c.id,c.kind,c.label,c.shape,p.nameOf(c.source),p.nameOf(c.target),c.x??'',c.y??'',c.width??'',c.height??'',c.data?JSON.stringify(c.data):'']));
    return new Blob([[cols,...rows].map(r=>r.map(cell).join(',')).join('\r\n')+'\r\n'],{type:'text/csv'});
  };
})();
