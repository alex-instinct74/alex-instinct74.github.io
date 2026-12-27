// CALS raster (Group 4), raw Group 3 fax pages and DEC sixel graphics to PNG
(function(){
  const bad=m=>{throw Error(m||'This image is damaged or cut off.');};
  const png=(w,h,px,turn,mirror)=>{
    const c=document.createElement('canvas');c.width=w;c.height=h;c.getContext('2d').putImageData(new ImageData(px,w,h),0,0);
    let out=c;
    if(turn||mirror){
      out=document.createElement('canvas');const side=turn%180!==0;out.width=side?h:w;out.height=side?w:h;
      const x=out.getContext('2d');x.translate(out.width/2,out.height/2);x.rotate(-turn*Math.PI/180);if(mirror)x.scale(1,-1);x.drawImage(c,-w/2,-h/2);
    }
    return new Promise((ok,no)=>out.toBlob(b=>b?ok(b):no(Error('The picture could not be saved.')),'image/png'));
  };
  // put the compressed fax lines in a one-strip TIFF and let the TIFF decoder do the work
  function decodeFax(data,w,h,compression,fillOrder){
    const tags=[[256,4,w],[257,4,h],[258,3,1],[259,3,compression],[262,3,0],[266,3,fillOrder],[273,4,0],[277,3,1],[278,4,h],[279,4,data.length]];
    const start=8+2+tags.length*12+4,out=new Uint8Array(start+data.length),v=new DataView(out.buffer);
    out[0]=out[1]=73;v.setUint16(2,42,true);v.setUint32(4,8,true);v.setUint16(8,tags.length,true);
    tags.forEach(([t,type,val],i)=>{const at=10+i*12;v.setUint16(at,t,true);v.setUint16(at+2,type,true);v.setUint32(at+4,1,true);const x=t===273?start:val;if(type===3)v.setUint16(at+8,x,true);else v.setUint32(at+8,x,true);});
    out.set(data,start);
    const page=window.UTIF.decode(out.buffer)[0];window.UTIF.decodeImage(out.buffer,page);
    const rgba=window.UTIF.toRGBA8(page);if(rgba.length!==w*h*4)bad();
    return new Uint8ClampedArray(rgba);
  }
  const limit=(w,h)=>{if(!(w>0&&h>0&&w<=32000&&h<=32000&&w*h<=6e7))bad('This picture is too large or has an impossible size.');};
  function cals(b){
    const head=new TextDecoder('latin1').decode(b.subarray(0,2048));
    const get=k=>{const m=new RegExp(k+':\\s*([^\\x00]{0,40})','i').exec(head);return m&&m[1].trim();};
    const type=get('rtype'),size=/^(\d+),\s*(\d+)/.exec(get('rpelcnt')||''),turn=/^(\d+),\s*(\d+)/.exec(get('rorient')||'');
    if(!size||b.length<=2048)bad('This is not a CALS raster image.');
    if(type!=null&&!/^1(\D|$)/.test(type))bad('Only type 1 (single tile) CALS images are supported.');
    const w=+size[1],h=+size[2];limit(w,h);
    const path=turn?+turn[1]%360:0,prog=turn?+turn[2]%360:270;
    return png(w,h,decodeFax(b.subarray(2048),w,h,4,1),path,prog===90);
  }
  // count end-of-line marks (11 or more zero bits then a one) that are followed by picture data
  function lines(b,lsb){
    let zeros=0,rows=0,pending=false,since=0;
    for(let i=0;i<b.length*8;i++){
      const bit=(b[i>>3]>>(lsb?i&7:7-(i&7)))&1;
      if(!bit){zeros++;since++;continue;}
      if(zeros>=11){
        // two marks in a row (no data between) end the page
        if(pending&&since<=13){if(rows)break;}else{if(pending)rows++;pending=true;}
        since=0;
      }else since++;
      zeros=0;
    }
    if(pending&&since>24)rows++;
    return rows;
  }
  function g3(b){
    if((b[0]===73&&b[1]===73&&b[2]===42)||(b[0]===77&&b[1]===77&&b[3]===42))bad('This is a TIFF file with a fax extension. Rename it to .tif to convert it.');
    const msb=lines(b,false),lsb=lines(b,true),h=Math.max(msb,lsb);
    if(h<8)bad('No Group 3 fax lines were found in this file.');
    limit(1728,h);
    return png(1728,h,decodeFax(b,1728,h,3,lsb>msb?2:1));
  }
  function sixel(b){
    let p=0;
    while(p<b.length&&!((b[p]===0x1b&&b[p+1]===0x50)||b[p]===0x90))p++;
    if(p>=b.length)bad('No sixel graphics were found in this file.');
    p+=b[p]===0x90?1:2;
    const num=()=>{let n=0,any=false;while(b[p]>=48&&b[p]<=57){n=Math.min(n*10+b[p++]-48,1e7);any=true;}return any?n:null;};
    const args=()=>{const a=[num()];while(b[p]===59){p++;a.push(num());}return a;};
    const intro=args();if(b[p]!==0x71)bad('No sixel graphics were found in this file.');p++;
    const see=intro[1]===1;
    const pct=v=>Math.round(Math.min(v,100)*2.55);
    const pal=[[0,0,0],[20,20,80],[80,13,13],[20,80,20],[80,20,80],[20,80,80],[80,80,20],[53,53,53],[26,26,26],[33,33,60],[60,26,26],[33,60,33],[60,33,60],[33,60,60],[60,60,33],[80,80,80]].map(c=>c.map(pct));
    const hls=(h,l,s)=>{h=((h+240)%360)/360;l/=100;s/=100;const q=l<.5?l*(1+s):l+s-l*s,m=2*l-q;return [1/3,0,-1/3].map(d=>{const t=(h+d+1)%1;return Math.round(255*(t<1/6?m+(q-m)*6*t:t<.5?q:t<2/3?m+(q-m)*(2/3-t)*6:m));});};
    let color=0,x=0,y=0,maxX=0,maxY=0,rw=0,rh=0,work=0;
    const bands=[];
    const put=(bits,n)=>{
      if(x+n>8192||y+6>8192||(work+=n)>3e7)bad('This picture is too large.');
      if(bits){const band=bands[y/6]||(bands[y/6]=new Map());for(let k=0;k<6;k++)if(bits>>k&1){for(let i=0;i<n;i++)band.set((x+i)*6+k,pal[color]||pal[0]);if(y+k+1>maxY)maxY=y+k+1;}if(x+n>maxX)maxX=x+n;}
      x+=n;
    };
    while(p<b.length){
      const c=b[p++];
      if(c===0x1b||c===0x9c)break;
      if(c===34){const a=args();rw=a[2]||0;rh=a[3]||0;}
      else if(c===35){const a=args();color=(a[0]||0)&1023;if(a.length>=5)pal[color]=a[1]===1?hls(a[2]||0,a[3]||0,a[4]||0):[a[2]||0,a[3]||0,a[4]||0].map(pct);}
      else if(c===33){const n=num()||1,d=b[p++];if(d>=63&&d<=126)put(d-63,n);}
      else if(c===36)x=0;
      else if(c===45){x=0;y+=6;}
      else if(c>=63&&c<=126)put(c-63,1);
    }
    const w=Math.max(rw,maxX),h=Math.max(rh,maxY);
    if(!w||!h)bad('This sixel file draws nothing.');limit(w,h);if(w>8192||h>8192)bad('This picture is too large.');
    const px=new Uint8ClampedArray(w*h*4);
    if(!see){const c=pal[0];for(let i=0;i<px.length;i+=4){px[i]=c[0];px[i+1]=c[1];px[i+2]=c[2];px[i+3]=255;}}
    bands.forEach((band,row)=>{for(const [key,c] of band){const xx=Math.floor(key/6),yy=row*6+key%6,i=(yy*w+xx)*4;px[i]=c[0];px[i+1]=c[1];px[i+2]=c[2];px[i+3]=255;}});
    return png(w,h,px);
  }
  const KIND={cal:cals,cals,mil:cals,g3,six:sixel,sixel};
  window.ConvertFaxImage=async(file,ext)=>{
    if(file.size>64<<20)bad('These images are limited to 64 MB.');
    return KIND[ext](new Uint8Array(await file.arrayBuffer()));
  };
})();
