// Princeton Instruments SPE files (WinSpec 2.x and LightField 3.0) to CSV, PNG or JSON.
(function(){
  const bad=m=>{throw new Error(m);};
  const FORMATS={MonochromeUnsigned16:[2,'getUint16'],MonochromeUnsigned32:[4,'getUint32'],MonochromeFloating32:[4,'getFloat32']};
  const CODES={0:'MonochromeFloating32',1:'int32',2:'int16',3:'MonochromeUnsigned16',5:'float64',6:'uint8',8:'MonochromeUnsigned32'};
  const EXTRA={int32:[4,'getInt32'],int16:[2,'getInt16'],float64:[8,'getFloat64'],uint8:[1,'getUint8']};
  function read(buf){
    if(buf.byteLength<4100)bad('This is not a Princeton Instruments SPE file.');
    const v=new DataView(buf),version=v.getFloat32(1992,true);
    let frames,regions,format,stride,calibration=null,info={version:Math.round(version*10)/10};
    if(version>=3&&version<4){
      const at=Number(v.getBigUint64(678,true));if(!(at>=4100&&at<buf.byteLength))bad('This SPE file is cut off: its description block is missing.');
      const doc=new DOMParser().parseFromString(new TextDecoder().decode(new Uint8Array(buf,at)).replace(/\0+$/,''),'text/xml');
      if(doc.getElementsByTagName('parsererror').length)bad('The description block of this SPE file is damaged.');
      const blocks=Array.from(doc.getElementsByTagName('DataBlock')),frame=blocks.find(b=>b.getAttribute('type')==='Frame');
      if(!frame)bad('This SPE file describes no frames.');
      format=frame.getAttribute('pixelFormat');frames=+frame.getAttribute('count');stride=+frame.getAttribute('stride');
      const maps=Array.from(doc.getElementsByTagName('SensorMapping')),wl=doc.getElementsByTagName('Wavelength')[0];
      const wave=wl?wl.textContent.trim().split(',').map(Number):null;
      let offset=0;
      regions=blocks.filter(b=>b.getAttribute('type')==='Region'&&b.parentNode===frame).map(b=>{
        const r={width:+b.getAttribute('width'),height:+b.getAttribute('height'),offset};offset+=+b.getAttribute('stride');
        const ids=(b.getAttribute('calibrations')||'').split(','),map=maps.find(m=>ids.includes(m.getAttribute('id')));
        if(map){r.x=+map.getAttribute('x');r.y=+map.getAttribute('y');r.x_binning=+map.getAttribute('xBinning')||1;r.y_binning=+map.getAttribute('yBinning')||1;}
        if(wave){const x0=r.x||0,bin=r.x_binning||1;
          if(x0+r.width*bin<=wave.length)r.wavelength=Array.from({length:r.width},(_,i)=>{let s=0;for(let k=0;k<bin;k++)s+=wave[x0+i*bin+k];return s/bin;});}
        return r;
      });
      const exposure=doc.getElementsByTagName('ExposureTime')[0];if(exposure)info.exposure_time_ms=+exposure.textContent;
    }else if(version>=0&&version<3){
      // 2.x headers hold the frame size directly; very old files leave the version at zero
      const width=v.getUint16(42,true),height=v.getUint16(656,true),type=v.getInt16(108,true);
      format=CODES[type];frames=v.getInt32(1446,true);
      if(!format||!width||!height||!(frames>0))bad('This is not a Princeton Instruments SPE file this converter can read.');
      const size=(FORMATS[format]||EXTRA[format])[0];regions=[{width,height,offset:0}];stride=width*height*size;
      info.exposure_time_s=v.getFloat32(10,true);
      const order=v.getUint8(3101);
      if(v.getUint8(3098)&&order>=1&&order<=5){
        const c=Array.from({length:order+1},(_,k)=>v.getFloat64(3263+8*k,true));
        if(c.every(Number.isFinite)&&c[1]!==0)regions[0].wavelength=Array.from({length:width},(_,i)=>c.reduce((s,a,k)=>s+a*(i+1)**k,0));
      }
    }else bad('This SPE version is not supported. (Galactic .spe spectra and other formats that share the suffix are not this kind of file.)');
    const spec=FORMATS[format]||EXTRA[format];
    if(!spec||!regions.length||!(frames>0))bad('This SPE file uses a pixel type that is not supported.');
    const pixels=regions.reduce((a,r)=>a+r.width*r.height,0);
    if(pixels*frames>3e7)bad('This SPE file is too large to convert here.');
    const [size,get]=spec,need=Math.max(...regions.map(r=>r.offset+r.width*r.height*size));
    if(!(stride>=need)||4100+(frames-1)*stride+need>buf.byteLength)bad('This SPE file is cut off or damaged.');
    const data=[];
    for(let f=0;f<frames;f++)data.push(regions.map(r=>{const n=r.width*r.height,out=new Float64Array(n);let p=4100+f*stride+r.offset;for(let i=0;i<n;i++,p+=size)out[i]=v[get](p,true);return out;}));
    info.pixel_type=format;
    return {info,regions,data};
  }
  function png(values,width,height){
    let lo=Infinity,hi=-Infinity;for(const x of values)if(Number.isFinite(x)){if(x<lo)lo=x;if(x>hi)hi=x;}
    const c=document.createElement('canvas');c.width=width;c.height=height;const g=c.getContext('2d'),img=g.createImageData(width,height);
    for(let i=0;i<values.length;i++){const s=Number.isFinite(values[i])&&hi>lo?Math.round((values[i]-lo)/(hi-lo)*255):0;img.data[4*i]=img.data[4*i+1]=img.data[4*i+2]=s;img.data[4*i+3]=255;}
    g.putImageData(img,0,0);
    return new Promise((ok,no)=>c.toBlob(b=>b?ok(b):no(new Error('This image is too large to draw here.')),'image/png'));
  }
  const num=(x,float)=>{if(!Number.isFinite(x))return '';if(!float)return String(x);for(let p=6;p<10;p++){const s=Number(x.toPrecision(p));if(Math.fround(s)===x)return String(s);}return String(x);};
  window.ConvertPiSpe=async function(file,target){
    if(file.size>250*1024*1024)bad('This file is too large to convert here.');
    const d=read(await file.arrayBuffer()),base=file.name.replace(/\.[^.]+$/,''),float=d.info.pixel_type==='MonochromeFloating32';
    const name=(f,r,ext)=>base+(d.data.length>1?'-frame'+(f+1):'')+(d.regions.length>1?'-region'+(r+1):'')+'.'+ext;
    if(target==='json'){
      if(d.data.length*d.regions.reduce((a,r)=>a+r.width*r.height,0)>4e6)bad('Too many pixels for JSON. Choose PNG or CSV.');
      const regions=d.regions.map(r=>({width:r.width,height:r.height,sensor_x:r.x,sensor_y:r.y,x_binning:r.x_binning,y_binning:r.y_binning,wavelength_nm:r.wavelength}));
      return new Blob([JSON.stringify({...d.info,regions,frames:d.data.map(f=>f.map((a,i)=>{const w=d.regions[i].width;return Array.from({length:d.regions[i].height},(_,y)=>Array.from(a.subarray(y*w,(y+1)*w),x=>num(x,float)===''?null:Number(num(x,float))));}))})+'\n'],{type:'application/json'});
    }
    const files=[];
    if(target==='csv'){
      const total=d.data.length*d.regions.reduce((a,r)=>a+r.width*r.height,0);
      if(total>4e6)bad('Too many pixels for a table. Choose PNG instead.');
      d.regions.forEach((r,i)=>{
        if(r.height===1){
          // spectra: one row per pixel column, one intensity column per frame
          const out=['pixel'+(r.wavelength?',wavelength_nm':'')+d.data.map((_,f)=>',intensity'+(d.data.length>1?'_frame'+(f+1):'')).join('')+'\r\n'];
          for(let x=0;x<r.width;x++)out.push((x+1)+(r.wavelength?','+r.wavelength[x]:'')+d.data.map(f=>','+num(f[i][x],float)).join('')+'\r\n');
          files.push({name:base+(d.regions.length>1?'-region'+(i+1):'')+'.csv',blob:new Blob(out,{type:'text/csv'})});
        }else d.data.forEach((f,n)=>{
          // images: the first row holds wavelengths (or pixel numbers), then one line per pixel row
          const out=[(r.wavelength?'row\\wavelength_nm,':'row\\pixel,')+Array.from({length:r.width},(_,x)=>r.wavelength?r.wavelength[x]:x+1).join(',')+'\r\n'];
          for(let y=0;y<r.height;y++){let s=String(y+1);for(let x=0;x<r.width;x++)s+=','+num(f[i][y*r.width+x],float);out.push(s+'\r\n');}
          files.push({name:name(n,i,'csv'),blob:new Blob(out,{type:'text/csv'})});
        });
      });
    }else{
      if(d.regions.every(r=>r.height===1))bad('This file holds a spectrum, not a picture. Choose CSV or JSON.');
      if(d.data.length*d.regions.length>64)bad('This file has '+d.data.length+' frames, too many to export as pictures here. Choose CSV or JSON.');
      for(let f=0;f<d.data.length;f++)for(let i=0;i<d.regions.length;i++){const r=d.regions[i];if(r.height>1)files.push({name:name(f,i,'png'),blob:await png(d.data[f][i],r.width,r.height)});}
    }
    return files.length===1?files[0].blob:{multi:files};
  };
})();
