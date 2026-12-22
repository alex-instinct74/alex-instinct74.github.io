/* Static 3D Studio edit-mesh reader. Only stored triangle geometry is exported. */
(()=>{
  'use strict';
  const LIMIT=24*1024*1024, MAX=300000;
  function parse(buffer,yUp){
    const b=new DataView(buffer), raw=new Uint8Array(buffer);
    const err=()=>Error('Not a complete supported 3DS mesh file.');
    const u16=p=>b.getUint16(p,true), u32=p=>b.getUint32(p,true), f32=p=>b.getFloat32(p,true);
    if(raw.length<6||u16(0)!==0x4d4d||u32(2)!==raw.length)throw err();
    const out=[];
    let visited=0,sawEditor=false;
    function chunks(start,end,handle){
      for(let p=start;p<end;){
        if(p+6>end||++visited>120000)throw err();
        const id=u16(p), n=u32(p+2);
        if(n<6||n>end-p)throw err();
        handle(id,p+6,p+n);p+=n;
      }
    }
    function mesh(start,end){
      let v=null,t=null;
      chunks(start,end,(id,p,z)=>{
        if(id===0x4110){
          if(v||p+2>z)throw err();
          const n=u16(p); if(p+2+n*12!==z)throw err();
          v=new Float32Array(n*3);
          for(let i=0;i<v.length;i++){
            const x=f32(p+2+i*4);if(!Number.isFinite(x)||Math.abs(x)>1e20)throw Error('3DS mesh coordinates exceed the supported range.');v[i]=x;
          }
        }else if(id===0x4120){
          if(t||p+2>z)throw err();
          const n=u16(p),last=p+2+n*8;if(last>z)throw err();
          t=new Uint16Array(n*3);
          for(let i=0;i<n;i++)for(let k=0;k<3;k++)t[i*3+k]=u16(p+2+i*8+k*2);
          chunks(last,z,()=>{});
        }
      });
      if(!t?.length)return;
      if(!v?.length)throw err();
      if(out.length+t.length*3>MAX*9)throw Error('3DS mesh exports are limited to 300,000 triangles.');
      for(const k of t){
        const j=k*3;if(j+2>=v.length)throw Error('3DS face references a missing vertex.');
        if(yUp)out.push(v[j],v[j+2],-v[j+1]); else out.push(v[j],v[j+1],v[j+2]);
      }
    }
    chunks(6,raw.length,(id,p,z)=>{
      if(id!==0x3d3d)return;
      if(sawEditor)throw err();sawEditor=true;
      chunks(p,z,(id,p,z)=>{
        if(id!==0x4000)return;
        let endName=p;while(endName<z&&raw[endName]&&endName-p<1024)endName++;
        if(endName>=z||raw[endName]!==0)throw err();
        chunks(endName+1,z,(id,p,z)=>{if(id===0x4100)mesh(p,z);});
      });
    });
    if(!sawEditor||!out.length)throw Error('No editable 3DS triangle mesh was found.');
    return {pos:Float32Array.from(out)};
  }
  window.Convert3dsMesh=async function(file,yUp){
    if(file.size>LIMIT)throw Error('3DS mesh files are limited to 24 MB.');
    return parse(await file.arrayBuffer(),yUp);
  };
})();
