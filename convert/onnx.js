// ONNX model files (.onnx): inputs, outputs, operators and weight shapes, read on this device
(function(){
  const LIMIT=300*1024*1024;
  const bad=m=>{throw Error(m||'This is not a readable ONNX model.');};
  const cell=v=>{v=String(v??'');if(/^[=+\-@\t\r]/.test(v))v="'"+v;return /[",\r\n]/.test(v)?'"'+v.replace(/"/g,'""')+'"':v;};
  const num=v=>v<=BigInt(Number.MAX_SAFE_INTEGER)&&v>=BigInt(-Number.MAX_SAFE_INTEGER)?Number(v):String(v);
  const td=new TextDecoder();
  const TYPES=['undefined','float32','uint8','int8','uint16','int16','int32','int64','string','bool','float16','float64','uint32','uint64','complex64','complex128','bfloat16','float8e4nvfn','float8e4nvfnuz','float8e5m2','float8e5m2fnuz','uint4','int4','float4e2m1','float8e8m0fnu','uint2','int2'];
  function varint(b,s){
    let v=0n,shift=0n;
    for(;;){
      if(s.p>=b.length||shift>63n)bad('This ONNX file is damaged or cut off.');
      const c=b[s.p++];v|=BigInt(c&127)<<shift;if(c<128)return v;shift+=7n;
    }
  }
  // each protobuf field of a message as [number, value]; length-delimited values are byte views, so weights are not copied
  function* fields(b){
    const s={p:0};
    while(s.p<b.length){
      const key=Number(varint(b,s)),field=key>>>3,wire=key&7;
      if(!field)bad();
      if(wire===0)yield [field,varint(b,s)];
      else if(wire===2){const n=Number(varint(b,s));if(n>b.length-s.p)bad('This ONNX file is damaged or cut off.');yield [field,b.subarray(s.p,s.p+n)];s.p+=n;}
      else if(wire===1||wire===5){const n=wire===1?8:4;if(n>b.length-s.p)bad('This ONNX file is damaged or cut off.');yield [field,null];s.p+=n;}
      else bad();
    }
  }
  const str=v=>v instanceof Uint8Array?td.decode(v):bad();
  const msg=v=>v instanceof Uint8Array?v:bad();
  const signed=v=>num(BigInt.asIntN(64,v));
  function tensor(b){
    const t={name:'',type:'undefined',shape:[]};
    for(const [f,v] of fields(msg(b))){
      if(f===1){if(typeof v==='bigint')t.shape.push(signed(v));else{const s={p:0};while(s.p<v.length)t.shape.push(signed(varint(v,s)));}}
      else if(f===2)t.type=TYPES[Number(v)]||'type '+v;
      else if(f===8)t.name=str(v);
    }
    t.parameters=num(t.shape.reduce((a,d)=>a*BigInt(d),1n));
    return t;
  }
  function valueInfo(b){
    const out={name:''};
    for(const [f,v] of fields(msg(b))){
      if(f===1)out.name=str(v);
      else if(f===2)for(const [g,w] of fields(msg(v))){
        if(g!==1){out.type={4:'sequence',5:'map',8:'sparse tensor',9:'optional'}[g]||out.type;continue;}
        for(const [h,x] of fields(msg(w))){
          if(h===1)out.type=TYPES[Number(x)]||'type '+x;
          else if(h===2){
            out.shape=[];
            for(const [i,y] of fields(msg(x))){
              if(i!==1)continue;
              let d='?';for(const [j,z] of fields(msg(y))){if(j===1)d=signed(z);else if(j===2)d=str(z);}
              out.shape.push(d);
            }
          }
        }
      }
    }
    return out;
  }
  function node(b){
    const n={name:'',op:'',inputs:[],outputs:[]};
    for(const [f,v] of fields(msg(b))){
      if(f===1)n.inputs.push(str(v));else if(f===2)n.outputs.push(str(v));else if(f===3)n.name=str(v);else if(f===4)n.op=str(v);else if(f===7&&v.length)n.domain=str(v);
    }
    return n;
  }
  function model(b){
    const m={irVersion:null,producer:'',producerVersion:'',modelVersion:0,opsets:[],metadata:{}};
    let graph=null;
    for(const [f,v] of fields(b)){
      if(f===1)m.irVersion=signed(v);else if(f===2)m.producer=str(v);else if(f===3)m.producerVersion=str(v);else if(f===5)m.modelVersion=signed(v);
      else if(f===7)graph=msg(v);
      else if(f===8){let domain='ai.onnx',version=0;for(const [g,w] of fields(msg(v))){if(g===1&&w.length)domain=str(w);else if(g===2)version=signed(w);}m.opsets.push({domain,version});}
      else if(f===14){let k='',val='';for(const [g,w] of fields(msg(v))){if(g===1)k=str(w);else if(g===2)val=str(w);}m.metadata[k]=val;}
    }
    if(!graph||m.irVersion===null)bad();
    const g={name:'',inputs:[],outputs:[],nodes:[],weights:[]};
    for(const [f,v] of fields(graph)){
      if(f===1)g.nodes.push(node(v));else if(f===2)g.name=str(v);else if(f===5)g.weights.push(tensor(v));else if(f===11)g.inputs.push(valueInfo(v));else if(f===12)g.outputs.push(valueInfo(v));
      if(g.nodes.length>200000)bad('This model is too large to list here.');
    }
    // older exporters list the weights among the inputs too
    const held=new Set(g.weights.map(w=>w.name));
    g.inputs=g.inputs.filter(i=>!held.has(i.name));
    const operators={};for(const n of g.nodes)operators[n.op]=(operators[n.op]||0)+1;
    return {...m,graph:g.name,inputs:g.inputs,outputs:g.outputs,operators,totalParameters:num(g.weights.reduce((a,w)=>a+BigInt(w.parameters),0n)),nodes:g.nodes,weights:g.weights};
  }
  window.ConvertOnnx=async function(file,target){
    if(file.size>LIMIT)bad('This model is too large to read here (300 MB at most).');
    const d=model(new Uint8Array(await file.arrayBuffer()));
    if(target==='json')return new Blob([JSON.stringify(d,null,1)],{type:'application/json'});
    if(!d.nodes.length)bad('This model has no operators to list. Choose JSON instead.');
    const rows=[['number','name','operator','domain','inputs','outputs'],...d.nodes.map((n,i)=>[i+1,n.name,n.op,n.domain||'',n.inputs.join(' ; '),n.outputs.join(' ; ')])];
    return new Blob([rows.map(r=>r.map(cell).join(',')).join('\r\n')+'\r\n'],{type:'text/csv'});
  };
})();
