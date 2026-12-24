// ASTM E57 laser-scan point clouds (.e57) to PLY, CSV or XYZ, on device
(function(){
  const fail=m=>{throw Error(m);};
  const damaged='This E57 file is damaged or cut off.';
  window.ConvertE57=async function(file,target){
    if(file.size>384*1024*1024)fail('This scan is too large to convert here.');
    const b=new Uint8Array(await file.arrayBuffer());
    if(b.length<48||String.fromCharCode.apply(null,b.subarray(0,8))!=='ASTM-E57')fail('This is not an E57 point cloud.');
    const head=new DataView(b.buffer,b.byteOffset,48),u64=o=>Number(head.getBigUint64(o,true));
    const xmlAt=u64(24),xmlLength=u64(32),page=u64(40),length=u64(16);
    if(page!==1024||length>b.length)fail(damaged);
    // every page ends with a 4-byte checksum; strip them into one continuous buffer
    const pages=Math.floor(b.length/1024),logical=new Uint8Array(pages*1020);
    for(let i=0;i<pages;i++)logical.set(b.subarray(i*1024,i*1024+1020),i*1020);
    const toLogical=p=>p-Math.floor(p/1024)*4;
    const slice=(at,n)=>{if(!(at>=0&&n>=0&&at+n<=logical.length))fail(damaged);return logical.subarray(at,at+n);};
    const doc=new DOMParser().parseFromString(new TextDecoder().decode(slice(toLogical(xmlAt),xmlLength)),'application/xml');
    if(doc.getElementsByTagName('parsererror').length||!doc.documentElement)fail(damaged);
    const kid=(el,name)=>el&&Array.from(el.children).find(c=>c.nodeName===name);
    const num=(el,d=0)=>{if(!el)return d;const v=Number(el.textContent||0);return Number.isFinite(v)?v:d;};
    const data3D=kid(doc.documentElement,'data3D');
    const scans=data3D?Array.from(data3D.children):[];
    let total=0;
    const specs=scans.map(scan=>{
      const points=kid(scan,'points');if(!points)fail('This E57 has a scan without points.');
      const count=Number(points.getAttribute('recordCount'));total+=count;
      return {scan,points,count,at:Number(points.getAttribute('fileOffset'))};
    });
    if(!total)fail('This E57 holds no scan points (it may only contain images).');
    if(total>(target==='ply'?8e6:4e6))fail('This scan has too many points to convert here'+(target==='ply'?'.':'. Try PLY.'));
    function fields(spec){
      const proto=kid(spec.points,'prototype');if(!proto)fail(damaged);
      return Array.from(proto.children).map(el=>{
        const type=el.getAttribute('type'),a=(n,d)=>el.hasAttribute(n)?el.getAttribute(n):d;
        if(type==='Float')return {name:el.nodeName,float:a('precision','double')==='single'?4:8};
        if(type==='Integer'||type==='ScaledInteger'){
          const min=BigInt(a('minimum','-9223372036854775808')),max=BigInt(a('maximum','9223372036854775807'));
          if(max<min)fail(damaged);
          let range=max-min,width=0;while(range){range>>=1n;width++;}
          return {name:el.nodeName,width,min:Number(min),max:el.hasAttribute('maximum')?Number(max):0,scale:type==='ScaledInteger'?Number(a('scale','1')):1,offset:type==='ScaledInteger'?Number(a('offset','0')):0};
        }
        fail('This E57 stores a point field type that is not supported.');
      });
    }
    function decode(spec,list){
      const start=toLogical(spec.at),h=slice(start,32);if(h[0]!==1)fail(damaged);
      let p=toLogical(Number(new DataView(h.buffer,h.byteOffset,32).getBigUint64(16,true)));
      const chunks=list.map(()=>[]),have=list.map(()=>0);
      const need=list.map(f=>f.float?f.float*spec.count:Math.ceil(f.width*spec.count/8));
      while(have.some((n,i)=>n<need[i])){
        const ph=slice(p,4),type=ph[0],len=(ph[2]|ph[3]<<8)+1;
        if(type===1){
          const q=slice(p,len),n=q[4]|q[5]<<8;if(n!==list.length)fail(damaged);
          let at=6+n*2;
          for(let i=0;i<n;i++){const l=q[6+i*2]|q[7+i*2]<<8;if(at+l>len)fail(damaged);chunks[i].push(q.subarray(at,at+l));have[i]+=l;at+=l;}
        }else if(type!==0&&type!==2)fail(damaged);
        p+=len;
      }
      return list.map((f,i)=>{
        const u=new Uint8Array(have[i]+8);let o=0;for(const c of chunks[i]){u.set(c,o);o+=c.length;}
        const out=new Float64Array(spec.count);
        if(f.float){const d=new DataView(u.buffer);for(let r=0;r<spec.count;r++)out[r]=f.float===4?d.getFloat32(r*4,true):d.getFloat64(r*8,true);}
        else if(f.width<=32){
          const mod=Math.pow(2,f.width);
          for(let r=0;r<spec.count;r++){const bit=r*f.width,at=Math.floor(bit/8),shift=bit%8;let v=0;for(let k=Math.ceil((shift+f.width)/8)-1;k>=0;k--)v=v*256+u[at+k];out[r]=(Math.floor(v/Math.pow(2,shift))%mod+f.min)*f.scale+f.offset;}
        }else{
          for(let r=0;r<spec.count;r++){const bit=r*f.width,at=Math.floor(bit/8),shift=bit%8;let v=0n;for(let k=Math.ceil((shift+f.width)/8)-1;k>=0;k--)v=v*256n+BigInt(u[at+k]);out[r]=(Number((v>>BigInt(shift))&((1n<<BigInt(f.width))-1n))+f.min)*f.scale+f.offset;}
        }
        return out;
      });
    }
    const all=specs.map(spec=>{
      if(!spec.count)return null;
      const list=fields(spec),columns=decode(spec,list),col=n=>{const i=list.findIndex(f=>f.name===n);return i<0?null:columns[i];};
      let X=col('cartesianX'),Y=col('cartesianY'),Z=col('cartesianZ'),invalid=col('cartesianInvalidState');
      if(!X){
        const R=col('sphericalRange'),A=col('sphericalAzimuth'),E=col('sphericalElevation');if(!R||!A||!E)fail('This E57 has no point coordinates.');
        X=R.map((r,i)=>r*Math.cos(E[i])*Math.cos(A[i]));Y=R.map((r,i)=>r*Math.cos(E[i])*Math.sin(A[i]));Z=R.map((r,i)=>r*Math.sin(E[i]));invalid=col('sphericalInvalidState');
      }
      const pose=kid(spec.scan,'pose'),q=kid(pose,'rotation'),t=kid(pose,'translation');
      let w=num(kid(q,'w'),q?0:1),x=num(kid(q,'x')),y=num(kid(q,'y')),z=num(kid(q,'z'));
      const norm=Math.hypot(w,x,y,z)||1;w/=norm;x/=norm;y/=norm;z/=norm;
      const m=[1-2*(y*y+z*z),2*(x*y-z*w),2*(x*z+y*w), 2*(x*y+z*w),1-2*(x*x+z*z),2*(y*z-x*w), 2*(x*z-y*w),2*(y*z+x*w),1-2*(x*x+y*y)];
      const T=[num(kid(t,'x')),num(kid(t,'y')),num(kid(t,'z'))];
      const limits=kid(spec.scan,'colorLimits');
      const color=(name,tag)=>{const c=col(name);if(!c)return null;
        // without colorLimits the field's own range tells 8-bit from 16-bit colour
        const field=list.find(f=>f.name===name),max=num(kid(limits,tag),field.max>255?field.max:255)||255;return c.map(v=>Math.max(0,Math.min(255,Math.round(max===255?v:v*255/max))));};
      return {count:spec.count,X,Y,Z,invalid,m,T,I:col('intensity'),r:color('colorRed','colorRedMaximum'),g:color('colorGreen','colorGreenMaximum'),b:color('colorBlue','colorBlueMaximum')};
    }).filter(Boolean);
    const hasColor=all.some(s=>s.r&&s.g&&s.b),hasI=all.some(s=>s.I);
    let kept=0;for(const s of all)for(let i=0;i<s.count;i++)if(!s.invalid||s.invalid[i]!==1&&s.invalid[i]!==2)kept++;
    const each=fn=>{all.forEach((s,k)=>{for(let i=0;i<s.count;i++){if(s.invalid&&(s.invalid[i]===1||s.invalid[i]===2))continue;const a=s.X[i],c=s.Y[i],d=s.Z[i],m=s.m;fn(m[0]*a+m[1]*c+m[2]*d+s.T[0],m[3]*a+m[4]*c+m[5]*d+s.T[1],m[6]*a+m[7]*c+m[8]*d+s.T[2],s,i,k);}});};
    if(target==='ply'){
      const size=24+(hasI?4:0)+(hasColor?3:0),data=new ArrayBuffer(kept*size),v=new DataView(data);let o=0;
      each((x,y,z,s,i)=>{v.setFloat64(o,x,true);v.setFloat64(o+8,y,true);v.setFloat64(o+16,z,true);o+=24;if(hasI){v.setFloat32(o,s.I?s.I[i]:0,true);o+=4;}if(hasColor){v.setUint8(o++,s.r?s.r[i]:0);v.setUint8(o++,s.g?s.g[i]:0);v.setUint8(o++,s.b?s.b[i]:0);}});
      const header='ply\nformat binary_little_endian 1.0\nelement vertex '+kept+'\nproperty double x\nproperty double y\nproperty double z\n'+(hasI?'property float intensity\n':'')+(hasColor?'property uchar red\nproperty uchar green\nproperty uchar blue\n':'')+'end_header\n';
      return new Blob([header,data],{type:'application/octet-stream'});
    }
    const csv=target==='csv',sep=csv?',':' ',out=[];let s=csv?'scan,x,y,z'+(hasI?',intensity':'')+(hasColor?',red,green,blue':'')+'\n':'';
    const n=v=>+v.toPrecision(12);
    each((x,y,z,p,i,k)=>{
      s+=(csv?(k+1)+',':'')+n(x)+sep+n(y)+sep+n(z);
      if(csv&&hasI)s+=','+(p.I?+p.I[i].toPrecision(9):'');
      if(hasColor)s+=sep+(p.r?p.r[i]:'')+sep+(p.g?p.g[i]:'')+sep+(p.b?p.b[i]:'');
      s+='\n';if(s.length>1<<20){out.push(new Blob([s]));s='';}
    });
    out.push(s);return new Blob(out,{type:csv?'text/csv':'text/plain'});
  };
})();
