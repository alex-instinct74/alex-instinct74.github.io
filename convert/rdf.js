// RDF graph files (.ttl, .nt, .nq, .trig, .n3, and RDF/XML .rdf .owl) between each other and to CSV. Runs only on this device.
// Uses N3.js (n3-lib.js, MIT). Nothing is fetched: imports and remote vocabularies are not followed.
(function(){
  const FORMAT={ttl:'Turtle',nt:'N-Triples',nq:'N-Quads',trig:'TriG',n3:'N3'};
  const decodeXml=b=>{const enc=b[0]===255&&b[1]===254?'utf-16le':b[0]===254&&b[1]===255?'utf-16be':(/^[^>]*encoding=["']([A-Za-z0-9._\-]+)["']/.exec(String.fromCharCode(...b.subarray(0,200)))||[])[1]||'utf-8';let d;try{d=new TextDecoder(enc);}catch(e){d=new TextDecoder();}return d.decode(b).replace(/^\uFEFF/,'');};
  const WRITE={ttl:['Turtle','text/turtle'],nt:['N-Triples','application/n-triples'],nq:['N-Quads','application/n-quads'],trig:['TriG','application/trig']};
  // ---------- RDF/XML (.rdf, .owl) ----------
  const RDF='http://www.w3.org/1999/02/22-rdf-syntax-ns#',XMLNS='http://www.w3.org/2000/xmlns/',XML='http://www.w3.org/XML/1998/namespace';
  const SYNTAX=['RDF','ID','about','parseType','resource','nodeID','datatype'],OLD=['aboutEach','aboutEachPrefix','bagID'];
  function resolve(ref,base){
    if(/^[A-Za-z][A-Za-z0-9+.\-]*:/.test(ref))return ref;
    const split=u=>/^(?:([^:\/?#]+):)?(?:\/\/([^\/?#]*))?([^?#]*)(?:\?([^#]*))?(?:#([\s\S]*))?$/.exec(u);
    const b=split(base),r=split(ref);
    const dots=path=>{const out=[];const parts=path.split('/');for(let i=0;i<parts.length;i++){const x=parts[i],last=i===parts.length-1;if(x==='.'){if(last)out.push('');}else if(x==='..'){if(out.length>1)out.pop();if(last)out.push('');}else out.push(x);}return out.join('/');};
    let auth=b[2],path,query=r[4];
    if(r[2]!==undefined){auth=r[2];path=dots(r[3]);}
    else if(!r[3]){path=b[3];if(query===undefined)query=b[4];}
    else if(r[3][0]==='/')path=dots(r[3]);
    else path=dots(b[2]!==undefined&&!b[3]?'/'+r[3]:b[3].slice(0,b[3].lastIndexOf('/')+1)+r[3]);
    return (b[1]?b[1]+':':'')+(auth!==undefined?'//'+auth:'')+path+(query!==undefined?'?'+query:'')+(r[5]!==undefined?'#'+r[5]:'');
  }
  // exclusive canonical form, used for parseType="Literal"
  function canon(node,seen){
    const text=t=>t.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/\r/g,'&#xD;');
    const attr=t=>t.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/"/g,'&quot;').replace(/\t/g,'&#x9;').replace(/\n/g,'&#xA;').replace(/\r/g,'&#xD;');
    if(node.nodeType===3||node.nodeType===4)return text(node.data);
    if(node.nodeType===8)return '<!--'+node.data+'-->';
    if(node.nodeType===7)return '<?'+node.target+(node.data?' '+node.data:'')+'?>';
    if(node.nodeType!==1)return '';
    const attrs=[...node.attributes].filter(a=>a.namespaceURI!==XMLNS),used=new Map([[node.prefix||'',node.namespaceURI||'']]);
    for(const a of attrs)if(a.prefix&&a.prefix!=='xml')used.set(a.prefix,a.namespaceURI);
    const here=new Map(seen);let out='<'+node.nodeName;
    for(const [p,u] of [...used].sort((a,b)=>a[0]<b[0]?-1:1))if((here.get(p)||'')!==u){out+=' xmlns'+(p?':'+p:'')+'="'+attr(u)+'"';here.set(p,u);}
    const key=a=>(a.namespaceURI||'')+'\0'+a.localName;
    for(const a of attrs.sort((a,b)=>key(a)<key(b)?-1:1))out+=' '+a.name+'="'+attr(a.value)+'"';
    out+='>';for(const c of node.childNodes)out+=canon(c,here);
    return out+'</'+node.nodeName+'>';
  }
  function rdfxml(source,base,prefixes){
    const doc=new DOMParser().parseFromString(source,'application/xml');
    if(doc.getElementsByTagName('parsererror').length)throw Error('the XML is not well formed');
    const F=window.N3.DataFactory,quads=[],ids=new Set(),nodes=new Map();let blanks=0,depth=0;
    const fail=m=>{throw Error(m);};
    const iri=u=>{if(/[\x00-\x20<>"{}|^`\\]/.test(u))fail('an address contains a space or another character that is not allowed');return F.namedNode(u);};
    const rdf=l=>F.namedNode(RDF+l);
    const add=(s,p,o)=>{if(quads.length>=400000)fail('this graph is too large to convert here');quads.push(F.quad(s,p,o));};
    const fresh=()=>F.blankNode('b'+(blanks++));
    const name=v=>{if(!/^[\p{L}_][\p{L}\p{N}\p{M}_.\-\u00B7]*$/u.test(v))fail('"'+v.slice(0,40)+'" is not a valid identifier');return v;};
    const labeled=v=>{name(v);if(!nodes.has(v))nodes.set(v,fresh());return nodes.get(v);};
    const byId=(v,c)=>{const u=resolve('#'+name(v),c.base);if(ids.has(u))fail('the identifier "'+v+'" is used twice');ids.add(u);return iri(u);};
    const context=(el,c)=>{
      let {base:b,lang}=c;
      const x=el.getAttributeNodeNS(XML,'base');if(x)b=resolve(x.value,b).replace(/#[\s\S]*$/,'');
      const l=el.getAttributeNodeNS(XML,'lang');if(l)lang=l.value;
      return {base:b,lang};
    };
    // syntax attributes by name, everything else is a property attribute
    const read=el=>{
      const syn={},props=[];
      for(const a of el.attributes){
        if(a.namespaceURI===XMLNS||a.namespaceURI===XML||/^xml/i.test(a.prefix||a.localName))continue;
        const l=a.localName;
        if(a.namespaceURI===RDF||(!a.namespaceURI&&['ID','about','resource','parseType','type'].includes(l))){
          if(OLD.includes(l)||l==='li'||l==='Description'||l==='RDF')fail('rdf:'+l+' is not allowed as an attribute');
          if(SYNTAX.includes(l))syn[l]=a.value;else props.push([RDF+l,a.value]);
        }else if(a.namespaceURI)props.push([a.namespaceURI+l,a.value]);
      }
      return {syn,props};
    };
    const uri=el=>{if(!el.namespaceURI)fail('the element <'+el.nodeName+'> has no namespace');return el.namespaceURI+el.localName;};
    const elements=el=>{const out=[];for(const c of el.childNodes){if(c.nodeType===1)out.push(c);else if((c.nodeType===3||c.nodeType===4)&&c.data.trim())fail('there is stray text inside <'+el.nodeName+'>');}return out;};
    const propAttrs=(s,props,c)=>{for(const [p,v] of props)add(s,iri(p),p===RDF+'type'?iri(resolve(v,c.base)):F.literal(v,c.lang||undefined));};
    function node(el,outer){
      if(++depth>500)fail('the nesting is too deep');
      const c=context(el,outer),u=uri(el),{syn,props}=read(el);
      if(el.namespaceURI===RDF&&(SYNTAX.includes(el.localName)||OLD.includes(el.localName)||el.localName==='li'))fail('rdf:'+el.localName+' cannot describe a resource');
      if(('ID' in syn)+('about' in syn)+('nodeID' in syn)>1||'resource' in syn||'parseType' in syn||'datatype' in syn)fail('conflicting rdf: attributes on <'+el.nodeName+'>');
      const s='about' in syn?iri(resolve(syn.about,c.base)):'ID' in syn?byId(syn.ID,c):'nodeID' in syn?labeled(syn.nodeID):fresh();
      if(u!==RDF+'Description')add(s,rdf('type'),iri(u));
      propAttrs(s,props,c);
      properties(el,s,c);
      depth--;return s;
    }
    function properties(el,s,c){
      let li=0;
      for(const child of elements(el)){
        const cc=context(child,c);let p=uri(child);
        if(child.namespaceURI===RDF&&(SYNTAX.includes(child.localName)||OLD.includes(child.localName)||child.localName==='Description'))fail('rdf:'+child.localName+' cannot be a property');
        if(p===RDF+'li')p=RDF+'_'+(++li);
        const {syn,props}=read(child);let o;
        if('about' in syn||('resource' in syn&&'nodeID' in syn))fail('conflicting rdf: attributes on <'+child.nodeName+'>');
        const kids=[...child.childNodes],els=kids.filter(k=>k.nodeType===1),words=kids.filter(k=>k.nodeType===3||k.nodeType===4).map(k=>k.data).join('');
        const plain=()=>{if(props.length||'resource' in syn||'nodeID' in syn)fail('conflicting attributes on <'+child.nodeName+'>');};
        if('parseType' in syn){
          plain();if('datatype' in syn)fail('parseType and datatype cannot be combined');
          if(syn.parseType==='Resource'){o=fresh();properties(child,o,cc);}
          else if(syn.parseType==='Collection'){
            const items=elements(child).map(x=>node(x,cc));o=items.length?fresh():rdf('nil');
            let cell=o;items.forEach((x,i)=>{add(cell,rdf('first'),x);const next=i+1<items.length?fresh():rdf('nil');add(cell,rdf('rest'),next);cell=next;});
          }else o=F.literal(kids.map(k=>canon(k,new Map())).join(''),rdf('XMLLiteral'));
        }else if(els.length){
          plain();if(els.length!==1||words.trim()||'datatype' in syn)fail('<'+child.nodeName+'> must hold exactly one resource');
          o=node(els[0],cc);
        }else if(words&&(words.trim()||!(props.length||'resource' in syn||'nodeID' in syn))){
          plain();o=F.literal(words,'datatype' in syn?iri(resolve(syn.datatype,cc.base)):cc.lang||undefined);
        }else if('resource' in syn||'nodeID' in syn||props.length){
          if('datatype' in syn)fail('conflicting attributes on <'+child.nodeName+'>');
          o='resource' in syn?iri(resolve(syn.resource,cc.base)):'nodeID' in syn?labeled(syn.nodeID):fresh();
          propAttrs(o,props,cc);
        }else o=F.literal('','datatype' in syn?iri(resolve(syn.datatype,cc.base)):cc.lang||undefined);
        add(s,iri(p),o);
        if('ID' in syn){const r=byId(syn.ID,cc);add(r,rdf('type'),rdf('Statement'));add(r,rdf('subject'),s);add(r,rdf('predicate'),iri(p));add(r,rdf('object'),o);}
      }
    }
    const root=doc.documentElement;
    for(const a of root.attributes)if(a.namespaceURI===XMLNS)prefixes[a.prefix?a.localName:'']=a.value;
    if(root.namespaceURI==='http://www.w3.org/2002/07/owl#'&&root.localName==='Ontology')fail('this is the OWL/XML syntax, which is not supported. Save the ontology as RDF/XML or Turtle');
    const start=context(root,{base,lang:''});
    if(root.namespaceURI===RDF&&root.localName==='RDF')for(const el of elements(root))node(el,start);
    else node(root,{base,lang:''});
    return quads;
  }
  window.ConvertRdf=async function(file,target){
    if(file.size>16*1024*1024)throw Error('This graph file is too large (16 MB limit).');
    const ext=file.name.split('.').pop().toLowerCase(),prefixes={};
    let quads,syntax=FORMAT[ext];
    if(ext==='rdf'||ext==='owl'){
      const source=decodeXml(new Uint8Array(await file.arrayBuffer()));
      // ontologies saved with these extensions are sometimes Turtle
      if(/^\s*(?:#[^\n]*\n\s*)*(?:@prefix|@base|PREFIX\s)/i.test(source))syntax='Turtle';
      else{try{quads=rdfxml(source,'file:///'+encodeURIComponent(file.name),prefixes);}
        catch(e){throw Error('This is not readable RDF/XML: '+String(e.message||e).slice(0,160));}}
    }
    if(!quads)try{
      // relative names are resolved against the file's own name, as other RDF tools do
      const parser=new window.N3.Parser({format:syntax,baseIRI:'file:///'+encodeURIComponent(file.name)});
      quads=parser.parse((await file.text()).replace(/^\uFEFF/,''),null,(p,iri)=>{prefixes[p]=iri.value||iri;});
    }catch(e){throw Error('This is not readable '+syntax+': '+String(e.message||e).slice(0,160));}
    if(!quads.length)throw Error('This file holds no statements.');
    if(quads.length>400000)throw Error('This graph is too large to convert here.');
    const graphs=quads.some(q=>q.graph.termType!=='DefaultGraph');
    if(ext==='n3'&&(graphs||quads.some(q=>[q.subject,q.predicate,q.object].some(t=>t.termType==='Variable'))))throw Error('N3 rules and formulas are not supported. Only plain statements can be converted.');
    if(target==='csv'){
      const cell=s=>{if(/^[=+\-@\t\r]/.test(s)&&!/^-?\d+(\.\d+)?$/.test(s))s="'"+s;return /[",\r\n]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s;};
      const term=t=>t.termType==='BlankNode'?'_:'+t.value:t.termType==='Quad'?'<< '+term(t.subject)+' '+term(t.predicate)+' '+term(t.object)+' >>':t.termType==='Variable'?'?'+t.value:t.value;
      const head=['subject','predicate','object','object_type','language','datatype'].concat(graphs?['graph']:[]);
      const rows=quads.map(q=>{const o=q.object,lit=o.termType==='Literal';return [term(q.subject),term(q.predicate),term(o),lit?'literal':o.termType==='BlankNode'?'blank node':'resource',lit?o.language:'',lit&&!o.language?o.datatype.value:''].concat(graphs?[q.graph.termType==='DefaultGraph'?'':term(q.graph)]:[]);});
      return new Blob([[head,...rows].map(r=>r.map(cell).join(',')).join('\r\n')+'\r\n'],{type:'text/csv'});
    }
    const writer=new window.N3.Writer({format:WRITE[target][0],prefixes:target==='ttl'||target==='trig'?prefixes:undefined});
    writer.addQuads(quads);
    const text=await new Promise((res,rej)=>writer.end((e,r)=>e?rej(e):res(r)));
    return new Blob([text],{type:WRITE[target][1]});
  };
})();
