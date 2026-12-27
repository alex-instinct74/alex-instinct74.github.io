// Single-file compressors: Brotli (.br), framed Snappy (.sz), lzop (.lzo); lzip is rewrapped for 7-Zip
(function(){
  const bad=m=>{throw Error(m);};
  const LIMIT=512<<20;
  const crcTable=poly=>{const t=new Uint32Array(256);for(let n=0;n<256;n++){let c=n;for(let k=0;k<8;k++)c=c&1?poly^(c>>>1):c>>>1;t[n]=c>>>0;}return t;};
  const C32=crcTable(0xedb88320),C32C=crcTable(0x82f63b78);
  const crc=(t,d)=>{let c=~0;for(let i=0;i<d.length;i++)c=t[(c^d[i])&255]^(c>>>8);return ~c>>>0;};
  const adler=d=>{let a=1,b=0;for(let i=0;i<d.length;){const end=Math.min(i+3800,d.length);while(i<end){a+=d[i++];b+=a;}a%=65521;b%=65521;}return (b<<16|a)>>>0;};

  function snappyBlock(s){
    let i=0,len=0,shift=0,c;
    do{c=s[i++];len+=(c&127)*2**shift;shift+=7;}while(c&128);
    if(len>65536)bad('This Snappy file is damaged.');
    const out=new Uint8Array(len);let o=0;
    while(i<s.length){
      const tag=s[i++];let n,off;
      if((tag&3)===0){
        n=tag>>2;
        if(n>=60){const bytes=n-59;n=0;for(let k=0;k<bytes;k++)n+=s[i++]*256**k;}
        n++;if(o+n>len||i+n>s.length)bad('This Snappy file is damaged.');
        out.set(s.subarray(i,i+n),o);i+=n;o+=n;continue;
      }
      if((tag&3)===1){n=4+(tag>>2&7);off=(tag>>5)<<8|s[i++];}
      else if((tag&3)===2){n=(tag>>2)+1;off=s[i]|s[i+1]<<8;i+=2;}
      else{n=(tag>>2)+1;off=(s[i]|s[i+1]<<8|s[i+2]<<16|s[i+3]<<24)>>>0;i+=4;}
      if(!off||off>o||o+n>len)bad('This Snappy file is damaged.');
      while(n--){out[o]=out[o-off];o++;}
    }
    if(o!==len)bad('This Snappy file is cut off or damaged.');
    return out;
  }
  function snappy(b){
    if(!(b.length>=10&&b[0]===255&&String.fromCharCode(...b.subarray(4,10))==='sNaPpY'))bad('This is not a framed Snappy (.sz) file.');
    const parts=[];let p=0,total=0;
    while(p<b.length){
      if(p+4>b.length)bad('This Snappy file is cut off.');
      const type=b[p],n=b[p+1]|b[p+2]<<8|b[p+3]<<16;p+=4;
      if(p+n>b.length)bad('This Snappy file is cut off.');
      if(type===0||type===1){
        const want=(b[p]|b[p+1]<<8|b[p+2]<<16|b[p+3]<<24)>>>0;
        const data=type===0?snappyBlock(b.subarray(p+4,p+n)):b.subarray(p+4,p+n);
        const c=crc(C32C,data);
        if(((((c>>>15)|(c<<17))>>>0)+0xa282ead8>>>0)!==want)bad('A checksum in this Snappy file does not match, so it is damaged.');
        parts.push(data);total+=data.length;if(total>LIMIT)bad('The unpacked file would be larger than 512 MB.');
      }else if(type>1&&type<128)bad('This Snappy file uses a chunk type this page does not know.');
      p+=n;
    }
    return parts;
  }

  function lzo1x(src,size){
    const out=new Uint8Array(size);let ip=0,op=0,state=0,t,len,pos,next;
    const byte=()=>{if(ip>=src.length)bad('This lzop file is damaged.');return src[ip++];};
    const lit=n=>{if(op+n>size||ip+n>src.length)bad('This lzop file is damaged.');for(let i=0;i<n;i++)out[op++]=src[ip++];};
    const ext=base=>{let v=0;while(src[ip]===0){v+=255;ip++;}return v+base+byte();};
    if(src[0]>17){t=byte()-17;lit(t);state=t<4?t:4;}
    for(;;){
      t=byte();
      if(t<16){
        if(state===0){if(t===0)t=ext(15);lit(t+3);state=4;continue;}
        next=t&3;
        if(state!==4){pos=op-1-(t>>2)-(byte()<<2);len=2;}
        else{pos=op-2049-(t>>2)-(byte()<<2);len=3;}
      }else if(t>=64){next=t&3;pos=op-1-((t>>2)&7)-(byte()<<3);len=(t>>5)+1;}
      else if(t>=32){len=(t&31)+2;if(len===2)len+=ext(31);const v=byte()|byte()<<8;next=v&3;pos=op-1-(v>>2);}
      else{const high=(t&8)<<11;len=(t&7)+2;if(len===2)len+=ext(7);const v=byte()|byte()<<8;next=v&3;pos=op-high-(v>>2);if(pos===op)break;pos-=16384;}
      if(pos<0||op+len>size)bad('This lzop file is damaged.');
      while(len--)out[op++]=out[pos++];
      state=next;lit(next);
    }
    if(op!==size)bad('This lzop file is damaged.');
    return out;
  }
  function lzop(b){
    if([0x89,0x4c,0x5a,0x4f,0,13,10,26,10].some((v,i)=>b[i]!==v))bad('This is not an lzop (.lzo) file.');
    const dv=new DataView(b.buffer,b.byteOffset,b.byteLength);let p=9;
    const u8=()=>dv.getUint8(p++),u16=()=>{p+=2;return dv.getUint16(p-2);},u32=()=>{p+=4;return dv.getUint32(p-4);};
    const version=u16();u16();if(version>=0x940)u16();
    const method=u8();if(method<1||method>3)bad('This lzop file uses a compression method this page does not support.');
    if(version>=0x940)u8();
    const flags=u32();if(flags&0x800)bad('Filtered lzop files are not supported.');
    u32();u32();if(version>=0x940)u32();
    const nameLength=u8();p+=nameLength+4;
    if(flags&0x40){const n=u32();p+=n+4;}
    const parts=[];let total=0;
    for(;;){
      const dst=u32();if(!dst)break;
      const src=u32();if(dst>64<<20||src>dst||(total+=dst)>LIMIT)bad('This lzop file is damaged or too large.');
      const dA=flags&1?u32():null,dC=flags&0x100?u32():null;
      if(src<dst){if(flags&2)u32();if(flags&0x200)u32();}
      if(p+src>b.length)bad('This lzop file is cut off.');
      const data=src<dst?lzo1x(b.subarray(p,p+src),dst):b.subarray(p,p+src);p+=src;
      if((dA!==null&&adler(data)!==dA)||(dC!==null&&crc(C32,data)!==dC))bad('A checksum in this lzop file does not match, so it is damaged.');
      parts.push(data);
    }
    return parts;
  }

  // .lz (lzip): one or more members, each an LZMA stream; rebuild .lzma headers so 7-Zip can read them
  async function lzip(b,unpack){
    const members=[];let end=b.length;
    while(end>0){
      if(end<26)bad('This is not an lzip file, or it is cut off.');
      const dv=new DataView(b.buffer,b.byteOffset+end-20,20);
      const want=dv.getUint32(0,true),size=Number(dv.getBigUint64(4,true)),member=Number(dv.getBigUint64(12,true)),start=end-member;
      if(member<26||start<0||String.fromCharCode(...b.subarray(start,start+4))!=='LZIP'||b[start+4]!==1)bad('This is not an lzip file, or it is damaged.');
      members.unshift({start,end,want,size});end=start;
    }
    const parts=[];let total=0;
    for(const m of members){
      if((total+=m.size)>LIMIT)bad('The unpacked file would be larger than 512 MB.');
      if(!m.size)continue;
      const code=b[m.start+5],base=2**(code&31),dict=base-base/16*(code>>5);
      const stream=b.subarray(m.start+6,m.end-20),wrapped=new Uint8Array(13+stream.length),w=new DataView(wrapped.buffer);
      wrapped[0]=0x5d;w.setUint32(1,dict,true);w.setBigUint64(5,BigInt(m.size),true);wrapped.set(stream,13);
      const data=await unpack(wrapped);
      if(data.length!==m.size||crc(C32,data)!==m.want)bad('A checksum in this lzip file does not match, so it is damaged.');
      parts.push(data);
    }
    return parts;
  }

  async function brotli(b){
    let stream=null;
    try{stream=new DecompressionStream('brotli');}catch(e){}
    try{
      if(stream)return [new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(stream)).arrayBuffer())];
    }catch(e){bad('This is not a Brotli file, or it is damaged.');}
    let lib;
    try{lib=await import('https://cdn.jsdelivr.net/npm/brotli-dec-wasm@2.3.0/pkg/brotli_dec_wasm.js');await lib.default();}
    catch(e){bad('The Brotli decoder could not be loaded. Check your connection and try again.');}
    try{return [lib.decompress(b)];}catch(e){bad('This is not a Brotli file, or it is damaged.');}
  }

  const cut=f=>{try{return f();}catch(e){if(e instanceof RangeError)bad('This file is cut off or damaged.');throw e;}};

  window.ConvertPacked=async(file,ext,unpackLzma)=>{
    if(file.size>64<<20)bad('Compressed files are limited to 64 MB.');
    const b=new Uint8Array(await file.arrayBuffer());
    const parts=ext==='br'?await brotli(b):ext==='sz'?snappy(b):ext==='lzo'?cut(()=>lzop(b)):await lzip(b,unpackLzma);
    let name=file.name.replace(new RegExp('\\.'+ext+'$','i'),'')||'file';
    return {multi:[{name,blob:new Blob(parts)}],kind:'extract'};
  };
})();
