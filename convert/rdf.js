// RDF graph files (.ttl, .nt, .nq, .trig, .n3) between each other and to CSV. Runs only on this device.
// Uses N3.js (n3-lib.js, MIT). Nothing is fetched: imports and remote vocabularies are not followed.
(function(){
  const FORMAT={ttl:'Turtle',nt:'N-Triples',nq:'N-Quads',trig:'TriG',n3:'N3'};
  const WRITE={ttl:['Turtle','text/turtle'],nt:['N-Triples','application/n-triples'],nq:['N-Quads','application/n-quads'],trig:['TriG','application/trig']};
  window.ConvertRdf=async function(file,target){
    if(file.size>16*1024*1024)throw Error('This graph file is too large (16 MB limit).');
    const ext=file.name.split('.').pop().toLowerCase(),prefixes={};
    let quads;
    try{
      // relative names are resolved against the file's own name, as other RDF tools do
      const parser=new window.N3.Parser({format:FORMAT[ext],baseIRI:'file:///'+encodeURIComponent(file.name)});
      quads=parser.parse((await file.text()).replace(/^\uFEFF/,''),null,(p,iri)=>{prefixes[p]=iri.value||iri;});
    }catch(e){throw Error('This is not readable '+FORMAT[ext]+': '+String(e.message||e).slice(0,160));}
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
