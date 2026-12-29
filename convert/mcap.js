// MCAP robotics recordings (.mcap) to CSV per topic or JSON
(function(){
  const bad=m=>{throw Error(m||'This is not a readable .mcap recording.');};
  const MAX_UNPACKED=500e6,MAX_MESSAGES=5e5,MAX_ELEMENTS=2e7;
  const utf8=new TextDecoder();
  // LZ4 frames may link blocks, so every block copies from one shared output
  function lz4(b,size){
    const v=new DataView(b.buffer,b.byteOffset,b.byteLength),out=new Uint8Array(size);
    if(v.getUint32(0,true)!==0x184D2204)bad('A compressed chunk is damaged.');
    const flg=b[4];let p=7+(flg&8?8:0)+(flg&1?4:0),o=0;
    for(;;){
      let n=v.getUint32(p,true);p+=4;if(!n)break;
      const raw=n>=0x80000000;n&=0x7fffffff;const end=p+n;
      if(end>b.length)bad('A compressed chunk is damaged.');
      if(raw){out.set(b.subarray(p,end),o);o+=n;p=end;}
      else while(p<end){
        const t=b[p++];let lit=t>>4,x;
        if(lit===15)do{x=b[p++];lit+=x;}while(x===255);
        out.set(b.subarray(p,p+lit),o);p+=lit;o+=lit;
        if(p>=end)break;
        const off=b[p]|b[p+1]<<8;p+=2;let len=(t&15)+4;
        if(len===19)do{x=b[p++];len+=x;}while(x===255);
        if(!off||off>o||o+len>size)bad('A compressed chunk is damaged.');
        for(let i=0;i<len;i++,o++)out[o]=out[o-off];
      }
      if(flg&16)p+=4;
    }
    if(o!==size)bad('A compressed chunk has the wrong size.');
    return out;
  }
  function cursor(b){
    const v=new DataView(b.buffer,b.byteOffset,b.byteLength);let p=0;
    const need=n=>{if(p+n>b.length)bad('This recording is cut off or damaged.');const at=p;p+=n;return at;};
    const c={u8:()=>v.getUint8(need(1)),u16:()=>v.getUint16(need(2),true),u32:()=>v.getUint32(need(4),true),u64:()=>v.getBigUint64(need(8),true),
      bytes:n=>{const at=need(n);return b.subarray(at,at+n);},str:()=>utf8.decode(c.bytes(c.u32())),left:()=>b.length-p};
    return c;
  }
  async function read(u){
    const magic=[0x89,77,67,65,80,48,13,10];
    if(u.length<16||magic.some((x,i)=>u[i]!==x))bad();
    const schemas=new Map(),channels=new Map(),messages=[];let zstd=null,unpacked=0,done=false;
    async function records(c){
      while(c.left()&&!done){
        const op=c.u8(),len=Number(c.u64()),r=cursor(c.bytes(len));
        if(op===3){const id=r.u16();schemas.set(id,{name:r.str(),encoding:r.str(),data:r.bytes(r.u32())});}
        else if(op===4){const id=r.u16(),schema=r.u16();channels.set(id,{id,schema,topic:r.str(),encoding:r.str()});}
        else if(op===5){
          const channel=r.u16(),sequence=r.u32(),log=r.u64(),publish=r.u64();
          if(messages.push({channel,sequence,log,publish,data:r.bytes(r.left())})>MAX_MESSAGES)bad('This recording holds more than 500,000 messages, too many to convert here.');
        }else if(op===6){
          r.u64();r.u64();const size=Number(r.u64());r.u32();const method=r.str();let data=r.bytes(Number(r.u64()));
          unpacked+=size;if(unpacked>MAX_UNPACKED)bad('This recording is too large to convert here.');
          if(method==='lz4')data=lz4(data,size);
          else if(method==='zstd'){
            zstd=zstd||await import('https://cdn.jsdelivr.net/npm/fzstd@0.1.1/+esm');
            let out;try{out=zstd.decompress(data,new Uint8Array(size));}catch(e){bad('A compressed chunk is damaged.');}
            if(out.length!==size)bad('A compressed chunk has the wrong size.');data=out;
          }else if(method!=='')bad('This recording uses a compression method that is not supported here.');
          await records(cursor(data));
        }else if(op===15||op===2)done=true;
      }
    }
    await records(cursor(u.subarray(8)));
    return {schemas,channels,messages};
  }

  // ROS message definitions: the top type, then "MSG: package/Name" sections for the types it uses
  function definitions(name,text){
    const types=new Map();let fields=[],current=name.replace('/msg/','/');types.set(current,fields);
    for(const line of text.split(/\r?\n/)){
      const t=line.trim();
      if(!t||t[0]==='#'||/^=+$/.test(t))continue;
      if(t.startsWith('MSG:')){current=t.slice(4).trim().replace('/msg/','/');fields=[];types.set(current,fields);continue;}
      const m=/^([\w\/]+)(<=\d+)?(\[(<=)?(\d*)\])?\s+(\w+)\s*(=?)/.exec(t);
      if(!m||m[7])continue;
      fields.push({type:m[1],array:!!m[3],fixed:m[3]&&!m[4]&&m[5]?Number(m[5]):null,name:m[6],owner:current.split('/')[0]});
    }
    return {types,root:name.replace('/msg/','/')};
  }
  function lookup(defs,type,owner){
    const t=defs.types,short=type.replace('/msg/','/');
    if(t.has(short))return t.get(short);
    if(t.has(owner+'/'+short))return t.get(owner+'/'+short);
    if(short==='Header'&&t.has('std_msgs/Header'))return t.get('std_msgs/Header');
    for(const [k,v] of t)if(k.endsWith('/'+short))return v;
    bad('A message type in this recording is not described: '+type);
  }
  const BIG=9007199254740991n,safe=x=>x>=-BIG&&x<=BIG?Number(x):x.toString();
  function decodeRos(bytes,defs,ros2,budget){
    let little=true,p=0,base=0;
    if(ros2){if(bytes.length<4||bytes[0]>1)bad('This recording uses a CDR layout that is not supported here.');little=(bytes[1]&1)===1;p=base=4;}
    const v=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
    const take=n=>{if(ros2&&n>1){const a=Math.min(n,8),r=(p-base)%a;if(r)p+=a-r;}const at=p;p+=n;if(p>bytes.length)bad('A message is shorter than its description.');return at;};
    const u32=()=>v.getUint32(take(4),little);
    const string=()=>{const n=u32(),at=p;p+=n;if(p>bytes.length)bad('A message is shorter than its description.');return utf8.decode(bytes.subarray(at,ros2&&n&&bytes[at+n-1]===0?at+n-1:at+n));};
    const SCALAR={
      bool:()=>!!v.getUint8(take(1)),uint8:()=>v.getUint8(take(1)),int8:()=>v.getInt8(take(1)),
      byte:()=>ros2?v.getUint8(take(1)):v.getInt8(take(1)),char:()=>v.getUint8(take(1)),
      uint16:()=>v.getUint16(take(2),little),int16:()=>v.getInt16(take(2),little),uint32:u32,int32:()=>v.getInt32(take(4),little),
      uint64:()=>safe(v.getBigUint64(take(8),little)),int64:()=>safe(v.getBigInt64(take(8),little)),
      float32:()=>+v.getFloat32(take(4),little).toPrecision(9),float64:()=>v.getFloat64(take(8),little),
      string,time:()=>({sec:u32(),nsec:u32()}),duration:()=>({sec:v.getInt32(take(4),little),nsec:v.getInt32(take(4),little)})};
    const value=(f,depth)=>{
      const read=SCALAR[f.type];
      if(read)return read();
      return struct(lookup(defs,f.type,f.owner),depth+1);
    };
    function struct(fields,depth){
      if(depth>24)bad('A message type in this recording is nested too deeply.');
      const out={};
      if(ros2&&!fields.length)take(1);
      for(const f of fields){
        if(!f.array){out[f.name]=value(f,depth);continue;}
        const n=f.fixed!==null?f.fixed:u32();
        budget.left-=n;if(n>bytes.length||budget.left<0)bad('This recording holds too many array values to convert here.');
        if(f.type==='uint8'||(f.type==='char')||(f.type==='byte'&&ros2)){const at=p;p+=n;if(p>bytes.length)bad('A message is shorter than its description.');out[f.name]=bytes.subarray(at,p);}
        else out[f.name]=Array.from({length:n},()=>value(f,depth));
      }
      return out;
    }
    return struct(lookup(defs,defs.root,''),0);
  }
  const base64=b=>{let s='';for(let i=0;i<b.length;i+=32768)s+=String.fromCharCode.apply(null,b.subarray(i,i+32768));return btoa(s);};
  function decoder(d,channel,budget){
    const schema=d.schemas.get(channel.schema),enc=channel.encoding;
    if(enc==='json')return b=>{try{return JSON.parse(utf8.decode(b));}catch(e){return {data_base64:base64(b)};}};
    if(schema&&((enc==='cdr'&&schema.encoding==='ros2msg')||(enc==='ros1'&&schema.encoding==='ros1msg'))){
      const defs=definitions(schema.name,utf8.decode(schema.data));
      return b=>decodeRos(b,defs,enc==='cdr',budget);
    }
    // other encodings (protobuf, FlatBuffers, IDL) are kept byte for byte
    return b=>({data_base64:base64(b)});
  }
  const time=ns=>{const s=ns.toString().padStart(10,'0');return s.slice(0,-9)+'.'+s.slice(-9);};
  const plain=(k,x)=>x instanceof Uint8Array?(x.length>256?{bytes_base64:base64(x)}:Array.from(x)):typeof x==='number'&&!Number.isFinite(x)?String(x):x;
  function flatten(x,prefix,out){
    if(x!==null&&typeof x==='object'&&!Array.isArray(x)&&!(x instanceof Uint8Array)){
      const keys=Object.keys(x);for(const k of keys)flatten(x[k],prefix?prefix+'.'+k:k,out);
      if(keys.length||!prefix)return out;
    }
    out[prefix||'value']=x instanceof Uint8Array?(x.length>64?'base64:'+base64(x):x.join(' ')):Array.isArray(x)?(x.every(e=>e===null||typeof e!=='object')?x.join(' '):JSON.stringify(x,plain)):x;
    return out;
  }
  const q=x=>{if(x===null||x===undefined)return '';if(typeof x==='number'||typeof x==='boolean')return String(x);let s=String(x);if(/^[=+\-@\t\r]/.test(s)&&Number.isNaN(Number(s)))s="'"+s;return /[",\r\n]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s;};
  function write(file,target,d){
    if(!d.messages.length)bad('This recording holds no messages.');
    const budget={left:MAX_ELEMENTS},decoders=new Map();
    const channelOf=m=>d.channels.get(m.channel)||bad('A message belongs to a topic that is never described.');
    const decode=m=>{let f=decoders.get(m.channel);if(!f)decoders.set(m.channel,f=decoder(d,channelOf(m),budget));return f(m.data);};
    if(target==='json'){
      const parts=['[\n'];let chunk='';
      d.messages.forEach((m,i)=>{chunk+=(i?',\n':'')+JSON.stringify({topic:channelOf(m).topic,log_time:time(m.log),publish_time:time(m.publish),sequence:m.sequence,data:decode(m)},plain);if(chunk.length>1e6){parts.push(new Blob([chunk]));chunk='';}});
      parts.push(chunk,'\n]\n');return new Blob(parts,{type:'application/json'});
    }
    const topics=new Map();let cells=0;
    for(const m of d.messages){
      const name=channelOf(m).topic;let t=topics.get(name);if(!t)topics.set(name,t={columns:new Map(),rows:[]});
      const flat=flatten(decode(m),'',{}),row=[time(m.log),time(m.publish),m.sequence];
      for(const k in flat){let at=t.columns.get(k);if(at===undefined){at=t.columns.size+3;t.columns.set(k,at);}row[at]=flat[k];}
      cells+=row.length;if(cells>8e6)bad('This recording is too large to write out as tables. Choose JSON instead.');
      t.rows.push(row);
    }
    const base=file.name.replace(/\.[^.]+$/,''),used=new Set(),files=[];
    for(const [topic,t] of [...topics].sort((a,b)=>a[0]<b[0]?-1:1)){
      let label=topic.replace(/^\/+/,'').replace(/[^\w.-]+/g,'_')||'topic';while(used.has(label))label+='_2';used.add(label);
      const out=[['log_time','publish_time','sequence',...t.columns.keys()].map(q).join(',')+'\r\n'],width=t.columns.size+3;
      for(const r of t.rows)out.push(Array.from({length:width},(_,i)=>q(r[i])).join(',')+'\r\n');
      files.push({name:base+'-'+label+'.csv',blob:new Blob(out,{type:'text/csv'})});
    }
    return files.length===1?files[0].blob:{multi:files};
  }
  // the ROS 1 .bag converter shares the message decoding and table writing
  window.RosRecording={write,lz4};
  window.ConvertMcap=async function(file,target){
    if(file.size>200*1024*1024)bad('This file is too large to convert here.');
    let d;try{d=await read(new Uint8Array(await file.arrayBuffer()));}catch(e){if(e instanceof RangeError)bad('This recording is cut off or damaged.');throw e;}
    return write(file,target,d);
  };
})();
