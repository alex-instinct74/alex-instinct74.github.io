// Leica microscope files (.lif) to PNG planes or JSON
(function(){
  const bad=m=>{throw Error(m||'This is not a readable Leica .lif file.');};
  const kids=(el,name)=>el?Array.from(el.children).filter(c=>c.localName===name):[];
  const kid=(el,name)=>kids(el,name)[0];
  const attr=(el,n,d)=>el&&el.hasAttribute(n)?el.getAttribute(n):d;
  const AXIS={1:'x',2:'y',3:'z',4:'t',5:'wavelength',6:'rotation',7:'slice',8:'slice_t',9:'excitation',10:'tile'};
  function read(buf){
    const v=new DataView(buf),u=new Uint8Array(buf),utf16=new TextDecoder('utf-16le');
    if(u.length<16||v.getUint32(0,true)!==0x70||u[8]!==0x2a)bad();
    const chars=v.getUint32(9,true);if(13+chars*2>u.length)bad('This .lif file is cut off or damaged.');
    const doc=new DOMParser().parseFromString(utf16.decode(u.subarray(13,13+chars*2)),'application/xml');
    if(doc.getElementsByTagName('parsererror').length||doc.documentElement.localName!=='LMSDataContainerHeader')bad('The description inside this .lif file cannot be read.');
    const version=Number(attr(doc.documentElement,'Version','1'));
    const blocks=new Map();let p=8+v.getUint32(4,true);
    while(p+13<=u.length){
      if(v.getUint32(p,true)!==0x70||u[p+8]!==0x2a)break;
      let q=p+9,size;
      if(version>=2){size=Number(v.getBigUint64(q,true));q+=8;}else{size=v.getUint32(q,true);q+=4;}
      if(u[q]!==0x2a)break;const n=v.getUint32(q+1,true);q+=5;
      const id=utf16.decode(u.subarray(q,q+n*2));q+=n*2;
      blocks.set(id,{at:q,size:Math.min(size,u.length-q),declared:size});
      p=q+size;
    }
    const images=[];
    const walk=(element,path,depth)=>{
      if(depth>20)return;
      const name=attr(element,'Name',''),here=depth?path.concat(name):path;
      const description=kid(kid(kid(element,'Data'),'Image'),'ImageDescription'),memory=kid(element,'Memory');
      if(description&&memory){
        const block=blocks.get(attr(memory,'MemoryBlockID',''));
        const channels=kids(kid(description,'Channels'),'ChannelDescription').map(c=>({offset:Number(attr(c,'BytesInc','0')),bits:Number(attr(c,'Resolution','8')),lut:attr(c,'LUTName',''),tag:Number(attr(c,'ChannelTag','0')),data_type:Number(attr(c,'DataType','0'))}));
        const dims=kids(kid(description,'Dimensions'),'DimensionDescription').map(d=>({id:Number(attr(d,'DimID','0')),size:Number(attr(d,'NumberOfElements','1')),step:Number(attr(d,'BytesInc','0')),length:Number(attr(d,'Length','0')),unit:attr(d,'Unit','')}));
        if(block&&block.declared&&channels.length&&dims.length>=2)images.push({name:here.join('/')||name,channels,dims,block});
      }
      for(const c of kids(kid(element,'Children'),'Element'))walk(c,here,depth+1);
    };
    for(const e of kids(doc.documentElement,'Element'))walk(e,[],0);
    if(!images.length)bad('No image data was found in this .lif file.');
    return {images,u,v,version};
  }
  const describe=i=>({name:i.name,dimensions:Object.fromEntries(i.dims.map(d=>[AXIS[d.id]||'dim'+d.id,{size:d.size,length:d.length,unit:d.unit}])),channels:i.channels.map(c=>({bits:c.bits,color:c.lut}))});
  // every plane is one combination of the dimensions other than x and y
  function planes(image){
    // the picture plane is the two fastest-changing dimensions: usually x and y, but x and z or x and t for line scans
    const [x,y]=[...image.dims].sort((a,b)=>a.step-b.step);
    if(!x||!y||x.size<2||y.size<2)return null;
    const rest=image.dims.filter(d=>d!==x&&d!==y);
    const rgb=image.channels.length===3&&image.channels.every(c=>c.tag>0);
    let list=[{offset:0,label:''}];
    for(const d of rest.slice().reverse()){
      if(list.length*d.size>5000)bad('This file has too many planes to export here.');
      const next=[];
      for(const a of list)for(let k=0;k<d.size;k++)next.push({offset:a.offset+k*d.step,label:a.label+(d.size>1?'-'+(AXIS[d.id]||'d'+d.id)[0]+String(k+1).padStart(String(d.size).length,'0'):'')});
      list=next;
    }
    const out=[];
    for(const a of list)if(rgb)out.push({...a,parts:[1,2,3].map(t=>image.channels.find(c=>c.tag===t)||image.channels[t-1])});
    else image.channels.forEach((c,i)=>out.push({offset:a.offset,label:a.label+(image.channels.length>1?'-c'+(i+1):''),parts:[c]}));
    return {x,y,planes:out};
  }
  window.ConvertLif=async function(file,target){
    if(file.size>400*1024*1024)bad('This file is too large to convert here.');
    let d;try{d=read(await file.arrayBuffer());}catch(e){if(e instanceof RangeError)bad('This .lif file is cut off or damaged.');throw e;}
    if(target==='json')return new Blob([JSON.stringify({format_version:d.version,images:d.images.map(describe)},null,1)+'\n'],{type:'application/json'});
    let count=0,pixels=0;
    const jobs=d.images.map(image=>{const p=planes(image);if(p){count+=p.planes.length;pixels+=p.planes.length*p.x.size*p.y.size;}return {image,p};}).filter(j=>j.p);
    if(!count)bad('This file holds no two-dimensional images. Choose JSON to see what is inside.');
    if(count>500||pixels>250e6)bad('This file holds '+count+' image planes, too many to export here. Choose JSON to see what is inside.');
    const base=file.name.replace(/\.[^.]+$/,''),out=[],canvas=document.createElement('canvas');
    for(let n=0;n<jobs.length;n++){
      const {image,p}=jobs[n],{x,y}=p,w=x.size,h=y.size,end=image.block.at+image.block.size;
      const sample=(c,plane,i,j)=>{const at=image.block.at+plane.offset+c.offset+j*y.step+i*x.step,bytes=Math.ceil(c.bits/8);if(at+bytes>end)bad('This .lif file is cut off or damaged.');return bytes===1?d.u[at]:bytes===2?d.v.getUint16(at,true):bad('This image uses a pixel type that is not supported here.');};
      // one contrast range per channel across the whole stack, so planes stay comparable; 8-bit data is left as recorded
      const top=new Map();
      for(const c of image.channels){
        if(c.bits<=8){top.set(c,255);continue;}
        let max=0;for(const plane of p.planes){if(!plane.parts.includes(c))continue;for(let j=0;j<h;j++)for(let i=0;i<w;i++){const s=sample(c,plane,i,j);if(s>max)max=s;}}
        top.set(c,max||1);
      }
      const label=(image.name.replace(/[^\w.-]+/g,'_')||'image')+(jobs.length>1?'-'+(n+1):'');
      for(const plane of p.planes){
        canvas.width=w;canvas.height=h;const g=canvas.getContext('2d'),img=g.createImageData(w,h);
        for(let j=0;j<h;j++)for(let i=0;i<w;i++){
          const at=(j*w+i)*4;
          for(let k=0;k<3;k++){const c=plane.parts[plane.parts.length===3?k:0];img.data[at+k]=Math.round(sample(c,plane,i,j)*255/top.get(c));}
          img.data[at+3]=255;
        }
        g.putImageData(img,0,0);
        const blob=await new Promise((ok,no)=>canvas.toBlob(b=>b?ok(b):no(Error('This image is too large to draw here.')),'image/png'));
        out.push({name:base+'-'+label+plane.label+'.png',blob});
      }
    }
    return out.length===1?out[0].blob:{multi:out};
  };
})();
