// High-speed AFM movies (.asd) to PNG frames or JSON
(function(){
  const bad=m=>{throw Error(m||'This is not a high-speed AFM .asd movie. Word AutoRecover .asd files are not supported.');};
  const RANGE={1:[1,false],2:[2.5,false],3:[9.99,false],4:[5,false],65536:[1,true],131072:[2.5,true],262144:[5,true]};
  const LABEL={TP:['height','nm'],ER:['error','nm'],PH:['phase','deg']};
  function read(buf){
    const v=new DataView(buf),u=new Uint8Array(buf);
    if(u.length<165)bad();
    const version=v.getInt32(0,true);if(![0,1,2].includes(version))bad();
    const i32=p=>v.getInt32(p,true),f32=p=>v.getFloat32(p,true),i16=p=>v.getInt16(p,true);
    const chars=(p,n)=>String.fromCharCode(...u.subarray(p,p+n)).replace(/\0/g,'');
    let h;
    if(version===0){
      // version 0 frames start after the user name and comment, which the stored header length leaves out
      const user=i32(16),s=105+Math.max(0,Math.min(user,u.length-117)),comment=i32(20)+i32(24);
      h={channel1:chars(4,2),channel2:chars(6,2),header:s+12+Math.max(0,comment),frameHeader:i32(12),width:i16(28),height:i16(30),x_nm:i16(32),y_nm:i16(34),frame_time_ms:f32(36),zExt:f32(40),zGain:f32(44),range:v.getUint32(48,true),bits:i32(52),frames:i32(95),sens:f32(s),phase:f32(s+4)};
    }else{
      h={header:i32(4),frameHeader:i32(8),channel1:chars(24,4),channel2:chars(28,4),frames:i32(36),width:i32(48),height:i32(52),x_nm:i32(56),y_nm:i32(60),
        recorded:[i32(69),i32(73),i32(77),i32(81),i32(85),i32(89)],frame_time_ms:f32(101),sens:f32(105),phase:f32(109),range:v.getUint32(133,true),bits:i32(137),zExt:f32(157),zGain:f32(161)};
    }
    if(!(h.width>0&&h.height>0&&h.width<=4096&&h.height<=4096&&h.frames>0&&h.header>0&&h.frameHeader>=0&&h.header<u.length)||!LABEL[h.channel1])bad();
    const range=RANGE[h.range];if(!range||!(h.bits>=8&&h.bits<=16))bad('This movie uses a converter range that is not supported here.');
    const pixels=h.width*h.height,step=h.frameHeader+pixels*2,levels=2**h.bits;
    const present=Math.floor((u.length-h.header)/step);
    const names=[h.channel1];if(LABEL[h.channel2]&&present>=h.frames*2)names.push(h.channel2);
    const count=Math.min(h.frames,present);if(count<1)bad('This movie is cut off before its first frame.');
    if(count*names.length>2000||count*names.length*pixels>40e6)bad('This movie is too long to convert here.');
    const channels=names.map((code,c)=>{
      const scale=code==='TP'?h.zGain*h.zExt:code==='ER'?-h.sens:-h.phase,[span,bipolar]=range;
      const frames=[];
      for(let f=0;f<count;f++){
        const at=h.header+(c*h.frames+f)*step+h.frameHeader,values=new Float64Array(pixels);
        for(let i=0;i<pixels;i++){const level=i16(at+i*2);values[i]=bipolar?(span-2*level*span/levels)*scale:level*(-span/levels)*scale;}
        frames.push(values);
      }
      return {code,name:LABEL[code][0],unit:LABEL[code][1],frames};
    });
    return {info:{format_version:version,width:h.width,height:h.height,x_size_nm:h.x_nm,y_size_nm:h.y_nm,frame_time_ms:+h.frame_time_ms.toPrecision(7),frames:count,frames_declared:h.frames,recorded:h.recorded},channels};
  }
  function png(width,height,values,lo,hi){
    const c=document.createElement('canvas');c.width=width;c.height=height;const g=c.getContext('2d'),img=g.createImageData(width,height);
    for(let i=0;i<values.length;i++){const s=hi>lo?Math.round((values[i]-lo)/(hi-lo)*255):0;img.data[i*4]=img.data[i*4+1]=img.data[i*4+2]=s;img.data[i*4+3]=255;}
    g.putImageData(img,0,0);
    return new Promise((ok,no)=>c.toBlob(b=>b?ok(b):no(Error('This frame is too large to draw here.')),'image/png'));
  }
  window.ConvertAsd=async function(file,target){
    if(file.size>200*1024*1024)bad('This file is too large to convert here.');
    let d;try{d=read(await file.arrayBuffer());}catch(e){if(e instanceof RangeError)bad('This movie is cut off or damaged.');throw e;}
    const {info,channels}=d;
    if(target==='json'){
      const parts=[JSON.stringify(info).slice(0,-1),',"channels":['];
      channels.forEach((c,i)=>{parts.push((i?',':'')+JSON.stringify({name:c.name,unit:c.unit}).slice(0,-1)+',"frames":[');c.frames.forEach((f,k)=>parts.push((k?',':'')+'['+Array.from(f,x=>+x.toFixed(5)).join(',')+']'));parts.push(']}');});
      parts.push(']}\n');
      return new Blob(parts,{type:'application/json'});
    }
    const out=[],base=file.name.replace(/\.[^.]+$/,'');
    for(const c of channels){
      // each frame gets its own contrast range so height drift does not wash out the movie
      for(let k=0;k<c.frames.length;k++){
        let lo=Infinity,hi=-Infinity;for(const x of c.frames[k]){if(x<lo)lo=x;if(x>hi)hi=x;}
        out.push({name:base+'-'+c.name+'-'+String(k+1).padStart(4,'0')+'.png',blob:await png(info.width,info.height,c.frames[k],lo,hi)});
      }
    }
    return {multi:out};
  };
})();
