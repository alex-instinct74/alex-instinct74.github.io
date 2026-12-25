// Blockbench models (.bbmodel) to textured OBJ (ZIP), plain OBJ or the first texture (PNG), on device
(function(){
  const fail=m=>{throw Error(m);};
  const num=v=>{const x=Number(v);if(!Number.isFinite(x))fail('This model has a broken coordinate.');return x;};
  const vec=a=>a?[num(a[0]||0),num(a[1]||0),num(a[2]||0)]:[0,0,0];
  // rotate about an origin in Blockbench's ZYX order: X first, then Y, then Z
  function turn(p,rot,o){
    let x=p[0]-o[0],y=p[1]-o[1],z=p[2]-o[2],t;
    const [a,b,c]=rot.map(d=>d*Math.PI/180);
    t=y*Math.cos(a)-z*Math.sin(a);z=y*Math.sin(a)+z*Math.cos(a);y=t;
    t=x*Math.cos(b)+z*Math.sin(b);z=-x*Math.sin(b)+z*Math.cos(b);x=t;
    t=x*Math.cos(c)-y*Math.sin(c);y=x*Math.sin(c)+y*Math.cos(c);x=t;
    return [x+o[0],y+o[1],z+o[2]];
  }
  // corners of each cube face as seen from outside: top left, bottom left, bottom right, top right (0 = from, 1 = to)
  const FACES={north:['110','100','000','010'],south:['011','001','101','111'],east:['111','101','100','110'],west:['010','000','001','011'],up:['010','011','111','110'],down:['001','000','100','101']};
  function textures(m){
    return (m.textures||[]).map((t,i)=>{
      const hit=/^data:image\/png;base64,(.*)$/s.exec(t.source||'');if(!hit)return {i,uuid:t.uuid,missing:true};
      let bytes;try{bytes=Uint8Array.from(atob(hit[1]),c=>c.charCodeAt(0));}catch(e){fail('A texture inside this model is damaged.');}
      if(bytes.length<24||bytes[1]!==0x50)fail('A texture inside this model is damaged.');
      const d=new DataView(bytes.buffer),w=d.getUint32(16),h=d.getUint32(20);
      // only these formats give each texture its own UV size; every other one uses the project's
      const own=['free','optifine_entity','optifine_part','image'].includes(m.meta.model_format),res=m.resolution||{};
      const uw=num((own&&t.uv_width)||res.width||w),uh=num((own&&t.uv_height)||res.height||h);
      const frames=Math.round((h/w)/(uh/uw));
      return {i,uuid:t.uuid,bytes,uw,uh,frames:frames>1?frames:1,name:'texture'+i+'.png'};
    });
  }
  function geometry(m,tex){
    const els=new Map();let meshes=0;
    for(const e of m.elements||[]){const k=e.type||'cube';if(k==='cube')els.set(e.uuid,e);else if(k==='mesh'||k==='texture_mesh'||k==='spline'||k==='billboard')meshes++;}
    if(meshes)fail('This model uses freeform meshes or billboards, which are not supported here. Only cube models are.');
    if(!els.size)fail('No cubes were found in this model.');
    if(els.size>20000)fail('This model has too many cubes to convert here.');
    const groups=new Map((m.groups||[]).map(g=>[g.uuid,g])),chain=new Map();
    let seen=0;
    const walk=(list,up,depth)=>{for(const n of list||[]){
      if(++seen>1e5||depth>100)fail('This model is nested too deeply.');
      if(typeof n==='string')chain.set(n,up);
      else{const g=Object.assign({},groups.get(n.uuid),n);walk(n.children,[{r:vec(g.rotation),o:vec(g.origin)},...up],depth+1);}
    }};
    walk(m.outliner,[],0);
    const v=[],vt=[],out=[],used=new Set();let cubes=0,last=null;
    for(const [id,e] of els){
      if(e.export===false)continue;
      const inf=num(e.inflate||0),a=vec(e.from).map(x=>x-inf),b=vec(e.to).map(x=>x+inf),r=vec(e.rotation),o=vec(e.origin);
      if(e.stretch&&vec(e.stretch).some(s=>s!==1))fail('This model uses stretched cubes, which are not supported here.');
      let wrote=false;
      for(const [name,corners] of Object.entries(FACES)){
        const f=(e.faces||{})[name];if(!f||f.texture===null)continue;
        const t=typeof f.texture==='number'?tex[f.texture]:tex.find(x=>x.uuid===f.texture);
        const mat=t&&!t.missing?'texture'+t.i:'untextured';
        if(!wrote){out.push('o cube_'+(++cubes)+'_'+String(e.name||'cube').replace(/[^\w-]+/g,'_').slice(0,60));wrote=true;last=null;}
        if(mat!==last){out.push('usemtl '+mat);last=mat;}
        if(t&&!t.missing)used.add(t);
        const u=f.uv||[0,0,0,0],uv=[[u[0],u[1]],[u[0],u[3]],[u[2],u[3]],[u[2],u[1]]],k=(((f.rotation||0)/90)%4+4)%4;
        const ids=corners.map((c,i)=>{
          let p=turn([c[0]==='1'?b[0]:a[0],c[1]==='1'?b[1]:a[1],c[2]==='1'?b[2]:a[2]],r,o);
          for(const g of chain.get(id)||[])p=turn(p,g.r,g.o);
          v.push('v '+p.map(x=>+(x/16).toFixed(6)).join(' '));
          if(mat==='untextured')return String(v.length);
          const q=uv[(i+k)%4];
          vt.push('vt '+(+(num(q[0])/t.uw).toFixed(6))+' '+(+(1-num(q[1])/t.uh/t.frames).toFixed(6)));
          return v.length+'/'+vt.length;
        });
        out.push('f '+ids.join(' '));
      }
    }
    if(!out.length)fail('Every face in this model is hidden, so there is nothing to export.');
    return {used:[...used],obj:(lib)=>(lib?'mtllib '+lib+'\n':'')+v.concat(vt,out).join('\n')+'\n'};
  }
  window.ConvertBlockbench=async function(file,target){
    if(file.size>48*1024*1024)fail('This file is too large to convert here.');
    let text=await file.text();if(text.charCodeAt(0)===0xfeff)text=text.slice(1);
    if(text.startsWith('<lz>'))fail('This model was saved compressed. Turn off file compression in Blockbench and save it again.');
    let m;try{m=JSON.parse(text);}catch(e){fail('This is not a readable Blockbench model.');}
    if(!m||!m.meta||!m.meta.format_version)fail('This is not a Blockbench model.');
    const tex=textures(m);
    if(target==='png'){const t=tex.find(x=>!x.missing);if(!t)fail('No texture is embedded in this model.');return new Blob([t.bytes],{type:'image/png'});}
    const g=geometry(m,tex);
    if(target==='obj')return new Blob([g.obj()],{type:'model/obj'});
    const zip=new window.JSZip();
    zip.file('model.obj',g.obj('model.mtl'));
    zip.file('model.mtl',g.used.map(t=>'newmtl texture'+t.i+'\nKd 1 1 1\nmap_Kd '+t.name+'\nmap_d '+t.name+'\n').join('')+'newmtl untextured\nKd 0.8 0.8 0.8\n');
    for(const t of tex)if(!t.missing)zip.file(t.name,t.bytes);
    return zip.generateAsync({type:'blob',compression:'DEFLATE'});
  };
})();
