// Portable FloatMap (.pfm: depth maps, stereo disparity, HDR dumps) to PNG on this device
(function(){
  const bad=m=>{throw Error(m||'This is not a PFM image (a Windows printer font metrics .pfm is a different file).');};
  window.ConvertPfm=async function(file){
    if(file.size>192*1024*1024)bad('This PFM image is too large.');
    const b=new Uint8Array(await file.arrayBuffer());
    const head=String.fromCharCode.apply(null,b.subarray(0,200));
    const m=/^P([Ff])[ \t\r\n]+(\d{1,5})[ \t\r\n]+(\d{1,5})[ \t\r\n]+([-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?)(?:\r\n|[ \t\n])/.exec(head);
    if(!m)bad();
    const ch=m[1]==='F'?3:1,w=+m[2],h=+m[3],le=+m[4]<0;
    if(!w||!h||w*h>40000000||+m[4]===0)bad('Unsupported PFM size or scale.');
    const need=w*h*ch*4,start=m[0].length;
    if(b.length-start<need)bad('This PFM image is cut off.');
    const d=new DataView(b.buffer,start,need);
    let min=Infinity,max=-Infinity;
    for(let i=0;i<need;i+=4){const v=d.getFloat32(i,le);if(Number.isFinite(v)){if(v<min)min=v;if(v>max)max=v;}}
    if(min===Infinity)bad('This PFM image has no usable values.');
    // 0..1 images keep their values; anything outside that range is stretched to fit
    let lo=0,hi=1;
    if(max>1.0001||max<=0){lo=Math.min(min,0);hi=max>lo?max:lo+1;}
    const c=document.createElement('canvas');c.width=w;c.height=h;
    const g=c.getContext('2d'),img=g.createImageData(w,h),o=img.data;
    for(let y=0;y<h;y++){
      const row=(h-1-y)*w;   // PFM stores the bottom row first
      for(let x=0;x<w;x++){
        const q=(y*w+x)*4,s=(row+x)*ch*4;
        for(let k=0;k<3;k++){let v=d.getFloat32(s+(ch===3?k*4:0),le);v=Number.isNaN(v)?0:(v-lo)/(hi-lo);o[q+k]=Math.round(Math.min(1,Math.max(0,v))*255);}
        o[q+3]=255;
      }
    }
    g.putImageData(img,0,0);
    return new Promise((res,rej)=>c.toBlob(x=>x?res(x):rej(Error('Could not write the PNG.')),'image/png'));
  };
})();
