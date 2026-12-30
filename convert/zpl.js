// Zebra label files (.zpl, or .prn holding ZPL) to PNG, drawn on this device by zebrash (MIT, via zpl-renderer-js).
(function(){
  const bad=m=>{throw new Error(m||'This label could not be drawn. It may use ZPL commands that are not supported.');};
  let lib;
  window.ConvertZpl=async function(file){
    if(file.size>5*1024*1024)bad('This file is too large for a label file.');
    const text=new TextDecoder().decode(await file.arrayBuffer());
    if(!/\^XA/i.test(text))bad('This file holds no ZPL labels. Printer files made for other printer languages are not supported.');
    lib=lib||import('https://cdn.jsdelivr.net/npm/zpl-renderer-js@5.0.0/dist/index.esm.js');
    let api;try{api=await (await lib).getApi();}catch(e){lib=null;bad('The label engine could not be loaded. Check the connection and try again.');}
    // 8 dots per mm (203 dpi). Use the size the label states, otherwise a 4 x 6 inch shipping label (8 inches if it draws lower).
    const max=re=>Math.max(0,...[...text.matchAll(re)].map(m=>+m[1]));
    const pw=max(/\^PW\s*(\d+)/gi),ll=max(/\^LL\s*(\d+)/gi),low=max(/\^F[OT]\s*\d+\s*,\s*(\d+)/gi);
    const width=pw>=16&&pw<=2400?pw/8:101.6,height=ll>=16&&ll<=4800?ll/8:low>1200?203.2:152.4;
    let images;try{images=await api.zplToBase64MultipleAsync(text,width,height,8);}catch(e){bad();}
    if(!images||!images.length)bad('This file holds no printable labels.');
    if(images.length>100)bad('This file holds more than 100 labels, which is too many to draw here.');
    const blobs=Array.from(images,b=>new Blob([Uint8Array.from(atob(b),c=>c.charCodeAt(0))],{type:'image/png'}));
    const base=file.name.replace(/\.[^.]+$/,'');
    if(blobs.length===1)return blobs[0];
    return {multi:blobs.map((blob,i)=>({name:base+'-label-'+(i+1)+'.png',blob}))};
  };
})();
