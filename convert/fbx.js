// Autodesk FBX 7.x models (.fbx, binary or text) to OBJ or STL geometry, on device
(function(){
  const fail=m=>{throw Error(m);};
  const damaged='This FBX file is damaged or cut off.';
  async function inflate(u){try{return new Uint8Array(await new Response(new Blob([u]).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer());}catch(e){fail(damaged);}}
  async function binary(b){
    const d=new DataView(b.buffer,b.byteOffset,b.byteLength),td=new TextDecoder();
    const version=d.getUint32(23,true),wide=version>=7500,head=wide?25:13;let count=0,total=0;
    async function record(p,depth){
      if(p+head>b.length)fail(damaged);
      const end=wide?Number(d.getBigUint64(p,true)):d.getUint32(p,true);
      if(!end)return null;
      const n=wide?Number(d.getBigUint64(p+8,true)):d.getUint32(p+4,true),len=b[p+head-1];
      if(end>b.length||end<=p||depth>60||++count>2e6)fail(damaged);
      const node={name:td.decode(b.subarray(p+head,p+head+len)),props:[],kids:[]};
      // only geometry, transforms and links are needed
      const wanted=depth>0||['Objects','Connections'].includes(node.name);
      if(!wanted)return {node,end};
      let o=p+head+len;
      const need=k=>{if(k<0||o+k>end)fail(damaged);};
      for(let i=0;i<n;i++){
        need(1);const t=String.fromCharCode(b[o++]);let v;
        if(t==='Y'){need(2);v=d.getInt16(o,true);o+=2;}else if(t==='C'){need(1);v=b[o];o+=1;}else if(t==='I'){need(4);v=d.getInt32(o,true);o+=4;}
        else if(t==='F'){need(4);v=d.getFloat32(o,true);o+=4;}else if(t==='D'){need(8);v=d.getFloat64(o,true);o+=8;}else if(t==='L'){need(8);v=String(d.getBigInt64(o,true));o+=8;}
        else if(t==='S'||t==='R'){need(4);const k=d.getUint32(o,true);o+=4;need(k);v=t==='S'?td.decode(b.subarray(o,o+k)):null;o+=k;}
        else if('fdlib'.includes(t)){
          need(12);const k=d.getUint32(o,true),enc=d.getUint32(o+4,true),clen=d.getUint32(o+8,true);o+=12;need(clen);
          v=null;
          if(['Vertices','PolygonVertexIndex'].includes(node.name)){
            const w={f:4,d:8,l:8,i:4,b:1}[t];total+=k*w;if(total>384*1024*1024)fail('This model is too large to convert here.');
            let raw=b.subarray(o,o+clen);if(enc===1)raw=await inflate(raw);if(raw.length!==k*w)fail(damaged);
            const a=new DataView(raw.buffer,raw.byteOffset,raw.byteLength);v=new Array(k);
            for(let j=0;j<k;j++)v[j]=t==='d'?a.getFloat64(j*8,true):t==='f'?a.getFloat32(j*4,true):t==='i'?a.getInt32(j*4,true):t==='l'?Number(a.getBigInt64(j*8,true)):a.getUint8(j);
          }
          o+=clen;
        }else fail(damaged);
        node.props.push(v);
      }
      while(o+head<=end){const c=await record(o,depth+1);if(!c)break;node.kids.push(c.node);o=c.end;}
      return {node,end};
    }
    const top=[];let p=27;
    for(;;){const r=await record(p,0);if(!r)break;top.push(r.node);p=r.end;if(p+head>b.length)fail(damaged);}
    return {version,top};
  }
  function ascii(text){
    const re=/;[^\n]*|"[^"]*"|[{}:,]|[^\s{}:,";]+/g;const tokens=[];let m;
    while((m=re.exec(text))){if(m[0][0]!==';')tokens.push(m[0]);if(tokens.length>2e7)fail('This model is too large to convert here.');}
    let i=0;
    function block(depth){
      const out=[];
      while(i<tokens.length&&tokens[i]!=='}'){
        const node={name:tokens[i],props:[],kids:[]};
        if(tokens[i+1]!==':'||depth>60)fail(damaged);i+=2;
        while(i<tokens.length){
          const t=tokens[i];
          if(t===','){i++;continue;}
          if(t==='{'||t==='}'||tokens[i+1]===':')break;
          node.props.push(t[0]==='"'?t.slice(1,-1):t[0]==='*'?t:t==='T'?1:t==='F'?0:Number.isFinite(Number(t))?(/^-?\d{10,}$/.test(t)?t:Number(t)):t);i++;
        }
        if(tokens[i]==='{'){i++;
          if(typeof node.props[0]==='string'&&node.props[0][0]==='*'){
            if(tokens[i]!=='a'||tokens[i+1]!==':')fail(damaged);i+=2;const a=[];
            while(i<tokens.length&&tokens[i]!=='}'){if(tokens[i]!==',')a.push(Number(tokens[i]));i++;}
            if(a.length!==Number(node.props[0].slice(1)))fail(damaged);node.props=[a];
          }else node.kids=block(depth+1);
          if(tokens[i]!=='}')fail(damaged);i++;
        }
        out.push(node);
      }
      return out;
    }
    const top=block(0);if(i<tokens.length)fail(damaged);
    const v=/FBXVersion:\s*(\d+)/.exec(text);
    return {version:v?Number(v[1]):0,top};
  }
  const I=[1,0,0,0, 0,1,0,0, 0,0,1,0];
  const mul=(a,b)=>{const o=new Array(12);for(let r=0;r<3;r++)for(let c=0;c<4;c++)o[r*4+c]=a[r*4]*b[c]+a[r*4+1]*b[4+c]+a[r*4+2]*b[8+c]+(c===3?a[r*4+3]:0);return o;};
  const shift=v=>[1,0,0,v[0], 0,1,0,v[1], 0,0,1,v[2]];
  const scale=v=>[v[0],0,0,0, 0,v[1],0,0, 0,0,v[2],0];
  const axis=(k,deg)=>{const a=deg*Math.PI/180,c=Math.cos(a),s=Math.sin(a);return k===0?[1,0,0,0, 0,c,-s,0, 0,s,c,0]:k===1?[c,0,s,0, 0,1,0,0, -s,0,c,0]:[c,-s,0,0, s,c,0,0, 0,0,1,0];};
  const euler=(v,order)=>[[0,1,2],[0,2,1],[1,2,0],[1,0,2],[2,0,1],[2,1,0]][order||0].reduce((m,k)=>mul(axis(k,v[k]),m),I);
  const transpose=m=>[m[0],m[4],m[8],0, m[1],m[5],m[9],0, m[2],m[6],m[10],0];
  function properties(node){
    const out={},p=node.kids.find(k=>k.name==='Properties70');
    if(p)for(const k of p.kids)if(k.name==='P')out[k.props[0]]=k.props.slice(4).map(Number);
    return out;
  }
  function transforms(model){
    const p=properties(model),v=(n,d)=>p[n]&&p[n].length>=3?p[n]:d,zero=[0,0,0],one=[1,1,1];
    const order=p.RotationOrder?p.RotationOrder[0]:0;
    const rp=v('RotationPivot',zero),sp=v('ScalingPivot',zero),neg=a=>a.map(x=>-x);
    const local=[shift(v('Lcl Translation',zero)),shift(v('RotationOffset',zero)),shift(rp),euler(v('PreRotation',zero),0),euler(v('Lcl Rotation',zero),order),transpose(euler(v('PostRotation',zero),0)),shift(neg(rp)),shift(v('ScalingOffset',zero)),shift(sp),scale(v('Lcl Scaling',one)),shift(neg(sp))].reduce(mul);
    const geometric=[shift(v('GeometricTranslation',zero)),euler(v('GeometricRotation',zero),0),scale(v('GeometricScaling',one))].reduce(mul);
    return {local,geometric};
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
  window.ConvertFbx=async function(file,target){
    if(file.size>192*1024*1024)fail('This model is too large to convert here.');
    const b=new Uint8Array(await file.arrayBuffer()),magic=String.fromCharCode.apply(null,b.subarray(0,20));
    let doc;
    if(magic==='Kaydara FBX Binary  '){if(b.length<40)fail(damaged);doc=await binary(b);}
    else{const text=new TextDecoder().decode(b);if(!/FBXHeaderExtension|; FBX /.test(text.slice(0,4000)))fail('This is not an FBX model.');doc=ascii(text);}
    if(doc.version<7000)fail('This FBX uses a version older than 7.0, which is not supported. Re-export it as FBX 2011 or newer.');
    const objects=doc.top.find(n=>n.name==='Objects'),links=doc.top.find(n=>n.name==='Connections');
    if(!objects||!links)fail(damaged);
    const geometry=new Map(),models=new Map();
    for(const n of objects.kids){
      if(n.name==='Geometry'&&n.props[2]==='Mesh')geometry.set(String(n.props[0]),n);
      else if(n.name==='Model')models.set(String(n.props[0]),{node:n,parent:null,meshes:[]});
    }
    const used=new Set();
    for(const c of links.kids){
      if(c.name!=='C'||c.props[0]!=='OO')continue;
      const child=String(c.props[1]),parent=models.get(String(c.props[2]));
      if(!parent)continue;
      if(models.has(child))models.get(child).parent=parent;
      else if(geometry.has(child)){parent.meshes.push(child);used.add(child);}
    }
    const verts=[],faces=[],groups=[];let sum=0;
    function add(geo,m,name){
      const array=n=>{const k=geo.kids.find(x=>x.name===n);return k&&Array.isArray(k.props[0])?k.props[0]:null;};
      const pts=array('Vertices'),idx=array('PolygonVertexIndex');if(!pts||!idx)return;
      const base=verts.length,count=Math.floor(pts.length/3);
      sum+=idx.length;if(base+count>3e6||sum>9e6)fail('This model is too large to convert here.');
      for(let i=0;i<count;i++){const x=pts[i*3],y=pts[i*3+1],z=pts[i*3+2];const p=[m[0]*x+m[1]*y+m[2]*z+m[3],m[4]*x+m[5]*y+m[6]*z+m[7],m[8]*x+m[9]*y+m[10]*z+m[11]];if(!p.every(Number.isFinite))fail(damaged);verts.push(p);}
      const det=m[0]*(m[5]*m[10]-m[6]*m[9])-m[1]*(m[4]*m[10]-m[6]*m[8])+m[2]*(m[4]*m[9]-m[5]*m[8]);
      groups.push({name,face:faces.length});
      let face=[];
      for(const raw of idx){
        const i=raw<0?~raw:raw;if(!(i<count))fail(damaged);face.push(base+i);
        if(raw<0){if(face.length>=3){if(det<0)face.reverse();faces.push(face);}face=[];}
      }
    }
    const world=(model,depth)=>{if(depth>200)fail(damaged);const t=transforms(model.node).local;return model.parent?mul(world(model.parent,depth+1),t):t;};
    for(const model of models.values()){
      if(!model.meshes.length)continue;
      const m=mul(world(model,0),transforms(model.node).geometric),name=String(model.node.props[1]).split('\u0000')[0].replace(/^Model::/,'').replace(/\s+/g,'_')||'mesh';
      for(const id of model.meshes)add(geometry.get(id),m,name);
    }
    for(const [id,g] of geometry)if(!used.has(id))add(g,I,'mesh');
    if(!faces.length)fail('No polygon meshes were found in this FBX (it may only hold animation, a skeleton or curves).');
    const num=v=>+v.toPrecision(9),out=[];
    if(target==='obj'){
      out.push('# converted from FBX\n');
      for(const p of verts)out.push('v '+num(p[0])+' '+num(p[1])+' '+num(p[2])+'\n');
      let g=0;faces.forEach((f,i)=>{while(g<groups.length&&groups[g].face===i)out.push('o '+groups[g++].name+'\n');out.push('f '+f.map(i=>i+1).join(' ')+'\n');});
    }else{
      out.push('solid model\n');let size=0;
      for(const f of faces)for(const [a,b2,c] of triangles(f,verts)){
        const A=verts[a],B=verts[b2],C=verts[c],u=[B[0]-A[0],B[1]-A[1],B[2]-A[2]],w=[C[0]-A[0],C[1]-A[1],C[2]-A[2]];
        const n=[u[1]*w[2]-u[2]*w[1],u[2]*w[0]-u[0]*w[2],u[0]*w[1]-u[1]*w[0]],l=Math.hypot(...n)||1;
        if(++size>1.5e6)fail('This model has too many triangles for STL here. Try OBJ.');
        out.push('facet normal '+n.map(x=>num(x/l)).join(' ')+'\n outer loop\n'+[A,B,C].map(p=>'  vertex '+p.map(num).join(' ')+'\n').join('')+' endloop\nendfacet\n');
      }
      out.push('endsolid model\n');
    }
    return new Blob(out,{type:target==='obj'?'text/plain':'model/stl'});
  };
})();
