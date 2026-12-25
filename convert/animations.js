// Scratch projects (.sb3 .sb2) and Lottie animations (.tgs .lottie), read and drawn on this device
(function(){
  const LIMIT=50*1024*1024,TOTAL=250*1024*1024;
  const bad=m=>{throw Error(m||'This file is damaged or not in the expected format.');};
  const out=(t,type)=>new Blob([t],{type});
  async function openZip(file){try{return await window.JSZip.loadAsync(await file.arrayBuffer());}catch{bad();}}
  const parseJson=s=>{try{return JSON.parse(s.replace(/^\uFEFF/,''));}catch{bad();}};
  const safeName=s=>String(s??'').replace(/[\\/:*?"<>|\x00-\x1f]/g,'_').replace(/^\.+/,'_').trim().slice(0,80)||'untitled';

  /* ---------- Scratch ---------- */
  async function scratch(file,ext,target){
    const zip=await openZip(file);
    const main=ext==='sprite3'?'sprite.json':'project.json';
    let entry=zip.file(main)||zip.file(ext==='sprite3'?/(^|\/)sprite\.json$/:/(^|\/)project\.json$/)[0];if(!entry)bad(ext==='sprite3'?'No sprite.json found, so this is not a Scratch sprite.':'No project.json found, so this is not a Scratch project.');
    const prefix=entry.name.slice(0,-main.length),text=await entry.async('string'),project=parseJson(text);
    if(target==='json')return out(JSON.stringify(project,null,2)+'\n','application/json');
    const targets=ext==='sprite3'?(project.costumes?[project]:null):project.targets||(project.children?[project,...project.children.filter(c=>c.costumes)]:null);
    if(!targets)bad('This '+main+' has no sprites.');
    const result=new window.JSZip(),used=new Set();let total=0,added=0;
    async function add(folder,name,path,e){
      if(!e)return;const data=await e.async('uint8array');if((total+=data.length)>TOTAL)bad('This project is too large to unpack here.');
      const type=path.slice(path.lastIndexOf('.'));let full=folder+'/'+safeName(name)+type;
      for(let i=2;used.has(full.toLowerCase());i++)full=folder+'/'+safeName(name)+' '+i+type;used.add(full.toLowerCase());result.file(full,data);added++;
    }
    const folders=new Set();
    for(const t of targets){
      let folder=safeName(t.name||t.objName);for(let i=2,f=folder;folders.has(folder.toLowerCase());i++)folder=f+' '+i;folders.add(folder.toLowerCase());
      for(const c of t.costumes||[]){
        // Scratch 3 names files by checksum; Scratch 2 numbers them
        const path=c.md5ext||(c.assetId&&c.dataFormat?c.assetId+'.'+c.dataFormat:null)||(c.baseLayerID>=0&&c.baseLayerMD5?c.baseLayerID+c.baseLayerMD5.slice(c.baseLayerMD5.lastIndexOf('.')):c.baseLayerMD5);
        if(path)await add(folder+'/costumes',c.name||c.costumeName,path,zip.file(prefix+path));
        if(c.textLayerID>=0&&c.textLayerMD5){const p=c.textLayerID+'.png';await add(folder+'/costumes',(c.costumeName||'costume')+' text layer',p,zip.file(prefix+p));}
      }
      for(const s of t.sounds||[]){
        const path=s.md5ext||(s.assetId&&s.dataFormat?s.assetId+'.'+s.dataFormat:null)||(s.soundID>=0&&s.md5?s.soundID+s.md5.slice(s.md5.lastIndexOf('.')):s.md5);
        if(path)await add(folder+'/sounds',s.name||s.soundName,path,zip.file(prefix+path));
      }
    }
    if(!added)bad('This project has no costume or sound files inside it.');
    result.file(main,text);
    return result.generateAsync({type:'blob',compression:'DEFLATE'});
  }

  /* ---------- Lottie ---------- */
  async function readTgs(file){
    let data;try{data=await new Response(file.stream().pipeThrough(new DecompressionStream('gzip'))).text();}catch{bad('This is not a Telegram animated sticker (.tgs).');}
    if(data.length>LIMIT)bad('This animation is too large to convert here.');
    return [{name:'sticker',data:parseJson(data)}];
  }
  async function readDotLottie(file){
    const zip=await openZip(file),entries=zip.file(/^(animations|a)\/[^/]+\.json$/);if(!entries.length)bad('No animation found inside this .lottie file.');
    let order=[];const manifest=zip.file('manifest.json');if(manifest)order=(parseJson(await manifest.async('string')).animations||[]).map(a=>a.id);
    const rank=n=>{const i=order.indexOf(n);return i<0?order.length:i;};
    const list=[];let total=0;
    for(const e of entries){
      const text=await e.async('string');if((total+=text.length)>LIMIT)bad('This animation is too large to convert here.');
      const data=parseJson(text);
      for(const a of data.assets||[]){
        if(!a.p||a.layers||String(a.p).startsWith('data:'))continue;
        const found=['images/','i/',''].map(d=>zip.file(d+a.p)).find(Boolean);if(!found)continue;
        const kind=a.p.slice(a.p.lastIndexOf('.')+1).toLowerCase(),b64=await found.async('base64');if((total+=b64.length)>LIMIT)bad('This animation is too large to convert here.');
        a.p='data:image/'+(kind==='jpg'?'jpeg':kind==='svg'?'svg+xml':kind)+';base64,'+b64;a.u='';a.e=1;
      }
      list.push({name:e.name.replace(/^.*\//,'').slice(0,-5),data});
    }
    return list.sort((a,b)=>rank(a.name)-rank(b.name));
  }
  // median cut over 15-bit colors; exact colors are kept when a frame has 255 or fewer
  function quantize(px,n){
    const index=new Uint8Array(n),exact=new Map();
    for(let i=0;i<n&&exact.size<=255;i++)if(px[i*4+3]>=128)exact.set(px[i*4]<<16|px[i*4+1]<<8|px[i*4+2],0);
    const palette=[0];
    if(exact.size<=255){
      for(const k of exact.keys()){exact.set(k,palette.length);palette.push(k);}
      for(let i=0;i<n;i++)index[i]=px[i*4+3]<128?0:exact.get(px[i*4]<<16|px[i*4+1]<<8|px[i*4+2]);
    }else{
      const bins=new Map();
      for(let i=0;i<n;i++){if(px[i*4+3]<128)continue;const k=(px[i*4]>>3)<<10|(px[i*4+1]>>3)<<5|px[i*4+2]>>3;let b=bins.get(k);if(!b)bins.set(k,b=[0,0,0,0,k]);b[0]+=px[i*4];b[1]+=px[i*4+1];b[2]+=px[i*4+2];b[3]++;}
      const measure=items=>{let best=0,axis=0;for(let a=0;a<3;a++){let lo=255,hi=0;for(const b of items){const v=b[a]/b[3];if(v<lo)lo=v;if(v>hi)hi=v;}if(hi-lo>best){best=hi-lo;axis=a;}}return {items,axis,score:items.length>1?best*Math.sqrt(items.reduce((s,b)=>s+b[3],0)):0};};
      const boxes=[measure([...bins.values()])];
      while(boxes.length<255){
        let at=0;for(let i=1;i<boxes.length;i++)if(boxes[i].score>boxes[at].score)at=i;if(!boxes[at].score)break;
        const {items,axis}=boxes[at];items.sort((a,b)=>a[axis]/a[3]-b[axis]/b[3]);
        let half=items.reduce((s,b)=>s+b[3],0)/2,cut=0;while(cut<items.length-1&&(half-=items[cut][3])>0)cut++;cut=Math.max(1,cut);
        boxes.splice(at,1,measure(items.slice(0,cut)),measure(items.slice(cut)));
      }
      const map=new Map();
      for(const {items} of boxes){const t=[0,0,0,0];for(const b of items){for(let j=0;j<4;j++)t[j]+=b[j];map.set(b[4],palette.length);}palette.push(Math.round(t[0]/t[3])<<16|Math.round(t[1]/t[3])<<8|Math.round(t[2]/t[3]));}
      for(let i=0;i<n;i++)index[i]=px[i*4+3]<128?0:map.get((px[i*4]>>3)<<10|(px[i*4+1]>>3)<<5|px[i*4+2]>>3);
    }
    let size=2;while(size<palette.length)size*=2;while(palette.length<size)palette.push(0);
    return {index,palette};
  }
  window.GifQuantize=quantize;
  async function draw(data,target){
    const sw=Math.round(data.w),sh=Math.round(data.h),fps=+data.fr,length=data.op-data.ip;
    if(!(sw>0&&sh>0&&fps>0&&length>0&&Array.isArray(data.layers)))bad('This is not a Lottie animation.');
    const scale=Math.min(1,(target==='gif'?512:2048)/Math.max(sw,sh)),w=Math.max(1,Math.round(sw*scale)),h=Math.max(1,Math.round(sh*scale));
    // never fetch anything the file points at
    for(const a of data.assets||[])if(a.p&&!a.layers&&!String(a.p).startsWith('data:')){a.p='data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';a.u='';a.e=1;}
    for(const f of data.fonts?.list||[]){delete f.fPath;f.origin=0;}
    const box=document.createElement('div');box.setAttribute('aria-hidden','true');box.style.cssText='position:fixed;left:-99999px;top:0;width:'+w+'px;height:'+h+'px';document.body.appendChild(box);
    const player=window.lottie.loadAnimation({container:box,renderer:'canvas',loop:false,autoplay:false,animationData:structuredClone(data),rendererSettings:{clearCanvas:true,dpr:1,preserveAspectRatio:'xMidYMid meet'}});
    try{
      await new Promise((ok,no)=>{let tries=0;(function wait(){if(player.isLoaded&&(!player.imagePreloader||player.imagePreloader.loadedImages()))ok();else if(++tries>300)no(Error('This animation could not be loaded.'));else setTimeout(wait,20);})();});
      const canvas=box.querySelector('canvas');if(!canvas)bad('This animation could not be drawn.');
      const ctx=canvas.getContext('2d'); // no resize(): it resets canvas state behind lottie's style cache
      const show=f=>player.goToAndStop(f,true);
      if(target==='png'){show(0);return await new Promise(ok=>canvas.toBlob(ok,'image/png'));}
      const rate=Math.min(fps,30),count=Math.max(1,Math.round(length/fps*rate));
      if(count>600||count*w*h>100000000)bad('This animation is too long for a GIF here. Choose PNG for the first frame or JSON for the source.');
      const Writer=window.GifWriter||window.omggif.GifWriter,parts=[];
      let buf=new Uint8Array(1<<22),writer=new Writer(buf,w,h,{loop:0}),shown=0;
      for(let i=0;i<count;i++){
        show(i*fps/rate);
        const {index,palette}=quantize(ctx.getImageData(0,0,w,h).data,w*h);
        const until=Math.round((i+1)*100/rate),delay=until-shown;shown=until;
        const need=writer.getOutputBufferPosition()+w*h*2+4096;
        if(need>buf.length){const bigger=new Uint8Array(Math.max(need,buf.length*2));bigger.set(buf);buf=bigger;writer.setOutputBuffer(buf);}
        if(need>TOTAL)bad('This animation is too large for a GIF here.');
        writer.addFrame(0,0,w,h,index,{palette,delay,transparent:0,disposal:2});
        if(i%10===9)await new Promise(ok=>setTimeout(ok,0));
      }
      return new Blob([buf.subarray(0,writer.end())],{type:'image/gif'});
    }finally{player.destroy();box.remove();}
  }
  window.ConvertAnimation=async function(file,ext,target){
    if(file.size>LIMIT)throw Error('These files are limited to 50 MB.');
    if(ext==='sb3'||ext==='sb2'||ext==='sprite3')return scratch(file,ext,target);
    const list=await (ext==='tgs'?readTgs:readDotLottie)(file);
    if(target==='json'){
      if(list.length===1)return out(JSON.stringify(list[0].data)+'\n','application/json');
      return out(JSON.stringify(Object.fromEntries(list.map(a=>[a.name,a.data])))+'\n','application/json');
    }
    return draw(list[0].data,target);
  };
})();
