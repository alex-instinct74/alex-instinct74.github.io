// Aseprite sprites (.aseprite), composited on this device with Aseprite's own blend math
(function(){
  const LIMIT=50*1024*1024,PIXELS=60000000;
  const bad=m=>{throw Error(m||'This Aseprite file is damaged or cut off.');};
  async function inflate(bytes,expected){
    if(expected>LIMIT*4)bad('This sprite is too large to convert here.');
    let data;try{data=new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer());}catch{bad();}
    if(data.length<expected)bad();return data;
  }
  async function parse(u8){
    const v=new DataView(u8.buffer,u8.byteOffset,u8.byteLength);
    const u16=o=>v.getUint16(o,true),s16=o=>v.getInt16(o,true),u32=o=>v.getUint32(o,true);
    const str=o=>new TextDecoder().decode(u8.subarray(o+2,o+2+u16(o)));
    if(u8.length<128||u16(4)!==0xA5E0)bad('This is not an Aseprite sprite. (.ase is also used for Adobe swatches.)');
    const count=u16(6),w=u16(8),h=u16(10),depth=u16(12),flags=u32(14),speed=u16(18),clear=u8[28];
    if(!w||!h||!count||![8,16,32].includes(depth))bad();
    if(w*h>16000000||w*h*count>PIXELS)bad('This sprite is too large to convert here.');
    const doc={w,h,depth,clear,layers:[],frames:[],tags:[],tilesets:new Map(),palette:Array.from({length:256},()=>[0,0,0,255])};
    let o=128,hasNewPalette=false;
    for(let f=0;f<count;f++){
      if(o+16>u8.length||u16(o+4)!==0xF1FA)bad();
      const end=o+u32(o),chunks=u32(o+12)||u16(o+6),frame={duration:u16(o+8)||speed,cels:[]};if(end>u8.length)bad();
      let c=o+16;
      for(let i=0;i<chunks;i++){
        const size=u32(c),type=u16(c+4),d=c+6,next=c+size;if(size<6||next>end)bad();
        if(type===0x2004){const fl=u16(d);doc.layers.push({visible:!!(fl&1),background:!!(fl&8),reference:!!(fl&64),kind:u16(d+2),level:u16(d+4),mode:u16(d+10),opacity:flags&1?u8[d+12]:255,name:str(d+16),tileset:u16(d+2)===2?u32(d+18+u16(d+16)):null});}
        else if(type===0x2005){
          const cel={layer:u16(d),x:s16(d+2),y:s16(d+4),opacity:u8[d+6],kind:u16(d+7),z:s16(d+9)},p=d+16;
          if(cel.kind===1)cel.link=u16(p);
          else{cel.w=u16(p);cel.h=u16(p+2);if(cel.w*cel.h>16000000)bad('This sprite is too large to convert here.');
            if(cel.kind===0)cel.data=u8.subarray(p+4,p+4+cel.w*cel.h*depth/8);
            else if(cel.kind===2)cel.data=await inflate(u8.subarray(p+4,next),cel.w*cel.h*depth/8);
            else if(cel.kind===3){if(u16(p+4)!==32)bad('This tilemap uses a tile size this converter does not read.');cel.masks=[u32(p+6),u32(p+10),u32(p+14),u32(p+18)];cel.data=await inflate(u8.subarray(p+32,next),cel.w*cel.h*4);}
            else bad('This sprite has a cel type this converter does not read.');
            if(cel.kind!==3&&cel.data.length<cel.w*cel.h*depth/8)bad();}
          frame.cels.push(cel);
        }else if(type===0x2023){
          const id=u32(d),fl=u32(d+4),n=u32(d+8),tw=u16(d+12),th=u16(d+14);let p=d+32;p+=2+u16(p);if(fl&1)p+=8;
          if(!(fl&2))bad('This sprite uses a tileset stored in another file.');
          doc.tilesets.set(id,{n,tw,th,zeroEmpty:!!(fl&4),data:await inflate(u8.subarray(p+4,p+4+u32(p)),tw*th*n*depth/8)});
        }else if(type===0x2019){
          hasNewPalette=true;const first=u32(d+4),last=u32(d+8);let p=d+20;if(last>65535)bad();
          for(let k=first;k<=last;k++){const fl=u16(p);doc.palette[k]=[u8[p+2],u8[p+3],u8[p+4],u8[p+5]];p+=6;if(fl&1)p+=2+u16(p);}
        }else if((type===4||type===0x11)&&!hasNewPalette){
          const scale=type===0x11?x=>(x<<2)|(x>>4):x=>x;let p=d+2,k=0;
          for(let n=u16(d);n>0;n--){k+=u8[p++];let len=u8[p++]||256;while(len--){doc.palette[k++]=[scale(u8[p]),scale(u8[p+1]),scale(u8[p+2]),255];p+=3;}}
        }else if(type===0x2018){
          let p=d+10;for(let n=u16(d);n>0;n--){doc.tags.push({from:u16(p)+1,to:u16(p+2)+1,direction:['forward','reverse','ping-pong','ping-pong reverse'][u8[p+4]]||'forward',name:str(p+17)});p+=19+u16(p+17);}
        }
        c=next;
      }
      doc.frames.push(frame);o=end;
    }
    // a layer inside a hidden group is hidden too
    const shown=[];for(const l of doc.layers){shown[l.level]=l.visible&&(l.level===0||shown[l.level-1]);l.shown=shown[l.level]&&!l.reference;}
    return doc;
  }
  /* ---------- Aseprite's blend functions (8-bit integer math) ---------- */
  const mul=(a,b)=>{const t=a*b+128;return((t>>8)+t)>>8;},div=(a,b)=>Math.floor((a*255+(b>>1))/b);
  const screen=(b,s)=>b+s-mul(b,s),hard=(b,s)=>s<128?mul(b,s<<1):screen(b,(s<<1)-255);
  const soft=(b,s)=>{const bf=b/255,sf=s/255,d=bf<=0.25?((16*bf-12)*bf+4)*bf:Math.sqrt(bf);return Math.floor((sf<=0.5?bf-(1-2*sf)*bf*(1-bf):bf+(2*sf-1)*(d-bf))*255+0.5);};
  const channel={1:mul,2:screen,3:(b,s)=>hard(s,b),4:Math.min,5:Math.max,
    6:(b,s)=>{if(!b)return 0;s=255-s;return b>=s?255:div(b,s);},7:(b,s)=>{if(b===255)return 255;b=255-b;return b>=s?0:255-div(b,s);},
    8:hard,9:soft,10:(b,s)=>Math.abs(b-s),11:(b,s)=>b+s-2*mul(b,s),16:(b,s)=>Math.min(b+s,255),17:(b,s)=>Math.max(b-s,0),18:(b,s)=>!b?0:b>=s?255:div(b,s)};
  const lum=c=>0.3*c[0]+0.59*c[1]+0.11*c[2],sat=c=>Math.max(...c)-Math.min(...c);
  function setLum(c,l){const d=l-lum(c);c=c.map(x=>x+d);const L=lum(c),n=Math.min(...c),x=Math.max(...c);if(n<0)c=c.map(k=>L+(k-L)*L/(L-n));if(x>1)c=c.map(k=>L+(k-L)*(1-L)/(x-L));return c;}
  // same channel picking as Aseprite, including which one wins a tie
  function setSat(c,s){
    const least=(x,y,z)=>c[x]<c[y]?(c[x]<c[z]?x:z):(c[y]<c[z]?y:z),most=(x,y,z)=>c[x]>c[y]?(c[x]>c[z]?x:z):(c[y]>c[z]?y:z);
    const middle=(x,y,z)=>c[x]>c[y]?(c[y]>c[z]?y:(c[x]>c[z]?z:x)):(c[y]>c[z]?(c[z]>c[x]?z:x):y);
    c=c.slice();const n=least(0,1,2),m=middle(0,1,2),x=most(0,1,2);
    if(c[x]>c[n]){c[m]=(c[m]-c[n])*s/(c[x]-c[n]);c[x]=s;}else c[m]=c[x]=0;c[n]=0;return c;
  }
  const hsl={12:(b,s)=>setLum(setSat(s,sat(b)),lum(b)),13:(b,s)=>setLum(setSat(b,sat(s)),lum(b)),14:(b,s)=>setLum(s,lum(b)),15:(b,s)=>setLum(b,lum(s))};
  function normal(B,S,op){
    if(!B[3])return [S[0],S[1],S[2],mul(S[3],op)];
    if(!S[3])return B;
    const sa=mul(S[3],op),ra=sa+B[3]-mul(B[3],sa);
    return [0,1,2].map(i=>ra?B[i]+Math.trunc((S[i]-B[i])*sa/ra):0).concat(ra);
  }
  function merge(B,S,op){
    let rgb;if(!B[3])rgb=S;else if(!S[3])rgb=B;else rgb=[0,1,2].map(i=>B[i]+mul(S[i]-B[i],op));
    const a=B[3]+mul(S[3]-B[3],op);return a?[rgb[0],rgb[1],rgb[2],a]:[0,0,0,0];
  }
  function blend(B,S,op,mode){
    if(!mode||!B[3])return normal(B,S,op);
    let c;if(hsl[mode]){const r=hsl[mode]([B[0]/255,B[1]/255,B[2]/255],[S[0]/255,S[1]/255,S[2]/255]);c=r.map(x=>Math.max(0,Math.min(255,Math.trunc(255*x))));}
    else{const f=channel[mode];c=[f(B[0],S[0]),f(B[1],S[1]),f(B[2],S[2])];}
    const blended=normal(B,[c[0],c[1],c[2],S[3]],op),mixed=merge(normal(B,S,op),blended,B[3]);
    return merge(mixed,blended,mul(B[3],mul(S[3],op)));
  }
  function pixel(doc,data,i,background){
    if(doc.depth===32)return [data[i*4],data[i*4+1],data[i*4+2],data[i*4+3]];
    if(doc.depth===16)return [data[i*2],data[i*2],data[i*2],data[i*2+1]];
    const k=data[i];return k===doc.clear&&!background?[0,0,0,0]:doc.palette[k];
  }
  function render(doc,index){
    const {w,h}=doc,px=new Uint8ClampedArray(w*h*4);
    const cels=doc.frames[index].cels.filter(c=>doc.layers[c.layer]?.shown).sort((a,b)=>(a.layer+a.z)-(b.layer+b.z)||a.z-b.z);
    for(const cel of cels){
      const layer=doc.layers[cel.layer];if(layer.mode>18)bad('This sprite uses a blend mode this converter does not read.');
      let source=cel;
      if(cel.kind===1){source=doc.frames[cel.link]?.cels.find(c=>c.layer===cel.layer);if(!source||source.kind===1)bad();}
      const op=mul(source.opacity,layer.opacity),x0=source.x,y0=source.y;
      const put=(x,y,S)=>{if(x<0||y<0||x>=w||y>=h||!S[3])return;const at=(y*w+x)*4,r=blend([px[at],px[at+1],px[at+2],px[at+3]],S,op,layer.mode);px[at]=r[0];px[at+1]=r[1];px[at+2]=r[2];px[at+3]=r[3];};
      if(source.kind===3){
        const set=doc.tilesets.get(layer.tileset);if(!set)bad();
        const t=new DataView(source.data.buffer,source.data.byteOffset),[idMask,xMask,yMask,dMask]=source.masks;
        for(let ty=0;ty<source.h;ty++)for(let tx=0;tx<source.w;tx++){
          const word=t.getUint32((ty*source.w+tx)*4,true),id=(word&idMask)>>>0;
          if(id>=set.n)bad();if(!id&&set.zeroEmpty)continue;
          const {tw,th}=set,left=x0+tx*tw,top=y0+ty*th;
          if(left>=w||top>=h||left+tw<=0||top+th<=0)continue;
          for(let y=0;y<th;y++)for(let x=0;x<tw;x++){let sx=x,sy=y;if(word&dMask){sx=y;sy=x;}if(word&xMask)sx=tw-1-sx;if(word&yMask)sy=th-1-sy;put(left+x,top+y,pixel(doc,set.data,(id*th+sy)*tw+sx,false));}
        }
      }else{
        for(let y=Math.max(0,-y0);y<source.h&&y+y0<h;y++)for(let x=Math.max(0,-x0);x<source.w&&x+x0<w;x++)put(x0+x,y0+y,pixel(doc,source.data,y*source.w+x,layer.background));
      }
    }
    return px;
  }
  // written by hand: a canvas would round the colors of see-through pixels
  const crcTable=Array.from({length:256},(_,n)=>{for(let k=0;k<8;k++)n=n&1?0xedb88320^(n>>>1):n>>>1;return n>>>0;});
  async function png(px,w,h){
    const raw=new Uint8Array((w*4+1)*h);for(let y=0;y<h;y++)raw.set(px.subarray(y*w*4,(y+1)*w*4),y*(w*4+1)+1);
    const data=new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer());
    const chunk=(type,body)=>{const b=new Uint8Array(body.length+12),v=new DataView(b.buffer);v.setUint32(0,body.length);for(let i=0;i<4;i++)b[4+i]=type.charCodeAt(i);b.set(body,8);let c=0xffffffff;for(let i=4;i<8+body.length;i++)c=crcTable[(c^b[i])&255]^(c>>>8);v.setUint32(8+body.length,(c^0xffffffff)>>>0);return b;};
    const head=new Uint8Array(13),v=new DataView(head.buffer);v.setUint32(0,w);v.setUint32(4,h);head[8]=8;head[9]=6;
    return new Blob([new Uint8Array([137,80,78,71,13,10,26,10]),chunk('IHDR',head),chunk('IDAT',data),chunk('IEND',new Uint8Array(0))],{type:'image/png'});
  }
  function gif(doc,images){
    const {w,h}=doc,colors=new Map(),holes=images.some(px=>px.some((a,i)=>i%4===3&&a<128)),palette=holes?[0]:[];
    const frames=images.map(px=>{const out=new Uint8Array(w*h);for(let i=0;i<w*h;i++){if(px[i*4+3]<128)continue;const rgb=px[i*4]*65536+px[i*4+1]*256+px[i*4+2];let k=colors.get(rgb);if(k===undefined){if(palette.length>255)bad('This animation has more than 256 colors, which a GIF cannot hold. Choose ZIP to get every frame as a PNG.');k=palette.length;palette.push(rgb);colors.set(rgb,k);}out[i]=k;}return out;});
    let size=2;while(size<palette.length)size*=2;while(palette.length<size)palette.push(0);
    if(w*h*frames.length>20000000)bad('This animation is too large for a GIF here. Choose ZIP to get every frame as a PNG.');
    const buf=new Uint8Array(4096+frames.length*(w*h*2+1024)),writer=new (window.GifWriter||window.omggif.GifWriter)(buf,w,h,{palette,loop:0});
    frames.forEach((f,i)=>writer.addFrame(0,0,w,h,f,{delay:Math.max(2,Math.round(doc.frames[i].duration/10)),...(holes?{transparent:0,disposal:2}:{})}));
    return new Blob([buf.subarray(0,writer.end())],{type:'image/gif'});
  }
  window.ConvertAseprite=async function(file,ext,target){
    if(file.size>LIMIT)throw Error('These files are limited to 50 MB.');
    let doc;try{doc=await parse(new Uint8Array(await file.arrayBuffer()));}catch(e){if(e instanceof RangeError)bad();throw e;}
    if(target==='png')return png(render(doc,0),doc.w,doc.h);
    if(target==='gif')return gif(doc,doc.frames.map((_,i)=>render(doc,i)));
    const zip=new window.JSZip(),digits=String(doc.frames.length).length;
    for(let i=0;i<doc.frames.length;i++)zip.file('frame-'+String(i+1).padStart(digits,'0')+'.png',await png(render(doc,i),doc.w,doc.h));
    zip.file('sprite.json',JSON.stringify({width:doc.w,height:doc.h,frameDurationsMs:doc.frames.map(f=>f.duration),tags:doc.tags,layers:doc.layers.map(l=>({name:l.name,visible:l.shown,group:l.kind===1}))},null,2)+'\n');
    return zip.generateAsync({type:'blob',compression:'DEFLATE'});
  };
})();
