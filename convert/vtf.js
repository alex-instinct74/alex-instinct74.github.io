// Valve Texture Format (.vtf, Source engine): full-size frames and cube faces to PNG, read on this device
(function(){
  const LIMIT=200*1024*1024;
  const bad=m=>{throw Error(m||'This texture file is damaged or cut off.');};
  const CRC=Array.from({length:256},(_,n)=>{for(let k=0;k<8;k++)n=n&1?0xedb88320^(n>>>1):n>>>1;return n>>>0;});
  function chunk(type,data){const out=new Uint8Array(data.length+12),v=new DataView(out.buffer);v.setUint32(0,data.length);for(let i=0;i<4;i++)out[4+i]=type.charCodeAt(i);out.set(data,8);let c=0xffffffff;for(let i=4;i<out.length-4;i++)c=CRC[(c^out[i])&255]^(c>>>8);v.setUint32(out.length-4,(c^0xffffffff)>>>0);return out;}
  // written by hand so that colour under zero alpha (masks) survives; a canvas would discard it
  async function png(w,h,rgba){
    const rows=new Uint8Array((w*4+1)*h);for(let y=0;y<h;y++)rows.set(rgba.subarray(y*w*4,(y+1)*w*4),y*(w*4+1)+1);
    const packed=new Uint8Array(await new Response(new Blob([rows]).stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer());
    const head=new Uint8Array(13),v=new DataView(head.buffer);v.setUint32(0,w);v.setUint32(4,h);head[8]=8;head[9]=6;
    return new Blob([Uint8Array.of(137,80,78,71,13,10,26,10),chunk('IHDR',head),chunk('IDAT',packed),chunk('IEND',new Uint8Array(0))],{type:'image/png'});
  }
  // id: [name, bytes per pixel, channel order] ; block formats give bytes per 4x4 block
  const PLAIN={0:[4,'rgba'],1:[4,'abgr'],2:[3,'rgb'],3:[3,'bgr'],4:[2,'565r'],5:[1,'l'],6:[2,'la'],8:[1,'a'],12:[4,'bgra'],16:[4,'bgrx'],17:[2,'565b'],18:[2,'x1555'],19:[2,'4444'],21:[2,'a1555']};
  const BLOCK={13:8,14:16,15:16,20:8};
  const NAMES={0:'RGBA8888',1:'ABGR8888',2:'RGB888',3:'BGR888',4:'RGB565',5:'I8',6:'IA88',8:'A8',12:'BGRA8888',13:'DXT1',14:'DXT3',15:'DXT5',16:'BGRX8888',17:'BGR565',18:'BGRX5551',19:'BGRA4444',20:'DXT1 with 1-bit alpha',21:'BGRA5551'};
  const size=(f,w,h)=>BLOCK[f]?Math.max(1,(w+3)>>2)*Math.max(1,(h+3)>>2)*BLOCK[f]:w*h*PLAIN[f][0];
  const x5=v=>(v<<3)|(v>>2),x6=v=>(v<<2)|(v>>4);
  function plain(src,w,h,kind){
    const out=new Uint8Array(w*h*4),n=w*h,bpp=src.length/n;
    for(let i=0,s=0,d=0;i<n;i++,s+=bpp,d+=4){
      let r,g,b,a=255;
      if(kind==='l'){r=g=b=src[s];}else if(kind==='la'){r=g=b=src[s];a=src[s+1];}else if(kind==='a'){r=g=b=0;a=src[s];}
      else if(bpp===2){const p=src[s]|(src[s+1]<<8);
        if(kind==='565r'){r=x5(p&31);g=x6((p>>5)&63);b=x5(p>>11);}
        else if(kind==='565b'){b=x5(p&31);g=x6((p>>5)&63);r=x5(p>>11);}
        else if(kind==='4444'){b=(p&15)*17;g=((p>>4)&15)*17;r=((p>>8)&15)*17;a=(p>>12)*17;}
        else{b=x5(p&31);g=x5((p>>5)&31);r=x5((p>>10)&31);if(kind==='a1555')a=p&0x8000?255:0;}
      }else{const at=c=>src[s+kind.indexOf(c)];r=at('r');g=at('g');b=at('b');if(kind.includes('a'))a=at('a');}
      out[d]=r;out[d+1]=g;out[d+2]=b;out[d+3]=a;
    }
    return out;
  }
  function blocks(src,w,h,f){
    const out=new Uint8Array(w*h*4),dv=new DataView(src.buffer,src.byteOffset,src.byteLength);let o=0;
    for(let by=0;by<h;by+=4)for(let bx=0;bx<w;bx+=4){
      let alpha=null;
      if(f===14){alpha=[];for(let i=0;i<16;i++)alpha.push(((src[o+(i>>1)]>>((i&1)*4))&15)*17);o+=8;}
      else if(f===15){const a0=src[o],a1=src[o+1],t=[a0,a1];if(a0>a1)for(let i=1;i<7;i++)t.push(((7-i)*a0+i*a1)/7|0);else{for(let i=1;i<5;i++)t.push(((5-i)*a0+i*a1)/5|0);t.push(0,255);}
        let bits=0n;for(let i=7;i>=2;i--)bits=(bits<<8n)|BigInt(src[o+i]);alpha=Array.from({length:16},(_,i)=>t[Number((bits>>BigInt(3*i))&7n)]);o+=8;}
      const c0=dv.getUint16(o,true),c1=dv.getUint16(o+2,true),idx=dv.getUint32(o+4,true);o+=8;
      const rgb=c=>[x5(c>>11),x6((c>>5)&63),x5(c&31),255],p=rgb(c0),q=rgb(c1),t=[p,q];
      if(c0>c1||f===14||f===15){t.push(p.map((v,i)=>(2*v+q[i])/3|0),p.map((v,i)=>(v+2*q[i])/3|0));}
      else t.push(p.map((v,i)=>(v+q[i])>>1),[0,0,0,f===20?0:255]);
      for(let i=0;i<16;i++){const x=bx+(i&3),y=by+(i>>2);if(x>=w||y>=h)continue;const c=t[(idx>>>(2*i))&3],d=(y*w+x)*4;out[d]=c[0];out[d+1]=c[1];out[d+2]=c[2];out[d+3]=alpha?alpha[i]:c[3];}
    }
    return out;
  }
  function parse(u8){
    const v=new DataView(u8.buffer,u8.byteOffset,u8.byteLength);
    if(u8.length<64||u8[0]!==86||u8[1]!==84||u8[2]!==70||u8[3]!==0)bad('This is not a Valve texture (.vtf) file.');
    const major=v.getUint32(4,true),minor=v.getUint32(8,true);if(major!==7||minor>5)bad('This VTF version is not supported.');
    const header=v.getUint32(12,true),width=v.getUint16(16,true),height=v.getUint16(18,true),flags=v.getUint32(20,true),frames=v.getUint16(24,true),first=v.getUint16(26,true),format=v.getUint32(52,true),mips=u8[56],lowFormat=v.getInt32(57,true),lowW=u8[61],lowH=u8[62],depth=minor>=2?Math.max(1,v.getUint16(63,true)):1;
    if(!PLAIN[format]&&!BLOCK[format])bad('This texture uses a pixel format (number '+format+') that this page does not read.');
    if(!width||!height||!frames||!mips||mips>16||width*height>8192*8192)bad();
    const faces=flags&0x4000?(minor>=1&&minor<5&&first!==0xffff?7:6):1;
    let start=header+(lowW&&lowH&&lowFormat===13?size(13,lowW,lowH):0);
    if(minor>=3){const n=v.getUint32(68,true);if(n>64||80+n*8>u8.length)bad();start=-1;for(let i=0;i<n;i++){const o=80+i*8;if(u8[o]===0x30&&!u8[o+1]&&!u8[o+2])start=v.getUint32(o+4,true);}if(start<0)bad('This texture has no full-size image inside.');}
    // mip levels are stored smallest first, so the full-size images come last
    for(let m=mips-1;m>0;m--)start+=size(format,Math.max(1,width>>m),Math.max(1,height>>m))*frames*faces*Math.max(1,depth>>m);
    const one=size(format,width,height),count=frames*faces*depth;
    if(start+one*count>u8.length)bad();
    return {version:major+'.'+minor,width,height,frames,faces,depth,mips,format,start,one,count};
  }
  window.ConvertVtfCodec={png,blocks};
  window.ConvertVtf=async function(file,target){
    if(file.size>LIMIT)bad('This texture is too large to read here.');
    const u8=new Uint8Array(await file.arrayBuffer()),d=parse(u8);
    const image=i=>{const src=u8.subarray(d.start+i*d.one,d.start+(i+1)*d.one);return png(d.width,d.height,BLOCK[d.format]?blocks(src,d.width,d.height,d.format):plain(src,d.width,d.height,PLAIN[d.format][1]));};
    if(target==='png')return image(0);
    if(d.count>600||d.count*d.width*d.height>2e8)bad('This texture has too many frames to unpack here. Choose PNG for the first one.');
    const zip=new window.JSZip();
    for(let i=0;i<d.count;i++){
      const slice=i%d.depth,face=Math.floor(i/d.depth)%d.faces,frame=Math.floor(i/(d.depth*d.faces));
      zip.file(['frame'+String(frame+1).padStart(3,'0'),d.faces>1?'face'+(face+1):'',d.depth>1?'slice'+String(slice+1).padStart(3,'0'):''].filter(Boolean).join('-')+'.png',await image(i));
    }
    zip.file('info.json',JSON.stringify({version:d.version,width:d.width,height:d.height,frames:d.frames,faces:d.faces,depth:d.depth,mipLevels:d.mips,pixelFormat:NAMES[d.format]},null,1));
    return zip.generateAsync({type:'blob'});
  };
})();
