(()=>{
  'use strict';
  const BAD=()=>Error('This file does not contain a supported bitmap font.');
  const MAX=4096;
  function glyph(w,h,x,y,pixel){
    if(![w,h,x,y].every(Number.isInteger)||w<0||h<0||w>128||h>128||Math.abs(x)>128||Math.abs(y)>128)throw Error('This bitmap font uses oversized glyphs.');
    return {w,h,x,y,pixel};
  }
  function bdf(b){
    let s;try{s=new TextDecoder('utf-8',{fatal:true}).decode(b);}catch{throw BAD();}
    const lines=s.split(/\r\n?|\n/);if(!/^STARTFONT\s+(2\.1|2\.2)\s*$/.test(lines[0]))throw BAD();
    let declared=-1, active=null, ended=false;const out=[];
    for(let i=1;i<lines.length;i++){
      const line=lines[i].trim();
      if(!line||/^COMMENT(?:\s|$)/.test(line))continue;
      if(/^SIZE\s/.test(line)){
        const p=line.split(/\s+/);if(p.length>4&&p[4]!=='1')throw Error('Only monochrome BDF bitmaps are supported.');
      }
      if(/^CHARS\s/.test(line)){
        const v=line.match(/^CHARS\s+(\d+)$/)?.[1];if(active||declared>=0||!v||Number(v)>MAX)throw BAD();declared=Number(v);
      }
      if(/^STARTCHAR\s/.test(line)){
        if(active||declared<0||out.length>=declared)throw BAD();active={};
      }
      if(/^BBX\s/.test(line)){
        if(!active||active.dim)throw BAD();
        const m=line.match(/^BBX\s+(-?\d+)\s+(-?\d+)\s+(-?\d+)\s+(-?\d+)$/);if(!m)throw BAD();active.dim=m.slice(1).map(Number);
      }
      if(line==='BITMAP'){
        if(!active?.dim||active.pixels)throw BAD();
        const [w,h,x,y]=active.dim, stride=Math.ceil(w/8);
        const g=glyph(w,h,x,y,(a,z)=>bits[z*stride+(a>>3)]&(128>>(a&7)));
        const bits=new Uint8Array(stride*h);
        for(let j=0;j<h;j++){
          const row=lines[++i]?.trim();if(row?.length!==stride*2||!/^[0-9a-f]*$/i.test(row))throw Error('A BDF bitmap row does not match its glyph width.');
          for(let k=0;k<stride;k++)bits[j*stride+k]=parseInt(row.slice(2*k,2*k+2),16);
        }
        active.pixels=g;
      }
      if(line==='ENDCHAR'){
        if(!active?.pixels)throw BAD();out.push(active.pixels);active=null;
      }
      if(line==='ENDFONT'){ended=true;break;}
    }
    if(!ended||active||out.length!==declared||!out.length)throw BAD();return out;
  }
  function psf(b){
    const d=new DataView(b.buffer,b.byteOffset,b.byteLength);let w,h,c,off,stride,unicode;
    if(b.length>=4&&b[0]===0x36&&b[1]===0x04){
      if(b[2]>5)throw BAD();w=8;h=b[3];c=b[2]&1?512:256;off=4;stride=h;unicode=!!(b[2]&6);
    }else if(b.length>=32&&d.getUint32(0)===0x72b54a86){
      if(d.getUint32(4,true)!==0||d.getUint32(12,true)>1)throw BAD();
      off=d.getUint32(8,true);unicode=!!d.getUint32(12,true);c=d.getUint32(16,true);stride=d.getUint32(20,true);h=d.getUint32(24,true);w=d.getUint32(28,true);
      if(off<32)throw BAD();
    }else throw BAD();
    const row=Math.ceil(w/8),end=off+c*stride;
    if(!w||!h||w>128||h>128||!c||c>MAX||row*h!==stride||end>b.length||(!unicode&&end!==b.length))throw BAD();
    return Array.from({length:c},(_,i)=>glyph(w,h,0,0,(x,y)=>b[off+i*stride+y*row+(x>>3)]&(128>>(x&7))));
  }
  function pcf(b){
    const d=new DataView(b.buffer,b.byteOffset,b.byteLength);
    if(b.length<24||d.getUint32(0)!==0x01666370)throw BAD();
    const n=d.getUint32(4,true), tabs=new Map();if(!n||n>64||8+16*n>b.length)throw BAD();
    for(let i=0;i<n;i++){
      const p=8+16*i,t=d.getUint32(p,true),fmt=d.getUint32(p+4,true),len=d.getUint32(p+8,true),off=d.getUint32(p+12,true);
      if(t===4||t===8){if(tabs.has(t)||off<8+16*n||len<6||off+len>b.length||d.getUint32(off,true)!==fmt)throw BAD();tabs.set(t,{fmt,off,last:off+len,le:!(fmt&4)});}
    }
    const M=tabs.get(4),B=tabs.get(8);if(!M||!B||![0,256].includes(M.fmt&~63)||(B.fmt&~63))throw BAD();
    const compressed=!!(M.fmt&256), count=compressed?d.getUint16(M.off+4,M.le):d.getUint32(M.off+4,M.le), mAt=M.off+(compressed?6:8), step=compressed?5:12;
    if(!count||count>MAX||mAt+count*step>M.last||d.getUint32(B.off+4,B.le)!==count||B.off+24+count*4>B.last)throw BAD();
    const pad=1<<(B.fmt&3),scan=1<<((B.fmt>>4)&3),swap=!!(B.fmt&4)!==!!(B.fmt&8),bit=!!(B.fmt&8);
    if(swap&&scan>pad)throw Error('Unsupported PCF bitmap byte grouping.');
    const offsets=B.off+8, data=offsets+4*count+16, size=d.getUint32(offsets+4*count+(B.fmt&3)*4,B.le);
    if(data+size>B.last)throw BAD();
    return Array.from({length:count},(_,i)=>{
      const p=mAt+i*step, read=j=>compressed?d.getUint8(p+j)-128:d.getInt16(p+2*j,M.le);
      const x=read(0),w=read(1)-x,h=read(3)+read(4),y=-read(4),row=Math.ceil(Math.ceil(w/8)/pad)*pad;
      const offset=d.getUint32(offsets+4*i,B.le);
      const g=glyph(w,h,x,y,(a,z)=>{const q=a>>3, k=swap?((q&~(scan-1))+(scan-1-(q&(scan-1)))):q;return b[data+offset+z*row+k]&(bit?128>>(a&7):1<<(a&7));});
      if(offset+row*h>size)throw BAD();return g;
    });
  }
  window.ConvertBitmapFont=async function(file,ext){
    if(file.size>4*1024*1024)throw Error('Bitmap font files are limited to 4 MB.');
    const bytes=new Uint8Array(await file.arrayBuffer()), gs=ext==='bdf'?bdf(bytes):ext==='psf'?psf(bytes):pcf(bytes);
    let left=0,right=1,down=0,up=1;
    for(const g of gs){left=Math.min(left,g.x);right=Math.max(right,g.x+g.w);down=Math.min(down,g.y);up=Math.max(up,g.y+g.h);}
    const cellW=right-left+2,cellH=up-down+2,cols=Math.min(16,gs.length),w=cols*cellW,h=Math.ceil(gs.length/cols)*cellH;
    if(w>8192||h>8192||w*h>16000000)throw Error('The bitmap font atlas exceeds 16 megapixels or 8192 pixels per side.');
    const canvas=document.createElement('canvas');canvas.width=w;canvas.height=h;const ctx=canvas.getContext('2d'), im=ctx.createImageData(w,h);let drawn=0;
    for(const [i,g] of gs.entries()){
      const x0=1+(i%cols)*cellW+g.x-left,y0=1+Math.floor(i/cols)*cellH+up-g.y-g.h;
      for(let y=0;y<g.h;y++)for(let x=0;x<g.w;x++)if(g.pixel(x,y)){im.data[((y0+y)*w+x0+x)*4+3]=255;drawn++;}
    }
    if(!drawn)throw Error('No visible glyph pixels were found.');ctx.putImageData(im,0,0);
    return new Promise((ok,no)=>canvas.toBlob(b=>b?ok(b):no(Error('Could not save the bitmap font atlas.')),'image/png'));
  };
})();
