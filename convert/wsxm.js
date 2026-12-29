// WSxM AFM/STM topography images (.top) to PNG, CSV or JSON
(function(){
  const bad=m=>{throw Error(m||'This is not a WSxM image. Only WSxM .top scans are supported, not other .top files.');};
  function read(buf){
    const u=new Uint8Array(buf),latin=new TextDecoder('windows-1252');
    const start=latin.decode(u.subarray(0,200));
    if(!/^WSxM file copyright [^\r\n]*\r?\nSxM Image file/.test(start))bad();
    const head=latin.decode(u.subarray(0,Math.min(u.length,200000))),end=head.indexOf('[Header end]');
    if(end<0)bad('The header of this WSxM image is incomplete.');
    const offset=head.indexOf('\n',end)+1,keys=Object.create(null);let section='';
    for(const line of head.slice(0,end).split(/\r?\n/)){
      const s=/^\[(.+)\]\s*$/.exec(line);if(s){section=s[1];continue;}
      const at=line.indexOf(': ');if(at>0)keys[section+'::'+line.slice(0,at).trim()]=line.slice(at+2).trim();
    }
    const width=parseInt(keys['General Info::Number of columns'],10),height=parseInt(keys['General Info::Number of rows'],10);
    if(!(width>0&&height>0)||width*height>16e6)bad('The image size in this file is missing or too large.');
    const type=keys['General Info::Image Data Type']||'short';
    const kind={double:[8,(v,p)=>v.getFloat64(p,true)],float:[4,(v,p)=>v.getFloat32(p,true)],short:[2,(v,p)=>v.getInt16(p,true)],integer:[2,(v,p)=>v.getInt16(p,true)]}[type];
    if(!kind)bad('This image stores a number type that is not supported here.');
    if(offset+width*height*kind[0]>u.length)bad('This WSxM image is cut off or damaged.');
    const amount=key=>{const m=/^(-?[\d.]+(?:[eE][+-]?\d+)?)\s*(.*)$/.exec(keys[key]||'');return m?[Number(m[1]),m[2]]:null;};
    const x=amount('Control::X Amplitude'),y=amount('Control::Y Amplitude'),z=amount('General Info::Z Amplitude');
    const view=new DataView(buf),n=width*height,values=new Float64Array(n);
    // WSxM stores the picture from the last pixel to the first
    for(let i=0;i<n;i++)values[n-1-i]=kind[1](view,offset+i*kind[0]);
    let unit=z?z[1]:'raw';
    // integer images are raw counts: the header gives the height range they span
    if(kind[0]===2&&z){let lo=Infinity,hi=-Infinity;for(const a of values){if(a<lo)lo=a;if(a>hi)hi=a;}const k=hi>lo?z[0]/(hi-lo):0;for(let i=0;i<n;i++)values[i]*=k;}
    return {channel:keys['General Info::Acquisition channel']||'Topography',width,height,x_size:x?x[0]:width,y_size:y?y[0]:x?x[0]:height,size_unit:x?x[1]:'px',unit,stored_type:type,values};
  }
  const num=x=>Number.isFinite(x)?String(+x.toPrecision(10)):'';
  const q=s=>{if(/^[=+\-@\t\r]/.test(s))s="'"+s;return /[",\r\n]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s;};
  window.ConvertWsxm=async function(file,target){
    if(file.size>150*1024*1024)bad('This file is too large to convert here.');
    const d=read(await file.arrayBuffer());
    if(target==='json'){const {values,...info}=d;return new Blob([JSON.stringify(info).slice(0,-1)+',"row_order":"top to bottom","values":[',Array.from(values,x=>num(x)||'null').join(','),']}\n'],{type:'application/json'});}
    if(target==='csv'){
      const dx=d.x_size/d.width,dy=d.y_size/d.height,out=[[q('x ['+d.size_unit+']'),q('y from top ['+d.size_unit+']'),q(d.channel+' ['+d.unit+']')].join(',')+'\r\n'];
      for(let y=0;y<d.height;y++)for(let x=0;x<d.width;x++)out.push(num((x+0.5)*dx)+','+num((y+0.5)*dy)+','+num(d.values[y*d.width+x])+'\r\n');
      return new Blob(out,{type:'text/csv'});
    }
    let lo=Infinity,hi=-Infinity;for(const a of d.values)if(Number.isFinite(a)){if(a<lo)lo=a;if(a>hi)hi=a;}
    const c=document.createElement('canvas');c.width=d.width;c.height=d.height;const g=c.getContext('2d'),img=g.createImageData(d.width,d.height);
    for(let i=0;i<d.values.length;i++){const s=Number.isFinite(d.values[i])&&hi>lo?Math.round((d.values[i]-lo)/(hi-lo)*255):0;img.data[i*4]=img.data[i*4+1]=img.data[i*4+2]=s;img.data[i*4+3]=255;}
    g.putImageData(img,0,0);
    return new Promise((ok,no)=>c.toBlob(b=>b?ok(b):no(Error('This image is too large to draw here.')),'image/png'));
  };
})();
