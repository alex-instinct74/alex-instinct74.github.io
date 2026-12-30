// Igor Pro packed experiments (.pxp, .pxt): every wave to its own CSV, or all waves in one JSON. Needs ibw.js.
(function(){
  const bad=m=>{throw new Error(m);};
  function records(buf){
    const u=new Uint8Array(buf),v=new DataView(buf);
    if(u.length<8)bad('This is not an Igor packed experiment.');
    // A record type above 255 (ignoring the high flag bit) means the file is big-endian.
    let le=true;if((v.getUint16(0,true)&0x7fff)>255)le=false;
    const out=[],path=[];let at=0;
    while(at+8<=u.length){
      const type=v.getUint16(at,le),size=v.getInt32(at+4,le);at+=8;
      if((type&0x7fff)>255||size<0||at+size>u.length)bad('This experiment is cut off or damaged, or is not an Igor packed experiment.');
      if(!(type&0x8000)){
        const data=u.subarray(at,at+size);
        if(type===9){const end=data.indexOf(0);path.push(new TextDecoder().decode(data.subarray(0,end<0?data.length:end)));}
        else if(type===10)path.pop();
        else if(type===3)out.push({folder:path.slice(),data});
      }
      at+=size;
    }
    if(at!==u.length)bad('This experiment is cut off or damaged.');
    return out;
  }
  window.ConvertPxp=async function(file,target){
    if(file.size>100*1024*1024)bad('This file is too large to convert here.');
    const waves=records(await file.arrayBuffer());
    if(!waves.length)bad('This experiment holds no waves.');
    if(waves.length>2000)bad('This experiment holds more than 2,000 waves, too many to convert here.');
    const used=new Set(),files=[],json=[],skipped=[];
    for(const w of waves){
      const part=new File([w.data],'wave.ibw');
      let info;try{info=JSON.parse(await (await window.ConvertIbw(part,'json')).text());}catch(e){skipped.push((w.folder.join(':')||'root')+': '+e.message);continue;}
      if(target==='json'){json.push(JSON.stringify({folder:w.folder.join(':'),...info}));continue;}
      let label=[...w.folder.filter(f=>f!=='root'),info.name||'wave'].join('_').replace(/[^\p{L}\p{N}_.-]+/gu,'_')||'wave',m=label,k=2;while(used.has(m.toLowerCase()))m=label+'_'+k++;used.add(m.toLowerCase());
      try{files.push({name:m+'.csv',blob:await window.ConvertIbw(part,'csv')});}catch(e){skipped.push(info.name+': '+e.message);}
    }
    if(target==='json'){if(!json.length)bad('No wave in this experiment could be read. '+skipped[0]);return new Blob(['{"waves":[\n',json.join(',\n'),'\n],"not_read":',JSON.stringify(skipped),'}\n'],{type:'application/json'});}
    if(!files.length)bad('No wave in this experiment could be written as a table. '+skipped[0]);
    if(skipped.length)files.push({name:'not-converted.txt',blob:new Blob([skipped.join('\r\n')+'\r\n'],{type:'text/plain'})});
    const base=file.name.replace(/\.[^.]+$/,'');
    return {multi:files.map(f=>({name:base+'-'+f.name,blob:f.blob}))};
  };
})();
