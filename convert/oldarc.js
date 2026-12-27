// DOS-era .zoo and SEA .arc and Amiga .lzx archives to ZIP; every file is checked against the CRC stored in the archive
(function(){
  const bad=m=>{throw Error(m||'This archive is damaged or cut off.');};
  const MAX=256<<20;
  const u16=(b,o)=>b[o]|b[o+1]<<8, u32=(b,o)=>(b[o]|b[o+1]<<8|b[o+2]<<16|b[o+3]<<24)>>>0;
  const CRC=Array.from({length:256},(_,i)=>{let c=i;for(let k=0;k<8;k++)c=c&1?c>>>1^0xa001:c>>>1;return c;});
  const crc16=b=>{let c=0;for(let i=0;i<b.length;i++)c=c>>>8^CRC[(c^b[i])&255];return c;};
  const cstr=b=>{let e=0;while(e<b.length&&b[e])e++;return new TextDecoder('windows-1252').decode(b.subarray(0,e));};
  // ARC's run-length code: 0x90 n repeats the previous byte to n copies, 0x90 0 is a literal 0x90
  function unrle(src,size){
    const out=new Uint8Array(size);let o=0,last=0,i=0;
    while(i<src.length&&o<size){
      const c=src[i++];
      if(c!==0x90){out[o++]=last=c;continue;}
      const n=src[i++];
      if(n===0){out[o++]=last=0x90;continue;}
      for(let k=1;k<n&&o<size;k++)out[o++]=last;
    }
    return out.subarray(0,o);
  }
  // LZW with variable code width. compress-style streams (.arc) restart on a fresh group of codes when the width changes
  function lzw(src,limit,{maxBits,grouped,eof,first,cap}){
    let out=new Uint8Array(Math.min(cap,1<<16)),o=0,pos=0,width=9,next=first,prev=-1,head=0,group=0;
    const max=1<<maxBits,prefix=new Uint16Array(max),suffix=new Uint8Array(max),stack=new Uint8Array(max+1);
    const realign=()=>{if(grouped){const g=width*8,used=(pos-group)%g;if(used)pos+=g-used;group=pos;}};
    const put=c=>{if(o===out.length){if(o>=cap)bad();const n=new Uint8Array(Math.min(cap,o*2));n.set(out);out=n;}out[o++]=c;};
    while(o<limit){
      if(next>(1<<width)-1&&width<maxBits){realign();width++;}
      if(pos+width>src.length*8)break;
      let code=0;for(let k=0;k<width;k++,pos++)code|=(src[pos>>3]>>(pos&7)&1)<<k;
      if(code===256){realign();width=9;next=first;prev=-1;continue;}
      if(eof&&code===257)break;
      if(prev<0){if(code>255)bad();put(head=code);prev=code;continue;}
      let c=code,n=0;
      if(c>=next){if(c>next)bad();stack[n++]=head;c=prev;}
      while(c>255){stack[n++]=suffix[c];c=prefix[c];if(n>max)bad();}
      head=c;put(c);while(n)put(stack[--n]);
      if(next<max){prefix[next]=prev;suffix[next]=head;next++;}
      prev=code;
    }
    return out.subarray(0,o);
  }
  function unsqueeze(src){
    if(src.length<2)bad();
    const nodes=u16(src,0);if(nodes>256||2+nodes*4>src.length)bad();
    if(!nodes)return new Uint8Array(0);
    const tree=[];for(let i=0;i<nodes*2;i++){const v=u16(src,2+i*2);tree.push(v&0x8000?v-65536:v);}
    const out=[];let bit=(2+nodes*4)*8;
    for(;;){
      let n=0,depth=0;
      while(n>=0){if(bit>=src.length*8||++depth>300||n>=nodes)return Uint8Array.from(out);n=tree[n*2+(src[bit>>3]>>(bit&7)&1)];bit++;}
      const c=-(n+1);if(c===256)return Uint8Array.from(out);
      out.push(c&255);if(out.length>MAX)bad();
    }
  }
  // Okumura's LZ77 + Huffman ("lh5"), bits read high first; a zero block length ends the stream
  function lh5(src,size){
    const out=new Uint8Array(size);let o=0,pos=0;
    const bits=n=>{let v=0;for(let i=0;i<n;i++,pos++)v=v*2+(pos>>3<src.length?src[pos>>3]>>(7-(pos&7))&1:0);return v;};
    // canonical Huffman code from a list of code lengths
    const table=lens=>{
      const count=new Array(17).fill(0),sym=[];
      for(let l=1;l<=16;l++)for(let i=0;i<lens.length;i++)if(lens[i]===l){count[l]++;sym.push(i);}
      return ()=>{let code=0,first=0,index=0;for(let l=1;l<=16;l++){code|=bits(1);if(code-first<count[l])return sym[index+code-first];index+=count[l];first=(first+count[l])*2;code*=2;}bad();};
    };
    const small=(nn,nbit,special)=>{
      let n=bits(nbit);if(!n){const c=bits(nbit);return ()=>c;}
      const lens=new Array(nn).fill(0);let i=0;
      while(i<n&&i<nn){
        let c=bits(3);if(c===7)while(bits(1)){c++;if(c>16)bad();}
        lens[i++]=c;
        if(i===special){let z=bits(2);while(z--&&i<nn)lens[i++]=0;}
      }
      return table(lens);
    };
    const literals=pt=>{
      let n=bits(9);if(!n){const c=bits(9);return ()=>c;}
      const lens=new Array(510).fill(0);let i=0;
      while(i<n&&i<510){
        const c=pt();
        if(c<=2){let z=c===0?1:c===1?bits(4)+3:bits(9)+20;while(z--&&i<510)lens[i++]=0;}
        else lens[i++]=c-2;
      }
      return table(lens);
    };
    while(o<size){
      let block=bits(16);if(!block)break;
      const pt=small(19,5,3),lit=literals(pt),dist=small(14,4,-1);
      while(block--&&o<size){
        const c=lit();
        if(c<256){out[o++]=c;continue;}
        let len=c-253;const j=dist(),back=(j?(1<<(j-1))+bits(j-1):0)+1;
        // the window starts filled with spaces
        for(;len&&o<size;len--,o++)out[o]=o>=back?out[o-back]:32;
      }
      if(pos>src.length*8+16)bad();
    }
    return out.subarray(0,o);
  }
  // Amiga LZX (ported from the public unlzx.c): 16-bit words read low bit first, canonical Huffman codes
  const CRC32=Array.from({length:256},(_,i)=>{let c=i;for(let k=0;k<8;k++)c=c&1?c>>>1^0xedb88320:c>>>1;return c>>>0;});
  const crc32=b=>{let c=0xffffffff;for(let i=0;i<b.length;i++)c=c>>>8^CRC32[(c^b[i])&255];return (c^0xffffffff)>>>0;};
  function unlzx(src,size){
    const ONE=[0,0,0,0,1,1,2,2,3,3,4,4,5,5,6,6,7,7,8,8,9,9,10,10,11,11,12,12,13,13,14,14];
    const TWO=[0,1,2,3,4,6,8,12,16,24,32,48,64,96,128,192,256,384,512,768,1024,1536,2048,3072,4096,6144,8192,12288,16384,24576,32768,49152];
    const out=new Uint8Array(size);let o=0,at=0,word=0,left=0,over=0;
    const bit=()=>{if(!left){if(at+1>=src.length&&++over>8)bad();word=(src[at]<<8|src[at+1])&0xffff;at+=2;left=16;}const v=word&1;word>>>=1;left--;return v;};
    const take=n=>{let v=0;for(let i=0;i<n;i++)v|=bit()<<i;return v;};
    const table=lens=>{
      const count=new Array(17).fill(0),sym=[];
      for(let l=1;l<=16;l++)for(let i=0;i<lens.length;i++)if(lens[i]===l){count[l]++;sym.push(i);}
      return ()=>{let code=0,first=0,index=0;for(let l=1;l<=16;l++){code|=bit();if(code-first<count[l])return sym[index+code-first];index+=count[l];first=(first+count[l])*2;code*=2;}bad();};
    };
    const lens=new Array(768).fill(0);let method=0,block=0,last=1,offs=null,lit=null;
    while(o<size){
      if(block<=0){
        method=take(3);
        if(method===3){const l=[];for(let i=0;i<8;i++)l.push(take(3));offs=table(l);}
        block=take(8)*65536;block+=take(8)*256;block+=take(8);
        if(method!==1){
          let pos=0,fix=1,max=256;
          do{
            const l=[];for(let i=0;i<20;i++)l.push(take(4));
            const pre=table(l);
            do{
              const c=pre();
              if(c===17||c===18){let n=c===17?take(4)+3+fix:take(6-fix)+19+fix;while(pos<max&&n--)lens[pos++]=0;}
              else if(c===19){let n=take(1)+3+fix;const v=(lens[pos]+17-pre())%17;while(pos<max&&n--)lens[pos++]=v;}
              else{lens[pos]=(lens[pos]+17-c)%17;pos++;}
            }while(pos<max);
            fix--;max+=512;
          }while(max===768);
          lit=table(lens);
        }
        if(!lit||block<=0)bad();
      }
      let s=lit();
      if(s<256){out[o++]=s;block--;continue;}
      s-=256;
      let n=ONE[s&31],back=TWO[s&31];
      if(n>=3&&method===3){back+=take(n-3)<<3;back+=offs();}
      else{back+=take(n);if(!back)back=last;}
      last=back;
      const k=(s>>5)&15;let len=TWO[k]+3+take(ONE[k]);
      block-=len;
      for(;len&&o<size;len--,o++)out[o]=o>=back?out[o-back]:0;
    }
    return out;
  }
  function lzx(b){
    if(b.length<41||b[0]!==76||b[1]!==90||b[2]!==88)bad('This is not an Amiga .lzx archive.');
    const out=[];let p=10,merged=[],total=0;
    while(p+31<=b.length){
      const size=u32(b,p+2),packed=u32(b,p+6),mode=b[p+11],flags=b[p+12],comment=b[p+14],nameLen=b[p+30],dataCrc=u32(b,p+22);
      const head=b.slice(p,p+31+nameLen+comment),headCrc=u32(head,26);head.fill(0,26,30);
      if(head.length<31+nameLen+comment||crc32(head)!==headCrc)bad('This archive has a damaged file header.');
      const name=new TextDecoder('windows-1252').decode(b.subarray(p+31,p+31+nameLen));
      p+=head.length;merged.push({name,size,crc:dataCrc});
      total+=size;if(total>MAX||out.length+merged.length>5000)bad('These archives are limited to 256 MB unpacked.');
      if(!packed&&size)continue; // packed together with the files that follow
      if(p+packed>b.length)bad();
      const src=b.subarray(p,p+packed);p+=packed;
      const whole=merged.reduce((a,e)=>a+e.size,0);let data;
      if(!whole)data=new Uint8Array(0);
      else if(mode===0){if(src.length<whole)bad();data=src.subarray(0,whole);}
      else if(mode===2)data=unlzx(src,whole);
      else bad('This archive uses an unknown packing mode.');
      let at=0;
      for(const e of merged){
        const d=data.subarray(at,at+e.size);at+=e.size;
        if(crc32(d)!==e.crc)bad('“'+e.name+'” fails its checksum.');
        out.push({name:e.name,data:d});
      }
      merged=[];
    }
    if(merged.length)bad();
    return out;
  }
  function arc(b){
    const out=[];let p=0;
    if(b[0]!==0x1a)bad('This is not a SEA .arc archive (FreeArc and other .arc kinds are not supported).');
    while(p+2<=b.length){
      if(b[p]!==0x1a)bad();
      const method=b[p+1];if(!method)break;
      if(method>9||(method>4&&method<8))bad('This archive uses an old or unknown compression method ('+method+') that is not supported.');
      const head=method===1?25:29;if(p+head>b.length)bad();
      const name=cstr(b.subarray(p+2,p+15)),packed=u32(b,p+15),crc=u16(b,p+23),size=method===1?packed:u32(b,p+25);
      if(p+head+packed>b.length||size>MAX)bad();
      const src=b.subarray(p+head,p+head+packed);p+=head+packed;
      let data;
      if(method<3)data=src;
      else if(method===3)data=unrle(src,size);
      else if(method===4)data=unrle(unsqueeze(src),size);
      else if(method===8){
        if(src[0]<9||src[0]>16)bad();
        data=unrle(lzw(src.subarray(1),MAX,{maxBits:src[0],grouped:true,first:257,cap:MAX}),size);
      }else data=lzw(src,size,{maxBits:13,grouped:true,first:257,cap:MAX});
      if(data.length!==size||crc16(data)!==crc)bad('“'+name+'” fails its checksum (the archive is damaged or password-scrambled).');
      out.push({name,data});if(out.length>5000)bad();
    }
    return out;
  }
  function zoo(b){
    const MAGIC=0xfdc4a7dc;
    if(b.length<34||u32(b,20)!==MAGIC)bad('This is not a .zoo archive.');
    const out=[],seen=new Set();let p=u32(b,24),total=0;
    for(;;){
      if(p+38>b.length||u32(b,p)!==MAGIC||seen.has(p))bad();seen.add(p);
      const type=b[p+4],method=b[p+5],next=u32(b,p+6),at=u32(b,p+10),crc=u16(b,p+18),size=u32(b,p+20),packed=u32(b,p+24),deleted=b[p+30];
      if(!next)break;
      if(!deleted){
        let name=cstr(b.subarray(p+38,p+51));
        if(type===2&&p+56<b.length){
          const v=p+56,nl=b[v],dl=b[v+1];
          const long=nl?cstr(b.subarray(v+2,v+2+nl)):'',dir=dl?cstr(b.subarray(v+2+nl,v+2+nl+dl)):'';
          name=(dir?dir+'/':'')+(long||name);
        }
        total+=size;if(at+packed>b.length||total>MAX)bad();
        const src=b.subarray(at,at+packed);let data;
        if(method===0)data=src;
        else if(method===1)data=lzw(src,size,{maxBits:13,eof:true,first:258,cap:MAX});
        else if(method===2)data=lh5(src,size);
        else bad('“'+name+'” uses an unknown compression method.');
        if(data.length!==size||crc16(data)!==crc)bad('“'+name+'” fails its checksum.');
        out.push({name,data});if(out.length>5000)bad();
      }
      p=next;
    }
    return out;
  }
  window.ConvertOldArchive=async(file,ext)=>{
    if(file.size>MAX)bad('These archives are limited to 256 MB.');
    const list=({zoo,arc,lzx})[ext](new Uint8Array(await file.arrayBuffer()));
    if(!list.length)bad('No files were found in this archive.');
    const zip=new window.JSZip(),used=new Set();
    for(const e of list){
      let name=e.name.replace(/\\/g,'/').split('/').filter(s=>s&&s!=='.'&&s!=='..').join('/').replace(/[\u0000-\u001f:*?"<>|]/g,'_')||'file';
      for(let k=2,base=name;used.has(name.toLowerCase());k++)name=base.replace(/(\.[^./]*)?$/,m=>'_'+k+m);
      used.add(name.toLowerCase());zip.file(name,e.data.slice());
    }
    return zip.generateAsync({type:'blob',compression:'DEFLATE'});
  };
})();
