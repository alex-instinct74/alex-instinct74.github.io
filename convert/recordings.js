// NITF imagery (.ntf .nitf) to a picture, and MNE/Neuromag FIF raw recordings (.fif) to CSV,
// read on this device.
(function(){
  const bad=m=>{throw Error(m||'This is not a readable file of this type.');};
  function nitf(b){
    const str=(o,n)=>{if(o+n>b.length)bad('This file ends early.');return new TextDecoder('latin1').decode(b.subarray(o,o+n));};
    const num=(o,n)=>{const v=Number(str(o,n));if(!Number.isFinite(v))bad('The NITF header cannot be read.');return v;};
    const magic=str(0,9);if(magic!=='NITF02.10'&&magic!=='NSIF01.00')bad(magic.startsWith('NITF')?'Only NITF 2.1 files are supported.':'This is not a NITF image.');
    const headLen=num(354,6),images=num(360,3);if(!images)bad('This NITF file holds no image.');
    const subLen=num(363,6);let p=headLen;
    p+=333;const h=num(p,8),w=num(p+8,8),pv=str(p+16,3).trim(),irep=str(p+19,8).trim(),icords=str(p+38,1);p+=39;
    if(!(w>0&&h>0)||w*h>4e7)bad('This picture is empty or too large to read here.');
    if(icords!==' ')p+=60;
    const comments=num(p,1);p+=1+comments*80;
    const ic=str(p,2);p+=2;if(ic!=='NC')bad('This NITF image is compressed or masked, which is not supported.');
    let bands=num(p,1);p+=1;if(!bands){bands=num(p,5);p+=5;}
    for(let i=0;i<bands;i++){const luts=num(p+12,1);p+=13;if(luts){const n=num(p,5);p+=5+luts*n;}}
    const mode=str(p+1,1),across=num(p+2,4),down=num(p+6,4),bw=num(p+10,4)||w,bh=num(p+14,4)||h,bits=num(p+18,2);
    if(![8,16,32,64].includes(bits)||(pv!=='INT'&&pv!=='SI'&&pv!=='R'))bad('This NITF sample type is not supported.');
    const size=bits/8,start=headLen+subLen,block=bw*bh,total=across*down*block*bands*size;
    if(across*bw<w||down*bh<h||start+total>b.length)bad('This file ends before the whole picture.');
    const v=new DataView(b.buffer,b.byteOffset,b.length);
    const read=o=>pv==='R'?(bits===32?v.getFloat32(o):v.getFloat64(o)):pv==='SI'?(bits===8?v.getInt8(o):bits===16?v.getInt16(o):v.getInt32(o)):(bits===8?b[o]:bits===16?v.getUint16(o):v.getUint32(o));
    const sample=(x,y,band)=>{
      const bx=Math.floor(x/bw),by=Math.floor(y/bh),n=by*across+bx,i=(y%bh)*bw+(x%bw);
      const at=mode==='S'?band*across*down*block+n*block+i:mode==='P'?n*block*bands+i*bands+band:mode==='R'?n*block*bands+(y%bh)*bands*bw+band*bw+(x%bw):n*block*bands+band*block+i;
      return read(start+at*size);
    };
    const use=bands>=3&&irep!=='MONO'?[0,1,2]:[0];
    let lo=0,hi=255;
    if(!(bits===8&&pv==='INT')){lo=Infinity;hi=-Infinity;for(let y=0;y<h;y++)for(let x=0;x<w;x++)for(const k of use){const s=sample(x,y,k);if(Number.isFinite(s)){if(s<lo)lo=s;if(s>hi)hi=s;}}}
    const c=document.createElement('canvas');c.width=w;c.height=h;const g=c.getContext('2d'),d=g.createImageData(w,h);
    for(let y=0;y<h;y++)for(let x=0;x<w;x++){const o=(y*w+x)*4;for(let k=0;k<3;k++){const s=sample(x,y,use[k]??use[0]);d.data[o+k]=Math.round((s-lo)*255/(hi-lo||1));}d.data[o+3]=255;}
    g.putImageData(d,0,0);
    return new Promise((ok,no)=>c.toBlob(x=>x?ok(x):no(Error('Could not make the PNG.')),'image/png'));
  }
  function fif(b){
    const v=new DataView(b.buffer,b.byteOffset,b.length);
    if(b.length<36||v.getInt32(0)!==100)bad('This is not a FIF recording.');
    const stack=[],channels=[],buffers=[];let p=0,sfreq=0,nchan=0,first=0,skipped=false,evoked=false;
    const seen=new Set();
    while(p+16<=b.length){
      if(seen.has(p))break;seen.add(p);
      const kind=v.getInt32(p),type=v.getInt32(p+4),size=v.getInt32(p+8),next=v.getInt32(p+12),at=p+16;
      if(size<0||at+size>b.length)bad('This recording is cut off.');
      const block=stack[stack.length-1];
      if(kind===104){const id=v.getInt32(at);stack.push(id);if(id===104)evoked=true;}
      else if(kind===105)stack.pop();
      else if(kind===200&&block===101)nchan=v.getInt32(at);
      else if(kind===201&&block===101)sfreq=v.getFloat32(at);
      else if(kind===203&&block===101&&size>=96){
        // name is the last 16 bytes of the 96-byte channel record
        let name='';for(let i=at+80;i<at+96&&b[i];i++)name+=String.fromCharCode(b[i]);
        channels.push({name,scale:v.getFloat32(at+12)*v.getFloat32(at+16),unit:v.getInt32(at+72)});
      }else if(block===102||block===112){
        if(kind===300)buffers.push({at,size,type});
        else if(kind===208)first=v.getInt32(at);
        else if(kind===301)skipped=true;
      }
      if(next<0)break;p=next>0?next:at+size;
    }
    if(!buffers.length)bad(evoked?'This file holds averaged (evoked) data, which is not supported yet.':'This file holds no continuous recording.');
    if(skipped)bad('This recording has gaps, which are not supported yet.');
    if(!sfreq||!nchan||channels.length!==nchan)bad('The channel list in this recording cannot be read.');
    const width={2:2,3:4,4:4,5:8,16:2}[buffers[0].type];if(!width)bad('This recording uses a sample type that is not supported.');
    const samples=buffers.reduce((n,x)=>n+x.size/width/nchan,0);
    if(!Number.isInteger(samples))bad('This recording is damaged.');
    if(samples*nchan>4e6)bad('This recording is too long to turn into a CSV table here.');
    const volt={107:'V',112:'T',201:'T/m'};
    const q=s=>{if(/^[=+\-@\t\r]/.test(s))s="'"+s;return /[",\n\r]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s;};
    const rows=['time_s,'+channels.map(c=>q(c.name+(volt[c.unit]?' ('+volt[c.unit]+')':''))).join(',')];
    let n=0;
    for(const x of buffers){
      const read=x.type===4?o=>v.getFloat32(o):x.type===5?o=>v.getFloat64(o):x.type===3?o=>v.getInt32(o):o=>v.getInt16(o);
      for(let o=x.at;o<x.at+x.size;o+=width*nchan,n++){
        const row=[Number(((first+n)/sfreq).toFixed(6))];
        for(let k=0;k<nchan;k++){const val=read(o+k*width)*channels[k].scale;row.push(Number(val.toPrecision(7)));}
        rows.push(row.join(','));
      }
    }
    return new Blob([rows.join('\r\n')+'\r\n'],{type:'text/csv'});
  }
  window.ConvertRecording=async function(file){
    if(file.size>80*1024*1024)bad('This file is too large to read here.');
    const b=new Uint8Array(await file.arrayBuffer());
    return file.name.toLowerCase().endsWith('.fif')?fif(b):nitf(b);
  };
})();
