// Mermaid diagrams (.mmd, .mermaid) drawn to SVG or PNG. Runs only on this device.
// Uses Mermaid (mermaid-lib.js, MIT) in its strict mode: scripts and click actions in diagrams are ignored.
(function(){
  const bad=m=>{throw Error(m);};
  let n=0;
  async function draw(text){
    const m=window.mermaid;
    m.initialize({startOnLoad:false,securityLevel:'strict',suppressErrorRendering:true,htmlLabels:false,flowchart:{htmlLabels:false},class:{htmlLabels:false},fontFamily:'Arial, sans-serif',theme:'default'});
    let svg;
    try{svg=(await m.render('mmd'+(++n),text)).svg;}
    catch(e){bad('This diagram could not be drawn: '+String(e&&e.message||e).split('\n').slice(0,3).join(' ').slice(0,220));}
    const doc=new DOMParser().parseFromString(svg,'text/html'),el=doc.querySelector('svg');
    if(!el)bad('This diagram could not be drawn.');
    // nothing in the drawing may point outside the file
    for(const x of el.querySelectorAll('image,use,img')){const h=x.getAttribute('href')||x.getAttribute('xlink:href')||x.getAttribute('src')||'';if(h&&!/^(#|data:)/.test(h))x.remove();}
    // plain SVG labels show HTML entities and bold/italic tags as typed, so tidy them
    for(const x of el.querySelectorAll('text,tspan'))for(const t of x.childNodes){
      if(t.nodeType!==3)continue;
      t.nodeValue=/^\s*<\/?(b|i|em|strong)\s*>$/i.test(t.nodeValue)?'':t.nodeValue.replace(/&(amp|lt|gt|quot);/g,(_,e)=>({amp:'&',lt:'<',gt:'>',quot:'"'})[e]);
    }
    const box=(el.getAttribute('viewBox')||'').split(/\s+/).map(Number);
    const w=box.length===4&&box[2]>0?Math.ceil(box[2]):800,h=box.length===4&&box[3]>0?Math.ceil(box[3]):600;
    el.setAttribute('width',w);el.setAttribute('height',h);
    el.style.maxWidth='';el.style.backgroundColor='white';
    return {xml:new XMLSerializer().serializeToString(el),w,h};
  }
  window.ConvertMermaid=async function(file,target){
    if(file.size>200*1024)bad('This diagram is too large (200 KB limit).');
    const text=(await file.text()).replace(/^\uFEFF/,'');
    if(!text.trim())bad('This file is empty.');
    if(/\bimg\s*:\s*["']?\s*(https?:)?\/\//i.test(text)||/<img\b/i.test(text))bad('Diagrams that load pictures from the web are not supported.');
    const d=await draw(text);
    if(target==='svg')return new Blob([d.xml],{type:'image/svg+xml'});
    const scale=Math.min(2,8000/Math.max(d.w,d.h));
    const img=new Image();
    await new Promise((res,rej)=>{img.onload=res;img.onerror=()=>rej(Error('This drawing could not be turned into a picture. Try SVG.'));img.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(d.xml);});
    const c=document.createElement('canvas');c.width=Math.max(1,Math.round(d.w*scale));c.height=Math.max(1,Math.round(d.h*scale));
    const g=c.getContext('2d');g.fillStyle='#fff';g.fillRect(0,0,c.width,c.height);g.drawImage(img,0,0,c.width,c.height);
    return await new Promise((res,rej)=>c.toBlob(b=>b?res(b):rej(Error('This picture is too large. Try SVG.')),'image/png'));
  };
})();
