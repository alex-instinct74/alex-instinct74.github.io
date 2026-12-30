// PyTorch checkpoints (.pt, .pth, .ckpt) to a tensor inventory in JSON or CSV. Runs only on this device.
// Weights are not loaded and nothing in the file is ever run.
(function(){
  const bad=m=>{throw Error(m||'This is not a PyTorch checkpoint.');};
  const KIND={FloatStorage:'float32',DoubleStorage:'float64',HalfStorage:'float16',BFloat16Storage:'bfloat16',LongStorage:'int64',IntStorage:'int32',ShortStorage:'int16',CharStorage:'int8',ByteStorage:'uint8',BoolStorage:'bool',ComplexFloatStorage:'complex64',ComplexDoubleStorage:'complex128',QInt8Storage:'qint8',QUInt8Storage:'quint8',QInt32Storage:'qint32',UntypedStorage:'untyped'};
  async function bytes(file,at,n){if(at<0||at+n>file.size)bad('This checkpoint is cut off or damaged.');return new Uint8Array(await file.slice(at,at+n).arrayBuffer());}
  const view=u=>new DataView(u.buffer,u.byteOffset,u.byteLength);
  const u64=(d,o)=>Number(d.getBigUint64(o,true));
  // reads only data.pkl out of the zip, so multi-gigabyte weights are never loaded
  async function pickleFromZip(file){
    const tail=await bytes(file,Math.max(0,file.size-65558),Math.min(file.size,65558)),t=view(tail);
    let e=tail.length-22;while(e>=0&&t.getUint32(e,true)!==0x06054b50)e--;
    if(e<0)bad('This checkpoint is cut off or damaged.');
    let count=t.getUint16(e+10,true),size=t.getUint32(e+12,true),start=t.getUint32(e+16,true);
    if(e>=20&&t.getUint32(e-20,true)===0x07064b50){
      const z=view(await bytes(file,u64(t,e-12),56));
      if(z.getUint32(0,true)!==0x06064b50)bad('This checkpoint is damaged.');
      count=u64(z,32);size=u64(z,40);start=u64(z,48);
    }
    if(size>64*1024*1024)bad('The index of this checkpoint is too large.');
    const dir=await bytes(file,start,size),d=view(dir);
    for(let o=0,i=0;i<count&&o+46<=dir.length;i++){
      const method=d.getUint16(o+10,true),n=d.getUint16(o+28,true),x=d.getUint16(o+30,true),c=d.getUint16(o+32,true);
      let packed=d.getUint32(o+20,true),full=d.getUint32(o+24,true),local=d.getUint32(o+42,true);
      const name=new TextDecoder().decode(dir.subarray(o+46,o+46+n));
      if(/^([^\/]+\/)?data\.pkl$/.test(name)){
        for(let q=o+46+n;q+4<=o+46+n+x;){
          const id=d.getUint16(q,true),len=d.getUint16(q+2,true);let r=q+4;
          if(id===1){if(full===0xffffffff){full=u64(d,r);r+=8;}if(packed===0xffffffff){packed=u64(d,r);r+=8;}if(local===0xffffffff)local=u64(d,r);}
          q+=4+len;
        }
        if(packed>32*1024*1024||full>32*1024*1024)bad('The description inside this checkpoint is too large to read here.');
        const h=view(await bytes(file,local,30));
        const data=await bytes(file,local+30+h.getUint16(26,true)+h.getUint16(28,true),packed);
        if(method===0)return data;
        if(method!==8)bad('This checkpoint uses an unsupported kind of compression.');
        return new Uint8Array(await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
      }
      o+=46+n+x+c;
    }
    bad('This zip file holds no PyTorch data.');
  }
  function persist(id){
    const P=window.PickleData;
    if(!Array.isArray(id)||id[0]!=='storage'||!id[1]||typeof id[1].name!=='string')bad('This checkpoint refers to data in an unsupported way.');
    const name=id[1].name.split('.').pop();
    return new P.Lit({dtype:KIND[name]||name});
  }
  function inventory(tree){
    const tensors=[];let seen=0;
    const walk=(v,path,depth)=>{
      if(++seen>2000000||depth>200)bad('This checkpoint is too complex to list here.');
      if(!v||typeof v!=='object')return v;
      if(v.$tensor){const t=v.$tensor;tensors.push({name:path||'tensor',dtype:t.dtype,shape:t.shape,parameters:t.shape.reduce((a,b)=>a*b,1)});return undefined;}
      const join=k=>path?path+'.'+k:String(k);
      if(Array.isArray(v)){const a=v.map((x,i)=>walk(x,join(i),depth+1));return a.length&&a.every(x=>x===undefined)?undefined:a.map(x=>x===undefined?'(tensor)':x);}
      if(v.$class!==undefined){
        const o={'$class':v.$class};
        for(const k of ['args','state','items','entries'])if(v[k]!==undefined){const r=walk(v[k],path,depth+1);if(r!==undefined)o[k]=r;}
        return o;
      }
      const o={};let kept=0,all=0;
      for(const k of Object.keys(v)){all++;const r=walk(v[k],join(k),depth+1);if(r!==undefined){Object.defineProperty(o,k,{value:r,enumerable:true,writable:true,configurable:true});kept++;}}
      return all&&!kept?undefined:o;
    };
    const other=walk(tree,'',0);
    return {tensors,other};
  }
  window.ConvertTorch=async function(file,target){
    const P=window.PickleData,head=await bytes(file,0,Math.min(2,file.size));
    let value,format;
    if(head[0]===0x50&&head[1]===0x4b){
      value=P.read(await pickleFromZip(file),persist,0).value;format='zip (PyTorch 1.6 and later)';
    }else if(head[0]===0x80){
      // older layout: magic number, protocol, system info, then the object itself
      const b=await bytes(file,0,Math.min(file.size,32*1024*1024));
      const magic=P.read(b,persist,0);
      if(P.toJSON(magic.value)!=='119547037146038801333356')bad();
      const version=P.read(b,persist,magic.end),system=P.read(b,persist,version.end);
      value=P.read(b,persist,system.end).value;format='legacy (before PyTorch 1.6)';
    }else bad('This is not a PyTorch checkpoint. Some .pth and .ckpt files belong to other programs.');
    const {tensors,other}=inventory(P.toJSON(value));
    if(target==='csv'){
      if(!tensors.length)bad('No tensors were found. Try JSON to see what the file holds.');
      const cell=v=>{let s=String(v);if(/^[=+\-@\t\r]/.test(s))s="'"+s;return /[",\r\n]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s;};
      return new Blob(['name,dtype,shape,parameters\r\n'+tensors.map(t=>[t.name,t.dtype,t.shape.join('x')||'scalar',t.parameters].map(cell).join(',')).join('\r\n')+'\r\n'],{type:'text/csv'});
    }
    return new Blob([JSON.stringify({format,tensor_count:tensors.length,total_parameters:tensors.reduce((a,t)=>a+t.parameters,0),tensors,other_values:other},null,2)+'\n'],{type:'application/json'});
  };
})();
