// PCB Gerber layers (RS-274X): one layer drawn as SVG or PNG on this device with gerber-to-svg.
(function(){
  const bad=m=>{throw Error(m||'This is not a readable Gerber file.');};
  function svg(text){
    return new Promise((ok,no)=>{
      let notes=0;
      const c=window.__gts(text,{id:'gerber'},(err,out)=>err?no(Error('This Gerber file could not be drawn: '+err.message)):ok({svg:out,box:c.viewBox,units:c.units}));
    });
  }
  window.ConvertGerber=async function(file,target){
    if(file.size>20*1024*1024)bad('This file is too large to draw here.');
    const text=await file.text();
    if(text.charCodeAt(0)===0)bad('This .gbr is a GIMP brush, not a PCB layer. Choose PNG.');
    if(!/%FS[LTDAI]*X\d\d/.test(text)||!/D0*[123]\*|G36\*/.test(text))bad('This is not a Gerber layer with drawings (no format line or draw commands).');
    const r=await svg(text);
    if(!r.box||!(r.box[2]>0)||!(r.box[3]>0))bad('This Gerber layer is empty.');
    // black copper on white, so the file reads the same in any viewer
    const [x,y,w,h]=r.box,pad=Math.max(w,h)*0.02;
    const long=2400,scale=long/(Math.max(w,h)+2*pad),W=Math.max(1,Math.round((w+2*pad)*scale)),H=Math.max(1,Math.round((h+2*pad)*scale));
    const open=r.svg.slice(0,r.svg.indexOf('>')+1),rest=r.svg.slice(open.length);
    const out=open.replace(/ width="[^"]*"/,' width="'+W+'"').replace(/ height="[^"]*"/,' height="'+H+'"').replace(/ viewBox="[^"]*"/,' viewBox="'+[x-pad,y-pad,w+2*pad,h+2*pad].join(' ')+'" color="#000"')+
      '<rect x="'+(x-pad)+'" y="'+(y-pad)+'" width="'+(w+2*pad)+'" height="'+(h+2*pad)+'" fill="#fff"/>'+rest;
    if(target==='svg')return new Blob([out],{type:'image/svg+xml'});
    const url=URL.createObjectURL(new Blob([out],{type:'image/svg+xml'}));
    try{
      const img=new Image();img.src=url;await img.decode();
      const canvas=document.createElement('canvas');canvas.width=W;canvas.height=H;
      canvas.getContext('2d').drawImage(img,0,0,W,H);
      return await new Promise((ok,no)=>canvas.toBlob(v=>v?ok(v):no(Error('This picture is too large for this browser.')),'image/png'));
    }finally{URL.revokeObjectURL(url);}
  };
})();
