// Apple Numbers, Pages and Keynote files, read on this device
(function(){
  const LIMIT=100*1024*1024,OUT=64*1024*1024;
  function snappy(src){
    let p=0,len=0,shift=0,b;
    do{b=src[p++];len+=(b&127)*2**shift;shift+=7;}while(b&128&&shift<35);
    if(len>OUT)throw Error('This document is too large.');
    const out=new Uint8Array(len);let o=0;
    while(p<src.length){
      const tag=src[p++];let n,back;
      if((tag&3)===0){n=tag>>2;if(n>=60){const k=n-59;n=0;for(let i=0;i<k;i++)n+=src[p++]*2**(8*i);}n++;out.set(src.subarray(p,p+n),o);p+=n;o+=n;continue;}
      if((tag&3)===1){n=((tag>>2)&7)+4;back=(tag>>5)*256+src[p++];}
      else{n=(tag>>2)+1;const k=(tag&3)===2?2:4;back=0;for(let i=0;i<k;i++)back+=src[p++]*2**(8*i);}
      if(!back||back>o||o+n>len)throw Error('This document is damaged.');
      while(n--){out[o]=out[o-back];o++;}
    }
    return out;
  }
  // protobuf message as {field: [values]}
  function fields(b){
    const out={};let p=0;
    const varint=()=>{let v=0,s=1,c;do{if(p>=b.length)throw Error('This document is damaged.');c=b[p++];v+=(c&127)*s;s*=128;}while(c&128);return v;};
    while(p<b.length){
      const tag=varint(),id=Math.floor(tag/8),w=tag&7;let v;
      if(w===0)v=varint();else if(w===2){const n=varint();v=b.subarray(p,p+n);p+=n;}else if(w===1){p+=8;}else if(w===5){p+=4;}else throw Error('This document is damaged.');
      (out[id]||(out[id]=[])).push(v);
    }
    return out;
  }
  function objects(iwa){
    const parts=[];let p=0,total=0;
    while(p+4<=iwa.length){const n=iwa[p+1]|iwa[p+2]<<8|iwa[p+3]<<16;const d=snappy(iwa.subarray(p+4,p+4+n));parts.push(d);total+=d.length;if(total>OUT)throw Error('This document is too large.');p+=4+n;}
    const all=new Uint8Array(total);let o=0;for(const d of parts){all.set(d,o);o+=d.length;}
    const list=[];p=0;
    while(p<all.length){
      let n=0,s=1,c;do{c=all[p++];n+=(c&127)*s;s*=128;}while(c&128&&p<all.length);
      const info=fields(all.subarray(p,p+n));p+=n;
      (info[2]||[]).forEach((m,i)=>{const mi=fields(m),len=(mi[3]||[0])[0];if(!i)list.push({id:(info[1]||[0])[0],type:(mi[1]||[0])[0],data:all.subarray(p,p+len)});p+=len;});
    }
    return list;
  }
  const utf=new TextDecoder();
  const clean=s=>s.replace(/[\u2028\u2029\u000b\f\r]/g,'\n').replace(/[\u0000-\u0008\u000e-\u001f\ufffc]/g,'').trim();
  const storage=o=>clean((fields(o.data)[3]||[]).map(x=>utf.decode(x)).join(''));
  const ref=b=>b&&(fields(b)[1]||[])[0];
  function modern(entries,keynote){
    const files=entries.map(([name,data])=>({name,list:objects(data)}));
    const cells=f=>f.list.filter(o=>o.type===6005).flatMap(o=>{const d=fields(o.data);return d[1]&&d[1][0]===1?(d[3]||[]).map(e=>{const s=(fields(e)[3]||[])[0];return s?clean(utf.decode(s)):'';}):[];}).filter(Boolean);
    const texts=list=>list.filter(o=>o.type===2001||o.type===2005).map(o=>({kind:(fields(o.data)[1]||[0])[0],text:storage(o)})).filter(x=>x.text);
    const tables=files.filter(f=>/(^|\/)Tables\//.test(f.name)).flatMap(cells);
    if(keynote){
      const byId=new Map();for(const f of files)for(const o of f.list)byId.set(o.id,{o,f});
      const show=[...byId.values()].find(x=>x.o.type===2),slides=[];
      const walk=(node,depth)=>{const x=byId.get(node);if(!x||depth>20||slides.length>3000)return;const d=fields(x.o.data),s=byId.get(ref((d[2]||[])[0]));if(s)slides.push(s.f);for(const c of d[1]||[])walk(ref(c),depth+1);};
      if(show){const tree=(fields(show.o.data)[3]||[])[0];if(tree){const t=fields(tree);for(const n of t[2]||[])walk(ref(n),0);if(!(t[2]||[]).length&&t[1])walk(ref(t[1][0]),0);}}
      if(slides.length){
        const out=slides.map((f,i)=>'Slide '+(i+1)+'\n'+texts(f.list).sort((a,b)=>(a.kind===4)-(b.kind===4)).map(x=>(x.kind===4?'Notes: ':'')+x.text).join('\n')).join('\n\n');
        return texts(slides.flatMap(f=>f.list)).length||tables.length?out+(tables.length?'\n\nTable text\n'+tables.join('\n'):''):'';
      }
    }
    const all=texts(files.filter(f=>!/(Template|Master|Theme|Stylesheet)/i.test(f.name)).flatMap(f=>f.list));
    const order={0:0,3:1,5:2,2:3,4:4,1:5};
    all.sort((a,b)=>(order[a.kind]??6)-(order[b.kind]??6));
    return [...new Set(all.map(x=>x.text)),...tables].join('\n\n');
  }
  // iWork '09 and earlier keep the text in XML
  function legacy(xml){
    const doc=new DOMParser().parseFromString(xml,'application/xml');
    if(doc.getElementsByTagName('parsererror').length)throw Error('This document is damaged.');
    const out=[];
    for(const p of doc.getElementsByTagName('sf:p')){
      let skip=false;for(let a=p.parentNode;a;a=a.parentNode)if(/^(sl:stylesheet|sf:stylesheet|key:theme-list|key:master-slides|sl:prototype-storage|sf:ghost-text)$/.test(a.nodeName)){skip=true;break;}
      if(skip)continue;
      let t='';const walk=n=>{for(const c of n.childNodes){if(c.nodeType===3)t+=c.nodeValue;else if(/^sf:(tab)$/.test(c.nodeName))t+='\t';else if(/^sf:(br|lnbr|crbr)$/.test(c.nodeName))t+='\n';else if(!/^sf:(ghost-text|footnote-mark)$/.test(c.nodeName))walk(c);}};
      walk(p);if(clean(t))out.push(clean(t));
    }
    for(const c of doc.getElementsByTagName('sf:ct')){const s=c.getAttribute('sfa:s');if(s&&clean(s))out.push(clean(s));}
    return out.join('\n');
  }
  window.ConvertIWork=async function(file,ext,target){
    if(file.size>LIMIT)throw Error('iWork files are limited to 100 MB.');
    const app={pages:'Pages',numbers:'Numbers',key:'Keynote'}[ext];
    const u8=new Uint8Array(await file.arrayBuffer());
    if(u8[0]!==0x50||u8[1]!==0x4b)throw Error('This is not an Apple '+app+' file.');
    let zip;try{zip=await window.JSZip.loadAsync(u8);}catch(e){throw Error('This '+app+' file could not be opened. It may be password protected or damaged.');}
    let names=Object.keys(zip.files).filter(n=>!zip.files[n].dir&&!n.startsWith('__MACOSX/'));
    if(names.some(n=>/(^|\/)\.iwpv2$|(^|\/)\.iwph$/.test(n)))throw Error('This '+app+' file is password protected.');
    const find=re=>names.filter(n=>re.test(n));
    if(target==='jpg'){
      const hit=[/^([^/]+\/)?preview\.jpg$/,/QuickLook\/Thumbnail\.jpg$/,/(^|\/)preview-web\.jpg$/].flatMap(find)[0];
      if(!hit)throw Error('This '+app+' file has no saved preview picture.');
      return new Blob([await zip.files[hit].async('uint8array')],{type:'image/jpeg'});
    }
    if(ext==='numbers'){
      if(!find(/(\.iwa|Index\.zip|index\.xml(\.gz)?)$/).length)throw Error('This is not an Apple Numbers file.');
      const X=await import('https://cdn.sheetjs.com/xlsx-0.20.3/package/xlsx.mjs');
      let wb;try{wb=X.read(u8,{type:'array',cellDates:true});}
      catch(e){throw Error(/09/.test(e.message)?"Numbers '09 files can't be read; only the preview picture (.jpg) is available.":/password/i.test(e.message)?'This Numbers file is password protected.':'This Numbers file could not be read.');}
      if(target==='xlsx')return new Blob([X.write(wb,{type:'array',bookType:'xlsx'})],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});
      if(target==='csv')return new Blob([X.utils.sheet_to_csv(wb.Sheets[wb.SheetNames[0]])],{type:'text/csv'});
      return new Blob([JSON.stringify(Object.fromEntries(wb.SheetNames.map(n=>[n,X.utils.sheet_to_json(wb.Sheets[n],{header:1,defval:null})])),null,2)],{type:'application/json'});
    }
    let z=zip;
    const inner=find(/(^|\/)Index\.zip$/)[0];
    if(inner){z=await window.JSZip.loadAsync(await zip.files[inner].async('uint8array'));names=Object.keys(z.files);}
    let text='';
    const iwa=find(/\.iwa$/).sort((a,b)=>(b.endsWith('Document.iwa'))-(a.endsWith('Document.iwa'))||a.localeCompare(b,undefined,{numeric:true}));
    if(iwa.length){
      if(!iwa.some(n=>n.endsWith('Document.iwa')))throw Error('This is not an Apple '+app+' file.');
      let size=0;const entries=[];
      for(const n of iwa){const d=await z.files[n].async('uint8array');size+=d.length;if(size>OUT)throw Error('This document is too large.');entries.push([n,d]);}
      text=modern(entries,ext==='key');
    }else{
      const x=find(/^([^/]+\/)?index\.(xml|apxl)(\.gz)?$/)[0];
      if(!x)throw Error('This is not an Apple '+app+' file.');
      let d=await z.files[x].async('uint8array');
      if(x.endsWith('.gz'))d=new Uint8Array(await new Response(new Blob([d]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
      text=legacy(utf.decode(d));
    }
    if(!text)throw Error('No text found in this '+app+' file.');
    return new Blob([text+'\n'],{type:'text/plain'});
  };
})();
