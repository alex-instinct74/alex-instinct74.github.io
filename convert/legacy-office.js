(function(){
  'use strict';
  const textNs='http://openoffice.org/2000/text', tableNs='http://openoffice.org/2000/table', drawNs='http://openoffice.org/2000/drawing';
  const manifestNs='http://openoffice.org/2001/manifest', officeNs='http://openoffice.org/2000/office';
  const formats={sxw:'writer',sxc:'calc',sxi:'impress',sxd:'draw'};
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
  function paras(root){
    return Array.from(root.getElementsByTagName('*')).filter(e=>e.namespaceURI===textNs&&(e.localName==='p'||e.localName==='h'))
      .map(e=>e.textContent.replace(/\s+/g,' ').trim()).filter(Boolean);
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
  window.LegacyOffice15=async function(file,ext,target){
    if(ext==='abw'||ext==='zabw')return abiText(file,ext);
    if(file.size>16*mb)throw Error('Legacy Office documents are limited to 16 MB.');
    const z=await window.JSZip.loadAsync(await file.arrayBuffer());
    const man=xml(await entry(z,'META-INF/manifest.xml',1*mb));
    const root=Array.from(man.getElementsByTagNameNS(manifestNs,'file-entry')).find(e=>e.getAttributeNS(manifestNs,'full-path')==='/');
    if(root?.getAttributeNS(manifestNs,'media-type')!=='application/vnd.sun.xml.'+formats[ext])throw Error('The Office package type does not match this file extension.');
    const content=xml(await entry(z,'content.xml',10*mb));
    const body=content.getElementsByTagNameNS(officeNs,'body')[0];
    if(!body)throw Error('No document body found.');
    if(ext==='sxc'){
      const t=calcRows(body);
      if(target==='json')return new Blob([JSON.stringify(t,null,2)+'\n'],{type:'application/json'});
      const sep=target==='tsv'?'\t':',';
      return new Blob([delimited(t.rows,sep)],{type:target==='tsv'?'text/tab-separated-values':'text/csv'});
    }
    let out;
    if(ext==='sxw')out=paras(body).join('\n\n');
    else out=Array.from(body.getElementsByTagNameNS(drawNs,'page')).map((p,i)=>{
      const t=paras(p);return t.length?(ext==='sxi'?'Slide ':'Page ')+(i+1)+'\n'+t.join('\n'):'';
    }).filter(Boolean).join('\n\n');
    if(!out)throw Error('No readable text in this document. Images and drawing shapes are not converted to text.');
    return new Blob([out+'\n'],{type:'text/plain'});
  };
})();
