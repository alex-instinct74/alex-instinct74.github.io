// Floppy archive dumps (ImageDisk .imd, Teledisk .td0, CopyQM .cqm, Apple DiskCopy 4.2) back to a plain sector .img
(function(){
  const bad=m=>{throw Error(m||'This disk image is damaged or cut off.');};
  const MAX=8<<20;
  // Lay numbered sectors out in cylinder, head, sector order
  function assemble(tracks){
    const keys=[...tracks.keys()].sort((a,b)=>a-b),parts=[];let total=0;
    for(const k of keys){
      const secs=[...tracks.get(k).entries()].sort((a,b)=>a[0]-b[0]);
      for(const [,d] of secs){parts.push(d);total+=d.length;if(total>MAX*4)bad();}
    }
    if(!total)bad('No readable sectors were found in this image.');
    const out=new Uint8Array(total);let at=0;for(const p of parts){out.set(p,at);at+=p.length;}
    return out;
  }
  function imd(b){
    if(String.fromCharCode(...b.subarray(0,4))!=='IMD ')bad('This is not an ImageDisk .imd file.');
    let p=b.indexOf(0x1A);if(p<0)bad();p++;
    const tracks=new Map();
    const need=n=>{if(p+n>b.length)bad();const s=b.subarray(p,p+n);p+=n;return s;};
    while(p<b.length){
      const [mode,cyl,head,n,code]=need(5);
      if(mode>5||(code>6&&code!==255))bad();
      const map=need(n);if(head&0x80)need(n);if(head&0x40)need(n);
      const sizes=code===255?need(n*2):null;
      const key=cyl*2+(head&1),t=tracks.get(key)||new Map();tracks.set(key,t);
      for(let i=0;i<n;i++){
        const size=sizes?sizes[i*2]|sizes[i*2+1]<<8:128<<code,type=need(1)[0];
        if(type>8||size>16384)bad();
        const data=type===0?new Uint8Array(size):type&1?need(size):new Uint8Array(size).fill(need(1)[0]);
        t.set(map[i],data);
      }
    }
    return assemble(tracks);
  }
  // Teledisk "advanced compression": Okumura's LZSS with adaptive Huffman (LZHUF)
  function lzhuf(src){
    const N=4096,F=60,THRESHOLD=2,NC=256-THRESHOLD+F,T=NC*2-1,R=T-1;
    const dcode=new Uint8Array(256),dlen=new Uint8Array(256);
    for(let i=0,code=0,[g,len]=[0,3];g<6;g++,len++){
      const [codes,each]=[[1,32],[3,16],[8,8],[12,4],[24,2],[16,1]][g];
      for(let c=0;c<codes;c++,code++)for(let k=0;k<each;k++,i++){dcode[i]=code;dlen[i]=len;}
    }
    const freq=new Int32Array(T+1),prnt=new Int32Array(T+NC),son=new Int32Array(T);
    for(let i=0;i<NC;i++){freq[i]=1;son[i]=i+T;prnt[i+T]=i;}
    for(let i=0,j=NC;j<=R;i+=2,j++){freq[j]=freq[i]+freq[i+1];son[j]=i;prnt[i]=prnt[i+1]=j;}
    freq[T]=0xffff;prnt[R]=0;
    let pos=0,bits=0,have=0,over=0;
    const bit=()=>{if(!have){if(pos<src.length)bits=src[pos++];else{bits=0;over++;}have=8;}return bits>>--have&1;};
    function rebuild(){
      let j=0;
      for(let i=0;i<T;i++)if(son[i]>=T){freq[j]=(freq[i]+1)>>1;son[j]=son[i];j++;}
      for(let i=0,k=NC;k<T;i+=2,k++){
        const f=freq[i]+freq[i+1];let m=k-1;while(f<freq[m])m--;m++;
        freq.copyWithin(m+1,m,k);freq[m]=f;son.copyWithin(m+1,m,k);son[m]=i;
      }
      for(let i=0;i<T;i++){const k=son[i];prnt[k]=i;if(k<T)prnt[k+1]=i;}
    }
    function update(c){
      if(freq[R]===0x8000)rebuild();
      c=prnt[c+T];
      do{
        const k=++freq[c];let l=c+1;
        if(k>freq[l]){
          while(k>freq[++l]);
          l--;freq[c]=freq[l];freq[l]=k;
          const i=son[c];prnt[i]=l;if(i<T)prnt[i+1]=l;
          const j=son[l];son[l]=i;prnt[j]=c;if(j<T)prnt[j+1]=c;son[c]=j;
          c=l;
        }
      }while((c=prnt[c])!==0);
    }
    const ring=new Uint8Array(N).fill(32),out=[];let r=N-F;
    const put=c=>{out.push(c);ring[r]=c;r=(r+1)&(N-1);};
    while(over<2&&out.length<MAX){
      let c=son[R];while(c<T)c=son[c+bit()];
      c-=T;update(c);
      if(c<256)put(c);
      else{
        let i=0;for(let k=0;k<8;k++)i=i<<1|bit();
        const hi=dcode[i]<<6;for(let k=dlen[i]-2;k>0;k--)i=i<<1|bit();
        const from=(r-(hi|(i&0x3f))-1)&(N-1),len=c-255+THRESHOLD;
        for(let k=0;k<len;k++)put(ring[(from+k)&(N-1)]);
      }
    }
    return new Uint8Array(out);
  }
  function td0(b){
    const sig=String.fromCharCode(b[0],b[1]);
    if(b.length<12||(sig!=='TD'&&sig!=='td'))bad('This is not a Teledisk .td0 file.');
    if(b[2]!==0)bad('This is a later part of a multi-file Teledisk set. Only single-file images are supported.');
    let s=b.subarray(12);
    if(sig==='td'){if(b[4]<20)bad('This file uses the old Teledisk 1.x compression, which is not supported.');s=lzhuf(s);}
    let p=0;const need=n=>{if(p+n>s.length)bad();const x=s.subarray(p,p+n);p+=n;return x;};
    if(b[7]&0x80){const h=need(10);need(h[2]|h[3]<<8);}
    const tracks=new Map();
    for(;;){
      const n=need(1)[0];if(n===255)break;
      const [cyl,head]=need(3);
      const key=cyl*2+(head&1),t=tracks.get(key)||new Map();tracks.set(key,t);
      for(let i=0;i<n;i++){
        const [,,sec,code,flags]=need(6);
        if(code>7&&!(flags&0x30))bad();
        const size=128<<(code&7),data=new Uint8Array(size);
        if(!(flags&0x30)){
          const len=need(2),blk=need(len[0]|len[1]<<8),method=blk[0];let q=1,o=0;
          const lay=pat=>{for(let k=0;k<pat.length&&o<size;k++)data[o++]=pat[k];};
          if(method===0)lay(blk.subarray(1));
          else if(method===1)while(q+4<=blk.length){let c=blk[q]|blk[q+1]<<8;const pat=blk.subarray(q+2,q+4);q+=4;while(c--&&o<size)lay(pat);}
          else if(method===2)while(q+2<=blk.length){const k=blk[q++];
            if(!k){const c=blk[q++];lay(blk.subarray(q,q+c));q+=c;}
            else{let c=blk[q++];const pat=blk.subarray(q,q+k*2);q+=k*2;while(c--)lay(pat);}}
          else bad('This image uses an unknown Teledisk sector encoding.');
          if(o!==size)bad();
        }
        // duplicate and phantom sectors: keep the first real copy
        if(!(flags&0x40)&&!t.has(sec))t.set(sec,data);
      }
    }
    return assemble(tracks);
  }
  function cqm(b){
    if(b.length<133||b[0]!==0x43||b[1]!==0x51||b[2]!==0x14)bad('This is not a CopyQM .cqm image.');
    const d=new DataView(b.buffer,b.byteOffset),size=d.getUint16(3,true),spt=d.getUint16(0x10,true),heads=d.getUint16(0x12,true),cyls=b[0x5b];
    const full=size*spt*heads*cyls;
    if(!full||full>MAX)bad();
    const out=new Uint8Array(full).fill(0xf6);let p=133+d.getUint16(0x6f,true),o=0;
    while(p+2<=b.length&&o<full){
      const n=d.getInt16(p,true);p+=2;
      if(n>0){if(p+n>b.length||o+n>full)bad();out.set(b.subarray(p,p+n),o);p+=n;o+=n;}
      else if(n<0){if(p>=b.length||o-n>full)bad();out.fill(b[p++],o,o-n);o-=n;}
    }
    if(!o)bad();
    return out;
  }
  function dc42(b){
    if(b.length<84||b[82]!==1||b[83]!==0||b[0]>63)bad('This is not an Apple DiskCopy 4.2 image.');
    const d=new DataView(b.buffer,b.byteOffset),n=d.getUint32(64);
    if(!n||n&1||n>MAX||84+n>b.length)bad();
    let c=0;
    for(let i=84;i<84+n;i+=2){c=(c+d.getUint16(i))>>>0;c=(c>>>1|c<<31)>>>0;}
    if(c!==d.getUint32(72))bad('This image fails its DiskCopy checksum, so the file is damaged.');
    return b.slice(84,84+n);
  }
  window.ConvertDiskDump=async(file,ext)=>{
    if(file.size>MAX*2)bad('Floppy images are limited to 16 MB.');
    const b=new Uint8Array(await file.arrayBuffer());
    const out=({imd,td0,cqm,dc42,image:dc42})[ext](b);
    return new Blob([out],{type:'application/octet-stream'});
  };
})();
