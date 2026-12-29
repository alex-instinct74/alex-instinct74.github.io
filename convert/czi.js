// Zeiss microscope images (.czi) to PNG planes or JSON
(function(){
  const bad=m=>{throw Error(m||'This is not a readable Zeiss .czi image.');};
  // pixel type: bytes per sample, samples per pixel, kind
  const TYPES={0:[1,1,'u8'],1:[2,1,'u16'],2:[4,1,'f32'],3:[1,3,'u8'],4:[2,3,'u16'],8:[4,3,'f32'],9:[1,4,'u8'],12:[4,1,'u32']};
  const NAMES={0:'Gray8',1:'Gray16',2:'Gray32Float',3:'Bgr24',4:'Bgr48',8:'Bgr96Float',9:'Bgra32',10:'Gray64ComplexFloat',11:'Bgr192ComplexFloat',12:'Gray32'};
  const COMPRESSION={0:'none',1:'JPEG',2:'LZW',4:'JPEG XR',5:'zstd',6:'zstd with header'};
  function read(buf){
    const u=new Uint8Array(buf),v=new DataView(buf),text=(p,n)=>new TextDecoder().decode(u.subarray(p,p+n)).replace(/\0+$/,'');
    const i64=p=>Number(v.getBigInt64(p,true)),i32=p=>v.getInt32(p,true);
    if(u.length<544||text(0,16)!=='ZISRAWFILE')bad();
    const dirAt=i64(32+52),metaAt=i64(32+60);
    if(!(dirAt>0)||dirAt+160>u.length||text(dirAt,16)!=='ZISRAWDIRECTORY')bad('This .czi file has no image directory. It may be cut off or still being written.');
    const count=i32(dirAt+32);if(!(count>0)||count>200000)bad('The image directory of this .czi file is damaged.');
    const blocks=[];let p=dirAt+32+128;
    for(let i=0;i<count;i++){
      if(text(p,2)!=='DV')bad('This .czi file uses a directory layout that is not supported.');
      const b={type:i32(p+2),at:i64(p+6),compression:i32(p+18),dims:{},pyramid:false};
      const n=i32(p+28);if(!(n>0&&n<=40))bad('The image directory of this .czi file is damaged.');
      let q=p+32;
      for(let k=0;k<n;k++,q+=20){
        const d=text(q,4),start=i32(q+4),size=i32(q+8),stored=i32(q+16);
        b.dims[d]={start,size};
        if((d==='X'||d==='Y')&&stored&&stored!==size)b.pyramid=true;
      }
      b.entry=q-p;blocks.push(b);p=q;
    }
    let xml='';
    if(metaAt>0&&metaAt+288<u.length&&text(metaAt,16)==='ZISRAWMETADATA'){const n=i32(metaAt+32);if(n>0&&metaAt+288+n<=u.length&&n<50e6)xml=new TextDecoder().decode(u.subarray(metaAt+288,metaAt+288+n));}
    return {u,v,blocks,xml};
  }
  function describe(d,full){
    const dims={};
    for(const b of full)for(const [k,x] of Object.entries(b.dims)){const r=dims[k]||(dims[k]=[x.start,x.start+x.size]);r[0]=Math.min(r[0],x.start);r[1]=Math.max(r[1],x.start+x.size);}
    const out={dimensions:Object.fromEntries(Object.entries(dims).map(([k,r])=>[k,{start:r[0],size:r[1]-r[0]}])),pixel_types:[...new Set(full.map(b=>NAMES[b.type]||'type '+b.type))],compression:[...new Set(full.map(b=>COMPRESSION[b.compression]||'code '+b.compression))],tiles:full.length,pyramid_tiles:d.blocks.length-full.length};
    const doc=d.xml&&new DOMParser().parseFromString(d.xml.replace(/^\uFEFF/,''),'application/xml');
    if(doc&&!doc.getElementsByTagName('parsererror').length){
      const scale={};for(const e of doc.querySelectorAll('Scaling > Items > Distance')){const x=Number(e.querySelector('Value')?.textContent);if(x>0)scale[e.getAttribute('Id')]=+(x*1e6).toPrecision(9);}
      out.pixel_size_um=scale;
      out.channels=Array.from(doc.querySelectorAll('Information > Image > Dimensions > Channels > Channel'),c=>({name:c.getAttribute('Name')||c.getAttribute('Id'),dye:c.querySelector('Fluor')?.textContent||undefined,excitation_nm:Number(c.querySelector('ExcitationWavelength')?.textContent)||undefined,emission_nm:Number(c.querySelector('EmissionWavelength')?.textContent)||undefined}));
      const date=doc.querySelector('Information > Image > AcquisitionDateAndTime');if(date)out.acquired=date.textContent;
    }
    return out;
  }
  async function pixels(d,b,zstd){
    const {u,v}=d,[bytes,samples]=TYPES[b.type],w=b.dims.X.size,h=b.dims.Y.size,need=w*h*bytes*samples;
    const seg=b.at;if(seg+48>u.length)bad('This .czi file is cut off or damaged.');
    const meta=v.getInt32(seg+32,true),size=Number(v.getBigInt64(seg+40,true)),data=seg+32+Math.max(256,16+b.entry)+meta;
    if(!(meta>=0&&size>0)||data+size>u.length)bad('This .czi file is cut off or damaged.');
    let raw=u.subarray(data,data+size);
    if(b.compression){
      let shuffled=false;
      if(b.compression===6){const n=raw[0];if(n!==1&&!(n===3&&raw[1]===1))bad('A tile in this .czi file has an unknown compression header.');shuffled=n===3&&(raw[2]&1)===1;raw=raw.subarray(n);}
      let out;try{out=zstd.decompress(raw,new Uint8Array(need));}catch(e){bad('A compressed tile in this .czi file is damaged.');}
      if(out.length!==need)bad('A compressed tile in this .czi file has the wrong size.');
      if(shuffled){const half=need/2,mixed=new Uint8Array(need);for(let i=0;i<half;i++){mixed[2*i]=out[i];mixed[2*i+1]=out[half+i];}out=mixed;}
      return out;
    }
    if(raw.length<need)bad('This .czi file is cut off or damaged.');
    return raw;
  }
  window.ConvertCzi=async function(file,target){
    if(file.size>400*1024*1024)bad('This file is too large to convert here.');
    let d;try{d=read(await file.arrayBuffer());}catch(e){if(e instanceof RangeError)bad('This .czi file is cut off or damaged.');throw e;}
    const full=d.blocks.filter(b=>!b.pyramid&&b.dims.X&&b.dims.Y);
    if(!full.length)bad('No full-resolution images were found in this .czi file.');
    if(target==='json')return new Blob([JSON.stringify(describe(d,full),null,1)+'\n'],{type:'application/json'});
    for(const b of full){
      if(!TYPES[b.type])bad('This image uses the '+(NAMES[b.type]||'unknown')+' pixel type, which is not supported here.');
      if(![0,5,6].includes(b.compression))bad('This .czi file is compressed with '+(COMPRESSION[b.compression]||'an unknown method')+', which is not supported here. Uncompressed and zstd files are.');
    }
    const zstd=full.some(b=>b.compression)?await import('https://cdn.jsdelivr.net/npm/fzstd@0.1.1/+esm'):null;
    // a plane is one combination of the dimensions other than x, y and the tile number
    const order=['S','H','V','R','I','B','T','C','Z'];
    const keys=[...new Set(full.flatMap(b=>Object.keys(b.dims)))].filter(k=>!['X','Y','M'].includes(k)).sort((a,b)=>order.indexOf(a)-order.indexOf(b));
    const values=Object.fromEntries(keys.map(k=>[k,[...new Set(full.map(b=>b.dims[k]?.start??0))].sort((a,b)=>a-b)]));
    const planes=new Map(),areas=new Map();
    for(const b of full){
      const id=keys.map(k=>b.dims[k]?.start??0).join(),scene=b.dims.S?.start??0,{X,Y}=b.dims;
      if(!planes.has(id))planes.set(id,{at:keys.map(k=>b.dims[k]?.start??0),scene,tiles:[]});planes.get(id).tiles.push(b);
      const a=areas.get(scene)||areas.set(scene,{x0:Infinity,y0:Infinity,x1:-Infinity,y1:-Infinity}).get(scene);
      a.x0=Math.min(a.x0,X.start);a.y0=Math.min(a.y0,Y.start);a.x1=Math.max(a.x1,X.start+X.size);a.y1=Math.max(a.y1,Y.start+Y.size);
    }
    let total=0;for(const p of planes.values()){const a=areas.get(p.scene),n=(a.x1-a.x0)*(a.y1-a.y0);if(!(n>0&&n<=60e6))bad('This image is too large to draw here. Choose JSON to see what is inside.');total+=n;}
    if(planes.size>500||total>250e6)bad('This file holds '+planes.size+' image planes, too many to export here. Choose JSON to see what is inside.');
    const channelOf=p=>keys.includes('C')?p.at[keys.indexOf('C')]:0;
    const samplesOf=(raw,kind)=>{
      if(kind==='u8')return raw;
      const copy=raw.slice(0,raw.length-raw.length%(kind==='u16'?2:4)).buffer;
      return kind==='u16'?new Uint16Array(copy):kind==='f32'?new Float32Array(copy):new Uint32Array(copy);
    };
    // one contrast range per channel across the whole stack, so planes stay comparable; 8-bit data is left as recorded
    const top=new Map();
    for(const p of planes.values())for(const b of p.tiles){
      const kind=TYPES[b.type][2],c=channelOf(p);
      if(kind==='u8')continue;
      const s=samplesOf(await pixels(d,b,zstd),kind);let max=top.get(c)||0;for(let i=0;i<s.length;i++)if(s[i]>max&&s[i]!==Infinity)max=s[i];top.set(c,max);
    }
    const base=file.name.replace(/\.[^.]+$/,''),out=[],canvas=document.createElement('canvas');
    for(const p of [...planes.values()].sort((a,b)=>{for(let i=0;i<keys.length;i++)if(a.at[i]!==b.at[i])return a.at[i]-b.at[i];return 0;})){
      const a=areas.get(p.scene),width=a.x1-a.x0,height=a.y1-a.y0;
      canvas.width=width;canvas.height=height;const g=canvas.getContext('2d'),img=g.createImageData(width,height);
      // later tiles sit on top; parts of the area no tile covers stay transparent
      for(const b of p.tiles.sort((x,y)=>(x.dims.M?.start??0)-(y.dims.M?.start??0))){
        const [,samples,kind]=TYPES[b.type],{X,Y}=b.dims,s=samplesOf(await pixels(d,b,zstd),kind),scale=kind==='u8'?1:255/(top.get(channelOf(p))||1);
        for(let j=0;j<Y.size;j++)for(let i=0;i<X.size;i++){
          const from=(j*X.size+i)*samples,to=((Y.start-a.y0+j)*width+X.start-a.x0+i)*4;
          for(let k=0;k<3;k++)img.data[to+k]=Math.round(s[from+(samples===1?0:2-k)]*scale);
          img.data[to+3]=255;
        }
      }
      g.putImageData(img,0,0);
      const blob=await new Promise((ok,no)=>canvas.toBlob(x=>x?ok(x):no(Error('This image is too large to draw here.')),'image/png'));
      const label=keys.map((k,i)=>values[k].length>1?'-'+k.toLowerCase()+String(values[k].indexOf(p.at[i])+1).padStart(String(values[k].length).length,'0'):'').join('');
      out.push({name:base+label+'.png',blob});
    }
    return out.length===1?out[0].blob:{multi:out};
  };
})();
