/* Plain text from stored publishing stories; no layout engine or resource resolution. */
(()=>{
  'use strict';
  const MB=1024*1024, MAX_INPUT=24*MB, MAX_TOTAL=40*MB, MAX_OUTPUT=8*MB;
  const ID='http://ns.adobe.com/AdobeInDesign/idml/1.0/packaging';
  const noSpace=(n,k)=>n&&(n.namespaceURI===null&&n.localName===k);
  function xml(b){
    const enc=b[0]===255&&b[1]===254?'utf-16le':b[0]===254&&b[1]===255?'utf-16be':'utf-8';
    let s;
    try{s=new TextDecoder(enc,{fatal:true}).decode(b);}catch{throw Error('The publishing file must use readable UTF-8 or BOM-marked UTF-16.');}
    if(/<!DOCTYPE|<!ENTITY/i.test(s))throw Error('Custom XML definitions are not supported.');
    const d=new DOMParser().parseFromString(s,'application/xml');
    if(d.querySelector('parsererror'))throw Error('The publishing file contains unreadable XML.');
    return d.documentElement;
  }
  function collector(){
    const stories=[];
    let total=0,count=0;
    return {
      push(value){
        if(!value.trim())return;
        total+=value.length+2;
        if(total>MAX_OUTPUT||++count>8192)throw Error('The text export is too large.');
        stories.push(value.replace(/\r\n?|\u2028|\u2029/g,'\n').replace(/^\n+|\n+$/g,''));
      },
      final(){
        if(!stories.length)throw Error('No stored text was found in this publishing file.');
        return new Blob([stories.join('\n\n'),'\n'],{type:'text/plain'});
      }
    };
  }
  async function entry(z,path,limit,budget){
    const f=z.file(path),n=f?._data?.uncompressedSize;
    if(!f||f.unsafeOriginalName!==path||!Number.isSafeInteger(n)||n<1||n>limit||budget.remaining<n)throw Error('Missing or oversized publishing package resource.');
    budget.remaining-=n;
    return new Promise((resolve,reject)=>{
      const out=new Uint8Array(n),stream=f.internalStream('uint8array');let used=0;
      stream.on('data',x=>{if(x.length>n-used){stream.pause();reject(Error('Publishing resource exceeded its declared size.'));return;}out.set(x,used);used+=x.length;});
      stream.on('error',()=>reject(Error('The publishing package could not be read.')));
      stream.on('end',()=>used===n?resolve(out):reject(Error('Incomplete publishing package resource.')));stream.resume();
    });
  }
  const range=new Set(['Story','ParagraphStyleRange','CharacterStyleRange','XMLElement']);
  function idStory(root){
    const pieces=[];let size=0,visited=0;
    const write=x=>{size+=x.length;if(size>MAX_OUTPUT)throw Error('This publishing story is too large.');pieces.push(x);};
    function visit(list,depth){
      if(depth>64)throw Error('The publishing story is too deeply nested.');
      for(const n of list){
        if(++visited>200000)throw Error('The publishing story has too many items.');
        if(n.namespaceURI)continue;
        if(n.localName==='Content')write(Array.from(n.childNodes).filter(x=>x.nodeType===3||x.nodeType===4).map(x=>x.nodeValue).join(''));
        else if(n.localName==='Br')write('\n');
        else if(range.has(n.localName))visit(n.children,depth+1);
      }
    }
    const owner=Array.from(root.children).find(x=>noSpace(x,'Story'));
    if(root.namespaceURI!==ID||root.localName!=='Story'||!owner)throw Error('Not a supported IDML story document.');
    if(owner.getAttribute('IsEndnoteStory')==='true')return '';
    visit(owner.children,0);
    return pieces.join('');
  }
  async function idml(b){
    if([0x50,0x4b,3,4].some((v,i)=>v!==b[i]))throw Error('Not an IDML package.');
    let z;
    try{z=await window.JSZip.loadAsync(b);}catch{throw Error('Not a complete IDML package.');}
    const budget={remaining:MAX_TOTAL};
    const mime=new TextDecoder('utf-8').decode(await entry(z,'mimetype',96,budget)).trim();
    if(mime!=='application/vnd.adobe.indesign-idml-package')throw Error('Not a supported IDML package.');
    const map=xml(await entry(z,'designmap.xml',8*MB,budget));
    if(!noSpace(map,'Document'))throw Error('Not a readable IDML document map.');
    const parts=[...map.children].filter(n=>n.namespaceURI===ID&&n.localName==='Story');
    const names=new Set(), out=collector();
    if(parts.length>4096)throw Error('This IDML package has too many stories.');
    for(const n of parts){
      const name=n.getAttribute('src')||'';
      if(!/^Stories\/Story_[A-Za-z0-9_.-]{1,160}\.xml$/.test(name)||names.has(name))throw Error('The IDML map contains an unsupported or repeated story reference.');
      names.add(name);out.push(idStory(xml(await entry(z,name,8*MB,budget))));
    }
    return out.final();
  }
  const lineTags=new Set(['para','breakline','breakcol','breakframe','linebreak','columnbreak','framebreak']);
  const itemTags=new Set(['PAGEOBJECT','PageObject']);
  const storyBreak={tab:'\t',nbhyphen:'\u2011',nbspace:'\u00a0',zwnbspace:'\u2060',zwspace:'\u200b'};
  function sla(b){
    const root=xml(b), doc=Array.from(root.children).find(x=>noSpace(x,'DOCUMENT')||noSpace(x,'Document'));
    if(!noSpace(root,'SCRIBUSUTF8NEW')||!doc||!/^1\.[4567](?:\.|$)/.test(root.getAttribute('Version')||'')) throw Error('Not a supported Scribus 1.4 to 1.7 XML document.');
    const out=collector();let objects=0;
    function frame(o,depth,top){
      if(++objects>50000||depth>64)throw Error('This Scribus document has too many or excessively nested page objects.');
      if(top&&o.getAttribute('OwnPage')==='-1')return;
      const st=Array.from(o.children).find(n=>noSpace(n,'StoryText'))||o;
      const text=[];
      for(const n of st.children){
        if(n.namespaceURI)continue;
        const k=n.localName;
        if(k==='ITEXT')text.push(n.getAttribute('CH')||'');
        else if(k==='Content')text.push(n.getAttribute('Chars')||'');
        else if(lineTags.has(k))text.push('\n');
        else if(Object.hasOwn(storyBreak,k))text.push(storyBreak[k]);
      }
      out.push(text.join(''));
      for(const n of o.children)if(!n.namespaceURI&&itemTags.has(n.localName))frame(n,depth+1,false);
    }
    for(const o of doc.children)if(!o.namespaceURI&&itemTags.has(o.localName))frame(o,0,true);
    return out.final();
  }
  const HP='http://www.hancom.co.kr/hwpml/2011/paragraph', HS='http://www.hancom.co.kr/hwpml/2011/section';
  const OPF=new Set(['http://www.idpf.org/2007/opf/','http://www.idpf.org/2007/opf']);
  function namespace(n,ns,k){return n?.namespaceURI===ns&&n.localName===k;}
  async function hwpx(b){
    if([0x50,0x4b,3,4].some((v,i)=>v!==b[i]))throw Error('Not an unencrypted HWPX package.');
    let zip;
    try{zip=await window.JSZip.loadAsync(b);}catch{throw Error('Unsupported HWPX package. Password-protected documents are not supported.');}
    const budget={remaining:MAX_TOTAL};
    const mime=new TextDecoder('utf-8').decode(await entry(zip,'mimetype',96,budget)).trim();
    if(mime!=='application/hwp+zip')throw Error('Not a supported HWPX document.');
    const map=xml(await entry(zip,'Contents/content.hpf',2*MB,budget)), ns=map.namespaceURI;
    if(map.localName!=='package'||!OPF.has(ns))throw Error('Missing HWPX Open Packaging Format document structure.');
    const manifest=Array.from(map.children).find(x=>namespace(x,ns,'manifest')),spine=Array.from(map.children).find(x=>namespace(x,ns,'spine'));
    if(!manifest||!spine)throw Error('Missing HWPX section manifest or reading order.');
    const items=new Map();
    for(const n of manifest.children){
      if(!namespace(n,ns,'item'))continue;
      const id=n.getAttribute('id');
      if(!id||items.has(id)||items.size>8192)throw Error('Invalid HWPX manifest item.');
      items.set(id,n.getAttribute('href')||'');
    }
    const out=collector(), seen=new Set();
    for(const n of spine.children){
      if(!namespace(n,ns,'itemref'))continue;
      const id=n.getAttribute('idref'),href=items.get(id);
      if(href===undefined)throw Error('A HWPX spine item is missing from its manifest.');
      const m=/^(?:Contents\/)?(section\d{1,6}\.xml)$/.exec(href);
      if(!m){if(/^section\d+$/i.test(id))throw Error('A HWPX section path is unsupported.');continue;}
      if(seen.has(m[1])||seen.size>=256)throw Error('A HWPX section is repeated or the document has too many sections.');
      seen.add(m[1]);
      const sec=xml(await entry(zip,'Contents/'+m[1],8*MB,budget));
      if(!namespace(sec,HS,'sec'))throw Error('Not a supported HWPX section.');
      const paras=[];
      for(const p of sec.children){
        if(!namespace(p,HP,'p'))continue;
        const chunks=[];
        for(const run of p.children){
          if(!namespace(run,HP,'run'))continue;
          for(const t of run.children)if(namespace(t,HP,'t'))for(const el of t.childNodes){
            if(el.nodeType===3||el.nodeType===4)chunks.push(el.nodeValue);
            else if(namespace(el,HP,'tab'))chunks.push('\t');
            else if(namespace(el,HP,'lineBreak'))chunks.push('\n');
            else if(namespace(el,HP,'nbSpace')||namespace(el,HP,'fwSpace'))chunks.push(el.localName==='nbSpace'?'\u00a0':'\u3000');
            else if(namespace(el,HP,'hyphen'))chunks.push('\u2010');
          }
        }
        const s=chunks.join('');if(s.trim())paras.push(s);
      }
      out.push(paras.join('\n\n'));
    }
    if(!seen.size)throw Error('No body sections were found in this HWPX document.');
    return out.final();
  }
  window.ConvertPublishingText=async function(file,ext){
    if(!file.size||file.size>MAX_INPUT)throw Error('Publishing text extraction is limited to 24 MB.');
    const b=new Uint8Array(await file.arrayBuffer());
    return ext==='idml'?idml(b):ext==='hwpx'?hwpx(b):sla(b);
  };
})();
