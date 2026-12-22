(()=>{
  'use strict';
  const LIMIT=4096;
  const invalid=()=>Error('This file does not contain a supported color palette.');
  const byte=n=>Number.isInteger(n)&&n>=0&&n<=255;
  const hex=v=>'#'+v.map(x=>x.toString(16).padStart(2,'0')).join('');
  const color=(rgb,name)=>({name:name||null,model:'RGB',channels:rgb,rgb,hex:hex(rgb)});
  function text(b){try{return new TextDecoder('utf-8',{fatal:true}).decode(b);}catch{throw Error('Only UTF-8 palette text is supported.');}}
  function triplet(line){
    const m=line.match(/^\s*(\d{1,3})[ \t]+(\d{1,3})[ \t]+(\d{1,3})(?:[ \t]+(.*))?$/);
    if(!m)throw Error('The palette contains an invalid RGB row.');
    const rgb=m.slice(1,4).map(Number);if(!rgb.every(byte))throw Error('Palette channel values must be between 0 and 255.');return [rgb,m[4]?.trim()];
  }
  function gimp(b){
    const lines=text(b).split(/\r\n?|\n/);if(lines.shift()?.trim()!=='GIMP Palette')throw invalid();
    let name=null;const colors=[];
    for(const line of lines){
      const s=line.trim();if(!s)continue;
      if(s.startsWith('#')){if(name===null)name=s.match(/^#\s*Palette Name:\s*(.+)$/i)?.[1]||null;continue;}
      const k=s.match(/^(Name|Columns):\s*(.*)$/);if(k){if(k[1]==='Name')name=k[2]||null;continue;}
      colors.push(color(...triplet(s)));if(colors.length>LIMIT)throw Error('Palettes are limited to 4,096 colors.');
    }
    return {format:'gimp-gpl',name,colors};
  }
  function pal(b){
    const magic=String.fromCharCode(...b.subarray(0,4));
    if(magic==='RIFF'){
      if(b.length<24||String.fromCharCode(...b.subarray(8,12))!=='PAL ')throw invalid();
      const d=new DataView(b.buffer,b.byteOffset,b.byteLength), end=d.getUint32(4,true)+8;
      if(end!==b.length)throw invalid();
      let colors=null;
      for(let p=12;p<end;){
        if(p+8>end)throw invalid();const tag=d.getUint32(p),size=d.getUint32(p+4,true),start=p+8;
        if(start+size+(size&1)>end)throw invalid();
        if(tag===0x64617461){
          if(colors||size<4||d.getUint16(start,true)!==0x300)throw invalid();
          const n=d.getUint16(start+2,true);if(!n||n>LIMIT||size!==4+4*n)throw invalid();
          colors=Array.from({length:n},(_,i)=>color(Array.from(b.subarray(start+4+4*i,start+7+4*i))));
        }
        p=start+size+(size&1);
      }
      if(!colors)throw invalid();return {format:'riff-pal',name:null,colors};
    }
    const lines=text(b).split(/\r\n?|\n/).map(s=>s.trim()).filter(Boolean);
    if(lines.shift()!=='JASC-PAL'||lines.shift()!=='0100')throw invalid();
    const count=lines.shift(),n=Number(count);
    if(!/^\d{1,4}$/.test(count)||n<1||n>LIMIT||lines.length!==n)throw invalid();
    const colors=lines.map(s=>{const [rgb,extra]=triplet(s);if(extra)throw invalid();return color(rgb);});
    return {format:'jasc-pal',name:null,colors};
  }
  function ase(b){
    const d=new DataView(b.buffer,b.byteOffset,b.byteLength);
    if(b.length<12||d.getUint32(0)!==0x41534546||d.getUint16(4)!==1||d.getUint16(6)!==0)throw invalid();
    const n=d.getUint32(8);if(!n||n>8000)throw invalid();
    const colors=[],groups=[], counts={RGB:3,GRAY:1,CMYK:4,LAB:3};let cursor=12;
    function name(at,end){
      if(at+2>end)throw invalid();const len=d.getUint16(at),next=at+2+2*len;
      if(!len||len>1024||next>end||d.getUint16(next-2)!==0)throw invalid();
      let text;try{text=new TextDecoder('utf-16be',{fatal:true}).decode(b.subarray(at+2,next-2));}catch{throw invalid();}
      return [text,next];
    }
    for(let j=0;j<n;j++){
      if(cursor+6>b.length)throw invalid();const type=d.getUint16(cursor),size=d.getUint32(cursor+2),start=cursor+6,end=start+size;
      if(end>b.length)throw invalid();cursor=end;
      if(type===0xc001){const [s,p]=name(start,end);if(p!==end||groups.length>=20)throw invalid();groups.push(s);continue;}
      if(type===0xc002){if(!groups.length||start!==end)throw invalid();groups.pop();continue;}
      if(type!==1)continue;
      const [s,p]=name(start,end);if(p+4>end)throw invalid();
      const model=String.fromCharCode(...b.subarray(p,p+4)).trim().toUpperCase(),k=counts[model];
      if(!Number.isInteger(k)||p+4+k*4+2!==end)throw Error('This ASE file uses an unsupported color model.');
      const channels=Array.from({length:k},(_,i)=>d.getFloat32(p+4+i*4)),kind=d.getUint16(end-2);
      if(channels.some(x=>!Number.isFinite(x))||kind>2)throw invalid();
      const representable=(model==='RGB'||model==='GRAY')&&channels.every(x=>x>=0&&x<=1);
      const rgb=representable?(model==='RGB'?channels:[channels[0],channels[0],channels[0]]).map(x=>Math.round(255*x)):null;
      colors.push({name:s,group:groups.slice(),model,channels,kind:['global','spot','normal'][kind],rgb,hex:rgb?hex(rgb):null});
      if(colors.length>LIMIT)throw Error('Palettes are limited to 4,096 colors.');
    }
    if(cursor!==b.length||groups.length)throw invalid();
    return {format:'adobe-ase',name:null,colors};
  }
  function aco(b){
    const d=new DataView(b.buffer,b.byteOffset,b.byteLength), sources=[];
    const model={0:'RGB',1:'HSB',2:'CMYK',7:'LAB',8:'GRAY',9:'WIDE CMYK'};
    let i=0,latest;
    function section(){
      if(i+4>b.length)throw invalid();
      const v=d.getUint16(i),n=d.getUint16(i+2);i+=4;
      if((v!==1&&v!==2)||!n||n>LIMIT||i+n*10>b.length)throw invalid();
      const colors=[];
      for(let k=0;k<n;k++){
        if(i+10>b.length)throw invalid();
        const code=d.getUint16(i), channels=[1,2,3,4].map(j=>d.getUint16(i+2*j));i+=10;
        let name=null;
        if(v===2){
          if(i+4>b.length)throw invalid();
          const n=d.getUint32(i);i+=4;
          if(n>1024||i+n*2>b.length||(n&&d.getUint16(i+2*n-2)!==0))throw invalid();
          if(n)try{name=new TextDecoder('utf-16be',{fatal:true}).decode(b.subarray(i,i+2*n-2))||null;}catch{throw invalid();}
          i+=n*2;
        }
        const rgb=code===0?channels.slice(0,3).map(x=>Math.round(x/257)):null;
        colors.push({name,model:model[code]||'OTHER',colorSpace:code,channels,rgb,hex:rgb?hex(rgb):null});
      }
      sources.push(v);return colors;
    }
    latest=section();
    if(i!==b.length){
      if(sources[0]!==1||i+4>b.length||d.getUint16(i)!==2)throw invalid();
      const v2=section();
      if(v2.length!==latest.length||i!==b.length||v2.some((c,j)=>c.colorSpace!==latest[j].colorSpace||c.channels.some((x,k)=>x!==latest[j].channels[k])))throw Error('ACO swatch sections disagree.');
      latest=v2;
    }
    return {format:'adobe-aco',name:null,versions:sources,channelEncoding:'stored unsigned 16-bit words',colors:latest};
  }
  function act(b){
    if(b.length!==768&&b.length!==772)throw invalid();
    const d=new DataView(b.buffer,b.byteOffset,b.byteLength),n=b.length===772?d.getUint16(768):256,index=b.length===772?d.getUint16(770):65535;
    if(n<1||n>256||(index!==65535&&index>=n))throw invalid();
    const colors=Array.from({length:n},(_,i)=>({...color(Array.from(b.subarray(i*3,i*3+3))),transparent:i===index}));
    return {format:'adobe-act',name:null,transparentIndex:index===65535?null:index,colors};
  }
  function documentXml(b){
    let s=text(b);if(/<!DOCTYPE|<!ENTITY/i.test(s))throw Error('Custom XML palette definitions are unsupported.');
    const d=new DOMParser().parseFromString(s,'application/xml');if(d.querySelector('parsererror'))throw invalid();return d.documentElement;
  }
  function soc(b){
    const root=documentXml(b);
    const pairs={'http://openoffice.org/2000/office':'http://openoffice.org/2000/drawing','urn:oasis:names:tc:opendocument:xmlns:office:1.0':'urn:oasis:names:tc:opendocument:xmlns:drawing:1.0'};
    const draw=pairs[root?.namespaceURI];
    if(root?.localName!=='color-table'||!draw)throw invalid();
    const colors=[];
    for(const item of root.children){
      if(item.localName!=='color'||item.namespaceURI!==draw)continue;
      const h=item.getAttributeNS(draw,'color'),name=item.getAttributeNS(draw,'name');
      if(!/^#[0-9a-f]{6}$/i.test(h||''))throw invalid();
      const rgb=[1,3,5].map(p=>parseInt(h.slice(p,p+2),16));colors.push(color(rgb,name));
      if(colors.length>LIMIT)throw Error('Palettes are limited to 4,096 colors.');
    }
    return {format:'libreoffice-soc',name:null,colors};
  }
  async function zipEntry(zip,name,max){
    const f=zip.file(name),size=f?._data?.uncompressedSize;
    if(!f||f.unsafeOriginalName!==name||!Number.isInteger(size)||size<1||size>max)throw Error('The palette package is missing a required file or its entry is too large.');
    return new Promise((ok,no)=>{
      const out=new Uint8Array(size),stream=f.internalStream('uint8array');let used=0;
      stream.on('data',chunk=>{if(chunk.length>size-used){stream.pause();no(invalid());return;}out.set(chunk,used);used+=chunk.length;});
      stream.on('error',()=>no(invalid()));stream.on('end',()=>used===size?ok(out):no(invalid()));stream.resume();
    });
  }
  const PROFILE='sRGB-elle-V2-srgbtrc.icc', PROFILE_HASH='5991c8d8fcb628dad5d052d9341df8a32bd3c7a794c913a8ede8eae4b34b4545';
  const CHANS={sRGB:['r','g','b'],RGB:['r','g','b'],Gray:['g'],XYZ:['x','y','z'],CMYK:['c','m','y','k'],Lab:['L','a','b'],YCbCr:['Y','Cb','Cr']};
  function field(n,k){const v=n.getAttribute(k);if(v===null||!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(v)||!Number.isFinite(Number(v)))throw invalid();return Number(v);}
  function grid(n,k){if(!n?.hasAttribute(k))return null;const v=n.getAttribute(k);if(!/^\d{1,6}$/.test(v))throw invalid();return Number(v);}
  async function kpl(b){
    if([0x50,0x4b,3,4].some((x,i)=>b[i]!==x))throw invalid();
    let zip;try{zip=await window.JSZip.loadAsync(b);}catch{throw invalid();}
    const mime=text(await zipEntry(zip,'mimetype',80)).trim();
    if(mime!=='application/x-krita-palette'&&mime!=='krita/x-colorset')throw invalid();
    const root=documentXml(await zipEntry(zip,'colorset.xml',2*1024*1024));
    if(root?.namespaceURI||!/^colorset$/i.test(root.localName)||!['1.0','2.0'].includes(root.getAttribute('version')))throw invalid();
    const known=zip.file(PROFILE)?Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await zipEntry(zip,PROFILE,100000))),v=>v.toString(16).padStart(2,'0')).join('')===PROFILE_HASH:false;
    const colors=[];
    function read(entry, group){
      const kids=Array.from(entry.children).filter(x=>!x.namespaceURI), p=kids.find(x=>x.localName==='Position');
      const mods=kids.filter(x=>Object.hasOwn(CHANS,x.localName));
      if(mods.length!==1)throw Error('This Krita palette uses an unsupported color model.');
      const c=mods[0],m=c.localName,values=CHANS[m].map(k=>field(c,k)),profile=c.getAttribute('space')||null;
      const rgb=(m==='sRGB'||(m==='RGB'&&profile===PROFILE&&known))&&values.every(x=>x>=0&&x<=1)?values.map(x=>Math.round(255*x)):null;
      const alpha=c.hasAttribute('alpha')?field(c,'alpha'):1;if(alpha<0||alpha>1)throw invalid();
      colors.push({name:entry.getAttribute('name')||null,id:entry.getAttribute('id')||null,group,position:{row:grid(p,'row'),column:grid(p,'column')},bitdepth:entry.getAttribute('bitdepth')||null,spot:entry.getAttribute('spot')==='true',model:m,profile,channels:values,alpha,rgb,hex:rgb?hex(rgb):null});
      if(colors.length>LIMIT)throw Error('Palettes are limited to 4,096 colors.');
    }
    for(const item of root.children){
      if(item.namespaceURI)continue;
      if(item.localName==='ColorSetEntry')read(item,null);
      else if(item.localName==='Group')for(const e of item.children)if(!e.namespaceURI&&e.localName==='ColorSetEntry')read(e,item.getAttribute('name')||null);
    }
    return {format:'krita-kpl',name:root.getAttribute('name')||null,columns:grid(root,'columns'),rows:grid(root,'rows'),colors};
  }
  const DC='http://purl.org/dc/elements/1.1/', XML='http://www.w3.org/XML/1998/namespace';
  const first=(n,k,u=null)=>Array.from(n?.children||[]).find(x=>x.localName===k&&x.namespaceURI===u);
  const named=(n,k)=>{
    const xs=Array.from(first(n,'metadata')?.children||[]).filter(x=>x.namespaceURI===DC&&x.localName===k);
    return (xs.find(x=>!x.hasAttributeNS(XML,'lang'))||xs[0])?.textContent.trim()||null;
  };
  const dnum=/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i;
  function list(s,cap){
    const text=String(s||'').trim();if(!text)return [];
    const vals=text.split(/\s+/);if(vals.length>cap||vals.some(x=>!dnum.test(x)||!Number.isFinite(Number(x))))throw invalid();
    return vals.map(Number);
  }
  async function sbz(b){
    if([0x50,0x4b,3,4].some((x,i)=>b[i]!==x))throw invalid();
    let zip;try{zip=await window.JSZip.loadAsync(b);}catch{throw invalid();}
    const root=documentXml(await zipEntry(zip,'swatchbook.xml',2*1024*1024));
    if(root?.namespaceURI||root.localName!=='SwatchBook'||!/^\d\.\d{1,2}$/.test(root.getAttribute('version')||''))throw invalid();
    const materials=first(root,'materials'), book=first(root,'book');
    if(!materials||!book)throw Error('This SwatchBooker file has no material library or swatch list.');
    const byId=new Map(), result=[], omitted=[];
    for(const n of materials.children){
      if(n.namespaceURI)continue;
      const id=named(n,'identifier');if(!id)continue;
      if(byId.has(id))throw Error('Duplicate SwatchBooker material identifier.');
      byId.set(id,n);if(byId.size>LIMIT)throw Error('Palettes are limited to 4,096 materials.');
    }
    function walk(ctx,group){
      if(group.length>32)throw Error('SwatchBooker groups are too deeply nested.');
      for(const n of ctx.children){
        if(n.namespaceURI)continue;
        if(n.localName==='group'){walk(n,[...group,named(n,'title')]);continue;}
        if(n.localName!=='swatch')continue;
        const id=n.getAttribute('material'), material=byId.get(id);
        if(!material||material.localName!=='color')omitted.push({id,group,reason:material?'not a color material':'unknown material id'});
        else {
          const variants=Array.from(material.children).filter(x=>x.localName==='values'&&!x.namespaceURI).map(x=>({model:x.getAttribute('model'),profile:x.getAttribute('space')||null,channels:list(x.textContent,32)}));
          if(variants.some(c=>!c.model||!c.channels.length)||!variants.length)throw Error('A SwatchBooker color has missing component data.');
          result.push({id,name:named(material,'title'),group,usage:material.getAttribute('usage')||null,values:variants});
        }
        if(result.length+omitted.length>LIMIT)throw Error('Palettes are limited to 4,096 swatches.');
      }
    }
    walk(book,[]);
    if(!result.length)throw Error('No color swatches were found in this SwatchBooker file.');
    return {format:'swatchbooker-sbz',version:root.getAttribute('version'),name:named(root,'title'),colors:result,omitted};
  }
  const CXF='http://colorexchangeformat.com/CxF3-core';
  const children=(node,kind)=>Array.from(node?.children||[]).filter(n=>n.namespaceURI===CXF&&(!kind||n.localName===kind));
  function cxf(b){
    const root=documentXml(b);if(root?.namespaceURI!==CXF||root.localName!=='CxF')throw Error('Not a supported CxF3 core XML color exchange file.');
    const resources=first(root,'Resources',CXF),objects=[],specifications=[];
    let count=0;
    function block(n,depth=0){
      if(depth>32||++count>25000)throw Error('CxF3 color metadata is too large or deeply nested.');
      const attrs=Object.fromEntries(Array.from(n.attributes).filter(a=>!a.namespaceURI).map(a=>[a.name,a.value]));
      const items=children(n);const v={kind:n.localName};
      if(Object.keys(attrs).length)v.attributes=attrs;
      if(items.length)v.children=items.map(k=>block(k,depth+1));
      else {
        const s=Array.from(n.childNodes).filter(x=>x.nodeType===3||x.nodeType===4).map(x=>x.textContent).join('').trim();if(s)v.text=s;
        if(/^(?:Reflectance|Transmittance|Emission)Spectrum$/.test(n.localName)&&s)v.samples=list(s,8192);
      }
      return v;
    }
    const info=first(root,'FileInformation',CXF);
    for(const coll of children(resources,'ObjectCollection'))for(const n of children(coll,'Object')){
      const extract=k=>children(n,k).flatMap(x=>children(x).map(v=>block(v)));
      const meta=k=>first(n,k,CXF)?.textContent.trim()||null;
      objects.push({id:n.getAttribute('Id'),name:n.getAttribute('Name'),objectType:n.getAttribute('ObjectType'),creationDate:meta('CreationDate'),comment:meta('Comment'),colorValues:extract('ColorValues'),deviceColorValues:extract('DeviceColorValues')});
      if(objects.length>LIMIT)throw Error('CxF3 exports are limited to 4,096 objects.');
    }
    for(const coll of children(resources,'ColorSpecificationCollection'))for(const n of children(coll,'ColorSpecification'))specifications.push(block(n));
    if(!objects.some(x=>x.colorValues.length||x.deviceColorValues.length))throw Error('No CxF3 core color measurements were found.');
    return {format:'cxf3-core',fileInformation:info?block(info):null,specifications,objects};
  }
  function acb(b){
    const d=new DataView(b.buffer,b.byteOffset,b.byteLength);
    if(b.length<4||d.getUint32(0)!==0x38424342) return autocadACB(b);
    let p=4;
    const need=n=>{if(n>b.length-p)throw Error('The Adobe ACB color book is truncated.');};
    const u16=()=>{need(2);const n=d.getUint16(p);p+=2;return n;};
    const bytes=n=>{need(n);const a=b.subarray(p,p+n);p+=n;return a;};
    const unicode=new TextDecoder('utf-16be',{fatal:true,ignoreBOM:true});
    const wide=()=>{need(4);const n=d.getUint32(p);p+=4;if(n>65535)throw Error('An ACB color book string is too long.');
      try{return unicode.decode(bytes(n*2));}catch(e){if(e instanceof TypeError)throw Error('An ACB color book string has invalid UTF-16.');throw e;}};
    const ascii=n=>String.fromCharCode(...bytes(n));
    const display=t=>t.replace(/^\$\$\$\/[^=]*=/,'').replace(/\^R/g,'®').replace(/\^C/g,'©');
    const version=u16();if(version!==1)throw Error('Only Adobe ACB color book version 1 is supported.');
    const bookId=u16(),rawTitle=wide(),prefix=wide(),suffix=wide(),description=wide(),declared=u16(),pageSize=u16(),pageOffset=u16(),space=u16();
    if(!declared||declared>LIMIT)throw Error('ACB color books must contain 1 to 4,096 records.');
    const model=space===0?'RGB':space===2?'CMYK':space===7?'LAB':null;
    if(!model)throw Error('Adobe ACB uses an unsupported color space.');
    const count=model==='CMYK'?4:3,colors=[],padding=[];
    const pre=display(prefix),post=display(suffix);
    for(let i=0;i<declared;i++){
      const label=wide(),code=ascii(6),stored=Array.from(bytes(count));
      const fallback=code.replace(/\u0000/g,'').trim();
      if(!label&&!fallback){padding.push(i+1);continue;}
      const channels=model==='CMYK'?stored.map(x=>(255-x)*100/255):model==='LAB'?[stored[0]*100/255,stored[1]-128,stored[2]-128]:stored.slice();
      const rgb=model==='RGB'?stored.slice():null;
      colors.push({record:i+1,name:label?pre+display(label)+post:fallback,label,code,model,stored,channels,rgb,hex:rgb?hex(rgb):null});
    }
    let kind=null;
    if(p!==b.length){
      if(b.length-p!==8)throw Error('Unexpected data after the Adobe ACB color records.');
      const trailer=ascii(8);if(trailer!=='spflspot'&&trailer!=='spflproc')throw Error('Unrecognized Adobe ACB color book footer.');
      kind=trailer==='spflspot'?'spot':'process';
    }
    return {format:'adobe-acb',version,bookId,name:display(rawTitle)||null,description:display(description)||null,prefix:pre,suffix:post,kind,model,colorSpace:space,pageSize,pageOffset,recordCount:declared,padding,colors};
  }
  function autocadACB(b){
    const s=text(b);
    if(/<!DOCTYPE|<!ENTITY/i.test(s))throw Error('AutoCAD ACB cannot contain document or entity declarations.');
    const doc=new DOMParser().parseFromString(s,'application/xml'),root=doc.documentElement;
    if(root?.localName!=='colorBook'||root.namespaceURI||doc.getElementsByTagNameNS('*','parsererror').length)throw Error('Expected an Adobe or AutoCAD ACB color book.');
    const list=(e,key)=>Array.from(e.children).filter(c=>c.localName===key&&!c.namespaceURI);
    function one(e,key,required){const hits=list(e,key);if(hits.length>1||required&&!hits.length)throw Error('Invalid '+key+' in the AutoCAD ACB color book.');return hits[0];}
    function value(e){if(e.children.length)throw invalid();return e.textContent;}
    function rgb8(parent){
      const rgb=one(parent,'RGB8',false);if(!rgb)throw Error('AutoCAD ACB only supports plain RGB8 colors.');
      return ['red','green','blue'].map(key=>{const s=value(one(rgb,key,true)).trim(),v=Number(s);if(!/^\d{1,3}$/.test(s)||!byte(v))throw invalid();return v;});
    }
    const name=value(one(root,'bookName',true)),pages=[],colors=[];
    for(const page of list(root,'colorPage')){
      if(pages.length>=LIMIT)throw Error('ACB color books are limited to 4,096 pages.');
      const preview=one(page,'pageColor',false),first=colors.length;
      for(const entry of list(page,'colorEntry')){
        if(colors.length>=LIMIT)throw Error('Palettes are limited to 4,096 colors.');
        const name=value(one(entry,'colorName',true));if(!name.trim())throw invalid();
        colors.push({...color(rgb8(entry),name),page:pages.length+1});
      }
      pages.push({page:pages.length+1,preview:preview?rgb8(preview):null,swatches:colors.length-first});
    }
    return {format:'autocad-acb',name,pages,colors};
  }
  function hsbrgb([h,s,v]){
    const i=Math.floor(h*6), f=h*6-i, p=v*(1-s), q=v*(1-f*s), t=v*(1-(1-f)*s);
    return [[v,t,p],[q,v,p],[p,v,t],[p,q,v],[t,p,v],[v,p,q]][i%6];
  }
  function p3tosrgb(rgb){
    const [r,g,b]=rgb.map(x=>x<=0.04045?x/12.92:((x+0.055)/1.055)**2.4);
    return [1.2249401762805598*r-0.2249401762805598*g,-0.0420569547096882*r+1.0420569547096882*g,-0.0196375545903344*r-0.0786360455506318*g+1.0982736001409662*b].map(x=>{
      const u=Math.max(0,Math.min(1,x));return u<=0.0031308?12.92*u:1.055*u**(1/2.4)-0.055;
    });
  }
  async function procreate(b,target){
    if(b.length<4||b[0]!==0x50||b[1]!==0x4b||b[2]!==3||b[3]!==4)throw Error('Expected a Procreate .swatches ZIP file.');
    let zip;try{zip=await window.JSZip.loadAsync(b);}catch{throw Error('Invalid Procreate .swatches ZIP file.');}
    const raw=await zipEntry(zip,'Swatches.json',1024*1024);
    let source;try{source=JSON.parse(text(raw));}catch{throw Error('Invalid Procreate Swatches.json.');}
    const input=Array.isArray(source)?source:[source], palettes=[];
    if(!input.length||input.length>32)throw Error('Supports up to 32 Procreate palettes per file.');
    const isObject=o=>o&&typeof o==='object'&&!Array.isArray(o), unit=x=>typeof x==='number'&&Number.isFinite(x)&&x>=0&&x<=1;
    let colorCount=0;
    for(const a of input){
      if(!isObject(a)||typeof a.name!=='string'||!Array.isArray(a.swatches)||a.swatches.length>30)throw Error('Expected a named Procreate palette with up to 30 swatch slots.');
      const swatches=a.swatches.map((s,i)=>{
        if(s===null)return null;
        if(!isObject(s)||![s.hue,s.saturation,s.brightness,s.alpha??1].every(unit)||s.colorSpace!=null&&!Number.isSafeInteger(s.colorSpace)||s.colorProfile!=null&&typeof s.colorProfile!=='string')throw Error('Invalid Procreate swatch in slot '+(i+1)+'.');
        colorCount++;
        let rgb=null;
        const space=s.colorSpace??0, colorProfile=s.colorProfile??null;
        if(!colorProfile&&(space===0||space===1)){
          const x=hsbrgb([s.hue,s.saturation,s.brightness]);rgb=(space===1?p3tosrgb(x):x).map(x=>Math.round(x*255));
        }
        return {slot:i+1,source:s,previewRGB:rgb};
      });
      palettes.push({name:a.name,colorProfiles:a.colorProfiles??null,swatches});
    }
    if(!colorCount)throw Error('No colors found in the Procreate palettes.');
    if(target==='json')return new Blob([JSON.stringify({format:'procreate-swatches',palettes},null,2)+'\n'],{type:'application/json'});
    if(palettes.some(a=>a.swatches.some(s=>s&&!s.previewRGB)))throw Error('PNG previews require sRGB or Display P3 swatches without a custom profile. JSON preserves the saved colors.');
    const c=document.createElement('canvas'), step=36, gap=6;
    c.width=10*step;c.height=palettes.length*3*step+(palettes.length-1)*gap;
    const g=c.getContext('2d');
    for(const [j,a] of palettes.entries())for(const [i,s] of a.swatches.entries()){
      if(!s)continue;
      g.globalAlpha=s.source.alpha??1;g.fillStyle=hex(s.previewRGB);
      g.fillRect((i%10)*step,j*(3*step+gap)+Math.floor(i/10)*step,step,step);
    }
    return new Promise((ok,no)=>c.toBlob(blob=>blob?ok(blob):no(Error('Could not save the Procreate swatches preview.')),'image/png'));
  }
  window.ConvertColorPalette=async function(file,ext,target){
    if(file.size>2*1024*1024)throw Error('Palette files are limited to 2 MB.');
    const b=new Uint8Array(await file.arrayBuffer());
    if(ext==='swatches')return procreate(b,target);
    if(ext==='sbz'||ext==='cxf'){const r=ext==='sbz'?await sbz(b):cxf(b);return new Blob([JSON.stringify(r,null,2)+'\n'],{type:'application/json'});}
    const p=ext==='gpl'?gimp(b):ext==='pal'?pal(b):ext==='aco'?aco(b):ext==='acb'?acb(b):ext==='act'?act(b):ext==='soc'?soc(b):ext==='kpl'?await kpl(b):ase(b);
    const {colors}=p;if(!colors.length)throw Error('This palette has no color swatches.');
    if(target==='json')return new Blob([JSON.stringify(p,null,2)+'\n'],{type:'application/json'});
    if(colors.some(c=>!c.rgb))throw Error(ext==='kpl'?'Krita PNG previews require sRGB swatches and a recognized profile. JSON preserves the saved colors.':'PNG previews are only available for RGB and grayscale swatches. JSON preserves the saved colors.');
    const cols=Math.min(16,colors.length),step=colors.length>1024?16:40,c=document.createElement('canvas');
    c.width=cols*step;c.height=Math.ceil(colors.length/cols)*step;
    const g=c.getContext('2d');for(const [i,v] of colors.entries()){if(v.transparent)continue;g.globalAlpha=v.alpha??1;g.fillStyle=v.hex;g.fillRect((i%cols)*step,Math.floor(i/cols)*step,step,step);}
    return new Promise((ok,no)=>c.toBlob(b=>b?ok(b):no(Error('Could not save the palette preview.')),'image/png'));
  };
})();
