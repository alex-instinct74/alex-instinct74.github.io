// DICOM medical images, read on this device. A picture for viewing and sharing, not for diagnosis.
(function(){
  const LONG=new Set(['OB','OD','OF','OL','OV','OW','SQ','SV','UC','UN','UR','UT','UV']);
  const bad=()=>{throw Error('This DICOM file is damaged or cut off.');};
  function parse(u8){
    const v=new DataView(u8.buffer,u8.byteOffset,u8.byteLength);
    let o=0;const preamble=u8.length>132&&String.fromCharCode(...u8.subarray(128,132))==='DICM';
    if(preamble)o=132;
    else{const g=u8.length>8?v.getUint16(0,true):0;if(g!==8&&g!==2)throw Error('This is not a DICOM file.');}
    let ts=preamble?'':u8[4]>64&&u8[4]<91&&u8[5]>64&&u8[5]<91?'1.2.840.10008.1.2.1':'implicit';
    const str=b=>new TextDecoder('windows-1252').decode(b).replace(/[\0 ]+$/,'');
    function element(explicit,le){
      if(o+8>u8.length)bad();
      const group=v.getUint16(o,le),elem=v.getUint16(o+2,le);o+=4;
      let vr='',len;
      if(group===0xfffe){len=v.getUint32(o,le);o+=4;}
      else if(explicit&&u8[o]>64&&u8[o]<91&&u8[o+1]>64&&u8[o+1]<91){vr=String.fromCharCode(u8[o],u8[o+1]);if(LONG.has(vr)){if(o+8>u8.length)bad();len=v.getUint32(o+4,le);o+=8;}else{len=v.getUint16(o+2,le);o+=4;}}
      else{len=v.getUint32(o,le);o+=4;}
      return {tag:group*65536+elem,group,vr,len};
    }
    const value=len=>{if(o+len>u8.length)bad();const b=u8.subarray(o,o+len);o+=len;return b;};
    // returns when the closing delimiter of the current sequence or item has been read
    function skip(explicit,le,end,depth){
      if(depth>30)bad();
      for(;;){
        const e=element(explicit,le);
        if(e.tag===end)return;
        if(e.len===0xffffffff)skip(e.vr==='UN'?false:explicit,le,e.tag===0xfffee000?0xfffee00d:0xfffee0dd,depth+1);
        else value(e.len);
      }
    }
    const tags=new Map();let pixels=null,fragments=null,pixelVR='';
    while(o+8<=u8.length){
      const meta=v.getUint16(o,true)===2;
      if(!meta&&ts==='')ts='1.2.840.10008.1.2.1';
      const explicit=meta?true:ts!=='implicit'&&ts!=='1.2.840.10008.1.2',le=meta||ts!=='1.2.840.10008.1.2.2';
      if(!meta&&ts==='1.2.840.10008.1.2.1.99')throw Error('Deflated DICOM files are not supported yet.');
      const e=element(explicit,le);
      if(e.tag===0x7fe00010){
        if(e.len===0xffffffff){fragments=[];for(;;){const it=element(false,le);if(it.tag===0xfffee0dd)break;if(it.tag!==0xfffee000)bad();fragments.push(value(it.len));}}
        else{pixels=value(e.len);pixelVR=e.vr;}
        break;
      }
      if(e.len===0xffffffff){skip(explicit&&e.vr!=='UN',le,0xfffee0dd,0);continue;}
      const data=value(e.len);tags.set(e.tag,{vr:e.vr,data,le});
      if(e.tag===0x00020010)ts=str(data);
    }
    return {tags,pixels,pixelVR,fragments,ts:ts==='implicit'?'1.2.840.10008.1.2':ts,str};
  }
  const US=(d,t,def)=>{const e=d.tags.get(t);return e&&e.data.length>=2?new DataView(e.data.buffer,e.data.byteOffset).getUint16(0,e.le):def;};
  const S=(d,t)=>{const e=d.tags.get(t);return e?d.str(e.data).trim():'';};
  const N=(d,t,def)=>{const x=parseFloat(S(d,t).split('\\')[0]);return isFinite(x)?x:def;};
  function rle(frag,size,segBytes,samples,pixelCount){
    if(frag.length<64)bad();
    const h=new DataView(frag.buffer,frag.byteOffset),n=h.getUint32(0,true);if(n!==samples*segBytes)bad();
    const out=new Uint8Array(size);
    for(let s=0;s<n;s++){
      let p=h.getUint32(4+s*4,true);const end=s+1<n?h.getUint32(8+s*4,true):frag.length;
      // segments hold one byte plane each, most significant byte first
      const sample=Math.floor(s/segBytes),byte=segBytes-1-(s%segBytes);let i=0;
      while(p<end&&i<pixelCount){
        const c=frag[p++];
        if(c<128){for(let k=0;k<=c&&i<pixelCount;k++)out[(i++*samples+sample)*segBytes+byte]=frag[p++];}
        else if(c>128){const x=frag[p++];for(let k=0;k<257-c&&i<pixelCount;k++)out[(i++*samples+sample)*segBytes+byte]=x;}
      }
    }
    return out;
  }
  function palette(d,channel){
    const desc=d.tags.get(0x00281101+channel),data=d.tags.get(0x00281201+channel);
    if(!desc||!data)throw Error(d.tags.has(0x00281221+channel)?'This DICOM image uses a segmented color palette, which is not supported yet.':'This palette-color DICOM image has no readable palette.');
    const dv=new DataView(desc.data.buffer,desc.data.byteOffset),count=dv.getUint16(0,desc.le)||65536,first=dv.getUint16(2,desc.le),bits=dv.getUint16(4,desc.le);
    const t=new DataView(data.data.buffer,data.data.byteOffset,data.data.length),wide=data.data.length>=count*2;
    return x=>{const i=Math.max(0,Math.min(count-1,x-first));return wide?(bits===16?t.getUint16(i*2,data.le)>>8:t.getUint16(i*2,data.le)&255):data.data[i];};
  }
  async function canvasFrom(d){
    const rows=US(d,0x00280010),cols=US(d,0x00280011),spp=US(d,0x00280002,1),alloc=US(d,0x00280100),stored=US(d,0x00280101,alloc),signed=US(d,0x00280103,0)===1,planar=US(d,0x00280006,0);
    const photo=S(d,0x00280004);
    if(!rows||!cols||(!d.pixels&&!d.fragments))throw Error('This DICOM file has no image in it. Choose JSON to see its details.');
    if(rows*cols>40e6)throw Error('This image is too large to open here.');
    const canvas=document.createElement('canvas');canvas.width=cols;canvas.height=rows;const ctx=canvas.getContext('2d');
    const ts=d.ts,frames=Math.max(1,parseInt(S(d,0x00280008),10)||1);
    if(ts==='1.2.840.10008.1.2.4.50'){
      if(!d.fragments||d.fragments.length<2)bad();
      let parts=frames===1?d.fragments.slice(1):[d.fragments[1]];
      // RGB stored without a colour transform: mark it so the browser does not treat it as YCbCr
      const first=parts[0];
      if(photo==='RGB'&&first.length>4&&first[2]===0xff&&first[3]!==0xe0&&!(first[3]===0xee&&first[5]>=14))parts=[first.subarray(0,2),new Uint8Array([0xff,0xee,0,14,65,100,111,98,101,0,100,0,0,0,0,0]),first.subarray(2),...parts.slice(1)];
      let img;try{img=await createImageBitmap(new Blob(parts,{type:'image/jpeg'}));}catch{throw Error('The JPEG picture inside this DICOM file could not be decoded.');}
      ctx.drawImage(img,0,0);return canvas;
    }
    const plain=['1.2.840.10008.1.2','1.2.840.10008.1.2.1','1.2.840.10008.1.2.2'].includes(ts);
    if(!plain&&ts!=='1.2.840.10008.1.2.5'){
      const kind=/\.4\.(57|70)$/.test(ts)?'lossless JPEG':/\.4\.8/.test(ts)?'JPEG-LS':/\.4\.9/.test(ts)?'JPEG 2000':/\.4\.51$/.test(ts)?'12-bit JPEG':/\.4\.10/.test(ts)?'video':'a compression type';
      throw Error('This DICOM image uses '+kind+', which is not supported yet. JSON details still work.');
    }
    if(alloc!==8&&alloc!==16&&alloc!==32)throw Error('This DICOM pixel size ('+alloc+' bits) is not supported yet.');
    const bytes=alloc/8,count=rows*cols,size=count*spp*bytes,full422=photo==='YBR_FULL_422'&&plain;
    let px;
    if(ts==='1.2.840.10008.1.2.5'){if(!d.fragments||d.fragments.length<2)bad();px=rle(d.fragments[1],size,bytes,spp,count);}
    else{if(!d.pixels||d.pixels.length<(full422?count*2:size))bad();px=d.pixels;}
    const le=ts!=='1.2.840.10008.1.2.2'||d.tags.get(0x00280010).le;
    const dv=new DataView(px.buffer,px.byteOffset,px.byteLength),shift=32-stored;
    // big-endian 8-bit data stored as words has each byte pair swapped
    const swap=ts==='1.2.840.10008.1.2.2'&&bytes===1&&d.pixelVR==='OW';
    const sample=i=>{
      let x=bytes===1?px[swap?i^1:i]:bytes===2?dv.getUint16(i*2,le):dv.getUint32(i*4,le);
      if(stored<32)x=signed?(x<<shift)>>shift:(x<<shift)>>>shift;else if(signed)x|=0;
      return x;
    };
    const img=ctx.createImageData(cols,rows),out=img.data;
    for(let i=3;i<out.length;i+=4)out[i]=255;
    if(spp===3){
      const ybr=photo.startsWith('YBR_FULL')&&ts!=='1.2.840.10008.1.2.5'||photo==='YBR_FULL',scale=stored>8?2**(stored-8):1;
      for(let i=0;i<count;i++){
        let a,b,c;
        if(full422){const p=(i>>1)*4;a=px[p+(i&1)];b=px[p+2];c=px[p+3];}
        else if(planar===1){a=sample(i)/scale;b=sample(count+i)/scale;c=sample(2*count+i)/scale;}
        else{a=sample(i*3)/scale;b=sample(i*3+1)/scale;c=sample(i*3+2)/scale;}
        if(ybr){const Y=a,cb=b-128,cr=c-128;a=Y+1.402*cr;b=Y-0.344136*cb-0.714136*cr;c=Y+1.772*cb;}
        out[i*4]=a;out[i*4+1]=b;out[i*4+2]=c;
      }
    }else if(photo==='PALETTE COLOR'){
      const lut=[palette(d,0),palette(d,1),palette(d,2)];
      for(let i=0;i<count;i++){const x=sample(i);out[i*4]=lut[0](x);out[i*4+1]=lut[1](x);out[i*4+2]=lut[2](x);}
    }else if(spp===1){
      const slope=N(d,0x00281053,1),icept=N(d,0x00281052,0),values=new Float64Array(count);let min=Infinity,max=-Infinity;
      for(let i=0;i<count;i++){const x=sample(i)*slope+icept;values[i]=x;if(x<min)min=x;if(x>max)max=x;}
      let c=N(d,0x00281050,null),w=N(d,0x00281051,null),lo,span;
      if(c!==null&&w!==null&&w>1){lo=c-0.5-(w-1)/2;span=w-1;}else{lo=min;span=max-min||1;}
      const invert=photo==='MONOCHROME1';
      for(let i=0;i<count;i++){let g=Math.max(0,Math.min(255,Math.round((values[i]-lo)/span*255)));if(invert)g=255-g;out[i*4]=out[i*4+1]=out[i*4+2]=g;}
    }else throw Error('This DICOM color layout is not supported yet.');
    ctx.putImageData(img,0,0);return canvas;
  }
  const NAMES={0x00080016:'SOPClassUID',0x00080020:'StudyDate',0x00080030:'StudyTime',0x00080060:'Modality',0x00080070:'Manufacturer',0x00080080:'InstitutionName',0x00080090:'ReferringPhysicianName',0x00081030:'StudyDescription',0x0008103e:'SeriesDescription',0x00081090:'ManufacturerModelName',0x00100010:'PatientName',0x00100020:'PatientID',0x00100030:'PatientBirthDate',0x00100040:'PatientSex',0x00101010:'PatientAge',0x00180015:'BodyPartExamined',0x00180050:'SliceThickness',0x00180060:'KVP',0x0020000d:'StudyInstanceUID',0x0020000e:'SeriesInstanceUID',0x00200011:'SeriesNumber',0x00200013:'InstanceNumber',0x00280004:'PhotometricInterpretation',0x00280008:'NumberOfFrames',0x00280030:'PixelSpacing',0x00281050:'WindowCenter',0x00281051:'WindowWidth'};
  window.ConvertDicom=async function(file,target){
    if(file.size>200*1024*1024)throw Error('DICOM files are limited to 200 MB.');
    const d=parse(new Uint8Array(await file.arrayBuffer()));
    if(!d.tags.has(0x00280010)&&!d.tags.has(0x00080016)&&!d.tags.has(0x00080060))throw Error('This is not a DICOM file.');
    if(target==='json'){
      const o={TransferSyntaxUID:d.ts};
      const utf=S(d,0x00080005)==='ISO_IR 192';
      for(const [tag,name] of Object.entries(NAMES)){const e=d.tags.get(+tag);if(e&&e.data.length)o[name]=utf?new TextDecoder().decode(e.data).replace(/[\0 ]+$/,''):S(d,+tag);}
      for(const [tag,name] of [[0x00280010,'Rows'],[0x00280011,'Columns'],[0x00280100,'BitsAllocated'],[0x00280101,'BitsStored'],[0x00280002,'SamplesPerPixel']])if(d.tags.has(tag))o[name]=US(d,tag);
      return new Blob([JSON.stringify(o,null,2)+'\n'],{type:'application/json'});
    }
    const canvas=await canvasFrom(d),type=target==='jpg'?'image/jpeg':'image/png';
    return new Promise((ok,no)=>canvas.toBlob(b=>b?ok(b):no(Error('The picture could not be saved.')),type,0.95));
  };
})();
