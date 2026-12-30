// GROMACS .xtc trajectories to XYZ or CSV. Coordinates are converted from nm to angstrom; the file stores no atom names.
(function(){
  const bad=m=>{throw new Error(m);};
  const MAGIC=[0,0,0,0,0,0,0,0,0,8,10,12,16,20,25,32,40,50,64,80,101,128,161,203,256,322,406,512,645,812,1024,1290,1625,2048,2580,3250,4096,5060,6501,8192,10321,13003,16384,20642,26007,32768,41285,52015,65536,82570,104031,131072,165140,208063,262144,330280,416127,524287,660561,832255,1048576,1321122,1664510,2097152,2642245,3329021,4194304,5284491,6658042,8388607,10568983,13316085,16777216];
  const FIRST=9;
  function unpack(b,lsize,minint,sizeint,bitsize,bitsizeint,smallidx,out){
    let pos=0;
    const bits=n=>{let r=0;while(n>0){const byte=pos>>>3;if(byte>=b.length)bad('This trajectory is damaged.');const have=8-(pos&7),take=Math.min(have,n);r=r*(1<<take)+((b[byte]>>>(have-take))&((1<<take)-1));pos+=take;n-=take;}return r;};
    const ints=(nbits,sizes,v)=>{
      const bytes=[];while(nbits>8){bytes.push(bits(8));nbits-=8;}if(nbits>0)bytes.push(bits(nbits));
      if(bytes.length<=6){let n=0;for(let i=bytes.length-1;i>=0;i--)n=n*256+bytes[i];v[2]=n%sizes[2];n=Math.floor(n/sizes[2]);v[1]=n%sizes[1];v[0]=Math.floor(n/sizes[1]);}
      else{let n=0n;for(let i=bytes.length-1;i>=0;i--)n=(n<<8n)|BigInt(bytes[i]);const s2=BigInt(sizes[2]),s1=BigInt(sizes[1]);v[2]=Number(n%s2);n/=s2;v[1]=Number(n%s1);v[0]=Number(n/s1);}
    };
    if(smallidx<FIRST||smallidx>=MAGIC.length)bad('This trajectory is damaged.');
    let smaller=MAGIC[Math.max(FIRST,smallidx-1)]>>1,smallnum=MAGIC[smallidx]>>1,size=MAGIC[smallidx],run=0,i=0,o=0;
    const cur=[0,0,0],prev=[0,0,0];
    const put=c=>{if(o+3>out.length)bad('This trajectory is damaged.');out[o++]=c[0];out[o++]=c[1];out[o++]=c[2];};
    while(i<lsize){
      if(bitsize===0){for(let k=0;k<3;k++)cur[k]=bits(bitsizeint[k]);}else ints(bitsize,sizeint,cur);
      i++;for(let k=0;k<3;k++){cur[k]+=minint[k];prev[k]=cur[k];}
      let step=0;
      if(bits(1)===1){run=bits(5);step=run%3;run-=step;step--;}
      if(run>0){
        for(let k=0;k<run;k+=3){
          ints(smallidx,[size,size,size],cur);i++;
          for(let j=0;j<3;j++)cur[j]+=prev[j]-smallnum;
          if(k===0){for(let j=0;j<3;j++){const t=cur[j];cur[j]=prev[j];prev[j]=t;}put(prev);}
          else for(let j=0;j<3;j++)prev[j]=cur[j];
          put(cur);
        }
      }else put(cur);
      smallidx+=step;
      if(step<0){smallnum=smaller;smaller=smallidx>FIRST?MAGIC[smallidx-1]>>1:0;}
      else if(step>0){smaller=smallnum;smallnum=MAGIC[smallidx]>>1;}
      size=MAGIC[smallidx];
      if(!size)bad('This trajectory is damaged.');
    }
    if(o!==out.length)bad('This trajectory is damaged.');
  }
  function read(buf){
    const v=new DataView(buf);let at=0;const frames=[];let total=0;
    const need=n=>{if(at+n>buf.byteLength)bad('This trajectory is cut off.');};
    const int=()=>{need(4);const x=v.getInt32(at);at+=4;return x;};
    const float=()=>{need(4);const x=v.getFloat32(at);at+=4;return x;};
    while(at<buf.byteLength){
      const magic=int();if(magic!==1995&&magic!==2023)bad(frames.length?'This trajectory is damaged.':'This is not a GROMACS XTC trajectory.');
      const atoms=int(),step=int(),time=float(),box=Array.from({length:9},float);
      if(int()!==atoms||!(atoms>0))bad('This trajectory is damaged.');
      total+=atoms;if(total>3000000)bad('This trajectory is too large to convert here (limit is 3 million atom positions).');
      const xyz=new Float64Array(atoms*3);let digits=null;
      if(atoms<=9){for(let i=0;i<xyz.length;i++)xyz[i]=float()*10;}
      else{
        const precision=float();if(!(precision>0))bad('This trajectory is damaged.');
        const minint=[int(),int(),int()],maxint=[int(),int(),int()];
        const sizeint=maxint.map((m,k)=>m-minint[k]+1);if(sizeint.some(s=>!(s>0)))bad('This trajectory is damaged.');
        let bitsize=0,bitsizeint=null;
        if(sizeint.some(s=>s>0xffffff))bitsizeint=sizeint.map(s=>Math.min(32,s.toString(2).length));
        else bitsize=(BigInt(sizeint[0])*BigInt(sizeint[1])*BigInt(sizeint[2])).toString(2).length;
        const smallidx=int();
        let nbytes;if(magic===2023){need(8);nbytes=Number(v.getBigInt64(at));at+=8;}else nbytes=int();
        if(nbytes<0)bad('This trajectory is damaged.');need(nbytes);
        const ints=new Int32Array(atoms*3);
        unpack(new Uint8Array(buf,at,nbytes),atoms,minint,sizeint,bitsize,bitsizeint,smallidx,ints);
        at+=nbytes+(4-nbytes%4)%4;
        for(let i=0;i<ints.length;i++)xyz[i]=ints[i]/precision*10;
        digits=Math.max(0,Math.ceil(Math.log10(precision))-1);
      }
      frames.push({atoms,step,time,box:box.map(x=>x*10),xyz,digits});
    }
    if(!frames.length)bad('This trajectory holds no frames.');
    return frames;
  }
  const short=v=>{for(let p=1;p<10;p++){const s=Number(v.toPrecision(p));if(Math.fround(s)===Math.fround(v))return s;}return Math.fround(v);};
  function cell(m){
    const e=[m.slice(0,3),m.slice(3,6),m.slice(6,9)],len=e.map(x=>Math.hypot(...x));
    if(len.some(l=>!l))return null;
    const angle=(i,j)=>short(Math.acos((e[i][0]*e[j][0]+e[i][1]*e[j][1]+e[i][2]*e[j][2])/(len[i]*len[j]))*180/Math.PI);
    return [...len.map(short),angle(1,2),angle(0,2),angle(0,1)];
  }
  window.ConvertXtc=async function(file,target){
    if(file.size>100*1024*1024)bad('This file is too large to convert here.');
    const frames=read(await file.arrayBuffer()),out=[];
    const csv=target==='csv';if(csv)out.push('frame,step,time_ps,atom,x,y,z,box_a,box_b,box_c,alpha,beta,gamma\r\n');
    frames.forEach((f,n)=>{
      const bx=cell(f.box),t=short(f.time),num=f.digits===null?short:x=>x.toFixed(f.digits);
      let s=csv?'':f.atoms+'\nframe '+(n+1)+' step '+f.step+' time_ps '+t+(bx?' box '+bx.join(' '):'')+'\n';
      for(let i=0;i<f.atoms;i++){
        const x=num(f.xyz[3*i]),y=num(f.xyz[3*i+1]),z=num(f.xyz[3*i+2]);
        s+=csv?(n+1)+','+f.step+','+t+','+(i+1)+','+x+','+y+','+z+','+(bx?bx.join(','):',,,,,')+'\r\n':'X '+x+' '+y+' '+z+'\n';
        if(s.length>65536){out.push(s);s='';}
      }
      out.push(s);
    });
    return new Blob(out,{type:csv?'text/csv':'chemical/x-xyz'});
  };
})();
