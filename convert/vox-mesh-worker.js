/* Static MagicaVoxel geometry. One mesh unit is one voxel edge. */
'use strict';
const LIMIT=8*1024*1024, MAX=250000, A=32768, B=A*A, MID=A/2;
const fail=s=>{throw Error(s);};
const key=(x,y,z)=>(x+MID)*B+(y+MID)*A+z+MID;
const identity=[1,0,0,0,0,1,0,0,0,0,1,0];
function textInt(x,min,max){const n=Number(x);if(!/^-?\d{1,10}$/.test(x??'')||n<min||n>max)fail('Invalid VOX scene transform.');return n;}
function transform(r='4',t='0 0 0'){
  const bits=textInt(r,0,127),u=bits&3,v=(bits>>2)&3,w=3-u-v;
  if(u>2||v>2||u===v)fail('Invalid MagicaVoxel rotation matrix.');
  const xyz=t.trim().split(/\s+/);if(xyz.length!==3)fail('Invalid MagicaVoxel translation.');
  const m=new Array(12).fill(0);
  for(const [i,j] of [u,v,w].entries()){m[i*4+j]=(bits&(16<<i))?-1:1;m[i*4+3]=textInt(xyz[i],-16000,16000);}
  return m;
}
function multiply(a,b){
  const c=new Array(12);for(let i=0;i<3;i++)for(let j=0;j<4;j++)c[i*4+j]=a[i*4]*b[j]+a[i*4+1]*b[j+4]+a[i*4+2]*b[j+8]+(j===3?a[i*4+3]:0);return c;
}
function read(b){
  if(b.byteLength<20||b.byteLength>LIMIT)fail('MagicaVoxel files are limited to 8 MB.');
  const d=new DataView(b.buffer,b.byteOffset,b.length),i=p=>d.getInt32(p,true),u=p=>d.getUint32(p,true);
  const tag=p=>String.fromCharCode(b[p],b[p+1],b[p+2],b[p+3]);
  if(tag(0)!=='VOX '||![150,200].includes(i(4))||tag(8)!=='MAIN'||u(12)!==0||u(16)!==b.length-20)fail('Expected a MagicaVoxel VOX 150 or 200 file. Audio VOX is not supported.');
  const models=[], nodes=new Map(),layers=new Map(), decoder=new TextDecoder('utf-8',{fatal:true});
  let size,pack,total=0;
  for(let p=20;p<b.length;){
    if(p+12>b.length)fail('Incomplete VOX chunk header.');
    const name=tag(p),len=u(p+4),nested=u(p+8),start=p+12,end=start+len;
    if(end+nested>b.length||nested)fail('Invalid or nested VOX data chunk.');
    let q=start;
    function I(){if(q+4>end)fail('Incomplete VOX chunk.');const x=i(q);q+=4;return x;}
    function str(){const n=I();if(n<0||n>8192||q+n>end)fail('Invalid VOX property size.');const s=decoder.decode(b.subarray(q,q+n));q+=n;return s;}
    function dict(){const n=I(),a=Object.create(null);if(n<0||n>128)fail('Invalid VOX property count.');for(let j=0;j<n;j++){const k=str(),v=str();if(Object.hasOwn(a,k))fail('Duplicate VOX property.');a[k]=v;}return a;}
    function id(){const id=I();if(id<0||id>1000000)fail('Invalid VOX scene node ID.');return id;}
    function hidden(a){if(a._hidden!==undefined&&!/^[01]$/.test(a._hidden))fail('Invalid VOX layer visibility.');return a._hidden==='1';}
    function node(key,value){if(nodes.has(key)||nodes.size>=4096)fail('Duplicate or too many VOX scene nodes.');nodes.set(key,value);}
    if(name==='SIZE'){
      if(size||len!==12)fail('Invalid VOX model size record.');size=[I(),I(),I()];if(size.some(v=>v<1||v>256))fail('VOX model dimensions must be 1 to 256 voxels.');
    }else if(name==='XYZI'){
      const count=I();if(!size||count<0||count>MAX||len!==4+count*4||(total+=count)>MAX||models.length>=2048)fail('Invalid or oversized VOX model.');
      const taken=new Set();
      for(let k=q;k<end;k+=4){
        const x=b[k],y=b[k+1],z=b[k+2],v=(x<<16)|(y<<8)|z;
        if(x>=size[0]||y>=size[1]||z>=size[2]||!b[k+3]||taken.has(v))fail('Invalid or repeated occupied VOX cell.');taken.add(v);
      }
      models.push({size,start:q,end});q=end;size=null;
    }else if(name==='PACK'){
      if(pack!==undefined||len!==4)fail('Invalid VOX model count chunk.');pack=I();if(pack<1||pack>2048)fail('Invalid VOX model count.');
    }else if(name==='nTRN'){
      const n=id(),a=dict(),child=id(),reserved=I(),layer=I(),frames=I();
      if(reserved!==-1||layer< -1||frames!==1)fail('VOX export supports static placements, not transform animation.');
      const f=dict();if(f._f!==undefined&&f._f!=='0')fail('VOX animation frames are not supported.');
      const m=a._frm_r!==undefined||a._frm_t!==undefined?transform(a._frm_r,a._frm_t):transform(f._r,f._t);
      node(n,{child,m,layer,hidden:hidden(a)});
    }else if(name==='nGRP'){
      const n=id(),a=dict(),count=I();if(count<0||count>4096||q+4*count!==end)fail('Invalid VOX scene group.');
      const list=[];for(let j=0;j<count;j++)list.push(id());node(n,{list,hidden:hidden(a)});
    }else if(name==='nSHP'){
      const n=id(),a=dict(),count=I();if(count!==1)fail('VOX export does not support model animation.');
      const model=id(),f=dict();if(f._f!==undefined&&f._f!=='0')fail('VOX animation frames are not supported.');node(n,{model,hidden:hidden(a)});
    }else if(name==='LAYR'){
      const n=id(),a=dict();if(I()!==-1||layers.has(n)||layers.size>=4096)fail('Invalid or repeated VOX layer.');layers.set(n,hidden(a));
    }else q=end; // Other chunk types carry color, materials or editor settings, not geometry.
    if(q!==end)fail('Invalid length of VOX '+name+' chunk.');p=end;
  }
  if(size||!models.length||pack!==undefined&&pack!==models.length)fail('VOX model count or size does not match.');
  const cells=new Set(),path=new Set(),seen=new Set();let used=0,visits=0;
  function place(model,m,center){
    if(!model)fail('Missing VOX model reference.');
    const {size,start,end}=model;if((used+=(end-start)/4)>MAX)fail('VOX scene exceeds 250,000 voxel placements.');
    const pivot=center?size.map(n=>Math.floor(n/2)):[0,0,0],lo=[];
    // Mirrored axes reverse each cell interval; transform its lowest corner.
    for(let j=0;j<12;j+=4)lo.push(m[j+3]+(m[j]+m[j+1]+m[j+2]<0?-1:0));
    for(let p=start;p<end;p+=4){
      const x=b[p]-pivot[0],y=b[p+1]-pivot[1],z=b[p+2]-pivot[2];
      const a=m[0]*x+m[1]*y+m[2]*z+lo[0],c=m[4]*x+m[5]*y+m[6]*z+lo[1],e=m[8]*x+m[9]*y+m[10]*z+lo[2];
      if(Math.max(Math.abs(a),Math.abs(c),Math.abs(e))>16000)fail('VOX world coordinates are out of range.');cells.add(key(a,c,e));
    }
  }
  function walk(id,m,invisible,depth){
    const n=nodes.get(id);if(!n||path.has(id)||depth>48||++visits>8192)fail('Unresolved, cyclic or oversized VOX scene.');
    seen.add(id);path.add(id);const hidden=invisible||n.hidden||layers.get(n.layer)===true;
    if(n.child!==undefined)walk(n.child,multiply(m,n.m),hidden,depth+1);
    else if(n.list)for(const child of n.list)walk(child,m,hidden,depth+1);
    else if(!models[n.model])fail('Missing VOX model reference.');
    else if(!hidden)place(models[n.model],m,true);
    path.delete(id);
  }
  if(nodes.size){walk(0,identity,false,0);if(seen.size!==nodes.size)fail('VOX scene includes unreachable nodes.');}
  else if(models.length===1)place(models[0],identity,false);
  else fail('VOX frame packs without a static scene are not supported.');
  if(!cells.size)fail('No visible occupied voxels found.');
  const steps=[B,A,1];let faces=0;
  for(const c of cells)for(const s of steps){if(!cells.has(c+s))faces++;if(!cells.has(c-s))faces++;if(faces*2>MAX)fail('VOX mesh exceeds 250,000 triangles.');}
  const pos=new Float32Array(faces*18);let p=0;
  for(const c of cells){
    const q=[Math.floor(c/B)-MID,Math.floor((c%B)/A)-MID,c%A-MID];
    for(let axis=0;axis<3;axis++)for(const sign of [-1,1]){
      if(cells.has(c+sign*steps[axis]))continue;
      const u=(axis+1)%3,v=(axis+2)%3,a=q.slice();if(sign===1)a[axis]++;
      const b=a.slice(),d=a.slice(),e=a.slice();b[u]++;d[v]++;e[u]++;e[v]++;
      const tris=sign===1?[a,b,e,a,e,d]:[a,e,b,a,d,e];
      for(const x of tris){pos[p++]=x[0];pos[p++]=x[1];pos[p++]=x[2];}
    }
  }
  return pos;
}
self.onmessage=e=>{
  try{const pos=read(new Uint8Array(e.data));self.postMessage({buffer:pos.buffer},[pos.buffer]);}
  catch(e){self.postMessage({error:e instanceof Error?e.message.slice(0,180):'Could not open MagicaVoxel.'});}
};
