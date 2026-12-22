/* Local, static polygonal X3D geometry. External scene resources are never opened. */
(()=>{
  'use strict';
  const LIMIT=16*1024*1024, MAX=300000;
  const ns='http://www.web3d.org/specifications/x3d-namespace';
  const allowed=(n,k)=>n?.localName===k&&(!n.namespaceURI||n.namespaceURI===ns);
  const direct=(n,k)=>Array.from(n?.children||[]).filter(x=>allowed(x,k));
  const vector=/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i;
  const integer=/^-?\d+$/;
  function numbers(source,max,int=false){
    const s=source?.trim(); if(!s)return [];
    const tokens=s.split(/[\s,]+/);if(tokens.length>max)throw Error('X3D mesh exceeds its coordinate or index limit.');
    const valid=int?integer:vector;
    return tokens.map(v=>{const n=Number(v);if(!valid.test(v)||!Number.isFinite(n)||Math.abs(n)>(int?900000:1e10))throw Error('Invalid X3D mesh numeric field.');return n;});
  }
  function field(n,name,defaults){const value=n.getAttribute(name);if(value==null)return defaults;const a=numbers(value,defaults.length);if(a.length!==defaults.length)throw Error('Invalid X3D '+name+' vector.');return a;}
  const I=[1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1];
  const translate=(x,y,z)=>[1,0,0,x,0,1,0,y,0,0,1,z,0,0,0,1];
  const diag=(x,y,z)=>[x,0,0,0,0,y,0,0,0,0,z,0,0,0,0,1];
  function m(a,b){const c=new Array(16).fill(0);for(let r=0;r<4;r++)for(let k=0;k<4;k++)for(let p=0;p<4;p++)c[4*r+k]+=a[4*r+p]*b[4*p+k];return c;}
  function rotate([x,y,z,t]){
    if(!t)return I;
    const len=Math.hypot(x,y,z);if(!len)throw Error('Missing X3D rotation axis.');
    x/=len;y/=len;z/=len;
    const c=Math.cos(t),s=Math.sin(t),u=1-c;
    return [c+x*x*u,x*y*u-z*s,x*z*u+y*s,0,y*x*u+z*s,c+y*y*u,y*z*u-x*s,0,z*x*u-y*s,z*y*u+x*s,c+z*z*u,0,0,0,0,1];
  }
  function local(n){
    const t=field(n,'translation',[0,0,0]),[x,y,z]=field(n,'center',[0,0,0]), r=field(n,'rotation',[0,0,1,0]),o=field(n,'scaleOrientation',[0,0,1,0]),scale=field(n,'scale',[1,1,1]);
    if(scale.some(v=>v===0))throw Error('An X3D transform has a zero scale.');
    return [translate(...t),translate(x,y,z),rotate(r),rotate(o),diag(...scale),rotate([o[0],o[1],o[2],-o[3]]),translate(-x,-y,-z)].reduce(m);
  }
  const determinant=a=>a[0]*(a[5]*a[10]-a[6]*a[9])-a[1]*(a[4]*a[10]-a[6]*a[8])+a[2]*(a[4]*a[9]-a[5]*a[8]);
  const xyz=(p,k)=>p.slice(k*3,k*3+3);
  function convex(poly,pts){
    let x=0,y=0,z=0;
    for(let i=0;i<poly.length;i++){
      const [a,b,c]=xyz(pts,poly[i]),[d,e,f]=xyz(pts,poly[(i+1)%poly.length]);
      x+=(b-e)*(c+f);y+=(c-f)*(a+d);z+=(a-d)*(b+e);
    }
    const nx=Math.abs(x),ny=Math.abs(y),nz=Math.abs(z), biggest=Math.max(nx,ny,nz);
    if(biggest===0)return false;
    const [u,v]=nx===biggest?[1,2]:ny===biggest?[0,2]:[0,1];
    let sign=0,total=0;
    for(let i=0;i<poly.length;i++){
      const a=poly[i]*3,b=poly[(i+1)%poly.length]*3,c=poly[(i+2)%poly.length]*3;
      const p=pts[b+u]-pts[a+u],q=pts[b+v]-pts[a+v],r=pts[c+u]-pts[b+u],s=pts[c+v]-pts[b+v];
      const d=p*s-q*r;
      if(Math.abs(d)<=biggest*1e-10){if(p*r+q*s<0)return false;continue;}
      total+=Math.atan2(d,p*r+q*s);
      if(sign&&Math.sign(d)!==sign)return false;
      sign=Math.sign(d);
    }
    return !!sign&&Math.abs(Math.abs(total)-2*Math.PI)<1e-5;
  }
  async function read(file){
    if(!file.size||file.size>LIMIT)throw Error('X3D geometry is limited to 16 MB.');
    let text;
    try{const b=new Uint8Array(await file.arrayBuffer());text=new TextDecoder(b[0]===255&&b[1]===254?'utf-16le':b[0]===254&&b[1]===255?'utf-16be':'utf-8',{fatal:true}).decode(b);}catch(_){throw Error('X3D input must be readable XML text.');}
    text=text.replace(/<!DOCTYPE\s+X3D\s+PUBLIC\s+["']ISO\/\/Web3D\/\/DTD X3D [34]\.\d\/\/EN["']\s+["']https?:\/\/www\.web3d\.org\/specifications\/x3d-[34]\.\d\.dtd["']\s*>/g,'');
    if(/<!DOCTYPE|<!ENTITY/i.test(text))throw Error('Custom X3D XML definitions are not supported.');
    const doc=new DOMParser().parseFromString(text,'application/xml'),root=doc.documentElement;
    const scene=direct(root,'Scene')[0];
    if(!allowed(root,'X3D')||!scene||!/^([34])\.\d+$/.test(root.getAttribute('version')||''))throw Error('Not a readable XML X3D scene.');
    const defs=new Map(), positions=[], cache=new WeakMap();
    for(const n of scene.querySelectorAll('[DEF]')){
      const name=n.getAttribute('DEF');
      if(!name||defs.has(name))throw Error('Duplicate or invalid X3D DEF name.');
      defs.set(name,n);
    }
    function resolve(n){
      const use=n.getAttribute('USE');if(!use)return n;
      const def=defs.get(use);
      if(!allowed(def,n.localName)||def===n||def.hasAttribute('USE'))throw Error('Unresolved X3D USE instance.');
      return def;
    }
    function geom(node,mat){
      const g=resolve(node),c=direct(g,'Coordinate')[0];if(!c)throw Error('X3D geometry has no supported Coordinate node.');
      const co=resolve(c);let pts=cache.get(co);
      if(!pts){pts=numbers(co.getAttribute('point'),MAX*3);if(!pts.length||pts.length%3)throw Error('Incomplete X3D coordinate array.');cache.set(co,pts);}
      const count=pts.length/3,det=determinant(mat), clockwise=g.getAttribute('ccw')?.toLowerCase()==='false';
      if(!Number.isFinite(det)||!det)throw Error('Unsupported degenerate X3D transform.');
      function vert(i){const x=pts[3*i],y=pts[3*i+1],z=pts[3*i+2];for(let r=0;r<3;r++){const j=4*r,v=x*mat[j]+y*mat[j+1]+z*mat[j+2]+mat[j+3];if(!Number.isFinite(v)||Math.abs(v)>1e20)throw Error('X3D mesh coordinate exceeds the supported range.');positions.push(v);}}
      function tri(a,b,c){
        if(positions.length>=MAX*9)throw Error('X3D exports are limited to 300,000 triangles.');
        if([a,b,c].some(i=>i<0||i>=count))throw Error('X3D face references a missing vertex.');
        if(clockwise!==(det<0))[b,c]=[c,b];vert(a);vert(b);vert(c);
      }
      if(g.localName==='TriangleSet'){
        if(count%3)throw Error('Incomplete X3D triangle.');for(let i=0;i<count;i+=3)tri(i,i+1,i+2);return;
      }
      if(g.localName==='IndexedTriangleSet'){
        const ids=numbers(g.getAttribute('index'),MAX*3,true);if(!ids.length||ids.length%3)throw Error('Incomplete indexed X3D triangle.');
        for(let i=0;i<ids.length;i+=3)tri(ids[i],ids[i+1],ids[i+2]);return;
      }
      const ids=numbers(g.getAttribute('coordIndex'),MAX*4,true);let face=[];
      const finish=()=>{
        if(face.length>1&&face[0]===face.at(-1))face.pop();
        if(face.length<3||new Set(face).size!==face.length)throw Error('Invalid X3D polygon.');
        if(face.length>3&&(g.getAttribute('convex')?.toLowerCase()==='false'||!convex(face,pts)))throw Error('Only convex X3D polygons or explicit triangles are supported.');
        for(let i=1;i+1<face.length;i++)tri(face[0],face[i],face[i+1]);face=[];
      };
      for(const i of ids){if(i===-1){finish();continue;}if(i<0||i>=count||face.length>=1024)throw Error('Invalid or oversized X3D polygon.');face.push(i);}
      if(face.length)finish();
    }
    const groups=new Set(['Group','StaticGroup','Transform','Anchor']);
    const shapes=new Set(['IndexedFaceSet','IndexedTriangleSet','TriangleSet']);
    const unsupported=new Set(['Inline','ProtoInstance','Switch','LOD','MatrixTransform','CADAssembly','CADPart','CADLayer','CADFace']);
    let visits=0;
    function walk(list,mat,d){
      if(d>48)throw Error('The X3D scene is too deeply nested.');
      for(const node of list){
        if(++visits>160000)throw Error('X3D scene exceeds the node expansion limit.');
        const k=node.localName;
        if(!allowed(node,k))continue;
        if(unsupported.has(k))throw Error('Unsupported X3D scene node: '+k+'.');
        if(groups.has(k)){const n=resolve(node);walk(n.children,k==='Transform'?m(mat,local(n)):mat,d+1);}
        else if(k==='Shape'){
          const n=resolve(node),assumed=Array.from(n.children).filter(x=>shapes.has(x.localName)&&allowed(x,x.localName));
          if(assumed.length!==1)throw Error('X3D supports IndexedFaceSet, IndexedTriangleSet and TriangleSet meshes only.');
          geom(assumed[0],mat);
        }
      }
    }
    walk(scene.children,I,0);
    if(!positions.length)throw Error('No supported polygon geometry was found in this X3D scene.');
    return {pos:Float32Array.from(positions)};
  }
  window.ConvertX3dMesh=read;
})();
