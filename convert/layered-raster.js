(()=>{
  'use strict';
  const MB=1024*1024;
  const kraNS=new Set(['http://www.calligra.org/DTD/krita','http://www.koffice.org/DTD/krita']);
  async function entry(zip,name,limit,empty=false){
    const f=zip.file(name);let n=f?._data?.uncompressedSize;
    if(f&&empty&&n===undefined)n=0;
    if(!f||!Number.isSafeInteger(n)||n>limit||n<0||(!empty&&n===0))throw Error('The project has a missing or oversized '+name+'.');
    return new Promise((resolve,reject)=>{
      const result=new Uint8Array(n), sr=f.internalStream('uint8array');let used=0;
      sr.on('data', b=>{if(b.length>n-used){sr.pause();reject(Error('An expanded project entry exceeds its stated size.'));return;}result.set(b,used);used+=b.length;});
      sr.on('error',()=>reject(Error('Could not read '+name+' in this project.')));
      sr.on('end',()=>{if(used!==n)reject(Error('Incomplete '+name+' in this project.'));else resolve(result);});
      sr.resume();
    });
  }
  function doc(b,ext){
    let s;try{s=new TextDecoder('utf-8',{fatal:true}).decode(b);}catch{throw Error('Only UTF-8 project metadata is supported.');}
    if(ext==='kra')s=s.replace(/<!DOCTYPE\s+DOC\s+PUBLIC\s+(['"])-\/\/KDE\/\/DTD krita (1\.3|2\.0)\/\/EN\1\s+(['"])https?:\/\/www\.(?:calligra|koffice)\.org\/DTD\/krita-\2\.dtd\3\s*>/i,'');
    if(/<!DOCTYPE\b|<!ENTITY\b/i.test(s))throw Error('Custom XML declarations are unsupported in this project.');
    const d=new DOMParser().parseFromString(s,'application/xml');
    if(d.querySelector('parsererror'))throw Error('The image project has invalid metadata.');
    return d.documentElement;
  }
  function dimensions(root,ext){
    let x,y;
    if(ext==='ora'){
      if(root.localName!=='image'||root.namespaceURI!==null||!Array.from(root.children).some(n=>n.localName==='stack'&&n.namespaceURI===null))throw Error('Not a supported OpenRaster project.');
      x=root.getAttribute('w');y=root.getAttribute('h');
    }else{
      if(root.localName!=='DOC'||!kraNS.has(root.namespaceURI))throw Error('Not a supported Krita project.');
      const image=Array.from(root.children).filter(n=>n.localName==='IMAGE'&&n.namespaceURI===root.namespaceURI);
      if(image.length!==1)throw Error('The Krita project does not contain one canvas.');
      x=image[0].getAttribute('width');y=image[0].getAttribute('height');
    }
    if(!/^\d{1,5}$/.test(x)||!/^\d{1,5}$/.test(y))throw Error('This image project has invalid canvas dimensions.');
    const w=Number(x),h=Number(y);
    if(w<1||h<1||w>10000||h>10000||w*h>16000000)throw Error('The saved composite is limited to 16 megapixels and 10,000 pixels per side.');
    return [w,h];
  }
  const crcTable=Uint32Array.from({length:256},(_,i)=>{
    for(let n=0;n<8;n++)i=(i&1)?((i>>>1)^0xedb88320):(i>>>1);return i>>>0;
  });
  function checkPNG(b,w,h){
    if(b.length<45)throw Error('The saved composite is not a complete PNG.');
    const d=new DataView(b.buffer,b.byteOffset,b.byteLength);
    if(d.getUint32(0)!==0x89504e47||d.getUint32(4)!==0x0d0a1a0a||d.getUint32(8)!==13||d.getUint32(12)!==0x49484452)throw Error('The saved composite is not a PNG.');
    if(d.getUint32(16)!==w||d.getUint32(20)!==h)throw Error('The saved PNG dimensions do not match the project canvas.');
    let end=false,data=false;
    for(let i=8;i<b.length;){
      if(i+12>b.length)throw Error('The saved composite PNG is incomplete.');
      const n=d.getUint32(i),tag=d.getUint32(i+4);if(i+12+n>b.length)throw Error('The saved composite PNG is incomplete.');
      let crc=0xffffffff;for(let j=i+4;j<i+8+n;j++)crc=(crc>>>8)^crcTable[(b[j]^crc)&255];
      if(((crc^0xffffffff)>>>0)!==d.getUint32(i+8+n))throw Error('A saved PNG chunk did not pass its checksum.');
      if(tag===0x49444154)data=true;
      if(tag===0x6163544c)throw Error('Animated PNG composites are unsupported.');
      if(tag===0x49454e44){if(n||i+12!==b.length)throw Error('The saved composite PNG has an invalid end marker.');end=true;break;}
      i+=12+n;
    }
    if(!end||!data)throw Error('The saved composite is not a complete PNG.');
  }
  window.ConvertLayeredRaster=async function(file,ext,target){
    if(file.size>64*MB)throw Error('Layered image projects are limited to 64 MB.');
    const zip=await window.JSZip.loadAsync(await file.arrayBuffer());
    if(Object.keys(zip.files).length>10000)throw Error('This image project has too many parts.');
    const raw=await entry(zip,'mimetype',128,ext==='kra'), mime=new TextDecoder().decode(raw);
    if(ext==='ora'?mime!=='image/openraster':mime!==''&&mime!=='application/x-krita')throw Error('The image project does not match its file extension.');
    const root=doc(await entry(zip,ext==='ora'?'stack.xml':'maindoc.xml',4*MB),ext), [w,h]=dimensions(root,ext);
    const png=await entry(zip,'mergedimage.png',32*MB);checkPNG(png,w,h);
    const blob=new Blob([png],{type:'image/png'});
    let bitmap;try{bitmap=await createImageBitmap(blob);}catch{throw Error('The browser could not decode the saved project composite.');}
    try{
      if(bitmap.width!==w||bitmap.height!==h)throw Error('The decoded PNG does not match the project canvas.');
      if(target==='png')return blob;
      const c=document.createElement('canvas');c.width=w;c.height=h;
      const g=c.getContext('2d',{alpha:false});g.fillStyle='#fff';g.fillRect(0,0,w,h);g.drawImage(bitmap,0,0);
      return await new Promise((ok,no)=>c.toBlob(b=>b&&b.type==='image/jpeg'?ok(b):no(Error('JPEG export failed.')),'image/jpeg',0.92));
    }finally{bitmap.close();}
  };
})();
