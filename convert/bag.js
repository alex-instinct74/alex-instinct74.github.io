// ROS 1 bag recordings (.bag) to CSV per topic or JSON; messages are decoded by the code in mcap.js
(function(){
  const bad=m=>{throw Error(m||'This is not a readable ROS .bag recording.');};
  const MAX_UNPACKED=500e6,MAX_MESSAGES=5e5;
  const utf8=new TextDecoder();
  // bzip2, used by bags recorded with "rosbag record -j"
  function bunzip2(src,size){
    const out=new Uint8Array(size);let o=0,at=0,bits=0,count=0;
    const read=n=>{let x=0;while(n){if(!count){if(at>=src.length)bad('A compressed chunk is damaged.');bits=src[at++];count=8;}const t=Math.min(n,count);x=x*(1<<t)+((bits>>(count-t))&((1<<t)-1));count-=t;n-=t;}return x;};
    if(read(24)!==0x425A68)bad('A compressed chunk is damaged.');
    const max=(read(8)-48)*100000;if(!(max>0&&max<=900000))bad('A compressed chunk is damaged.');
    const tt=new Uint32Array(max);
    for(;;){
      const hi=read(24),lo=read(24);
      if(hi===0x177245&&lo===0x385090)break;
      if(hi!==0x314159||lo!==0x265359)bad('A compressed chunk is damaged.');
      read(32);if(read(1))bad('A compressed chunk uses an old bzip2 mode that is not supported here.');
      const orig=read(24),used=read(16),symbols=[];
      for(let i=0;i<16;i++)if(used&(0x8000>>i)){const m=read(16);for(let j=0;j<16;j++)if(m&(0x8000>>j))symbols.push(i*16+j);}
      const alpha=symbols.length+2,groups=read(3),selectors=read(15);
      if(!symbols.length||groups<2||groups>6||!selectors)bad('A compressed chunk is damaged.');
      const order=[0,1,2,3,4,5].slice(0,groups),select=[];
      for(let i=0;i<selectors;i++){let j=0;while(read(1))if(++j>=groups)bad('A compressed chunk is damaged.');const g=order.splice(j,1)[0];order.unshift(g);select.push(g);}
      const tables=[];
      for(let g=0;g<groups;g++){
        const lengths=[];let len=read(5);
        for(let i=0;i<alpha;i++){for(;;){if(len<1||len>20)bad('A compressed chunk is damaged.');if(!read(1))break;len+=read(1)?-1:1;}lengths.push(len);}
        const counts=new Array(21).fill(0),sorted=[];for(const l of lengths)counts[l]++;
        for(let l=1;l<=20;l++)for(let i=0;i<alpha;i++)if(lengths[i]===l)sorted.push(i);
        tables.push({counts,sorted});
      }
      const mtf=symbols.slice(),freq=new Array(256).fill(0),end=alpha-1;
      let n=0,run=0,weight=1,group=0,left=0,table;
      for(;;){
        if(!left){if(group>=select.length)bad('A compressed chunk is damaged.');table=tables[select[group++]];left=50;}left--;
        // canonical Huffman code, one bit at a time
        let code=0,first=0,index=0,sym=-1;
        for(let l=1;l<=20;l++){code|=read(1);const c=table.counts[l];if(code-first<c){sym=table.sorted[index+code-first];break;}index+=c;first=(first+c)*2;code*=2;}
        if(sym<0)bad('A compressed chunk is damaged.');
        if(sym<=1){run+=weight<<sym;weight<<=1;if(run>max)bad('A compressed chunk is damaged.');continue;}
        if(run){const b=mtf[0];if(n+run>max)bad('A compressed chunk is damaged.');freq[b]+=run;while(run--)tt[n++]=b;run=0;weight=1;}
        if(sym===end)break;
        const b=mtf.splice(sym-1,1)[0];mtf.unshift(b);if(n>=max)bad('A compressed chunk is damaged.');freq[b]++;tt[n++]=b;
      }
      if(orig>=n)bad('A compressed chunk is damaged.');
      // undo the block sort, then the first run-length pass
      let sum=0;for(let i=0;i<256;i++){const f=freq[i];freq[i]=sum;sum+=f;}
      for(let i=0;i<n;i++){const b=tt[i]&255;tt[freq[b]++]|=i<<8;}
      let p=tt[orig]>>>8,last=-1,same=0;
      for(let i=0;i<n;i++){
        const e=tt[p],b=e&255;p=e>>>8;
        if(same===4){if(o+b>size)bad('A compressed chunk has the wrong size.');out.fill(last,o,o+b);o+=b;same=0;continue;}
        if(o>=size)bad('A compressed chunk has the wrong size.');
        out[o++]=b;if(b===last)same++;else{last=b;same=1;}
      }
    }
    if(o!==size)bad('A compressed chunk has the wrong size.');
    return out;
  }
  function fields(b){
    const v=new DataView(b.buffer,b.byteOffset,b.byteLength),out={};let p=0;
    while(p+4<=b.length){
      const n=v.getUint32(p,true);p+=4;if(p+n>b.length)bad('This bag is cut off or damaged.');
      const eq=b.indexOf(61,p);if(eq<0||eq>=p+n)bad('This bag is cut off or damaged.');
      out[utf8.decode(b.subarray(p,eq))]=b.subarray(eq+1,p+n);p+=n;
    }
    return out;
  }
  const u32=b=>new DataView(b.buffer,b.byteOffset,4).getUint32(0,true);
  function read(u){
    if(utf8.decode(u.subarray(0,13))!=='#ROSBAG V2.0\n')bad(utf8.decode(u.subarray(0,8))==='#ROSBAG '?'Only version 2.0 bags are supported.':'This is not a ROS 1 bag. Android, ROS 2 and other .bag files are different formats.');
    const schemas=new Map(),channels=new Map(),messages=[];let unpacked=0;
    function records(b){
      const v=new DataView(b.buffer,b.byteOffset,b.byteLength);let p=0;
      const block=()=>{if(p+4>b.length)bad('This bag is cut off or damaged.');const n=v.getUint32(p,true);p+=4;if(p+n>b.length)bad('This bag is cut off or damaged. "rosbag reindex" may recover it.');const out=b.subarray(p,p+n);p+=n;return out;};
      while(p<b.length){
        const h=fields(block()),data=block(),op=h.op&&h.op[0];
        if(op===7){
          const id=u32(h.conn),c=fields(data);
          if(!channels.has(id)){
            channels.set(id,{id,schema:id,topic:utf8.decode(h.topic),encoding:'ros1'});
            schemas.set(id,{name:utf8.decode(c.type||new Uint8Array(0)),encoding:'ros1msg',data:c.message_definition||new Uint8Array(0)});
          }
        }else if(op===2){
          const t=new DataView(h.time.buffer,h.time.byteOffset,8),ns=BigInt(t.getUint32(0,true))*1000000000n+BigInt(t.getUint32(4,true));
          if(messages.push({channel:u32(h.conn),sequence:messages.length,log:ns,publish:ns,data})>MAX_MESSAGES)bad('This bag holds more than 500,000 messages, too many to convert here.');
        }else if(op===5){
          const method=utf8.decode(h.compression),size=u32(h.size);
          unpacked+=size;if(unpacked>MAX_UNPACKED)bad('This bag is too large to convert here.');
          if(method==='none')records(data);
          else if(method==='bz2')records(bunzip2(data,size));
          else if(method==='lz4')records(window.RosRecording.lz4(data,size));
          else bad('This bag uses a compression method that is not supported here.');
        }
      }
    }
    records(u.subarray(13));
    return {schemas,channels,messages};
  }
  window.ConvertBag=async function(file,target){
    if(file.size>200*1024*1024)bad('This file is too large to convert here.');
    let d;try{d=read(new Uint8Array(await file.arrayBuffer()));}catch(e){if(e instanceof RangeError||e instanceof TypeError)bad('This bag is cut off or damaged.');throw e;}
    return window.RosRecording.write(file,target,d);
  };
})();
