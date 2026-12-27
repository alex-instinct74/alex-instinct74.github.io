// IFC building models (BIM) to Wavefront OBJ (with colors) or binary STL, using the web-ifc engine
(function(){
  const bad=m=>{throw Error(m||'This IFC file could not be read.');};
  const BASE='https://cdn.jsdelivr.net/npm/web-ifc@0.0.66/';
  let ready;
  function engine(){
    if(!ready)ready=(async()=>{
      const api=new window.WebIFC.IfcAPI();api.SetWasmPath(BASE,true);await api.Init(undefined,true);
      api.SetLogLevel&&api.SetLogLevel(window.WebIFC.LogLevel.LOG_LEVEL_OFF);
      return api;
    })().catch(e=>{ready=null;throw Error('The IFC engine could not be loaded. Check your connection and try again.');});
    return ready;
  }
  window.ConvertIfc=async(file,target)=>{
    if(file.size>150<<20)bad('IFC models are limited to 150 MB here.');
    const data=new Uint8Array(await file.arrayBuffer());
    const head=new TextDecoder('latin1').decode(data.subarray(0,200));
    if(!head.includes('ISO-10303-21'))bad('This is not an IFC model (IFC files are STEP text starting with ISO-10303-21).');
    const api=await engine();
    const model=api.OpenModel(data,{COORDINATE_TO_ORIGIN:true});
    if(model<0)bad();
    const parts=[];let tris=0;
    try{
      api.StreamAllMeshes(model,mesh=>{
        const list=mesh.geometries;
        for(let i=0;i<list.size();i++){
          const placed=list.get(i),g=api.GetGeometry(model,placed.geometryExpressID);
          const v=api.GetVertexArray(g.GetVertexData(),g.GetVertexDataSize()),idx=api.GetIndexArray(g.GetIndexData(),g.GetIndexDataSize());
          const m=placed.flatTransformation,pos=new Float64Array(v.length/2);
          for(let j=0;j<v.length/6;j++){
            const x=v[j*6],y=v[j*6+1],z=v[j*6+2];
            for(let k=0;k<3;k++)pos[j*3+k]=m[k]*x+m[4+k]*y+m[8+k]*z+m[12+k];
          }
          const flip=m[0]*(m[5]*m[10]-m[6]*m[9])-m[4]*(m[1]*m[10]-m[2]*m[9])+m[8]*(m[1]*m[6]-m[2]*m[5])<0;
          const index=idx.slice();
          if(flip)for(let t=0;t<index.length;t+=3){const s=index[t+1];index[t+1]=index[t+2];index[t+2]=s;}
          tris+=index.length/3;if(tris>3e6)bad('This model has too many triangles to convert on this device.');
          if(index.length)parts.push({id:mesh.expressID,pos,index,c:placed.color});
          g.delete&&g.delete();
        }
      });
    }finally{api.CloseModel(model);}
    if(!tris)bad('No 3D geometry was found in this IFC file.');
    if(target==='stl'){
      // STL is conventionally Z-up, the model comes out of the engine Y-up
      const out=new DataView(new ArrayBuffer(84+tris*50));out.setUint32(80,tris,true);let at=84;
      for(const p of parts)for(let t=0;t<p.index.length;t+=3){
        const q=[0,1,2].map(n=>{const i=p.index[t+n]*3;return [p.pos[i],-p.pos[i+2],p.pos[i+1]];});
        const a=q[1].map((x,k)=>x-q[0][k]),b=q[2].map((x,k)=>x-q[0][k]);
        const nr=[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]],len=Math.hypot(...nr)||1;
        for(const x of nr){out.setFloat32(at,x/len,true);at+=4;}
        for(const c of q)for(const x of c){out.setFloat32(at,x,true);at+=4;}
        at+=2;
      }
      return new Blob([out],{type:'model/stl'});
    }
    if(target!=='obj')bad('Unsupported output.');
    // one OBJ file, with each surface color written after its vertices (read by most 3D viewers)
    const chunks=['# Converted from IFC. Units are metres, Y is up.\n'];let base=1;
    const n=x=>+x.toFixed(5);
    for(const p of parts){
      let s='o ifc_'+p.id+'\n';const color=p.c?' '+n(p.c.x)+' '+n(p.c.y)+' '+n(p.c.z):'';
      for(let i=0;i<p.pos.length;i+=3)s+='v '+n(p.pos[i])+' '+n(p.pos[i+1])+' '+n(p.pos[i+2])+color+'\n';
      for(let t=0;t<p.index.length;t+=3)s+='f '+(base+p.index[t])+' '+(base+p.index[t+1])+' '+(base+p.index[t+2])+'\n';
      base+=p.pos.length/3;chunks.push(s);
    }
    return new Blob(chunks,{type:'model/obj'});
  };
})();
