// Atari ST DEGAS (.pi1-.pi3, .pc1-.pc3), NEOchrome (.neo), Tiny (.tny), Spectrum 512 (.spu), ZX Spectrum (.scr, .sna, .z80) and MacPaint (.mac, .pntg) pictures to PNG on this device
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
  // Draw a 32,000-byte Atari ST screen. Medium resolution pixels are twice as tall as wide.
  function screen(s,res,words){
    if(res===2)return png(640,400,(x,y)=>s[y*80+(x>>3)]&(128>>(x&7))?BLACK:WHITE);
    // STE palettes add a fourth, least significant bit stored above the other three
    const ste=words.some(v=>v&0x888);
    const level=n=>ste?Math.round((((n&7)<<1)|(n>>3))*255/15):Math.round((n&7)*255/7);
    const pal=words.map(v=>[level((v>>8)&15),level((v>>4)&15),level(v&15)]);
    const planes=res?2:4;
    return png(res?640:320,res?400:200,(x,y)=>{
      const group=(res?y>>1:y)*160+(x>>4)*planes*2,bit=15-(x&15);let n=0;
      for(let p=0;p<planes;p++)n|=((((s[group+p*2]<<8)|s[group+p*2+1])>>bit)&1)<<p;
      return pal[n];
    });
  }
  // DEGAS Elite compression: PackBits, one scanline and one bit plane at a time
  function unpack(b,res){
    const out=new Uint8Array(32000),lines=res===2?400:200,planes=res===0?4:res===1?2:1,width=res===0?40:80,row=new Uint8Array(width);
    let p=34;
    for(let y=0;y<lines;y++)for(let pl=0;pl<planes;pl++){
      let o=0;
      while(o<width){
        if(p>=b.length)bad();
        const n=b[p++];
        if(n<128){const c=n+1;if(p+c>b.length||o+c>width)bad();row.set(b.subarray(p,p+c),o);p+=c;o+=c;}
        else if(n>128){const c=257-n;if(p>=b.length||o+c>width)bad();row.fill(b[p++],o,o+c);o+=c;}
      }
      for(let i=0;i<width;i++)out[res===2?y*80+i:y*160+(i>>1)*planes*2+pl*2+(i&1)]=row[i];
    }
    return out;
  }
  function degas(b,ext){
    const d=new DataView(b.buffer),packed=ext[1]==='c',want=+ext[2]-1,head=b.length>=34?d.getUint16(0):-1;
    if(head!==(packed?0x8000:0)+want||(!packed&&(b.length<32034||b.length>32128)))bad('This is not a'+(packed?' compressed':'n uncompressed')+' DEGAS .'+ext+' picture.');
    const words=Array.from({length:16},(_,i)=>d.getUint16(2+i*2));
    return screen(packed?unpack(b,want):b.subarray(34,32034),want,words);
  }
  function neochrome(b){
    const d=new DataView(b.buffer),res=b.length>=128?d.getUint16(2):-1;
    if(b.length!==32128||d.getUint16(0)!==0||res>2)bad('This is not a NEOchrome .neo picture.');
    return screen(b.subarray(128),res,Array.from({length:16},(_,i)=>d.getUint16(4+i*2)));
  }
  // Atari ST "Tiny Stuff": run-length words stored in four vertical passes down 20 columns
  function tiny(b){
    if(b.length<37||b.length>40000)bad('This is not a Tiny (.tny) picture.');
    const d=new DataView(b.buffer);let res=b[0],p=1;
    if(res>5)bad('This is not a Tiny (.tny) picture.');
    const words=Array.from({length:16},(_,i)=>0);
    if(res>2){res-=3;p+=4;}
    for(let i=0;i<16;i++)words[i]=d.getUint16(p+i*2);
    p+=32;
    const controls=d.getUint16(p),count=d.getUint16(p+2);p+=4;
    const end=p+controls,dataEnd=end+count*2;
    if(dataEnd>b.length)bad();
    let q=end;const out=new Uint8Array(32000);let n=0;
    const word=()=>{if(q+2>dataEnd)bad();q+=2;return q-2;};
    const put=at=>{
      if(n>=16000)return; // some packers write a word past the end
      const off=(n%200)*160+((n/4000|0)+((n/200|0)%20)*4)*2;
      out[off]=b[at];out[off+1]=b[at+1];n++;
    };
    const big=()=>{if(p+2>end)bad();p+=2;return d.getUint16(p-2);};
    while(p<end){
      let c=b[p++];if(c>127)c-=256;
      if(c<0)for(let i=c;i<0;i++)put(word());
      else if(c===1)for(let i=big();i>0;i--)put(word());
      else{const times=c||big(),at=word();for(let i=0;i<times;i++)put(at);}
    }
    if(n<16000)bad();
    return screen(out,res,words);
  }
  // Spectrum 512: three 16-color palettes per scanline, switched as the beam crosses it
  function spectrum(b){
    if(b.length!==51104)bad('This is not an uncompressed Spectrum 512 (.spu) picture.');
    const d=new DataView(b.buffer),words=Array.from({length:9552},(_,i)=>d.getUint16(32000+i*2));
    const ste=words.some(v=>v&0x888);
    const level=n=>ste?Math.round((((n&7)<<1)|(n>>3))*255/15):Math.round((n&7)*255/7);
    return png(320,199,(x,row)=>{
      const group=(row+1)*160+(x>>4)*8,bit=15-(x&15);let c=0;
      for(let p=0;p<4;p++)c|=((d.getUint16(group+p*2)>>bit)&1)<<p;
      const x1=10*c+(c&1?-5:1),v=words[row*48+c+(x<x1?0:x<x1+160?16:32)];
      return [level((v>>8)&15),level((v>>4)&15),level(v&15)];
    });
  }
  // ZX Spectrum screen memory: 6144 bytes of pixels in the machine's line order, then 768 color cells
  function zx(b){
    if(b.length!==6912)bad('This is not a 6912-byte ZX Spectrum screen. Windows screensaver .scr programs are not pictures.');
    return png(256,192,(x,y)=>{
      const a=b[6144+(y>>3)*32+(x>>3)],on=b[((y&0xC0)<<5)|((y&7)<<8)|((y&0x38)<<2)|(x>>3)]&(128>>(x&7));
      const c=on?a&7:(a>>3)&7,v=a&0x40?255:215;
      return [c&2?v:0,c&4?v:0,c&1?v:0];
    });
  }
  // ZX Spectrum memory snapshots: draw the screen the machine was showing
  function sna(b){
    if(![49179,131103,147487].includes(b.length))bad('This is not a 48K or 128K ZX Spectrum .sna snapshot.');
    return zx(b.subarray(27,27+6912));
  }
  function z80(b){
    const not=()=>bad('This is not a ZX Spectrum .z80 snapshot, or it is cut off.');
    if(b.length<34)not();
    // ED ED count value is a run
    const unpack=(a,size)=>{
      const out=new Uint8Array(size);let o=0,p=0;
      while(o<size&&p<a.length){
        if(a[p]===0xED&&a[p+1]===0xED&&p+3<a.length){const n=a[p+2];out.fill(a[p+3],o,Math.min(size,o+n));o+=n;p+=4;}
        else out[o++]=a[p++];
      }
      if(o<size)not();
      return out;
    };
    if(b[6]|b[7]){ // version 1: one block of 48K
      const packed=(b[12]===255?1:b[12])&32,body=b.subarray(30);
      if(packed)return zx(unpack(body,6912));
      if(body.length<6912)not();
      return zx(body.subarray(0,6912));
    }
    const extra=b[30]|b[31]<<8;
    if(![23,54,55].includes(extra))not();
    const big=extra===23?b[34]>2:b[34]>3,page=big&&(b[35]&8)?10:8;
    for(let p=32+extra;p+3<=b.length;){
      const len=b[p]|b[p+1]<<8,id=b[p+2],raw=len===0xFFFF,end=p+3+(raw?16384:len);
      if(end>b.length)not();
      if(id===page){const a=b.subarray(p+3,end);return zx(raw?a.subarray(0,6912):unpack(a,6912));}
      p=end;
    }
    not();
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
    if(ext==='scr')return zx(b);
    if(ext==='sna')return sna(b);
    if(ext==='z80')return z80(b);
    if(ext==='spu')return spectrum(b);
    if(/^tn[y1-6]$/.test(ext))return tiny(b);
    return ext==='neo'?neochrome(b):/^p[ic][123]$/.test(ext)?degas(b,ext):macpaint(b);
  };
})();
