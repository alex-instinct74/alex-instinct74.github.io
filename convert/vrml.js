// VRML97 3D models (.wrl, .vrml) to OBJ or STL, on device
(function(){
  const fail=m=>{throw Error(m);};
  const damaged='This VRML file is damaged or cut off.';
  function parse(text){
    const re=/#[^\n]*|"(?:\\.|[^"\\])*"|[\[\]{}]|[^\s,\[\]{}"#]+/g;let m,peeked=null,depth=0;
    const read=()=>{while((m=re.exec(text)))if(m[0][0]!=='#')return m[0];return null;};
    const peek=()=>peeked===null?(peeked=read()):peeked;
    const next=()=>{const t=peek();if(t===null)fail(damaged);peeked=null;return t;};
    const defs=new Map();
    const isValue=t=>/^[-+.\d"]/.test(t)||t==='TRUE'||t==='FALSE';
    function skip(open,close){let d=1;while(d){const t=next();if(t===open)d++;else if(t===close)d--;}}
    function node(first){
      let name=null,type=first;
      if(type==='USE'){const n=next();return defs.get(n)||null;}
      if(type==='NULL')return null;
      if(type==='DEF'){name=next();type=next();}
      if(next()!=='{')fail(damaged);
      const n={type,fields:{}};
      if(++depth>200)fail('This VRML scene is nested too deeply.');
      if(type==='Script')skip('{','}');
      else for(;;){
        const k=next();if(k==='}')break;
        if(k==='ROUTE'){next();next();next();continue;}
        if(k==='PROTO'||k==='EXTERNPROTO')fail('This VRML file defines custom node types (PROTO), which is not supported.');
        n.fields[k]=value();
      }
      depth--;if(name)defs.set(name,n);
      return n;
    }
    function value(){
      const t=next();
      if(t==='['){const a=[];for(;;){const x=next();if(x===']')return a;if(x==='ROUTE'){next();next();next();}else if(isValue(x))a.push(x[0]==='"'||x==='TRUE'||x==='FALSE'?x:Number(x));else{const c=node(x);if(c)a.push(c);}}}
      if(isValue(t)){const a=[x(t)];while(peek()!==null&&isValue(peek()))a.push(x(next()));return a;}
      return node(t);
      function x(s){return s[0]==='"'||s==='TRUE'||s==='FALSE'?s:Number(s);}
    }
    const roots=[];
    while(peek()!==null){
      const t=next();
      if(t==='ROUTE'){next();next();next();continue;}
      if(t==='PROTO'||t==='EXTERNPROTO')fail('This VRML file defines custom node types (PROTO), which is not supported.');
      const n=node(t);if(n)roots.push(n);
    }
    return roots;
  }
  const I=[1,0,0,0, 0,1,0,0, 0,0,1,0];
  const mul=(a,b)=>{const o=new Array(12);for(let r=0;r<3;r++)for(let c=0;c<4;c++)o[r*4+c]=a[r*4]*b[c]+a[r*4+1]*b[4+c]+a[r*4+2]*b[8+c]+(c===3?a[r*4+3]:0);return o;};
  const shift=v=>[1,0,0,v[0], 0,1,0,v[1], 0,0,1,v[2]];
  function turn(r){
    const [x0,y0,z0,a]=r,l=Math.hypot(x0,y0,z0);if(!l||!a)return I;
    const x=x0/l,y=y0/l,z=z0/l,c=Math.cos(a),s=Math.sin(a),t=1-c;
    return [t*x*x+c,t*x*y-s*z,t*x*z+s*y,0, t*x*y+s*z,t*y*y+c,t*y*z-s*x,0, t*x*z-s*y,t*y*z+s*x,t*z*z+c,0];
  }
  function local(f){
    const t=f.translation||[0,0,0],c=f.center||[0,0,0],r=f.rotation||[0,0,1,0],sc=f.scale||[1,1,1],so=f.scaleOrientation||[0,0,1,0];
    return [shift(t),shift(c),turn(r),turn(so),[sc[0],0,0,0, 0,sc[1],0,0, 0,0,sc[2],0],turn([so[0],so[1],so[2],-so[3]]),shift([-c[0],-c[1],-c[2]])].reduce(mul);
  }
  // ear clipping for polygons with more than three corners
  function triangles(ids,v){
    if(ids.length===3)return [ids];
    let nx=0,ny=0,nz=0;
    for(let i=0;i<ids.length;i++){const a=v[ids[i]],b=v[ids[(i+1)%ids.length]];nx+=(a[1]-b[1])*(a[2]+b[2]);ny+=(a[2]-b[2])*(a[0]+b[0]);nz+=(a[0]-b[0])*(a[1]+b[1]);}
    const ax=Math.abs(nx),ay=Math.abs(ny),az=Math.abs(nz);
    const [p,q,flip]=ax>=ay&&ax>=az?[1,2,nx<0]:ay>=az?[2,0,ny<0]:[0,1,nz<0];
    const side=(a,b,c)=>((v[b][p]-v[a][p])*(v[c][q]-v[a][q])-(v[b][q]-v[a][q])*(v[c][p]-v[a][p]))*(flip?-1:1);
    const rest=ids.slice(),out=[];
    while(rest.length>3&&ids.length<=2000){
      let found=false;
      for(let i=0;i<rest.length;i++){
        const a=rest[(i+rest.length-1)%rest.length],b=rest[i],c=rest[(i+1)%rest.length];
        if(side(a,b,c)<=0)continue;
        if(rest.some(d=>d!==a&&d!==b&&d!==c&&side(a,b,d)>0&&side(b,c,d)>0&&side(c,a,d)>0))continue;
        out.push([a,b,c]);rest.splice(i,1);found=true;break;
      }
      if(!found)break;
    }
    for(let i=1;i+1<rest.length;i++)out.push([rest[0],rest[i],rest[i+1]]);
    return out;
  }
  window.ConvertVrml=async function(file,target){
    if(file.size>64*1024*1024)fail('This model is too large to convert here.');
    let bytes=new Uint8Array(await file.arrayBuffer());
    if(bytes[0]===0x1f&&bytes[1]===0x8b)bytes=new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
    const text=new TextDecoder().decode(bytes);
    if(/^#VRML V1\.0/.test(text))fail('VRML 1.0 files are not supported, only VRML97 (2.0).');
    if(!/^\uFEFF?#VRML V2\.0/.test(text))fail('This is not a VRML97 model.');
    const roots=parse(text),verts=[],faces=[];let skipped=0,visits=0;
    function walk(n,m){
      if(!n||!n.type)return;
      if(++visits>200000)fail('This VRML scene is too large to convert here.');
      const f=n.fields;
      const list=v=>Array.isArray(v)?v:v?[v]:[];
      if(n.type==='Transform')m=mul(m,local(f));
      if(['Transform','Group','Anchor','Billboard','Collision'].includes(n.type))list(f.children).forEach(c=>walk(c,m));
      else if(n.type==='Switch'){const i=f.whichChoice?f.whichChoice[0]:-1;if(i>=0)walk(list(f.choice)[i],m);}
      else if(n.type==='LOD')walk(list(f.level)[0],m);
      else if(n.type==='Inline')skipped++;
      else if(n.type==='Shape'){
        const g=f.geometry;if(!g)return;
        if(g.type!=='IndexedFaceSet'){skipped++;return;}
        const gf=g.fields,pts=gf.coord&&gf.coord.fields.point,idx=gf.coordIndex;if(!pts||!idx)return;
        const base=verts.length,count=Math.floor(pts.length/3);
        if(base+count>3e6)fail('This model has too many points to convert here.');
        for(let i=0;i<count;i++){const x=pts[i*3],y=pts[i*3+1],z=pts[i*3+2];const p=[m[0]*x+m[1]*y+m[2]*z+m[3],m[4]*x+m[5]*y+m[6]*z+m[7],m[8]*x+m[9]*y+m[10]*z+m[11]];if(!p.every(Number.isFinite))fail(damaged);verts.push(p);}
        const det=m[0]*(m[5]*m[10]-m[6]*m[9])-m[1]*(m[4]*m[10]-m[6]*m[8])+m[2]*(m[4]*m[9]-m[5]*m[8]);
        const reverse=!!(gf.ccw&&gf.ccw[0]==='FALSE')!==(det<0);
        let face=[];
        const close=()=>{if(face.length>=3){if(reverse)face.reverse();faces.push(face);}face=[];if(faces.length>2e6)fail('This model has too many faces to convert here.');};
        for(const i of idx){if(i<0)close();else{if(!(i<count))fail(damaged);face.push(base+i);}}
        close();
      }
    }
    roots.forEach(n=>walk(n,I));
    if(!faces.length)fail('No polygon meshes were found in this model (only IndexedFaceSet shapes are converted).');
    const num=v=>+v.toPrecision(9),out=[];
    if(target==='obj'){
      out.push('# converted from VRML'+(skipped?'; '+skipped+' non-mesh shapes left out':'')+'\n');
      for(const p of verts)out.push('v '+num(p[0])+' '+num(p[1])+' '+num(p[2])+'\n');
      for(const f of faces)out.push('f '+f.map(i=>i+1).join(' ')+'\n');
    }else{
      out.push('solid model\n');
      for(const f of faces)for(const [a,b,c] of triangles(f,verts)){
        const A=verts[a],B=verts[b],C=verts[c],u=[B[0]-A[0],B[1]-A[1],B[2]-A[2]],w=[C[0]-A[0],C[1]-A[1],C[2]-A[2]];
        const n=[u[1]*w[2]-u[2]*w[1],u[2]*w[0]-u[0]*w[2],u[0]*w[1]-u[1]*w[0]],l=Math.hypot(...n)||1;
        out.push('facet normal '+n.map(x=>num(x/l)).join(' ')+'\n outer loop\n'+[A,B,C].map(p=>'  vertex '+p.map(num).join(' ')+'\n').join('')+' endloop\nendfacet\n');
      }
      out.push('endsolid model\n');
    }
    return new Blob(out,{type:target==='obj'?'text/plain':'model/stl'});
  };
})();
