// Vintage and workstation pictures (Nokia OTB, Andrew ATK, CMU window manager, MGR, Bennet Yee
// faces, AVS, Khoros VIFF, HRZ slow-scan TV) and AutoCAD slides, decoded on this device.
(function(){
  const bad=m=>{throw Error(m||'This is not a readable picture of this type.');};
  const size=(w,h)=>{if(!(w>0&&h>0))bad();if(w>16384||h>16384||w*h>4e7)bad('This picture is too large to read here.');};
  function canvas(w,h){const c=document.createElement('canvas');c.width=w;c.height=h;return c;}
  const png=c=>new Promise((ok,no)=>c.toBlob(b=>b?ok(b):no(Error('Could not make the PNG.')),'image/png'));
  function fromPixels(w,h,px){const c=canvas(w,h),g=c.getContext('2d'),d=g.createImageData(w,h);for(let y=0;y<h;y++)for(let x=0;x<w;x++){const o=(y*w+x)*4,p=px(x,y);d.data[o]=p[0];d.data[o+1]=p[1];d.data[o+2]=p[2];d.data[o+3]=p.length>3?p[3]:255;}g.putImageData(d,0,0);return png(c);}
  const BLACK=[0,0,0],WHITE=[255,255,255];
  // one-bit picture: rows of `stride` bytes, most significant bit first unless told otherwise
  function mono(b,at,w,h,stride,one,zero){
    size(w,h);if(at+stride*h>b.length)bad('This file ends before the whole picture.');
    return fromPixels(w,h,(x,y)=>(b[at+y*stride+(x>>3)]>>(7-(x&7)))&1?one:zero);
  }
  const u16=(b,o)=>b[o]<<8|b[o+1],u32=(b,o)=>(b[o]*16777216)+(b[o+1]<<16|b[o+2]<<8|b[o+3]);
  const readers={
    otb(b){
      const info=b[0],wide=info&16;if(info&0xE0)bad('This kind of OTB bitmap (animated or compressed) is not supported.');
      let o=1;const w=wide?u16(b,o):b[o],h=wide?u16(b,o+2):b[o+1];o+=wide?4:2;
      if(b[o++]!==1)bad();size(w,h);
      const rows=Math.ceil(w/8);
      if(b.length-o>=rows*h)return mono(b,o,w,h,rows,BLACK,WHITE);
      if(b.length-o<Math.ceil(w*h/8))bad('This file ends before the whole picture.');
      return fromPixels(w,h,(x,y)=>{const i=y*w+x;return (b[o+(i>>3)]>>(7-(i&7)))&1?BLACK:WHITE;});
    },
    cmuwm(b){
      if(u32(b,0)!==0xf10040bb)bad('This is not a CMU window manager bitmap.');
      if(u16(b,12)!==1)bad('Only one-bit CMU bitmaps are supported.');
      const w=u32(b,4),h=u32(b,8);return mono(b,14,w,h,Math.ceil(w/8),WHITE,BLACK);
    },
    mgr(b){
      const magic=String.fromCharCode(b[0],b[1]),pad={yz:8,zz:16,xz:32}[magic];if(!pad)bad('This is not an MGR bitmap.');
      const six=i=>b[i]-32,w=six(2)*64+six(3),h=six(4)*64+six(5);
      // the old "xz" header stops before the depth bytes
      let at=8;if(magic==='xz'&&b.length===6+Math.ceil(w/32)*4*h)at=6;else if(six(6)!==1)bad('Only one-bit MGR bitmaps are supported.');
      return mono(b,at,w,h,Math.ceil(w/pad)*pad/8,BLACK,WHITE);
    },
    ybm(b){
      if(b[0]!==33||b[1]!==33)bad('This is not a Bennet Yee face file.');
      const w=u16(b,2),h=u16(b,4),stride=Math.ceil(w/16)*2;size(w,h);
      if(6+stride*h>b.length)bad('This file ends before the whole picture.');
      // 16-bit words, leftmost pixel in the lowest bit
      return fromPixels(w,h,(x,y)=>(u16(b,6+y*stride+(x>>4)*2)>>(x&15))&1?BLACK:WHITE);
    },
    atk(b){
      const s=new TextDecoder('latin1').decode(b);
      const m=/\\begindata\{raster,\s*\d+\}[^\n]*\n[^\n]*\nbits\s+\d+\s+(\d+)\s+(\d+)[^\n]*\n/.exec(s);
      if(!m)bad('This file has no Andrew Toolkit raster inside.');
      const w=+m[1],h=+m[2];size(w,h);
      const stride=Math.ceil(w/8),data=new Uint8Array(stride*h);
      let i=m.index+m[0].length;const hex=c=>parseInt(c,16);
      for(let y=0;y<h;y++){
        let x=0,repeat=1;const put=v=>{for(let k=0;k<repeat;k++){if(x<stride)data[y*stride+x]=v;x++;}repeat=1;};
        for(;;){
          if(i>=s.length)bad('This raster ends before the whole picture.');
          const c=s[i++],n=c.charCodeAt(0);
          if(c==='|')break;
          if(c==='\\')bad('This raster ends before the whole picture.');
          if(n>=0x21&&n<=0x2f)repeat=n-0x1f;
          else if(c>='g'&&c<='z'){repeat=n-102;put(0);}
          else if(c>='G'&&c<='Z'){repeat=n-70;put(255);}
          else if(/[0-9a-fA-F]/.test(c)){const d=s[i++];if(!/[0-9a-fA-F]/.test(d||''))bad();put(hex(c+d));}
        }
      }
      return mono(data,0,w,h,stride,BLACK,WHITE);
    },
    avs(b){
      const head=new TextDecoder('latin1').decode(b.subarray(0,400));
      if(/^[\s\x20-\x7e]*$/.test(head))bad('This looks like a text script (AviSynth), not an AVS X picture.');
      const w=u32(b,0),h=u32(b,4);size(w,h);
      if(b.length<8+w*h*4)bad('This file ends before the whole picture.');
      // stored as alpha, red, green, blue; an all-zero alpha channel means it was never set
      let any=false;for(let i=0;i<w*h&&!any;i++)if(b[8+i*4])any=true;
      return fromPixels(w,h,(x,y)=>{const o=8+(y*w+x)*4;return [b[o+1],b[o+2],b[o+3],any?b[o]:255];});
    },
    viff(b){
      if(b.length<1024||b[0]!==0xab||b[1]!==1)bad('This is not a Khoros VIFF picture.');
      const v=new DataView(b.buffer,b.byteOffset,b.length),le=b[4]===8||b[4]===4,n=o=>v.getUint32(o,!le?false:true);
      const w=n(520),h=n(524),bands=n(560),type=n(564),packed=n(568),mapped=n(572);size(w,h);
      if(type!==1||packed!==0)bad('Only uncompressed 8-bit VIFF pictures are supported.');
      if(mapped!==0)bad('Colour-mapped VIFF pictures are not supported.');
      if(bands!==1&&bands!==3&&bands!==4)bad('This VIFF has a band layout that is not supported.');
      const area=w*h;if(b.length<1024+area*bands)bad('This file ends before the whole picture.');
      return fromPixels(w,h,(x,y)=>{const o=1024+y*w+x,r=b[o];return bands===1?[r,r,r]:[r,b[o+area],b[o+area*2],bands===4?b[o+area*3]:255];});
    },
    hrz(b){
      if(b.length<256*240*3)bad('An HRZ slow-scan picture is exactly 256 by 240; this file is too short.');
      if(b.length>256*240*3+1024)bad('This file is too long to be an HRZ picture.');
      const six=v=>Math.round(Math.min(v,63)*255/63);
      return fromPixels(256,240,(x,y)=>{const o=(y*256+x)*3;return [six(b[o]),six(b[o+1]),six(b[o+2])];});
    }
  };
  // AutoCAD colour index to screen colour, drawn on white paper (so colour 7 is black)
  function aci(i){
    const fixed=['#000000','#ff0000','#ffff00','#00ff00','#00ffff','#0000ff','#ff00ff','#000000','#808080','#c0c0c0'];
    if(i<10)return fixed[i];
    const hex=a=>'#'+a.map(v=>Math.round(v).toString(16).padStart(2,'0')).join('');
    if(i>=250){const g=[51,91,132,173,214,255][i-250];return hex([g,g,g]);}
    const hue=Math.floor((i-10)/10)*15,value=[255,165,127,76,38][Math.floor((i%10)/2)],sat=i%2?0.5:1;
    return hex([5,3,1].map(k=>{const t=(k+hue/60)%6;return value*(1-sat*Math.max(0,Math.min(t,4-t,1)));}));
  }
  function slide(b){
    if(new TextDecoder('latin1').decode(b.subarray(0,13))!=='AutoCAD Slide')bad('This is not an AutoCAD slide.');
    if(new TextDecoder('latin1').decode(b.subarray(0,21))==='AutoCAD Slide Library')bad('This is a slide library (.slb), not a single slide.');
    if(b[17]!==0x56||b[18]!==2)bad('This slide uses an older layout (before AutoCAD release 9) that is not supported.');
    const le=b[29]===0x34&&b[30]===0x12;if(!le&&!(b[29]===0x12&&b[30]===0x34))bad();
    const v=new DataView(b.buffer,b.byteOffset,b.length);
    const W=v.getUint16(19,le)+1,H=v.getUint16(21,le)+1;size(W,H);
    const aspect=v.getInt32(23,le)/1e7;
    let p=31,color=7,lx=0,ly=0,shapes=[],fill=null,path='';
    const flush=()=>{if(path){shapes.push('<path stroke="'+aci(color)+'" d="'+path+'"/>');path='';}};
    const need=n=>{if(p+n>b.length)bad('This slide ends early.');};
    const word=()=>{need(2);const x=v.getInt16(p,le);p+=2;return x;};
    const byte=()=>{need(1);return v.getInt8(p++);};
    const line=(a,c,d,e)=>{path+='M'+a+' '+(H-1-c)+'L'+d+' '+(H-1-e);if(path.length>20000)flush();};
    for(;;){
      need(2);const rec=v.getUint16(p,le),type=rec>>8,low=rec<<24>>24;p+=2;
      if(type<=0x7f){const x=rec<<16>>16,y=word(),tx=word(),ty=word();line(x,y,tx,ty);lx=x;ly=y;}
      else if(type===0xfb){const dy=byte(),dx2=byte(),dy2=byte(),nx=lx+low,ny=ly+dy;line(nx,ny,lx+dx2,ly+dy2);lx=nx;ly=ny;}
      else if(type===0xfc)break;
      else if(type===0xfd){
        const x=word(),y=word();
        if(y<0){if(fill&&fill.length){flush();shapes.push('<polygon fill="'+aci(color)+'" points="'+fill.join(' ')+'"/>');fill=null;}else fill=[];}
        else{if(!fill)fill=[];fill.push(x+','+(H-1-y));}
      }
      else if(type===0xfe){const dy=byte(),nx=lx+low,ny=ly+dy;line(nx,ny,lx,ly);lx=nx;ly=ny;}
      else if(type===0xff){flush();color=rec&255;}
      else bad('This slide has a record type that is not supported.');
      if(shapes.length>400000)bad('This slide is too complex to read here.');
    }
    flush();
    if(!shapes.length)bad('This slide is empty.');
    // the aspect ratio records how wide the drawing area really was compared with its height
    const shownH=H,shownW=aspect>0.1&&aspect<10?Math.round(H*aspect):W,scale=Math.max(1,Math.min(8,Math.round(1200/Math.max(shownW,shownH))));
    return {w:shownW*scale,h:shownH*scale,svg:'<svg xmlns="http://www.w3.org/2000/svg" width="'+shownW*scale+'" height="'+shownH*scale+'" viewBox="0 0 '+W+' '+H+'" preserveAspectRatio="none"><rect width="100%" height="100%" fill="#ffffff"/><g fill="none" stroke-width="1" stroke-linecap="square">'+shapes.join('')+'</g></svg>'};
  }
  window.ConvertOldRaster=async function(file,target){
    if(file.size>60*1024*1024)bad('This file is too large to read here.');
    const b=new Uint8Array(await file.arrayBuffer()),ext=file.name.split('.').pop().toLowerCase();
    if(ext!=='sld')return readers[ext](b);
    const s=slide(b),blob=new Blob([s.svg],{type:'image/svg+xml'});
    if(target==='svg')return blob;
    const url=URL.createObjectURL(blob);
    try{const img=new Image();img.src=url;await img.decode();size(s.w,s.h);const c=canvas(s.w,s.h);c.getContext('2d').drawImage(img,0,0,s.w,s.h);return await png(c);}
    finally{URL.revokeObjectURL(url);}
  };
})();
