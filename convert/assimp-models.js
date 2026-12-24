// Older game and 3D-tool model formats to OBJ or STL using the Open Asset Import Library, on device
(function(){
  const fail=m=>{throw Error(m);};
  const unreadable='Could not read this model. It may be damaged, need companion files, or be a variant that is not supported.';
  window.ConvertAssimp=async function(file,target){
    if(file.size>64*1024*1024)fail('This model is too large to convert here.');
    const bytes=new Uint8Array(await file.arrayBuffer());
    // a fresh engine each time: a damaged file can leave the previous one unusable
    const ajs=await window.assimpjs({locateFile:()=>'assimpjs.wasm?v=0.0.10'});
    const run=format=>{
      try{
        const list=new ajs.FileList();list.AddFile(file.name,bytes);
        const r=ajs.ConvertFileList(list,format);
        if(!r.IsSuccess()||!r.FileCount())fail(unreadable);
        const out=[];for(let i=0;i<r.FileCount();i++)out.push(r.GetFile(i).GetContent().slice());
        return out;
      }catch(e){fail(unreadable);}
    };
    const text=new TextDecoder().decode(run('assjson')[0]).replace(/[\u0000-\u001f]/g,' ');
    let scene;try{scene=JSON.parse(text);}catch(e){fail(unreadable);}
    const meshes=scene.meshes||[],verts=[],faces=[],groups=[];let visits=0;
    const mul=(a,b)=>{const o=new Array(16);for(let r=0;r<4;r++)for(let c=0;c<4;c++)o[r*4+c]=a[r*4]*b[c]+a[r*4+1]*b[4+c]+a[r*4+2]*b[8+c]+a[r*4+3]*b[12+c];return o;};
    function walk(node,parent,depth){
      if(depth>200||++visits>100000)fail('This model is too large to convert here.');
      const m=node.transformation?mul(parent,node.transformation):parent;
      const det=m[0]*(m[5]*m[10]-m[6]*m[9])-m[1]*(m[4]*m[10]-m[6]*m[8])+m[2]*(m[4]*m[9]-m[5]*m[8]);
      for(const index of node.meshes||[]){
        const mesh=meshes[index];if(!mesh)continue;
        const base=verts.length,v=mesh.vertices||[],count=v.length/3;
        const usable=(mesh.faces||[]).filter(f=>f.length>=3);if(!usable.length)continue;
        if(base+count>3e6||faces.length+usable.length>2e6)fail('This model is too large to convert here.');
        for(let i=0;i<count;i++){const x=v[i*3],y=v[i*3+1],z=v[i*3+2];const p=[m[0]*x+m[1]*y+m[2]*z+m[3],m[4]*x+m[5]*y+m[6]*z+m[7],m[8]*x+m[9]*y+m[10]*z+m[11]];if(!p.every(Number.isFinite))fail(unreadable);verts.push(p);}
        groups.push({name:String(node.name||mesh.name||'mesh').replace(/\s+/g,'_')||'mesh',face:faces.length});
        for(const f of usable){if(f.some(i=>!(i>=0&&i<count)))fail(unreadable);const g=f.map(i=>base+i);if(det<0)g.reverse();faces.push(g);}
      }
      for(const c of node.children||[])walk(c,m,depth+1);
    }
    if(scene.rootnode)walk(scene.rootnode,[1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1],0);
    if(!faces.length)fail('No polygon meshes were found in this model.');
    const num=v=>+v.toPrecision(9),out=[];
    if(target==='obj'){
      let g=0;out.push('# geometry only\n');
      for(const p of verts)out.push('v '+num(p[0])+' '+num(p[1])+' '+num(p[2])+'\n');
      faces.forEach((f,i)=>{while(g<groups.length&&groups[g].face===i)out.push('o '+groups[g++].name+'\n');out.push('f '+f.map(i=>i+1).join(' ')+'\n');});
    }else{
      out.push('solid model\n');let size=0;
      for(const f of faces)for(let k=1;k+1<f.length;k++){
        const A=verts[f[0]],B=verts[f[k]],C=verts[f[k+1]],u=[B[0]-A[0],B[1]-A[1],B[2]-A[2]],w=[C[0]-A[0],C[1]-A[1],C[2]-A[2]];
        const n=[u[1]*w[2]-u[2]*w[1],u[2]*w[0]-u[0]*w[2],u[0]*w[1]-u[1]*w[0]],l=Math.hypot(...n)||1;
        if(++size>1.5e6)fail('This model has too many triangles for STL here. Try OBJ.');
        out.push('facet normal '+n.map(x=>num(x/l)).join(' ')+'\n outer loop\n'+[A,B,C].map(p=>'  vertex '+p.map(num).join(' ')+'\n').join('')+' endloop\nendfacet\n');
      }
      out.push('endsolid model\n');
    }
    return new Blob(out,{type:target==='obj'?'text/plain':'model/stl'});
  };
})();
