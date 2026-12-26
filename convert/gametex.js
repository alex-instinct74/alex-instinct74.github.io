// Console and game textures to PNG: PlayStation .tim, PS2 .tm2, PSP .gim, Dreamcast .pvr, Khronos .ktx,
// ETC .pkm, Half-Life .spr and .mip
(function(){
  const bad=m=>{throw Error(m||'This texture is damaged or cut off.');};
  const u16=(b,o)=>b[o]|b[o+1]<<8, u32=(b,o)=>(b[o]|b[o+1]<<8|b[o+2]<<16|b[o+3]<<24)>>>0;
  const tag=(b,o,n)=>String.fromCharCode(...b.subarray(o,o+n));
  const img=(w,h)=>{if(!(w>0&&h>0&&w<=8192&&h<=8192&&w*h<=1<<25))bad();return {w,h,px:new Uint8ClampedArray(w*h*4)};};
  const need=(b,o,n)=>{if(o+n>b.length)bad();};
  const set=(p,i,c)=>{p[i*4]=c[0];p[i*4+1]=c[1];p[i*4+2]=c[2];p[i*4+3]=c[3];};
  const x5=v=>v<<3|v>>2, x6=v=>v<<2|v>>4;
  // PlayStation 15-bit color: full black with the flag clear is see-through
  const ps=c=>[x5(c&31),x5(c>>5&31),x5(c>>10&31),c===0?0:255];
  function tim(b){
    if(u32(b,0)!==0x10)bad('This is not a PlayStation .tim image.');
    const flags=u32(b,4),mode=flags&7;let p=8,clut=null;
    if(mode>3)bad('This .tim color mode is not supported.');
    if(flags&8){const len=u32(b,p),n=u16(b,p+8)*u16(b,p+10);need(b,p,len);clut=[];for(let i=0;i<n;i++)clut.push(ps(u16(b,p+12+i*2)));p+=len;}
    need(b,p,12);
    const stride=u16(b,p+8)*2,h=u16(b,p+10),w=mode===0?stride*2:mode===1?stride:mode===2?stride/2:Math.floor(stride/3);
    const d=p+12,out=img(w,h);need(b,d,stride*h);
    if(mode<2&&!clut){const n=mode?256:16;clut=[];for(let i=0;i<n;i++){const v=Math.round(i*255/(n-1));clut.push([v,v,v,255]);}}
    for(let y=0;y<h;y++)for(let x=0;x<w;x++){
      const row=d+y*stride;let c;
      if(mode===0)c=clut[b[row+(x>>1)]>>((x&1)*4)&15];
      else if(mode===1)c=clut[b[row+x]];
      else if(mode===2)c=ps(u16(b,row+x*2));
      else c=[b[row+x*3],b[row+x*3+1],b[row+x*3+2],255];
      set(out.px,y*w+x,c||[0,0,0,0]);
    }
    return out;
  }
  function tm2(b){
    if(tag(b,0,4)!=='TIM2')bad('This is not a PlayStation 2 .tm2 image.');
    const p=b[5]?128:16;need(b,p,48);
    const clutSize=u32(b,p+4),imageSize=u32(b,p+8),head=u16(b,p+12),colors=u16(b,p+14),clutType=b[p+18],type=b[p+19],w=u16(b,p+20),h=u16(b,p+22);
    const out=img(w,h),d=p+head,cl=d+imageSize;need(b,d,imageSize);need(b,cl,clutSize);
    const alpha=a=>Math.min(255,Math.round(a*255/128));
    const color=(o,t)=>{
      if(t===1){const c=u16(b,o);return [x5(c&31),x5(c>>5&31),x5(c>>10&31),c&0x8000?255:0];}
      if(t===2)return [b[o],b[o+1],b[o+2],255];
      return [b[o],b[o+1],b[o+2],alpha(b[o+3])];
    };
    const bytes={1:2,2:3,3:4};let clut=null;
    if(type===4||type===5){
      const ct=clutType&0x3f,size=bytes[ct];if(!size||!colors||colors*size>clutSize)bad('This .tm2 palette layout is not supported.');
      clut=[];for(let i=0;i<colors;i++){
        // 256-color palettes are usually stored with blocks 8-15 and 16-23 swapped
        const j=type===5&&!(clutType&0x80)?(i&0xe7)|(i&8)<<1|(i&16)>>1:i;
        clut.push(color(cl+j*size,ct));
      }
    }else if(!bytes[type])bad('This .tm2 color mode is not supported.');
    const bits=type===4?4:type===5?8:bytes[type]*8;if(Math.ceil(w*h*bits/8)>imageSize)bad();
    for(let i=0;i<w*h;i++){
      let c;
      if(type===4)c=clut[b[d+(i>>1)]>>((i&1)*4)&15];else if(type===5)c=clut[b[d+i]];else c=color(d+i*bytes[type],type);
      set(out.px,i,c||[0,0,0,0]);
    }
    // 16-bit images with the alpha flag clear everywhere are meant to be opaque
    if(out.px.every((v,i)=>i%4!==3||!v))for(let i=3;i<out.px.length;i+=4)out.px[i]=255;
    return out;
  }
  function gim(b){
    if(tag(b,0,11)!=='MIG.00.1PSP')bad('Only little-endian PSP .gim images are supported.');
    let image=null,pal=null;
    (function walk(p,end,depth){
      for(let n=0;p+16<=end&&n<64;n++){
        const id=u16(b,p),size=u32(b,p+4),next=u32(b,p+8),data=u32(b,p+12);
        if(!size||p+size>b.length)bad();
        if((id===2||id===3)&&depth<4)walk(p+data,p+size,depth+1);
        if(id===4&&!image)image=p+data;if(id===5&&!pal)pal=p+data;
        if(!next)break;p+=next;
      }
    })(16,b.length,0);
    if(!image)bad();
    const info=o=>({fmt:u16(b,o+4),order:u16(b,o+6),w:u16(b,o+8),h:u16(b,o+10),pa:u16(b,o+14)||16,ha:u16(b,o+16)||8,data:o+u32(b,o+28)});
    const bits=[16,16,16,32,4,8];
    const color=(o,f)=>{
      if(f===3)return [b[o],b[o+1],b[o+2],b[o+3]];
      const c=u16(b,o);
      if(f===0)return [x5(c&31),x6(c>>5&63),x5(c>>11),255];
      if(f===1)return [x5(c&31),x5(c>>5&31),x5(c>>10&31),c&0x8000?255:0];
      return [(c&15)*17,(c>>4&15)*17,(c>>8&15)*17,(c>>12)*17];
    };
    const m=info(image);if(m.fmt>5)bad('This .gim pixel format is not supported.');
    let clut=null;
    if(m.fmt>3){if(!pal)bad();const q=info(pal);if(q.fmt>3)bad();const step=bits[q.fmt]/8;clut=[];for(let i=0;i<q.w;i++){need(b,q.data+i*step,step);clut.push(color(q.data+i*step,q.fmt));}}
    const out=img(m.w,m.h),stride=Math.ceil(Math.ceil(m.w*bits[m.fmt]/8)/m.pa)*m.pa,rows=Math.ceil(m.h/m.ha)*m.ha;
    let src=b.subarray(m.data);
    if(m.order===1){
      need(b,m.data,stride*rows);const lin=new Uint8Array(stride*rows);let i=0;
      for(let by=0;by<rows;by+=8)for(let bx=0;bx<stride;bx+=16)for(let y=0;y<8;y++,i+=16)lin.set(src.subarray(i,i+16),(by+y)*stride+bx);
      src=lin;
    }else need(b,m.data,stride*(m.h-1)+Math.ceil(m.w*bits[m.fmt]/8));
    for(let y=0;y<m.h;y++)for(let x=0;x<m.w;x++){
      const row=y*stride;let c;
      if(m.fmt===4)c=clut[src[row+(x>>1)]>>((x&1)*4)&15];
      else if(m.fmt===5)c=clut[src[row+x]];
      else{const o=(src.byteOffset-b.byteOffset)+row+x*bits[m.fmt]/8;c=m.order===1?color4(src,row+x*bits[m.fmt]/8,m.fmt):color(o,m.fmt);}
      set(out.px,y*m.w+x,c||[0,0,0,0]);
    }
    return out;
    function color4(s,o,f){const keep=b;b=s;const c=color(o,f);b=keep;return c;}
  }
  function pvr(b){
    let p=0;
    if(tag(b,0,4)==='GBIX')p=8+u32(b,4);
    if(tag(b,p,4)!=='PVRT')bad('Only Sega Dreamcast .pvr textures are supported (not PowerVR tool files).');
    const size=u32(b,p+4),fmt=b[p+8],type=b[p+9],w=u16(b,p+12),h=u16(b,p+14),out=img(w,h);
    if(p+8+size>b.length+32)bad();
    if(fmt>2)bad('This Dreamcast pixel format (YUV, bump or palette) is not supported.');
    const color=c=>fmt===1?[x5(c>>11),x6(c>>5&63),x5(c&31),255]:fmt===0?[x5(c>>10&31),x5(c>>5&31),x5(c&31),c&0x8000?255:0]:[(c>>8&15)*17,(c>>4&15)*17,(c&15)*17,(c>>12)*17];
    const spread=v=>{let r=0;for(let i=0;i<14;i++)r|=(v>>i&1)<<(i*2);return r;};
    const twiddle=(x,y,tw,th)=>{const m=Math.min(tw,th);return Math.floor((tw>th?x:y)/m)*m*m+(spread(x%m)<<1|spread(y%m));};
    // mip levels are stored smallest first, so skip the ones below full size
    const smaller=f=>{let t=0;for(let s=1;s<w;s*=2)t+=f(s);return t;};
    if((type===2||type===4)&&(w!==h||w&(w-1)))bad();
    if(type===3||type===4){
      const book=p+16,n=(w>>1)*(h>>1),idx=book+2048+(type===4?smaller(s=>Math.max(1,s*s/4)):0);need(b,book,2048);need(b,idx,n);
      for(let y=0;y<h>>1;y++)for(let x=0;x<w>>1;x++){
        const e=book+b[idx+twiddle(x,y,w>>1,h>>1)]*8;
        for(let k=0;k<4;k++)set(out.px,(y*2+(k&1))*w+x*2+(k>>1),color(u16(b,e+k*2)));
      }
    }else if([1,2,9,11,13].includes(type)){
      const d=p+16+(type===2?2+smaller(s=>s*s*2):0);need(b,d,w*h*2);
      const tw=type===1||type===2||type===13;
      for(let y=0;y<h;y++)for(let x=0;x<w;x++)set(out.px,y*w+x,color(u16(b,d+2*(tw?twiddle(x,y,w,h):y*w+x))));
    }else bad('This Dreamcast texture layout is not supported.');
    return out;
  }
  // S3TC blocks
  function dxt(b,o,out,kind){
    const {w,h,px}=out,step=kind===1?8:16;need(b,o,Math.ceil(w/4)*Math.ceil(h/4)*step);
    for(let by=0;by<h;by+=4)for(let bx=0;bx<w;bx+=4,o+=step){
      const c=o+step-8,a=u16(b,c),z=u16(b,c+2),x=[x5(a>>11),x6(a>>5&63),x5(a&31)],y=[x5(z>>11),x6(z>>5&63),x5(z&31)],four=kind!==1||a>z;
      const pal=[[...x,255],[...y,255],[0,1,2].map(i=>four?(2*x[i]+y[i])/3:(x[i]+y[i])/2).concat(255),four?[0,1,2].map(i=>(x[i]+2*y[i])/3).concat(255):[0,0,0,0]];
      let al=null;
      if(kind===5){
        const a0=b[o],a1=b[o+1],t=[a0,a1];
        if(a0>a1)for(let i=1;i<7;i++)t.push(((7-i)*a0+i*a1)/7);else{for(let i=1;i<5;i++)t.push(((5-i)*a0+i*a1)/5);t.push(0,255);}
        al=i=>{const bit=i*3,q=o+2+(bit>>3);return t[(b[q]|b[q+1]<<8)>>(bit&7)&7];};
      }else if(kind===3)al=i=>(b[o+(i>>1)]>>((i&1)*4)&15)*17;
      for(let i=0;i<16;i++){
        const X=bx+(i&3),Y=by+(i>>2);if(X>=w||Y>=h)continue;
        const col=pal[b[c+4+(i>>2)]>>((i&3)*2)&3];
        set(px,Y*w+X,al?[col[0],col[1],col[2],al(i)]:col);
      }
    }
  }
  // Ericsson texture compression (ETC1, ETC2 and its EAC alpha)
  const MODS=[[2,8],[5,17],[9,29],[13,42],[18,60],[24,80],[33,106],[47,183]],DIST=[3,6,11,16,23,32,41,64];
  const EAC=[[-3,-6,-9,-15,2,5,8,14],[-3,-7,-10,-13,2,6,9,12],[-2,-5,-8,-13,1,4,7,12],[-2,-4,-6,-13,1,3,5,12],[-3,-6,-8,-12,2,5,7,11],[-3,-7,-9,-11,2,6,8,10],[-4,-7,-8,-11,3,6,7,10],[-3,-5,-8,-11,2,4,7,10],[-2,-6,-8,-10,1,5,7,9],[-2,-5,-8,-10,1,4,7,9],[-2,-4,-8,-10,1,3,7,9],[-2,-5,-7,-10,1,4,6,9],[-3,-4,-7,-10,2,3,6,9],[-1,-2,-3,-10,0,1,2,9],[-4,-6,-8,-9,3,5,7,8],[-3,-5,-7,-9,2,4,6,8]];
  const clamp=v=>v<0?0:v>255?255:v;
  function etcColor(b,o,etc2,put){
    const hi=(b[o]<<24|b[o+1]<<16|b[o+2]<<8|b[o+3])>>>0,lo=(b[o+4]<<24|b[o+5]<<16|b[o+6]<<8|b[o+7])>>>0;
    const bits=(s,n)=>hi>>>s&((1<<n)-1),index=(x,y)=>{const i=x*4+y;return (lo>>>(i+16)&1)<<1|(lo>>>i&1);};
    const diff=hi>>>1&1,flip=hi&1,add=(c,d)=>[clamp(c[0]+d),clamp(c[1]+d),clamp(c[2]+d)];
    let base;
    if(diff){
      const s3=v=>v>3?v-8:v,c=[bits(27,5),bits(19,5),bits(11,5)],d=[s3(bits(24,3)),s3(bits(16,3)),s3(bits(8,3))],s=c.map((v,i)=>v+d[i]);
      const over=s.map(v=>v<0||v>31);
      if(etc2&&over[0]){ // T mode
        const x4=v=>v*17,c1=[x4(bits(27,2)<<2|bits(24,2)),x4(bits(20,4)),x4(bits(16,4))],c2=[x4(bits(12,4)),x4(bits(8,4)),x4(bits(4,4))],dd=DIST[bits(2,2)<<1|bits(0,1)];
        const paint=[c1,add(c2,dd),c2,add(c2,-dd)];for(let y=0;y<4;y++)for(let x=0;x<4;x++)put(x,y,paint[index(x,y)]);return;
      }
      if(etc2&&over[1]){ // H mode
        const r1=bits(27,4),g1=bits(24,3)<<1|bits(20,1),b1=bits(19,1)<<3|bits(15,3),r2=bits(11,4),g2=bits(7,4),b2=bits(3,4);
        const v1=r1<<8|g1<<4|b1,v2=r2<<8|g2<<4|b2,dd=DIST[bits(2,1)<<2|bits(0,1)<<1|(v1>=v2?1:0)],c1=[r1*17,g1*17,b1*17],c2=[r2*17,g2*17,b2*17];
        const paint=[add(c1,dd),add(c1,-dd),add(c2,dd),add(c2,-dd)];for(let y=0;y<4;y++)for(let x=0;x<4;x++)put(x,y,paint[index(x,y)]);return;
      }
      if(etc2&&over[2]){ // planar
        const e7=v=>v<<1|v>>6,O=[x6(bits(25,6)),e7(bits(24,1)<<6|bits(17,6)),x6(bits(16,1)<<5|bits(11,2)<<3|bits(7,3))];
        const l=(s,n)=>lo>>>s&((1<<n)-1),H=[x6(bits(2,5)<<1|bits(0,1)),e7(l(25,7)),x6(l(19,6))],V=[x6(l(13,6)),e7(l(6,7)),x6(l(0,6))];
        for(let y=0;y<4;y++)for(let x=0;x<4;x++)put(x,y,[0,1,2].map(i=>clamp((x*(H[i]-O[i])+y*(V[i]-O[i])+4*O[i]+2)>>2)));return;
      }
      base=[c.map(x5),s.map(v=>x5(v&31))];
    }else base=[[bits(28,4)*17,bits(20,4)*17,bits(12,4)*17],[bits(24,4)*17,bits(16,4)*17,bits(8,4)*17]];
    const table=[bits(5,3),bits(2,3)];
    for(let y=0;y<4;y++)for(let x=0;x<4;x++){
      const s=(flip?y:x)>>1,i=index(x,y),m=MODS[table[s]][i&1];put(x,y,add(base[s],i&2?-m:m));
    }
  }
  function etc(b,o,out,kind){ // kind: 'etc1', 'rgb', 'rgba'
    const {w,h,px}=out,step=kind==='rgba'?16:8;need(b,o,Math.ceil(w/4)*Math.ceil(h/4)*step);
    for(let by=0;by<h;by+=4)for(let bx=0;bx<w;bx+=4,o+=step){
      etcColor(b,o+(kind==='rgba'?8:0),kind!=='etc1',(x,y,c)=>{const X=bx+x,Y=by+y;if(X<w&&Y<h)set(px,Y*w+X,[c[0],c[1],c[2],255]);});
      if(kind==='rgba'){
        const base=b[o],mul=b[o+1]>>4,t=EAC[b[o+1]&15];let v=0;for(let i=2;i<8;i++)v=v*256+b[o+i];
        for(let x=0;x<4;x++)for(let y=0;y<4;y++){const i=Math.floor(v/2**(45-3*(x*4+y)))%8,X=bx+x,Y=by+y;if(X<w&&Y<h)px[(Y*w+X)*4+3]=clamp(base+t[i]*mul);}
      }
    }
  }
  function ktx(b){
    if(tag(b,1,6)!=='KTX 11'||b[0]!==0xab)bad('Only KTX version 1 textures are supported.');
    if(u32(b,12)!==0x04030201)bad('Big-endian KTX files are not supported.');
    const type=u32(b,16),format=u32(b,24),internal=u32(b,28),w=u32(b,36),h=u32(b,40)||1,kv=u32(b,60);
    const out=img(w,h),o=64+kv+4;need(b,64+kv,4);
    if(type===0){
      const s3={0x83f0:1,0x83f1:1,0x83f2:3,0x83f3:5}[internal],e={0x8d64:'etc1',0x9274:'rgb',0x9275:'rgb',0x9278:'rgba',0x9279:'rgba'}[internal];
      if(s3)dxt(b,o,out,s3);else if(e)etc(b,o,out,e);else bad('This KTX compression format is not supported.');
    }else{
      const n={0x1907:3,0x80e0:3,0x1908:4,0x80e1:4,0x1909:1,0x1903:1,0x190a:2,0x1906:1}[format];
      if(type!==0x1401||!n)bad('This KTX pixel format is not supported (8-bit channels only).');
      const stride=Math.ceil(w*n/4)*4,swap=format===0x80e0||format===0x80e1;need(b,o,stride*(h-1)+w*n);
      for(let y=0;y<h;y++)for(let x=0;x<w;x++){
        const q=o+y*stride+x*n;let c;
        if(n>=3)c=[b[q+(swap?2:0)],b[q+1],b[q+(swap?0:2)],n===4?b[q+3]:255];
        else if(format===0x1906)c=[0,0,0,b[q]];else c=[b[q],b[q],b[q],n===2?b[q+1]:255];
        set(out.px,y*w+x,c);
      }
    }
    return out;
  }
  function pkm(b){
    if(tag(b,0,4)!=='PKM ')bad('This is not a .pkm texture.');
    const be=o=>b[o]<<8|b[o+1],kind={0:'etc1',1:'rgb',3:'rgba'}[be(6)];if(!kind)bad('This .pkm format is not supported.');
    const ew=be(8),eh=be(10),w=be(12),h=be(14),full=img(ew,eh);etc(b,16,full,kind);
    const out=img(w,h);if(w>ew||h>eh)bad();
    for(let y=0;y<h;y++)out.px.set(full.px.subarray(y*ew*4,(y*ew+w)*4),y*w*4);
    return out;
  }
  function indexed(b,o,w,h,pal,clear){
    const out=img(w,h);need(b,o,w*h);
    for(let i=0;i<w*h;i++){const k=b[o+i];set(out.px,i,[pal[k*3]||0,pal[k*3+1]||0,pal[k*3+2]||0,clear&&k===255?0:255]);}
    return out;
  }
  function spr(b){
    if(tag(b,0,4)!=='IDSP'||u32(b,4)!==2)bad('Only Half-Life sprites (version 2) are supported; Quake sprites need the game palette.');
    const texFormat=u32(b,12),count=u32(b,28),colors=u16(b,40),pal=b.subarray(42,42+colors*3);
    if(!count||count>1024||!colors||colors>256)bad();
    let p=42+colors*3;const frames=[];
    for(let i=0;i<count;i++){
      need(b,p,4);if(u32(b,p)!==0)bad('Grouped sprite frames are not supported.');
      need(b,p,20);const w=u32(b,p+12),h=u32(b,p+16);p+=20;
      frames.push(indexed(b,p,w,h,pal,texFormat===3));p+=w*h;
    }
    // all frames on one sheet, left to right, top to bottom
    const cw=Math.max(...frames.map(f=>f.w)),ch=Math.max(...frames.map(f=>f.h)),cols=Math.ceil(Math.sqrt(count)),out=img(cw*cols,ch*Math.ceil(count/cols));
    frames.forEach((f,i)=>{for(let y=0;y<f.h;y++)out.px.set(f.px.subarray(y*f.w*4,(y+1)*f.w*4),((Math.floor(i/cols)*ch+y)*out.w+(i%cols)*cw)*4);});
    return out;
  }
  function mip(b){
    need(b,0,40);const w=u32(b,16),h=u32(b,20),first=u32(b,24),last=u32(b,36);
    if(!first||!last||!w||!h||w>4096||h>4096)bad('This .mip has no embedded pixels.');
    const p=last+(w>>3)*(h>>3);need(b,p,2);
    if(u16(b,p)!==256)bad('This .mip has no Half-Life palette (Quake textures need the game palette).');
    need(b,p+2,768);
    return indexed(b,first,w,h,b.subarray(p+2,p+770),b[0]===123);
  }
  const KIND={tim,tm2,gim,pvr,ktx,pkm,spr,mip};
  window.ConvertGameTex=async(file,ext)=>{
    if(file.size>64<<20)bad('Textures are limited to 64 MB.');
    const r=KIND[ext](new Uint8Array(await file.arrayBuffer()));
    const c=document.createElement('canvas');c.width=r.w;c.height=r.h;
    c.getContext('2d').putImageData(new ImageData(r.px,r.w,r.h),0,0);
    return new Promise((ok,no)=>c.toBlob(x=>x?ok(x):no(Error('The picture could not be saved.')),'image/png'));
  };
})();
