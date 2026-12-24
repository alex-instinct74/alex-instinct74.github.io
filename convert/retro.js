// Atari ST DEGAS (.pi1, .pi3) and MacPaint (.mac, .pntg) pictures to PNG on this device
(function(){
  const bad=m=>{throw Error(m||'This picture file is damaged or cut off.');};
  function png(w,h,paint){
    const c=document.createElement('canvas');c.width=w;c.height=h;
    const g=c.getContext('2d'),img=g.createImageData(w,h),o=img.data;
    for(let y=0;y<h;y++)for(let x=0;x<w;x++){const q=(y*w+x)*4,rgb=paint(x,y);o[q]=rgb[0];o[q+1]=rgb[1];o[q+2]=rgb[2];o[q+3]=255;}
    g.putImageData(img,0,0);
    return new Promise((res,rej)=>c.toBlob(x=>x?res(x):rej(Error('Could not write the PNG.')),'image/png'));
  }
  const WHITE=[255,255,255],BLACK=[0,0,0];
  function degas(b,ext){
    const d=new DataView(b.buffer),res=b.length>=2?d.getUint16(0):-1,want=ext==='pi1'?0:2;
    if(b.length<32034||b.length>32128||res!==want)bad('This is not an uncompressed DEGAS .'+ext+' picture.');
    const words=Array.from({length:16},(_,i)=>d.getUint16(2+i*2));
    if(want===2)return png(640,400,(x,y)=>b[34+y*80+(x>>3)]&(128>>(x&7))?BLACK:WHITE);
    // STE palettes add a fourth, least significant bit stored above the other three
    const ste=words.some(v=>v&0x888);
    const level=n=>ste?Math.round((((n&7)<<1)|(n>>3))*255/15):Math.round((n&7)*255/7);
    const pal=words.map(v=>[level((v>>8)&15),level((v>>4)&15),level(v&15)]);
    return png(320,200,(x,y)=>{
      const group=34+y*160+(x>>4)*8,bit=15-(x&15);let n=0;
      for(let p=0;p<4;p++)n|=((d.getUint16(group+p*2)>>bit)&1)<<p;
      return pal[n];
    });
  }
  function macpaint(b){
    const tag=b.length>128&&String.fromCharCode(...b.subarray(65,69))==='PNTG';
    let p=tag&&b[0]===0?128:0;
    if(b.length<p+512+1440||b[p]||b[p+1]||b[p+2]||b[p+3]>3)bad('This is not a MacPaint picture.');
    p+=512;
    const out=new Uint8Array(72*720);
    for(let y=0;y<720;y++){
      let o=y*72;const end=o+72;
      while(o<end){
        if(p>=b.length)bad();
        const n=b[p++];
        if(n<128){const c=n+1;if(p+c>b.length||o+c>end)bad();out.set(b.subarray(p,p+c),o);p+=c;o+=c;}
        else if(n>128){const c=257-n;if(p>=b.length||o+c>end)bad();out.fill(b[p++],o,o+c);o+=c;}
      }
    }
    return png(576,720,(x,y)=>out[y*72+(x>>3)]&(128>>(x&7))?BLACK:WHITE);
  }
  window.ConvertRetro=async function(file,ext){
    if(file.size>1024*1024)bad('This file is too large to be this kind of picture.');
    const b=new Uint8Array(await file.arrayBuffer());
    return ext==='pi1'||ext==='pi3'?degas(b,ext):macpaint(b);
  };
})();
