// Sampled-sound files to WAV: QOA, IFF 16SV, IFF MAUD, Atari AVR, Turtle Beach SampleVision .smp
(function(){
  const bad=m=>{throw Error(m||'This sound file is damaged or cut off.');};
  const id=(b,o,n)=>String.fromCharCode(...b.subarray(o,o+n));
  const clamp=v=>v<-32768?-32768:v>32767?32767:v;
  function qoa(b){
    const v=new DataView(b.buffer,b.byteOffset,b.byteLength);
    if(b.length<16||id(b,0,4)!=='qoaf')bad('This is not a QOA (Quite OK Audio) file.');
    const total=v.getUint32(4),ch=b[8],rate=v.getUint32(8)&0xffffff;
    if(!ch||ch>8||!rate)bad();
    if(!total||total*ch>1<<26)bad('This QOA file is empty, streaming-style or too long to convert here.');
    const out=new Int16Array(total*ch),STEP=[.75,-.75,2.5,-2.5,4.5,-4.5,7,-7];
    const DQ=Array.from({length:16},(_,s)=>{const f=Math.round(Math.pow(s+1,2.75));return STEP.map(q=>Math.sign(q)*Math.round(Math.abs(f*q)));});
    let p=8,done=0;
    while(done<total){
      if(p+8+ch*16>b.length)bad();
      const n=v.getUint16(p+4),size=v.getUint16(p+6);
      if(b[p]!==ch||(v.getUint32(p)&0xffffff)!==rate||!n||n>5120||done+n>total||p+size>b.length||size<8+ch*16+Math.ceil(n/20)*ch*8)bad();
      let q=p+8;const hist=[],w=[];
      for(let c=0;c<ch;c++){hist.push([0,2,4,6].map(i=>v.getInt16(q+i)));w.push([8,10,12,14].map(i=>v.getInt16(q+i)));q+=16;}
      for(let s=0;s<n;s+=20)for(let c=0;c<ch;c++){
        const hi=v.getUint32(q),lo=v.getUint32(q+4);q+=8;
        const t=DQ[hi>>>28],h=hist[c],g=w[c];
        for(let i=0;i<20&&s+i<n;i++){
          const at=57-i*3,r=at>=32?hi>>>(at-32)&7:at>29?((hi<<(32-at))|(lo>>>at))&7:lo>>>at&7;
          const d=t[r],x=clamp((h[0]*g[0]+h[1]*g[1]+h[2]*g[2]+h[3]*g[3]>>13)+d),delta=d>>4;
          for(let k=0;k<4;k++)g[k]+=h[k]<0?-delta:delta;
          h[0]=h[1];h[1]=h[2];h[2]=h[3];h[3]=x;
          out[(done+s+i)*ch+c]=x;
        }
      }
      done+=n;p+=size;
    }
    return {ch,rate,bits:16,pcm:out};
  }
  function chunks(b,type){
    const v=new DataView(b.buffer,b.byteOffset,b.byteLength);
    if(b.length<12||id(b,0,4)!=='FORM'||id(b,8,4)!==type)bad('This is not an IFF '+type+' sound.');
    const m={};
    for(let q=12;q+8<=b.length;){const n=v.getUint32(q+4);m[id(b,q,4)]=b.subarray(q+8,q+8+n);q+=8+n+(n&1);}
    return m;
  }
  const view=d=>new DataView(d.buffer,d.byteOffset,d.byteLength);
  // big- or little-endian source samples into interleaved WAV samples
  function pcm(d,bits,signed,little,frames,ch,planar){
    const total=frames*ch,out=bits===16?new Int16Array(total):new Uint8Array(total),v=view(d);
    for(let f=0;f<frames;f++)for(let c=0;c<ch;c++){
      const i=planar?c*frames+f:f*ch+c;
      if(bits===16){const x=v.getUint16(i*2,little);out[f*ch+c]=signed?x:x^0x8000;}
      else out[f*ch+c]=signed?d[i]^0x80:d[i];
    }
    return out;
  }
  function sv16(b){
    const m=chunks(b,'16SV'),h=m.VHDR,d=m.BODY;if(!h||h.length<20||!d)bad();
    const rate=view(h).getUint16(12);
    if(h[15]!==0)bad('Compressed 16SV sounds are not supported.');
    if(h[14]>1)bad('16SV instruments with several octaves are not supported.');
    const ch=m.CHAN&&m.CHAN.length>=4&&view(m.CHAN).getUint32(0)===6?2:1,frames=Math.floor(d.length/2/ch);
    return {ch,rate,bits:16,pcm:pcm(d,16,true,false,frames,ch,true)};
  }
  function maud(b){
    const m=chunks(b,'MAUD'),h=m.MHDR,d=m.MDAT;if(!h||h.length<20||!d)bad();
    const v=view(h),bits=v.getUint16(4),rate=Math.round(v.getUint32(8)/(v.getUint16(12)||1)),ch=v.getUint16(16),comp=v.getUint16(18);
    if(comp!==0||(bits!==8&&bits!==16)||(ch!==1&&ch!==2))bad('Only uncompressed 8 or 16-bit mono or stereo MAUD sounds are supported.');
    const frames=Math.floor(d.length/(bits/8)/ch);
    return {ch,rate,bits,pcm:pcm(d,bits,bits===16,false,frames,ch)};
  }
  function avr(b){
    if(b.length<128||id(b,0,4)!=='2BIT')bad('This is not an Atari AVR (Audio Visual Research) sound.');
    const v=view(b),ch=v.getUint16(12)?2:1,bits=v.getUint16(14),signed=v.getUint16(16)!==0,rate=v.getUint32(22)&0xffffff;
    if(bits!==8&&bits!==16)bad('Only 8 and 16-bit AVR sounds are supported.');
    const d=b.subarray(128),frames=Math.floor(d.length/(bits/8)/ch);
    return {ch,rate,bits,pcm:pcm(d,bits,signed,false,frames,ch)};
  }
  function smp(b){
    if(b.length<116||id(b,0,18)!=='SOUND SAMPLE DATA ')bad('This is not a SampleVision sample. Other .smp files are different formats.');
    const v=view(b),n=v.getUint32(112,true),end=116+n*2,at=end+2+8*11+8*14+1;
    if(at+4>b.length)bad();
    return {ch:1,rate:v.getUint32(at,true),bits:16,pcm:pcm(b.subarray(116,end),16,true,true,n,1)};
  }
  const KIND={qoa,'16sv':sv16,maud,avr,smp};
  window.ConvertOldSample=async(file,ext)=>{
    if(file.size>64<<20)bad('These sounds are limited to 64 MB.');
    const r=KIND[ext](new Uint8Array(await file.arrayBuffer()));
    if(!r.pcm.length)bad('There is no sound in this file.');
    if(!(r.rate>=1000&&r.rate<=384000))bad();
    const size=r.pcm.length*(r.bits/8),h=new DataView(new ArrayBuffer(44));
    const tag=(o,s)=>{for(let i=0;i<4;i++)h.setUint8(o+i,s.charCodeAt(i));};
    tag(0,'RIFF');h.setUint32(4,36+size+(size&1),true);tag(8,'WAVE');tag(12,'fmt ');h.setUint32(16,16,true);
    h.setUint16(20,1,true);h.setUint16(22,r.ch,true);h.setUint32(24,r.rate,true);h.setUint32(28,r.rate*r.ch*r.bits/8,true);
    h.setUint16(32,r.ch*r.bits/8,true);h.setUint16(34,r.bits,true);tag(36,'data');h.setUint32(40,size,true);
    return new Blob([h,r.pcm,new Uint8Array(size&1)],{type:'audio/wav'});
  };
})();
