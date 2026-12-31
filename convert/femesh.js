// Gmsh .msh, Abaqus .inp, Universal .unv, SU2, Medit .mesh and Nastran .nas meshes: outer surface to OBJ/STL, nodes to CSV
(function(){
  const bad=m=>{throw Error(m||'This mesh file is damaged or cut off.');};
  const MAXN=2000000,MAXE=3000000;
  // Gmsh element type: [node count, shape, corner count]
  const G={1:[2,'line'],2:[3,'tri'],3:[4,'quad'],4:[4,'tet'],5:[8,'hex'],6:[6,'wedge'],7:[5,'pyr'],8:[3,'line'],9:[6,'tri'],10:[9,'quad'],11:[10,'tet'],12:[27,'hex'],13:[18,'wedge'],14:[14,'pyr'],15:[1,'point'],16:[8,'quad'],17:[20,'hex'],18:[15,'wedge'],19:[13,'pyr'],20:[9,'tri'],21:[10,'tri'],26:[4,'line'],27:[5,'line'],29:[20,'tet'],30:[35,'tet'],36:[16,'quad'],92:[64,'hex']};
  const CORNERS={tri:3,quad:4,tet:4,hex:8,wedge:6,pyr:5};
  const FACES={tet:[[0,2,1],[0,1,3],[0,3,2],[1,2,3]],hex:[[0,3,2,1],[4,5,6,7],[0,1,5,4],[1,2,6,5],[2,3,7,6],[3,0,4,7]],wedge:[[0,2,1],[3,4,5],[0,1,4,3],[1,2,5,4],[2,0,3,5]],pyr:[[0,3,2,1],[0,1,4],[1,2,4],[2,3,4],[3,0,4]]};
  function model(){return {xyz:[],ids:[],surf:[],solid:[],count:0};}
  function addNode(m,map,id,x,y,z){
    if(!(Number.isFinite(x)&&Number.isFinite(y)&&Number.isFinite(z)))bad();
    if(m.ids.length>=MAXN)bad('This mesh is too large to convert here.');
    map.set(id,m.ids.length);m.ids.push(id);m.xyz.push(x,y,z);
  }
  function addElem(m,map,shape,nodes){
    const k=CORNERS[shape];if(!k)return;
    const c=[];for(let i=0;i<k;i++){const v=map.get(nodes[i]);if(v===undefined)bad('An element in this mesh points to a node that is not in the file.');c.push(v);}
    if(++m.count>MAXE)bad('This mesh is too large to convert here.');
    if(shape==='wedge'){const P=m.xyz,q=(i,j)=>P[3*c[i]+j],u=[0,1,2].map(j=>q(1,j)-q(0,j)),v=[0,1,2].map(j=>q(2,j)-q(0,j)),w=[0,1,2].map(j=>q(3,j)+q(4,j)+q(5,j)-q(0,j)-q(1,j)-q(2,j));
      if((u[1]*v[2]-u[2]*v[1])*w[0]+(u[2]*v[0]-u[0]*v[2])*w[1]+(u[0]*v[1]-u[1]*v[0])*w[2]<0)c.splice(0,6,c[0],c[2],c[1],c[3],c[5],c[4]);}
    if(FACES[shape])m.solid.push([shape,c]);else m.surf.push(c);
  }
  // ---------- Gmsh ----------
  function gmsh(b){
    let p=0;
    const line=()=>{if(p>=b.length)return null;let e=b.indexOf(10,p);if(e<0)e=b.length;if(e-p>100000)bad();let s='';for(let i=p;i<e;i+=8000)s+=String.fromCharCode.apply(null,b.subarray(i,Math.min(e,i+8000)));p=e+1;return s.trim();};
    const need=()=>{let s;do{s=line();if(s===null)bad();}while(!s);return s;};
    const nums=()=>need().split(/\s+/).map(Number);
    let first=line();while(first==='')first=line();
    if(first&&first[0]==='(')bad('This looks like an ANSYS Fluent .msh, which is not supported. This reads Gmsh meshes.');
    if(first!=='$MeshFormat')bad('This is not a Gmsh mesh this page reads (format 2.2 or 4.1).');
    const [ver,type,size]=need().split(/\s+/).map(Number);
    const v2=ver>=2&&ver<3,v4=ver===4.1;
    if(!v2&&!v4)bad('Gmsh format '+ver+' is not supported. Save it as 4.1 or 2.2 in Gmsh.');
    const bin=type===1;let le=true;
    const d=new DataView(b.buffer,b.byteOffset,b.byteLength);
    const room=n=>{if(p+n>b.length)bad();};
    const int=()=>{room(4);const v=d.getInt32(p,le);p+=4;return v;};
    const dbl=()=>{room(8);const v=d.getFloat64(p,le);p+=8;return v;};
    const sizet=()=>{room(8);const v=Number(d.getBigUint64(p,le));p+=8;return v;};
    if(bin){if(size!==8)bad('This binary Gmsh file uses a number size this page does not read.');room(4);le=d.getInt32(p,true)===1;p+=4;}
    const m=model(),map=new Map();let sawN=false,sawE=false;
    while(true){
      let s=line();if(s===null)break;if(!s||s[0]!=='$')continue;
      if(s==='$Nodes'){
        sawN=true;
        if(v2){const n=Number(need());if(!(n>=0&&n<=MAXN))bad('This mesh is too large or damaged.');
          for(let i=0;i<n;i++){if(bin){const id=int();addNode(m,map,id,dbl(),dbl(),dbl());}else{const a=nums();addNode(m,map,a[0],a[1],a[2],a[3]);}}
        }else{
          const [blocks,total]=bin?[sizet(),sizet(),sizet(),sizet()]:nums();if(!(total>=0&&total<=MAXN&&blocks<=MAXN))bad('This mesh is too large or damaged.');
          for(let k=0;k<blocks;k++){
            const [dim,,par,n]=bin?[int(),int(),int(),sizet()]:nums();if(!(n>=0&&n<=total))bad();
            const ids=[];for(let i=0;i<n;i++)ids.push(bin?sizet():Number(need()));
            for(let i=0;i<n;i++){if(bin){addNode(m,map,ids[i],dbl(),dbl(),dbl());if(par)for(let j=0;j<dim;j++)dbl();}else{const a=nums();addNode(m,map,ids[i],a[0],a[1],a[2]);}}
          }
          if(m.ids.length!==total)bad();
        }
      }else if(s==='$Elements'){
        if(!sawN)bad();sawE=true;
        if(v2){const n=Number(need());if(!(n>=0&&n<=MAXE))bad('This mesh is too large or damaged.');
          if(bin){for(let done=0;done<n;){const t=int(),c=int(),tags=int(),g=G[t];if(!g)bad('This mesh uses an element type this page does not read.');if(!(c>0&&done+c<=n&&tags>=0&&tags<100))bad();
              for(let i=0;i<c;i++){int();for(let j=0;j<tags;j++)int();const nd=[];for(let j=0;j<g[0];j++)nd.push(int());addElem(m,map,g[1],nd);}done+=c;}}
          else for(let i=0;i<n;i++){const a=nums(),g=G[a[1]];if(!g)bad('This mesh uses an element type this page does not read.');const nd=a.slice(3+a[2]);if(nd.length!==g[0])bad();addElem(m,map,g[1],nd);}
        }else{
          const [blocks,total]=bin?[sizet(),sizet(),sizet(),sizet()]:nums();if(!(total>=0&&total<=MAXE&&blocks<=MAXE))bad('This mesh is too large or damaged.');
          let done=0;
          for(let k=0;k<blocks;k++){
            const [,,t,n]=bin?[int(),int(),int(),sizet()]:nums();const g=G[t];if(!g)bad('This mesh uses an element type this page does not read.');if(!(n>=0&&done+n<=total))bad();
            for(let i=0;i<n;i++){let nd;if(bin){sizet();nd=[];for(let j=0;j<g[0];j++)nd.push(sizet());}else{nd=nums().slice(1);if(nd.length!==g[0])bad();}addElem(m,map,g[1],nd);}
            done+=n;
          }
          if(done!==total)bad();
        }
      }else continue;
      if(need()!=='$End'+s.slice(1))bad();
    }
    if(!sawE)bad();
    return m;
  }
  // ---------- Abaqus ----------
  function shapeOf(t){
    let r;
    if((r=/^(?:C3D|DC3D|AC3D)(\d+)/.exec(t)))return {4:'tet',10:'tet',5:'pyr',6:'wedge',15:'wedge',8:'hex',20:'hex',27:'hex'}[r[1]]||null;
    if((r=/^(?:CPS|CPE|CPEG|CAX|CGAX|M3D|SFM3D|R3D|DS|DC2D|AC2D)(\d)/.exec(t)))return {3:'tri',6:'tri',4:'quad',8:'quad',9:'quad'}[r[1]]||null;
    if(/^(STRI3|STRI65|S3|S6)/.test(t))return 'tri';
    if(/^(S4|S8|S9)/.test(t))return 'quad';
    return null;
  }
  function inp(text){
    const lines=text.split(/\r\n?|\n/);
    const top={name:'',nodes:[],elems:[]},parts=new Map(),instances=[];
    let part=top,inst=null,mode='',etype='',pending=null,any=false;
    for(const raw of lines){
      const s=raw.trim();if(!s||s.startsWith('**'))continue;
      if(s[0]==='*'){
        if(pending)bad();
        const f=s.slice(1).split(',').map(x=>x.trim()),key=f[0].toUpperCase().replace(/\s+/g,' ');
        const opt={};for(const x of f.slice(1)){const i=x.indexOf('=');opt[(i<0?x:x.slice(0,i)).trim().toUpperCase()]=i<0?'':x.slice(i+1).trim().replace(/^"|"$/g,'');}
        mode='';
        if(key==='NODE'){if(opt.INPUT)bad('This model keeps its nodes in another file, which is not available here.');if(opt.SYSTEM&&opt.SYSTEM.toUpperCase()!=='R')bad('This model uses cylindrical or spherical node coordinates, which are not supported.');mode='node';any=true;}
        else if(key==='ELEMENT'){if(opt.INPUT)bad('This model keeps its elements in another file, which is not available here.');mode='elem';etype=(opt.TYPE||'').toUpperCase();}
        else if(key==='INCLUDE')bad('This model pulls in another file with *INCLUDE, which is not available here.');
        else if(['NGEN','NFILL','ELGEN','ELCOPY','NCOPY','NMAP','SYSTEM'].includes(key))bad('This model generates or moves nodes with *'+key+', which is not supported.');
        else if(key==='PART'){part={nodes:[],elems:[]};parts.set((opt.NAME||'').toUpperCase(),part);}
        else if(key==='END PART')part=top;
        else if(key==='INSTANCE'){const src=parts.get((opt.PART||'').toUpperCase());inst={src,moves:[],own:{nodes:[],elems:[]}};part=inst.own;mode='inst';}
        else if(key==='END INSTANCE'){if(inst)instances.push(inst);inst=null;part=top;}
        continue;
      }
      if(mode==='node'){const a=s.split(',').map(x=>x.trim());const n=(i)=>a[i]?Number(a[i]):0;part.nodes.push([Number(a[0]),n(1),n(2),n(3)]);if(part.nodes.length>MAXN)bad('This mesh is too large to convert here.');}
      else if(mode==='elem'){const a=s.split(',').map(x=>x.trim()).filter(x=>x!=='').map(Number);pending=pending?pending.concat(a):a;if(!s.endsWith(',')){part.elems.push([etype,pending.slice(1)]);pending=null;if(part.elems.length>MAXE)bad('This mesh is too large to convert here.');}}
      else if(mode==='inst'){inst.moves.push(s.split(',').filter(x=>x.trim()!=='').map(Number));}
    }
    if(pending)bad();
    if(!any)bad('No Abaqus *NODE data was found. Other programs also use .inp; this reads Abaqus and CalculiX meshes.');
    const m=model();
    const emit=(src,moves)=>{
      const map=new Map();
      for(let [id,x,y,z] of src.nodes){
        // translation first, then rotation about the line a-b
        const t=moves[0];if(t&&t.length<=3){x+=t[0]||0;y+=t[1]||0;z+=t[2]||0;}
        const r=moves[1];
        if(r&&r.length===7){const [ax,ay,az,bx,by,bz,deg]=r;let u=bx-ax,v=by-ay,w=bz-az;const L=Math.hypot(u,v,w)||1;u/=L;v/=L;w/=L;const c=Math.cos(deg*Math.PI/180),sn=Math.sin(deg*Math.PI/180),px=x-ax,py=y-ay,pz=z-az,dot=u*px+v*py+w*pz;
          x=ax+px*c+(v*pz-w*py)*sn+u*dot*(1-c);y=ay+py*c+(w*px-u*pz)*sn+v*dot*(1-c);z=az+pz*c+(u*py-v*px)*sn+w*dot*(1-c);}
        addNode(m,map,id,x,y,z);
      }
      for(const [t,nd] of src.elems){const sh=shapeOf(t);if(sh&&nd.length>=CORNERS[sh])addElem(m,map,sh,nd);}
    };
    if(top.nodes.length||top.elems.length)emit(top,[]);
    if(instances.length)for(const i of instances)emit(i.src&&!i.own.nodes.length?i.src:i.own,i.moves);
    else for(const p of parts.values())emit(p,[]);
    return m;
  }
  // ---------- UNV, SU2, Medit, Nastran ----------
  const real=t=>{let v=Number(t);if(Number.isFinite(v)&&t!=='')return v;v=Number(t.replace(/[dD]/,'E').replace(/([0-9.])([+-]\d+)$/,'$1E$2'));return t===''?NaN:v;};
  function unv(text){
    const L=text.split(/\r\n?|\n/),m=model(),map=new Map(),elems=[];let i=0;
    // universal element codes: shape and where the corner nodes sit (mid-side nodes are interleaved)
    const U={};for(const [codes,shape,at] of [[[41,51,61,74,81,91],'tri',[0,1,2]],[[42,52,62,72,82,92],'tri',[0,2,4]],[[44,54,64,71,84,94,122],'quad',[0,1,2,3]],[[45,55,65,75,85,95],'quad',[0,2,4,6]],[[111],'tet',[0,1,2,3]],[[118],'tet',[0,2,4,9]],[[112],'wedge',[0,1,2,3,4,5]],[[113],'wedge',[0,2,4,9,11,13]],[[115],'hex',[0,1,2,3,4,5,6,7]],[[116],'hex',[0,2,4,6,12,14,16,18]]])for(const c of codes)U[c]=[shape,at];
    const ints=()=>{if(i>=L.length)bad();return L[i++].trim().split(/\s+/).map(Number);};
    while(i<L.length){
      if(L[i++].trim()!=='-1')continue;
      const set=(L[i++]||'').trim();
      if(set==='2411'||set==='781'){while(true){if(i>=L.length)bad();if(L[i].trim()==='-1')break;const h=ints();if(i>=L.length)bad();const c=L[i++].trim().split(/\s+/);addNode(m,map,h[0],real(c[0]||''),real(c[1]||''),real(c[2]||''));}}
      else if(set==='2412'){while(true){if(i>=L.length)bad();if(L[i].trim()==='-1')break;const h=ints(),code=h[1],n=h[5];if(!(n>0&&n<=64))bad();if([11,21,22,23,24].includes(code))i++;const nd=[];while(nd.length<n)nd.push(...ints());if(U[code])elems.push([U[code],nd]);if(elems.length>MAXE)bad('This mesh is too large to convert here.');}}
      else while(i<L.length&&L[i].trim()!=='-1')i++;
      i++;
    }
    if(!m.ids.length)bad('No mesh nodes were found. This reads Universal files that hold a finite element mesh (datasets 2411 and 2412).');
    for(const [[shape,at],nd] of elems)addElem(m,map,shape,at.map(k=>nd[k]));
    return m;
  }
  function su2(text){
    const L=text.split(/\r\n?|\n/).map(x=>x.replace(/%.*/,'').trim()).filter(Boolean),m=model(),map=new Map(),elems=[];
    const T={5:['tri',3],9:['quad',4],10:['tet',4],12:['hex',8],13:['wedge',6],14:['pyr',5]};
    let dim=0,i=0,r;
    while(i<L.length){
      const s=L[i++];
      if((r=/^NDIME\s*=\s*(\d+)/.exec(s)))dim=+r[1];
      else if((r=/^NZONE\s*=\s*(\d+)/.exec(s))){if(+r[1]>1)bad('This SU2 file holds several zones, which is not supported.');}
      else if((r=/^NELEM\s*=\s*(\d+)/.exec(s))){const n=+r[1];if(n>MAXE||i+n>L.length)bad();for(let k=0;k<n;k++){const a=L[i++].split(/\s+/).map(Number),t=T[a[0]];if(t){if(a.length<1+t[1])bad();elems.push([t[0],a.slice(1,1+t[1])]);}else if(a[0]!==3)bad('This mesh uses an element type this page does not read.');}}
      else if((r=/^NPOIN\s*=\s*(\d+)/.exec(s))){const n=+r[1];if(!(dim===2||dim===3)||n>MAXN||i+n>L.length)bad();for(let k=0;k<n;k++){const a=L[i++].split(/\s+/);addNode(m,map,k,Number(a[0]),Number(a[1]),dim===3?Number(a[2]):0);}}
    }
    if(!dim||!m.ids.length)bad('This is not an SU2 mesh.');
    for(const [sh,nd] of elems)addElem(m,map,sh,nd);
    return m;
  }
  function medit(text){
    const t=text.replace(/#.*/g,'').split(/\s+/).filter(Boolean),m=model(),map=new Map(),elems=[];
    if(!/^MeshVersionFormatted$/i.test(t[0]||''))bad('This is not a text Medit .mesh file. Game and 3D-engine .mesh files are a different thing and are not supported.');
    const E={triangles:['tri',3],quadrilaterals:['quad',4],tetrahedra:['tet',4],hexahedra:['hex',8],prisms:['wedge',6],pentahedra:['wedge',6],pyramids:['pyr',5]};
    let dim=3,i=2;
    while(i<t.length){
      const k=t[i++].toLowerCase();
      if(k==='end')break;
      if(k==='dimension')dim=Number(t[i++]);
      else if(k==='vertices'){const n=Number(t[i++]);if(!(n>=0&&n<=MAXN)||!(dim===2||dim===3)||i+n*(dim+1)>t.length)bad();for(let j=1;j<=n;j++){addNode(m,map,j,Number(t[i]),Number(t[i+1]),dim===3?Number(t[i+2]):0);i+=dim+1;}}
      else if(E[k]){const [sh,c]=E[k],n=Number(t[i++]);if(!(n>=0&&n<=MAXE)||i+n*(c+1)>t.length)bad();for(let j=0;j<n;j++){elems.push([sh,t.slice(i,i+c).map(Number)]);i+=c+1;}}
      else while(i<t.length&&/^[-+.\d]/.test(t[i]))i++;
    }
    for(const [sh,nd] of elems)addElem(m,map,sh,nd);
    return m;
  }
  function nastran(text){
    const E={CTRIA3:['tri',3],CTRIA6:['tri',3],CTRIAR:['tri',3],CQUAD4:['quad',4],CQUAD8:['quad',4],CQUADR:['quad',4],CQUAD:['quad',4],CTETRA:['tet',4],CHEXA:['hex',8],CPENTA:['wedge',6],CPYRAM:['pyr',5]};
    const cards=[];let cur=null;
    for(const raw of text.split(/\r\n?|\n/)){
      const line=raw.replace(/\$.*/,'');if(!line.trim())continue;
      if(/^\s*INCLUDE\b/i.test(line))bad('This model pulls in another file with INCLUDE, which is not available here.');
      if(/^ENDDATA/i.test(line))break;
      let name,f,large=false;
      if(line.includes(',')){f=line.split(',').map(x=>x.trim());name=f.shift();if(f.length>8)f=f.slice(0,8);}
      else if(line.includes('\t')){f=line.split('\t').map(x=>x.trim());name=f.shift();f=f.slice(0,8);}
      else{name=line.slice(0,8).trim();large=name.startsWith('*')||name.endsWith('*');f=[];const w=large?16:8;for(let p=8;p<72&&p<line.length;p+=w)f.push(line.slice(p,p+w).trim());while(f.length<(large?4:8))f.push('');}
      const cont=name===''||name[0]==='+'||name[0]==='*';
      if(cont){if(cur)cur.f.push(...f);continue;}
      cur={name:name.replace(/\*$/,'').toUpperCase(),f};
      if(cur.name==='GRID'||E[cur.name]){cards.push(cur);if(cards.length>MAXE+MAXN)bad('This mesh is too large to convert here.');}else cur=null;
    }
    const m=model(),map=new Map();
    for(const c of cards)if(c.name==='GRID'){
      if(Number(c.f[1]||0)!==0)bad('This model places nodes in local coordinate systems, which are not supported.');
      addNode(m,map,Number(c.f[0]),real(c.f[2]||'0'),real(c.f[3]||'0'),real(c.f[4]||'0'));
    }
    if(!m.ids.length)bad('No GRID points were found. This reads Nastran bulk data.');
    for(const c of cards){const e=E[c.name];if(e)addElem(m,map,e[0],c.f.slice(2,2+e[1]).map(Number));}
    return m;
  }
  // ---------- output ----------
  function surface(m){
    let faces=m.surf;
    if(m.solid.length){ // solid model: keep only faces that belong to one element
      const seen=new Map();
      for(const [shape,c] of m.solid)for(const f of FACES[shape]){const v=f.map(i=>c[i]),key=v.slice().sort((a,b)=>a-b).join(' ');if(seen.has(key))seen.set(key,null);else seen.set(key,v);}
      faces=[...seen.values()].filter(Boolean);
      // shells or plates that are not just a skin over the solids are kept too
      for(const c of m.surf)if(!seen.has(c.slice().sort((a,b)=>a-b).join(' ')))faces.push(c);
    }
    const tris=[];
    for(const f of faces)for(let i=1;i+1<f.length;i++)tris.push([f[0],f[i],f[i+1]]);
    return {faces,tris};
  }
  window.ConvertFemMesh=async function(file,target){
    if(file.size>150e6)bad('This mesh is too large to convert here.');
    const bytes=new Uint8Array(await file.arrayBuffer());
    const ext=(/\.([a-z0-9]+)$/i.exec(file.name)||[])[1]?.toLowerCase(),text={inp,unv,su2,mesh:medit,nas:nastran}[ext];
    const m=text?text(new TextDecoder('windows-1252').decode(bytes)):gmsh(bytes);
    if(!m.ids.length)bad('This mesh has no nodes.');
    const P=m.xyz;
    if(target==='csv'){
      const out=['node,x,y,z\n'];for(let i=0;i<m.ids.length;i++)out.push(m.ids[i]+','+P[3*i]+','+P[3*i+1]+','+P[3*i+2]+'\n');
      return new Blob(out,{type:'text/csv'});
    }
    const {faces,tris}=surface(m);
    if(!tris.length)bad('This mesh has no triangles, quads or solid elements to draw. The CSV option lists its nodes.');
    if(target==='obj'){
      const used=new Map(),v=[],f=[];
      for(const face of faces){f.push('f '+face.map(i=>{let n=used.get(i);if(n===undefined){n=used.size+1;used.set(i,n);v.push('v '+P[3*i]+' '+P[3*i+1]+' '+P[3*i+2]+'\n');}return n;}).join(' ')+'\n');}
      return new Blob(v.concat(f),{type:'model/obj'});
    }
    const out=new DataView(new ArrayBuffer(84+50*tris.length));out.setUint32(80,tris.length,true);
    let o=84;
    for(const t of tris){
      const [a,b,c]=t.map(i=>[P[3*i],P[3*i+1],P[3*i+2]]);
      const u=[b[0]-a[0],b[1]-a[1],b[2]-a[2]],w=[c[0]-a[0],c[1]-a[1],c[2]-a[2]];
      const n=[u[1]*w[2]-u[2]*w[1],u[2]*w[0]-u[0]*w[2],u[0]*w[1]-u[1]*w[0]],L=Math.hypot(...n)||1;
      for(const x of [n.map(x=>x/L),a,b,c])for(const y of x){out.setFloat32(o,y,true);o+=4;}
      o+=2;
    }
    return new Blob([out.buffer],{type:'model/stl'});
  };
})();
