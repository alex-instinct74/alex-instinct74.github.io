// iPhone Live Photo packages (.livp): a still picture and a short video in one ZIP
(function(){
  const bad=m=>{throw Error(m);};
  window.ConvertLivePhoto=async function(file,target,convert){
    if(file.size>200*1024*1024)bad('This Live Photo is too large (200 MB limit).');
    let zip;try{zip=await window.JSZip.loadAsync(await file.arrayBuffer());}catch(e){bad('This .livp file is damaged or not a Live Photo package.');}
    const names=Object.keys(zip.files).filter(n=>!zip.files[n].dir&&!/(^|\/)(__MACOSX\/|\._)/.test(n));
    const find=re=>names.find(n=>re.test(n));
    const still=find(/\.(jpe?g)$/i)||find(/\.hei[cf]$/i),video=find(/\.(mov|mp4)$/i);
    const take=async n=>{const b=await zip.file(n).async('uint8array');if(b.length>200*1024*1024)bad('This Live Photo is too large to convert here.');return b;};
    const base=file.name.replace(/\.[^.]*$/,''),ext=n=>n.split('.').pop().toLowerCase();
    if(target==='jpeg'){
      if(!still)bad('There is no still picture inside this Live Photo.');
      const bytes=await take(still),e=ext(still);
      if(e==='jpg'||e==='jpeg')return new Blob([bytes],{type:'image/jpeg'});
      return convert(new File([bytes],base+'.heic'),'heic','jpeg');
    }
    if(target==='mp4'){
      if(!video)bad('There is no video inside this Live Photo.');
      const bytes=await take(video),e=ext(video);
      if(e==='mp4')return new Blob([bytes],{type:'video/mp4'});
      return convert(new File([bytes],base+'.mov'),'mov','mp4');
    }
    if(!still&&!video)bad('No picture or video was found inside this package.');
    const out=new window.JSZip();
    for(const n of [still,video])if(n)out.file(base+'.'+ext(n),await take(n));
    return out.generateAsync({type:'blob'});
  };
})();
