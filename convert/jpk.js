// JPK AFM images (.jpk, .jpk-qi-image) to PNG, CSV or JSON
(function(){
  const bad=m=>{throw Error(m||'This is not a readable JPK image file.');};
  function read(buf){
    const v=new DataView(buf),u=new Uint8Array(buf),latin=new TextDecoder('windows-1252');
    if(u.length<8)bad();
    const le=u[0]===0x49&&u[1]===0x49;
    if(!le&&!(u[0]===0x4d&&u[1]===0x4d)||v.getUint16(2,le)!==42)bad();
    const SIZE={1:1,2:1,3:2,4:4,6:1,7:1,8:2,9:4,11:4,12:8},pages=[];
    for(let at=v.getUint32(4,le);at&&pages.length<200;){
      const n=v.getUint16(at,le),tags=new Map();
      for(let i=0;i<n;i++){
        const e=at+2+i*12,tag=v.getUint16(e,le),type=v.getUint16(e+2,le),count=v.getUint32(e+4,le),size=(SIZE[type]||0)*count;
        if(!size)continue;
        const p=size<=4?e+8:v.getUint32(e+8,le);if(p+size>u.length)bad('This JPK image is cut off or damaged.');
        if(type===2)tags.set(tag,latin.decode(u.subarray(p,p+count)).replace(/\0+$/,''));
        else{const get=k=>type===3?v.getUint16(p+2*k,le):type===4?v.getUint32(p+4*k,le):type===8?v.getInt16(p+2*k,le):type===9?v.getInt32(p+4*k,le):type===6?v.getInt8(p+k):type===11?v.getFloat32(p+4*k,le):type===12?v.getFloat64(p+8*k,le):u[p+k];tags.set(tag,count===1?get(0):Array.from({length:Math.min(count,65536)},(_,k)=>get(k)));}
      }
      pages.push(tags);at=v.getUint32(at+2+n*12,le);
    }
    if(!pages.length||!pages[0].has(32768))bad('This is a TIFF file without JPK scan information.');
    const grid=pages[0],xm=Number(grid.get(32834)),ym=Number(grid.get(32835));
    const channels=[];let total=0;
    for(const t of pages.slice(1)){
      const width=t.get(256),height=t.get(257),bits=t.get(258),format=t.get(339)||1;
      if(!width||!height||!t.has(32848))continue;
      if((t.get(259)||1)!==1||(t.get(277)||1)!==1||![16,32].includes(bits))bad('This JPK image uses a pixel layout that is not supported here.');
      total+=width*height;if(total>17e6)bad('This scan holds too many points to convert here.');
      // each channel carries several calibration "slots"; use the one selected in the instrument software
      const wanted=t.get(32897),slots=Number(t.get(32896))||0;let base=-1;
      for(let i=0;i<slots;i++)if(t.get(32912+48*i)===wanted)base=32912+48*i;
      let scale=1,offset=0,unit='raw';
      if(base>=0){
        const type=t.get(base+19);
        if(type==='LinearScaling'){scale=Number(t.get(base+20));offset=Number(t.get(base+21));unit=String(t.get(base+18)||'');}
        else if(type!=='NullScaling')bad('This JPK channel uses a calibration that is not supported here.');
      }
      const strips=[].concat(t.get(273)),counts=[].concat(t.get(279)),bytes=bits/8,values=new Float64Array(width*height);
      let i=0;
      for(let s=0;s<strips.length;s++){
        if(strips[s]+counts[s]>u.length)bad('This JPK image is cut off or damaged.');
        for(let p=strips[s];p<strips[s]+counts[s]&&i<values.length;p+=bytes,i++){
          const raw=format===3?v.getFloat32(p,le):bits===32?(format===2?v.getInt32(p,le):v.getUint32(p,le)):(format===2?v.getInt16(p,le):v.getUint16(p,le));
          values[i]=raw*scale+offset;
        }
      }
      if(i!==values.length)bad('This JPK image is cut off or damaged.');
      const direction=Number(t.get(32849))?'retrace':'trace';
      channels.push({name:(t.get(32850)||t.get(32848))+' ('+direction+')',channel:t.get(32848),direction,width,height,unit,
        x_size:xm>0?xm*1e6:width,y_size:ym>0?ym*1e6:height,size_unit:xm>0?'um':'px',values});
    }
    if(!channels.length)bad('No image channels were found in this scan.');
    const seen=new Set();for(const c of channels){let n=c.name,k=2;while(seen.has(n))n=c.name+' '+k++;c.name=n;seen.add(n);}
    return channels;
  }
  // rows are stored from the bottom of the image upwards
  function png(c){
    let lo=Infinity,hi=-Infinity;for(const x of c.values){if(x<lo)lo=x;if(x>hi)hi=x;}
    const canvas=document.createElement('canvas');canvas.width=c.width;canvas.height=c.height;const g=canvas.getContext('2d'),img=g.createImageData(c.width,c.height);
    for(let y=0;y<c.height;y++)for(let x=0;x<c.width;x++){const s=hi>lo?Math.round((c.values[(c.height-1-y)*c.width+x]-lo)/(hi-lo)*255):0,at=(y*c.width+x)*4;img.data[at]=img.data[at+1]=img.data[at+2]=s;img.data[at+3]=255;}
    g.putImageData(img,0,0);
    return new Promise((ok,no)=>canvas.toBlob(b=>b?ok(b):no(Error('This image is too large to draw here.')),'image/png'));
  }
  const num=x=>String(+x.toPrecision(10));
  const q=s=>{if(/^[=+\-@\t\r]/.test(s))s="'"+s;return /[",\r\n]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s;};
  window.ConvertJpk=async function(file,target){
    if(file.size>150*1024*1024)bad('This file is too large to convert here.');
    let channels;try{channels=read(await file.arrayBuffer());}catch(e){if(e instanceof RangeError)bad('This JPK image is cut off or damaged.');throw e;}
    const first=channels[0];
    if(target==='json'){
      const parts=['{"channels":['];
      channels.forEach((c,i)=>{const {values,...info}=c;parts.push((i?',':'')+JSON.stringify(info).slice(0,-1)+',"row_order":"bottom to top","values":[',Array.from(values,num).join(','),']}');});
      parts.push(']}\n');
      return new Blob(parts,{type:'application/json'});
    }
    if(target==='csv'){
      if(channels.some(c=>c.width!==first.width||c.height!==first.height||c.x_size!==first.x_size||c.y_size!==first.y_size))bad('The channels in this scan have different grids. Choose JSON to keep each one.');
      const out=[['x ['+first.size_unit+']','y ['+first.size_unit+']',...channels.map(c=>q(c.name+(c.unit?' ['+c.unit+']':'')))].join(',')+'\r\n'];
      const dx=first.x_size/first.width,dy=first.y_size/first.height;
      for(let y=0;y<first.height;y++)for(let x=0;x<first.width;x++){const i=y*first.width+x;out.push(num((x+0.5)*dx)+','+num((y+0.5)*dy)+','+channels.map(c=>num(c.values[i])).join(',')+'\r\n');}
      return new Blob(out,{type:'text/csv'});
    }
    if(channels.length===1)return png(first);
    const out=[],base=file.name.replace(/\.[^.]+$/,'');
    for(let i=0;i<channels.length;i++)out.push({name:base+'-'+channels[i].name.replace(/[^\w.-]+/g,'_')+'-'+(i+1)+'.png',blob:await png(channels[i])});
    return {multi:out};
  };
})();
