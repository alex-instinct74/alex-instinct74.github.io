// JNG (JPEG Network Graphics) to PNG, keeping the separate alpha channel
(function(){
  const bad=m=>{throw Error(m||'This JNG image is damaged or cut off.');};
  const table=new Uint32Array(256).map((_,n)=>{for(let k=0;k<8;k++)n=n&1?0xedb88320^(n>>>1):n>>>1;return n;});
  function chunk(type,data){
    const out=new Uint8Array(12+data.length),v=new DataView(out.buffer);
    v.setUint32(0,data.length);for(let i=0;i<4;i++)out[4+i]=type.charCodeAt(i);out.set(data,8);
    let c=0xffffffff;for(let i=4;i<8+data.length;i++)c=table[(c^out[i])&255]^(c>>>8);
    v.setUint32(8+data.length,(c^0xffffffff)>>>0);return out;
  }
  window.ConvertJng=async file=>{
    if(file.size>64<<20)bad('JNG images are limited to 64 MB.');
    const b=new Uint8Array(await file.arrayBuffer()),v=new DataView(b.buffer);
    if(b.length<36||b[0]!==0x8b||String.fromCharCode(b[1],b[2],b[3])!=='JNG')bad('This is not a JNG image.');
    let head=null,first=true;const color=[],alphaJpg=[],alphaPng=[];
    for(let p=8;p+12<=b.length;){
      const n=v.getUint32(p),type=String.fromCharCode(...b.subarray(p+4,p+8));
      if(p+12+n>b.length)bad();const d=b.subarray(p+8,p+8+n);p+=12+n;
      if(type==='JHDR'){if(n<16)bad();head=d;}
      else if(type==='JSEP')first=false; // a second, 12-bit copy follows; the 8-bit one is used
      else if(type==='JDAT'){if(first)color.push(d);}
      else if(type==='JDAA')alphaJpg.push(d);
      else if(type==='IDAT')alphaPng.push(d);
      else if(type==='IEND')break;
    }
    if(!head||!color.length)bad();
    const hv=new DataView(head.buffer,head.byteOffset),w=hv.getUint32(0),h=hv.getUint32(4),kind=head[8];
    if(!(w>0&&h>0&&w<=16384&&h<=16384&&w*h<=1<<25))bad();
    if(head[9]===12)bad('12-bit JNG images are not supported.');
    const read=async(parts,mime)=>{
      const bmp=await createImageBitmap(new Blob(parts,{type:mime}),{colorSpaceConversion:'none',premultiplyAlpha:'none',imageOrientation:'none'}).catch(()=>bad());
      if(bmp.width!==w||bmp.height!==h)bad();
      const c=document.createElement('canvas');c.width=w;c.height=h;const x=c.getContext('2d');x.drawImage(bmp,0,0);
      return {c,x,px:x.getImageData(0,0,w,h)};
    };
    const main=await read(color,'image/jpeg');
    if(kind===12||kind===14){
      let a;
      if(head[13]===8){if(!alphaJpg.length)bad();a=await read(alphaJpg,'image/jpeg');}
      else{
        if(!alphaPng.length)bad();
        const ih=new Uint8Array(13),iv=new DataView(ih.buffer);iv.setUint32(0,w);iv.setUint32(4,h);ih[8]=head[12];ih[11]=head[14];ih[12]=head[15];
        a=await read([new Uint8Array([137,80,78,71,13,10,26,10]),chunk('IHDR',ih),...alphaPng.map(d=>chunk('IDAT',d)),chunk('IEND',new Uint8Array(0))],'image/png');
      }
      const px=main.px.data,al=a.px.data;for(let i=0;i<px.length;i+=4)px[i+3]=al[i];
      main.x.putImageData(main.px,0,0);
    }
    return new Promise((ok,no)=>main.c.toBlob(x=>x?ok(x):no(Error('The picture could not be saved.')),'image/png'));
  };
})();
