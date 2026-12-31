(function(){
  'use strict';
  const textNs='http://openoffice.org/2000/text', tableNs='http://openoffice.org/2000/table', drawNs='http://openoffice.org/2000/drawing';
  const manifestNs='http://openoffice.org/2001/manifest', officeNs='http://openoffice.org/2000/office';
  const formats={sxw:'writer',stw:'writer.template',sxc:'calc',sxi:'impress',sxd:'draw',sxg:'writer.global',stc:'calc.template',sti:'impress.template',std:'draw.template'};
  const mb=1024*1024;
  function xml(s){
    if(/<!ENTITY\b/i.test(s)) throw Error('XML entities in office files are unsupported.');
    const d=new DOMParser().parseFromString(s,'application/xml');
    if(d.querySelector('parsererror')) throw Error('This Office file contains unrecognized document XML.');
    return d;
  }
  function entry(z,path,max){
    const f=z.file(path), size=f?._data?.uncompressedSize;
    if(!f || !Number.isSafeInteger(size) || size>max) throw Error('Missing or oversized '+path+' in the document package.');
    return f.async('string');
  }
  // the text of one paragraph, keeping the line breaks, tabs and repeated spaces it stores as elements
  function paraText(e){
    let out='';
    (function walk(n){
      for(const c of n.childNodes){
        if(c.nodeType===3||c.nodeType===4)out+=c.nodeValue.replace(/[\t\r\n ]+/g,' ');
        else if(c.nodeType!==1)continue;
        else if(c.namespaceURI===textNs&&c.localName==='line-break')out+='\n';
        else if(c.namespaceURI===textNs&&c.localName==='tab-stop')out+='\t';
        else if(c.namespaceURI===textNs&&c.localName==='s')out+=' '.repeat(Math.min(Number(c.getAttributeNS(textNs,'c'))||1,1000));
        else if(!(c.namespaceURI===textNs&&(c.localName==='p'||c.localName==='h')))walk(c);
      }
    })(e);
    return out.replace(/ *\n */g,'\n').trim();
  }
  function paras(root){
    return Array.from(root.getElementsByTagName('*')).filter(e=>e.namespaceURI===textNs&&(e.localName==='p'||e.localName==='h'))
      .map(paraText).filter(Boolean);
  }
  function count(n, ns, key){
    const s=n.getAttributeNS(ns,key);
    if(s===null) return 1;
    if(!/^\d{1,9}$/.test(s)||Number(s)<1) throw Error('Invalid repeated rows or columns.');
    return Number(s);
  }
  function calcRows(body){
    const sheet=body.getElementsByTagNameNS(tableNs,'table')[0];
    if(!sheet) throw Error('This spreadsheet has no worksheets.');
    const rows=[];let skipped=0, cellCount=0;
    const maxRows=20000,maxCols=512,maxCells=500000;
    for(const row of sheet.getElementsByTagNameNS(tableNs,'table-row')){
      let outer=row.parentElement;while(outer&&!(outer.namespaceURI===tableNs&&outer.localName==='table'))outer=outer.parentElement;
      if(outer!==sheet)continue;
      let col=0,pending=0;const cells=[];
      for(const cell of row.children){
        if(cell.namespaceURI!==tableNs||!['table-cell','covered-table-cell'].includes(cell.localName))continue;
        const qty=count(cell,tableNs,'number-columns-repeated');
        const v=cell.localName==='covered-table-cell'?'':paras(cell).join('\n')||cell.getAttributeNS(tableNs,'string-value')||cell.getAttributeNS(tableNs,'value')||'';
        if(v===''){pending+=qty;continue;}
        if(col+pending+qty>maxCols)throw Error('The first sheet exceeds 512 populated columns.');
        while(pending>0){cells.push('');col++;pending--;}
        for(let i=0;i<qty;i++){cells.push(v);col++;}
      }
      const qty=count(row,tableNs,'number-rows-repeated');
      if(!cells.length){skipped+=qty;continue;}
      if(rows.length+skipped+qty>maxRows||cellCount+col*qty>maxCells)throw Error('The first sheet exceeds this converter’s row or cell limit.');
      while(skipped>0){rows.push([]);skipped--;}
      for(let i=0;i<qty;i++)rows.push(cells);
      cellCount+=col*qty;
    }
    if(!rows.length)throw Error('The first worksheet has no displayed values.');
    return {sheet:sheet.getAttributeNS(tableNs,'name')||'Sheet 1',rows};
  }
  function delimited(rows,sep){
    const width=rows.reduce((m,r)=>Math.max(m,r.length),0);
    if (rows.length*width>1000000)throw Error('Delimited output exceeds one million cells.');
    return rows.map(r=>Array.from({length:width},(_,i)=>{
      const v=r[i]||'';
      return v.includes(sep)||/[\r\n"]/.test(v)?'"'+v.replace(/"/g,'""')+'"':v;
    }).join(sep)).join('\r\n')+'\r\n';
  }
  const abiNs='http://www.abisource.com/awml.dtd';
  function abiTag(e, valid){return (e.namespaceURI===abiNs||e.namespaceURI===null)&&valid.has(e.localName);}
  const bodyContainers=new Set(['table','cell','frame','block']), textNodes=new Set(['c','a','span']), breaks=new Set(['br','cbr','pbr']);
  async function abiXml(file,ext){
    if(file.size>16*mb)throw Error('AbiWord documents are limited to 16 MB.');
    const sig=new Uint8Array(await file.slice(0,4).arrayBuffer());
    let stream=file.stream();
    if(ext==='zabw'){
      if(sig[0]!==31||sig[1]!==139||sig[2]!==8)throw Error('ZABW must contain a gzip-compressed AbiWord document.');
      if(typeof DecompressionStream!=='function')throw Error('This browser does not support gzip decompression for ZABW.');
      stream=stream.pipeThrough(new DecompressionStream('gzip'));
    }
    const reader=stream.getReader(), chunks=[]; let size=0;
    try {
      while(true){
        const {value,done}=await reader.read(); if(done)break;
        size+=value.length;
        if(size>16*mb){await reader.cancel().catch(()=>{});throw Error('AbiWord XML exceeds 16 MB after decompression.');}
        chunks.push(value);
      }
    } finally {reader.releaseLock();}
    const bytes=new Uint8Array(size); let pos=0;
    for(const chunk of chunks){bytes.set(chunk,pos);pos+=chunk.length;}
    const charset=bytes[0]===255&&bytes[1]===254?'utf-16le':bytes[0]===254&&bytes[1]===255?'utf-16be':'utf-8';
    let s;
    try{s=new TextDecoder(charset,{fatal:true}).decode(bytes);}catch{throw Error('Only UTF-8 or BOM-marked UTF-16 AbiWord documents are supported.');}
    const declared=s.match(/^<\?xml\s[^?]*?\bencoding\s*=\s*(['"])([^'"]+)\1/i)?.[2]?.toLowerCase();
    if(declared&&declared!==charset&&!(declared==='utf-16'&&charset.startsWith('utf-16')))throw Error('Unsupported AbiWord text encoding.');
    // Accept the standard AbiWord declaration, without resolving a network URL.
    s=s.replace(/<!DOCTYPE\s+abiword\s+PUBLIC\s+(['"])-\/\/ABISOURCE\/\/DTD AWML 1\.0 Strict\/\/EN\1\s+(['"])https?:\/\/www\.abisource\.com\/awml\.dtd\2\s*>/i,'');
    if(/<!DOCTYPE\b|<!ENTITY\b/i.test(s))throw Error('Custom XML document types and entities in AbiWord are unsupported.');
    return xml(s);
  }
  function abiPara(e){
    const out=[], stack=Array.from(e.childNodes).reverse();
    while(stack.length){
      const n=stack.pop();
      if(n.nodeType===3||n.nodeType===4){out.push(n.nodeValue);continue;}
      if(n.nodeType!==1)continue;
      if(abiTag(n,breaks)){out.push('\n');continue;}
      if(abiTag(n,textNodes))for(let c=n.lastChild;c;c=c.previousSibling)stack.push(c);
    }
    return out.join('');
  }
  async function abiText(file,ext){
    const r=(await abiXml(file,ext)).documentElement;
    if(r.localName!=='abiword'||(r.namespaceURI!==abiNs&&r.namespaceURI!==null))throw Error('Not an AbiWord document.');
    const sections=Array.from(r.children).filter(e=>e.localName==='section'&&e.namespaceURI===r.namespaceURI&&[null,'doc','document'].includes(e.getAttribute('type')));
    const lines=[];
    for(const sec of sections){
      const stack=Array.from(sec.children).reverse();
      while(stack.length){
        const e=stack.pop();
        if(e.namespaceURI!==r.namespaceURI)continue;
        if(e.localName==='p')lines.push(abiPara(e));
        else if(abiTag(e,bodyContainers))for(let c=e.lastElementChild;c;c=c.previousElementSibling)stack.push(c);
      }
    }
    if(!lines.some(x=>x.trim()))throw Error('No readable body text in this AbiWord document.');
    return new Blob([lines.join('\n')+'\n'],{type:'text/plain'});
  }
  const of='urn:oasis:names:tc:opendocument:xmlns:office:1.0', tx='urn:oasis:names:tc:opendocument:xmlns:text:1.0';
  const tb='urn:oasis:names:tc:opendocument:xmlns:table:1.0', dr='urn:oasis:names:tc:opendocument:xmlns:drawing:1.0';
  const flat={fodt:['text','text'],fods:['spreadsheet','spreadsheet'],fodp:['presentation','presentation'],fodg:['graphics','drawing']};
  const textLimit=8*mb;
  const is=(n,ns,t)=>n?.namespaceURI===ns&&n.localName===t;
  function direct(n,ns,t){return Array.from(n?.children||[]).filter(e=>is(e,ns,t));}
  function omit(e){
    return (e.namespaceURI===of&&['annotation','annotation-end','binary-data','event-listeners','scripts','forms'].includes(e.localName))||
      (e.namespaceURI===dr&&['object','object-ole','applet','plugin','floating-frame','image'].includes(e.localName))||
      (e.namespaceURI===tx&&['tracked-changes','change-info','note'].includes(e.localName))||
      (e.namespaceURI==='urn:oasis:names:tc:opendocument:xmlns:presentation:1.0'&&e.localName==='notes');
  }
  function flatParagraph(p){
    const stack=[], parts=[];let size=0;
    const push=n=>{for(let c=n.lastChild;c;c=c.previousSibling)stack.push(c);};push(p);
    while(stack.length){
      const n=stack.pop();let s='';
      if(n.nodeType===3||n.nodeType===4)s=n.nodeValue.replace(/[\t\r\n ]+/g,' ');
      else if(n.nodeType===1&&!omit(n)){
        if(is(n,tx,'tab'))s='\t';
        else if(is(n,tx,'line-break'))s='\n';
        else if(is(n,tx,'s')){const k=count(n,tx,'c');if(k>4096)throw Error('An OpenDocument text run is too long.');s=' '.repeat(k);}
        else if(!is(n,tx,'p')&&!is(n,tx,'h'))push(n);
      }
      size+=s.length;if(size>textLimit)throw Error('The extracted text is too large.');if(s)parts.push(s);
    }
    return parts.join('').trim();
  }
  function flatParas(root){
    const out=[], stack=[];let size=0;
    function push(n){for(let c=n.lastElementChild;c;c=c.previousElementSibling)stack.push(c);}
    push(root);
    while(stack.length){
      const e=stack.pop();if(omit(e))continue;
      if(is(e,tx,'p')||is(e,tx,'h')){
        const s=flatParagraph(e);size+=s.length+2;if(size>textLimit)throw Error('The extracted text is too large.');if(s)out.push(s);
      }else push(e);
    }
    return out;
  }
  function flatCell(cell){
    if(is(cell,tb,'covered-table-cell'))return '';
    const v=direct(cell,tx,'p').map(flatParagraph).join('\n');if(v)return v;
    const typ=cell.getAttributeNS(of,'value-type');
    if(typ==='string')return cell.getAttributeNS(of,'string-value')||'';
    if(['float','percentage','currency'].includes(typ))return cell.getAttributeNS(of,'value')||'';
    if(['boolean','date','time'].includes(typ))return cell.getAttributeNS(of,typ+'-value')||'';
    return '';
  }
  function flatSheet(body){
    const sheet=direct(body,tb,'table')[0];if(!sheet)throw Error('This spreadsheet has no worksheets.');
    let skipped=0, cellCount=0, textSize=0;
    const rows=[], stack=[], wrappers=new Set(['table-rows','table-row-group','table-header-rows']);
    const push=e=>{for(let c=e.lastElementChild;c;c=c.previousElementSibling)stack.push(c);};push(sheet);
    while(stack.length){
      const row=stack.pop();if(row.namespaceURI!==tb)continue;
      if(wrappers.has(row.localName)){push(row);continue;}
      if(row.localName!=='table-row')continue;
      const cells=[];let pending=0,size=0;
      for(const el of row.children){
        if(!is(el,tb,'table-cell')&&!is(el,tb,'covered-table-cell'))continue;
        const qty=count(el,tb,'number-columns-repeated'), val=flatCell(el);
        if(!val){pending+=qty;continue;}
        if(cells.length+pending+qty>512)throw Error('The first sheet exceeds 512 populated columns.');
        size+=val.length*qty;if(size>textLimit)throw Error('The first sheet contains too much text.');
        while(pending>0){cells.push('');pending--;}
        for(let j=0;j<qty;j++)cells.push(val);
      }
      const repeat=count(row,tb,'number-rows-repeated');if(!cells.length){skipped+=repeat;continue;}
      if(rows.length+skipped+repeat>20000||cellCount+cells.length*repeat>500000||textSize+size*repeat>textLimit)throw Error('The first sheet exceeds this converter’s row, cell or text limit.');
      while(skipped>0){rows.push([]);skipped--;}
      for(let j=0;j<repeat;j++)rows.push(cells);
      cellCount+=cells.length*repeat;textSize+=size*repeat;
    }
    if(!rows.length)throw Error('The first worksheet has no displayed values.');
    return {sheet:sheet.getAttributeNS(tb,'name')||'Sheet 1',rows};
  }
  function safeCell(s){
    const numeric=/^-?\d+(?:[.,]\d+)?(?:[Ee][+-]?\d+)?$/.test(s);
    return (!numeric&&/^\s*[=+@-]/.test(s))||/^[\t\r\n]/.test(s)?"'"+s:s;
  }
  function drawText(body,heading){
    const parts=[];let size=0;
    for(const [i,page] of direct(body,dr,'page').entries()){
      const t=flatParas(page);if(!t.length)continue;
      const piece=heading+(i+1)+'\n'+t.join('\n');
      size+=piece.length+2;if(size>textLimit)throw Error('The extracted text is too large.');parts.push(piece);
    }
    return parts.join('\n\n');
  }
  async function odgText(file,ext){
    const kind='application/vnd.oasis.opendocument.graphics'+(ext==='otg'?'-template':'');
    if(file.size>16*mb)throw Error('OpenDocument drawings are limited to 16 MB.');
    const z=await window.JSZip.loadAsync(await file.arrayBuffer());
    const mime=new TextDecoder('utf-8',{fatal:true}).decode(await boundedEntry(z,'mimetype',96,'OpenDocument Draw')).trim();
    if(mime!==kind)throw Error('Not an OpenDocument Draw package.');
    const man=xmlText(await boundedEntry(z,'META-INF/manifest.xml',1*mb,'OpenDocument Draw'));
    const odfman='urn:oasis:names:tc:opendocument:xmlns:manifest:1.0';
    if(!is(man,odfman,'manifest'))throw Error('Invalid OpenDocument package manifest.');
    if(man.getElementsByTagNameNS(odfman,'encryption-data').length)throw Error('Password-protected OpenDocument Draw files are not supported.');
    const content=xmlText(await boundedEntry(z,'content.xml',12*mb,'OpenDocument Draw'));
    const wrappers=direct(content,of,'body'),b=direct(wrappers[0],of,'drawing');
    if(!is(content,of,'document-content')||wrappers.length!==1||b.length!==1)throw Error('No matching OpenDocument Draw body.');
    const value=drawText(b[0],'Page ');
    if(!value)throw Error('No stored shape text was found in this OpenDocument drawing.');
    return new Blob([value+'\n'],{type:'text/plain'});
  }
  async function flatOffice(file,ext,target){
    if(file.size>16*mb)throw Error('Flat OpenDocument files are limited to 16 MB.');
    const bytes=new Uint8Array(await file.arrayBuffer());
    const charset=bytes[0]===255&&bytes[1]===254?'utf-16le':bytes[0]===254&&bytes[1]===255?'utf-16be':'utf-8';
    let s;try{s=new TextDecoder(charset,{fatal:true}).decode(bytes);}catch{throw Error('Only UTF-8 or BOM-marked UTF-16 OpenDocument XML is supported.');}
    if(/<!DOCTYPE\b|<!ENTITY\b/i.test(s))throw Error('Custom XML types and entities are unsupported.');
    const root=xml(s).documentElement, [kind,bodyTag]=flat[ext];
    if(!is(root,of,'document')||root.getAttributeNS(of,'mimetype')!=='application/vnd.oasis.opendocument.'+kind)throw Error('The Flat OpenDocument type does not match this file extension.');
    const wrappers=direct(root,of,'body'), b=direct(wrappers[0],of,bodyTag);
    if(wrappers.length!==1||b.length!==1)throw Error('No matching Flat OpenDocument body.');
    if(ext==='fods'){
      const sheet=flatSheet(b[0]);
      if(target==='json')return new Blob([JSON.stringify(sheet)+'\n'],{type:'application/json'});
      return new Blob([delimited(sheet.rows.map(r=>r.map(safeCell)),target==='tsv'?'\t':',')],{type:target==='tsv'?'text/tab-separated-values':'text/csv'});
    }
    let out;
    if(ext==='fodt')out=flatParas(b[0]).join('\n\n');
    else out=drawText(b[0],ext==='fodp'?'Slide ':'Page ');
    if(!out)throw Error('No readable text in this document. Images and shapes are not converted to text.');
    return new Blob([out+'\n'],{type:'text/plain'});
  }
  const visLegacy='http://schemas.microsoft.com/visio/2003/core';
  const visNs='http://schemas.microsoft.com/office/visio/2012/main';
  const relNs='http://schemas.openxmlformats.org/package/2006/relationships';
  const linkNs='http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  const visRel='http://schemas.microsoft.com/visio/2010/relationships/';
  const typesNs='http://schemas.openxmlformats.org/package/2006/content-types';
  function xmlText(bytes){
    const enc=bytes[0]===255&&bytes[1]===254?'utf-16le':bytes[0]===254&&bytes[1]===255?'utf-16be':'utf-8';
    let s;try{s=new TextDecoder(enc,{fatal:true}).decode(bytes);}catch{throw Error('Unsupported Visio text encoding.');}
    if(/<!DOCTYPE\b|<!ENTITY\b/i.test(s))throw Error('Custom XML types and entities are unsupported.');
    return xml(s).documentElement;
  }
  function cleanShapeText(s){return s.replace(/\r\n?/g,'\n').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g,'').trim();}
  function shapeTexts(root,ns){
    const stack=[],texts=[];let visited=0,size=0;
    const push=e=>{for(let d=e.lastElementChild;d;d=d.previousElementSibling)if(is(d,ns,'Shapes')||is(d,ns,'Shape'))stack.push(d);};push(root);
    while(stack.length){
      const e=stack.pop();if(++visited>30000)throw Error('This Visio page has too many shapes.');
      if(is(e,ns,'Shape'))for(const t of direct(e,ns,'Text')){
        const s=cleanShapeText(t.textContent);size+=s.length+1;if(size>textLimit)throw Error('The extracted text is too large.');if(s)texts.push(s);
      }
      push(e);
    }
    return texts;
  }
  function localPart(from,target){
    if(typeof target!=='string'||!target||target.length>768||/[\\:%?#\s]/.test(target))throw Error('Unsupported Visio package relationship path.');
    const parts=target.startsWith('/')?[]:from.split('/').slice(0,-1);
    for(const item of target.replace(/^\//,'').split('/')){
      if(item==='..'){if(!parts.length)throw Error('Invalid Visio package path.');parts.pop();}
      else if(item!=='.'){if(!/^[A-Za-z0-9_.-]+$/.test(item))throw Error('Unsupported Visio package relationship path.');parts.push(item);}
    }
    return parts.join('/');
  }
  function relPath(part){const p=part.split('/'),name=p.pop();p.push('_rels',name+'.rels');return p.join('/');}
  function boundedEntry(z,path,cap,label='Visio'){
    const f=z.file(path), n=f?._data?.uncompressedSize;
    if(!f||!Number.isSafeInteger(n)||n>cap||n<1)throw Error('The '+label+' package has a missing or oversized document part.');
    return new Promise((resolve,reject)=>{
      const dst=new Uint8Array(n), stream=f.internalStream('uint8array');let p=0;
      stream.on('data',chunk=>{if(chunk.length>n-p){stream.pause();reject(Error('A '+label+' package part exceeds its stated size.'));return;}dst.set(chunk,p);p+=chunk.length;});
      stream.on('error',()=>reject(Error('Could not read a '+label+' package part.')));
      stream.on('end',()=>{if(p!==n)reject(Error('Incomplete '+label+' package part.'));else resolve(dst);});
      stream.resume();
    });
  }
  async function visioText(file,ext){
    if(file.size>20*mb)throw Error('Visio drawings are limited to 20 MB.');
    const out=[];let size=0;
    function add(ns,meta,page,i){
      const rows=shapeTexts(page,ns);if(!rows.length)return;
      const name=cleanShapeText(meta.getAttribute('Name')||meta.getAttribute('NameU')||'').replace(/\s+/g,' ');
      const p='Page '+(i+1)+(name?': '+name:'')+'\n'+rows.join('\n');
      size+=p.length+2;if(size>textLimit)throw Error('The extracted text is too large.');out.push(p);
    }
    if(ext==='vdx'){
      const root=xmlText(new Uint8Array(await file.arrayBuffer())), pages=direct(root,visLegacy,'Pages');
      if(!is(root,visLegacy,'VisioDocument')||pages.length!==1)throw Error('Not a supported Visio XML drawing.');
      const list=direct(pages[0],visLegacy,'Page');if(list.length>200)throw Error('Up to 200 Visio pages are supported.');
      for(const [i,p] of list.entries())add(visLegacy,p,p,i);
    }else{
      const zip=await window.JSZip.loadAsync(await file.arrayBuffer());
      if(Object.keys(zip.files).length>3000)throw Error('The Visio package has too many parts.');
      let total=0;
      async function read(path,cap){const bytes=await boundedEntry(zip,path,cap);total+=bytes.length;if(total>20*mb)throw Error('The extracted Visio package parts are too large.');return xmlText(bytes);}
      const typeRoot=await read('[Content_Types].xml',1*mb), mime=new Map();
      if(!is(typeRoot,typesNs,'Types'))throw Error('Not a supported Visio drawing package.');
      for(const e of direct(typeRoot,typesNs,'Override')){
        const n=e.getAttribute('PartName'), t=e.getAttribute('ContentType');
        if(!n?.startsWith('/')||!t||mime.has(n.slice(1)))throw Error('Invalid Visio content type declaration.');mime.set(n.slice(1),t);
      }
      function need(part,type){if(mime.get(part)!=='application/vnd.ms-visio.'+type+'+xml')throw Error('The ZIP package does not contain a supported Visio drawing.');return part;}
      async function links(part){
        const r=await read(part?relPath(part):'_rels/.rels',1*mb);
        if(!is(r,relNs,'Relationships'))throw Error('Invalid Visio package relationships.');
        return direct(r,relNs,'Relationship');
      }
      function target(part,rs,kind,id){
        const x=rs.filter(r=>r.getAttribute('Type')===visRel+kind&&(id===undefined||r.getAttribute('Id')===id));
        if(x.length!==1||!['Internal',null].includes(x[0].getAttribute('TargetMode')))throw Error('No matching internal Visio page relationship.');
        return localPart(part,x[0].getAttribute('Target'));
      }
      const doc=target('',await links(''),'document');
      // drawings and templates, with or without macros
      if(!/^application\/vnd\.ms-visio\.(drawing|template)(\.macroEnabled)?\.main\+xml$/.test(mime.get(doc)||''))throw Error('The ZIP package does not contain a supported Visio drawing.');
      const index=need(target(doc,await links(doc),'pages'),'pages'), root=await read(index,2*mb);
      if(!is(root,visNs,'Pages'))throw Error('No Visio page index found.');
      const pages=direct(root,visNs,'Page');if(pages.length>200)throw Error('Up to 200 Visio pages are supported.');
      const pageRels=await links(index), seen=new Set();
      for(const [i,p] of pages.entries()){
        const rel=direct(p,visNs,'Rel'), id=rel[0]?.getAttributeNS(linkNs,'id');
        if(rel.length!==1||!id)throw Error('A Visio page is missing its relationship.');
        const path=need(target(index,pageRels,'page',id),'page');
        if(seen.has(path))throw Error('A Visio page is listed more than once.');seen.add(path);
        const contents=await read(path,4*mb);if(!is(contents,visNs,'PageContents'))throw Error('Invalid Visio page content.');
        add(visNs,p,contents,i);
      }
    }
    if(!out.length)throw Error('No stored shape text found in this Visio drawing.');
    return new Blob([out.join('\n\n')+'\n'],{type:'text/plain'});
  }
  async function legacyWord(file){
    if(file.size>16*mb)throw Error('Legacy Word files are limited to 16 MB.');
    const buffer=await file.arrayBuffer();
    return new Promise((resolve,reject)=>{
      const w=new Worker(new URL('legacy-doc-worker.js?v=13f',location.href));
      const timer=setTimeout(()=>finish(Error('This Word file took too long to read.')),8000);
      function finish(err,result){clearTimeout(timer);w.terminate();if(err)reject(err);else resolve(new Blob([result],{type:'text/plain'}));}
      w.onerror=e=>{e.preventDefault();finish(Error('Could not start the on-device Word reader.'));};
      w.onmessage=e=>{const m=e.data;if(typeof m.text==='string')finish(null,m.text);else finish(Error(m.error||'Could not read this Word file.'));};
      try{w.postMessage(buffer,[buffer]);}catch(e){finish(e);}
    });
  }
  window.LegacyOffice15=async function(file,ext,target){
    if(ext==='doc')return legacyWord(file);
    if(ext==='odg'||ext==='otg')return odgText(file,ext);
    if(ext==='vdx'||ext==='vsdx')return visioText(file,ext);
    if(ext==='abw'||ext==='zabw')return abiText(file,ext);
    if(Object.hasOwn(flat,ext))return flatOffice(file,ext,target);
    if(file.size>16*mb)throw Error('Legacy Office documents are limited to 16 MB.');
    const z=await window.JSZip.loadAsync(await file.arrayBuffer());
    const man=xml(await entry(z,'META-INF/manifest.xml',1*mb));
    const root=Array.from(man.getElementsByTagNameNS(manifestNs,'file-entry')).find(e=>e.getAttributeNS(manifestNs,'full-path')==='/');
    if(root?.getAttributeNS(manifestNs,'media-type')!=='application/vnd.sun.xml.'+formats[ext]&&!(ext==='stw'&&root?.getAttributeNS(manifestNs,'media-type')==='application/vnd.sun.xml.writer'))throw Error('The Office package type does not match this file extension.');
    const content=xml(await entry(z,'content.xml',10*mb));
    const body=content.getElementsByTagNameNS(officeNs,'body')[0];
    if(!body)throw Error('No document body found.');
    if(ext==='sxc'||ext==='stc'){
      const t=calcRows(body);
      if(target==='json')return new Blob([JSON.stringify(t,null,2)+'\n'],{type:'application/json'});
      const sep=target==='tsv'?'\t':',';
      return new Blob([delimited(t.rows,sep)],{type:target==='tsv'?'text/tab-separated-values':'text/csv'});
    }
    let out;
    if(ext==='sxw'||ext==='stw'||ext==='sxg')out=paras(body).join('\n\n');
    else out=Array.from(body.getElementsByTagNameNS(drawNs,'page')).map((p,i)=>{
      const t=paras(p);return t.length?(ext==='sxi'||ext==='sti'?'Slide ':'Page ')+(i+1)+'\n'+t.join('\n'):'';
    }).filter(Boolean).join('\n\n');
    if(!out)throw Error('No readable text in this document. Images and drawing shapes are not converted to text.');
    return new Blob([out+'\n'],{type:'text/plain'});
  };
})();
