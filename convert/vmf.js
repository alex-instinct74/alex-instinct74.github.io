// Valve Hammer map sources (.vmf) to OBJ or binary STL geometry, built on this device.
// Brushes and displacement terrain are exported; models, textures and lighting are not.
(function(){
  const bad=m=>{throw Error(m||'No brush geometry was found in this map.');};
  function parse(src){
    const re=/"((?:[^"\\]|\\.)*)"|([{}])|\/\/[^\n]*|([^\s{}"]+)/g;
    const root={name:'',keys:{},blocks:[]},stack=[root];
    let m,pending=null,key=null;
    while((m=re.exec(src))){
      const top=stack[stack.length-1];
      if(m[2]==='{'){if(pending===null&&key===null)bad('This is not a readable Hammer map.');const b={name:(pending??key).toLowerCase(),keys:{},blocks:[]};top.blocks.push(b);stack.push(b);pending=key=null;if(stack.length>40)bad();}
      else if(m[2]==='}'){if(stack.length===1)bad('This is not a readable Hammer map.');stack.pop();pending=key=null;}
      else if(m[1]!==undefined){if(key===null)key=m[1];else{top.keys[key.toLowerCase()]=m[1];key=null;}pending=null;}
      else if(m[3]!==undefined){pending=m[3];key=null;}
    }
    return root;
  }
  const sub=(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]],add=(a,b)=>[a[0]+b[0],a[1]+b[1],a[2]+b[2]],mul=(a,s)=>[a[0]*s,a[1]*s,a[2]*s];
  const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2],cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
  const unit=a=>{const l=Math.hypot(a[0],a[1],a[2]);return l?mul(a,1/l):[0,0,0];};
  const nums=s=>(s.match(/-?\d+(?:\.\d+)?(?:[eE][-+]?\d+)?/g)||[]).map(Number);
  function clip(poly,n,d){
    const out=[],E=0.01;
    for(let i=0;i<poly.length;i++){
      const a=poly[i],b=poly[(i+1)%poly.length],x=dot(n,a)-d,y=dot(n,b)-d;
      if(x<=E)out.push(a);
      if((x>E&&y<-E)||(x<-E&&y>E))out.push(add(a,mul(sub(b,a),x/(x-y))));
    }
    return out;
  }
  // one polygon per side, wound counter-clockwise when seen from outside
  function polygons(sides){
    const planes=[];
    for(const s of sides){
      const p=nums(s.keys.plane||'');if(p.length!==9)return null;
      const a=p.slice(0,3),b=p.slice(3,6),c=p.slice(6),n=unit(cross(sub(a,b),sub(c,b)));
      if(!(Math.hypot(...n)>0.5))continue;
      planes.push({side:s,n,d:dot(n,b),p:b});
    }
    if(planes.length<4)return null;
    return planes.map((f,i)=>{
      const h=Math.abs(f.n[2])<0.9?[0,0,1]:[1,0,0],u=unit(cross(h,f.n)),v=cross(f.n,u),R=262144;
      const o=sub(f.p,mul(f.n,dot(f.n,f.p)-f.d));
      let poly=[add(o,add(mul(u,-R),mul(v,-R))),add(o,add(mul(u,R),mul(v,-R))),add(o,add(mul(u,R),mul(v,R))),add(o,add(mul(u,-R),mul(v,R)))];
      for(let j=0;j<planes.length&&poly.length>2;j++)if(j!==i)poly=clip(poly,planes[j].n,planes[j].d);
      const clean=poly.filter((p,k)=>Math.hypot(...sub(p,poly[(k+1)%poly.length]))>0.01);
      return {side:f.side,n:f.n,poly:clean};
    }).filter(f=>f.poly.length>2);
  }
  function displacement(face,info,emit){
    const power=+info.keys.power|0;if(power<1||power>4||face.poly.length!==4)return false;
    const n=1<<power,start=nums(info.keys.startposition||''),elevation=+info.keys.elevation||0;
    // Hammer lists a face clockwise; rows run from the start corner to the next one
    const cw=[...face.poly].reverse();
    let s=0,best=Infinity;cw.forEach((p,i)=>{const d=Math.hypot(...sub(p,start.length===3?start:cw[0]));if(d<best){best=d;s=i;}});
    const [a,b,c,d]=[0,1,2,3].map(i=>cw[(s+i)%4]);
    const rows=name=>{const block=info.blocks.find(x=>x.name===name);return i=>nums(block?.keys['row'+i]||'');};
    const normals=rows('normals'),dist=rows('distances'),offsets=rows('offsets');
    const grid=[];
    for(let i=0;i<=n;i++){
      const left=add(a,mul(sub(b,a),i/n)),right=add(d,mul(sub(c,d),i/n)),N=normals(i),D=dist(i),O=offsets(i),row=[];
      for(let j=0;j<=n;j++){
        let p=add(left,mul(sub(right,left),j/n));
        p=add(p,mul(face.n,elevation));
        if(O.length>=(j+1)*3)p=add(p,O.slice(j*3,j*3+3));
        if(N.length>=(j+1)*3)p=add(p,mul(N.slice(j*3,j*3+3),D[j]||0));
        row.push(p);
      }
      grid.push(row);
    }
    for(let i=0;i<n;i++)for(let j=0;j<n;j++){
      const q=[grid[i][j],grid[i][j+1],grid[i+1][j+1],grid[i+1][j]];
      if((i+j)%2){emit([q[0],q[1],q[3]]);emit([q[1],q[2],q[3]]);}else{emit([q[0],q[1],q[2]]);emit([q[0],q[2],q[3]]);}
    }
    return true;
  }
  function read(text){
    const root=parse(text);
    const solids=[];
    for(const e of root.blocks){
      if(e.name!=='world'&&e.name!=='entity')continue;
      const walk=b=>{for(const c of b.blocks){if(c.name==='solid')solids.push(c);else if(c.name==='hidden'||c.name==='group'){if(c.name!=='hidden')walk(c);}}};
      walk(e);
    }
    const faces=[];let count=0,used=0,skipped=0,displaced=0;
    for(const s of solids){
      const sides=s.blocks.filter(b=>b.name==='side');
      // trigger, clip, sky and similar tool brushes are not part of the visible map
      if(sides.length&&sides.every(x=>/^tools[\/\\](?!toolsnodraw|toolsblack(?!_?light))/i.test(x.keys.material||''))){skipped++;continue;}
      const polys=polygons(sides);if(!polys){skipped++;continue;}
      const terrain=polys.filter(f=>f.side.blocks.some(b=>b.name==='dispinfo'));
      used++;
      for(const f of terrain.length?terrain:polys){
        const material=(f.side.keys.material||'none').replace(/\s+/g,'_');
        const emit=pts=>{faces.push({material,pts,solid:used});count+=pts.length-2;if(count>1500000)bad('This map has too much geometry to convert here.');};
        const info=f.side.blocks.find(b=>b.name==='dispinfo');
        if(info&&displacement(f,info,emit))displaced++;else emit(f.poly);
      }
    }
    if(!faces.length)bad();
    return {faces,used,skipped,displaced,triangles:count};
  }
  const r=v=>{const x=Math.round(v*1000)/1000;return x===0?0:x;};
  function obj(m){
    const out=['# Converted from a Hammer map. Units are Hammer units; Y is up.','# '+m.used+' brushes, '+m.displaced+' displacement surfaces, '+m.skipped+' tool or invalid brushes left out'],index=new Map(),lines=[];
    const vertex=p=>{const k=r(p[0])+' '+r(p[2])+' '+r(-p[1]);let i=index.get(k);if(i===undefined){i=index.size+1;index.set(k,i);out.push('v '+k);}return i;};
    const groups=new Map();for(const f of m.faces){if(!groups.has(f.material))groups.set(f.material,[]);groups.get(f.material).push(f);}
    for(const [material,list] of groups){lines.push('g '+material,'usemtl '+material);for(const f of list){const ids=f.pts.map(vertex).filter((v,i,a)=>v!==a[(i+1)%a.length]);if(ids.length>2)lines.push('f '+ids.join(' '));}}
    return out.join('\n')+'\n'+lines.join('\n')+'\n';
  }
  function stl(m){
    const buf=new ArrayBuffer(84+m.triangles*50),v=new DataView(buf);
    new Uint8Array(buf).set(new TextEncoder().encode('Converted from a Hammer map (Z up, Hammer units)'));
    v.setUint32(80,m.triangles,true);let o=84;
    for(const f of m.faces)for(let i=1;i+1<f.pts.length;i++){
      const t=[f.pts[0],f.pts[i],f.pts[i+1]],n=unit(cross(sub(t[1],t[0]),sub(t[2],t[0])));
      for(const p of [n,...t])for(const c of p){v.setFloat32(o,r(c),true);o+=4;}
      o+=2;
    }
    return buf;
  }
  window.ConvertVmf=async function(file,target){
    if(file.size>40*1024*1024)bad('This map is too large (40 MB limit).');
    const m=read(await file.text());
    if(target==='stl')return new Blob([stl(m)],{type:'model/stl'});
    return new Blob([obj(m)],{type:'text/plain'});
  };
  window.ConvertVmf.read=read;
})();
