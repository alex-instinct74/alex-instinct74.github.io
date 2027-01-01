// Mind maps and citation exports (.nbib .enw .ciw), read on this device
(function(){
  const LIMIT=50*1024*1024;
  const bad=m=>{throw Error(m||'This file is damaged or not in the expected format.');};
  const out=(t,type)=>new Blob([t],{type});
  const kids=(el,name)=>el?[...el.children].filter(c=>c.localName===name):[];
  const kid=(el,name)=>kids(el,name)[0];
  function xml(s){const d=new DOMParser().parseFromString(s,'application/xml');if(d.getElementsByTagName('parsererror').length)bad();return d.documentElement;}
  // rich-text notes are embedded XHTML: keep paragraph breaks, collapse source indentation
  function richText(el){
    let s='';(function walk(n){for(const c of n.childNodes){if(c.nodeType===3||c.nodeType===4)s+=c.nodeValue.replace(/\s+/g,' ');else if(c.nodeType===1){const t=c.localName.toLowerCase();if(t==='head'||t==='style')continue;const block=/^(p|div|li|tr|h\d)$/.test(t);if(block||t==='br')s+='\n';walk(c);if(block)s+='\n';}}})(el);
    return s.split('\n').map(l=>l.trim()).filter(Boolean).join('\n');
  }
  const node=(text,note,link,children)=>{const n={text:text||''};if(note)n.note=note;if(link)n.link=link;n.children=children;return n;};
  const deep=d=>{if(d>400)bad('This mind map is nested too deeply.');return d+1;};
  async function zip(file){try{return await window.JSZip.loadAsync(await file.arrayBuffer());}catch{bad();}}
  async function entry(z,name){const e=z.file(name);if(!e)return null;const s=await e.async('string');if(s.length>4*LIMIT)bad('This file is too large to convert here.');return s;}
  async function freemind(file){
    const bytes=new Uint8Array(await file.arrayBuffer());let s=new TextDecoder().decode(bytes);
    s=s.replace(/^\uFEFF/,'').trimStart();if(!s.startsWith('<'))bad('This is not a FreeMind or Freeplane mind map. (.mm is also used for Objective-C++ source.)');
    const root=xml(s);if(root.localName!=='map')bad('This is not a FreeMind or Freeplane mind map. (.mm is also used for Objective-C++ source.)');
    const walk=(el,d)=>{deep(d);const rich=type=>kids(el,'richcontent').find(r=>r.getAttribute('TYPE')===type);
      let text=el.getAttribute('TEXT')??el.getAttribute('LOCALIZED_TEXT');if(text===null&&rich('NODE'))text=richText(rich('NODE'));
      const note=rich('NOTE')?richText(rich('NOTE')):'';
      return node(text,note,el.getAttribute('LINK'),kids(el,'node').map(c=>walk(c,d+1)));};
    const roots=kids(root,'node');if(!roots.length)bad();
    return roots.map(r=>walk(r,0));
  }
  async function xmind(file){
    const z=await zip(file),json=await entry(z,'content.json');
    if(json!==null){
      let sheets;try{sheets=JSON.parse(json.replace(/^\uFEFF/,''));}catch{bad();}
      if(!Array.isArray(sheets))bad();
      const walk=(t,d)=>{deep(d);const c=t.children||{};return node(t.title||(t.image?'[Image]':''),t.notes?.plain?.content?.trim(),t.href,Object.values(c).flat().map(x=>walk(x,d+1)));};
      return sheets.filter(s=>s.rootTopic).map(s=>{const n=walk(s.rootTopic,0);n.sheet=s.title||'';return n;});
    }
    const content=await entry(z,'content.xml');
    if(content===null)bad(z.file(/Document\.xml$/).length?'This looks like a MindManager file.':'This is not a readable XMind file (password-protected files cannot be opened).');
    const walk=(t,d)=>{deep(d);const title=kid(t,'title'),note=kid(kid(t,'notes'),'plain');
      const link=t.getAttribute('xlink:href');
      return node(title?.textContent||(kid(t,'img')?'[Image]':''),note?note.textContent.trim():'',link,kids(kid(t,'children'),'topics').flatMap(g=>kids(g,'topic').map(c=>walk(c,d+1))));};
    return kids(xml(content),'sheet').filter(s=>kid(s,'topic')).map(s=>{const n=walk(kid(s,'topic'),0);n.sheet=kid(s,'title')?.textContent||'';return n;});
  }
  async function simplemind(file){
    const z=await zip(file),s=await entry(z,'document/mindmap.xml');if(s===null)bad('This is not a SimpleMind mind map.');
    const root=xml(s);if(root.localName!=='simplemind-mindmaps')bad('This is not a SimpleMind mind map.');
    // \N is a line break. In rtf1 text, backslash-marker pairs switch bold, italic, underline, strikethrough, sub/superscript
    const plain=(v,el)=>{v=(v||'').replace(/\\N/g,'\n');return el&&el.getAttribute('textfmt')==='rtf1'?v.replace(/\\{1,2}[*\/_~^`]/g,''):v;};
    const maps=kids(root,'mindmap').flatMap(m=>{
      const topics=kids(kid(m,'topics'),'topic'),byParent=new Map();
      if(topics.length>20000)bad('This mind map has too many topics to convert here.');
      for(const t of topics){const p=t.getAttribute('parent')||'-1';if(!byParent.has(p))byParent.set(p,[]);byParent.get(p).push(t);}
      const walk=(t,d)=>{deep(d);const note=kid(t,'note'),link=kid(t,'link');
        const url=link?link.getAttribute('urllink')||'':'';
        return node(plain(t.getAttribute('text'),t)||(kid(t,'embedded-image')||kid(t,'images')?'[Image]':''),note?plain(note.textContent,note).trim():'',url,(byParent.get(t.getAttribute('id'))||[]).map(c=>walk(c,d+1)));};
      return (byParent.get('-1')||[]).map(t=>walk(t,0));
    });
    if(!maps.length)bad('This mind map has no topics.');
    return maps;
  }
  async function jsonFile(file){try{return JSON.parse((await file.text()).replace(/^\uFEFF/,''));}catch{bad();}}
  async function mindmup(file){
    const j=await jsonFile(file),root=j&&j.id==='root'?j:{ideas:{1:j}};
    // sibling keys are fractional ranks; negative ones sit on the left of the map
    const list=ideas=>Object.entries(ideas||{}).sort((a,b)=>a[0]-b[0]).map(e=>e[1]);
    const walk=(t,d)=>{deep(d);if(!t||typeof t!=='object')bad();return node(String(t.title??''),t.attr?.note?.text?.trim(),'',list(t.ideas).map(c=>walk(c,d+1)));};
    if(j?.id!=='root'&&typeof j?.title!=='string')bad('This is not a MindMup map.');
    const maps=list(root.ideas).map(t=>walk(t,0));
    if(!maps.length)bad('This mind map has no topics.');
    return maps;
  }
  async function kityminder(file){
    const j=await jsonFile(file);if(!j?.root?.data)bad('This is not a KityMinder mind map.');
    const walk=(t,d)=>{deep(d);const x=t.data||{};return node(String(x.text??(x.image?'[Image]':'')),x.note?String(x.note).trim():'',x.hyperlink||'',(t.children||[]).map(c=>walk(c,d+1)));};
    return [walk(j.root,0)];
  }
  async function ithoughts(file){
    const z=await zip(file),s=await entry(z,'mapdata.xml');if(s===null)bad('This is not an iThoughts mind map.');
    const root=xml(s);if(root.localName!=='iThoughts')bad('This is not an iThoughts mind map.');
    const walk=(t,d)=>{deep(d);return node(t.getAttribute('text')||(t.getAttribute('att-id')?'[Image]':''),(t.getAttribute('note')||'').trim(),t.getAttribute('link')||'',kids(t,'topic').map(c=>walk(c,d+1)));};
    const maps=kids(kid(root,'topics'),'topic').map(t=>walk(t,0));
    if(!maps.length)bad('This mind map has no topics.');
    return maps;
  }
  async function mindmanager(file){
    const z=await zip(file),s=await entry(z,'Document.xml');if(s===null)bad('This is not a readable MindManager file (no Document.xml inside; encrypted maps cannot be opened).');
    const walk=(t,d)=>{deep(d);const text=kid(t,'Text'),note=kid(kid(t,'NotesGroup'),'NotesXhtmlData'),link=kid(t,'Hyperlink')||kid(kid(t,'HyperlinkGroup'),'Hyperlink');
      const url=link?.getAttribute('Url'); // mmarch: points at a file packed inside the map
      return node(text?.getAttribute('PlainText'),note?(note.getAttribute('PreviewPlainText')??richText(note)).trim():'',url&&!url.startsWith('mmarch:')?url:'',
        [...kids(kid(t,'SubTopics'),'Topic'),...kids(kid(t,'FloatingTopics'),'Topic')].map(c=>walk(c,d+1)));};
    const root=kid(kid(xml(s),'OneTopic'),'Topic');if(!root)bad();
    return [walk(root,0)];
  }
  async function vym(file){
    let s;
    const head=new Uint8Array(await file.slice(0,2).arrayBuffer());
    if(head[0]===0x50&&head[1]===0x4b){
      const z=await zip(file),xmls=z.file(/^[^\/]+\.xml$/);if(!xmls.length)bad('This is not a VYM map (no map XML inside the package).');
      s=await entry(z,xmls[0].name);
    }else s=await file.text();
    const root=xml(s.replace(/^\uFEFF/,'').trimStart());if(root.localName!=='vymmap')bad('This is not a VYM (View Your Mind) map.');
    // headings and notes are plain text, or Qt rich text stored either as escaped HTML or as child elements
    const value=el=>{
      if(!el)return '';
      if(el.children.length)return richText(el);
      const v=el.getAttribute('text')??el.textContent;
      if(el.getAttribute('textMode')==='richText'||/^\s*<(!DOCTYPE HTML|html[\s>])/i.test(v))return richText(new DOMParser().parseFromString(v,'text/html').body);
      return v.replace(/\r\n?/g,'\n').trim();
    };
    const walk=(t,d)=>{deep(d);const h=value(kid(t,'heading'));
      return node(h||(kid(t,'floatimage')?'[Image]':''),value(kid(t,'vymnote')||kid(t,'htmlnote')||kid(t,'note')),t.getAttribute('url')||t.getAttribute('vymLink')||'',kids(t,'branch').map(c=>walk(c,d+1)));};
    const maps=kids(root,'mapcenter').map(t=>walk(t,0));
    if(!maps.length)bad('This mind map has no topics.');
    return maps;
  }
  const line=s=>s.replace(/\s*\r?\n\s*/g,' ');
  const md=s=>line(s).replace(/[\\`*_\[\]<>]/g,'\\$&').replace(/^(\s*)([#+\-]|\d+[.)])(?=\s)/,'$1\\$2');
  function markdown(maps){
    let s='';
    for(const m of maps){
      s+=(s?'\n':'')+'# '+md(m.text||m.sheet||'Mind map')+'\n\n';
      const extras=(n,pad)=>{if(n.link)s+=pad+'Link: <'+n.link.replace(/[<>\s]/g,encodeURIComponent)+'>\n';if(n.note)for(const l of n.note.split(/\r?\n/))if(l.trim())s+=pad+'> '+md(l)+'\n';};
      extras(m,'');if((m.note||m.link)&&m.children.length)s+='\n';
      (function list(items,depth){for(const n of items){const pad='  '.repeat(depth);s+=pad+'- '+md(n.text)+'\n';extras(n,pad+'  ');list(n.children,depth+1);}})(m.children,0);
    }
    return s;
  }
  const esc=s=>String(s).replace(/[^\t\n\r\x20-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu,'').replace(/[&<>"\n\r\t]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;','\n':'&#10;','\r':'&#13;','\t':'&#9;'}[c]));
  const opml=(maps,title)=>{const walk=(n,d)=>{const pad='  '.repeat(d+2);const attrs=' text="'+esc(n.text)+'"'+(n.note?' _note="'+esc(n.note)+'"':'')+(n.link?' url="'+esc(n.link)+'"':'');return n.children.length?pad+'<outline'+attrs+'>\n'+n.children.map(c=>walk(c,d+1)).join('')+pad+'</outline>\n':pad+'<outline'+attrs+'/>\n';};
    return '<?xml version="1.0" encoding="UTF-8"?>\n<opml version="2.0">\n  <head><title>'+esc(title)+'</title></head>\n  <body>\n'+maps.map(m=>walk(m,0)).join('')+'  </body>\n</opml>\n';};

  /* ---------- citations ---------- */
  function tagged(text,pattern,first){
    const records=[];let rec=null,last=null;
    for(const raw of text.replace(/^\uFEFF/,'').split(/\r\n|\r|\n/)){
      const m=raw.match(pattern);
      if(m){const [,tag,value]=m;if(tag===first){rec=[];records.push(rec);}if(!rec){rec=[];records.push(rec);}last=[tag,value.trim()];rec.push(last);}
      else if(!raw.trim())last=null;
      else if(last){last.push(raw.trim());}
    }
    return records;
  }
  const collect=(rec,join)=>{const all=Object.create(null);for(const [tag,value,...more] of rec)(all[tag]||(all[tag]=[])).push(...join(tag,value,more));return all;};
  const year=s=>s?.match(/\b(1[5-9]|20)\d\d\b/)?.[0];
  const clean=o=>Object.fromEntries(Object.entries(o).filter(([,v])=>v!==undefined&&v!==''&&!(Array.isArray(v)&&!v.length)));
  function nbib(text){
    const records=tagged(text,/^([A-Z][A-Z0-9 ]{3})- (.*)$/,'PMID').map(r=>r.map(([t,...v])=>[t.trim(),...v]));
    if(!records.length||!records.some(r=>r.some(x=>x[0]==='PMID'||x[0]==='TI')))bad('This is not a PubMed (.nbib) citation file.');
    return records.map(rec=>{
      const f=collect(rec,(tag,v,more)=>[[v,...more].join(' ')]),one=t=>f[t]?.[0];
      const doi=[...(f.LID||[]),...(f.AID||[])].find(x=>x.endsWith('[doi]'))?.slice(0,-5).trim();
      return {fields:f,record:clean({type:one('BTI')&&!one('JT')?(one('TI')&&one('TI')!==one('BTI')?'chapter':'book'):'article',title:one('TI')||one('BTI'),authors:[...(f.FAU||f.AU||[]),...(f.CN||[])],editors:f.FED||f.ED,
        journal:one('JT')||one('TA'),booktitle:one('JT')?undefined:one('BTI'),year:year(one('DP')),date:one('DP'),volume:one('VI'),issue:one('IP'),pages:one('PG'),publisher:one('PB'),doi,pmid:one('PMID'),
        issn:one('IS')?.replace(/\s*\(.*\)$/,''),abstract:one('AB'),keywords:[...(f.MH||[]),...(f.OT||[])],language:one('LA')})};
    });
  }
  function enw(text){
    const records=tagged(text,/^%(\S) ?(.*)$/,'0');
    if(!records.length||!records.some(r=>r.some(x=>x[0]==='T'||x[0]==='0')))bad('This is not an EndNote export (.enw) file.');
    return records.map(rec=>{
      // wrapped lines continue the value, except in the keyword list where each line is one keyword
      const f=collect(rec,(tag,v,more)=>tag==='K'?[v,...more].filter(Boolean):[[v,...more].join(' ')]),one=t=>f[t]?.[0];
      const kind=(one('0')||'').toLowerCase();
      const type=kind.includes('journal')||kind.includes('magazine')||kind.includes('newspaper')?'article':kind.includes('conference')?'conference':kind.includes('section')?'chapter':kind.includes('book')?'book':kind.includes('thesis')?'thesis':kind.includes('report')?'report':'misc';
      return {fields:f,record:clean({type,title:one('T'),authors:f.A,editors:f.E,journal:type==='article'?one('J')||one('B'):one('J'),booktitle:type==='article'?undefined:one('B'),year:year(one('D'))||year(one('8')),date:one('8')||one('D'),
        volume:one('V'),issue:one('N'),pages:one('P'),publisher:one('I'),place:one('C'),doi:one('R')?.replace(/^(doi:\s*|https?:\/\/(dx\.)?doi\.org\/)/i,''),url:one('U'),issn:one('@'),abstract:one('X'),keywords:f.K,language:one('G'),notes:f.Z?.join('; ')})};
    });
  }
  function ciw(text){
    let records;
    const lines=text.replace(/^\uFEFF/,'').split(/\r\n|\r|\n/);
    if(lines[0].startsWith('PT\t')){
      // the tab-delimited export: one record per line, repeated values separated by semicolons
      const tags=lines[0].split('\t');
      records=lines.slice(1).filter(l=>l.trim()).map(l=>l.split('\t').flatMap((v,i)=>!v.trim()?[]:/^(AU|AF|BA|BF|BE|ED|CA)$/.test(tags[i])?v.split(/;\s*/).map(x=>[tags[i],x.trim()]):[[tags[i],v.trim()]]));
    }else records=tagged(text,/^([A-Z][A-Z0-9])(?= |$) ?(.*)$/,'PT');
    records=records.filter(r=>r.some(x=>x[0]==='PT'));
    if(!records.length||!records.some(r=>r.some(x=>x[0]==='TI')))bad('This is not a Web of Science (.ciw) export.');
    return records.map(rec=>{
      // author and reference tags hold one entry per line; everything else is wrapped prose
      const f=collect(rec.filter(x=>x[0]!=='ER'&&x[0]!=='EF'),(tag,v,more)=>/^(AU|AF|BA|BF|BE|ED|C1|CR|CA)$/.test(tag)?[v,...more].filter(Boolean):[[v,...more].join(' ').trim()]),one=t=>f[t]?.[0];
      const dt=(one('DT')||'').toLowerCase(),pt=one('PT');
      const type=dt.includes('proceedings')?'conference':dt.includes('book chapter')?'chapter':pt==='B'?'book':'article';
      return {fields:f,record:clean({type,title:one('TI'),authors:f.AF||f.AU||f.BF||f.BA||f.CA,editors:f.BE||f.ED,journal:type==='article'?one('SO'):undefined,booktitle:type==='article'?undefined:one('SO')===one('TI')?undefined:one('SO'),
        year:one('PY'),date:[one('PD'),one('PY')].filter(Boolean).join(' '),volume:one('VL'),issue:one('IS'),pages:one('BP')?[one('BP'),one('EP')].filter(Boolean).join('-'):one('AR'),publisher:one('PU'),place:one('PI'),doi:one('DI'),pmid:one('PM'),
        issn:one('SN'),abstract:one('AB'),keywords:(one('DE')||one('ID'))?.split(/;\s*/).filter(Boolean),language:one('LA')})};
    });
  }
  const pages=p=>{const m=p.match(/^\s*([A-Za-z]?\d+)\s*[-–]+\s*([A-Za-z]?\d+)\s*\.?$/);if(!m)return [p.replace(/\.$/,'')];let [,a,b]=m;if(b.length<a.length&&/^\d+$/.test(a+b))b=a.slice(0,a.length-b.length)+b;return [a,b];};
  function ris(records){
    const type={article:'JOUR',book:'BOOK',chapter:'CHAP',conference:'CPAPER',thesis:'THES',report:'RPRT',misc:'GEN'};
    return records.map(r=>{const l=[];const add=(t,v)=>{if(v)l.push(t+'  - '+line(String(v)));};
      add('TY',type[r.type]);add('TI',r.title);(r.authors||[]).forEach(a=>add('AU',a));(r.editors||[]).forEach(a=>add('ED',a));add('JO',r.journal);add('T2',r.booktitle);add('PY',r.year);add('DA',r.date);add('VL',r.volume);add('IS',r.issue);
      if(r.pages){const [a,b]=pages(r.pages);add('SP',a);add('EP',b);}add('PB',r.publisher);add('CY',r.place);add('DO',r.doi);add('UR',r.url);add('SN',r.issn);add('AB',r.abstract);(r.keywords||[]).forEach(k=>add('KW',k));add('LA',r.language);add('AN',r.pmid);add('N1',r.notes);
      return l.join('\r\n')+'\r\nER  - \r\n';}).join('\r\n');
  }
  function bibtex(records){
    const tex=s=>line(String(s)).replace(/[\\{}%&#$_^~]/g,c=>c==='\\'?'\\textbackslash{}':c==='^'?'\\textasciicircum{}':c==='~'?'\\textasciitilde{}':'\\'+c);
    const used=new Set(),type={article:'article',book:'book',chapter:'incollection',conference:'inproceedings',thesis:'phdthesis',report:'techreport',misc:'misc'};
    return records.map(r=>{
      let base=((r.authors?.[0]||'ref').split(',')[0].normalize('NFD').replace(/[^A-Za-z0-9]/g,'')||'ref')+(r.year||''),key=base;for(let i=2;used.has(key.toLowerCase());i++)key=base+'-'+i;used.add(key.toLowerCase());
      const f=[['title',r.title],['author',r.authors?.join('\u0000')],['editor',r.editors?.join('\u0000')],['journal',r.journal],['booktitle',r.booktitle],['year',r.year],['volume',r.volume],['number',r.issue],['pages',r.pages&&pages(r.pages).join('--')],['publisher',r.publisher],['address',r.place],['doi',r.doi],['url',r.url],['issn',r.issn],['abstract',r.abstract],['keywords',r.keywords?.join(', ')],['pmid',r.pmid]];
      return '@'+type[r.type]+'{'+key+',\n'+f.filter(x=>x[1]).map(([k,v])=>'  '+k+' = {'+(k==='doi'||k==='url'?String(v).replace(/[{}\s]/g,encodeURIComponent):v.split?v.split('\u0000').map(tex).join(' and '):tex(v))+'}').join(',\n')+'\n}\n';
    }).join('\n');
  }
  function csv(records){
    const cols=[...new Set(records.flatMap(r=>Object.keys(r)))];
    const cell=v=>{v=Array.isArray(v)?v.join('; '):String(v??'');if(/^[=+\-@\t\r]/.test(v))v="'"+v;return /[",\r\n]/.test(v)?'"'+v.replace(/"/g,'""')+'"':v;};
    return [cols,...records.map(r=>cols.map(c=>r[c]))].map(r=>r.map(cell).join(',')).join('\r\n')+'\r\n';
  }
  window.ConvertOutline=async function(file,ext,target){
    if(file.size>LIMIT)throw Error('These files are limited to 50 MB.');
    if(ext==='nbib'||ext==='enw'||ext==='ciw'){
      const parsed=({nbib,enw,ciw})[ext](await file.text()),records=parsed.map(x=>x.record);
      if(target==='json')return out(JSON.stringify(parsed.map(x=>({...x.record,fields:x.fields})),null,2)+'\n','application/json');
      if(target==='ris')return out(ris(records),'application/x-research-info-systems');
      if(target==='bib')return out(bibtex(records),'application/x-bibtex');
      return out(csv(records),'text/csv');
    }
    const maps=await ({mm:freemind,xmind,mmap:mindmanager,smmx:simplemind,mup:mindmup,km:kityminder,itmz:ithoughts,vym})[ext](file);
    if(!maps.length)bad('No topics found in this mind map.');
    if(target==='json')return out(JSON.stringify(maps,null,2)+'\n','application/json');
    if(target==='opml')return out(opml(maps,maps[0].text),'text/x-opml');
    return out(markdown(maps),'text/markdown');
  };
})();
