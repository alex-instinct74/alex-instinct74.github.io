// VTK meshes (.vtk legacy, .vtu, .vtp): points and point data to CSV, surface to OBJ
(function(){
  const bad=m=>{throw Error(m||'This VTK file is damaged or cut off.');};
  const MAX=3000000;
  const TYPES={int8:[1,'getInt8'],uint8:[1,'getUint8'],int16:[2,'getInt16'],uint16:[2,'getUint16'],int32:[4,'getInt32'],uint32:[4,'getUint32'],int64:[8,'getBigInt64'],uint64:[8,'getBigUint64'],float32:[4,'getFloat32'],float64:[8,'getFloat64']};
  const LEGACY={bit:null,char:'int8',signed_char:'int8',unsigned_char:'uint8',short:'int16',unsigned_short:'uint16',int:'int32',unsigned_int:'uint32',long:'int64',unsigned_long:'uint64',vtkidtype:'int32',float:'float32',double:'float64',vtktypeint32:'int32',vtktypeint64:'int64',vtktypeuint8:'uint8'};
  function numbers(bytes,type,le){
    const t=TYPES[type];if(!t)bad('This mesh uses a number type this page does not read.');
    const n=Math.floor(bytes.length/t[0]);if(n>MAX*9)bad('This mesh is too large to convert here.');
    const d=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength),out=new Array(n);
    for(let i=0;i<n;i++){const v=d[t[1]](i*t[0],le);out[i]=typeof v==='bigint'?Number(v):v;}
    return out;
  }
  // ---------- legacy .vtk ----------
  function legacy(b){
    let p=0;
    const line=()=>{if(p>=b.length)return null;let e=b.indexOf(10,p);if(e<0)e=b.length;const s=String.fromCharCode.apply(null,b.subarray(p,Math.min(e,p+4000))).replace(/\r$/,'');p=e+1;return s;};
    const next=()=>{let s;do{s=line();}while(s!==null&&!s.trim());return s===null?null:s.trim().split(/\s+/);};
    if(!/^# vtk DataFile Version/i.test(line()||''))bad('This is not a VTK file.');
    line();
    const mode=(next()||[])[0]?.toUpperCase();if(mode!=='ASCII'&&mode!=='BINARY')bad();
    const read=(n,type)=>{
      if(!(n>=0&&n<=MAX*9))bad('This mesh is too large to convert here.');
      const t=LEGACY[type.toLowerCase()];if(!t)bad('This mesh uses a number type this page does not read.');
      if(mode==='BINARY'){const size=n*TYPES[t][0];if(p+size>b.length)bad();const v=numbers(b.slice(p,p+size),t,false);p+=size;return v;}
      const out=[];
      while(out.length<n){const s=line();if(s===null)bad();for(const x of s.split(/\s+/))if(x)out.push(/^-?inf/i.test(x)?(x[0]==='-'?-Infinity:Infinity):Number(x));}
      if(out.length!==n)bad();
      return out;
    };
    const m={points:[],cells:[],data:[]};
    let cellCount=0,where=null,tuples=0,pendingTypes=null;const blocks={};
    // cell lists come as "n a b c" runs, or (file version 5) as offsets plus connectivity
    const cellList=(count,size)=>{
      const save=p,head=next();
      if(head&&head[0].toUpperCase()==='OFFSETS'){
        const off=read(count,head[1]),ch=next();if(!ch||ch[0].toUpperCase()!=='CONNECTIVITY')bad();
        const con=read(size,ch[1]);return off.slice(0,-1).map((o,i)=>con.slice(o,off[i+1]));
      }
      p=save;const v=read(size,'int'),out=[];
      for(let i=0;i<v.length;){const n=v[i++];if(n<0||i+n>v.length)bad();out.push(v.slice(i,i+n));i+=n;}
      return out;
    };
    for(let w=next();w;w=next()){
      const k=w[0].toUpperCase();
      if(k==='DATASET'){if(!/^(POLYDATA|UNSTRUCTURED_GRID)$/i.test(w[1]))bad('Only surface (POLYDATA) and unstructured-grid VTK meshes are supported, not '+w[1]+'.');}
      else if(k==='POINTS'){const n=+w[1],v=read(n*3,w[2]);for(let i=0;i<n;i++)m.points.push([v[i*3],v[i*3+1],v[i*3+2]]);}
      else if(k==='CELLS'){blocks.cells=cellList(+w[1],+w[2]);}
      else if(k==='CELL_TYPES'){pendingTypes=read(+w[1],'int');}
      else if(k==='VERTICES'||k==='LINES'){cellList(+w[1],+w[2]).forEach(ids=>m.cells.push({type:k==='LINES'?4:2,ids}));}
      else if(k==='POLYGONS'){cellList(+w[1],+w[2]).forEach(ids=>m.cells.push({type:7,ids}));}
      else if(k==='TRIANGLE_STRIPS'){cellList(+w[1],+w[2]).forEach(ids=>m.cells.push({type:6,ids}));}
      else if(k==='POINT_DATA'){where='point';tuples=+w[1];}
      else if(k==='CELL_DATA'){where='cell';tuples=+w[1];}
      else if(k==='METADATA'){let s;do{s=line();}while(s!==null&&s.trim());}
      else if(where&&(k==='SCALARS')){const comps=+(w[3]||1),save=p,t=next();if(!t||t[0].toUpperCase()!=='LOOKUP_TABLE')p=save;const v=read(tuples*comps,w[2]);if(where==='point')m.data.push({name:w[1],comps,values:v});}
      else if(where&&(k==='VECTORS'||k==='NORMALS')){const v=read(tuples*3,w[2]);if(where==='point')m.data.push({name:w[1],comps:3,values:v});}
      else if(where&&k==='TENSORS'){const v=read(tuples*9,w[2]);if(where==='point')m.data.push({name:w[1],comps:9,values:v});}
      else if(where&&k==='TEXTURE_COORDINATES'){const c=+w[2],v=read(tuples*c,w[3]);if(where==='point')m.data.push({name:w[1],comps:c,values:v});}
      else if(where&&k==='COLOR_SCALARS'){const c=+w[2],v=read(tuples*c,mode==='BINARY'?'unsigned_char':'float');if(where==='point')m.data.push({name:w[1],comps:c,values:v});}
      else if(where&&k==='LOOKUP_TABLE'){read(+w[2]*4,mode==='BINARY'?'unsigned_char':'float');}
      else if(k==='FIELD'){
        for(let i=0;i<+w[2];i++){const a=next();if(!a)bad();const c=+a[1],n=+a[2];const v=read(c*n,a[3]);if(where==='point'&&n===tuples)m.data.push({name:a[0],comps:c,values:v});}
      }
      else bad('This VTK file has a section this page does not read ('+k.slice(0,30)+').');
    }
    if(blocks.cells){if(!pendingTypes||pendingTypes.length!==blocks.cells.length)bad();blocks.cells.forEach((ids,i)=>m.cells.push({type:pendingTypes[i],ids}));}
    return m;
  }
  // ---------- XML .vtu / .vtp ----------
  const b64=s=>{try{const t=atob(s);return Uint8Array.from(t,c=>c.charCodeAt(0));}catch{bad();}};
  function lz4(src,size){
    const out=new Uint8Array(size);let i=0,o=0;
    const more=n=>{if(n===15){let x;do{x=src[i++];n+=x;}while(x===255);}return n;};
    while(i<src.length){
      const t=src[i++];const lit=more(t>>4);if(i+lit>src.length||o+lit>size)bad();out.set(src.subarray(i,i+lit),o);i+=lit;o+=lit;
      if(i>=src.length)break;
      const off=src[i]|src[i+1]<<8;i+=2;const len=more(t&15)+4;if(!off||off>o||o+len>size)bad();
      for(let k=0;k<len;k++,o++)out[o]=out[o-off];
    }
    if(o!==size)bad();return out;
  }
  async function inflate(u,size){
    const out=new Uint8Array(await new Response(new Blob([u]).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer());
    if(out.length!==size)bad();return out;
  }
  async function xml(b){
    const latin=new TextDecoder('latin1').decode(b);
    let text=latin,raw=null,appendedText=null;
    const a=latin.indexOf('<AppendedData');
    if(a>=0){
      const open=latin.indexOf('>',a),mark=latin.indexOf('_',open),end=latin.lastIndexOf('</AppendedData>');
      if(mark<0||end<0)bad();
      if(/encoding\s*=\s*"raw"/.test(latin.slice(a,open)))raw=b.subarray(mark+1,end);else appendedText=latin.slice(mark+1,end).replace(/\s+/g,'');
      text=latin.slice(0,a)+latin.slice(end+15);
    }
    const doc=new DOMParser().parseFromString(new TextDecoder().decode(Uint8Array.from(text,c=>c.charCodeAt(0))),'application/xml');
    const root=doc.documentElement;
    if(!root||root.nodeName!=='VTKFile'||doc.getElementsByTagName('parsererror').length)bad('This is not a readable VTK XML file.');
    const kind=root.getAttribute('type');
    if(kind!=='PolyData'&&kind!=='UnstructuredGrid')bad('Only .vtu (unstructured grid) and .vtp (polydata) meshes are supported.');
    const le=root.getAttribute('byte_order')!=='BigEndian',hw=root.getAttribute('header_type')==='UInt64'?8:4,comp=root.getAttribute('compressor');
    if(comp&&comp!=='vtkZLibDataCompressor'&&comp!=='vtkLZ4DataCompressor')bad('This file uses a compressor this page does not read (only zlib and LZ4).');
    const word=(u,i)=>{const d=new DataView(u.buffer,u.byteOffset,u.byteLength);return hw===8?Number(d.getBigUint64(i*8,le)):d.getUint32(i*4,le);};
    async function payload(source,isText){
      // returns the plain bytes of one array from a base64 string or raw bytes
      const take=(at,n)=>{if(!isText){if(at+n>source.length)bad();return [source.subarray(at,at+n),at+n];}const chars=Math.ceil(n/3)*4;if(at+chars>source.length)bad();return [b64(source.slice(at,at+chars)).subarray(0,n),at+chars];};
      if(!comp){
        const [head,after]=take(0,hw);const n=word(head,0);if(n>MAX*72)bad();
        if(!isText)return take(hw,n)[0];
        if(source.slice(0,Math.ceil(hw/3)*4).endsWith('=')){const sep=take(after,n);if(sep[0].length===n)return sep[0];}
        return take(0,hw+n)[0].subarray(hw);
      }
      const blocks=word(take(0,hw)[0],0);if(!(blocks>=0&&blocks<100000))bad();
      if(!blocks)return new Uint8Array(0);
      let [head,at]=take(0,hw*(3+blocks));
      const size=word(head,1),last=word(head,2)||size,sizes=Array.from({length:blocks},(_,i)=>word(head,3+i));
      const total=sizes.reduce((x,y)=>x+y,0);
      if(size*blocks>MAX*72)bad('This mesh is too large to convert here.');
      const body=take(at,total)[0];
      const out=new Uint8Array(size*(blocks-1)+last);let s=0,o=0;
      for(let i=0;i<blocks;i++){const want=i===blocks-1?last:size,part=body.subarray(s,s+sizes[i]);out.set(comp==='vtkLZ4DataCompressor'?lz4(part,want):await inflate(part,want),o);s+=sizes[i];o+=want;}
      return out;
    }
    async function array(el){
      const format=el.getAttribute('format')||'ascii',type=(el.getAttribute('type')||'').toLowerCase();
      if(!TYPES[type])return null;
      // VTK may nest InformationKey elements inside an array, so read only the array's own text
      const own=[...el.childNodes].filter(n=>n.nodeType===3||n.nodeType===4).map(n=>n.textContent).join(' ');
      if(format==='ascii')return own.trim().split(/\s+/).filter(Boolean).map(Number);
      let bytes;
      if(format==='binary')bytes=await payload(own.replace(/\s+/g,''),true);
      else if(format==='appended'){const off=+el.getAttribute('offset');bytes=raw?await payload(raw.subarray(off),false):await payload((appendedText||'').slice(off),true);}
      else bad();
      return numbers(bytes,type,le);
    }
    const child=(el,name)=>[...el.children].find(c=>c.nodeName===name);
    const named=(el,name)=>el&&[...el.children].find(c=>c.getAttribute('Name')===name);
    const m={points:[],cells:[],data:[]};
    const pieces=[...root.getElementsByTagName('Piece')];
    if(!pieces.length)bad();
    for(const piece of pieces){
      const base=m.points.length,n=+piece.getAttribute('NumberOfPoints');
      const pts=child(piece,'Points'),el=pts&&child(pts,'DataArray');
      if(n){
        const v=el&&await array(el);if(!v||v.length!==n*3)bad();
        for(let i=0;i<n;i++)m.points.push([v[i*3],v[i*3+1],v[i*3+2]]);
      }
      if(m.points.length>MAX)bad('This mesh is too large to convert here.');
      for(const [section,type] of kind==='PolyData'?[['Verts',2],['Lines',4],['Strips',6],['Polys',7]]:[['Cells',0]]){
        const sec=child(piece,section);if(!sec)continue;
        const conEl=named(sec,'connectivity'),offEl=named(sec,'offsets');if(!conEl||!offEl)continue;
        const con=await array(conEl),off=await array(offEl),types=type?null:await array(named(sec,'types'));
        if(!con||!off)bad();
        let start=0;off.forEach((end,i)=>{if(end<start||end>con.length)bad();m.cells.push({type:type||types[i],ids:con.slice(start,end).map(x=>x+base)});start=end;});
      }
      const pd=child(piece,'PointData');
      if(pd&&n)for(const d of pd.children){
        const v=await array(d),comps=+(d.getAttribute('NumberOfComponents')||1),name=d.getAttribute('Name')||'data';
        if(!v||v.length!==n*comps)continue;
        let col=m.data.find(x=>x.name===name&&x.comps===comps);
        if(!col){col={name,comps,values:new Array(base*comps).fill('')};m.data.push(col);}
        while(col.values.length<base*comps)col.values.push('');
        for(const x of v)col.values.push(x);
      }
    }
    return m;
  }
  // faces of solid cells, listed with outward winding (VTK corner order)
  const SOLID={10:[[0,1,3],[1,2,3],[2,0,3],[0,2,1]],12:[[0,4,7,3],[1,2,6,5],[0,1,5,4],[3,7,6,2],[0,3,2,1],[4,5,6,7]],13:[[0,1,2],[3,5,4],[0,3,4,1],[1,4,5,2],[2,5,3,0]],14:[[0,3,2,1],[0,1,4],[1,2,4],[2,3,4],[3,0,4]],11:[[0,4,6,2],[1,3,7,5],[0,1,5,4],[2,6,7,3],[0,2,3,1],[4,5,7,6]]};
  function surface(m){
    const faces=[],solid=new Map();
    for(const c of m.cells){
      const ids=c.ids;if(ids.some(i=>!(i>=0&&i<m.points.length)))bad();
      if((c.type===5||c.type===7||c.type===9)&&ids.length>2)faces.push(ids);
      else if(c.type===8&&ids.length===4)faces.push([ids[0],ids[1],ids[3],ids[2]]);
      else if(c.type===6){for(let i=0;i+2<ids.length;i++)faces.push(i%2?[ids[i+1],ids[i],ids[i+2]]:[ids[i],ids[i+1],ids[i+2]]);}
      else if(SOLID[c.type]){for(const f of SOLID[c.type]){const face=f.map(i=>ids[i]),key=face.slice().sort((x,y)=>x-y).join();if(solid.has(key))solid.set(key,null);else solid.set(key,face);}}
      else if(c.type>20)bad('This mesh has higher-order cells, which this page does not turn into a surface. Convert it to CSV instead.');
      if(faces.length+solid.size>MAX)bad('This mesh is too large to convert here.');
    }
    for(const f of solid.values())if(f)faces.push(f);
    return faces;
  }
  window.ConvertVtk=async function(file,ext,target){
    if(file.size>64*1024*1024)bad('This mesh file is larger than 64 MB.');
    const b=new Uint8Array(await file.arrayBuffer());
    const m=ext==='vtk'&&b[0]===35?legacy(b):await xml(b);
    if(!m.points.length)bad('This mesh has no points.');
    if(target==='obj'){
      const faces=surface(m);if(!faces.length)bad('This mesh has no surface faces (only points or lines). Convert it to CSV instead.');
      return new Blob([m.points.map(p=>'v '+p.join(' ')+'\n').join(''),faces.map(f=>'f '+f.map(i=>i+1).join(' ')+'\n').join('')],{type:'text/plain'});
    }
    const q=s=>{if(/^[=+\-@\t\r]/.test(s))s="'"+s;return /[",\r\n]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s;};
    const head=['x','y','z'];
    for(const d of m.data)for(let k=0;k<d.comps;k++)head.push(q(d.comps>1?d.name+'_'+k:d.name));
    const rows=[head.join(',')];
    for(let i=0;i<m.points.length;i++){const r=m.points[i].slice();for(const d of m.data)for(let k=0;k<d.comps;k++){const v=d.values[i*d.comps+k];r.push(v===undefined?'':v);}rows.push(r.join(','));}
    return new Blob([rows.join('\r\n')+'\r\n'],{type:'text/csv'});
  };
})();
