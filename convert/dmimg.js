// Gatan DigitalMicrograph images and spectra (.dm3, .dm4) to PNG, CSV or JSON
(function(){
  const bad=m=>{throw Error(m||'This is not a readable DigitalMicrograph (.dm3 or .dm4) file.');};
  const SIZE={2:2,3:4,4:2,5:4,6:4,7:8,8:1,9:1,10:1,11:8,12:8};
  // image DataType codes mapped to the element type that stores them
  const PIXEL={1:2,2:6,6:10,7:3,9:9,10:4,11:5,12:7,14:8,23:5};
  function parse(buf){
    const u=new Uint8Array(buf),v=new DataView(buf),latin=new TextDecoder('windows-1252');
    if(u.length<24)bad();
    const version=v.getUint32(0);if(version!==3&&version!==4)bad();
    const wide=version===4;let p=4;
    const len=()=>{let n;if(wide){n=Number(v.getBigUint64(p));p+=8;}else{n=v.getUint32(p);p+=4;}return n;};
    len();const le=v.getUint32(p)===1;p+=4;
    const value=(t,at)=>{switch(t){case 2:return v.getInt16(at,le);case 3:return v.getInt32(at,le);case 4:return v.getUint16(at,le);case 5:return v.getUint32(at,le);case 6:return v.getFloat32(at,le);case 7:return v.getFloat64(at,le);case 8:return v.getUint8(at)!==0;case 9:case 10:return v.getInt8(at);case 11:return Number(v.getBigInt64(at,le));case 12:return Number(v.getBigUint64(at,le));}bad('This file holds a value type that is not supported here.');};
    let tags=0;
    function group(depth){
      if(depth>60)bad();p+=2;const n=len(),out=Object.create(null);let index=0;
      for(let i=0;i<n;i++){
        if(++tags>400000||p+3>u.length)bad('This file is cut off or damaged.');
        const kind=u[p],nameLength=v.getUint16(p+1);p+=3;
        const name=nameLength?latin.decode(u.subarray(p,p+nameLength)):String(index++);p+=nameLength;
        if(wide)p+=8;
        if(kind===20)out[name]=group(depth+1);
        else if(kind===21)out[name]=data(name);
        else bad('This file is cut off or damaged.');
      }
      return out;
    }
    function data(tagName){
      p+=4;const n=len();if(n>100000)bad();const info=[];for(let i=0;i<n;i++)info.push(len());
      const type=info[0],fields=at=>{const count=info[at+1],types=[];for(let i=0;i<count;i++)types.push(info[at+3+i*2]);return types;};
      const need=bytes=>{if(p+bytes>u.length)bad('This file is cut off or damaged.');};
      if(type in SIZE){need(SIZE[type]);const x=value(type,p);p+=SIZE[type];return x;}
      if(type===18){const bytes=info[1]*2;need(bytes);const s=new TextDecoder(le?'utf-16le':'utf-16be').decode(u.subarray(p,p+bytes));p+=bytes;return s;}
      if(type===15){return fields(1).map(t=>{need(SIZE[t]||0);const x=value(t,p);p+=SIZE[t];return x;});}
      if(type===20){
        const elem=info[1],count=info[n-1];
        const width=elem===15?fields(2).reduce((a,t)=>a+SIZE[t],0):SIZE[elem];
        if(width===undefined)bad('This file holds an array type that is not supported here.');
        need(count*width);const at=p;p+=count*width;
        // text such as units is stored as an array of 16-bit characters
        if(elem===4&&count<2048&&tagName!=='Data')return new TextDecoder(le?'utf-16le':'utf-16be').decode(u.subarray(at,p));
        return {array:elem,count,at};
      }
      bad('This file holds a tag type that is not supported here.');
    }
    return {root:group(0),value,u,v,le};
  }
  function open(buf){
    const f=parse(buf),list=f.root.ImageList;if(!list)bad('No image or spectrum was found in this file.');
    const thumbs=new Set(Object.values(f.root.Thumbnails||{}).map(t=>String(t.ImageIndex)));
    const keys=Object.keys(list).filter(k=>list[k].ImageData&&list[k].ImageData.Data);
    const key=keys.filter(k=>!thumbs.has(k))[0];
    if(key===undefined)bad('This file only holds a preview thumbnail, with no image data.');
    const d=list[key].ImageData,type=d.DataType,store=PIXEL[type],a=d.Data;
    if([3,5,13].includes(type))bad('This is a complex-number image (such as an FFT), which is not supported here.');
    if(!store||typeof a!=='object')bad('This image data type is not supported here.');
    const dims=Object.values(d.Dimensions||{}).map(Number),total=dims.reduce((x,y)=>x*y,1);
    const width=SIZE[store];
    if(!dims.length||a.count*SIZE[a.array]!==total*width)bad('The image size does not match its data.');
    if(total>40e6)bad('This dataset is too large to convert here.');
    const values=new Float64Array(total);for(let i=0;i<total;i++)values[i]=Number(f.value(store,a.at+i*width));
    const cal=d.Calibrations||{},b=cal.Brightness||{},axes=Object.values(cal.Dimension||{});
    const info={name:typeof list[key].Name==='string'?list[key].Name:'',data_type:type,dimensions:dims,
      axes:dims.map((n,i)=>{const c=axes[i]||{};return {size:n,scale:c.Scale??1,origin:c.Origin??0,units:typeof c.Units==='string'?c.Units:''};}),
      intensity:{scale:b.Scale||1,origin:b.Origin||0,units:typeof b.Units==='string'?b.Units:''}};
    return {info,values,rgb:type===23,bytes:f.u.subarray(a.at,a.at+total*width),tags:f.root,thumbs:key};
  }
  // contrast limits ignore the most extreme 0.1% so single hot pixels do not flatten the picture
  function limits(values){
    const step=Math.max(1,Math.floor(values.length/200000)),sample=[];
    for(let i=0;i<values.length;i+=step)if(Number.isFinite(values[i]))sample.push(values[i]);
    sample.sort((x,y)=>x-y);if(!sample.length)return [0,1];
    let lo=sample[Math.floor((sample.length-1)*0.001)],hi=sample[Math.ceil((sample.length-1)*0.999)];
    if(hi<=lo){lo=sample[0];hi=sample[sample.length-1];}
    return [lo,hi>lo?hi:lo+1];
  }
  function png(m,w,h,frame,range){
    const c=document.createElement('canvas');c.width=w;c.height=h;const g=c.getContext('2d'),img=g.createImageData(w,h),out=img.data,off=frame*w*h;
    for(let i=0;i<w*h;i++){
      if(m.rgb){const s=(off+i)*4;out[i*4]=m.bytes[s+2];out[i*4+1]=m.bytes[s+1];out[i*4+2]=m.bytes[s];}
      else{const x=(m.values[off+i]-range[0])/(range[1]-range[0]);out[i*4]=out[i*4+1]=out[i*4+2]=x>0?Math.min(255,Math.round(x*255)):0;}
      out[i*4+3]=255;
    }
    g.putImageData(img,0,0);
    return new Promise((ok,no)=>c.toBlob(b=>b?ok(b):no(Error('This image is too large to draw here.')),'image/png'));
  }
  window.ConvertDm=async function(file,target){
    if(file.size>250*1024*1024)bad('This file is too large to convert here.');
    let m;try{m=open(await file.arrayBuffer());}catch(e){if(e instanceof RangeError)bad('This file is cut off or damaged.');throw e;}
    const {info,values}=m,dims=info.dimensions,[w,h=1,z=1]=dims;
    const real=x=>(x-info.intensity.origin)*info.intensity.scale;
    const num=x=>Number.isFinite(x)?String(+x.toPrecision(9)):'';
    const axis=(i,k)=>(k-info.axes[i].origin)*info.axes[i].scale;
    if(target==='json'){
      const skip=(k,x)=>x&&typeof x==='object'&&'array' in x&&'at' in x?'['+x.count+' values]':typeof x==='number'&&!Number.isFinite(x)?String(x):x;
      return new Blob([JSON.stringify({...info,tags:m.tags},skip,1)+'\n'],{type:'application/json'});
    }
    if(target==='csv'){
      if(dims.length>2||m.rgb)bad('CSV works for single spectra and grayscale images. Choose PNG or JSON for this file.');
      const q=s=>/[",\r\n]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s;
      const out=[];
      if(dims.length===1){
        out.push([q(info.axes[0].units||'channel'),q('intensity'+(info.intensity.units?' ['+info.intensity.units+']':''))].join(',')+'\r\n');
        for(let i=0;i<w;i++)out.push(num(axis(0,i))+','+num(real(values[i]))+'\r\n');
      }else{
        if(w*h>5e6)bad('This image is too large for a spreadsheet. Choose PNG or JSON instead.');
        for(let y=0;y<h;y++){const row=[];for(let x=0;x<w;x++)row.push(num(real(values[y*w+x])));out.push(row.join(',')+'\r\n');}
      }
      return new Blob(out,{type:'text/csv'});
    }
    if(dims.length<2)bad('This file holds a spectrum, not a picture. Choose CSV to get its values.');
    if(dims.length>3)bad('This dataset has more than three dimensions. Choose JSON to see its details.');
    const range=m.rgb?null:limits(values);
    if(z===1)return png(m,w,h,0,range);
    if(z>200)bad('This stack has '+z+' frames, too many to export as pictures here. Choose JSON to see its details.');
    const frames=[],base=file.name.replace(/\.[^.]+$/,'');
    for(let i=0;i<z;i++)frames.push({name:base+'-'+String(i+1).padStart(3,'0')+'.png',blob:await png(m,w,h,i,range)});
    return {multi:frames};
  };
})();
