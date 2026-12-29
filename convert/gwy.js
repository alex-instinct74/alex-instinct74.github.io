// Gwyddion surface data (.gwy: AFM, SPM and profilometry maps) to PNG, CSV or JSON
(function(){
  const bad=m=>{throw Error(m||'This is not a readable Gwyddion (.gwy) file.');};
  function read(buf){
    const u=new Uint8Array(buf),v=new DataView(buf),utf=new TextDecoder();
    if(u.length<8||utf.decode(u.subarray(0,4))!=='GWYP')bad();
    let p=4,items=0;
    const need=n=>{if(n<0||p+n>u.length)bad('This Gwyddion file is cut off or damaged.');};
    const str=()=>{const end=u.indexOf(0,p);if(end<0)bad('This Gwyddion file is cut off or damaged.');const s=utf.decode(u.subarray(p,end));p=end+1;return s;};
    const u32=()=>{need(4);const n=v.getUint32(p,true);p+=4;return n;};
    function object(depth){
      if(depth>20)bad();
      const type=str(),size=u32();need(size);const end=p+size,fields=Object.create(null);
      while(p<end){
        if(++items>200000)bad('This file has too many entries to convert here.');
        const name=str();need(1);const kind=String.fromCharCode(u[p++]);
        fields[name]=value(kind,depth);
      }
      return {type,fields};
    }
    function value(kind,depth){
      const fixed={b:1,c:1,i:4,q:8,d:8}[kind.toLowerCase()];
      if(fixed){
        const many=kind===kind.toUpperCase(),n=many?u32():1;need(n*fixed);const at=p;p+=n*fixed;
        const get=i=>{const q=at+i*fixed;return kind==='d'||kind==='D'?v.getFloat64(q,true):kind==='i'||kind==='I'?v.getInt32(q,true):kind==='q'||kind==='Q'?Number(v.getBigInt64(q,true)):kind==='b'?u[q]!==0:u[q];};
        return many?{at,count:n,get}:get(0);
      }
      if(kind==='s')return str();
      if(kind==='o')return object(depth+1);
      if(kind==='S'){const n=u32();need(n);return Array.from({length:n},str);}
      if(kind==='O'){const n=u32();need(n);return Array.from({length:n},()=>object(depth+1));}
      bad('This file holds a value type that is not supported here.');
    }
    const root=object(0);
    if(root.type!=='GwyContainer')bad();
    const channels=[];
    for(const key of Object.keys(root.fields)){
      const m=/^\/(\d+)\/data$/.exec(key),o=root.fields[key];
      if(!m||!o||o.type!=='GwyDataField')continue;
      const f=o.fields,w=f.xres,h=f.yres,d=f.data;
      if(!(w>0&&h>0&&d&&d.count===w*h))bad('A data channel in this file has a size that does not match its data.');
      const unit=x=>x&&x.fields&&x.fields.unitstr||'';
      channels.push({id:+m[1],title:root.fields[key+'/title']||'channel '+m[1],width:w,height:h,x_size:f.xreal??w,y_size:f.yreal??h,x_offset:f.xoff||0,y_offset:f.yoff||0,xy_unit:unit(f.si_unit_xy),z_unit:unit(f.si_unit_z),data:d});
    }
    if(!channels.length)bad('This Gwyddion file has no image data.');
    channels.sort((a,b)=>a.id-b.id);
    return channels;
  }
  const values=c=>{const a=new Float64Array(c.data.count);for(let i=0;i<a.length;i++)a[i]=c.data.get(i);return a;};
  function png(c,a){
    let lo=Infinity,hi=-Infinity;for(const x of a)if(Number.isFinite(x)){if(x<lo)lo=x;if(x>hi)hi=x;}
    const canvas=document.createElement('canvas');canvas.width=c.width;canvas.height=c.height;const g=canvas.getContext('2d'),img=g.createImageData(c.width,c.height);
    for(let i=0;i<a.length;i++){const s=Number.isFinite(a[i])&&hi>lo?Math.round((a[i]-lo)/(hi-lo)*255):0;img.data[i*4]=img.data[i*4+1]=img.data[i*4+2]=s;img.data[i*4+3]=255;}
    g.putImageData(img,0,0);
    return new Promise((ok,no)=>canvas.toBlob(b=>b?ok(b):no(Error('This image is too large to draw here.')),'image/png'));
  }
  const num=x=>Number.isFinite(x)?String(x):'';
  const q=s=>{if(/^[=+\-@\t\r]/.test(s))s="'"+s;return /[",\r\n]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s;};
  window.ConvertGwy=async function(file,target){
    if(file.size>120*1024*1024)bad('This file is too large to convert here.');
    let channels;try{channels=read(await file.arrayBuffer());}catch(e){if(e instanceof RangeError)bad('This Gwyddion file is cut off or damaged.');throw e;}
    const total=channels.reduce((n,c)=>n+c.data.count,0);
    if(total>6e6)bad('This file holds too many points to convert here.');
    if(target==='json'){
      const parts=['{"channels":['];
      channels.forEach((c,i)=>{const {data,...info}=c;parts.push((i?',':'')+JSON.stringify(info).slice(0,-1)+',"row_major_values":[',Array.from(values(c),x=>num(x)||'null').join(','),']}');});
      parts.push(']}\n');
      return new Blob(parts,{type:'application/json'});
    }
    if(target==='csv'){
      const first=channels[0];
      if(channels.some(c=>c.width!==first.width||c.height!==first.height||c.x_size!==first.x_size||c.y_size!==first.y_size))bad('The channels in this file have different grids. Choose JSON to keep each one.');
      // one row per pixel: position of the pixel centre, then one column per channel
      const u=first.xy_unit?' ['+first.xy_unit+']':'',all=channels.map(values);
      const out=[['x'+u,'y'+u,...channels.map(c=>q(c.title+(c.z_unit?' ['+c.z_unit+']':'')))].join(',')+'\r\n'];
      const dx=first.x_size/first.width,dy=first.y_size/first.height;
      for(let y=0;y<first.height;y++)for(let x=0;x<first.width;x++){const i=y*first.width+x;out.push(+(first.x_offset+(x+0.5)*dx).toPrecision(12)+','+ +(first.y_offset+(y+0.5)*dy).toPrecision(12)+','+all.map(a=>num(a[i])).join(',')+'\r\n');}
      return new Blob(out,{type:'text/csv'});
    }
    if(channels.some(c=>c.width<2||c.height<2))bad('This data is not an image. Choose CSV or JSON instead.');
    if(channels.length===1)return png(channels[0],values(channels[0]));
    if(channels.length>64)bad('This file has too many channels to export as pictures here. Choose CSV or JSON.');
    const out=[],base=file.name.replace(/\.[^.]+$/,'');
    for(const c of channels)out.push({name:base+'-'+c.title.replace(/[^\w.-]+/g,'_')+'-'+c.id+'.png',blob:await png(c,values(c))});
    return {multi:out};
  };
})();
