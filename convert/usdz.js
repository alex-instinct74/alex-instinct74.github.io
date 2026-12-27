// Apple AR / Pixar USD models (.usdz, .usdc, .usda) to GLB (with textures), OBJ or STL, using three.js
(function(){
  const bad=m=>{throw Error(m||'This USD model could not be read.');};
  const V='https://cdn.jsdelivr.net/npm/three@0.188.0/';
  let libs;
  const load=()=>libs||(libs=Promise.all([V+'+esm',V+'examples/jsm/loaders/USDLoader.js/+esm',V+'examples/jsm/exporters/GLTFExporter.js/+esm',V+'examples/jsm/exporters/OBJExporter.js/+esm',V+'examples/jsm/exporters/STLExporter.js/+esm'].map(u=>import(u)))
    .then(([T,u,g,o,s])=>({T,USDLoader:u.USDLoader,GLTFExporter:g.GLTFExporter,OBJExporter:o.OBJExporter,STLExporter:s.STLExporter}))
    .catch(()=>{libs=null;throw Error('The 3D engine could not be loaded. Check your connection and try again.');}));
  window.ConvertUsd=async(file,ext,target)=>{
    if(file.size>150<<20)bad('USD models are limited to 150 MB here.');
    const buf=await file.arrayBuffer(),head=new TextDecoder('latin1').decode(buf.slice(0,8));
    const zip=head.startsWith('PK'),crate=head==='PXR-USDC',text=head.startsWith('#usda');
    if(!(zip||crate||text))bad('This is not a USD model.');
    const L=await load(),manager=new L.T.LoadingManager();
    let started=0,finish;const loaded=new Promise(r=>finish=r);
    manager.onStart=()=>{started++;};manager.onLoad=()=>finish();manager.onError=()=>{};
    let scene;
    try{scene=new L.USDLoader(manager).parse(text?new TextDecoder().decode(buf):buf);}
    catch(e){bad('This USD model uses something the reader does not support, or it is damaged.');}
    if(started)await Promise.race([loaded,new Promise(r=>setTimeout(r,30000))]);
    let meshes=0,tris=0;
    scene.updateMatrixWorld(true);
    scene.traverse(o=>{if(o.isMesh&&o.geometry.attributes.position){meshes++;const g=o.geometry;tris+=(g.index?g.index.count:g.attributes.position.count)/3;}});
    if(!meshes)bad(ext==='usdz'||ext==='usd'||crate?'No 3D meshes could be read from this model.':'No meshes were found in this file. Models that only point to other USD files cannot be converted on their own.');
    if(tris>3e6)bad('This model has too many triangles to convert on this device.');
    if(target==='glb'){
      // textures that are not in the file (a lone .usdc pointing at images next to it) are left out
      let dropped=0;
      scene.traverse(o=>{for(const m of [].concat(o.material||[]))for(const k of Object.keys(m)){const t=m[k];if(t&&t.isTexture&&!(t.image&&(t.image.width||t.image.data))){m[k]=null;dropped++;m.needsUpdate=true;}}});
      // models with many big textures are scaled to 1024 px so phones and small computers can finish
      const images=new Set();scene.traverse(o=>{for(const m of [].concat(o.material||[]))for(const k of Object.keys(m))if(m[k]&&m[k].isTexture&&m[k].image)images.add(m[k].image);});
      const out=await new L.GLTFExporter().parseAsync(scene,{binary:true,animations:[],onlyVisible:true,maxTextureSize:images.size>4?1024:4096});
      return new Blob([out],{type:'model/gltf-binary'});
    }
    // OBJ and STL keep the shape only; no output carries animation
    if(target==='obj')return new Blob([new L.OBJExporter().parse(scene)],{type:'model/obj'});
    if(target==='stl')return new Blob([new L.STLExporter().parse(scene,{binary:true})],{type:'model/stl'});
    bad('Unsupported output.');
  };
})();
