// 3D Gaussian splats: Niantic .spz (versions 2-4) to PLY or .splat, and .splat to PLY
(function(){
  const bad=m=>{throw Error(m||'This splat file is damaged or cut off.');};
  const MAXN=4000000,SH_DIM=[0,3,8,15,24],C0=0.28209479177387814;
  // signs that turn SPZ's right-up-back axes into the right-down-front axes PLY splats use
  const SH_FLIP=[-1,-1,1,-1,1,1,-1,1,-1,1,-1,-1,1,-1,1];
  async function gunzip(bytes,limit){
    const reader=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip')).getReader(),parts=[];let size=0;
    try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>limit)bad('This splat file is too large to convert here.');parts.push(value);}}
    catch(e){if(/too large/.test(e.message))throw e;bad();}
    return new Uint8Array(await new Blob(parts).arrayBuffer());
  }
  async function unpack(bytes){
    const view=b=>new DataView(b.buffer,b.byteOffset,b.byteLength);
    const gz=bytes[0]===31&&bytes[1]===139;
    let b=gz?await gunzip(bytes,600e6):bytes;
    if(b.length<16||view(b).getUint32(0,true)!==0x5053474e)bad('This is not a Gaussian splat .spz file.');
    const d=view(b),version=d.getUint32(4,true),n=d.getUint32(8,true),degree=b[12],bits=b[13];
    if(version===1||version>4)bad('SPZ version '+version+' is not supported.');
    if(!n||n>MAXN)bad('This file holds no splats, or too many to convert here (4 million limit).');
    if(degree>3)bad('Spherical harmonics above degree 3 are not supported.');
    if(bits>23)bad();
    const rot=version>=3?4:3,sizes=[n*9,n,n*3,n*3,n*rot,n*SH_DIM[degree]*3];
    const parts=[];
    if(version<4){
      let p=16;for(const s of sizes){if(p+s>b.length)bad();parts.push(b.subarray(p,p+s));p+=s;}
    }else{
      if(gz||b.length<32)bad();
      const count=b[15],toc=d.getUint32(16,true),want=sizes.filter(Boolean).length;
      if(count!==want||toc<32||toc+16*count>b.length)bad();
      let zstd;try{zstd=await (window.__zstd||import('https://cdn.jsdelivr.net/npm/fzstd@0.1.1/+esm'));}catch(e){bad('Could not load the zstd library. Check your connection and try again.');}
      let p=toc+16*count,i=0;
      for(const s of sizes){
        if(!s){parts.push(new Uint8Array(0));continue;}
        const c=Number(d.getBigUint64(toc+16*i,true)),u=Number(d.getBigUint64(toc+16*i+8,true));i++;
        if(u!==s||p+c>b.length)bad();
        let out;try{out=zstd.decompress(b.subarray(p,p+c),new Uint8Array(s));}catch(e){bad();}
        if(out.length!==s)bad();parts.push(out);p+=c;
      }
    }
    return {n,degree,bits,version,parts};
  }
  const logit=a=>{const x=Math.min(1-1/1024,Math.max(1/1024,a/255));return Math.log(x/(1-x));};
  function plyHeader(n,rest){
    const names=['x','y','z','nx','ny','nz','f_dc_0','f_dc_1','f_dc_2'];
    for(let i=0;i<rest;i++)names.push('f_rest_'+i);
    names.push('opacity','scale_0','scale_1','scale_2','rot_0','rot_1','rot_2','rot_3');
    return 'ply\nformat binary_little_endian 1.0\nelement vertex '+n+'\n'+names.map(x=>'property float '+x+'\n').join('')+'end_header\n';
  }
  // one splat: position, log scale, quaternion (x,y,z,w), DC colour, opacity byte
  function reader(s){
    const {parts:[pos,alpha,color,scale,rot,sh],bits,version}=s,unit=1/(1<<bits),q=[0,0,0,0];
    return function(i,g){
      for(let k=0;k<3;k++){const o=i*9+k*3;let v=pos[o]|pos[o+1]<<8|pos[o+2]<<16;if(v&0x800000)v-=0x1000000;g.p[k]=v*unit*(k?-1:1);g.s[k]=scale[i*3+k]/16-10;g.c[k]=(color[i*3+k]/255-0.5)/0.15;}
      g.a=alpha[i];
      if(version>=3){
        let c=(rot[4*i]|rot[4*i+1]<<8|rot[4*i+2]<<16|rot[4*i+3]<<24)>>>0;const big=c>>>30;let sum=0;
        for(let k=3;k>=0;k--)if(k!==big){let v=Math.SQRT1_2*(c&511)/511;if(c&512)v=-v;c>>>=10;q[k]=v;sum+=v*v;}
        q[big]=Math.sqrt(Math.max(0,1-sum));
      }else{let sum=0;for(let k=0;k<3;k++){q[k]=rot[3*i+k]/127.5-1;sum+=q[k]*q[k];}q[3]=Math.sqrt(Math.max(0,1-sum));}
      g.q[0]=q[0];g.q[1]=-q[1];g.q[2]=-q[2];g.q[3]=q[3];
    };
  }
  async function spz(bytes,target){
    const s=await unpack(bytes),read=reader(s),g={p:[0,0,0],s:[0,0,0],c:[0,0,0],q:[0,0,0,0],a:0},{n}=s,dim=SH_DIM[s.degree],sh=s.parts[5];
    if(target==='splat'){
      const out=new ArrayBuffer(n*32),f=new Float32Array(out),u=new Uint8ClampedArray(out);
      for(let i=0;i<n;i++){
        read(i,g);for(let k=0;k<3;k++){f[i*8+k]=g.p[k];f[i*8+3+k]=Math.exp(g.s[k]);u[i*32+24+k]=(0.5+C0*g.c[k])*255;}
        u[i*32+27]=g.a;const L=Math.hypot(...g.q)||1;
        [g.q[3],g.q[0],g.q[1],g.q[2]].forEach((v,k)=>u[i*32+28+k]=v/L*128+128);
      }
      return new Blob([out],{type:'application/octet-stream'});
    }
    const width=17+dim*3,chunks=[plyHeader(n,dim*3)];
    for(let start=0;start<n;start+=100000){
      const rows=Math.min(100000,n-start),f=new Float32Array(rows*width);
      for(let r=0;r<rows;r++){
        const i=start+r;read(i,g);let o=r*width;
        f.set(g.p,o);f.set(g.c,o+6);o+=9;
        for(let ch=0;ch<3;ch++)for(let j=0;j<dim;j++)f[o++]=(sh[(i*dim+j)*3+ch]-128)/128*SH_FLIP[j];
        f[o++]=logit(g.a);f.set(g.s,o);o+=3;f[o]=g.q[3];f[o+1]=g.q[0];f[o+2]=g.q[1];f[o+3]=g.q[2];
      }
      chunks.push(f);
    }
    return new Blob(chunks,{type:'application/octet-stream'});
  }
  function splat(buffer){
    if(!buffer.byteLength||buffer.byteLength%32)bad('This is not a .splat file: its size is not a whole number of 32-byte splats.');
    const n=buffer.byteLength/32;if(n>MAXN)bad('Too many splats to convert here (4 million limit).');
    const f=new Float32Array(buffer),u=new Uint8Array(buffer),chunks=[plyHeader(n,0)];
    for(let start=0;start<n;start+=100000){
      const rows=Math.min(100000,n-start),out=new Float32Array(rows*17);
      for(let r=0;r<rows;r++){
        const i=start+r,o=r*17;
        for(let k=0;k<3;k++){
          const p=f[i*8+k],size=f[i*8+3+k];
          if(!Number.isFinite(p)||!(size>=0&&size<Infinity))bad('This is not a .splat file: it holds values that are not positions and sizes.');
          out[o+k]=p;out[o+6+k]=(u[i*32+24+k]/255-0.5)/C0;out[o+10+k]=Math.log(Math.max(size,1e-12));
        }
        out[o+9]=logit(u[i*32+27]);
        const q=[0,1,2,3].map(k=>(u[i*32+28+k]-128)/128),L=Math.hypot(...q)||1;
        for(let k=0;k<4;k++)out[o+13+k]=q[k]/L;
      }
      chunks.push(out);
    }
    return new Blob(chunks,{type:'application/octet-stream'});
  }
  window.ConvertSplat=async function(file,target){
    if(file.size>300e6)bad('This splat file is too large to convert here.');
    const buffer=await file.arrayBuffer();
    return /\.splat$/i.test(file.name)?splat(buffer):spz(new Uint8Array(buffer),target);
  };
})();
