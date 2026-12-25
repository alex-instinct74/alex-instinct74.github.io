// Sketch (.sketch) and Adobe XD (.xd) documents to the saved preview (PNG) or the pictures inside (ZIP), on device
(function(){
  const fail=m=>{throw Error(m);};
  const kind=b=>b[0]===0x89&&b[1]===0x50&&b[2]===0x4e&&b[3]===0x47?'png':b[0]===0xff&&b[1]===0xd8&&b[2]===0xff?'jpg':b[0]===0x47&&b[1]===0x49&&b[2]===0x46?'gif':b[0]===0x52&&b[1]===0x49&&b[2]===0x46&&b[8]===0x57&&b[9]===0x45?'webp':b[0]===0x25&&b[1]===0x50&&b[2]===0x44&&b[3]===0x46?'pdf':'';
  window.ConvertDesignFile=async function(file,ext,target){
    const app=ext==='xd'?'Adobe XD':'Sketch';
    if(file.size>300*1024*1024)fail('This file is too large to convert here.');
    let zip;try{zip=await window.JSZip.loadAsync(await file.arrayBuffer());}catch(e){fail('This file is damaged or is not a current '+app+' document.');}
    const has=p=>zip.file(p);
    if(ext==='xd'?!(has('manifest')||has('mimetype')):!(has('document.json')&&has('meta.json')))fail('This is not '+(ext==='xd'?'an ':'a ')+app+' document.');
    if(target==='png'){
      const p=ext==='xd'?has('preview.png')||has('thumbnail.png'):has('previews/preview.png');
      if(!p)fail('This document was saved without a preview picture.');
      const b=await p.async('uint8array');if(kind(b)!=='png'||b.length>64e6)fail('The preview picture is damaged.');
      return new Blob([b],{type:'image/png'});
    }
    const folder=ext==='xd'?'resources/':'images/',out=new window.JSZip(),names=new Set();let count=0,total=0;
    for(const f of Object.values(zip.files)){
      if(f.dir||!f.name.startsWith(folder))continue;
      const b=await f.async('uint8array'),k=kind(b);if(!k)continue;
      total+=b.length;if(total>600e6||count>=5000)fail('There is too much picture data here to unpack on this device.');
      let base=f.name.split('/').pop().replace(/\.(png|jpe?g|gif|webp|pdf)$/i,'').replace(/[^\w-]+/g,'_').slice(0,80)||'image';
      while(names.has(base+'.'+k))base+='_';
      names.add(base+'.'+k);out.file(base+'.'+k,b);count++;
    }
    if(!count)fail('No pictures are embedded in this document. Choose PNG for the preview.');
    return out.generateAsync({type:'blob',compression:'STORE'});
  };
})();
