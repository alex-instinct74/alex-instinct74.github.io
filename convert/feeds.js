// News feeds, directory exports, SSH keys, Java keystores, map tiles, Steam files and Ruby gems, read on this device
(function(){
  const LIMIT=100*1024*1024;
  const bad=m=>{throw Error(m||'This file is damaged or not in the expected format.');};
  const out=(t,type)=>new Blob([t],{type});
  const json=o=>out(JSON.stringify(o,null,2)+'\n','application/json');
  const cell=v=>{v=String(v??'');if(/^[=+\-@\t\r]/.test(v))v="'"+v;return /[",\r\n]/.test(v)?'"'+v.replace(/"/g,'""')+'"':v;};
  const csv=rows=>out(rows.map(r=>r.map(cell).join(',')).join('\r\n')+'\r\n','text/csv');
  const hex=(b,sep='')=>[...b].map(x=>x.toString(16).padStart(2,'0')).join(sep);
  const b64=b=>{let s='';for(let i=0;i<b.length;i+=32768)s+=String.fromCharCode(...b.subarray(i,i+32768));return btoa(s);};
  const unb64=s=>{let r;try{r=atob(s);}catch{bad();}return Uint8Array.from(r,c=>c.charCodeAt(0));};
  async function xmlDoc(file){
    const u8=new Uint8Array(await file.arrayBuffer());
    const declared=new TextDecoder('latin1').decode(u8.subarray(0,200)).match(/<\?xml[^>]*encoding=["']([\w.-]+)["']/i)?.[1];
    let decoder;try{decoder=new TextDecoder(u8[0]===255&&u8[1]===254?'utf-16le':u8[0]===254&&u8[1]===255?'utf-16be':declared||'utf-8');}catch{decoder=new TextDecoder();}
    const doc=new DOMParser().parseFromString(decoder.decode(u8).replace(/^\s+/,''),'application/xml');
    if(doc.getElementsByTagName('parsererror').length)bad('This file is not well-formed XML.');return doc.documentElement;
  }
  const kids=(e,n)=>[...e.children].filter(c=>c.localName===n);
  const value=(e,...names)=>{for(const n of names){const [prefix,local]=n.includes(':')?n.split(':'):['',n];const k=[...e.children].find(c=>c.localName===local&&(c.prefix||'')===prefix);if(k)return k.textContent.trim();}return '';};
  async function feed(file,ext,target){
    const root=await xmlDoc(file);let meta,items;
    if(ext==='atom'){
      if(root.localName!=='feed')bad('This is not an Atom feed.');
      const link=e=>(kids(e,'link').find(l=>(l.getAttribute('rel')||'alternate')==='alternate'))?.getAttribute('href')||'';
      meta={title:value(root,'title'),link:link(root),updated:value(root,'updated')};
      items=kids(root,'entry').map(e=>({title:value(e,'title'),link:link(e),date:value(e,'published','updated'),author:kids(e,'author').map(a=>value(a,'name')).join('; '),categories:kids(e,'category').map(c=>c.getAttribute('term')||'').join('; '),id:value(e,'id'),summary:value(e,'summary'),content:value(e,'content')}));
    }else{
      const channel=root.localName==='rss'||root.localName==='RDF'?kids(root,'channel')[0]:null;if(!channel)bad('This is not an RSS feed.');
      meta={title:value(channel,'title'),link:value(channel,'link'),description:value(channel,'description')};
      items=[...kids(channel,'item'),...(root.localName==='RDF'?kids(root,'item'):[])].map(e=>({title:value(e,'title'),link:value(e,'link'),date:value(e,'pubDate','dc:date'),author:value(e,'author','dc:creator','itunes:author'),categories:kids(e,'category').map(c=>c.textContent.trim()).join('; '),id:value(e,'guid'),summary:value(e,'description'),content:value(e,'content:encoded'),enclosure:kids(e,'enclosure')[0]?.getAttribute('url')||''}));
    }
    if(target==='json')return json({...meta,items});
    if(!items.length)bad('This feed has no entries.');
    const cols=Object.keys(items[0]).filter(k=>items.some(i=>i[k]));
    return csv([cols,...items.map(i=>cols.map(c=>i[c]))]);
  }
  async function ldif(file,target){
    const lines=[];for(const l of (await file.text()).replace(/^\uFEFF/,'').split(/\r\n|\n|\r/)){if(l.startsWith(' ')&&lines.length&&lines[lines.length-1]!=='')lines[lines.length-1]+=l.slice(1);else lines.push(l);}
    const entries=[];let entry=null;
    for(const l of lines){
      if(l==='-')continue;if(l===''){entry=null;continue;}if(l.startsWith('#'))continue;
      const m=l.match(/^([A-Za-z0-9.;\-]+):(:|<)?[ ]*(.*)$/);if(!m)bad('This is not an LDIF file.');
      const [,name,mode,raw]=m;if(!entry&&name==='version')continue;
      let v=raw;if(mode===':'){const bytes=unb64(raw);try{v=new TextDecoder('utf-8',{fatal:true}).decode(bytes);}catch{v='base64:'+raw;}}else if(mode==='<')v='(external file, not read) '+raw;
      if(!entry){if(name.toLowerCase()!=='dn')bad('This is not an LDIF file.');entry=Object.create(null);entries.push(entry);}
      (entry[name]||(entry[name]=[])).push(v);
    }
    if(!entries.length)bad('No directory entries found.');
    if(target==='json')return json(entries);
    const cols=[...new Set(entries.flatMap(e=>Object.keys(e)))];
    return csv([cols,...entries.map(e=>cols.map(c=>(e[c]||[]).join('; ')))]);
  }
  async function sshKey(file){
    const keys=[];
    for(const line of (await file.text()).split(/\r?\n/)){
      if(!line.trim()||line.startsWith('#'))continue;
      const m=line.match(/(?:^|\s)((?:ssh-(?:rsa|dss|ed25519)|ecdsa-sha2-nistp\d+|sk-[a-z0-9@.\-]+)(?:-cert-v01@openssh\.com)?)\s+([A-Za-z0-9+\/]+=*)\s*(.*)$/);
      if(!m)bad('This is not an SSH public key.');
      const bytes=unb64(m[2]),v=new DataView(bytes.buffer);let p=0;
      const field=()=>{if(p+4>bytes.length)bad();const n=v.getUint32(p);p+=4;if(p+n>bytes.length)bad();const s=bytes.subarray(p,p+n);p+=n;return s;};
      if(new TextDecoder().decode(field())!==m[1])bad('This SSH public key is damaged.');
      const k={type:m[1],comment:m[3]};
      const bits=n=>{while(n.length&&!n[0])n=n.subarray(1);return n.length*8-(Math.clz32(n[0])-24);};
      if(m[1]==='ssh-rsa'){field();k.bits=bits(field());}else if(m[1]==='ssh-ed25519')k.bits=256;else if(m[1].startsWith('ecdsa'))k.bits=+m[1].match(/nistp(\d+)/)[1];else if(m[1]==='ssh-dss')k.bits=bits(field());
      k.fingerprintSha256='SHA256:'+b64(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))).replace(/=+$/,'');
      keys.push(k);
    }
    if(!keys.length)bad('This is not an SSH public key.');
    return json(keys.length===1?keys[0]:keys);
  }
  // Java KeyStore: certificates are stored in the clear; private keys stay encrypted and are never written out
  async function jks(file,target){
    const u8=new Uint8Array(await file.arrayBuffer()),v=new DataView(u8.buffer);let p=0;
    const at=n=>{if(n<0||p+n>u8.length)bad();const o=p;p+=n;return o;};
    const u32=()=>v.getUint32(at(4)),str=()=>{const n=v.getUint16(at(2)),o=at(n);return new TextDecoder().decode(u8.subarray(o,o+n));},blob=()=>{const n=u32(),o=at(n);return u8.subarray(o,o+n);};
    const magic=u32();
    if(magic!==0xfeedfeed&&magic!==0xcececece)bad('This is not a Java keystore (.jks). Newer PKCS #12 keystores are not read here.');
    const version=u32(),count=u32();if(version!==1&&version!==2||count>10000)bad();
    const cert=()=>{if(version===2)str();return blob();};
    const entries=[];
    for(let i=0;i<count;i++){
      const tag=u32(),alias=str(),created=new Date(Number(v.getBigUint64(at(8)))).toISOString();
      if(tag===1){blob();const n=u32();if(n>100)bad();entries.push({alias,type:'private key',created,certificates:Array.from({length:n},cert)});}
      else if(tag===2)entries.push({alias,type:'trusted certificate',created,certificates:[cert()]});
      else bad(tag===3?'This keystore holds secret keys, which this converter cannot read.':undefined);
    }
    at(20);if(p!==u8.length)bad();
    if(target==='json')return json({entries:await Promise.all(entries.map(async e=>({alias:e.alias,type:e.type,created:e.created,certificateSha256:await Promise.all(e.certificates.map(async c=>hex(new Uint8Array(await crypto.subtle.digest('SHA-256',c)))))})))});
    const pem=entries.flatMap(e=>e.certificates.map((c,i)=>'# '+e.alias.replace(/[\r\n]/g,' ')+(e.certificates.length>1?' ('+(i+1)+')':'')+'\n-----BEGIN CERTIFICATE-----\n'+b64(c).match(/.{1,64}/g).join('\n')+'\n-----END CERTIFICATE-----\n'));
    if(!pem.length)bad('This keystore holds no certificates.');
    return out(pem.join(''),'application/x-pem-file');
  }
  async function mbtiles(file,SQL){
    const u8=new Uint8Array(await file.arrayBuffer());
    if(new TextDecoder().decode(u8.subarray(0,15))!=='SQLite format 3')bad('This is not an MBTiles map file.');
    const db=new SQL.Database(u8);
    try{
      let meta,query;try{meta=db.exec('select name,value from metadata')[0]?.values||[];query=db.prepare('select zoom_level,tile_column,tile_row,tile_data from tiles');}catch{bad('This database has no map tiles table.');}
      const info=Object.fromEntries(meta),zip=new window.JSZip();let count=0,total=0;
      while(query.step()){
        const [z,x,y,data]=query.get();if(!(data instanceof Uint8Array)||!Number.isInteger(z)||z<0||z>30||!Number.isInteger(x)||!Number.isInteger(y))bad();
        if(++count>50000||(total+=data.length)>3*LIMIT)bad('This map has too many tiles to unpack here.');
        const type=data[0]===137?'png':data[0]===255&&data[1]===216?'jpg':data[0]===82&&data[1]===73?'webp':data[0]===31&&data[1]===139?'pbf.gz':'pbf';
        // MBTiles counts rows from the bottom; web map folders count from the top
        zip.file(z+'/'+x+'/'+(2**z-1-y)+'.'+type,data.slice(),{createFolders:false});
      }
      query.free();if(!count)bad('This map file has no tiles.');
      zip.file('metadata.json',JSON.stringify(info,null,2)+'\n');
      return zip.generateAsync({type:'blob',compression:'DEFLATE'});
    }finally{db.close();}
  }
  async function vdf(file){
    const u8=new Uint8Array(await file.arrayBuffer());
    const s=new TextDecoder(u8[0]===255&&u8[1]===254?'utf-16le':'utf-8').decode(u8);let p=0,depth=0;
    const token=()=>{
      for(;;){while(p<s.length&&/[\s\uFEFF]/.test(s[p]))p++;if(s.startsWith('//',p)){while(p<s.length&&s[p]!=='\n')p++;continue;}if(s[p]==='['&&/^\[\s*!?\$/.test(s.slice(p,p+8))){while(p<s.length&&s[p]!==']')p++;p++;continue;}break;} // [$WIN32]-style conditions are ignored
      if(p>=s.length)return null;const c=s[p];
      if(c==='{'||c==='}'){p++;return {brace:c};}
      let t='';if(c==='"'){for(p++;;p++){if(p>=s.length)bad('This VDF file ends early.');if(s[p]==='"'){p++;break;}if(s[p]==='\\'&&p+1<s.length){const n=s[++p];t+=n==='n'?'\n':n==='t'?'\t':n==='"'||n==='\\'?n:'\\'+n;}else t+=s[p];}}
      else if(c==='['){while(p<s.length&&s[p]!==']'&&s[p]!=='\n')t+=s[p++];if(s[p]===']')t+=s[p++];} // unquoted vectors in .vmt files
      else{while(p<s.length&&!/[\s{}"]/.test(s[p]))t+=s[p++];}
      return {text:t};
    };
    function block(){
      if(++depth>100)bad();const o=Object.create(null),repeated=new Set();
      for(;;){
        const k=token();if(!k){if(depth>1)bad('This VDF file ends early.');break;}
        if(k.brace==='}'){if(depth===1)bad('This is not a Valve VDF text file.');break;}
        if(k.brace)bad('This is not a Valve VDF text file.');
        const n=token();if(!n)bad('This VDF file ends early.');
        let value;if(n.brace==='{')value=block();else if(n.brace)bad('This is not a Valve VDF text file.');else value=n.text;
        const name=k.text;if(!(name in o))o[name]=value;else{if(!repeated.has(name)){o[name]=[o[name]];repeated.add(name);}o[name].push(value);}
      }
      depth--;return o;
    }
    if(s.includes('\0'))bad('This is a binary VDF file, which is not supported.');
    const root=block();if(!Object.keys(root).length)bad('This is not a Valve VDF text file.');return json(root);
  }
  function untar(u8){
    const files=[],text=(o,n)=>{const s=u8.subarray(o,o+n),e=s.indexOf(0);return new TextDecoder().decode(e<0?s:s.subarray(0,e));};let longName=null;
    for(let p=0;p+512<=u8.length;){
      if(!u8[p])break;
      if(text(p+257,5)!=='ustar')bad();
      const size=parseInt(text(p+124,12).trim()||'0',8),type=String.fromCharCode(u8[p+156]||48),prefix=text(p+345,155);if(!(size>=0)||p+512+size>u8.length)bad('This package is damaged or cut off.');
      const data=u8.subarray(p+512,p+512+size);
      if(type==='L')longName=new TextDecoder().decode(data).replace(/\0.*$/s,'');
      else if(type==='x'){const m=new TextDecoder().decode(data).match(/\d+ path=([^\n]*)\n/);if(m)longName=m[1];}
      else if(type!=='g'){if(type==='0'||type==='7')files.push({name:longName||(prefix?prefix+'/':'')+text(p,100),data});longName=null;}
      p+=512+Math.ceil(size/512)*512;
    }
    return files;
  }
  async function gunzip(bytes){
    let size=0;const parts=[];
    try{const r=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip')).getReader();for(;;){const {done,value}=await r.read();if(done)break;if((size+=value.length)>3*LIMIT)break;parts.push(value);}}catch{bad('This package is damaged or cut off.');}
    if(size>3*LIMIT)bad('This package is too large to unpack here.');
    return new Uint8Array(await new Blob(parts).arrayBuffer());
  }
  async function gem(file){
    const outer=untar(new Uint8Array(await file.arrayBuffer())),data=outer.find(f=>f.name==='data.tar.gz'),meta=outer.find(f=>f.name==='metadata.gz');
    if(!data||!meta)bad('This is not a Ruby gem.');
    const zip=new window.JSZip();
    for(const f of untar(await gunzip(data.data))){const name=f.name.split('/').filter(x=>x&&x!=='.'&&x!=='..').join('/');if(name)zip.file('files/'+name,f.data);}
    zip.file('metadata.yaml',await gunzip(meta.data));
    return zip.generateAsync({type:'blob',compression:'DEFLATE'});
  }
  // e-book package (.opf, also written by Calibre next to each book) and table of contents (.ncx)
  async function opf(file,target){
    const root=await xmlDoc(file),meta=root.localName==='package'&&kids(root,'metadata')[0];if(!meta)bad('This is not an e-book .opf file.');
    const all=[...meta.getElementsByTagName('*')],book={};
    const add=(k,v)=>{if(v)(book[k]||(book[k]=[])).push(v);};
    for(const e of all){
      if(e.namespaceURI==='http://purl.org/dc/elements/1.1/'){
        const scheme=[...e.attributes].find(a=>a.localName==='scheme')?.value;
        add(e.localName,(e.localName==='identifier'&&scheme?scheme+': ':'')+e.textContent.trim());
      }else if(e.localName==='meta'){
        const name=e.getAttribute('name');
        if(name?.startsWith('calibre:')&&!name.includes('user_metadata'))add(name.slice(8),e.getAttribute('content'));
      }
    }
    if(!Object.keys(book).length)bad('This .opf file has no book details.');
    const manifest=kids(root,'manifest')[0],items=manifest?kids(manifest,'item'):[];
    if(target==='json')return json({metadata:book,files:items.map(i=>({path:i.getAttribute('href'),type:i.getAttribute('media-type')})),readingOrder:kids(kids(root,'spine')[0]||root,'itemref').map(r=>items.find(i=>i.getAttribute('id')===r.getAttribute('idref'))?.getAttribute('href')).filter(Boolean)});
    const cols=Object.keys(book);
    return csv([cols,cols.map(c=>book[c].join('; '))]);
  }
  async function ncx(file,target){
    const root=await xmlDoc(file),map=root.localName==='ncx'&&kids(root,'navMap')[0];if(!map)bad('This is not a table of contents (.ncx) file.');
    const label=e=>{const l=kids(e,'navLabel')[0]||e;return (kids(l,'text')[0]?.textContent||'').replace(/\s+/g,' ').trim();};
    const walk=(e,d)=>{if(d>100)bad();return kids(e,'navPoint').map(p=>({title:label(p),target:kids(p,'content')[0]?.getAttribute('src')||'',children:walk(p,d+1)}));};
    const toc=walk(map,0),title=kids(root,'docTitle')[0]?.textContent.trim()||'Contents';
    if(!toc.length)bad('This table of contents is empty.');
    if(target==='json')return json({title,entries:toc});
    const safe=s=>s.replace(/[\\`*_\[\]<>#]/g,'\\$&');
    const lines=(list,d)=>list.flatMap(n=>['  '.repeat(d)+'- '+safe(n.title),...lines(n.children,d+1)]);
    return out('# '+safe(title.replace(/\s+/g,' '))+'\n\n'+lines(toc,0).join('\n')+'\n','text/markdown');
  }
  window.ConvertFeeds=async function(file,ext,target,SQL){
    if(file.size>LIMIT)throw Error('These files are limited to 100 MB.');
    try{
      if(ext==='rss'||ext==='atom')return await feed(file,ext,target);
      if(ext==='ldif')return await ldif(file,target);
      if(ext==='pub')return await sshKey(file);
      if(ext==='jks')return await jks(file,target);
      if(ext==='mbtiles')return await mbtiles(file,SQL);
      if(ext==='vdf'||ext==='acf'||ext==='vmt')return await vdf(file);
      if(ext==='opf')return await opf(file,target);
      if(ext==='ncx')return await ncx(file,target);
      return await gem(file);
    }catch(e){if(e instanceof TypeError||e instanceof RangeError)bad();throw e;}
  };
})();
