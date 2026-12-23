// Piskel sprites (.piskel): sprite sheet PNG, or each frame as PNG in a ZIP, composited on this device
(function(){
  const LIMIT=50*1024*1024;
  const bad=m=>{throw Error(m||'This Piskel file is damaged or cut off.');};
  const whole=(n,max)=>Number.isInteger(n)&&n>0&&n<=max;
  async function load(url){
    if(typeof url!=='string'||!url.startsWith('data:image/png;base64,'))bad();
    try{const bytes=Uint8Array.from(atob(url.slice(22).replace(/\s+/g,'')),c=>c.charCodeAt(0));return await createImageBitmap(new Blob([bytes],{type:'image/png'}));}catch{bad();}
  }
  function canvas(w,h){const c=document.createElement('canvas');c.width=w;c.height=h;return c;}
  const blob=c=>new Promise((ok,no)=>c.toBlob(b=>b?ok(b):no(Error('This sprite is too large to draw here.')),'image/png'));
  async function read(file){
    if(file.size>LIMIT)bad('This sprite is too large to read here.');
    let doc;try{doc=JSON.parse((await file.text()).replace(/^\uFEFF/,''));}catch{bad();}
    const p=doc&&doc.piskel;if(!p||!Array.isArray(p.layers))bad('This is not a Piskel sprite.');
    const w=p.width,h=p.height;if(!whole(w,4096)||!whole(h,4096)||!p.layers.length||p.layers.length>256)bad();
    const layers=[];
    for(let l of p.layers){
      if(typeof l==='string'){try{l=JSON.parse(l);}catch{bad();}}
      // older files store one horizontal strip per layer; newer ones store chunks with a frame layout
      const chunks=Array.isArray(l.chunks)&&l.chunks.length?l.chunks:l.base64PNG?[{base64PNG:l.base64PNG,layout:null}]:bad();
      const frames=new Map(),opacity=l.opacity===undefined?1:Number(l.opacity);
      for(const c of chunks){
        const img=await load(c.base64PNG),layout=c.layout||Array.from({length:Math.floor(img.width/w)},(_,i)=>[i]);
        if(!Array.isArray(layout))bad();
        layout.forEach((column,x)=>{if(!Array.isArray(column))bad();column.forEach((index,y)=>{if(!Number.isInteger(index)||index<0||index>=2000||(x+1)*w>img.width||(y+1)*h>img.height)bad();frames.set(index,{img,x:x*w,y:y*h});});});
      }
      layers.push({name:String(l.name??''),opacity:opacity>=0&&opacity<=1?opacity:1,frames});
    }
    const count=Math.max(0,...layers.map(l=>l.frames.size?Math.max(...l.frames.keys())+1:0));
    if(!count)bad('This sprite has no frames.');
    if(w*h*count>5e7)bad('This sprite is too large to draw here.');
    const hidden=new Set(Array.isArray(p.hiddenFrames)?p.hiddenFrames:[]);
    return {name:String(p.name??''),fps:Number(p.fps)||12,w,h,count,hidden,layers};
  }
  function draw(d,ctx,index,x,y){
    for(const l of d.layers){const f=l.frames.get(index);if(!f)continue;ctx.globalAlpha=l.opacity;ctx.drawImage(f.img,f.x,f.y,d.w,d.h,x,y,d.w,d.h);}
    ctx.globalAlpha=1;
  }
  window.ConvertPiskel=async function(file,target){
    const d=await read(file);
    if(target==='png'){
      // sprite sheet in reading order, as close to square as the frame count allows
      const columns=Math.ceil(Math.sqrt(d.count)),rows=Math.ceil(d.count/columns);
      if(columns*d.w>16384||rows*d.h>16384)bad('This sprite sheet is too large to draw. Choose ZIP for separate frames.');
      const c=canvas(columns*d.w,rows*d.h),ctx=c.getContext('2d');
      for(let i=0;i<d.count;i++)draw(d,ctx,i,(i%columns)*d.w,Math.floor(i/columns)*d.h);
      return blob(c);
    }
    const zip=new window.JSZip(),c=canvas(d.w,d.h),ctx=c.getContext('2d');
    for(let i=0;i<d.count;i++){ctx.clearRect(0,0,d.w,d.h);draw(d,ctx,i,0,0);zip.file('frame'+String(i+1).padStart(4,'0')+'.png',await blob(c));}
    zip.file('info.json',JSON.stringify({name:d.name,width:d.w,height:d.h,fps:d.fps,frames:d.count,hiddenFrames:[...d.hidden].map(i=>i+1),layers:d.layers.map(l=>({name:l.name,opacity:l.opacity}))},null,1));
    return zip.generateAsync({type:'blob'});
  };
})();
