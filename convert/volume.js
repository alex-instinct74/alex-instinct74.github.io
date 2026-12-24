// Medical/scientific volumes (.nii, .nii.gz, .nrrd, .mha) to slice images and header JSON
(function(){
  const bad=m=>{throw Error(m||'This volume file is damaged or cut off.');};
  const LIMIT=384*1024*1024;
  const T={i8:[1,'getInt8'],u8:[1,'getUint8'],i16:[2,'getInt16'],u16:[2,'getUint16'],i32:[4,'getInt32'],u32:[4,'getUint32'],i64:[8,'getBigInt64'],u64:[8,'getBigUint64'],f32:[4,'getFloat32'],f64:[8,'getFloat64']};
  async function inflate(u,kind){
    const reader=new Blob([u]).stream().pipeThrough(new DecompressionStream(kind)).getReader(),parts=[];let n=0;
    try{for(;;){const {done,value}=await reader.read();if(done)break;n+=value.length;if(n>LIMIT)bad('This volume is too large to open here.');parts.push(value);}}
    catch(e){if(/too large/.test(e.message))throw e;bad();}
    const out=new Uint8Array(n);let o=0;for(const p of parts){out.set(p,o);o+=p.length;}return out;
  }
  async function nifti(b){
    if(b[0]===0x1f&&b[1]===0x8b)b=await inflate(b,'gzip');
    if(b.length<348)bad('This is not a NIfTI file.');
    const d=new DataView(b.buffer,b.byteOffset,b.byteLength);
    let le=true,v=d.getInt32(0,true);
    if(v!==348&&v!==540){le=false;v=d.getInt32(0,false);}
    if(v!==348&&v!==540)bad('This is not a NIfTI file.');
    const two=v===540;if(two&&b.length<540)bad();
    const i64=o=>Number(d.getBigInt64(o,le));
    const magic=String.fromCharCode(...b.subarray(two?4:344,(two?4:344)+3));
    if(magic==='ni1'||magic==='ni2')bad('This header belongs to a two-file .hdr/.img pair. Use the single-file .nii form.');
    if(magic!=='n+1'&&magic!=='n+2')bad('This is not a NIfTI file.');
    const dim=Array.from({length:8},(_,i)=>two?i64(16+i*8):d.getInt16(40+i*2,le));
    const code=d.getInt16(two?12:70,le);
    const type={2:'u8',4:'i16',8:'i32',16:'f32',64:'f64',256:'i8',512:'u16',768:'u32',1024:'i64',1280:'u64',128:'u8',2304:'u8'}[code];
    if(!type)bad('This NIfTI data type is not supported.');
    const off=two?i64(168):Math.round(d.getFloat32(108,le));
    const flt=(a,c)=>two?d.getFloat64(c,le):d.getFloat32(a,le);
    const slope=flt(112,176),inter=flt(116,184),calMax=flt(124,192),calMin=flt(128,200);
    const pixdim=Array.from({length:4},(_,i)=>two?d.getFloat64(104+i*8,le):d.getFloat32(76+i*4,le));
    const nd=dim[0];if(!(nd>=2&&nd<=7))bad();
    return {format:two?'NIfTI-2':'NIfTI-1',dims:dim.slice(1,nd+1),spacing:pixdim.slice(1,Math.min(nd,3)+1),type,le,channels:code===128?3:code===2304?4:1,interleaved:true,data:b.subarray(off),
      slope:Number.isFinite(slope)&&slope!==0?slope:1,inter:Number.isFinite(slope)&&slope!==0&&Number.isFinite(inter)?inter:0,window:calMax>calMin?[calMin,calMax]:null};
  }
  // text header ending at a blank line (NRRD) or at the ElementDataFile line (MetaImage)
  function headerLines(b,stop){
    const out=[];let p=0;
    while(p<b.length&&p<65536){let e=b.indexOf(10,p);if(e<0)e=b.length;const s=new TextDecoder().decode(b.subarray(p,e)).replace(/\r$/,'');p=e+1;if(stop(s,out))return {lines:out,at:p};out.push(s);}
    bad();
  }
  async function nrrd(b){
    if(String.fromCharCode(...b.subarray(0,6))!=='NRRD00')bad('This is not an NRRD file.');
    const {lines,at}=headerLines(b,s=>s==='');
    const h={};for(const l of lines){if(l[0]==='#')continue;const m=/^([^:]+): (.*)$/.exec(l);if(m)h[m[1].toLowerCase()]=m[2].trim();}
    if(h['data file']||h.datafile)bad('This NRRD header points to a separate data file. Use a single .nrrd file.');
    const t=(h.type||'').toLowerCase();
    const type=/^(signed char|int8|int8_t)$/.test(t)?'i8':/^(uchar|unsigned char|uint8|uint8_t)$/.test(t)?'u8':/^(short|short int|signed short|int16|int16_t)$/.test(t)?'i16':/^(ushort|unsigned short|uint16|uint16_t)$/.test(t)?'u16':/^(int|signed int|int32|int32_t)$/.test(t)?'i32':/^(uint|unsigned int|uint32|uint32_t)$/.test(t)?'u32':/^(longlong|long long|int64|int64_t)$/.test(t)?'i64':/^(ulonglong|unsigned long long|uint64|uint64_t)$/.test(t)?'u64':t==='float'?'f32':t==='double'?'f64':null;
    if(!type)bad('This NRRD data type is not supported.');
    let dims=(h.sizes||'').split(/\s+/).map(Number),channels=1;
    if(dims.length!==+h.dimension)bad();
    // a short leading axis that is not spatial holds colour or vector components
    const kinds=(h.kinds||'').toLowerCase().split(/\s+/);
    if(dims.length>2&&dims[0]<=4&&(/vector|color|rgb|list/.test(kinds[0]||'')||/^\s*none\b/.test(h['space directions']||'')))channels=dims.shift();
    let data=b.subarray(at);const enc=(h.encoding||'').toLowerCase();
    if(enc==='gzip'||enc==='gz')data=await inflate(data,'gzip');
    else if(enc==='ascii'||enc==='text'||enc==='txt'){
      const n=dims.reduce((x,y)=>x*y,channels),vals=new TextDecoder().decode(data).trim().split(/\s+/);
      if(vals.length<n||n>40000000)bad();
      const f=new Float64Array(n);for(let i=0;i<n;i++)f[i]=Number(vals[i]);
      return {format:'NRRD',dims,channels,interleaved:true,values:f,type,slope:1,inter:0,window:null,header:h};
    } else if(enc!=='raw')bad('NRRD '+enc.slice(0,20)+' encoding is not supported.');
    if(+h['byte skip']||+h.byteskip||+h['line skip']||+h.lineskip)bad('This NRRD uses skipped bytes, which this page does not read.');
    return {format:'NRRD',dims,channels,interleaved:true,data,type,le:(h.endian||'little').toLowerCase()!=='big',slope:1,inter:0,window:null,header:h};
  }
  async function mha(b){
    const {lines,at}=headerLines(b,(s,out)=>{if(/^ElementDataFile\s*=/i.test(s)){out.push(s);return true;}return false;});
    const h={};for(const l of lines){const m=/^(\w+)\s*=\s*(.*)$/.exec(l);if(m)h[m[1]]=m[2].trim();}
    if(!h.NDims||!h.DimSize)bad('This is not a MetaImage (.mha) file.');
    if(h.ElementDataFile!=='LOCAL')bad('This header points to a separate data file. Use a single-file .mha.');
    const type={MET_CHAR:'i8',MET_UCHAR:'u8',MET_SHORT:'i16',MET_USHORT:'u16',MET_INT:'i32',MET_UINT:'u32',MET_LONG_LONG:'i64',MET_ULONG_LONG:'u64',MET_FLOAT:'f32',MET_DOUBLE:'f64'}[h.ElementType];
    if(!type)bad('This MetaImage data type is not supported.');
    let data=b.subarray(at);
    if(/^true$/i.test(h.CompressedData||''))data=await inflate(data,'deflate');
    else if(/^false$/i.test(h.BinaryData||''))bad('Text-encoded MetaImage data is not supported.');
    return {format:'MetaImage',dims:h.DimSize.split(/\s+/).map(Number),channels:+h.ElementNumberOfChannels||1,interleaved:true,data,type,le:!/^true$/i.test(h.BinaryDataByteOrderMSB||h.ElementByteOrderMSB||''),slope:1,inter:0,window:null,header:h,spacing:(h.ElementSpacing||'').split(/\s+/).filter(Boolean).map(Number)};
  }
  // MRC2014 / CCP4 maps (cryo-electron microscopy): 1024-byte header, then sections
  function mrc(b){
    if(b.length<1024||String.fromCharCode(...b.subarray(208,212))!=='MAP ')bad('This is not an MRC/CCP4 map (a web .map source map is a different file).');
    const d=new DataView(b.buffer,b.byteOffset,b.byteLength),le=b[212]!==0x11;
    const i=o=>d.getInt32(o,le),f=o=>d.getFloat32(o,le);
    const nx=i(0),ny=i(4),nz=i(8),mode=i(12),extra=i(92);
    const type={0:'i8',1:'i16',2:'f32',6:'u16'}[mode];
    if(!type)bad('This map uses data mode '+mode+', which this page does not read.');
    if(extra<0||1024+extra>b.length)bad();
    const cell=[f(40),f(44),f(48)],grid=[i(28),i(32),i(36)];
    return {format:'MRC/CCP4',dims:[nx,ny,nz],channels:1,type,le,data:b.subarray(1024+extra),slope:1,inter:0,window:null,
      spacing:cell.map((v,k)=>grid[k]>0?v/grid[k]:0),header:{mode,axisOrder:[i(64),i(68),i(72)],start:[i(16),i(20),i(24)],cellAngstroms:cell,extendedHeaderBytes:extra,densityMin:f(76),densityMax:f(80),densityMean:f(84)}};
  }
  window.ConvertVolume=async function(file,ext,target){
    if(file.size>128*1024*1024)bad('This volume file is larger than 128 MB.');
    const raw=new Uint8Array(await file.arrayBuffer());
    const vol=await (ext==='nrrd'?nrrd(raw):ext==='mha'?mha(raw):ext==='mrc'||ext==='map'||ext==='ccp4'?mrc(raw):nifti(raw));
    const {dims,channels}=vol;
    if(dims.length<2||!dims.every(x=>Number.isInteger(x)&&x>0&&x<=16384))bad();
    const W=dims[0],H=dims[1],D=dims[2]||1,n=W*H*D*channels,volumes=dims.slice(3).reduce((x,y)=>x*y,1);
    if(target==='json'){
      const info={format:vol.format,dimensions:dims,channels,dataType:vol.type,spacing:vol.spacing||undefined,scaleSlope:vol.slope,scaleIntercept:vol.inter,header:vol.header};
      return new Blob([JSON.stringify(info,null,2)+'\n'],{type:'application/json'});
    }
    if(![1,3,4].includes(channels))bad('This volume stores '+channels+' values per voxel, which cannot be shown as a picture.');
    if(n>100000000)bad('This volume is too large to draw here.');
    let values=vol.values;
    if(!values){
      const [size,get]=T[vol.type];
      if(vol.data.length<n*size)bad();
      const d=new DataView(vol.data.buffer,vol.data.byteOffset,n*size);
      values=new Float64Array(n);
      for(let i=0;i<n;i++)values[i]=Number(d[get](i*size,vol.le));
    } else if(values.length<n)bad();
    const slope=vol.slope,inter=vol.inter;
    if(slope!==1||inter!==0)for(let i=0;i<n;i++)values[i]=values[i]*slope+inter;
    let lo,hi;
    if(channels>1&&vol.type==='u8'){lo=0;hi=255;}
    else if(vol.window)[lo,hi]=vol.window;
    else{lo=Infinity;hi=-Infinity;for(let i=0;i<n;i++){const v=values[i];if(Number.isFinite(v)){if(v<lo)lo=v;if(v>hi)hi=v;}}}
    if(!(hi>lo)){if(!Number.isFinite(lo))bad('This volume has no usable values.');hi=lo+1;}
    const canvas=document.createElement('canvas');canvas.width=W;canvas.height=H;
    const g=canvas.getContext('2d'),img=g.createImageData(W,H),o=img.data,k=255/(hi-lo);
    const draw=z=>{
      for(let i=0,p=z*W*H*channels;i<W*H;i++,p+=channels){
        for(let c=0;c<3;c++){const v=(values[p+(channels>1?c:0)]-lo)*k;o[i*4+c]=v>0?Math.min(255,Math.round(v)):0;}
        o[i*4+3]=255;
      }
      g.putImageData(img,0,0);
      return new Promise((res,rej)=>canvas.toBlob(x=>x?res(x):rej(Error('Could not write the PNG.')),'image/png'));
    };
    if(target==='png')return draw(Math.floor(D/2));
    if(D>1500)bad('This volume has too many slices to export at once.');
    const zip=new window.JSZip();
    for(let z=0;z<D;z++)zip.file('slice-'+String(z+1).padStart(4,'0')+'.png',await draw(z));
    if(volumes>1)zip.file('note.txt','This file holds '+volumes+' volumes. Only the first one was exported.\n');
    return zip.generateAsync({type:'blob'});
  };
})();
