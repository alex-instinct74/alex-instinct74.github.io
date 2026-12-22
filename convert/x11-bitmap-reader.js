/* Standalone X11 bitmap parsers. Read bytes only; never execute an XPM declaration. */
self.X11Bitmap=function(ext,b,shape,fail){
  function colors(text){
    if(/^none$/i.test(text))return 0;
    const parts=/^rgb:([0-9a-f]{1,4})\/([0-9a-f]{1,4})\/([0-9a-f]{1,4})$/i.exec(text);
    let triple=parts?parts.slice(1):null;
    if(!triple&&/^#(?:[0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{9}|[0-9a-f]{12})$/i.test(text)){
      const n=(text.length-1)/3;triple=[text.slice(1,n+1),text.slice(n+1,2*n+1),text.slice(2*n+1)];
    }
    if(triple){const a=triple.map(x=>Math.round(parseInt(x,16)*255/(16**x.length-1)));return ((a[0]<<24)|(a[1]<<16)|(a[2]<<8)|255)>>>0;}
    const n=text.toLowerCase().replace(/\s+/g,'');
    if(Object.hasOwn(self.X11Colors,n))return ((self.X11Colors[n]<<8)|255)>>>0;
    return null;
  }
  function xpm(){
    const txt=new TextDecoder('utf-8',{fatal:true}).decode(b);
    const stem=/^\s*\/\*\s*XPM\s*\*\/\s*(?:static\s+)?(?:const\s+)?char\s*\*\s*(?:const\s+)?[a-z_]\w*\s*\[\s*\]\s*=\s*\{/i.exec(txt);
    if(!stem)fail('Not a supported XPM3 C-style pixmap.');
    let p=stem[0].length;
    function skip(){
      for(;;){while(p<txt.length&&/\s/.test(txt[p]))p++;
        if(txt.startsWith('/*',p)){const next=txt.indexOf('*/',p+2);if(next<0)fail('Unclosed XPM comment.');p=next+2;}
        else if(txt.startsWith('//',p)){const next=txt.indexOf('\n',p+2);p=next<0?txt.length:next+1;}
        else return;
      }
    }
    function quoted(){
      skip();if(txt[p++]!=='"')fail('XPM is missing an image string.');
      let q='';
      while(p<txt.length){
        let c=txt[p++];
        if(c==='"'){skip();if(txt[p]===',')p++;else if(txt[p]!=='}')fail('Invalid XPM separator.');return q;}
        if(c==='\\'){
          c=txt[p++];
          if(/[0-7]/.test(c)){let n=c;for(let i=0;i<2&&/[0-7]/.test(txt[p]);i++)n+=txt[p++];const decoded=parseInt(n,8);if(decoded<32||decoded>126)fail('Unsupported byte escape in XPM.');c=String.fromCharCode(decoded);}
          else if(c!=='"'&&c!=='\\'&&c!=='?')fail('Unsupported byte escape in XPM.');
        }
        if(c<' '||c>'~')fail('XPM palette symbols must be printable ASCII.');
        q+=c;if(q.length>65536)fail('XPM image string is too long.');
      }
      fail('Unclosed XPM image string.');
    }
    const m=/^(\d+)\s+(\d+)\s+(\d+)\s+(\d+)(?:\s+\d+\s+\d+)?$/.exec(quoted().trim());
    if(!m)fail('Invalid XPM image header or unsupported XPM extensions.');
    const w=+m[1],h=+m[2],n=+m[3],k=+m[4];
    if(n<1||n>4096||k<1||k>8)fail('XPM palette is too large.');
    const data=shape(w,h),map=new Map();
    for(let i=0;i<n;i++){
      const s=quoted(),code=s.slice(0,k),tail=s.slice(k),pairs=[...tail.matchAll(/(?:^|\s)(c|s|m|g4|g)\s+(.+?)(?=\s+(?:c|s|m|g4|g)\s+|$)/g)];
      if(map.has(code)||!/^\s/.test(tail)||!pairs.length)fail('Invalid XPM palette entry.');
      const choice=['c','g','g4','m'].map(key=>pairs.find(x=>x[1]===key)?.[2]?.trim()).filter(Boolean).map(colors).find(v=>v!==null);
      if(choice===undefined)fail('An XPM palette color is unsupported.');
      map.set(code,choice);
    }
    for(let y=0,o=0;y<h;y++){
      const line=quoted();if(line.length!==w*k)fail('XPM pixel row does not match the image width.');
      for(let x=0;x<line.length;x+=k){const v=map.get(line.slice(x,x+k));if(v===undefined)fail('An XPM pixel has no palette entry.');data[o++]=v>>>24;data[o++]=(v>>>16)&255;data[o++]=(v>>>8)&255;data[o++]=v&255;}
    }
    skip();if(txt[p++]!=='}')fail('Unexpected data after XPM pixel rows.');skip();if(txt[p]===';')p++;skip();if(p!==txt.length)fail('Expected one standalone XPM image.');
    return [w,h,data];
  }
  function xwd(){
    if(b.length<101)fail('Not a complete X11 window dump.');
    const d=new DataView(b.buffer,b.byteOffset,b.length),u=p=>d.getUint32(p),head=u(0),w=u(16),h=u(20),depth=u(12),order=u(28),pad=u(40),bits=u(44),stride=u(48),visual=u(52),n=u(76);
    if(u(4)!==7||u(8)!==2||u(24)!==0||head<101||head>b.length||b[head-1]!==0||![0,1].includes(order)||![8,16,32].includes(pad)||![8,16,24,32].includes(bits)||depth<1||depth>bits||visual>5)fail('XWD preview supports version-7 ZPixmap dumps with 8-, 16-, 24- or 32-bit pixel storage.');
    const data=shape(w,h),step=bits/8,offset=head+n*12;
    if(stride<w*step||stride%(pad/8)||offset+h*stride!==b.length||n>4096)fail('XWD row sizes or color table do not match the file length.');
    let masks=null;const palette=new Map(),grey=visual<=1;
    if(visual>=4){
      if(visual===5&&n)fail('XWD DirectColor dumps with custom channel tables are not supported.');
      let used=0;
      masks=[u(56),u(60),u(64)].map(mask=>{
        if(!mask||(used&mask)||bits<32&&mask>=2**bits)fail('Invalid XWD RGB masks.');
        used=(used|mask)>>>0;let shift=0;while(!((mask>>>shift)&1))shift++;
        const max=mask>>>shift;if((max&(max+1))!==0)fail('Non-contiguous XWD RGB masks are not supported.');return [mask,shift,max];
      });
    }else{
      if(bits!==8||n>256||!n&&!grey)fail('An indexed XWD needs its stored color table.');
      for(let i=0,p=head;i<n;i++,p+=12){
        const k=u(p);if(k>=256||palette.has(k))fail('Invalid XWD color table.');
        palette.set(k,[4,6,8].map(j=>Math.round(d.getUint16(p+j)/257)));
      }
    }
    for(let y=0,o=0;y<h;y++)for(let x=0;x<w;x++){
      const p=offset+y*stride+step*x;let v=0;
      if(order===0){for(let k=step-1;k>=0;k--)v=v*256+b[p+k];}
      else for(let k=0;k<step;k++)v=v*256+b[p+k];
      let pixel;
      if(masks)pixel=masks.map(m=>Math.round(((v&m[0])>>>m[1])*255/m[2]));
      else if(n){pixel=palette.get(v);if(!pixel)fail('An XWD pixel has no color table entry.');}
      else{const m=2**depth-1;if(v>m)fail('XWD grayscale pixel exceeds its depth.');const g=Math.round(v*255/m);pixel=[g,g,g];}
      data[o++]=pixel[0];data[o++]=pixel[1];data[o++]=pixel[2];data[o++]=255;
    }
    return [w,h,data];
  }
  return ext==='xpm'?xpm():xwd();
};
