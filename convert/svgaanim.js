// SVGA animations (.svga, 1.x and 2.x), drawn frame by frame on this device into a GIF or PNG frames.
(function(){
  const bad=m=>{throw Error(m||'This is not a readable SVGA animation.');};
  const utf=new TextDecoder();
  // just enough protocol buffers for the SVGA 2 movie message
  function fields(b){
    const out=[],v=new DataView(b.buffer,b.byteOffset,b.byteLength);let p=0;
    const varint=()=>{let x=0,m=1,c;do{if(p>=b.length)bad('This animation is cut short.');c=b[p++];x+=(c&127)*m;m*=128;}while(c&128&&m<2**63);return x;};
    while(p<b.length){
      const key=varint(),n=Math.floor(key/8),w=key&7;
      if(w===0)out.push([n,varint()]);
      else if(w===2){const len=varint();if(p+len>b.length)bad('This animation is cut short.');out.push([n,b.subarray(p,p+len)]);p+=len;}
      else if(w===5){if(p+4>b.length)bad();out.push([n,v.getFloat32(p,true)]);p+=4;}
      else if(w===1){p+=8;}
      else bad();
    }
    return out;
  }
  const get=(f,n,d)=>{for(const e of f)if(e[0]===n)return e[1];return d;},every=(f,n)=>f.filter(e=>e[0]===n).map(e=>e[1]);
  const str=(f,n)=>{const v=get(f,n);return v?utf.decode(v):'';};
  const floats=(m,count)=>{const f=m?fields(m):[];return Array.from({length:count},(_,i)=>get(f,i+1,0));};
  const matrix=m=>{if(!m)return null;return floats(m,6);};
  function shape(m){
    const f=fields(m),type=['shape','rect','ellipse','keep'][get(f,1,0)];
    const s={type,transform:matrix(get(f,11))};
    if(type==='shape'){const a=get(f,2);s.d=a?str(fields(a),1):'';}
    if(type==='rect')s.args=floats(get(f,3),5);
    if(type==='ellipse')s.args=floats(get(f,4),4);
    const st=get(f,10);
    if(st){const t=fields(st),colour=n=>{const c=get(t,n);return c?floats(c,4):null;};
      s.fill=colour(1);s.stroke=colour(2);s.width=get(t,3,0);s.cap=['butt','round','square'][get(t,4,0)];s.join=['miter','round','bevel'][get(t,5,0)];s.miter=get(t,6,0);s.dash=[get(t,7,0),get(t,8,0),get(t,9,0)];}
    return s;
  }
  function protobuf(bytes){
    const top=fields(bytes),params=fields(get(top,2)||new Uint8Array());
    const images={};for(const e of every(top,3)){const f=fields(e);images[str(f,1)]=get(f,2);}
    let total=0;
    const sprites=every(top,4).map(m=>{
      const f=fields(m),frames=every(f,2).map(x=>{
        const g=fields(x),alpha=get(g,1,0);
        if(++total>400000)bad('This animation has too many layers to convert here.');
        if(!alpha)return {alpha:0,shapes:every(g,5).map(shape)};
        return {alpha,layout:floats(get(g,2),4),transform:matrix(get(g,3))||[1,0,0,1,0,0],clip:str(g,4),shapes:every(g,5).map(shape)};
      });
      return {key:str(f,1),matte:str(f,3),frames};
    });
    return {width:get(params,1,0),height:get(params,2,0),fps:get(params,3,20),frames:get(params,4,0),images,sprites,audios:every(top,5).map(a=>str(fields(a),1))};
  }
  // SVGA 1.x: a ZIP holding movie.spec (JSON) and PNG files
  async function legacy(buf){
    const zip=await window.JSZip.loadAsync(buf),spec=zip.file('movie.spec');
    if(!spec){const bin=zip.file('movie.binary');if(bin)return protobuf(await bin.async('uint8array'));bad();}
    const j=JSON.parse(await spec.async('string')),mv=j.movie||{};
    const images={};let size=0;
    for(const key of new Set([...Object.keys(j.images||{}),...(j.sprites||[]).map(s=>s.imageKey)])){
      if(!key)continue;const named=j.images&&j.images[key];
      const f=(named&&(zip.file(named)||zip.file(named+'.png')))||zip.file(key+'.png')||zip.file(key);
      if(f){images[key]=await f.async('uint8array');size+=images[key].length;if(size>150e6)bad('The pictures in this animation are too large.');}
    }
    const m=t=>t?[+t.a||0,+t.b||0,+t.c||0,+t.d||0,+t.tx||0,+t.ty||0]:null;
    const sprites=(j.sprites||[]).map(s=>({key:s.imageKey||'',matte:s.matteKey||'',frames:(s.frames||[]).map(x=>{
      const shapes=(x.shapes||[]).map(h=>{const a=h.args||{},st=h.styles||{};return {type:h.type,d:a.d,args:h.type==='rect'?[a.x,a.y,a.width,a.height,a.cornerRadius].map(v=>+v||0):[a.x,a.y,a.radiusX,a.radiusY].map(v=>+v||0),transform:m(h.transform),fill:st.fill,stroke:st.stroke,width:+st.strokeWidth||0,cap:st.lineCap,join:st.lineJoin,miter:st.miterLimit,dash:st.lineDash};});
      const l=x.layout||{};
      return {alpha:+x.alpha||0,layout:[+l.x||0,+l.y||0,+l.width||0,+l.height||0],transform:m(x.transform)||[1,0,0,1,0,0],clip:x.clipPath||'',shapes};
    })}));
    const box=mv.viewBox||{};
    return {width:+box.width,height:+box.height,fps:+mv.fps||20,frames:+mv.frames||0,images,sprites,audios:[]};
  }
  const isAudio=b=>b&&((b[0]===73&&b[1]===68&&b[2]===51)||(b[0]===255&&(b[1]&0xe0)===0xe0));
  async function load(file){
    if(file.size>40*1024*1024)bad('This animation is too large (40 MB limit).');
    const buf=new Uint8Array(await file.arrayBuffer());
    let movie;
    if(buf[0]===80&&buf[1]===75)movie=await legacy(buf);
    else{
      let raw;
      try{
        const reader=new Blob([buf]).stream().pipeThrough(new DecompressionStream('deflate')).getReader(),parts=[];let n=0;
        for(;;){const {done,value}=await reader.read();if(done)break;n+=value.length;if(n>200e6){reader.cancel();bad('This animation unpacks to too much data.');}parts.push(value);}
        raw=new Uint8Array(await new Blob(parts).arrayBuffer());
      }catch(e){bad(e.message&&/too much/.test(e.message)?e.message:undefined);}
      movie=protobuf(raw);
    }
    movie.width=Math.round(movie.width);movie.height=Math.round(movie.height);
    movie.frames=movie.frames||Math.max(0,...movie.sprites.map(s=>s.frames.length));
    if(!(movie.width>0&&movie.height>0&&movie.width<=4096&&movie.height<=4096)||!(movie.frames>0&&movie.frames<=3000)||!movie.sprites.length)bad('This animation has no drawable frames or is out of range.');
    movie.pictures={};movie.sounds={};
    for(const [key,bytes] of Object.entries(movie.images)){
      if(!bytes||!bytes.length)continue;
      if(isAudio(bytes)){movie.sounds[key]=bytes;continue;}
      try{movie.pictures[key]=await createImageBitmap(new Blob([bytes]));}catch(e){}
    }
    return movie;
  }
  const rgba=c=>'rgba('+[0,1,2].map(i=>Math.round((+c[i]||0)*255)).join(',')+','+(c[3]===undefined?1:+c[3])+')';
  function shapes(g,list){
    for(const s of list){
      let path;
      if(s.type==='shape'){if(!s.d)continue;path=new Path2D(s.d);}
      else if(s.type==='rect'){const [x,y,w,h,r]=s.args,k=Math.max(0,Math.min(r,w/2,h/2));path=new Path2D();if(k){path.moveTo(x+k,y);path.arcTo(x+w,y,x+w,y+h,k);path.arcTo(x+w,y+h,x,y+h,k);path.arcTo(x,y+h,x,y,k);path.arcTo(x,y,x+w,y,k);path.closePath();}else path.rect(x,y,w,h);}
      else if(s.type==='ellipse'){const [x,y,rx,ry]=s.args;path=new Path2D();path.ellipse(x,y,Math.abs(rx),Math.abs(ry),0,0,Math.PI*2);}
      else continue;
      g.save();
      if(s.transform)g.transform(...s.transform);
      if(s.fill){g.fillStyle=rgba(s.fill);g.fill(path);}
      if(s.stroke&&s.width>0){
        g.strokeStyle=rgba(s.stroke);g.lineWidth=s.width;g.lineCap=s.cap||'butt';g.lineJoin=s.join||'miter';if(s.miter>0)g.miterLimit=s.miter;
        const d=s.dash;if(d&&(d[0]>0||d[1]>0)){g.setLineDash([Math.max(d[0],1),Math.max(d[1],0.1)]);g.lineDashOffset=d[2]||0;}
        g.stroke(path);
      }
      g.restore();
    }
  }
  // returns a painter for frame number i onto a canvas of the movie's size times scale
  function painter(movie,scale){
    const W=Math.max(1,Math.round(movie.width*scale)),H=Math.max(1,Math.round(movie.height*scale));
    const make=()=>{const c=document.createElement('canvas');c.width=W;c.height=H;return c;};
    const main=make(),g=main.getContext('2d',{willReadFrequently:true});let layer=null;
    // "keep" shapes repeat the last drawing, so resolve them once
    for(const s of movie.sprites){let last=[];for(const f of s.frames){if(f.shapes.length&&f.shapes[0].type==='keep')f.shapes=last;else last=f.shapes;}}
    const draw=(ctx,s,i)=>{
      const f=s.frames[i];if(!f||!(f.alpha>0))return;
      ctx.save();ctx.globalAlpha=Math.min(1,f.alpha);ctx.transform(...f.transform);
      if(f.clip)ctx.clip(new Path2D(f.clip));
      const pic=movie.pictures[s.key]||movie.pictures[s.key.replace(/\.matte$/,'')];
      if(pic){const [, ,w,h]=f.layout;if(w&&h)ctx.drawImage(pic,0,0,w,h);else ctx.drawImage(pic,0,0);}
      shapes(ctx,f.shapes);
      ctx.restore();
    };
    const mattes=new Map(movie.sprites.filter(s=>/\.matte$/.test(s.key)).map(s=>[s.key,s]));
    return {canvas:main,ctx:g,W,H,frame(i){
      g.setTransform(1,0,0,1,0,0);g.clearRect(0,0,W,H);
      for(let n=0;n<movie.sprites.length;n++){
        const s=movie.sprites[n];
        if(/\.matte$/.test(s.key))continue;
        const mask=s.matte&&mattes.get(s.matte);
        if(!mask){g.setTransform(scale,0,0,scale,0,0);draw(g,s,i);continue;}
        // neighbouring layers that share a mask are drawn together, then cut out by it
        layer=layer||make();const l=layer.getContext('2d');
        l.setTransform(1,0,0,1,0,0);l.globalCompositeOperation='source-over';l.clearRect(0,0,W,H);l.setTransform(scale,0,0,scale,0,0);
        let k=n;for(;k<movie.sprites.length&&movie.sprites[k].matte===s.matte;k++)draw(l,movie.sprites[k],i);
        n=k-1;
        l.globalCompositeOperation='destination-in';
        const m=mask.frames[i];
        if(m&&m.alpha>0)draw(l,mask,i);else l.clearRect(-1e5,-1e5,2e5,2e5);
        g.setTransform(1,0,0,1,0,0);g.drawImage(layer,0,0);
      }
      return main;
    }};
  }
  const png=c=>new Promise((res,rej)=>c.toBlob(b=>b?res(b):rej(Error('A frame could not be saved.')),'image/png'));
  async function frames(movie){
    if(movie.width*movie.height*movie.frames>6e8)bad('This animation is too large to export as frames.');
    const p=painter(movie,1),zip=new window.JSZip();let size=0;
    for(let i=0;i<movie.frames;i++){const b=await png(p.frame(i));size+=b.size;if(size>300e6)bad('The frames are too large to pack here. Try GIF.');zip.file('frame_'+String(i+1).padStart(4,'0')+'.png',b);}
    let n=0;for(const bytes of Object.values(movie.sounds))zip.file('audio_'+(++n)+'.mp3',bytes);
    return await zip.generateAsync({type:'blob',compression:'STORE'});
  }
  async function gif(movie,quantize){
    // scaled down when needed so that the file stays a usable size
    const scale=Math.min(1,600/Math.max(movie.width,movie.height),Math.sqrt(4e7/(movie.width*movie.height*movie.frames)));
    const p=painter(movie,scale),lib=window.omggif||window,out=[];
    const writer=new lib.GifWriter(out,p.W,p.H,{loop:0});
    const fps=movie.fps>0?movie.fps:20,step=Math.max(1,Math.ceil(fps/50));
    for(let i=0,done=0;i<movie.frames;i+=step){
      p.frame(i);
      const data=p.ctx.getImageData(0,0,p.W,p.H).data,q=quantize(data,p.W*p.H);
      const end=Math.round(Math.min(movie.frames,i+step)*100/fps),delay=Math.max(2,end-done);done=end;
      writer.addFrame(0,0,p.W,p.H,q.index,{palette:q.palette,delay,transparent:0,disposal:2});
      if(out.length>60e6)bad('This animation makes too large a GIF. Try the PNG frames.');
      if(i%8===0)await new Promise(r=>setTimeout(r));
    }
    return new Blob([Uint8Array.from(out.slice(0,writer.end()))],{type:'image/gif'});
  }
  window.ConvertSvgaAnim=async function(file,target,quantize){
    const movie=await load(file);
    return target==="gif"?gif(movie,quantize):frames(movie);
  };
  window.ConvertSvgaAnim.load=load;window.ConvertSvgaAnim.painter=painter;
})();
