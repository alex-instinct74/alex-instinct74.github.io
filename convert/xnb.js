// XNB game assets (XNA, MonoGame, Stardew Valley mods): textures and sprite fonts to PNG, sound effects to WAV
(function(){
  const bad=m=>{throw Error(m||'This .xnb file is damaged or cut off.');};
  function unwrap(b){
    if(b.length<14||b[0]!==88||b[1]!==78||b[2]!==66)bad('This is not an XNB game asset.');
    const version=b[4],flags=b[5],d=new DataView(b.buffer,b.byteOffset);
    if(version<1||version>5)bad('This XNB version is not supported.');
    if(d.getUint32(6,true)!==b.length)bad();
    if(!(flags&0xC0))return {version,data:b.subarray(10)};
    const size=d.getUint32(10,true);if(!size||size>256<<20)bad();
    let data;
    if(flags&0x80){
      const r=new window.XnbCodec.BufferReader(b.buffer);r.bytePosition=14;
      const log=console.log;console.log=()=>{};
      try{data=new Uint8Array(window.XnbCodec.Presser.decompress(r,b.length-14,size));}catch(e){bad();}finally{console.log=log;}
    }else{data=new Uint8Array(size);window.XnbCodec.decompressBlock(b.subarray(14),data);}
    if(data.length<size)bad();
    return {version,data};
  }
  function dxt(src,w,h,kind){
    const out=new Uint8ClampedArray(w*h*4),step=kind===1?8:16;
    if(src.length<Math.ceil(w/4)*Math.ceil(h/4)*step)bad();
    const c565=v=>[(v>>11)*255/31,(v>>5&63)*255/63,(v&31)*255/31];
    let p=0;
    for(let by=0;by<h;by+=4)for(let bx=0;bx<w;bx+=4,p+=step){
      const c=p+step-8,a=src[c]|src[c+1]<<8,b=src[c+2]|src[c+3]<<8,x=c565(a),y=c565(b);
      const four=kind!==1||a>b;
      const pal=[[...x,255],[...y,255],
        four?[0,1,2].map(i=>(2*x[i]+y[i])/3).concat(255):[0,1,2].map(i=>(x[i]+y[i])/2).concat(255),
        four?[0,1,2].map(i=>(x[i]+2*y[i])/3).concat(255):[0,0,0,0]];
      let alpha=null;
      if(kind===3)alpha=i=>(src[p+(i>>1)]>>(i&1?4:0)&15)*17;
      if(kind===5){
        const a0=src[p],a1=src[p+1],t=[a0,a1];
        if(a0>a1)for(let i=1;i<7;i++)t.push(((7-i)*a0+i*a1)/7);else{for(let i=1;i<5;i++)t.push(((5-i)*a0+i*a1)/5);t.push(0,255);}
        alpha=i=>{const bit=i*3,o=p+2+(bit>>3);return t[(src[o]|(o+1<p+8?src[o+1]<<8:0))>>(bit&7)&7];};
      }
      for(let i=0;i<16;i++){
        const px=bx+(i&3),py=by+(i>>2);if(px>=w||py>=h)continue;
        const col=pal[src[c+4+(i>>2)]>>(i&3)*2&3],o=(py*w+px)*4;
        out[o]=col[0];out[o+1]=col[1];out[o+2]=col[2];out[o+3]=alpha?alpha(i):col[3];
      }
    }
    return out;
  }
  function parse(file){
    const {version,data}=unwrap(file),d=new DataView(data.buffer,data.byteOffset,data.byteLength);
    let p=0;
    const need=n=>{if(p+n>data.length)bad();const s=data.subarray(p,p+n);p+=n;return s;};
    const seven=()=>{let v=0,s=0,c;do{c=need(1)[0];v|=(c&127)<<s;s+=7;}while(c&128&&s<35);return v;};
    const i32=()=>{need(4);return d.getInt32(p-4,true);};
    const count=seven();if(count<1||count>64)bad();
    const readers=[];
    for(let i=0;i<count;i++){readers.push(new TextDecoder().decode(need(seven())));i32();}
    if(version>=4||data[p]===0)seven(); // shared resource count
    const nameOf=id=>{const r=readers[id-1];if(!r)bad();return r.split(',')[0].split('.').pop().split('`')[0];};
    const kind=nameOf(seven());
    function texture(){
      const format=i32(),w=i32(),h=i32(),mips=i32();
      if(w<1||h<1||w>8192||h>8192||mips<1||mips>16)bad();
      const src=need(i32()>>>0);
      const table=version>=5?{0:'rgba',4:1,5:3,6:5}:{1:'bgra',28:1,30:3,32:5};
      const f=table[format];if(f===undefined)bad('This texture uses a pixel format that is not supported ('+format+').');
      let px;
      if(typeof f==='number')px=dxt(src,w,h,f);
      else{
        if(src.length<w*h*4)bad();px=new Uint8ClampedArray(src.slice(0,w*h*4));
        if(f==='bgra')for(let i=0;i<px.length;i+=4){const t=px[i];px[i]=px[i+2];px[i+2]=t;}
      }
      // XNA stores colors premultiplied by alpha; undo that when the pixels are consistent with it
      let pre=true;for(let i=0;i<px.length;i+=4){const a=px[i+3];if(a<255&&(px[i]>a||px[i+1]>a||px[i+2]>a)){pre=false;break;}}
      if(pre&&version>=4)for(let i=0;i<px.length;i+=4){const a=px[i+3];if(a&&a<255){px[i]=px[i]*255/a;px[i+1]=px[i+1]*255/a;px[i+2]=px[i+2]*255/a;}}
      return {png:{w,h,px}};
    }
    if(kind==='Texture2DReader')return texture();
    if(kind==='SpriteFontReader'){if(nameOf(seven())!=='Texture2DReader')bad();return texture();}
    if(kind==='SoundEffectReader'){
      const flen=i32();if(flen<16||flen>1024)bad();
      const fmt=need(flen).slice(),len=i32()>>>0,pcm=need(len);
      const tag=fmt[0]|fmt[1]<<8;
      if(tag!==1&&tag!==2&&tag!==3)bad('This sound effect uses a codec that is not supported (Xbox XMA and similar).');
      const pad=n=>n+(n&1),h=new Uint8Array(20+pad(flen)+8),v=new DataView(h.buffer);
      h.set([82,73,70,70]);v.setUint32(4,h.length-8+pad(len),true);h.set([87,65,86,69,102,109,116,32],8);v.setUint32(16,flen,true);h.set(fmt,20);
      h.set([100,97,116,97],20+pad(flen));v.setUint32(24+pad(flen),len,true);
      return {wav:new Blob([h,pcm,new Uint8Array(len&1)],{type:'audio/wav'})};
    }
    bad('This XNB holds '+kind.replace(/Reader$/,'')+' data. Only textures, sprite fonts and sound effects can be converted.');
  }
  window.ConvertXnb=async(file,target)=>{
    if(file.size>64<<20)bad('XNB files are limited to 64 MB.');
    const r=parse(new Uint8Array(await file.arrayBuffer()));
    if(target==='wav'){if(!r.wav)bad('This XNB holds a picture, not a sound. Pick .png instead.');return r.wav;}
    if(!r.png)bad('This XNB holds a sound, not a picture. Pick .wav instead.');
    const c=document.createElement('canvas');c.width=r.png.w;c.height=r.png.h;
    c.getContext('2d').putImageData(new ImageData(r.png.px,r.png.w,r.png.h),0,0);
    return new Promise((ok,no)=>c.toBlob(b=>b?ok(b):no(Error('The picture could not be saved.')),'image/png'));
  };
})();
