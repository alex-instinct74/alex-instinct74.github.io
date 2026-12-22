/* Read AMF triangle geometry without opening any referenced resources. */
(()=>{
  'use strict';
  const LIMIT=8*1024*1024, MAX=150000, decimal=/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i;
  const UNIT={millimeter:1,inch:25.4,feet:304.8,meter:1000,micron:0.001};
  const fail=(s)=>{throw Error(s);};
  const text=b=>new TextDecoder('utf-8',{fatal:true}).decode(b);
  const kids=(p,k)=>Array.from(p.children).filter(n=>!n.namespaceURI&&n.localName===k);
  function only(p,k,required=true){const a=kids(p,k);if(a.length>1||required&&!a.length)fail('Missing or repeated AMF '+k+' element.');return a[0];}
  function field(p,k,optional=false){
    const n=only(p,k,!optional);if(!n)return 0;
    const v=n.textContent.trim(),x=Number(v);if(n.children.length||!decimal.test(v)||!Number.isFinite(x)||Math.abs(x)>1e12)fail('Invalid AMF number: '+k+'.');return x;
  }
  function numberID(s){if(!/^\d{1,10}$/.test(s??'')||Number(s)>2147483647)fail('Invalid AMF object or constellation ID.');return Number(s);}
  function crc(b){
    const t=new Uint32Array(256);for(let i=0;i<256;i++){let x=i;for(let j=0;j<8;j++)x=(x>>>1)^((x&1)?0xedb88320:0);t[i]=x;}
    let c=0xffffffff;for(const v of b)c=t[(c^v)&255]^(c>>>8);return (c^0xffffffff)>>>0;
  }
  async function unzipOne(b){
    const d=new DataView(b.buffer,b.byteOffset,b.length),u=p=>d.getUint16(p,true),v=p=>d.getUint32(p,true);
    const bad=()=>fail('Expected one unencrypted AMF XML file in this ZIP.');
    let end=b.length-22;
    for(;end>=Math.max(0,b.length-65557);end--)if(v(end)===0x06054b50&&end+22+u(end+20)===b.length)break;
    if(end<Math.max(0,b.length-65557)||u(end+4)||u(end+6)||u(end+8)!==1||u(end+10)!==1)bad();
    const p=v(end+16);if(p+46>end||p+v(end+12)!==end||v(p)!==0x02014b50||u(p+34)||v(p+42))bad();
    const flags=u(p+8),method=u(p+10),sum=v(p+16),csize=v(p+20),size=v(p+24),n=u(p+28),nameStart=p+46;
    if(!size||size>LIMIT||!csize||![0,8].includes(method)||(flags&~0x080e)||method===0&&(csize!==size||flags&6)||!n||n>1024||nameStart+n+u(p+30)+u(p+32)!==end)bad();
    if(p<30||v(0)!==0x04034b50||u(6)!==flags||u(8)!==method||u(26)!==n)bad();
    const start=30+n+u(28),finish=start+csize;
    if(finish>p||b.subarray(nameStart,nameStart+n).some((c,i)=>b[30+i]!==c))bad();
    const name=text(b.subarray(nameStart,nameStart+n));
    if(!/\.amf$/i.test(name)||name.split('/').some(x=>!x||x==='.'||x==='..')||/[\\:\x00-\x1f]/.test(name))bad();
    if(flags&8){
      let q=finish;if(p-q===16&&v(q)===0x08074b50)q+=4;
      if(p-q!==12||v(q)!==sum||v(q+4)!==csize||v(q+8)!==size)bad();
    }else if(p!==finish||v(14)!==sum||v(18)!==csize||v(22)!==size)bad();
    let raw=b.subarray(start,finish);
    if(method===8){
      const reader=new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
      raw=new Uint8Array(size);let n=0;
      try{for(;;){const {done,value}=await reader.read();if(done)break;if(n+value.length>size)fail('AMF ZIP inflated beyond its declared size.');raw.set(value,n);n+=value.length;}}
      finally{await reader.cancel().catch(()=>{});}
      if(n!==size)bad();
    }
    if(crc(raw)!==sum)bad();return raw;
  }
  const ident=[1,0,0,0,0,1,0,0,0,0,1,0];
  function multiply(a,b){
    const c=new Array(12);for(let i=0;i<3;i++)for(let j=0;j<4;j++)c[i*4+j]=a[i*4]*b[j]+a[i*4+1]*b[j+4]+a[i*4+2]*b[j+8]+(j===3?a[i*4+3]:0);return c;
  }
  function instance(n,unit,slicer){
    const valid=new Set(['deltax','deltay','deltaz','rx','ry','rz','scale']);
    if(Array.from(n.children).some(x=>x.namespaceURI||!valid.has(x.localName)))fail('This AMF instance has unsupported print transforms.');
    const d=['deltax','deltay','deltaz'].map(k=>field(n,k,true)*unit), r=['rx','ry','rz'].map(k=>field(n,k,true));
    const scale=only(n,'scale',false)?field(n,'scale'):1;
    if(scale<=0||scale>10000||!slicer&&scale!==1||slicer&&r.some(v=>v!==0))fail('Unsupported AMF instance scale or Slic3r rotation.');
    const [x,y,z]=r.map(t=>t*Math.PI/180),cx=Math.cos(x),sx=Math.sin(x),cy=Math.cos(y),sy=Math.sin(y),cz=Math.cos(z),sz=Math.sin(z);
    return multiply([cz,-sz,0,d[0],sz,cz,0,d[1],0,0,1,d[2]],multiply([cy,0,sy,0,0,1,0,0,-sy,0,cy,0],[scale,0,0,0,0,cx*scale,-sx*scale,0,0,sx*scale,cx*scale,0]));
  }
  async function read(file){
    if(!file.size||file.size>LIMIT)fail('AMF mesh input is limited to 8 MB.');
    let b=new Uint8Array(await file.arrayBuffer());if(b[0]===80&&b[1]===75)b=await unzipOne(b);
    const source=text(b);if(/<!DOCTYPE|<!ENTITY/i.test(source))fail('AMF external XML definitions are not supported.');
    const root=new DOMParser().parseFromString(source,'application/xml').documentElement;
    if(root?.namespaceURI||root?.localName!=='amf'||root.querySelector('parsererror'))fail('Not a readable AMF XML file.');
    const ver=root.getAttribute('version'),u=root.getAttribute('unit')??'millimeter';
    if(ver&&!/^1(?:\.[012])?$/.test(ver)||!Object.hasOwn(UNIT,u))fail('Unsupported AMF version or unit.');
    const unit=UNIT[u],table=new Map(),used=new Set(),slicer=kids(root,'metadata').some(n=>/^cad$/i.test(n.getAttribute('type')||'')&&/^slic3r/i.test(n.textContent.trim()));
    let totals=0, verts=0, links=0;
    function add(id,entry){if(table.has(id)||table.size>=1024)fail('Duplicate or too many AMF objects and constellations.');table.set(id,entry);}
    for(const object of kids(root,'object')){
      const mesh=only(object,'mesh'),vs=only(mesh,'vertices'),vertices=kids(vs,'vertex'),vols=kids(mesh,'volume');
      if(!vertices.length||!vols.length||kids(vs,'edge').length)fail('AMF export needs straight-sided triangle volumes.');
      if((verts+=vertices.length)>MAX*3)fail('AMF vertex limit exceeded.');
      const pts=vertices.map(n=>{
        if(kids(n,'normal').length)fail('AMF curved-edge normals are not supported.');
        const c=only(n,'coordinates');return ['x','y','z'].map(k=>field(c,k)*unit);
      });
      const faces=[];
      for(const volume of vols){
        if(volume.hasAttribute('type')&&volume.getAttribute('type')!=='object'||kids(volume,'metadata').some(n=>{const k=n.getAttribute('type');return k==='slic3r.matrix'||k==='slic3r.modifier'&&n.textContent.trim()!=='0'||k==='slic3r.volume_type'&&n.textContent.trim()!=='ModelPart';}))fail('AMF support, modifier and transformed volumes are not supported.');
        const tris=kids(volume,'triangle');if(!tris.length||(totals+=tris.length)>MAX)fail('AMF volume is empty or exceeds the triangle limit.');
        for(const triangle of tris){
          const ids=['v1','v2','v3'].map(k=>field(triangle,k));
          if(new Set(ids).size!==3||ids.some(i=>!Number.isSafeInteger(i)||i<0||i>=pts.length))fail('Invalid AMF triangle vertex index.');
          faces.push(ids);
        }
      }
      add(numberID(object.getAttribute('id')),{pts,faces});
    }
    if(!table.size)fail('No usable AMF mesh objects found.');
    for(const c of kids(root,'constellation')){
      const members=kids(c,'instance');if(!members.length||(links+=members.length)>MAX)fail('AMF constellation is empty or has too many instances.');
      add(numberID(c.getAttribute('id')),{members:members.map(n=>{const id=numberID(n.getAttribute('objectid'));used.add(id);return [id,instance(n,unit,slicer)];})});
    }
    const pos=[],path=new Set(),seen=new Set();let visits=0;
    function emit(id,m,depth){
      const n=table.get(id);if(!n||path.has(id)||depth>32||++visits>MAX)fail('Unresolved, cyclic or oversized AMF constellation.');
      seen.add(id);
      if(n.members){path.add(id);for(const [child,x] of n.members)emit(child,multiply(m,x),depth+1);path.delete(id);return;}
      if(pos.length+9*n.faces.length>9*MAX)fail('AMF export exceeds 150,000 triangles.');
      for(const f of n.faces)for(const k of f){const [x,y,z]=n.pts[k];for(let row=0;row<12;row+=4){const a=m[row]*x+m[row+1]*y+m[row+2]*z+m[row+3];if(!Number.isFinite(a)||Math.abs(a)>1e10)fail('AMF position is out of range.');pos.push(a);}}
    }
    for(const id of table.keys())if(!used.has(id))emit(id,ident,0);
    if(seen.size!==table.size||!pos.length)fail('AMF contains unreachable geometry or cyclic placement.');
    return {pos:new Float32Array(pos)};
  }
  window.ConvertAmfMesh=read;
})();
