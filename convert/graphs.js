// Network graph files (.graphml .gexf .gml .dot .gv .net) to GraphML, edge CSV or JSON, on device
(function(){
  const fail=m=>{throw Error(m);};
  const cell=v=>{v=String(v===undefined||v===null?'':v);return /[",\r\n]/.test(v)?'"'+v.replace(/"/g,'""')+'"':v;};
  const MAX=1e6;
  function graph(directed){
    const nodes=new Map(),edges=[];
    return {directed,nodes,edges,
      node(id,attrs){id=String(id);let n=nodes.get(id);if(!n){if(nodes.size>=MAX)fail('This graph is too large to convert here.');n={id,attrs:{}};nodes.set(id,n);}if(attrs)Object.assign(n.attrs,attrs);return n;},
      edge(s,t,attrs,dir){if(edges.length>=MAX)fail('This graph is too large to convert here.');this.node(s);this.node(t);edges.push({source:String(s),target:String(t),directed:dir===undefined?this.directed:dir,attrs:attrs||{}});}};
  }
  // ---- XML formats
  function xml(text){
    const d=new DOMParser().parseFromString(text,'application/xml');
    if(d.getElementsByTagName('parsererror').length)fail('This file is not valid XML. It may be damaged or cut off.');
    return d;
  }
  const kids=(e,name)=>Array.from(e.children).filter(c=>c.localName===name);
  function graphml(text){
    const root=xml(text).documentElement;
    if(root.localName!=='graphml')fail('This is not a GraphML file.');
    const keys=new Map(),defaults=[];
    for(const k of kids(root,'key')){const name=k.getAttribute('attr.name')||k.getAttribute('id');keys.set(k.getAttribute('id'),name);const d=kids(k,'default')[0];if(d)defaults.push({for:k.getAttribute('for')||'all',name,value:d.textContent});}
    const data=(e,kind)=>{const a={};for(const d of defaults)if(d.for===kind||d.for==='all')a[d.name]=d.value;
      for(const d of kids(e,'data')){const k=d.getAttribute('key'),name=keys.get(k)||k;
        if(d.children.length){const t=Array.from(d.getElementsByTagName('*')).filter(x=>/Label$/.test(x.localName)).map(x=>x.textContent.trim()).filter(Boolean);if(t.length)a.label=t.join(' ');}
        else a[name]=d.textContent;}
      return a;};
    const graphs=kids(root,'graph');if(!graphs.length)fail('No graph was found in this file.');
    if(graphs.length>1)fail('This file holds several separate graphs, which is not supported here.');
    const g=graph(graphs[0].getAttribute('edgedefault')==='directed');
    const stack=[[graphs[0],0]];
    while(stack.length){
      const [gr,depth]=stack.pop();if(depth>200)fail('This graph is nested too deeply.');
      if(kids(gr,'hyperedge').length)fail('This graph uses hyperedges, which an edge list cannot hold.');
      for(const n of kids(gr,'node')){g.node(n.getAttribute('id'),data(n,'node'));for(const sub of kids(n,'graph'))stack.push([sub,depth+1]);}
      for(const e of kids(gr,'edge')){const d=e.getAttribute('directed');g.edge(e.getAttribute('source'),e.getAttribute('target'),data(e,'edge'),d===null?undefined:d==='true');}
    }
    return g;
  }
  function gexf(text){
    const root=xml(text).documentElement;
    if(root.localName!=='gexf')fail('This is not a GEXF file.');
    const gr=kids(root,'graph')[0];if(!gr)fail('No graph was found in this file.');
    const titles={node:new Map(),edge:new Map()};
    for(const list of kids(gr,'attributes')){const m=titles[list.getAttribute('class')||'node'];if(!m)continue;for(const a of kids(list,'attribute')){const d=kids(a,'default')[0];m.set(a.getAttribute('id'),{name:a.getAttribute('title')||a.getAttribute('id'),def:d?d.textContent:undefined});}}
    const attrs=(e,kind,own)=>{const a={};for(const t of titles[kind].values())if(t.def!==undefined)a[t.name]=t.def;
      for(const name of own)if(e.hasAttribute(name))a[name]=e.getAttribute(name);
      for(const v of kids(e,'attvalues'))for(const x of kids(v,'attvalue')){const id=x.getAttribute('for')||x.getAttribute('id'),t=titles[kind].get(id);a[t?t.name:id]=x.getAttribute('value');}
      return a;};
    const g=graph(gr.getAttribute('defaultedgetype')==='directed');
    const stack=[];const push=e=>{for(const l of kids(e,'nodes'))for(const n of kids(l,'node'))stack.push(n);};push(gr);stack.reverse();
    while(stack.length){const n=stack.shift();g.node(n.getAttribute('id'),attrs(n,'node',['label','start','end','pid']));push(n);}
    for(const l of kids(gr,'edges'))for(const e of kids(l,'edge')){const t=e.getAttribute('type');g.edge(e.getAttribute('source'),e.getAttribute('target'),attrs(e,'edge',['label','weight','kind','start','end']),t?t==='directed'||t==='mutual':undefined);}
    return g;
  }
  // ---- GML
  function gml(text){
    if(/^\uFEFF?\s*</.test(text))fail('This .gml is geographic (XML) GML. Only graph GML is supported here.');
    const re=/\s+|#[^\n]*|(\[)|(\])|"([^"]*)"|([^\s\[\]"#]+)/y,tk=[];
    let m;re.lastIndex=text.charCodeAt(0)===0xFEFF?1:0;
    while(re.lastIndex<text.length){if(!(m=re.exec(text)))fail('This GML file is damaged or cut off.');if(m[1])tk.push({p:'['});else if(m[2])tk.push({p:']'});else if(m[3]!==undefined)tk.push({s:m[3]});else if(m[4]!==undefined)tk.push({w:m[4]});if(tk.length>2e7)fail('This graph is too large to convert here.');}
    const ent=s=>s.replace(/&(#x[0-9a-f]+|#\d+|amp|quot|lt|gt|apos);/gi,(a,e)=>{if(e[0]==='#'){const c=e[1]==='x'||e[1]==='X'?parseInt(e.slice(2),16):Number(e.slice(1));return c<=0x10FFFF?String.fromCodePoint(c):a;}return {amp:'&',quot:'"',lt:'<',gt:'>',apos:"'"}[e.toLowerCase()];});
    let i=0;
    function list(depth,top){
      if(depth>100)fail('This GML file is nested too deeply.');
      const out=[];
      while(i<tk.length){
        const k=tk[i++];
        if(k.p===']'){if(top)fail('This GML file has unbalanced brackets.');return out;}
        if(k.w===undefined)fail('This GML file is damaged.');
        const v=tk[i++];if(!v||v.p===']')fail('This GML file is damaged or cut off.');
        out.push([k.w,v.p==='['?list(depth+1,false):v.s!==undefined?ent(v.s):/^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/.test(v.w)?Number(v.w):v.w]);
      }
      if(!top)fail('This GML file is cut off.');
      return out;
    }
    const doc=list(0,true),found=doc.find(p=>p[0]==='graph'&&Array.isArray(p[1]));
    if(!found)fail('This is not a graph GML file.');
    const plain=v=>{if(!Array.isArray(v))return v;const o={};for(const [k,x] of v)o[k]=k in o?[].concat(o[k],plain(x)):plain(x);return o;};
    const rec=v=>{const o=plain(v);for(const k in o)if(typeof o[k]==='object')o[k]=JSON.stringify(o[k]);return o;};
    const g=graph(found[1].some(p=>p[0]==='directed'&&p[1]===1));
    for(const [k,v] of found[1])if(k==='node'&&Array.isArray(v)){const o=rec(v);if(o.id===undefined)fail('A node in this file has no id.');const id=o.id;delete o.id;g.node(id,o);}
    for(const [k,v] of found[1])if(k==='edge'&&Array.isArray(v)){const o=rec(v);const s=o.source,t=o.target;if(s===undefined||t===undefined)fail('An edge in this file has no source or target.');if(!g.nodes.has(String(s))||!g.nodes.has(String(t)))fail('An edge in this file points to a node that is not there.');delete o.source;delete o.target;g.edge(s,t,o);}
    return g;
  }
  // ---- Graphviz DOT
  function dot(text){
    const tk=[];let i=text.charCodeAt(0)===0xFEFF?1:0;const n=text.length;
    while(i<n){
      const c=text[i];
      if(/\s/.test(c)){i++;continue;}
      if(c==='#'&&(i===0||text[i-1]==='\n')){while(i<n&&text[i]!=='\n')i++;continue;}
      if(c==='/'&&text[i+1]==='/'){while(i<n&&text[i]!=='\n')i++;continue;}
      if(c==='/'&&text[i+1]==='*'){const e=text.indexOf('*/',i+2);if(e<0)fail('This DOT file has an unclosed comment.');i=e+2;continue;}
      if(c==='"'){let v='';i++;for(;;){if(i>=n)fail('This DOT file has an unclosed quoted name.');if(text[i]==='"'){i++;break;}if(text[i]==='\\'&&i+1<n){if(text[i+1]==='"'){v+='"';i+=2;continue;}if(text[i+1]==='\n'){i+=2;continue;}if(text[i+1]==='\r'&&text[i+2]==='\n'){i+=3;continue;}v+=text[i]+text[i+1];i+=2;continue;}v+=text[i++];}
        const prev=tk[tk.length-1];if(prev&&prev.p==='+'&&tk[tk.length-2]&&tk[tk.length-2].q){tk.pop();tk[tk.length-1].t+=v;}else tk.push({t:v,q:true});continue;}
      if(c==='<'){let d=1,j=i+1;while(j<n&&d){if(text[j]==='<')d++;else if(text[j]==='>')d--;j++;}if(d)fail('This DOT file has an unclosed HTML label.');tk.push({t:text.slice(i+1,j-1),q:true});i=j;continue;}
      if(c==='-'&&(text[i+1]==='>'||text[i+1]==='-')){tk.push({p:text.slice(i,i+2)});i+=2;continue;}
      if('{}[]=;,:+'.includes(c)){tk.push({p:c});i++;continue;}
      const m=/-?(\.\d+|\d+(\.\d*)?)|[A-Za-z_\u0080-\uFFFF][A-Za-z_0-9\u0080-\uFFFF]*/y;m.lastIndex=i;const x=m.exec(text);
      if(!x)fail('This DOT file has an unexpected character.');
      tk.push({t:x[0]});i=m.lastIndex;if(tk.length>5e6)fail('This graph is too large to convert here.');
    }
    let at=0;const word=k=>k&&k.t!==undefined&&!k.q?k.t.toLowerCase():'';
    const take=()=>tk[at++]||fail('This DOT file is cut off.');
    const is=p=>tk[at]&&tk[at].p===p;
    let strict=false;if(word(tk[at])==='strict'){strict=true;at++;}
    const kind=word(take());if(kind!=='graph'&&kind!=='digraph')fail('This is not a Graphviz DOT file.');
    const g=graph(kind==='digraph'),seen=new Map();
    if(tk[at]&&tk[at].t!==undefined)at++;
    if(take().p!=='{')fail('This DOT file is damaged.');
    function attrList(){const a={};while(is('[')){at++;for(;;){const k=take();if(k.p===']')break;if(k.p===','||k.p===';')continue;if(k.t===undefined)fail('This DOT file is damaged.');if(is('=')){at++;const v=take();if(v.t===undefined)fail('This DOT file is damaged.');a[k.t]=v.t;}else a[k.t]='true';}}return a;}
    function nodeId(k){const id=k.t,port=[];while(is(':')){at++;port.push(take().t);}return {id,port:port.join(':')};}
    function block(nodeDef,edgeDef,members,depth){
      if(depth>100)fail('This graph is nested too deeply.');
      const declare=(id,extra)=>{const fresh=!g.nodes.has(id);g.node(id,fresh?Object.assign({},nodeDef,extra):extra);members.add(id);};
      for(;;){
        const k=take();
        if(k.p==='}')return;
        if(k.p===';'||k.p===',')continue;
        const w=word(k);
        if((w==='node'||w==='edge'||w==='graph')&&is('[')){const a=attrList();if(w==='node')Object.assign(nodeDef,a);else if(w==='edge')Object.assign(edgeDef,a);continue;}
        if(k.t!==undefined&&is('=')){at++;take();continue;}
        const endpoint=t=>{
          if(t.p==='{'||word(t)==='subgraph'){
            if(t.p!=='{'){if(tk[at]&&tk[at].t!==undefined)at++;if(take().p!=='{')fail('This DOT file is damaged.');}
            const inner=new Set();block(Object.assign({},nodeDef),Object.assign({},edgeDef),inner,depth+1);for(const id of inner)members.add(id);return {ids:[...inner].map(id=>({id,port:''})),sub:true};
          }
          if(t.t===undefined)fail('This DOT file is damaged.');
          return {ids:[nodeId(t)],sub:false};
        };
        const chain=[endpoint(k)];
        while(is('->')||is('--')){const op=take().p;if((op==='->')!==(kind==='digraph'))fail('This DOT file mixes up directed and undirected edges.');chain.push(endpoint(take()));}
        const a=attrList();
        if(chain.length===1){if(!chain[0].sub)declare(chain[0].ids[0].id,a);continue;}
        for(const e of chain)if(!e.sub)declare(e.ids[0].id);
        for(let j=0;j+1<chain.length;j++)for(const s of chain[j].ids)for(const t of chain[j+1].ids){
          const attrs=Object.assign({},edgeDef,a);if(s.port)attrs.tailport=s.port;if(t.port)attrs.headport=t.port;
          if(strict){const key=JSON.stringify(g.directed||s.id<t.id?[s.id,t.id]:[t.id,s.id]);const old=seen.get(key);if(old){Object.assign(old.attrs,a);continue;}g.edge(s.id,t.id,attrs);seen.set(key,g.edges[g.edges.length-1]);}
          else g.edge(s.id,t.id,attrs);
        }
      }
    }
    block({},{},new Set(),0);
    if(at<tk.length)fail('This file holds several graphs, which is not supported here.');
    return g;
  }
  // ---- Pajek .net
  function pajek(text){
    const lines=text.replace(/^\uFEFF/,'').split(/\r?\n/);
    const split=l=>Array.from(l.matchAll(/"([^"]*)"|(\[[^\]]*\])|(\S+)/g),m=>m[1]!==undefined?{t:m[1],q:true}:{t:m[2]||m[3]});
    let mode='',g=null,total=0,row=0;const ids=[],arcs=[];let anyArc=false,anyEdge=false;
    const vertex=v=>{const x=Number(v);if(!Number.isInteger(x)||x<1||x>total)fail('This Pajek file refers to a vertex that does not exist.');return x;};
    for(const raw of lines){
      const l=raw.trim();if(!l||l[0]==='%')continue;
      if(l[0]==='*'){
        const [head,arg]=l.split(/\s+/);mode=head.toLowerCase();
        if(mode==='*vertices'){if(total)fail('This Pajek file holds several networks, which is not supported here.');total=Number(arg);if(!Number.isInteger(total)||total<1||total>MAX)fail('This Pajek file has a bad vertex count.');}
        else if(mode==='*matrix'){if(!total)fail('This is not a Pajek network file.');anyArc=true;row=0;}
        else if(mode==='*arcs'||mode==='*arcslist'){anyArc=true;}
        else if(mode==='*edges'||mode==='*edgeslist'){anyEdge=true;}
        else if(mode!=='*network')fail('This Pajek section is not supported: '+mode.slice(0,20));
        continue;
      }
      const p=split(l);
      if(mode==='*vertices'){const v=vertex(p[0].t),a={};if(p[1])a.label=p[1].t;const num=x=>x&&!x.q&&Number.isFinite(Number(x.t));if(num(p[2])&&num(p[3])){a.x=p[2].t;a.y=p[3].t;if(num(p[4]))a.z=p[4].t;}ids[v]=a;}
      else if(mode==='*arcs'||mode==='*edges'){const a={};if(p[2]){if(!Number.isFinite(Number(p[2].t)))fail('This Pajek file has a bad edge weight.');a.weight=p[2].t;}for(let i=3;i+1<p.length;i++)if(p[i].t==='l'){a.label=p[i+1].t;break;}arcs.push([vertex(p[0].t),vertex(p[1].t),a,mode==='*arcs']);}
      else if(mode==='*arcslist'||mode==='*edgeslist'){const s=vertex(p[0].t);for(const x of p.slice(1))arcs.push([s,vertex(x.t),{},mode==='*arcslist']);}
      else if(mode==='*matrix'){row++;if(row>total||p.length<total)fail('This Pajek matrix is damaged.');for(let j=0;j<total;j++){const w=Number(p[j].t);if(!Number.isFinite(w))fail('This Pajek matrix is damaged.');if(w)arcs.push([row,j+1,{weight:p[j].t},true]);}}
      else fail('This is not a Pajek network file.');
      if(arcs.length>MAX)fail('This graph is too large to convert here.');
    }
    if(!total)fail('This is not a Pajek network file (no *Vertices line).');
    g=graph(anyArc||!anyEdge);
    for(let v=1;v<=total;v++)g.node(v,ids[v]);
    for(const [s,t,a,dir] of arcs)g.edge(s,t,a,dir);
    return g;
  }
  // ---- outputs
  const esc=s=>String(s).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g,'\uFFFD').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c])).replace(/\r/g,'&#13;').replace(/\n/g,'&#10;').replace(/\t/g,'&#9;');
  const names=items=>{const s=new Set();for(const x of items)for(const k in x.attrs)s.add(k);if(s.size>500)fail('This graph has too many different fields to convert here.');return [...s];};
  function output(g,target){
    const nodes=[...g.nodes.values()],edges=g.edges;
    if(target==='json')return new Blob([JSON.stringify({directed:g.directed,nodes:nodes.map(n=>({id:n.id,attributes:n.attrs})),edges:edges.map(e=>({source:e.source,target:e.target,directed:e.directed,attributes:e.attrs}))})],{type:'application/json'});
    if(target==='csv'){
      const cols=names(edges),used=new Set();const parts=['source,target,directed'+cols.map(c=>','+cell(['source','target','directed'].includes(c)?'edge_'+c:c)).join('')+'\n'];
      for(const e of edges){used.add(e.source);used.add(e.target);parts.push([e.source,e.target,e.directed?'yes':'no',...cols.map(c=>e.attrs[c])].map(cell).join(',')+'\n');}
      for(const n of nodes)if(!used.has(n.id))parts.push([n.id,'','',...cols.map(()=>'')].map(cell).join(',')+'\n');
      return new Blob(parts,{type:'text/csv'});
    }
    const parts=['<?xml version="1.0" encoding="UTF-8"?>\n<graphml xmlns="http://graphml.graphdrawing.org/xmlns">\n'];
    let k=0;const keys=(items,kind)=>names(items).map(name=>{const vals=items.map(x=>x.attrs[name]).filter(v=>v!==undefined);
      const type=vals.every(v=>/^-?\d{1,15}$/.test(String(v)))?'long':vals.every(v=>/^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/.test(String(v)))?'double':'string';
      const id='d'+(k++);parts.push(' <key id="'+id+'" for="'+kind+'" attr.name="'+esc(name)+'" attr.type="'+type+'"/>\n');return [name,id];});
    const nk=keys(nodes,'node'),ek=keys(edges,'edge');
    const data=(a,list)=>list.map(([name,id])=>a[name]===undefined?'':'<data key="'+id+'">'+esc(a[name])+'</data>').join('');
    parts.push(' <graph edgedefault="'+(g.directed?'directed':'undirected')+'">\n');
    for(const n of nodes)parts.push('  <node id="'+esc(n.id)+'">'+data(n.attrs,nk)+'</node>\n');
    for(const e of edges)parts.push('  <edge source="'+esc(e.source)+'" target="'+esc(e.target)+'"'+(e.directed!==g.directed?' directed="'+e.directed+'"':'')+'>'+data(e.attrs,ek)+'</edge>\n');
    parts.push(' </graph>\n</graphml>\n');
    return new Blob(parts,{type:'application/xml'});
  }
  window.ConvertGraph=async function(file,ext,target){
    if(file.size>32*1024*1024)fail('This file is too large to convert here.');
    const buf=await file.arrayBuffer();let text;
    const declared=/encoding\s*=\s*["']([\w-]+)["']/.exec(new TextDecoder('latin1').decode(buf.slice(0,200)));
    try{text=new TextDecoder(declared?declared[1]:'utf-8',{fatal:true}).decode(buf);}catch(e){text=new TextDecoder('windows-1252').decode(buf);}
    const g=({graphml,gexf,gml,dot,gv:dot,net:pajek})[ext](text);
    if(!g.nodes.size)fail('This graph is empty.');
    return output(g,target);
  };
})();
