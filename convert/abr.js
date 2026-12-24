// Photoshop brush sets (.abr, Photoshop 7 and later): every image brush tip to a transparent PNG, in a ZIP
(function(){
  const bad=m=>{throw Error(m||'This brush file is damaged or cut off.');};
  const id=(b,o)=>String.fromCharCode(b[o],b[o+1],b[o+2],b[o+3]);
  function png(w,h,alpha){
    const c=document.createElement('canvas');c.width=w;c.height=h;
    const g=c.getContext('2d'),img=g.createImageData(w,h);
    for(let i=0;i<alpha.length;i++)img.data[i*4+3]=alpha[i];   // black paint, coverage as transparency
    g.putImageData(img,0,0);
    return new Promise((res,rej)=>c.toBlob(x=>x?res(x):rej(Error('Could not write a PNG.')),'image/png'));
  }
  function sample(b,d,p,end,minor){
    p+=1+b[p];                       // brush id
    p+=minor===1?10:264;
    if(p+19>end)bad();
    const top=d.getInt32(p),left=d.getInt32(p+4),h=d.getInt32(p+8)-top,w=d.getInt32(p+12)-left,depth=d.getUint16(p+16),pack=b[p+18];p+=19;
    if(w<1||h<1||w>10000||h>10000||w*h>40000000||(depth!==8&&depth!==16)||pack>1)bad('This brush set has a tip in a form this page cannot read.');
    const row=w*(depth/8),raw=new Uint8Array(row*h);
    if(!pack){if(p+raw.length>end)bad();raw.set(b.subarray(p,p+raw.length));}
    else{
      if(p+h*2>end)bad();
      let s=p+h*2,o=0;
      for(let y=0;y<h;y++){
        const stop=s+d.getUint16(p+y*2),rowEnd=o+row;
        if(stop>end)bad();
        while(s<stop&&o<rowEnd){
          const n=b[s++];
          if(n<128){const c=n+1;if(s+c>stop||o+c>rowEnd)bad();raw.set(b.subarray(s,s+c),o);s+=c;o+=c;}
          else if(n>128){const c=257-n;if(s>=stop||o+c>rowEnd)bad();raw.fill(b[s++],o,o+c);o+=c;}
        }
        if(o!==rowEnd)bad();
        s=stop;
      }
    }
    if(depth===8)return {w,h,alpha:raw};
    const v=new DataView(raw.buffer),alpha=new Uint8Array(w*h);
    let max=0;for(let i=0;i<w*h;i++)max=Math.max(max,v.getUint16(i*2));
    const scale=max>32768?255/65535:255/32768;
    for(let i=0;i<w*h;i++)alpha[i]=Math.round(v.getUint16(i*2)*scale);
    return {w,h,alpha};
  }
  window.ConvertAbr=async function(file){
    if(file.size>128*1024*1024)bad('This brush file is too large to read here.');
    const b=new Uint8Array(await file.arrayBuffer()),d=new DataView(b.buffer);
    if(b.length<4)bad('This is not a Photoshop brush file.');
    const version=d.getUint16(0),minor=d.getUint16(2);
    if(version===1||version===2)bad('This brush file is from Photoshop 6 or earlier, which this page does not read.');
    if(![6,7,9,10].includes(version)||(minor!==1&&minor!==2))bad('This is not a Photoshop brush file.');
    const zip=new window.JSZip();let n=0,total=0;
    for(let p=4;p+12<=b.length;){
      if(id(b,p)!=='8BIM')bad();
      const type=id(b,p+4),size=d.getUint32(p+8),end=p+12+size;
      if(end>b.length)bad();
      if(type==='samp'){
        for(let q=p+12;q+4<=end;){
          const len=d.getUint32(q),next=q+4+Math.ceil(len/4)*4;
          if(!len||q+4+len>end)bad();
          const s=sample(b,d,q+4,q+4+len,minor);
          total+=s.w*s.h;
          if(n>=2000||total>150000000)bad('This brush set is too large to unpack here.');
          zip.file('brush-'+String(++n).padStart(3,'0')+'-'+s.w+'x'+s.h+'.png',await png(s.w,s.h,s.alpha));
          q=next;
        }
      }
      p=end+((4-end%4)%4);
    }
    if(!n)bad('This brush set has no image tips (only round brushes defined by settings), so there are no pictures to export.');
    return zip.generateAsync({type:'blob'});
  };
})();
