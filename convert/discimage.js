// Compressed and raw disc images to their plain form, on this device:
// PSP/PS2 .cso and .zso, GameCube .gcz and .ciso to .iso, and ECM-stripped CD images (.ecm) to .bin
(function(){
  const fail=m=>{throw Error(m||'This disc image is damaged or cut off.');};
  const OUT_MAX=1536*1024*1024;
  async function reader(file){
    // read through the file in large windows so big images are never held whole
    let start=0,buf=new Uint8Array(0);
    return async (at,len)=>{
      if(at+len>file.size)fail();
      if(at<start||at+len>start+buf.length){start=at;buf=new Uint8Array(await file.slice(at,at+Math.max(len,8<<20)).arrayBuffer());}
      return buf.subarray(at-start,at-start+len);
    };
  }
  function lz4(src,out){
    let i=0,o=0;
    const more=n=>{if(n===15){let b;do{b=src[i++];n+=b;}while(b===255);}return n;};
    while(i<src.length&&o<out.length){
      const t=src[i++];const lit=more(t>>4);
      if(i+lit>src.length||o+lit>out.length)fail();
      out.set(src.subarray(i,i+lit),o);i+=lit;o+=lit;
      if(o>=out.length||i+2>src.length)break;
      const off=src[i]|src[i+1]<<8;i+=2;
      const len=more(t&15)+4;
      if(!off||off>o||o+len>out.length)fail();
      for(let k=0;k<len;k++,o++)out[o]=out[o-off];
    }
    if(o!==out.length)fail();
  }
  async function cso(file,zso,progress){
    const read=await reader(file),h=(await read(0,24)).slice(),d=new DataView(h.buffer);
    if(String.fromCharCode(h[0],h[1],h[2],h[3])!==(zso?'ZISO':'CISO'))fail('This is not a .'+(zso?'zso':'cso')+' disc image.');
    const total=d.getUint32(8,true)+d.getUint32(12,true)*4294967296,size=d.getUint32(16,true),version=h[20],align=h[21];
    if(version>1)fail('This is a version '+version+' compressed image, which is not supported.');
    if(size<2048||size>1<<20||size&(size-1)||!total||align>16)fail();
    if(total>OUT_MAX)fail('This disc is larger than 1.5 GB unpacked, which is too big to build in a browser tab.');
    const count=Math.ceil(total/size),table=new DataView((await read(24,(count+1)*4)).slice().buffer);
    const parts=[];let chunk=new Uint8Array(4<<20),used=0;
    for(let i=0;i<count;i++){
      const a=table.getUint32(i*4,true),b=table.getUint32(i*4+4,true);
      const at=(a&0x7fffffff)*2**align,end=(b&0x7fffffff)*2**align,want=Math.min(size,total-i*size),plain=a>>>31;
      if(end<at||end-at>size+(1<<align)+64)fail();
      let block;
      if(plain)block=await read(at,want);
      else{
        const src=await read(at,Math.min(end-at,file.size-at));
        if(zso){block=new Uint8Array(want);lz4(src,block);}
        else{
          const inf=new window.pako.Inflate({raw:true});inf.push(src,true);
          block=inf.result;if(!block||block.length<want)fail();
        }
      }
      if(used+want>chunk.length){parts.push(new Blob([chunk.subarray(0,used)]));used=0;}
      chunk.set(block.subarray(0,want),used);used+=want;
      if(progress&&!(i&4095))progress('Unpacking '+Math.round(i/count*100)+'%');
    }
    parts.push(new Blob([chunk.subarray(0,used)]));
    return new Blob(parts,{type:'application/octet-stream'});
  }
  // ECM removes the error-correction bytes of CD sectors; they are recalculated here
  const fwd=new Uint8Array(256),back=new Uint8Array(256),edcLut=new Uint32Array(256);
  for(let i=0;i<256;i++){
    const j=((i<<1)^(i&0x80?0x11D:0))&255;fwd[i]=j;back[i^j]=i;
    let e=i;for(let k=0;k<8;k++)e=(e>>>1)^(e&1?0xD8018001:0);edcLut[i]=e>>>0;
  }
  const edcRun=(edc,b,from,to)=>{for(let i=from;i<to;i++)edc=(edc>>>8)^edcLut[(edc^b[i])&255];return edc>>>0;};
  const put32=(b,o,v)=>{b[o]=v;b[o+1]=v>>>8;b[o+2]=v>>>16;b[o+3]=v>>>24;};
  function parity(sec,major,minor,mult,inc,dest){
    const size=major*minor;
    for(let m=0;m<major;m++){
      let at=(m>>1)*mult+(m&1),a=0,b=0;
      for(let n=0;n<minor;n++){const v=sec[12+at];at+=inc;if(at>=size)at-=size;a^=v;b^=v;a=fwd[a];}
      a=back[fwd[a]^b];sec[dest+m]=a;sec[dest+m+major]=a^b;
    }
  }
  function rebuild(sec,type){
    sec.fill(0xFF,1,11);sec[0]=sec[11]=0;
    if(type===1){sec[15]=1;put32(sec,0x810,edcRun(0,sec,0,0x810));sec.fill(0,0x814,0x81C);}
    else{
      sec[15]=2;sec.copyWithin(0x10,0x14,0x18);
      if(type===2)put32(sec,0x818,edcRun(0,sec,0x10,0x818));else put32(sec,0x92C,edcRun(0,sec,0x10,0x92C));
    }
    if(type===3)return;
    const address=sec.slice(12,16);if(type===2)sec.fill(0,12,16);
    parity(sec,86,24,2,86,0x81C);parity(sec,52,43,86,88,0x8C8);
    if(type===2)sec.set(address,12);
  }
  async function ecm(file,progress){
    const read=await reader(file),magic=await read(0,4);
    if(magic[0]!==69||magic[1]!==67||magic[2]!==77||magic[3]!==0)fail('This is not an ECM file.');
    const parts=[],sec=new Uint8Array(2352);let chunk=new Uint8Array(4<<20),used=0,p=4,edc=0,total=0,steps=0;
    const emit=b=>{
      edc=edcRun(edc,b,0,b.length);total+=b.length;
      if(total>OUT_MAX)fail('This image is larger than 1.5 GB unpacked, which is too big to build in a browser tab.');
      if(used+b.length>chunk.length){parts.push(new Blob([chunk.subarray(0,used)]));used=0;}
      chunk.set(b,used);used+=b.length;
    };
    for(;;){
      let c=(await read(p++,1))[0];const type=c&3;let num=(c>>2)&31,bits=5;
      while(c&0x80){c=(await read(p++,1))[0];if(bits>26)fail();num+=(c&0x7F)*2**bits;bits+=7;}
      if(num>=0xFFFFFFFF)break;
      let count=num+1;
      if(!type){
        while(count){const n=Math.min(count,1<<20);emit(await read(p,n));p+=n;count-=n;}
      }else while(count--){
        sec.fill(0);
        if(type===1){
          sec.set(await read(p,3),12);p+=3;sec.set(await read(p,0x800),16);p+=0x800;rebuild(sec,1);emit(sec);
        }else{
          const len=type===2?0x804:0x918;sec.set(await read(p,len),0x14);p+=len;rebuild(sec,type);emit(sec.subarray(16));
        }
        if(progress&&!(++steps&4095))progress('Rebuilding '+Math.round(p/file.size*100)+'%');
      }
    }
    const check=await read(p,4);
    if(((check[0]|check[1]<<8|check[2]<<16|check[3]<<24)>>>0)!==edc)fail('The checksum at the end of this ECM file does not match. It is damaged.');
    parts.push(new Blob([chunk.subarray(0,used)]));
    return new Blob(parts,{type:'application/octet-stream'});
  }
  // Raw CD dumps (.bin, .mdf) and Nero images (.nrg) to a plain .iso of the data track
  const isSync=(b,o)=>{if(b[o]||b[o+11])return false;for(let i=1;i<11;i++)if(b[o+i]!==255)return false;return true;};
  async function track(file,ext){
    const read=await reader(file),at=async(o,n)=>(await read(o,n)).slice();
    let start=0,end=file.size;
    if(ext==='nrg'){
      if(file.size<64)fail();
      const tail=await at(file.size-12,12),d=new DataView(tail.buffer),tag=o=>String.fromCharCode(...tail.subarray(o,o+4));
      let p=tag(0)==='NER5'?Number(d.getBigUint64(4)):tag(4)==='NERO'?d.getUint32(8):-1;
      if(p<0)fail('This is not a Nero .nrg image.');
      for(let guard=0;guard<1000&&p+8<=file.size;guard++){
        const h=await at(p,8),id=String.fromCharCode(...h.subarray(0,4)),len=new DataView(h.buffer).getUint32(4);
        if(id==='END!')break;
        if(p+8+len>file.size||len>1<<20)fail();
        if(id==='DAOX'||id==='DAOI'){
          const body=await at(p+8,len),v=new DataView(body.buffer),big=id==='DAOX',step=big?42:30;
          for(let o=22;o+step<=len;o+=step){
            const size=v.getUint16(o+12),mode=body[o+14];
            if(mode===7||mode===16)continue; // audio
            const from=big?Number(v.getBigUint64(o+26)):v.getUint32(o+22),to=big?Number(v.getBigUint64(o+34)):v.getUint32(o+26);
            if(to>file.size||to<=from)fail();
            return {read,start:from,end:to,size};
          }
        }else if(id==='ETNF'||id==='ETN2'){
          const body=await at(p+8,len),v=new DataView(body.buffer),big=id==='ETN2',step=big?32:20;
          for(let o=0;o+step<=len;o+=step){
            const from=big?Number(v.getBigUint64(o)):v.getUint32(o),n=big?Number(v.getBigUint64(o+8)):v.getUint32(o+4),mode=v.getUint32(o+(big?16:8));
            if(mode===7||mode===16)continue;
            if(from+n>file.size||!n)fail();
            return {read,start:from,end:from+n,size:[0,5,6,15,16].includes(mode)&&mode?0:mode===3?2336:2048};
          }
        }
        p+=8+len;
      }
      fail('No data track was found in this image. Audio-only discs cannot become an ISO.');
    }
    return {read,start,end,size:0};
  }
  async function raw(file,ext,progress){
    const t=await track(file,ext),read=t.read;let {start,end,size}=t;
    let sync=false;
    if(start+2352<=end){const head=await read(start,Math.min(2464,end-start));sync=isSync(head,0);if(sync&&size!==2352&&size!==2448)size=head.length>=2460&&isSync(head,2448)?2448:2352;}
    if(!sync){
      if(ext==='nrg'&&(size===2048||size===2336)){/* cooked sectors */}
      else if(ext==='mdf'&&file.size>34816&&String.fromCharCode(...await read(32769,5))==='CD001')return file.slice(0,file.size,'application/octet-stream');
      else fail(ext==='nrg'?'This data track is in a layout that is not supported.':'This is not a raw CD data image, so there is no ISO to make from it.');
    }
    const count=Math.floor((end-start)/size);if(!count)fail();
    if(count*2048>OUT_MAX)fail('This disc is larger than 1.5 GB, which is too big to build in a browser tab.');
    const parts=[],batch=1024;let done=false;
    for(let i=0;i<count&&!done;i+=batch){
      const n=Math.min(batch,count-i),b=await read(start+i*size,n*size),out=new Uint8Array(n*2048);let used=0;
      for(let k=0;k<n;k++){
        const o=k*size;let from=o,mode=1;
        if(sync){
          if(!isSync(b,o)){done=true;break;} // the data track is over
          mode=b[o+15];from=o+16;
          if(mode===2){
            if(b[o+18]&0x20){ // Form 2: only blank padding sectors can be dropped
              if(b.subarray(o+24,o+24+2324).some(x=>x))fail('This disc uses CD-XA Form 2 sectors (video or audio streams), which an ISO cannot hold. Keep it as a .bin.');
              used+=2048;continue;
            }
            from=o+24;
          }
        }else if(size===2336){
          if(b[o+2]&0x20)fail('This disc uses CD-XA Form 2 sectors, which an ISO cannot hold.');
          from=o+8;
        }
        if(mode)out.set(b.subarray(from,from+2048),used);
        used+=2048;
      }
      parts.push(new Blob([out.subarray(0,used)]));
      if(progress)progress('Reading sectors '+Math.round(i/count*100)+'%');
    }
    return new Blob(parts,{type:'application/octet-stream'});
  }
  // Dolphin's .gcz (zlib blocks) and GameCube/Wii .ciso (present-block map) back to .iso
  const adler=b=>{let a=1,c=0;for(let i=0;i<b.length;){const e=Math.min(i+5552,b.length);for(;i<e;i++){a+=b[i];c+=a;}a%=65521;c%=65521;}return(c*65536+a)>>>0;};
  const tooBig=()=>fail('This disc is larger than 1.5 GB (most Wii games are), which is too big to build in a browser tab.');
  async function inflate(data){
    try{return new Uint8Array(await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer());}
    catch(e){fail();}
  }
  async function gcz(file,progress){
    const read=await reader(file);
    const h=(await read(0,32)).slice(),d=new DataView(h.buffer);
    if(d.getUint32(0,true)!==0xB10BC001)fail('This is not a Dolphin .gcz image.');
    const packed=Number(d.getBigUint64(8,true)),size=Number(d.getBigUint64(16,true)),block=d.getUint32(24,true),n=d.getUint32(28,true);
    if(size>OUT_MAX)tooBig();
    if(!size||block<0x800||block>1<<24||n!==Math.ceil(size/block))fail();
    const table=(await read(32,n*12)).slice(),t=new DataView(table.buffer),data=32+n*12;
    if(data+packed>file.size)fail();
    const parts=[];
    for(let i=0;i<n;i++){
      const raw=t.getBigUint64(i*8,true),stored=raw>>63n===1n,off=Number(raw&0x7fffffffffffffffn);
      const next=i+1<n?Number(t.getBigUint64(i*8+8,true)&0x7fffffffffffffffn):packed;
      if(next<off||next>packed||next-off>block*2)fail();
      const src=(await read(data+off,next-off)).slice();
      if(adler(src)!==t.getUint32(n*8+i*4,true))fail('A block in this image fails its checksum, so the file is damaged.');
      const out=stored?src:await inflate(src);
      if(out.length!==block&&!(i===n-1&&out.length>=size-i*block))fail();
      parts.push(new Blob([out.subarray(0,Math.min(block,size-i*block))]));
      if(progress&&!(i%256))progress('Unpacking '+Math.round(i/n*100)+'%');
    }
    return new Blob(parts,{type:'application/octet-stream'});
  }
  async function ciso(file,progress){
    const head=new Uint8Array(await file.slice(0,0x8000).arrayBuffer()),d=new DataView(head.buffer);
    if(head.length<8||String.fromCharCode(...head.subarray(0,4))!=='CISO')fail('This is not a .ciso disc image.');
    const block=d.getUint32(4,true);
    if(block<0x8000)return cso(file,false,progress); // a PSP image saved with the longer name
    if(head.length<0x8000||block>1<<27||block&(block-1))fail();
    const map=head.subarray(8);let last=-1,used=0;
    for(let i=0;i<map.length;i++){if(map[i]>1)fail();if(map[i]){last=i;used++;}}
    if(last<0||0x8000+(used-1)*block>=file.size)fail();
    const total=(last+1)*block;
    if(total>OUT_MAX)tooBig();
    const zero=new Blob([new Uint8Array(block)]),parts=[];let at=0x8000;
    for(let i=0;i<=last;i++){
      if(!map[i]){parts.push(zero);continue;}
      const part=file.slice(at,at+block);at+=block;
      parts.push(part);
      if(part.size<block){if(i!==last)fail();parts.push(zero.slice(0,block-part.size));}
    }
    return new Blob(parts,{type:'application/octet-stream'});
  }
  window.ConvertDiscImage=(file,ext,progress)=>ext==='gcz'?gcz(file,progress):ext==='ciso'?ciso(file,progress):ext==='ecm'?ecm(file,progress):ext==='cso'||ext==='zso'?cso(file,ext==='zso',progress):raw(file,ext,progress);
})();
