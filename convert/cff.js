// CITATION.cff (Citation File Format) to BibTeX or RIS
(function(){
  const bad=m=>{throw Error(m);};
  const str=v=>v===undefined||v===null?'':String(v).replace(/\s+/g,' ').trim();
  const tex=v=>str(v).replace(/[\\]/g,'\\textbackslash{}').replace(/([&%$#_])/g,'\\$1');
  const person=(a,forTex)=>{
    const e=forTex?tex:str;
    if(a.name)return forTex?'{'+e(a.name)+'}':e(a.name);
    const family=[a['name-particle'],a['family-names']].filter(Boolean).map(e).join(' ');
    return [family,e(a['name-suffix']),e(a['given-names'])].filter(Boolean).join(', ');
  };
  window.ConvertCff=async function(file,target){
    if(file.size>2*1024*1024)bad('This citation file is too large.');
    let doc;try{doc=window.jsyaml.load((await file.text()).replace(/^\uFEFF/,''),{schema:window.jsyaml.JSON_SCHEMA});}catch(e){bad('This is not readable YAML: '+String(e.reason||e.message).slice(0,120));}
    if(!doc||typeof doc!=='object'||!doc['cff-version'])bad('This is not a Citation File Format (CITATION.cff) file.');
    // the work the authors ask people to cite wins over the repository itself
    const w=doc['preferred-citation']&&typeof doc['preferred-citation']==='object'?doc['preferred-citation']:doc;
    const authors=(Array.isArray(w.authors)?w.authors:[]).filter(a=>a&&typeof a==='object');
    const title=str(w.title);if(!title)bad('This citation file has no title.');
    const type=w===doc?str(doc.type)||'software':str(w.type)||'generic';
    const date=/^(\d{4})-(\d\d)-(\d\d)/.exec(str(w['date-released']||w['date-published']));
    const year=str(w.year)||(date?date[1]:''),month=str(w.month)||(date?String(Number(date[2])):'');
    const ids=Array.isArray(w.identifiers)?w.identifiers:[];
    const doi=str(w.doi)||str(ids.find(i=>i&&i.type==='doi')?.value);
    const url=str(w.url||w['repository-code']||w.repository);
    const start=str(w.start),end=str(w.end);
    const publisher=str(w.publisher?.name),conference=str(w.conference?.name),institution=str(w.institution?.name);
    if(target==='bib'){
      const kind={software:'software',dataset:'dataset',article:'article',book:'book','conference-paper':'inproceedings',report:'techreport',thesis:'phdthesis'}[type]||'misc';
      const who=authors[0]?str(authors[0]['family-names']||authors[0].name):'';
      const key=((who||title).normalize('NFKD').replace(/[^A-Za-z0-9]/g,'').slice(0,30)||'citation')+year;
      const fields=[['author',authors.map(a=>person(a,true)).join(' and ')],['title','{'+tex(title)+'}'],['journal',tex(w.journal)],['booktitle',tex(conference||w['collection-title'])],['volume',tex(w.volume)],['number',tex(w.issue??w.number)],
        ['pages',start&&end?start+'--'+end:start],['publisher',tex(publisher)],[kind==='phdthesis'?'school':'institution',tex(institution)],['version',tex(w.version)],['year',year],['month',month],['doi',doi],['url',url],['license',w===doc?tex([].concat(doc.license||[]).join(', ')):'']];
      return new Blob(['@'+kind+'{'+key+',\n'+fields.filter(f=>f[1]).map(f=>'  '+f[0]+' = {'+f[1]+'}').join(',\n')+'\n}\n'],{type:'application/x-bibtex'});
    }
    const kind={software:'COMP',dataset:'DATA',article:'JOUR',book:'BOOK','conference-paper':'CONF',report:'RPRT',thesis:'THES'}[type]||'GEN';
    const lines=[['TY',kind],...authors.map(a=>['AU',person(a,false)]),['TI',title],['JO',str(w.journal)],['T2',conference],['VL',str(w.volume)],['IS',str(w.issue??w.number)],['SP',start],['EP',end],['PB',publisher||institution],['ET',str(w.version)],['PY',year],
      ['DA',date?date[1]+'/'+date[2]+'/'+date[3]:''],['DO',doi],['UR',url],['AB',str(w.abstract)],...[].concat(w.keywords||[]).map(k=>['KW',str(k)])];
    return new Blob([lines.filter(l=>l[1]).map(l=>l[0]+'  - '+l[1]).join('\r\n')+'\r\nER  - \r\n'],{type:'application/x-research-info-systems'});
  };
})();
