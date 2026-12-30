// Igor Pro binary waves (.ibw), including Asylum AFM scans, to CSV, PNG or JSON
(function(){
  const bad=m=>{throw Error(m||'This is not a readable Igor binary wave (.ibw) file.');};
  function read(buf){
    const u=new Uint8Array(buf),v=new DataView(buf);
    if(u.length<16)bad();
    const le=u[0]!==0,version=v.getInt16(0,le);
    if(![1,2,3,5,7].includes(version))bad();
    // version 7 (Igor Pro 8 long names) is the version 5 layout with the full name appended
    const five=version===5||version===7;
    const i16=p=>v.getInt16(p,le),i32=p=>v.getInt32(p,le),u32=p=>v.getUint32(p,le),f64=p=>v.getFloat64(p,le);
    const decode=bytes=>{try{return new TextDecoder('utf-8',{fatal:true}).decode(bytes);}catch(e){return new TextDecoder(le?'windows-1252':'macintosh').decode(bytes);}};
    const cstr=(p,n)=>{const s=u.subarray(p,p+n),end=s.indexOf(0);return decode(end<0?s:s.subarray(0,end));};
    const block=(p,n)=>{if(n<0||p+n>u.length)bad('This wave file is cut off or damaged.');return u.subarray(p,p+n);};
    const w={labels:[[],[],[],[]],note:''};let head,type,data,dims,steps,starts,units,sizes={};
    if(five){
      head=64;sizes={wfm:i32(4),formula:i32(8),note:i32(12),eunits:i32(16),dimUnits:[0,1,2,3].map(i=>i32(20+4*i)),labels:[0,1,2,3].map(i=>i32(36+4*i)),indices:i32(52)};
      const n=i32(head+12);type=i16(head+16);w.name=cstr(head+28,32);
      dims=[0,1,2,3].map(i=>i32(head+68+4*i)).filter(x=>x>0);if(!dims.length)dims=[n];
      steps=[0,1,2,3].map(i=>f64(head+84+8*i));starts=[0,1,2,3].map(i=>f64(head+116+8*i));
      w.value_units=cstr(head+148,4);units=[0,1,2,3].map(i=>cstr(head+152+4*i,4));
      data=head+320;w.points=n;
    }else{
      head={1:8,2:16,3:20}[version];sizes={wfm:i32(2),note:version>1?i32(6):0};
      type=i16(head);w.name=cstr(head+6,20);const n=i32(head+42);
      w.value_units=cstr(head+34,4);units=[cstr(head+38,4)];steps=[f64(head+48)];starts=[f64(head+56)];
      dims=[n];data=head+110;w.points=n;
    }
    if(w.points<0||dims.reduce((a,b)=>a*b,1)!==w.points)bad('The wave size does not match its header.');
    if(w.points>6e6)bad('This wave is too large to convert here.');
    let after=head+sizes.wfm;
    if(five){
      let p=after+sizes.formula;
      w.note=decode(block(p,sizes.note)).replace(/\r\n?/g,'\n');p+=sizes.note;
      if(sizes.eunits)w.value_units=decode(block(p,sizes.eunits));p+=sizes.eunits;
      sizes.dimUnits.forEach((n,i)=>{if(n)units[i]=decode(block(p,n));p+=n;});
      // each labelled dimension stores 32-byte names: one for the dimension, then one per index
      sizes.labels.forEach((n,i)=>{for(let k=32;k+32<=n;k+=32)w.labels[i].push(cstr(p+k,32));p+=n;});
      after=p;
      const longName=version===7?i32(56):0;
      if(longName>0)w.name=decode(block(p+Math.max(0,sizes.indices),longName));
    }else if(sizes.note){
      // versions 2 and 3 pad the wave data with 16 bytes before the note
      w.note=decode(block(Math.min(u.length-sizes.note,head+sizes.wfm),sizes.note)).replace(/\r\n?/g,'\n').replace(/^\0+|\0+$/g,'');
    }
    if(type===0){
      if(!five||sizes.indices<w.points*4)bad('This text wave has no string index and cannot be read here.');
      w.text=true;let from=0;w.values=[];
      for(let i=0;i<w.points;i++){const to=u32(after+4*i);w.values.push(decode(block(data+from,to-from)));from=to;}
    }else{
      const complex=!!(type&1),unsigned=!!(type&0x40);
      const [size,get]=type&2?[4,p=>v.getFloat32(p,le)]:type&4?[8,f64]:type&8?[1,p=>unsigned?v.getUint8(p):v.getInt8(p)]:type&0x10?[2,p=>unsigned?v.getUint16(p,le):i16(p)]:type&0x20?[4,p=>unsigned?u32(p):i32(p)]:bad('This wave uses a number type that is not supported here.');
      block(data,w.points*size*(complex?2:1));
      const single=type&2,num=x=>{if(!single||!Number.isFinite(x))return x;for(let d=6;d<9;d++){const s=+x.toPrecision(d);if(Math.fround(s)===x)return s;}return +x.toPrecision(9);};
      w.complex=complex;
      w.values=complex?Array.from({length:w.points},(_,i)=>[num(get(data+2*i*size)),num(get(data+(2*i+1)*size))]):Array.from({length:w.points},(_,i)=>num(get(data+i*size)));
    }
    w.version=version;w.dims=dims;w.axes=dims.map((n,i)=>({size:n,start:starts[i],step:steps[i]||1,units:units[i]||''}));
    w.labels=w.labels.slice(0,dims.length);
    return w;
  }
  const q=x=>{if(typeof x!=='string')return String(x);let s=x;if(/^[=+\-@\t\r]/.test(s)&&!/^[+-]?[\d.eE+\-]+i?$/.test(s))s="'"+s;return /[",\r\n]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s;};
  const coord=(w,d,i)=>w.labels[d]&&w.labels[d][i]?w.labels[d][i]:+(w.axes[d].start+i*w.axes[d].step).toPrecision(12);
  function csv(w){
    const [rows,cols=1,layers=1]=w.dims;
    if(w.dims.length>3)bad('This wave has four dimensions. Choose JSON to get its values.');
    const cell=i=>{const x=w.values[i];return w.complex?x[0]+(x[1]<0?'':'+')+x[1]+'i':q(x);};
    const axis=d=>q(['x','y','z'][d]+(w.axes[d].units?' ['+w.axes[d].units+']':''));
    const value=q((w.name||'value')+(w.value_units?' ['+w.value_units+']':''));
    const out=[];
    if(w.dims.length===1){
      out.push(axis(0)+','+value+'\r\n');
      for(let i=0;i<rows;i++)out.push(q(coord(w,0,i))+','+cell(i)+'\r\n');
    }else if(w.dims.length===2){
      if(cols>16383)bad('This wave has too many columns for a table. Choose JSON instead.');
      out.push([axis(0),...Array.from({length:cols},(_,c)=>q(coord(w,1,c)))].join(',')+'\r\n');
      for(let r=0;r<rows;r++){const line=[q(coord(w,0,r))];for(let c=0;c<cols;c++)line.push(cell(c*rows+r));out.push(line.join(',')+'\r\n');}
    }else{
      // image stacks and AFM scans: one row per pixel, one column per layer
      if(layers>1000)bad('This wave has too many layers for a table. Choose JSON instead.');
      out.push([axis(0),axis(1),...Array.from({length:layers},(_,l)=>q(w.labels[2][l]||'layer_'+(l+1)))].join(',')+'\r\n');
      for(let c=0;c<cols;c++)for(let r=0;r<rows;r++){const line=[q(coord(w,0,r)),q(coord(w,1,c))];for(let l=0;l<layers;l++)line.push(cell((l*cols+c)*rows+r));out.push(line.join(',')+'\r\n');}
    }
    return new Blob(out,{type:'text/csv'});
  }
  // the first dimension runs left to right and the second bottom to top, as in an Igor image plot
  function png(w,layer){
    const [width,height]=w.dims,off=layer*width*height;
    let lo=Infinity,hi=-Infinity;for(let i=0;i<width*height;i++){const x=w.values[off+i];if(Number.isFinite(x)){if(x<lo)lo=x;if(x>hi)hi=x;}}
    const c=document.createElement('canvas');c.width=width;c.height=height;const g=c.getContext('2d'),img=g.createImageData(width,height);
    for(let y=0;y<height;y++)for(let x=0;x<width;x++){
      const n=w.values[off+(height-1-y)*width+x],s=Number.isFinite(n)&&hi>lo?Math.round((n-lo)/(hi-lo)*255):0,at=(y*width+x)*4;
      img.data[at]=img.data[at+1]=img.data[at+2]=s;img.data[at+3]=255;
    }
    g.putImageData(img,0,0);
    return new Promise((ok,no)=>c.toBlob(b=>b?ok(b):no(Error('This image is too large to draw here.')),'image/png'));
  }
  window.ConvertIbw=async function(file,target){
    if(file.size>100*1024*1024)bad('This file is too large to convert here.');
    let w;try{w=read(await file.arrayBuffer());}catch(e){if(e instanceof RangeError)bad('This wave file is cut off or damaged.');throw e;}
    if(target==='json')return new Blob([JSON.stringify({name:w.name,igor_version:w.version,value_units:w.value_units,dimensions:w.dims,axes:w.axes,labels:w.labels,note:w.note,column_major_values:w.values},(k,x)=>typeof x==='number'&&!Number.isFinite(x)?String(x):x)+'\n'],{type:'application/json'});
    if(target==='csv')return csv(w);
    if(w.dims.length<2||w.dims.length>3||w.text||w.complex||w.dims[0]<2||w.dims[1]<2)bad('This wave is not an image. Choose CSV or JSON instead.');
    const layers=w.dims[2]||1;
    if(layers===1)return png(w,0);
    if(layers>64)bad('This stack has '+layers+' layers, too many to export as pictures here. Choose CSV or JSON.');
    const out=[],base=file.name.replace(/\.[^.]+$/,'');
    for(let l=0;l<layers;l++)out.push({name:base+'-'+(w.labels[2][l]||'layer'+(l+1)).replace(/[^\w.-]+/g,'_')+'-'+(l+1)+'.png',blob:await png(w,l)});
    return {multi:out};
  };
})();
