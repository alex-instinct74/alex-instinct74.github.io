// TensorFlow Lite models (.tflite): a description of inputs, outputs, operators and tensors,
// read on this device. The model is never run and weights are not exported.
(function(){
  const bad=m=>{throw Error(m||'This is not a readable TensorFlow Lite model.');};
  const OPS='ADD AVERAGE_POOL_2D CONCATENATION CONV_2D DEPTHWISE_CONV_2D DEPTH_TO_SPACE DEQUANTIZE EMBEDDING_LOOKUP FLOOR FULLY_CONNECTED HASHTABLE_LOOKUP L2_NORMALIZATION L2_POOL_2D LOCAL_RESPONSE_NORMALIZATION LOGISTIC LSH_PROJECTION LSTM MAX_POOL_2D MUL RELU RELU_N1_TO_1 RELU6 RESHAPE RESIZE_BILINEAR RNN SOFTMAX SPACE_TO_DEPTH SVDF TANH CONCAT_EMBEDDINGS SKIP_GRAM CALL CUSTOM EMBEDDING_LOOKUP_SPARSE PAD UNIDIRECTIONAL_SEQUENCE_RNN GATHER BATCH_TO_SPACE_ND SPACE_TO_BATCH_ND TRANSPOSE MEAN SUB DIV SQUEEZE UNIDIRECTIONAL_SEQUENCE_LSTM STRIDED_SLICE BIDIRECTIONAL_SEQUENCE_RNN EXP TOPK_V2 SPLIT LOG_SOFTMAX DELEGATE BIDIRECTIONAL_SEQUENCE_LSTM CAST PRELU MAXIMUM ARG_MAX MINIMUM LESS NEG PADV2 GREATER GREATER_EQUAL LESS_EQUAL SELECT SLICE SIN TRANSPOSE_CONV SPARSE_TO_DENSE TILE EXPAND_DIMS EQUAL NOT_EQUAL LOG SUM SQRT RSQRT SHAPE POW ARG_MIN FAKE_QUANT REDUCE_PROD REDUCE_MAX PACK LOGICAL_OR ONE_HOT LOGICAL_AND LOGICAL_NOT UNPACK REDUCE_MIN FLOOR_DIV REDUCE_ANY SQUARE ZEROS_LIKE FILL FLOOR_MOD RANGE RESIZE_NEAREST_NEIGHBOR LEAKY_RELU SQUARED_DIFFERENCE MIRROR_PAD ABS SPLIT_V UNIQUE CEIL REVERSE_V2 ADD_N GATHER_ND COS WHERE RANK ELU REVERSE_SEQUENCE MATRIX_DIAG QUANTIZE MATRIX_SET_DIAG ROUND HARD_SWISH IF WHILE NON_MAX_SUPPRESSION_V4 NON_MAX_SUPPRESSION_V5 SCATTER_ND SELECT_V2 DENSIFY SEGMENT_SUM BATCH_MATMUL PLACEHOLDER_FOR_GREATER_OP_CODES CUMSUM CALL_ONCE BROADCAST_TO RFFT2D CONV_3D IMAG REAL COMPLEX_ABS HASHTABLE HASHTABLE_FIND HASHTABLE_IMPORT HASHTABLE_SIZE REDUCE_ALL CONV_3D_TRANSPOSE VAR_HANDLE READ_VARIABLE ASSIGN_VARIABLE BROADCAST_ARGS RANDOM_STANDARD_NORMAL BUCKETIZE RANDOM_UNIFORM MULTINOMIAL GELU DYNAMIC_UPDATE_SLICE RELU_0_TO_1 UNSORTED_SEGMENT_PROD UNSORTED_SEGMENT_MAX UNSORTED_SEGMENT_SUM ATAN2 UNSORTED_SEGMENT_MIN SIGN BITCAST BITWISE_XOR RIGHT_SHIFT STABLEHLO_LOGISTIC STABLEHLO_ADD STABLEHLO_DIVIDE STABLEHLO_MULTIPLY STABLEHLO_MAXIMUM STABLEHLO_RESHAPE STABLEHLO_CLAMP STABLEHLO_CONCATENATE STABLEHLO_BROADCAST_IN_DIM STABLEHLO_CONVOLUTION STABLEHLO_SLICE STABLEHLO_CUSTOM_CALL STABLEHLO_REDUCE STABLEHLO_ABS STABLEHLO_AND STABLEHLO_COSINE STABLEHLO_EXPONENTIAL STABLEHLO_FLOOR STABLEHLO_LOG STABLEHLO_MINIMUM STABLEHLO_NEGATE STABLEHLO_OR STABLEHLO_POWER STABLEHLO_REMAINDER STABLEHLO_RSQRT STABLEHLO_SELECT STABLEHLO_SUBTRACT STABLEHLO_TANH STABLEHLO_SCATTER STABLEHLO_COMPARE STABLEHLO_CONVERT STABLEHLO_DYNAMIC_SLICE STABLEHLO_DYNAMIC_UPDATE_SLICE STABLEHLO_PAD STABLEHLO_IOTA STABLEHLO_DOT_GENERAL STABLEHLO_REDUCE_WINDOW STABLEHLO_SORT STABLEHLO_WHILE STABLEHLO_GATHER STABLEHLO_TRANSPOSE DILATE STABLEHLO_RNG_BIT_GENERATOR REDUCE_WINDOW STABLEHLO_COMPOSITE STABLEHLO_SHIFT_LEFT STABLEHLO_CBRT'.split(' ');
  const TYPES='FLOAT32 FLOAT16 INT32 UINT8 INT64 STRING BOOL INT16 COMPLEX64 INT8 FLOAT64 COMPLEX128 UINT64 RESOURCE VARIANT UINT32 UINT16 INT4 BFLOAT16'.split(' ');
  function reader(buf){
    const v=new DataView(buf),n=buf.byteLength;
    const need=(p,k)=>{if(!(p>=0&&p+k<=n))bad('This model file is damaged or cut short.');return p;};
    const u32=p=>v.getUint32(need(p,4),true),i32=p=>v.getInt32(need(p,4),true),u16=p=>v.getUint16(need(p,2),true);
    // a table's field position, or 0 when the field is left at its default
    const field=(t,i)=>{const vt=t-i32(t),len=u16(vt);if(4+i*2>=len)return 0;const o=u16(vt+4+i*2);return o?t+o:0;};
    const ref=p=>p+u32(p);
    const vector=(t,i,size)=>{const f=field(t,i);if(!f)return {at:0,len:0};const s=ref(f),len=u32(s);need(s+4,len*size);return {at:s+4,len};};
    const tables=(t,i)=>{const a=vector(t,i,4);return Array.from({length:a.len},(_,k)=>ref(a.at+k*4));};
    const ints=(t,i)=>{const a=vector(t,i,4);return Array.from({length:a.len},(_,k)=>i32(a.at+k*4));};
    const floats=(t,i,max)=>{const a=vector(t,i,4);return Array.from({length:Math.min(a.len,max)},(_,k)=>v.getFloat32(a.at+k*4,true));};
    const longs=(t,i,max)=>{const a=vector(t,i,8);return Array.from({length:Math.min(a.len,max)},(_,k)=>Number(v.getBigInt64(a.at+k*8,true)));};
    const str=(t,i)=>{const a=vector(t,i,1);return new TextDecoder().decode(new Uint8Array(buf,a.at,a.len));};
    const num=(t,i,get,d)=>{const f=field(t,i);return f?get(f):d;};
    return {v,n,u32,i32,field,ref,vector,tables,ints,floats,longs,str,num};
  }
  function read(buf){
    if(buf.byteLength<16||new TextDecoder().decode(new Uint8Array(buf,4,4))!=='TFL3')bad();
    const r=reader(buf),model=r.u32(0);
    const codes=r.tables(model,1).map(t=>{
      const old=r.num(t,0,p=>r.v.getInt8(p),0),now=r.num(t,3,r.i32,0),code=Math.max(old,now),custom=r.str(t,1);
      return {name:code===32?(custom||'CUSTOM'):OPS[code]||'OP_'+code,custom:code===32,version:r.num(t,2,r.i32,1)};
    });
    const buffers=r.tables(model,4).map(t=>r.vector(t,0,1).len||(r.field(t,2)?Number(r.v.getBigUint64(r.field(t,2),true)):0));
    let total=0;
    const subgraphs=r.tables(model,2).map(g=>{
      const list=r.tables(g,0);total+=list.length;if(total>200000)bad('This model has too many tensors to list here.');
      const tensors=list.map((t,index)=>{
        const code=r.num(t,1,p=>r.v.getInt8(p),0),shape=r.ints(t,0),q=r.field(t,4)?r.ref(r.field(t,4)):0;
        const x={index,name:r.str(t,3),type:TYPES[code]||'TYPE_'+code,shape,constantBytes:buffers[r.num(t,2,r.u32,0)]||0};
        const signature=r.ints(t,7);if(signature.some(d=>d<0))x.shapeSignature=signature;
        if(q){const scale=r.floats(q,2,1),count=r.vector(q,2,4).len;if(count)x.quantization=count===1?{scale:+scale[0].toPrecision(7),zeroPoint:r.longs(q,3,1)[0]||0}:{perChannel:count};}
        return x;
      });
      const operators=r.tables(g,3).map((t,index)=>{
        const c=codes[r.num(t,0,r.u32,0)];if(!c)bad();
        return {index,op:c.name,version:c.version,inputs:r.ints(t,1),outputs:r.ints(t,2)};
      });
      return {name:r.str(g,4),inputs:r.ints(g,1),outputs:r.ints(g,2),tensors,operators};
    });
    if(!subgraphs.length)bad('This model holds no graph.');
    const counts={};for(const g of subgraphs)for(const o of g.operators)counts[o.op]=(counts[o.op]||0)+1;
    const signatures=r.tables(model,7).map(s=>{
      const map=i=>Object.fromEntries(r.tables(s,i).map(t=>[r.str(t,0),r.num(t,1,r.u32,0)]));
      return {key:r.str(s,2),subgraph:r.num(s,4,r.u32,0),inputs:map(0),outputs:map(1)};
    });
    const metadata=r.tables(model,6).map(t=>r.str(t,0));
    return {schemaVersion:r.num(model,0,r.u32,0),description:r.str(model,3),fileBytes:buf.byteLength,constantBytes:buffers.reduce((a,b)=>a+b,0),operatorCounts:counts,customOperators:[...new Set(codes.filter(c=>c.custom).map(c=>c.name))],signatures,metadata,subgraphs};
  }
  const cell=v=>{let s=String(v);if(/^[=+\-@\t\r]/.test(s))s="'"+s;return /[",\r\n]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s;};
  function csv(m){
    const out=['subgraph,tensor,name,role,type,shape,constant_bytes,quant_scale,quant_zero_point,produced_by'];
    m.subgraphs.forEach((g,s)=>{
      const by=new Map();for(const o of g.operators)for(const i of o.outputs)by.set(i,o.op);
      for(const t of g.tensors){
        const role=g.inputs.includes(t.index)?'input':g.outputs.includes(t.index)?'output':t.constantBytes?'constant':'intermediate',q=t.quantization||{};
        out.push([s,t.index,cell(t.name),role,t.type,t.shape.join('x'),t.constantBytes,q.scale??(q.perChannel?'per-channel':''),q.zeroPoint??'',cell(by.get(t.index)||'')].join(','));
      }
    });
    return out.join('\n')+'\n';
  }
  window.ConvertTflite=async function(file,target){
    if(file.size>300*1024*1024)bad('This model is too large (300 MB limit).');
    const m=read(await file.arrayBuffer());
    if(target==='csv')return new Blob([csv(m)],{type:'text/csv'});
    return new Blob([JSON.stringify(m,null,1)],{type:'application/json'});
  };
})();
