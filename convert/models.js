// AI model files (.safetensors, .gguf): the tensor list and metadata. Only the header is read, never the weights.
(function(){
  const bad=m=>{throw Error(m);};
  const cell=v=>{v=String(v??'');if(/^[=+\-@\t\r]/.test(v))v="'"+v;return /[",\r\n]/.test(v)?'"'+v.replace(/"/g,'""')+'"':v;};
  const big=v=>v<=BigInt(Number.MAX_SAFE_INTEGER)&&v>=BigInt(-Number.MAX_SAFE_INTEGER)?Number(v):String(v);
  const product=shape=>big(shape.reduce((a,b)=>a*BigInt(b),1n));
  async function safetensors(file){
    if(file.size<10)bad('This is not a safetensors file.');
    const n=new DataView(await file.slice(0,8).arrayBuffer()).getBigUint64(0,true);
    if(n<2n||n>100000000n||n+8n>BigInt(file.size))bad('This is not a safetensors file, or it is cut off.');
    let head;try{head=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(await file.slice(8,8+Number(n)).arrayBuffer()));}catch(e){bad('The safetensors header is damaged.');}
    if(!head||typeof head!=='object'||Array.isArray(head))bad('The safetensors header is damaged.');
    const data=file.size-8-Number(n),tensors=[];
    for(const [name,t] of Object.entries(head)){
      if(name==='__metadata__')continue;
      const o=t?.data_offsets;
      if(typeof t?.dtype!=='string'||!Array.isArray(t.shape)||!t.shape.every(d=>Number.isSafeInteger(d)&&d>=0)||!Array.isArray(o)||!(o[0]>=0&&o[1]>=o[0]))bad('The safetensors header is damaged.');
      if(o[1]>data)bad('This file is cut off: some tensor data is missing.');
      tensors.push({name,type:t.dtype,shape:t.shape,parameters:product(t.shape),bytes:o[1]-o[0],offset:o[0]});
    }
    tensors.sort((a,b)=>a.offset-b.offset);
    return {format:'safetensors',metadata:head.__metadata__||{},tensors};
  }
  const TYPES={0:'F32',1:'F16',2:'Q4_0',3:'Q4_1',6:'Q5_0',7:'Q5_1',8:'Q8_0',9:'Q8_1',10:'Q2_K',11:'Q3_K',12:'Q4_K',13:'Q5_K',14:'Q6_K',15:'Q8_K',16:'IQ2_XXS',17:'IQ2_XS',18:'IQ3_XXS',19:'IQ1_S',20:'IQ4_NL',21:'IQ3_S',22:'IQ2_S',23:'IQ4_XS',24:'I8',25:'I16',26:'I32',27:'I64',28:'F64',29:'IQ1_M',30:'BF16',34:'TQ1_0',35:'TQ2_0'};
  const SHORT=Symbol('short');
  function readGguf(buf){
    const v=new DataView(buf),td=new TextDecoder();let p=4;
    const need=n=>{if(p+n>buf.byteLength)throw SHORT;const at=p;p+=n;return at;};
    const u32=()=>v.getUint32(need(4),true);
    const u64=()=>v.getBigUint64(need(8),true);
    const count=()=>{const n=u64();if(n>50000000n)bad('This GGUF header is damaged.');return Number(n);};
    const str=()=>{const n=count();return td.decode(new Uint8Array(buf,need(n),n));};
    const float=x=>Number.isFinite(x)?x:String(x);
    function value(t,depth){
      switch(t){
        case 0:return v.getUint8(need(1));case 1:return v.getInt8(need(1));
        case 2:return v.getUint16(need(2),true);case 3:return v.getInt16(need(2),true);
        case 4:return u32();case 5:return v.getInt32(need(4),true);
        case 6:return float(v.getFloat32(need(4),true));case 7:return v.getUint8(need(1))!==0;
        case 8:return str();
        case 9:{
          if(depth>3)bad('This GGUF header is damaged.');
          const inner=u32(),n=count(),first=[];
          // long lists such as a tokenizer vocabulary are counted, with only the start kept
          for(let i=0;i<n;i++){const x=value(inner,depth+1);if(i<20)first.push(x);}
          return n>20?{length:n,first20:first}:first;
        }
        case 10:return big(u64());case 11:return big(v.getBigInt64(need(8),true));
        case 12:return float(v.getFloat64(need(8),true));
        default:bad('This GGUF header is damaged.');
      }
    }
    const version=u32();
    if(version!==2&&version!==3)bad('This page reads little-endian GGUF version 2 and 3 files only.');
    const nt=count(),nk=count(),metadata=[];
    for(let i=0;i<nk;i++){const k=str();metadata.push([k,value(u32(),0)]);}
    const tensors=[];
    for(let i=0;i<nt;i++){
      const name=str(),nd=u32();if(nd>8)bad('This GGUF header is damaged.');
      const shape=[];for(let d=0;d<nd;d++)shape.push(big(u64()));
      const type=u32(),offset=u64();
      tensors.push({name,type:TYPES[type]||'type '+type,shape,parameters:product(shape),offset:big(offset)});
    }
    return {format:'GGUF',version,metadata:Object.fromEntries(metadata),tensors,end:p};
  }
  async function gguf(file){
    const magic=new Uint8Array(await file.slice(0,4).arrayBuffer());
    if(String.fromCharCode(...magic)!=='GGUF')bad('This is not a GGUF file.');
    for(let size=1<<20;;size*=4){
      try{
        const d=readGguf(await file.slice(0,size).arrayBuffer());
        const align=Number(d.metadata['general.alignment'])||32,start=Math.ceil(d.end/align)*align;
        if(d.tensors.some(t=>Number(t.offset)+start>=file.size))bad('This file is cut off: some tensor data is missing.');
        delete d.end;return d;
      }catch(e){
        if(e!==SHORT)throw e;
        if(size>=file.size)bad('This GGUF file is cut off.');
        if(size>=(1<<28))bad('This GGUF header is too large to read here.');
      }
    }
  }
  window.ConvertModel=async function(file,ext,target){
    const d=ext==='gguf'?await gguf(file):await safetensors(file);
    const byType={};let total=0n;
    for(const t of d.tensors){total+=BigInt(t.parameters);byType[t.type]=big(BigInt(byType[t.type]||0)+BigInt(t.parameters));}
    if(target==='json'){
      const {tensors,...rest}=d;
      return new Blob([JSON.stringify({...rest,tensorCount:tensors.length,totalParameters:big(total),parametersByType:byType,tensors},null,1)],{type:'application/json'});
    }
    if(!d.tensors.length)bad('This file lists no tensors. Choose JSON to see its metadata.');
    const cols=['name','type','shape','parameters',...(ext==='gguf'?[]:['bytes']),'offset'];
    return new Blob([[cols,...d.tensors.map(t=>cols.map(c=>c==='shape'?t.shape.join(' x '):t[c]))].map(r=>r.map(cell).join(',')).join('\r\n')+'\r\n'],{type:'text/csv'});
  };
})();
