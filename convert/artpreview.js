// Procreate artwork (full-size flattened image and layers); Affinity, Blender, CorelDRAW and Clip Studio saved previews
(function(){
  const bad=m=>{throw Error(m);};
  const le32=(b,o)=>(b[o]|b[o+1]<<8|b[o+2]<<16|b[o+3]<<24)>>>0;
  const be=(b,o)=>{let v=0;for(let i=0;i<8;i++)v=v*256+b[o+i];return v;};
  const ascii=(b,o,n)=>String.fromCharCode.apply(null,b.subarray(o,o+n));
  const canvas=(w,h)=>{const c=document.createElement('canvas');c.width=w;c.height=h;return c;};
  const toBlob=(c,t)=>new Promise((r,j)=>{
    if(t==='jpg'){const d=canvas(c.width,c.height),x=d.getContext('2d');x.fillStyle='#fff';x.fillRect(0,0,d.width,d.height);x.drawImage(c,0,0);c=d;}
    c.toBlob(b=>b?r(b):j(Error('This browser could not encode an image that large.')),t==='jpg'?'image/jpeg':'image/png',0.92);});

  // ---- binary property list (NSKeyedArchiver) ----
  function bplist(b){
    if(ascii(b,0,8)!=='bplist00')bad('The document index is not in the expected format.');
    const dv=new DataView(b.buffer,b.byteOffset,b.byteLength),end=b.length-32;
    const uint=(o,n)=>{let v=0;for(let i=0;i<n;i++)v=v*256+b[o+i];return v;};
    const os=b[end+6],rs=b[end+7],count=uint(end+8,8),top=uint(end+16,8),table=uint(end+24,8);
    if(count>2e6)bad('The document index is too large.');
    const memo=new Array(count);
    function obj(i){
      if(memo[i]!==undefined)return memo[i];
      let o=uint(table+i*os,os);const m=b[o++],kind=m>>4;let n=m&15,v;
      const len=()=>{if(n===15){const s=1<<(b[o++]&15);n=uint(o,s);o+=s;}};
      if(kind===0)v=m===9?true:m===8?false:null;
      else if(kind===1){const s=1<<n;v=s===8?Number(dv.getBigInt64(o)):uint(o,s);}
      else if(kind===2)v=n===2?dv.getFloat32(o):dv.getFloat64(o);
      else if(kind===3)v=dv.getFloat64(o);
      else if(kind===8)v={uid:uint(o,n+1)};
      else if(kind===4){len();v=b.subarray(o,o+n);}
      else if(kind===5){len();v=ascii(b,o,n);}
      else if(kind===6){len();v=new TextDecoder('utf-16be').decode(b.subarray(o,o+n*2));}
      else if(kind===10){len();v=memo[i]=[];for(let k=0;k<n;k++)v.push(obj(uint(o+k*rs,rs)));}
      else if(kind===13){len();v=memo[i]={};for(let k=0;k<n;k++)v[obj(uint(o+k*rs,rs))]=obj(uint(o+(n+k)*rs,rs));}
      else bad('The document index uses an unknown value type.');
      return memo[i]=v;
    }
    return obj(top);
  }

  // ---- tile decompressors ----
  function lzo1x(src,size){
    const out=new Uint8Array(size);let ip=0,op=0,state=0,t,len,pos,next;
    const byte=()=>{if(ip>=src.length)bad('A tile is truncated.');return src[ip++];};
    const lit=n=>{if(op+n>size||ip+n>src.length)bad('A tile is damaged.');for(let i=0;i<n;i++)out[op++]=src[ip++];};
    const ext=base=>{let v=0;while(src[ip]===0){v+=255;ip++;}return v+base+byte();};
    if(src[0]>17){t=byte()-17;lit(t);state=t<4?t:4;}
    for(;;){
      t=byte();
      if(t<16){
        if(state===0){if(t===0)t=ext(15);lit(t+3);state=4;continue;}
        next=t&3;
        if(state!==4){pos=op-1-(t>>2)-(byte()<<2);len=2;}
        else{pos=op-2049-(t>>2)-(byte()<<2);len=3;}
      }else if(t>=64){next=t&3;pos=op-1-((t>>2)&7)-(byte()<<3);len=(t>>5)+1;}
      else if(t>=32){len=(t&31)+2;if(len===2)len+=ext(31);const v=byte()|byte()<<8;next=v&3;pos=op-1-(v>>2);}
      else{const high=(t&8)<<11;len=(t&7)+2;if(len===2)len+=ext(7);const v=byte()|byte()<<8;next=v&3;pos=op-high-(v>>2);if(pos===op)break;pos-=16384;}
      if(pos<0||op+len>size)bad('A tile is damaged.');
      while(len--)out[op++]=out[pos++];
      state=next;lit(next);
    }
    if(op!==size)bad('A tile has the wrong size.');
    return out;
  }
  // Apple LZ4 framing: bv41 (compressed, may refer back into earlier blocks), bv4- (stored), bv4$ (end)
  function appleLz4(src,size){
    const out=new Uint8Array(size);let ip=0,op=0;
    while(ip+4<=src.length){
      const magic=ascii(src,ip,4);ip+=4;
      if(magic==='bv4$')break;
      if(magic==='bv4-'){const n=le32(src,ip);ip+=4;if(op+n>size)bad('A tile is damaged.');out.set(src.subarray(ip,ip+n),op);ip+=n;op+=n;continue;}
      if(magic!=='bv41')bad('A tile uses a compression this page does not know.');
      const stop=ip+8+le32(src,ip+4);ip+=8;
      while(ip<stop){
        const token=src[ip++];let n=token>>4,x;
        if(n===15)do{x=src[ip++];n+=x;}while(x===255);
        if(op+n>size||ip+n>src.length)bad('A tile is damaged.');
        out.set(src.subarray(ip,ip+n),op);op+=n;ip+=n;
        if(ip>=stop)break;
        const off=src[ip++]|src[ip++]<<8;let m=token&15;
        if(m===15)do{x=src[ip++];m+=x;}while(x===255);
        m+=4;let p=op-off;
        if(!off||p<0||op+m>size)bad('A tile is damaged.');
        while(m--)out[op++]=out[p++];
      }
    }
    if(op!==size)bad('A tile has the wrong size.');
    return out;
  }

  async function procreate(file,target){
    if(file.size>400<<20)bad('Procreate files are limited to 400 MB here.');
    let zip;try{zip=await window.JSZip.loadAsync(await file.arrayBuffer());}catch(e){bad('This is not a Procreate artwork file, or it is damaged.');}
    const index=zip.file('Document.archive');if(!index)bad('This is not a Procreate artwork file.');
    const plist=bplist(await index.async('uint8array')),objects=plist.$objects;
    const get=v=>v&&v.uid!==undefined?objects[v.uid]:v;
    const root=get(plist.$top.root);
    const [W,H]=String(get(root.size)).match(/\d+/g).map(Number),ts=get(root.tileSize)||256;
    if(!W||!H||W*H>64e6)bad('This canvas is too large to rebuild in the browser.');
    const orientation=get(root.orientation)||1,flipH=!!get(root.flippedHorizontally),flipV=!!get(root.flippedVertically);
    const names=Object.keys(zip.files);
    async function layer(uuid){
      const raw=canvas(W,H),x=raw.getContext('2d');let tiles=0;
      for(const name of names){
        if(!name.startsWith(uuid+'/'))continue;
        const m=/^(\d+)~(\d+)\.(chunk|lz4)$/.exec(name.slice(uuid.length+1));if(!m)continue;
        const col=+m[1],row=+m[2],w=Math.min(ts,W-col*ts),h=Math.min(ts,H-row*ts);if(w<=0||h<=0)continue;
        const data=await zip.files[name].async('uint8array');
        const px=(ascii(data,0,3)==='bv4'?appleLz4:lzo1x)(data,w*h*4);
        const img=x.createImageData(w,h),d=img.data;
        for(let i=0;i<px.length;i+=4){
          const a=px[i+3];if(!a)continue;
          const k=255/a;d[i]=px[i]*k;d[i+1]=px[i+1]*k;d[i+2]=px[i+2]*k;d[i+3]=a;
        }
        x.putImageData(img,col*ts,row*ts);tiles++;
      }
      // rows are stored bottom-up, then the canvas is turned to the way it was displayed
      const turn=orientation===3||orientation===4,out=canvas(turn?H:W,turn?W:H),o=out.getContext('2d');
      o.translate(out.width/2,out.height/2);
      o.scale(flipH?-1:1,flipV?-1:1);
      o.rotate([0,0,Math.PI,-Math.PI/2,Math.PI/2][orientation]||0);
      o.scale(1,-1);
      o.drawImage(raw,-W/2,-H/2);
      return {out,tiles};
    }
    const composite=get(root.composite),id=composite&&get(composite.UUID);
    if(!id)bad('This file has no flattened picture saved in it.');
    const flat=await layer(id);
    if(!flat.tiles)bad('This file has no flattened picture saved in it.');
    if(target!=='zip')return toBlob(flat.out,target);
    const out=new window.JSZip();out.file('composite.png',await toBlob(flat.out,'png'));
    const list=[];
    (function walk(ref,path){
      const node=get(ref);if(!node)return;
      if(node.children){const g=String(get(node.name)||'Group');for(const c of get(node.children)['NS.objects'])walk(c,path+g+' - ');return;}
      if(node.UUID)list.push({id:get(node.UUID),name:path+String(get(node.name)||'Layer'),hidden:!!get(node.hidden),opacity:get(node.opacity)});
    });
    const top=get(root.unwrappedLayers);
    const walk=(ref,path,hidden)=>{
      const node=get(ref);if(!node)return;
      const name=node.name&&get(node.name)!=='$null'?String(get(node.name)):'';
      if(node.children){for(const c of get(node.children)['NS.objects'])walk(c,path+(name||'Group')+' - ',hidden||!!get(node.isHidden));return;}
      if(node.UUID)list.push({id:get(node.UUID),name:path+(name||'Layer'),hidden:hidden||!!get(node.hidden),opacity:get(node.opacity)});
    };
    for(const ref of top?top['NS.objects']:[])walk(ref,'',false);
    if(list.length>150)bad('This artwork has more than 150 layers. Convert it to PNG instead.');
    const info=[];let n=0;
    for(const l of list){
      const r=await layer(l.id);const fn='layers/'+String(++n).padStart(2,'0')+' '+l.name.replace(/[\\/:*?"<>|\x00-\x1f]/g,'_').slice(0,60)+'.png';
      out.file(fn,await toBlob(r.out,'png'));info.push({file:fn,name:l.name,hidden:l.hidden,opacity:l.opacity});
      r.out.width=r.out.height=1;
    }
    out.file('layers.json',JSON.stringify({width:flat.out.width,height:flat.out.height,order:'top layer first',note:'Layer images are raw pixels: opacity, blend modes and masks are not applied. composite.png is the finished picture.',layers:info},null,2));
    return out.generateAsync({type:'blob',compression:'STORE'});
  }

  async function picture(blob,target){
    let bmp;try{bmp=await createImageBitmap(blob);}catch(e){bad('The saved preview inside this file is damaged.');}
    const c=canvas(bmp.width,bmp.height);c.getContext('2d').drawImage(bmp,0,0);bmp.close();
    return toBlob(c,target);
  }

  // Affinity documents carry an uncompressed PNG preview; in a Thmb record
  async function affinity(file,target){
    if(file.size>600<<20)bad('Affinity files are limited to 600 MB here.');
    const b=new Uint8Array(await file.arrayBuffer());
    if(!(b[0]===0&&b[1]===0xff&&b[2]===0x4b&&b[3]===0x41))bad('This is not an Affinity document.');
    // the document's own preview is the PNG inside the Thmb record; other PNGs are placed images
    let best=null;
    for(let t=b.lastIndexOf(0x54);t>=0&&!best;t=t?b.lastIndexOf(0x54,t-1):-1){
      if(ascii(b,t,4)!=='Thmb')continue;
      let i=t+4;while(i<t+96&&!(b[i]===0x89&&b[i+1]===80&&b[i+2]===78&&b[i+3]===71))i++;
      if(i>=t+96)continue;
      let p=8;
      while(i+p+12<=b.length){const n=new DataView(b.buffer,i+p,4).getUint32(0),type=ascii(b,i+p+4,4);p+=12+n;if(type==='IEND'){if(i+p<=b.length)best=b.subarray(i,i+p);break;}}
    }
    if(!best)bad('No saved preview was found in this Affinity document.');
    return picture(new Blob([best],{type:'image/png'}),target);
  }

  // Blender stores the file-browser thumbnail in a TEST block
  async function blend(file,target){
    if(file.size>400<<20)bad('Blender files are limited to 400 MB here.');
    let b=new Uint8Array(await file.arrayBuffer());
    if(b[0]===0x1f&&b[1]===0x8b)b=new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
    else if(b[0]===0x28&&b[1]===0xb5&&b[2]===0x2f&&b[3]===0xfd){
      const z=await import('https://cdn.jsdelivr.net/npm/fzstd@0.1.1/+esm');
      try{b=z.decompress(b);}catch(e){bad('This compressed .blend file could not be unpacked.');}
    }
    if(ascii(b,0,7)!=='BLENDER')bad('This is not a Blender file.');
    let p,head,codeSize,big=false,little=true;
    if(b[7]===0x5f||b[7]===0x2d){little=b[8]===0x76;p=12;head=b[7]===0x2d?24:20;}
    else{p=+ascii(b,7,2)||17;big=true;head=32;little=true;}
    const dv=new DataView(b.buffer,b.byteOffset,b.byteLength);
    while(p+head<=b.length){
      const code=ascii(b,p,4),size=big?Number(dv.getBigInt64(p+16,true)):dv.getInt32(p+4,little);
      if(code==='ENDB'||size<0)break;
      if(code==='TEST'){
        const o=p+head,w=dv.getInt32(o,little),h=dv.getInt32(o+4,little);
        if(w<1||h<1||w>4096||h>4096||size<8+w*h*4||o+size>b.length)bad('The saved thumbnail in this .blend file is damaged.');
        const c=canvas(w,h),x=c.getContext('2d'),img=x.createImageData(w,h);
        for(let y=0;y<h;y++)img.data.set(b.subarray(o+8+(h-1-y)*w*4,o+8+(h-y)*w*4),y*w*4);
        x.putImageData(img,0,0);
        return toBlob(c,target);
      }
      p+=head+size;
    }
    bad('This .blend file was saved without a thumbnail, so there is no picture to extract.');
  }

  // CorelDRAW: newer files are ZIPs with preview PNGs; older RIFF files carry a small DISP bitmap
  async function cdr(file,target){
    if(file.size>400<<20)bad('CorelDRAW files are limited to 400 MB here.');
    const b=new Uint8Array(await file.arrayBuffer());
    if(ascii(b,0,2)==='PK'){
      const zip=await window.JSZip.loadAsync(b);
      const all=Object.keys(zip.files),find=re=>all.find(n=>re.test(n));
      const name=find(/^previews\/page1\.png$/i)||find(/^previews\/thumbnail\.png$/i)||find(/^metadata\/thumbnails\/page1\.bmp$/i)||find(/^metadata\/thumbnails\/thumbnail\.bmp$/i);
      if(!name)bad('No saved preview was found in this CorelDRAW file.');
      return picture(new Blob([await zip.files[name].async('uint8array')]),target);
    }
    if(ascii(b,0,4)!=='RIFF'||ascii(b,8,3).toUpperCase()!=='CDR')bad('This is not a CorelDRAW file.');
    const dv=new DataView(b.buffer);
    for(let p=12;p+8<=b.length;){
      const size=le32(b,p+4);
      if(ascii(b,p,4)==='DISP'&&size>44&&le32(b,p+8)===8&&p+8+size<=b.length){
        const dib=b.subarray(p+12,p+8+size),head=le32(dib,0),bits=dib[14]|dib[15]<<8,used=le32(dib,32);
        const palette=bits<=8?(used||1<<bits)*4:le32(dib,16)===3&&head===40?12:0;
        const bmp=new Uint8Array(14+dib.length),v=new DataView(bmp.buffer);
        bmp[0]=66;bmp[1]=77;v.setUint32(2,bmp.length,true);v.setUint32(10,14+head+palette,true);bmp.set(dib,14);
        return picture(new Blob([bmp],{type:'image/bmp'}),target);
      }
      p+=8+size+(size&1);
    }
    bad('No saved preview was found in this CorelDRAW file.');
  }

  // Clip Studio Paint: an SQLite database inside the file holds a flattened PNG of the canvas
  async function clip(file,target,SQL){
    if(file.size>600<<20)bad('Clip Studio files are limited to 600 MB here.');
    const b=new Uint8Array(await file.arrayBuffer());
    if(ascii(b,0,8)!=='CSFCHUNK')bad('This is not a Clip Studio Paint file.');
    let blob=null;
    for(let p=24;p+16<=b.length;){
      const length=be(b,p+8);
      if(ascii(b,p,8)==='CHNKSQLi'){
        const db=new SQL.Database(b.subarray(p+16,p+16+length));
        try{const r=db.exec('SELECT ImageData FROM CanvasPreview LIMIT 1');if(r.length)blob=r[0].values[0][0];}
        catch(e){}finally{db.close();}
        break;
      }
      p+=16+length;
    }
    if(!blob)bad('This file has no saved canvas preview. In Clip Studio Paint, save it again and retry.');
    return picture(new Blob([blob],{type:'image/png'}),target);
  }

  // Procreate brushes: ZIPs holding the tip (Shape.png), texture (Grain.png) and stroke preview
  async function brushes(file,ext,target){
    if(file.size>300<<20)bad('Brush files are limited to 300 MB here.');
    let zip;try{zip=await window.JSZip.loadAsync(await file.arrayBuffer());}catch(e){bad('This is not a Procreate brush file, or it is damaged.');}
    const has=n=>zip.files[n];
    let folders=Object.keys(zip.files).filter(n=>/^([^/]+\/)?Brush\.archive$/.test(n)&&!/^(Reset|Sub\d+)\//.test(n)).map(n=>n.slice(0,-13));
    if(!folders.length)bad('This is not a Procreate brush file.');
    if(folders.length>500)bad('This brush set has more than 500 brushes.');
    const listed=has('brushset.plist')?await zip.files['brushset.plist'].async('string'):'';
    folders.sort((a,b)=>listed.indexOf(a.slice(0,-1))-listed.indexOf(b.slice(0,-1)));
    if(target==='png'){
      const tip=has(folders[0]+'Shape.png');
      if(!tip)bad('This brush uses one of Procreate\'s built-in tips, so the file holds no tip image.');
      return new Blob([await tip.async('uint8array')],{type:'image/png'});
    }
    const out=new window.JSZip(),info=[];let n=0,images=0;
    for(const folder of folders){
      let name='',author='',inverted=false,shape='',grain='';
      try{
        const p=bplist(await zip.files[folder+'Brush.archive'].async('uint8array')),o=p.$objects;
        const get=v=>v&&v.uid!==undefined?o[v.uid]:v,root=get(p.$top.root),str=v=>{v=get(v);return typeof v==='string'&&v!=='$null'?v:'';};
        name=str(root.name);author=str(root.authorName);inverted=!!get(root.shapeInverted);shape=str(root.bundledShapePath);grain=str(root.bundledGrainPath);
      }catch(e){}
      name=name||'Brush '+(n+1);
      const dir=folders.length>1?String(++n).padStart(3,'0')+' '+name.replace(/[\\/:*?"<>|\x00-\x1f]/g,'_').slice(0,60)+'/':'';
      const files=[];
      for(const [from,to] of [['Shape.png','tip.png'],['Grain.png','grain.png'],['QuickLook/Thumbnail.png','stroke-preview.png'],['Sub01/Shape.png','second-tip.png'],['Sub01/Grain.png','second-grain.png']]){
        const f=has(folder+from);if(!f)continue;
        out.file(dir+to,await f.async('uint8array'));files.push(to);images++;
      }
      info.push({folder:dir.slice(0,-1),name,author,tipInverted:inverted,builtInTip:has(folder+'Shape.png')?'':shape,builtInGrain:has(folder+'Grain.png')?'':grain,files});
    }
    if(!images)bad('No brush images are stored in this file (it only uses Procreate\'s built-in ones).');
    out.file('brushes.json',JSON.stringify({note:'In tip images white paints, unless tipInverted is true. Brush behaviour settings are not converted.',brushes:info},null,2));
    return out.generateAsync({type:'blob',compression:'STORE'});
  }

  const pngAt=(b,i)=>{let p=8;while(i+p+12<=b.length){const n=be4(b,i+p),type=ascii(b,i+p+4,4);p+=12+n;if(type==='IEND')return i+p<=b.length?b.subarray(i,i+p):null;}return null;};
  const be4=(b,o)=>(b[o]*16777216+b[o+1]*65536+b[o+2]*256+b[o+3]);
  const asBmp=dib=>{
    const head=le32(dib,0),bits=dib[14]|dib[15]<<8,used=le32(dib,32);
    const palette=bits<=8?(used||1<<bits)*4:le32(dib,16)===3&&head===40?12:0;
    const bmp=new Uint8Array(14+dib.length),v=new DataView(bmp.buffer);
    bmp[0]=66;bmp[1]=77;v.setUint32(2,bmp.length,true);v.setUint32(10,14+head+palette,true);bmp.set(dib,14);
    return new Blob([bmp],{type:'image/bmp'});
  };

  // AutoCAD drawings (R2000 onward) keep a small preview picture, listed after a fixed marker
  async function dwg(file,target){
    if(file.size>400<<20)bad('DWG files are limited to 400 MB here.');
    const b=new Uint8Array(await file.arrayBuffer());
    if(!/^AC10\d\d/.test(ascii(b,0,6)))bad('This is not an AutoCAD DWG drawing.');
    const mark=[0x1f,0x25,0x6d,0x07,0xd4,0x36,0x28,0x28,0x9d,0x57,0xca,0x3f,0x9d,0x44,0x10,0x2b];
    let p=le32(b,13);
    if(!mark.every((v,i)=>b[p+i]===v)){p=-1;for(let i=0;(i=b.indexOf(0x1f,i))>=0;i++)if(mark.every((v,k)=>b[i+k]===v)){p=i;break;}}
    if(p<0)bad('This drawing was saved without a preview picture.');
    const count=b[p+20];
    for(let i=0,q=p+21;i<count&&q+9<=b.length;i++,q+=9){
      const code=b[q],start=le32(b,q+1),size=le32(b,q+5);
      if(start+size>b.length||size<40)continue;
      if(code===6){const png=pngAt(b,start);if(png)return picture(new Blob([png],{type:'image/png'}),target);}
      if(code===2)return picture(asBmp(b.subarray(start,start+size)),target);
    }
    bad('This drawing was saved without a preview picture this page can read.');
  }

  // SketchUp models and Fusion archives carry a saved thumbnail
  async function model(file,ext,target){
    if(file.size>400<<20)bad('Model files are limited to 400 MB here.');
    const b=new Uint8Array(await file.arrayBuffer());
    if(ext==='f3d'){
      let zip=null;try{zip=await window.JSZip.loadAsync(b);}catch(e){}
      if(!zip)bad('This is not a Fusion archive (.f3d).');
      let best=null,area=0;
      for(const name of Object.keys(zip.files)){
        if(!/\/Previews\/[^/]+\.png$/i.test(name))continue;
        const data=await zip.files[name].async('uint8array');if(data.length<24)continue;
        const a=be4(data,16)*be4(data,20);if(a>area){area=a;best=data;}
      }
      if(!best)bad('No saved preview was found in this Fusion archive.');
      return picture(new Blob([best],{type:'image/png'}),target);
    }
    // the model's own thumbnail is the first PNG in the header; doc_thumbnail.png inside can be a classification logo
    if(!(b[0]===0xff&&b[1]===0xfe&&b[2]===0xff))bad('This is not a SketchUp model this page can read.');
    for(let i=0;(i=b.indexOf(0x89,i))>=0&&i<65536;i++){
      if(b[i+1]===80&&b[i+2]===78&&b[i+3]===71){const png=pngAt(b,i);if(png)return picture(new Blob([png],{type:'image/png'}),target);}
    }
    bad('No saved preview was found in this SketchUp model.');
  }

  // SolidWorks and Inventor documents keep a preview picture next to the model data
  async function cad(file,ext,target,CFB){
    if(file.size>200<<20)bad('CAD files are limited to 200 MB here.');
    const b=new Uint8Array(await file.arrayBuffer());
    const none='No saved preview was found in this file.';
    const isPng=d=>d[0]===0x89&&d[1]===80&&d[2]===78&&d[3]===71;
    const png=d=>picture(new Blob([d],{type:'image/png'}),target);
    if(b[0]===0xd0&&b[1]===0xcf&&b[2]===0x11&&b[3]===0xe0){
      let box;try{box=CFB.read(b,{type:'array'});}catch(e){bad('This file is damaged.');}
      const streams=box.FullPaths.map((path,i)=>({name:path.replace(/^[^\/]*\//,''),e:box.FileIndex[i]})).filter(x=>x.e.type===2&&x.e.content);
      if(ext==='ipt'||ext==='iam'){
        for(const x of streams){
          if(x.name.charCodeAt(0)!==5)continue;
          const d=Uint8Array.from(x.e.content);
          for(let i=0;(i=d.indexOf(0x89,i))>=0;i++)if(d[i+1]===80&&d[i+2]===78&&d[i+3]===71){const p=pngAt(d,i);if(p)return png(p);}
        }
        bad('No preview this page can read was found. Older Inventor versions store it in a different form.');
      }
      const get=n=>{const x=streams.find(x=>x.name===n);return x&&Uint8Array.from(x.e.content);};
      const p=get('PreviewPNG');if(p&&isPng(p))return png(p);
      const dib=get('Preview');if(dib&&dib.length>44&&le32(dib,4)===40)return picture(asBmp(dib.subarray(4)),target);
      bad(none);
    }
    if(ext==='ipt'||ext==='iam')bad('This is not an Inventor file.');
    // SolidWorks 2015+: records hold sizes, a nibble-swapped stream name and raw deflate data
    for(let p=0;(p=b.indexOf(0x14,p))>=0;p++){
      if(b[p+1]!==0||b[p+2]!==6||b[p+3]!==0||b[p+4]!==8||b[p+5]!==0)continue;
      for(const at of [p+6,p+8,p+10]){
        if(at+26>b.length)continue;
        const size=le32(b,at+4),full=le32(b,at+8),n=le32(b,at+12);
        if(n!==10||!size||at+26+size>b.length||full>32<<20)continue;
        if(String.fromCharCode(...Array.from(b.subarray(at+16,at+26),c=>((c>>4)|(c<<4))&255))!=='PreviewPNG')continue;
        let data;
        try{data=new Uint8Array(await new Response(new Blob([b.subarray(at+26,at+26+size)]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());}
        catch(e){continue;} // the file's index repeats record headers without data
        if(data.length===full&&isPng(data))return png(data);
      }
    }
    bad(none);
  }

  window.ConvertArtPreview=(file,ext,target,SQL)=>/^(sld(prt|asm|drw)|ipt|iam)$/.test(ext)?cad(file,ext,target,window.XLSX&&window.XLSX.CFB):ext==='dwg'?dwg(file,target):ext==='skp'||ext==='f3d'?model(file,ext,target):ext==='brush'||ext==='brushset'?brushes(file,ext,target):ext==='procreate'?procreate(file,target):ext==='blend'?blend(file,target):ext==='cdr'?cdr(file,target):ext==='clip'?clip(file,target,SQL):affinity(file,target);
})();
