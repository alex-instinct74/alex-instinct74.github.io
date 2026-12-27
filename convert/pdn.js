// Paint.NET .pdn: read the layers out of the .NET BinaryFormatter stream and flatten them (PNG) or save each one (ZIP)
(function(){
  const bad=m=>{throw Error(m||'This Paint.NET file is damaged or cut off.');};
  const UTF=new TextDecoder();
  function parse(b){
    if(b.length<20||UTF.decode(b.subarray(0,3))!=='PDN')bad('This is not a Paint.NET .pdn file.');
    let p=7+(b[4]|b[5]<<8|b[6]<<16);
    if(b[p]!==0||b[p+1]!==1)bad('This .pdn file is from a version of Paint.NET that is not supported.');
    p+=2;
    const v=new DataView(b.buffer,b.byteOffset,b.byteLength);
    const need=n=>{if(n<0||p+n>b.length)bad();const at=p;p+=n;return at;};
    const u8=()=>b[need(1)],i32=()=>v.getInt32(need(4),true);
    const str=()=>{let n=0,s=0,c;do{c=u8();n+=(c&127)*2**s;s+=7;}while(c&128&&s<35);const at=need(n);return UTF.decode(b.subarray(at,at+n));};
    const objects=new Map(),classes=new Map(),blocks=[];let count=0;
    const prim=t=>{
      switch(t){
        case 1:return !!u8();case 2:return u8();case 10:return v.getInt8(need(1));
        case 3:{const c=u8();if(c>=0x80)need(c>=0xe0?2:1);return c;}
        case 5:case 18:return str();
        case 6:return v.getFloat64(need(8),true);case 11:return v.getFloat32(need(4),true);
        case 7:return v.getInt16(need(2),true);case 14:return v.getUint16(need(2),true);
        case 8:return i32();case 15:return v.getUint32(need(4),true);
        case 9:case 16:case 12:case 13:return Number(v.getBigInt64(need(8),true));
        default:bad();
      }
    };
    const types=n=>{
      const bt=[];for(let i=0;i<n;i++)bt.push(u8());
      return bt.map(t=>{
        if(t===0||t===7)return {t,prim:u8()};
        if(t===3){str();return {t};}
        if(t===4){str();i32();return {t};}
        return {t};
      });
    };
    const members=(obj,meta)=>{
      meta.names.forEach((name,i)=>{const t=meta.types&&meta.types[i];obj.m[name]=t&&t.t===0?prim(t.prim):value();});
    };
    const fill=(arr,n)=>{
      while(arr.length<n){const x=value();if(x&&x.nulls){for(let i=0;i<x.nulls&&arr.length<n;i++)arr.push(null);}else arr.push(x);}
    };
    function value(depth){
      if(++count>200000)bad('This .pdn file is too complex to read here.');
      const r=u8();
      switch(r){
        case 5:case 4:case 3:case 2:{
          const oid=i32(),cls=str(),n=i32();if(n<0||n>1000)bad();
          const meta={cls,names:[]};for(let i=0;i<n;i++)meta.names.push(str());
          if(r===5||r===4)meta.types=types(n);
          if(r===5||r===3)i32();
          classes.set(oid,meta);
          const obj={cls,m:{}};objects.set(oid,obj);
          if(/MemoryBlock$/.test(cls))blocks.push(obj);
          members(obj,meta);return obj;
        }
        case 1:{
          const oid=i32(),meta=classes.get(i32());if(!meta)bad();
          const obj={cls:meta.cls,m:{}};objects.set(oid,obj);
          if(/MemoryBlock$/.test(meta.cls))blocks.push(obj);
          members(obj,meta);return obj;
        }
        case 6:{const oid=i32(),s=str();objects.set(oid,s);return s;}
        case 7:{
          const oid=i32(),kind=u8(),rank=i32();if(rank<1||rank>4)bad();
          let n=1;for(let i=0;i<rank;i++)n*=i32();if(kind>=3)for(let i=0;i<rank;i++)i32();
          const t=types(1)[0];if(n<0||n>1e6)bad();
          const a=[];objects.set(oid,a);
          if(t.t===0)for(let i=0;i<n;i++)a.push(prim(t.prim));else fill(a,n);
          return a;
        }
        case 8:return prim(u8());
        case 9:return {ref:i32()};
        case 10:return null;
        case 12:i32();str();return value();
        case 13:return {nulls:u8()};
        case 14:return {nulls:i32()};
        case 15:{const oid=i32(),n=i32(),t=u8();if(n<0||n>b.length)bad();const a=[];for(let i=0;i<n;i++)a.push(prim(t));objects.set(oid,a);return a;}
        case 16:case 17:{const oid=i32(),n=i32();if(n<0||n>1e6)bad();const a=[];objects.set(oid,a);fill(a,n);return a;}
        case 11:return END;
        default:bad();
      }
    }
    const END={end:true};
    if(u8()!==0)bad();
    const root=i32();need(12);
    for(;;){if(value()===END)break;}
    const get=x=>x&&x.ref!==undefined?objects.get(x.ref):x;
    return {b,v,pos:p,doc:objects.get(root),get,blocks};
  }
  async function gunzip(data,max){
    const s=new Blob([data]).stream().pipeThrough(new DecompressionStream('gzip'));
    const out=new Uint8Array(await new Response(s).arrayBuffer());if(out.length>max)bad();return out;
  }
  async function readBlocks(f){
    const {b,v,get,blocks}=f;let p=f.pos,total=0;
    for(const blk of blocks){
      const len=Number(blk.m.length64!==undefined?blk.m.length64:blk.m.length);
      if(!blk.m.deferred)bad('This .pdn file stores its pixels in an old way that is not supported.');
      if(!(len>=0)||(total+=len)>1<<29)bad('This picture is too large to open here.');
      if(p+5>b.length)bad();
      const kind=b[p],size=v.getUint32(p+1);p+=5;if(kind>1||!size)bad();
      const data=new Uint8Array(len),n=Math.ceil(len/size),seen=new Set();
      for(let i=0;i<n;i++){
        if(p+8>b.length)bad();
        const num=v.getUint32(p),packed=v.getUint32(p+4);p+=8;
        if(num>=n||seen.has(num)||p+packed>b.length)bad();seen.add(num);
        const raw=b.subarray(p,p+packed),part=kind===0?await gunzip(raw,size):raw;p+=packed;
        if(part.length!==Math.min(size,len-num*size))bad();
        data.set(part,num*size);
      }
      blk.data=data;
    }
  }
  const MODES=['Normal','Multiply','Additive','ColorBurn','ColorDodge','Reflect','Glow','Overlay','Difference','Negation','Lighten','Darken','Screen','Xor'];
  const BLEND={
    Multiply:(a,b)=>a*b/255,Additive:(a,b)=>Math.min(255,a+b),
    ColorBurn:(a,b)=>b?Math.max(0,255-(255-a)*255/b):0,ColorDodge:(a,b)=>b===255?255:Math.min(255,a*255/(255-b)),
    Reflect:(a,b)=>b===255?255:Math.min(255,a*a/(255-b)),Glow:(a,b)=>a===255?255:Math.min(255,b*b/(255-a)),
    Overlay:(a,b)=>a<128?2*a*b/255:255-2*(255-a)*(255-b)/255,Difference:(a,b)=>Math.abs(a-b),
    Negation:(a,b)=>255-Math.abs(255-a-b),Lighten:(a,b)=>Math.max(a,b),Darken:(a,b)=>Math.min(a,b),
    Screen:(a,b)=>a+b-a*b/255,Xor:(a,b)=>a^b};
  async function layers(bytes){
    const f=parse(bytes),{get,doc}=f;
    if(!doc||!/Document$/.test(doc.cls))bad();
    const w=doc.m.width,h=doc.m.height;
    if(!(w>0&&h>0&&w<=16384&&h<=16384&&w*h<=1<<25))bad('This picture is too large to open here.');
    await readBlocks(f);
    const list=get(doc.m.layers),items=get(list.m['ArrayList+_items']||list.m._items),size=list.m['ArrayList+_size']??list.m._size;
    const out=[];
    for(let i=0;i<size;i++){
      const layer=get(items[i]),surface=get(layer.m.surface),block=get(surface.m.scan0),stride=surface.m.stride;
      const props=get(layer.m['Layer+properties']),own=get(layer.m.properties);
      if(surface.m.width!==w||surface.m.height!==h||stride<w*4||block.data.length<stride*(h-1)+w*4)bad();
      let mode='Normal';
      const enumMode=props.m.blendMode&&get(props.m.blendMode);
      if(enumMode)mode=MODES[enumMode.m.value__];
      else if(own&&own.m.blendOp){const op=get(own.m.blendOp);const m=op&&/\+(\w+)BlendOp$/.exec(op.cls);if(m)mode=m[1];}
      if(!MODES.includes(mode))bad('This file uses a layer blend mode that is not supported.');
      const px=new Uint8ClampedArray(w*h*4);
      for(let y=0;y<h;y++)for(let x=0;x<w;x++){
        const s=y*stride+x*4,d=(y*w+x)*4,a=block.data;
        px[d]=a[s+2];px[d+1]=a[s+1];px[d+2]=a[s];px[d+3]=a[s+3];
      }
      out.push({name:String(get(props.m.name)??''),visible:!!props.m.visible,opacity:props.m.opacity===undefined?255:props.m.opacity,mode,px});
    }
    if(!out.length)bad('There are no layers in this file.');
    return {w,h,layers:out};
  }
  function flatten(d){
    const out=new Float64Array(d.w*d.h*4);
    for(const l of d.layers){
      if(!l.visible||!l.opacity)continue;
      const fn=BLEND[l.mode],s=l.px,op=l.opacity/255;
      for(let i=0;i<s.length;i+=4){
        const sa=s[i+3]/255*op;if(!sa)continue;
        const da=out[i+3],ra=sa+da*(1-sa);
        for(let c=0;c<3;c++){
          const top=s[i+c],under=out[i+c],mixed=fn?fn(Math.round(under),top):top;
          out[i+c]=(under*da*(1-sa)+top*sa*(1-da)+mixed*sa*da)/ra;
        }
        out[i+3]=ra;
      }
    }
    const px=new Uint8ClampedArray(out.length);
    for(let i=0;i<out.length;i+=4){px[i]=out[i];px[i+1]=out[i+1];px[i+2]=out[i+2];px[i+3]=out[i+3]*255;}
    return px;
  }
  const png=(w,h,px)=>{
    const c=document.createElement('canvas');c.width=w;c.height=h;
    c.getContext('2d').putImageData(new ImageData(px,w,h),0,0);
    return new Promise((ok,no)=>c.toBlob(x=>x?ok(x):no(Error('The picture could not be saved.')),'image/png'));
  };
  window.ConvertPdn=async(file,target)=>{
    if(file.size>256<<20)bad('Paint.NET files are limited to 256 MB.');
    const d=await layers(new Uint8Array(await file.arrayBuffer()));
    if(target==='png')return png(d.w,d.h,flatten(d));
    if(target!=='zip')bad('Unsupported output.');
    const zip=new window.JSZip();
    for(let i=0;i<d.layers.length;i++){
      const l=d.layers[i],name=l.name.replace(/[\\/:*?"<>|\x00-\x1f]+/g,'_').slice(0,60)||'layer';
      zip.file(String(i+1).padStart(2,'0')+' '+name+(l.visible?'':' (hidden)')+'.png',await png(d.w,d.h,l.px));
    }
    zip.file('layers.json',JSON.stringify(d.layers.map(l=>({name:l.name,visible:l.visible,opacity:l.opacity,blendMode:l.mode})),null,1));
    return zip.generateAsync({type:'blob'});
  };
})();
