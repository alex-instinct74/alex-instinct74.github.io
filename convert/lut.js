// Color grading lookup tables (.cube, .itx, .3dl, .spi1d, .spi3d, .csp, .mga, .m3d, .spimtx, .lut, .look), read on this device
(function(){
  const LIMIT=60*1024*1024;
  const bad=m=>{throw Error(m||'This is not a readable lookup table.');};
  const NUM=/^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/;
  const nums=(f,n)=>{if(f.length!==n||!f.every(v=>NUM.test(v)))bad('This lookup table has a damaged line.');return f.map(Number);};
  // every reader returns {dims:1|3, size, data (red changes fastest), min, max, title}
  function cube(lines){
    const lut={dims:0,size:0,min:[0,0,0],max:[1,1,1],title:''},d=[];
    for(const l of lines){
      const f=l.split(/\s+/),k=f[0].toUpperCase();
      if(k==='TITLE')lut.title=l.slice(5).trim().replace(/^"|"$/g,'');
      else if(k==='LUT_3D_SIZE'||k==='LUT_1D_SIZE'){if(lut.dims)bad('This page does not read .cube files that combine two tables.');lut.dims=k==='LUT_3D_SIZE'?3:1;lut.size=Number(f[1]);}
      else if(k==='DOMAIN_MIN')lut.min=nums(f.slice(1),3);else if(k==='DOMAIN_MAX')lut.max=nums(f.slice(1),3);
      else if(k==='LUT_3D_INPUT_RANGE'||k==='LUT_1D_INPUT_RANGE'){const [a,b]=nums(f.slice(1),2);lut.min=[a,a,a];lut.max=[b,b,b];}
      else if(NUM.test(f[0]))d.push(...nums(f,3));
      else if(!/^[A-Z_0-9]+$/.test(k))bad('This lookup table has a damaged line.');
    }
    if(!lut.dims)bad('This .cube file does not say how large its table is.');
    lut.data=d;return lut;
  }
  function threeDl(lines){
    let mesh=null;const raw=[];
    for(const l of lines){
      const f=l.split(/\s+/);
      if(/^(3DMESH|Mesh|LUT8|gamma)$/i.test(f[0]))continue;
      if(!f.every(v=>/^\d+$/.test(v)))bad('This .3dl file has a damaged line.');
      if(!mesh&&f.length>3)mesh=f.map(Number);else raw.push(...nums(f,3));
    }
    const size=Math.round(Math.cbrt(raw.length/3));
    if(size<2||size**3*3!==raw.length)bad('This .3dl file is incomplete.');
    if(mesh){
      const step=mesh[mesh.length-1]/(mesh.length-1);
      if(mesh.length!==size||mesh[0]!==0||mesh.some((v,i)=>Math.abs(v-i*step)>1.01))bad('This .3dl file uses an uneven input mesh, which this page does not read.');
    }
    // the output bit depth is not written down, so it is taken from the largest value
    let top=0;for(const v of raw)if(v>top)top=v;
    const depth=[255,1023,4095,16383,65535].find(x=>top<=x*1.05)||bad('This .3dl file has values out of range.');
    const data=new Array(raw.length);
    for(let r=0,i=0;r<size;r++)for(let g=0;g<size;g++)for(let b=0;b<size;b++,i+=3){const o=(r+size*(g+size*b))*3;for(let c=0;c<3;c++)data[o+c]=raw[i+c]/depth;}
    return {dims:3,size,data,min:[0,0,0],max:[1,1,1],title:''};
  }
  function spi3d(lines){
    if(!/^SPILUT/i.test(lines[0]))bad('This is not a .spi3d lookup table.');
    const [a,b,c]=nums(lines[2].split(/\s+/),3);
    if(a!==b||b!==c||!(a>=2&&a<=129))bad('This page reads .spi3d tables with equal sides only.');
    const data=new Array(a*a*a*3),seen=new Uint8Array(a*a*a);let count=0;
    for(const l of lines.slice(3)){
      const [i,j,k,r,g,bl]=nums(l.split(/\s+/),6),o=i+a*(j+a*k);
      if(![i,j,k].every(v=>Number.isInteger(v)&&v>=0&&v<a)||seen[o])bad('This .spi3d file has a damaged line.');
      seen[o]=1;count++;data[o*3]=r;data[o*3+1]=g;data[o*3+2]=bl;
    }
    if(count!==a*a*a)bad('This .spi3d file is incomplete.');
    return {dims:3,size:a,data,min:[0,0,0],max:[1,1,1],title:''};
  }
  function spi1d(lines){
    let from=[0,1],size=0,components=1,inside=false;const data=[];
    for(const l of lines){
      const f=l.split(/\s+/);
      if(l==='{')inside=true;else if(l==='}')inside=false;
      else if(inside){const v=nums(f,components);data.push(v[0],v[components>1?1:0],v[components>2?2:0]);}
      else if(f[0]==='From')from=nums(f.slice(1),2);else if(f[0]==='Length')size=Number(f[1]);else if(f[0]==='Components')components=Number(f[1]);
    }
    if(![1,3].includes(components)||inside)bad('This .spi1d file is incomplete or not supported.');
    return {dims:1,size,data,min:[from[0],from[0],from[0]],max:[from[1],from[1],from[1]],title:''};
  }
  // cineSpace: a shaper curve per channel, then a 1D or 3D table
  function csp(lines){
    if(lines[0]!=='CSPLUTV100'||!['1D','3D'].includes(lines[1]))bad('This is not a cineSpace .csp lookup table.');
    let i=2,title='';
    if(lines[i]==='BEGIN METADATA'){const end=lines.indexOf('END METADATA',i);if(end<0)bad('This .csp file is incomplete.');title=lines.slice(i+1,end).join(' ').trim();i=end+1;}
    const row=()=>(lines[i++]||'').split(/\s+/);
    const pre=[0,1,2].map(()=>{
      const n=Number(row()[0]);if(!Number.isInteger(n)||n<2||n>65536)bad('This .csp file has a damaged shaper curve.');
      const x=nums(row(),n),y=nums(row(),n);
      if(x.some((v,k)=>k&&!(v>x[k-1])))bad('This .csp file has a shaper curve that does not increase.');
      return {x,y};
    });
    const sizes=row().map(Number),dims=lines[1]==='3D'?3:1,size=sizes[0];
    if(sizes.length!==dims||sizes.some(v=>v!==size)||!(size>=2&&size<=(dims===3?129:65536)))bad('This page reads .csp tables with equal sides only.');
    const data=[];for(;i<lines.length;i++)data.push(...nums(lines[i].split(/\s+/),3));
    if(data.length!==3*size**dims)bad('This .csp file is incomplete.');
    const table={dims,size,data,min:[0,0,0],max:[1,1,1],title};
    // a shaper that only rescales the input is kept exactly, as the input range
    if(pre.every(p=>p.x.length===2&&p.y[0]===0&&p.y[1]===1))return {...table,min:pre.map(p=>p.x[0]),max:pre.map(p=>p.x[1])};
    const curve=(p,v)=>{let k=1;while(k<p.x.length-1&&v>p.x[k])k++;const t=Math.max(0,Math.min(1,(v-p.x[k-1])/(p.x[k]-p.x[k-1])));return p.y[k-1]+(p.y[k]-p.y[k-1])*t;};
    const n=dims===3?65:4096,min=pre.map(p=>p.x[0]),max=pre.map(p=>p.x[p.x.length-1]),out=new Array(3*n**dims);
    const at=(c,k)=>curve(pre[c],min[c]+(max[c]-min[c])*k/(n-1));
    const shaped=[0,1,2].map(c=>Array.from({length:n},(_,k)=>at(c,k)));
    if(dims===1)for(let k=0;k<n;k++){const v=lookup(table,[shaped[0][k],shaped[1][k],shaped[2][k]]);for(let c=0;c<3;c++)out[k*3+c]=v[c];}
    else for(let b=0,o=0;b<n;b++)for(let g=0;g<n;g++)for(let r=0;r<n;r++){const v=lookup(table,[shaped[0][r],shaped[1][g],shaped[2][b]]);out[o++]=v[0];out[o++]=v[1];out[o++]=v[2];}
    return {dims,size:n,data:out,min,max,title};
  }
  // Pandora .mga and .m3d: integer rows with blue changing fastest
  function pandora(lines){
    let out=0,started=false;const raw=[];
    for(const l of lines){
      const f=l.split(/\s+/),k=f[0].toLowerCase();
      if(k==='channel'){if((f[1]||'').toLowerCase()!=='3d')bad('This page reads 3D Pandora tables only.');}
      else if(k==='out')out=Number(f[1]);
      else if(k==='values'){if(f.slice(1).join(' ').toLowerCase()!=='red green blue')bad('This Pandora table uses an unusual column order.');started=true;}
      else if(k==='in'||k==='format'){}
      else if(started)raw.push(...nums(f,4).slice(1));
      else bad('This is not a Pandora lookup table.');
    }
    const size=Math.round(Math.cbrt(raw.length/3));
    if(!(out>1)||size<2||size**3*3!==raw.length)bad('This Pandora table is incomplete.');
    const data=new Array(raw.length);
    for(let r=0,i=0;r<size;r++)for(let g=0;g<size;g++)for(let b=0;b<size;b++,i+=3){const o=(r+size*(g+size*b))*3;for(let c=0;c<3;c++)data[o+c]=raw[i+c]/(out-1);}
    return {dims:3,size,data,min:[0,0,0],max:[1,1,1],title:''};
  }
  // Sony Imageworks matrix: three rows of three factors and an offset on a 16-bit scale
  function spimtx(lines){
    const m=nums(lines.join(' ').split(/\s+/),12),size=33,data=[];
    for(let b=0;b<size;b++)for(let g=0;g<size;g++)for(let r=0;r<size;r++){
      const v=[r/(size-1),g/(size-1),b/(size-1)];
      for(let c=0;c<3;c++)data.push(m[c*4]*v[0]+m[c*4+1]*v[1]+m[c*4+2]*v[2]+m[c*4+3]/65535);
    }
    return {dims:3,size,data,min:[0,0,0],max:[1,1,1],title:''};
  }
  // Houdini .lut: a key/value header, then { } blocks. Types C (curves) and 3D
  function houdini(lines){
    const head={},blocks={};let i=0;
    for(;i<lines.length;i++){
      const m=/^(Version|Format|Type|From|To|Black|White|Length)\s+(.*)$/i.exec(lines[i]);
      if(!m)break;head[m[1].toLowerCase()]=m[2].trim();
    }
    if(!head.version||!head.type)bad('This is not a Houdini .lut file (other programs also use that ending).');
    const tokens=lines.slice(i).join(' ').replace(/^LUT:/i,'').replace(/([{}])/g,' $1 ').split(/\s+/).filter(Boolean);
    for(let t=0;t<tokens.length;){
      const name=tokens[t]==='{'?'3D':tokens[t++];
      if(tokens[t++]!=='{')bad('This .lut file has a damaged block.');
      const end=tokens.indexOf('}',t);if(end<0)bad('This .lut file is cut off.');
      const values=tokens.slice(t,end);if(!values.every(v=>NUM.test(v)))bad('This .lut file has a damaged value.');
      blocks[name.toUpperCase()]=values.map(Number);t=end+1;
    }
    const type=head.type.toUpperCase(),from=nums((head.from||'0 1').split(/\s+/),2),length=nums((head.length||'').split(/\s+/),1)[0];
    const range={min:[from[0],from[0],from[0]],max:[from[1],from[1],from[1]],title:''};
    if(type==='3D'){
      const d=blocks['3D'];
      if(!d||!(length>=2&&length<=129)||d.length!==3*length**3)bad('This 3D .lut table is incomplete.');
      return {dims:3,size:length,data:d,...range};
    }
    if(type==='C'){
      const rgb=blocks.RGB?[blocks.RGB,blocks.RGB,blocks.RGB]:[blocks.R,blocks.G,blocks.B];
      if(!(length>=2&&length<=65536)||rgb.some(c=>!c||c.length!==length))bad('This .lut curve is incomplete.');
      const data=new Array(3*length);for(let k=0;k<length;k++)for(let c=0;c<3;c++)data[k*3+c]=rgb[c][k];
      return {dims:1,size:length,data,...range};
    }
    bad('This page reads Houdini .lut files of type C or 3D only (this one is '+head.type+').');
  }
  // IRIDAS/SpeedGrade .look: XML holding a baked 3D table as little-endian floats written in hex
  function look(lines){
    const text=lines.join('\n');
    if(/<!DOCTYPE/i.test(text))bad('.look files with a DTD are not read.');
    const doc=new DOMParser().parseFromString(text,'application/xml'),root=doc.documentElement;
    if(doc.getElementsByTagName('parsererror').length||root.nodeName!=='look')bad('This is not an IRIDAS/SpeedGrade .look file (other programs also use that ending).');
    const mask=root.getElementsByTagName('mask')[0];
    if(mask&&(mask.children.length||mask.textContent.trim()))bad('This .look uses a mask, which a lookup table cannot hold.');
    const table=root.getElementsByTagName('LUT')[0],get=n=>((table&&table.getElementsByTagName(n)[0]||{}).textContent||'').replace(/["'\s]/g,'');
    const size=Number(get('size')),hex=get('data');
    if(!Number.isInteger(size)||size<2||size>129)bad('This .look file has no baked lookup table.');
    if(hex.length!==size**3*24||/[^0-9a-fA-F]/.test(hex))bad('This .look table is incomplete or damaged.');
    const view=new DataView(new ArrayBuffer(4)),data=new Array(size**3*3);
    for(let i=0;i<data.length;i++){
      for(let k=0;k<4;k++)view.setUint8(k,parseInt(hex.substr(i*8+k*2,2),16));
      data[i]=view.getFloat32(0,true);
      if(!Number.isFinite(data[i]))bad('This .look table has a damaged value.');
    }
    return {dims:3,size,data,min:[0,0,0],max:[1,1,1],title:''};
  }
  function lookup(lut,rgb){
    const n=lut.size,d=lut.data;
    const t=rgb.map((v,c)=>Math.max(0,Math.min(1,(v-lut.min[c])/(lut.max[c]-lut.min[c])))*(n-1));
    const lo=t.map(v=>Math.min(n-2,Math.floor(v))),f=t.map((v,c)=>v-lo[c]);
    if(lut.dims===1)return [0,1,2].map(c=>d[lo[c]*3+c]*(1-f[c])+d[(lo[c]+1)*3+c]*f[c]);
    const out=[0,0,0];
    for(let corner=0;corner<8;corner++){
      const x=corner&1,y=corner>>1&1,z=corner>>2&1,w=(x?f[0]:1-f[0])*(y?f[1]:1-f[1])*(z?f[2]:1-f[2]);
      if(!w)continue;
      const o=(lo[0]+x+n*(lo[1]+y+n*(lo[2]+z)))*3;
      out[0]+=d[o]*w;out[1]+=d[o+1]*w;out[2]+=d[o+2]*w;
    }
    return out;
  }
  // a test chart: hue sweep, gray ramp and color patches
  function chart(x,y){
    if(y<192){const h=x/768*6,l=1-y/191,c=1-Math.abs(2*l-1),m=c*(1-Math.abs(h%2-1)),base=l-c/2;const p=[[c,m,0],[m,c,0],[0,c,m],[0,m,c],[m,0,c],[c,0,m]][Math.min(5,h|0)];return p.map(v=>v+base);}
    if(y<240){const v=x/767;return [v,v,v];}
    const P=[[115,82,68],[194,150,130],[240,200,175],[141,85,36],[255,0,0],[0,255,0],[0,0,255],[0,255,255],[255,0,255],[255,255,0],[98,122,157],[87,108,67]];
    return P[x/64|0].map(v=>v/255);
  }
  function preview(lut){
    const W=768,H=304,GAP=28,canvas=document.createElement('canvas');canvas.width=W;canvas.height=(H+GAP)*2;
    const g=canvas.getContext('2d');g.fillStyle='#111111';g.fillRect(0,0,W,canvas.height);
    for(const [row,label] of [[0,'Original'],[1,'With LUT']]){
      const img=g.createImageData(W,H);
      for(let y=0,i=0;y<H;y++)for(let x=0;x<W;x++,i+=4){let c=chart(x,y);if(row)c=lookup(lut,c);img.data[i]=Math.round(c[0]*255);img.data[i+1]=Math.round(c[1]*255);img.data[i+2]=Math.round(c[2]*255);img.data[i+3]=255;}
      const top=row*(H+GAP);g.putImageData(img,0,top+GAP);
      g.fillStyle='#ffffff';g.font='15px sans-serif';g.textBaseline='middle';
      g.fillText(label+(row&&lut.title?': '+lut.title.slice(0,70):''),10,top+GAP/2);
    }
    return new Promise((ok,no)=>canvas.toBlob(v=>v?ok(v):no(Error('The preview could not be drawn.')),'image/png'));
  }
  window.ConvertLut=async function(file,ext,target){
    if(file.size>LIMIT)bad('This file is too large to read here.');
    const bytes=new Uint8Array(await file.arrayBuffer());
    if(bytes.includes(0))bad();
    const lines=new TextDecoder().decode(bytes).replace(/^\uFEFF/,'').split(/\r\n|\r|\n/).map(l=>l.trim()).filter(l=>l&&l[0]!=='#');
    if(!lines.length)bad();
    const lut={cube,'3dl':threeDl,spi3d,spi1d,csp,itx:cube,mga:pandora,m3d:pandora,spimtx,lut:houdini,look}[ext](lines);
    if(!Number.isInteger(lut.size)||lut.size<2||lut.size>(lut.dims===3?129:65536)||lut.data.length!==3*lut.size**lut.dims)bad('This lookup table is incomplete or its size is out of range.');
    if(lut.min.some((v,c)=>!(lut.max[c]>v)))bad('This lookup table has an empty input range.');
    if(target==='png')return preview(lut);
    if(target==='3dl'){
      if(lut.dims!==3)bad('A 1D table cannot be written as .3dl.');
      if(lut.min.some(v=>v!==0)||lut.max.some(v=>v!==1))bad('This table uses a custom input range that .3dl cannot hold.');
      const n=lut.size,out=[Array.from({length:n},(_,i)=>Math.round(i*1023/(n-1))).join(' ')];
      for(let r=0;r<n;r++)for(let g=0;g<n;g++)for(let b=0;b<n;b++){const o=(r+n*(g+n*b))*3;out.push([0,1,2].map(c=>Math.round(Math.max(0,Math.min(1,lut.data[o+c]))*4095)).join(' '));}
      return new Blob([out.join('\n')+'\n'],{type:'text/plain'});
    }
    const out=[];
    if(lut.title)out.push('TITLE "'+lut.title.replace(/"/g,"'")+'"');
    out.push('LUT_'+lut.dims+'D_SIZE '+lut.size);
    if(lut.min.some(v=>v!==0)||lut.max.some(v=>v!==1))out.push('DOMAIN_MIN '+lut.min.join(' '),'DOMAIN_MAX '+lut.max.join(' '));
    for(let i=0;i<lut.data.length;i+=3)out.push(lut.data.slice(i,i+3).map(v=>+v.toFixed(8)).join(' '));
    return new Blob([out.join('\n')+'\n'],{type:'text/plain'});
  };
})();
