// Rhino .3dm models to OBJ or STL, using McNeel's rhino3dm (MIT). Uses the meshes saved in the file.
(function(){
  const bad=m=>{throw Error(m);};
  const BASE='https://cdn.jsdelivr.net/npm/rhino3dm@8.17.0/';
  let lib;
  const load=()=>lib||(lib=import(BASE+'rhino3dm.module.min.js').then(m=>m.default({locateFile:f=>BASE+f}))
    .catch(()=>{lib=null;throw Error('The Rhino reader could not be loaded. Check your connection and try again.');}));
  window.ConvertRhino=async(file,target)=>{
    if(file.size>100<<20)bad('Rhino files are limited to 100 MB here.');
    const bytes=new Uint8Array(await file.arrayBuffer());
    if(String.fromCharCode(...bytes.subarray(0,24))!=='3D Geometry File Format ')bad('This is not a Rhino .3dm file.');
    const R=await load(),doc=R.File3dm.fromByteArray(bytes);
    if(!doc)bad('This Rhino file could not be read. It may be damaged or from a newer Rhino version.');
    const objects=doc.objects(),T=R.ObjectType,meshes=[];let missing=0,surfaces=0,triangles=0;
    const add=mesh=>{
      if(!mesh)return false;
      const d=mesh.toThreejsJSON().data,p=d.attributes.position.array,index=d.index&&d.index.array;
      if(!index||!index.length)return false;
      meshes.push({p,index});triangles+=index.length/3;
      if(triangles>3e6)bad('This model has more than 3 million triangles, too many for the browser.');
      return true;
    };
    for(let i=0;i<objects.count;i++){
      const o=objects.get(i);
      if(o.attributes().isInstanceDefinitionObject)continue;
      const g=o.geometry(),type=g.objectType;
      if(type===T.Mesh){surfaces++;if(!add(g))missing++;}
      else if(type===T.Brep){
        const faces=g.faces();
        for(let j=0;j<faces.count;j++){surfaces++;if(!add(faces.get(j).getMesh(R.MeshType.Any)))missing++;}
      }else if(type===T.Extrusion){surfaces++;if(!add(g.getMesh(R.MeshType.Any)))missing++;}
      else if(type===T.SubD||type===T.Surface){surfaces++;missing++;}
      else if(type===T.InstanceReference)bad('This model uses blocks, which this page cannot place yet. In Rhino, run ExplodeBlock, save and try again.');
    }
    doc.delete();
    if(!surfaces)bad('This file has no surfaces or meshes (only curves, points or notes), so there is nothing to export.');
    if(missing)bad(missing+' of '+surfaces+' surfaces have no saved mesh, so the export would be incomplete. In Rhino, switch to a Shaded view and save (not "Save Small"), or export the mesh from Rhino.');
    const num=v=>+v.toFixed(6);
    if(target==='obj'){
      const out=['# converted from Rhino .3dm (Z up, model units)'];let base=1,n=0;
      for(const m of meshes){
        out.push('o mesh'+(++n));
        for(let i=0;i<m.p.length;i+=3)out.push('v '+num(m.p[i])+' '+num(m.p[i+1])+' '+num(m.p[i+2]));
        for(let i=0;i<m.index.length;i+=3){const a=m.index[i]+base,b=m.index[i+1]+base,c=m.index[i+2]+base;out.push('f '+a+' '+b+' '+c);}
        base+=m.p.length/3;
      }
      return new Blob([out.join('\n')+'\n'],{type:'model/obj'});
    }
    const buf=new ArrayBuffer(84+triangles*50),dv=new DataView(buf);dv.setUint32(80,triangles,true);let o=84;
    for(const m of meshes)for(let i=0;i<m.index.length;i+=3){
      const v=[m.index[i],m.index[i+1],m.index[i+2]].map(k=>[m.p[k*3],m.p[k*3+1],m.p[k*3+2]]);
      const a=v[1].map((x,k)=>x-v[0][k]),b=v[2].map((x,k)=>x-v[0][k]);
      const n=[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]],len=Math.hypot(...n)||1;
      [n.map(x=>x/len),...v].forEach(row=>row.forEach(x=>{dv.setFloat32(o,x,true);o+=4;}));o+=2;
    }
    return new Blob([buf],{type:'model/stl'});
  };
})();
