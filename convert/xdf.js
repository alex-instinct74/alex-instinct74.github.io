// XDF (Lab Streaming Layer recordings) to CSV per stream or JSON. Time stamps are as recorded; clock offsets are listed, not applied.
(function(){
  const bad=m=>{throw new Error(m);};
  const FMT={int8:[1,'getInt8'],int16:[2,'getInt16'],int32:[4,'getInt32'],int64:[8,'getBigInt64'],float32:[4,'getFloat32'],double64:[8,'getFloat64'],string:[0,null]};
  const short=v=>{if(!Number.isFinite(v))return v;for(let p=1;p<10;p++){const s=Number(v.toPrecision(p));if(Math.fround(s)===v)return s;}return v;};
  const utf=new TextDecoder();
  function xml(bytes){const d=new DOMParser().parseFromString(utf.decode(bytes),'text/xml');return d.getElementsByTagName('parsererror').length?null:d.documentElement;}
  function obj(node){
    if(!node)return null;const kids=Array.from(node.children);if(!kids.length)return node.textContent;
    const o={};for(const k of kids){const v=obj(k);if(k.nodeName in o){if(!Array.isArray(o[k.nodeName]))o[k.nodeName]=[o[k.nodeName]];o[k.nodeName].push(v);}else o[k.nodeName]=v;}return o;
  }
  function read(buf){
    const b=new Uint8Array(buf),v=new DataView(buf);
    if(utf.decode(b.subarray(0,4))!=='XDF:')bad('This is not an XDF recording.');
    let at=4,values=0;const streams=new Map();let header=null;
    const need=n=>{if(at+n>b.length)bad('This recording is cut off or damaged.');};
    const len=()=>{need(1);const k=b[at++];need(k);let n;if(k===1)n=b[at];else if(k===4)n=v.getUint32(at,true);else if(k===8)n=Number(v.getBigUint64(at,true));else bad('This recording is damaged.');at+=k;return n;};
    const stream=id=>{if(!streams.has(id))streams.set(id,{id,info:null,footer:null,clock_offsets:[],t:[],x:[],last:0,channels:null});return streams.get(id);};
    while(at<b.length){
      const n=len();if(n<2)bad('This recording is damaged.');need(n);
      const end=at+n,tag=v.getUint16(at,true);at+=2;
      if(tag===1){header=obj(xml(b.subarray(at,end)));}
      else if(tag===2){
        const s=stream(v.getUint32(at,true)),x=xml(b.subarray(at+4,end));if(!x)bad('A stream description in this recording is damaged.');
        s.info=obj(x);s.channels=+s.info.channel_count;s.format=s.info.channel_format;s.rate=+s.info.nominal_srate||0;
        if(!FMT[s.format]||!(s.channels>0&&s.channels<=100000))bad('This recording uses a stream type this converter cannot read.');
        const desc=x.getElementsByTagName('desc')[0],list=desc&&desc.getElementsByTagName('channels')[0];
        s.labels=list?Array.from(list.getElementsByTagName('channel')).map(c=>{const l=c.getElementsByTagName('label')[0];return l?l.textContent:'';}):[];
      }else if(tag===3){
        const s=stream(v.getUint32(at,true));at+=4;
        if(!s.info)bad('This recording has samples for a stream it never describes.');
        const count=len(),[size,get]=FMT[s.format];
        values+=count*(s.channels+1);if(values>4e7)bad('This recording is too large to convert here.');
        for(let i=0;i<count;i++){
          need(1);const tb=b[at++];
          if(tb===8){need(8);s.last=v.getFloat64(at,true);at+=8;}else if(tb===0){s.last+=s.rate>0?1/s.rate:0;}else bad('This recording is damaged.');
          s.t.push(s.last);const row=new Array(s.channels);
          for(let c=0;c<s.channels;c++){
            if(!get){const l=len();need(l);row[c]=utf.decode(b.subarray(at,at+l));at+=l;continue;}
            need(size);let val=v[get](at,true);at+=size;
            if(s.format==='float32')val=short(val);else if(s.format==='int64')val=Number.isSafeInteger(Number(val))?Number(val):String(val);
            row[c]=val;
          }
          s.x.push(row);
        }
        if(at!==end)bad('This recording is damaged.');
      }else if(tag===4){stream(v.getUint32(at,true)).clock_offsets.push({collection_time:v.getFloat64(at+4,true),offset:v.getFloat64(at+12,true)});}
      else if(tag===6){stream(v.getUint32(at,true)).footer=obj(xml(b.subarray(at+4,end)));}
      at=end;
    }
    const all=[...streams.values()].filter(s=>s.info);
    if(!all.length)bad('This recording holds no streams.');
    return {header,streams:all};
  }
  const q=x=>{let s=String(x);if(typeof x==='string'&&/^[=+\-@\t\r]/.test(s)&&Number.isNaN(Number(s)))s="'"+s;return /[",\r\n]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s;};
  const names=s=>{const used=new Set(['time_stamp']);return Array.from({length:s.channels},(_,i)=>{let n=s.labels[i]||'channel_'+(i+1),m=n,k=2;while(used.has(m))m=n+'_'+k++;used.add(m);return m;});};
  window.ConvertXdf=async function(file,target){
    if(file.size>150*1024*1024)bad('This file is too large to convert here.');
    const d=read(await file.arrayBuffer());
    if(target==='json'){
      const parts=['{"header":'+JSON.stringify(d.header)+',"streams":['];
      d.streams.forEach((s,i)=>{parts.push((i?',\n':'\n')+JSON.stringify({stream_id:s.id,info:s.info,channel_names:names(s),clock_offsets:s.clock_offsets,footer:s.footer,time_stamps:s.t,samples:s.x}));});
      parts.push('\n]}\n');return new Blob(parts,{type:'application/json'});
    }
    const base=file.name.replace(/\.[^.]+$/,''),used=new Set(),files=[];
    for(const s of d.streams){
      let label=String(s.info.name||'stream').replace(/[^\w.-]+/g,'_')||'stream';if(used.has(label))label+='_'+s.id;used.add(label);
      const out=[['time_stamp',...names(s)].map(q).join(',')+'\r\n'];
      for(let i=0;i<s.t.length;i++)out.push(s.t[i]+','+s.x[i].map(q).join(',')+'\r\n');
      files.push({name:base+(d.streams.length>1?'-'+label:'')+'.csv',blob:new Blob(out,{type:'text/csv'})});
    }
    return files.length===1?files[0].blob:{multi:files};
  };
})();
