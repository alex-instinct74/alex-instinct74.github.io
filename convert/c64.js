// Commodore 64 bitmap pictures (Koala, Art Studio, Advanced Art Studio, Doodle) to PNG on this device
(function(){
  const bad=m=>{throw Error(m||'This is not a Commodore 64 picture this converter can read.');};
  // Pepto's measurement of the VIC-II palette
  const PAL='000000 FFFFFF 68372B 70A4B2 6F3D86 588D43 352879 B8C76F 6F4F25 433900 9A6759 444444 6C6C6C 9AD284 6C5EB5 959595'.split(' ').map(h=>[0,2,4].map(i=>parseInt(h.slice(i,i+2),16)));
  // Run-length coding used by .gg and .jj: FE, value, count (0 means 256). The load address is not coded.
  function unpack(b){
    const o=[b[0],b[1]];
    for(let p=2;p<b.length;){
      if(b[p]===0xFE&&p+2<b.length){let c=b[p+2]||256;while(c--)o.push(b[p+1]);p+=3;}
      else o.push(b[p++]);
      if(o.length>20000)bad('This compressed picture expands too far.');
    }
    return Uint8Array.from(o);
  }
  // 40x25 cells of 8x8. Multicolor pixels are two screen pixels wide.
  function draw(bitmap,screen,color,background){
    const c=document.createElement('canvas');c.width=320;c.height=200;
    const g=c.getContext('2d'),img=g.createImageData(320,200),o=img.data;
    for(let y=0;y<200;y++)for(let x=0;x<320;x++){
      const cell=(y>>3)*40+(x>>3),byte=bitmap[cell*8+(y&7)];let n;
      if(color){
        const v=(byte>>(6-(x&6)))&3;
        n=v===0?background:v===1?screen[cell]>>4:v===2?screen[cell]&15:color[cell]&15;
      }else n=(byte>>(7-(x&7)))&1?screen[cell]>>4:screen[cell]&15;
      const q=(y*320+x)*4;o.set(PAL[n&15],q);o[q+3]=255;
    }
    g.putImageData(img,0,0);
    return new Promise((res,rej)=>c.toBlob(x=>x?res(x):rej(Error('Could not write the PNG.')),'image/png'));
  }
  window.ConvertC64=async function(file,ext){
    if(file.size>20000)bad('This file is too large to be a Commodore 64 picture.');
    let b=new Uint8Array(await file.arrayBuffer());
    const part=(a,n)=>b.subarray(a,a+n);
    const koala=()=>draw(part(2,8000),part(8002,1000),part(9002,1000),b[10002]);
    const doodle=()=>draw(part(1026,8000),part(2,1000),null);
    if(ext==='gg'){b=unpack(b);if(b.length<10003)bad();return koala();}
    if(ext==='jj'){b=unpack(b);if(b.length<9026)bad();return doodle();}
    // The same extensions are used for several layouts, so the exact length decides.
    const n=b.length;
    if(ext==='dd'){if(n!==9026&&n!==9218)bad();return doodle();}
    if(n===10003)return koala();
    if(n===10018)return draw(part(2,8000),part(8002,1000),part(9018,1000),b[9003]);
    if(ext==='art'||ext==='aas'||ext==='ocp'){
      if(n===9002||n===9009)return draw(part(2,8000),part(8002,1000),null);
    }
    bad();
  };
})();
