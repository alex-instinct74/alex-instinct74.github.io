// GEDCOM 7 packages (.gdz): a ZIP holding gedcom.ged plus media files. Runs only on this device.
(function(){
  const bad=m=>{throw new Error(m||'This is not a GEDCOM package (.gdz), or it is damaged.');};
  window.ConvertGdz=async function(file,target,convert){
    if(file.size>300*1024*1024)bad('This package is too large to convert here.');
    let zip;try{zip=await window.JSZip.loadAsync(await file.arrayBuffer());}catch(e){bad();}
    const entry=zip.file('gedcom.ged');if(!entry)bad('This package has no gedcom.ged inside.');
    const bytes=await entry.async('uint8array');
    if(bytes.length>50*1024*1024)bad('The family tree inside is too large to convert here.');
    const name=file.name.replace(/\.[^.]+$/,'')+'.ged';
    if(target==='ged')return new Blob([bytes],{type:'text/plain'});
    return convert(new File([bytes],name),target);
  };
})();
