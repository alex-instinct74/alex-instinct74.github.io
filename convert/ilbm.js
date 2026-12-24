// Amiga / DeluxePaint pictures (IFF ILBM and PBM: .iff, .ilbm, .lbm) to PNG on this device
(function(){
  const bad=m=>{throw Error(m||'This IFF picture is damaged or cut off.');};
  const id=(b,o)=>String.fromCharCode(b[o],b[o+1],b[o+2],b[o+3]);
  function unpack(src,need){
    const out=new Uint8Array(need);let i=0,o=0;
    while(o<need){
      if(i>=src.length)bad();
      const n=src[i++];
      if(n<128){const c=n+1;if(i+c>src.length||o+c>need)bad();out.set(src.subarray(i,i+c),o);i+=c;o+=c;}
      else if(n>128){const c=257-n;if(i>=src.length||o+c>need)bad();out.fill(src[i++],o,o+c);o+=c;}
    }
    return out;
  }
  window.ConvertIlbm=async function(file){
    if(file.size>64*1024*1024)bad('This picture file is too large.');
    const b=new Uint8Array(await file.arrayBuffer()),d=new DataView(b.buffer);
    if(b.length<12||id(b,0)!=='FORM')bad('This is not an Amiga IFF picture.');
    const type=id(b,8);
    if(type!=='ILBM'&&type!=='PBM ')bad(type==='ANIM'?'IFF animations are not supported, only still pictures.':type==='8SVX'?'This IFF file is a sound. Rename it to .8svx to convert it.':'This IFF file is not an ILBM or PBM picture.');
    let h=null,map=null,mode=0,body=null;
    for(let p=12;p+8<=b.length&&!body;){
      const name=id(b,p),len=d.getUint32(p+4),s=p+8;
      if(s+len>b.length)bad();
      if(name==='BMHD'&&len>=20)h={w:d.getUint16(s),h:d.getUint16(s+2),planes:b[s+8],mask:b[s+9],pack:b[s+10]};
      else if(name==='CMAP')map=b.subarray(s,s+len);
      else if(name==='CAMG'&&len>=4)mode=d.getUint32(s);
      else if(name==='BODY')body=b.subarray(s,s+len);
      p=s+len+(len&1);
    }
    if(!h||!body)bad();
    const {w,planes}=h,H=h.h,pbm=type==='PBM ';
    if(!w||!H||w*H>30000000||h.pack>1)bad('Unsupported picture size or compression.');
    const ham=!pbm&&(mode&0x800)&&(planes===6||planes===8);
    if(pbm?planes!==8:!(planes>=1&&planes<=8||planes===24||planes===32))bad('Unsupported bit depth: '+planes+' planes.');
    const rowBytes=pbm?w+(w&1):((w+15)>>4)*2,perRow=pbm?1:planes+(h.mask===1?1:0),need=rowBytes*perRow*H;
    const data=h.pack===1?unpack(body,need):body.length>=need?body:bad();
    const colors=map?Math.floor(map.length/3):0;
    const ehb=!pbm&&!ham&&planes===6&&((mode&0x80)||(!mode&&colors===32));
    const pal=i=>{
      if(!colors){const v=Math.round(i*255/((1<<planes)-1));return [v,v,v];}
      if(ehb&&i>=32)return [map[(i-32)*3]>>1,map[(i-32)*3+1]>>1,map[(i-32)*3+2]>>1];
      return i<colors?[map[i*3],map[i*3+1],map[i*3+2]]:[0,0,0];
    };
    const table=planes<=8?Array.from({length:256},(_,i)=>pal(i)):null;
    const c=document.createElement('canvas');c.width=w;c.height=H;
    const g=c.getContext('2d'),img=g.createImageData(w,H),out=img.data;
    for(let y=0;y<H;y++){
      const base=y*rowBytes*perRow;
      let held=ham?pal(0):null;
      for(let x=0;x<w;x++){
        let v=0;
        if(pbm)v=data[base+x];
        else for(let k=0;k<planes;k++)if(data[base+k*rowBytes+(x>>3)]&(128>>(x&7)))v|=(1<<k);
        let rgb,a=255;
        if(planes>=24){rgb=[v&255,(v>>>8)&255,(v>>>16)&255];if(planes===32)a=(v>>>24)&255;}
        else if(ham){
          const bits=planes-2,low=v&((1<<bits)-1),ctl=v>>bits,full=bits===4?low*17:(low<<2)|(low>>4);
          if(ctl===0)held=pal(low).slice();else{held=held.slice();held[ctl===1?2:ctl===2?0:1]=full;}
          rgb=held;
        } else rgb=table[v];
        const q=(y*w+x)*4;out[q]=rgb[0];out[q+1]=rgb[1];out[q+2]=rgb[2];out[q+3]=a;
      }
    }
    g.putImageData(img,0,0);
    return new Promise((res,rej)=>c.toBlob(x=>x?res(x):rej(Error('Could not write the PNG.')),'image/png'));
  };
})();
