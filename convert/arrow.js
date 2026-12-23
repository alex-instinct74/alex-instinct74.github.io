// Apache Arrow tables (.arrow, .arrows, .feather), read on this device
(function(){
  const LIMIT=50*1024*1024, MAXCELLS=3000000;
  const bad=m=>{throw Error(m);};
  const cell=v=>{v=v===null||v===undefined?'':typeof v==='object'?JSON.stringify(v):String(v);if(/^[=+\-@\t\r]/.test(v)&&!/^-?(\d+(\.\d+)?([eE][+-]?\d+)?|Infinity)$/.test(v))v="'"+v;return /[",\r\n]/.test(v)?'"'+v.replace(/"/g,'""')+'"':v;};
  function lz4(src){
    const v=new DataView(src.buffer,src.byteOffset,src.byteLength),damaged=()=>bad('This file has damaged compressed data.');
    if(src.length<7||v.getUint32(0,true)!==0x184D2204)damaged();
    const flg=src[4];let p=6+(flg&8?8:0)+(flg&1?4:0)+1,out=new Uint8Array(Math.max(1024,src.length*3)),n=0;
    const room=k=>{if(n+k<=out.length)return;if(n+k>4*LIMIT)bad('This table is too large to read here.');const b=new Uint8Array(Math.max(out.length*2,n+k));b.set(out.subarray(0,n));out=b;};
    for(;;){
      if(p+4>src.length)damaged();
      const size=v.getUint32(p,true);p+=4;if(!size)break;
      const len=size&0x7fffffff;if(p+len>src.length)damaged();
      if(size>>>31){room(len);out.set(src.subarray(p,p+len),n);n+=len;p+=len;}
      else{
        const end=p+len;
        const more=x=>{if(x===15){let c;do{if(p>=end)damaged();c=src[p++];x+=c;}while(c===255);}return x;};
        while(p<end){
          const token=src[p++],lit=more(token>>4);
          if(p+lit>end)damaged();room(lit);out.set(src.subarray(p,p+lit),n);p+=lit;n+=lit;
          if(p>=end)break;
          const back=src[p]|src[p+1]<<8;p+=2;const m=more(token&15)+4;
          if(!back||back>n)damaged();room(m);for(let i=0;i<m;i++,n++)out[n]=out[n-back];
        }
      }
      if(flg&16)p+=4;
    }
    return out.slice(0,n);
  }
  const big=v=>typeof v==='bigint'?(v>=BigInt(Number.MIN_SAFE_INTEGER)&&v<=BigInt(Number.MAX_SAFE_INTEGER)?Number(v):String(v)):v;
  const PER=[1n,1000n,1000000n,1000000000n];
  // exact ISO time from an integer count of seconds, milli, micro or nanoseconds
  function iso(n,unit){
    const per=PER[unit];let s=n/per,f=n%per;if(f<0n){f+=per;s-=1n;}
    const d=new Date(Number(s)*1000);if(isNaN(d))return String(n);
    return d.toISOString().slice(0,-5)+(unit?'.'+String(f).padStart(unit*3,'0'):'');
  }
  function scaled(words,scale){
    let x=0n;for(let i=words.length-1;i>=0;i--)x=(x<<32n)|BigInt(words[i]>>>0);
    x=BigInt.asIntN(words.length*32,x);const neg=x<0n;let s=String(neg?-x:x);
    if(scale>0){s=s.padStart(scale+1,'0');s=s.slice(0,-scale)+'.'+s.slice(-scale);}else if(scale<0)s+='0'.repeat(-scale);
    return (neg?'-':'')+s;
  }
  function value(A,type,v){
    if(v===null||v===undefined)return null;
    const T=A.Type;
    switch(type.typeId){
      case T.Dictionary:return value(A,type.dictionary,v);
      case T.Int:case T.Bool:case T.Utf8:case T.LargeUtf8:case T.Utf8View:return big(v);
      case T.Float:return Number.isFinite(v)?v:String(v);
      case T.Decimal:return scaled(v,type.scale);
      case T.Binary:case T.LargeBinary:case T.BinaryView:case T.FixedSizeBinary:return Array.from(v,x=>x.toString(16).padStart(2,'0')).join('');
      case T.Date:return new Date(Number(v)).toISOString().slice(0,10);
      case T.Timestamp:{const ms=Number(v),us=BigInt(Math.round(ms*1000));return iso(type.unit===0?BigInt(Math.round(ms/1000)):type.unit===1?BigInt(Math.round(ms)):us,Math.min(type.unit,2))+(type.timezone?'Z':'');}
      case T.List:case T.FixedSizeList:case T.LargeList:return Array.from({length:v.length},(_,i)=>value(A,type.children[0].type,v.get(i)));
      case T.Struct:return Object.fromEntries(type.children.map(f=>[f.name,value(A,f.type,v[f.name])]));
      case T.Map:{const out=[];for(const [k,x] of v)out.push([value(A,type.children[0].type.children[0].type,k),value(A,type.children[0].type.children[1].type,x)]);return out;}
      default:return typeof v==='bigint'?big(v):typeof v==='object'?String(v):v;
    }
  }
  window.ConvertArrow=async function(file,target,A,zstd){
    if(file.size>LIMIT)bad('This table is too large to read here (50 MB at most).');
    const b=new Uint8Array(await file.arrayBuffer());
    if(String.fromCharCode(...b.subarray(0,4))==='FEA1')bad('This is an old version 1 Feather file, which this page does not read.');
    A.compressionRegistry.set(A.CompressionType.LZ4_FRAME,{decode:lz4});
    A.compressionRegistry.set(A.CompressionType.ZSTD,{decode:x=>zstd(x).slice()});
    let table;
    try{table=A.tableFromIPC(b);if(!table.schema.fields.length)throw Error('empty');}
    catch(e){bad(/too large|compressed/.test(e.message)?e.message:'This is not a readable Arrow or Feather file, or it is damaged.');}
    const fields=table.schema.fields;
    if(table.numRows*fields.length>MAXCELLS)bad('This table is too large to read here.');
    let columns;
    try{
      columns=fields.map((f,c)=>{
        const out=[],T=A.Type;
        for(const batch of table.batches){
          const data=batch.data.children[c],vec=batch.getChildAt(c),t=f.type;
          // 64-bit times are taken from the raw integers so no digits are lost
          const raw=(t.typeId===T.Timestamp||t.typeId===T.Time)&&data.values;
          for(let i=0;i<batch.numRows;i++){
            if(!vec.isValid(i)){out.push(null);continue;}
            if(raw&&t.typeId===T.Timestamp)out.push(iso(BigInt(raw[i]),t.unit)+(t.timezone?'Z':''));
            else if(raw){const n=BigInt(raw[i]),per=PER[t.unit],s=Number(n/per),p=x=>String(x).padStart(2,'0');out.push(p(s/3600|0)+':'+p((s/60|0)%60)+':'+p(s%60)+(t.unit?'.'+String(n%per).padStart(t.unit*3,'0'):''));}
            else out.push(value(A,t,vec.get(i)));
          }
        }
        return out;
      });
    }catch(e){bad('This table uses a data type or layout this page cannot read.');}
    const names=fields.map(f=>f.name),rows=Array.from({length:table.numRows},(_,i)=>columns.map(col=>col[i]));
    if(target==='json')return new Blob([JSON.stringify({columns:fields.map(f=>({name:f.name,type:String(f.type)})),rows},null,1)],{type:'application/json'});
    return new Blob([[names,...rows].map(r=>r.map(cell).join(',')).join('\r\n')+'\r\n'],{type:'text/csv'});
  };
})();
