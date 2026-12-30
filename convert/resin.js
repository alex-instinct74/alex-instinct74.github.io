// Resin 3D printer slice files: Photon/ChiTuBox (.photon, .cbddlp, .ctb) and Prusa SL1
// (.sl1, .sl1s), Elegoo .goo, and Ultimaker .ufp packages. The saved preview picture and the print settings, read on this device.
(function(){
  const bad=m=>{throw Error(m||'This is not a readable resin print file.');};
  // ChiTuBox preview: 15-bit colour words, bit 5 marks that a repeat count follows
  function preview(b,d,at){
    if(!at||at+16>b.length)bad('This file has no saved preview picture.');
    const w=d.getUint32(at,true),h=d.getUint32(at+4,true),start=d.getUint32(at+8,true),len=d.getUint32(at+12,true);
    if(!w||!h||w>2000||h>2000||start+len>b.length||len%2)bad('The saved preview in this file is damaged.');
    const canvas=document.createElement('canvas');canvas.width=w;canvas.height=h;
    const g=canvas.getContext('2d'),img=g.createImageData(w,h),px=img.data;
    let out=0;
    for(let p=start;p+2<=start+len&&out<w*h;){
      const dot=d.getUint16(p,true);p+=2;let n=1;
      if(dot&32){if(p+2>start+len)bad('The saved preview in this file is damaged.');n+=d.getUint16(p,true)&4095;p+=2;}
      for(;n&&out<w*h;n--,out++){px[out*4]=(dot>>11&31)<<3;px[out*4+1]=(dot>>6&31)<<3;px[out*4+2]=(dot&31)<<3;px[out*4+3]=255;}
    }
    if(out<w*h)bad('The saved preview in this file is damaged.');
    g.putImageData(img,0,0);
    return new Promise((ok,no)=>canvas.toBlob(v=>v?ok(v):no(Error('Could not draw the preview.')),'image/png'));
  }
  const json=o=>new Blob([JSON.stringify(o,null,2)+'\n'],{type:'application/json'});
  async function chitu(b,target){
    if(b.length<112)bad();
    const d=new DataView(b.buffer,b.byteOffset,b.byteLength),u=o=>d.getUint32(o,true),f=o=>+d.getFloat32(o,true).toFixed(4);
    const magic=u(0);
    if(magic===0x12fd0106)bad('This is an encrypted CTB file from a newer ChiTuBox, which is not supported.');
    if(magic!==0x12fd0019&&magic!==0x12fd0086)bad('This is not a Photon, CBDDLP or CTB slice file, or it is a newer variant.');
    if(target==='png'){
      // the large preview, or the small one when that is all there is
      return preview(b,d,u(0x3c)||u(0x48));
    }
    return json({format:magic===0x12fd0086?'CTB':'Photon / CBDDLP',version:u(4),build_volume_mm:[f(8),f(12),f(16)],resolution_px:[u(0x34),u(0x38)],
      model_height_mm:f(0x1c),layer_height_mm:f(0x20),layers:u(0x44),exposure_s:f(0x24),bottom_exposure_s:f(0x28),light_off_s:f(0x2c),bottom_layers:u(0x30),
      print_time_s:u(0x4c),light_pwm:u(4)>1?d.getUint16(0x60,true):undefined,bottom_light_pwm:u(4)>1?d.getUint16(0x62,true):undefined});
  }
  async function prusa(b,target){
    let zip;try{zip=await window.JSZip.loadAsync(b);}catch(e){bad('This SL1 file is not a readable ZIP package.');}
    const files=Object.values(zip.files).filter(f=>!f.dir),config=files.find(f=>f.name==='config.ini');
    if(!config)bad('This package has no config.ini, so it is not an SL1 print file.');
    const layers=files.filter(f=>!f.name.includes('/')&&/\.png$/i.test(f.name)).sort((a,c)=>a.name<c.name?-1:1);
    if(target==='png'){
      const thumbs=files.filter(f=>/^thumbnail\/.*\.png$/i.test(f.name)).map(f=>({f,area:(/(\d+)x(\d+)/.exec(f.name)||[0,0,0]).slice(1).reduce((a,c)=>a*c,1)})).sort((a,c)=>c.area-a.area);
      // files sliced without a thumbnail show their middle layer instead
      const pick=thumbs.length?thumbs[0].f:layers[layers.length>>1];
      if(!pick)bad('This file has no preview or layer pictures.');
      const bytes=await pick.async('uint8array');if(bytes.length>30*1024*1024||bytes[1]!==80)bad('The picture in this file is damaged.');
      return new Blob([bytes],{type:'image/png'});
    }
    const settings={};
    for(const name of ['config.ini','prusaslicer.ini']){
      const f=zip.file(name);if(!f)continue;
      const text=await f.async('string');if(text.length>2e6)bad('The settings in this file are too large.');
      settings[name]=Object.fromEntries(text.split(/\r?\n/).map(l=>/^\s*([^#;=]+?)\s*=\s*(.*?)\s*$/.exec(l)).filter(Boolean).map(m=>[m[1],m[2]]));
    }
    return json({format:'Prusa SL1',layer_images:layers.length,settings});
  }
  // Elegoo .goo: fixed header with two 16-bit colour previews, big-endian
  async function goo(b,target){
    const d=new DataView(b.buffer,b.byteOffset,b.byteLength),small=0xc2,big=small+116*116*2+2,end=big+290*290*2+2,info=end;
    const text=(o,n)=>new TextDecoder().decode(b.subarray(o,o+n)).replace(/\0[\s\S]*$/,'');
    if(b.length<info+71||text(0,1)!=='V'||b[4]!==7||b[8]!==68||b[9]!==76||b[10]!==80)bad('This is not an Elegoo .goo slice file.');
    if(target==='png'){
      const canvas=document.createElement('canvas');canvas.width=canvas.height=290;
      const g=canvas.getContext('2d'),img=g.createImageData(290,290),px=img.data;
      for(let i=0;i<290*290;i++){const c=d.getUint16(big+i*2);px[i*4]=(c>>11)*255/31;px[i*4+1]=(c>>5&63)*255/63;px[i*4+2]=(c&31)*255/31;px[i*4+3]=255;}
      g.putImageData(img,0,0);
      return new Promise((ok,no)=>canvas.toBlob(v=>v?ok(v):no(Error('Could not draw the preview.')),'image/png'));
    }
    const f=o=>+d.getFloat32(info+o).toFixed(4);
    return json({format:'Elegoo GOO',version:text(0,4),software:(text(12,32)+' '+text(44,24)).trim(),created:text(68,24),printer:text(92,32),profile:text(156,32),
      layers:d.getUint32(info),resolution_px:[d.getUint16(info+4),d.getUint16(info+6)],build_volume_mm:[f(10),f(14),f(18)],
      layer_height_mm:f(22),exposure_s:f(26),light_off_s:f(31),bottom_exposure_s:f(59),bottom_layers:d.getUint32(info+63)});
  }
  // Ultimaker Format Package: a ZIP holding the G-code and a picture of the print
  async function ufp(b){
    let zip;try{zip=await window.JSZip.loadAsync(b);}catch(e){bad('This UFP file is not a readable ZIP package.');}
    const f=Object.values(zip.files).find(x=>/^\/?Metadata\/thumbnail\.png$/i.test(x.name));
    if(!f)bad('This package has no saved picture. Unpack it to get the G-code.');
    const bytes=await f.async('uint8array');if(bytes.length>30*1024*1024||bytes[1]!==80)bad('The picture in this file is damaged.');
    return new Blob([bytes],{type:'image/png'});
  }
  window.ConvertResin=async function(file,target){
    if(file.size>400*1024*1024)bad('This file is too large to read here.');
    const b=new Uint8Array(await file.arrayBuffer());
    if(/\.goo$/i.test(file.name))return goo(b,target);
    if(/\.ufp$/i.test(file.name))return ufp(b);
    return /\.sl1s?$/i.test(file.name)?prusa(b,target):chitu(b,target);
  };
})();
