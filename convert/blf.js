// Vector CAN bus logs (.blf) to CSV or a candump-style .log
(function(){
  const bad=m=>{throw Error(m||'This is not a readable Vector .blf log.');};
  const LIMIT=2e6,MAX_UNPACKED=600e6;
  const FD_LEN=[0,1,2,3,4,5,6,7,8,12,16,20,24,32,48,64];
  const fdLength=code=>code>15?64:FD_LEN[code];
  async function inflate(bytes){
    try{return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer());}
    catch(e){bad('A compressed block in this log is damaged.');}
  }
  // parse the whole objects in data; return how far it got
  function objects(data,rows,skipped){
    const v=new DataView(data.buffer,data.byteOffset,data.byteLength),max=data.length;
    let pos=0;
    for(;;){
      let at=-1;
      for(let i=pos;i<pos+8&&i+4<=max;i++)if(data[i]===76&&data[i+1]===79&&data[i+2]===66&&data[i+3]===74){at=i;break;}
      if(at<0){if(pos+8>max)return pos;bad('This log is damaged: a record boundary is missing.');}
      if(at+16>max)return pos;
      const headerSize=v.getUint16(at+4,true),version=v.getUint16(at+6,true),size=v.getUint32(at+8,true),type=v.getUint32(at+12,true),next=at+size;
      if(size<16||headerSize<16)bad('This log is damaged: a record has an impossible size.');
      if(next>max)return pos;
      pos=next;
      if(version!==1&&version!==2){skipped.set(type,(skipped.get(type)||0)+1);continue;}
      let p=at+16;
      const flags=v.getUint32(p,true),ns=Number(v.getBigUint64(p+8,true))*(flags===1?10000:1);
      p+=version===1?16:24;
      let m;
      if(type===1||type===86){
        const f=data[p+2],dlc=data[p+3];
        m={channel:v.getUint16(p,true),id:v.getUint32(p+4,true),kind:'CAN',rtr:!!(f&0x80),tx:!!(f&1),dlc,data:data.slice(p+8,p+8+Math.min(dlc,8))};
      }else if(type===73){
        const dlc=data[p+10];
        m={channel:v.getUint16(p,true),id:v.getUint32(p+16,true),kind:'error',dlc,data:data.slice(p+24,p+24+Math.min(dlc,8))};
      }else if(type===100){
        const f=data[p+2],dlc=data[p+3],fd=data[p+13],n=Math.min(data[p+14],64);
        m={channel:v.getUint16(p,true),id:v.getUint32(p+4,true),kind:fd&1?'CAN FD':'CAN',rtr:!!(f&0x80),tx:!!(f&1),brs:!!(fd&2),esi:!!(fd&4),dlc:fdLength(dlc),data:data.slice(p+20,p+20+n)};
      }else if(type===101){
        const dlc=data[p+1],valid=Math.min(data[p+2],64),fd=v.getUint32(p+12,true),dir=data[p+34],extra=data[p+35];
        const have=Math.max(0,Math.min(valid,(extra||size)-headerSize-40)),bytes=new Uint8Array(valid);bytes.set(data.subarray(p+40,p+40+have));
        m={channel:data[p],id:v.getUint32(p+4,true),kind:fd&0x1000?'CAN FD':'CAN',rtr:!!(fd&0x10),tx:!!dir,brs:!!(fd&0x2000),esi:!!(fd&0x4000),dlc:fdLength(dlc),data:bytes};
      }else{skipped.set(type,(skipped.get(type)||0)+1);continue;}
      if(m.rtr)m.data=m.data.subarray(0,0); // a remote request carries no payload
      m.ns=ns;
      if(rows.push(m)>LIMIT)bad('This log holds more than two million messages, too many to convert here.');
    }
  }
  async function read(buf){
    const u=new Uint8Array(buf),v=new DataView(buf);
    if(u.length<72||String.fromCharCode(...u.subarray(0,4))!=='LOGG')bad();
    const head=v.getUint32(4,true),t=Array.from({length:8},(_,i)=>v.getUint16(40+i*2,true));
    // the start time is a calendar date; a blank one means only elapsed times are known
    const start=t[0]>=1990&&t[1]>=1&&t[1]<=12?Date.UTC(t[0],t[1]-1,t[3],t[4],t[5],t[6],t[7]):0;
    const rows=[],skipped=new Map();let tail=new Uint8Array(0),total=0,p=head;
    while(p+16<=u.length){
      if(String.fromCharCode(...u.subarray(p,p+4))!=='LOBJ')bad('This log is damaged or cut off.');
      const size=v.getUint32(p+8,true),type=v.getUint32(p+12,true);
      if(size<16||p+size>u.length)bad('This log is cut off.');
      if(type===10){
        const method=v.getUint16(p+16,true),body=u.subarray(p+32,p+size);
        if(method!==0&&method!==2)bad('This log uses a compression method that is not supported here.');
        const data=method?await inflate(body):body;
        total+=data.length;if(total>MAX_UNPACKED)bad('This log is too large to convert here.');
        const joined=new Uint8Array(tail.length+data.length);joined.set(tail);joined.set(data,tail.length);
        tail=joined.slice(objects(joined,rows,skipped));
      }else objects(u.subarray(p,p+size),rows,skipped);
      p+=size+size%4;
    }
    return {start,rows,skipped};
  }
  const hex=b=>Array.from(b,x=>x.toString(16).padStart(2,'0')).join('').toUpperCase();
  const seconds=(baseMs,ns)=>{const us=baseMs*1000+Math.round(ns/1000);return Math.floor(us/1e6)+'.'+String(us%1e6).padStart(6,'0');};
  window.ConvertBlf=async function(file,target){
    if(file.size>150*1024*1024)bad('This file is too large to convert here.');
    let d;try{d=await read(await file.arrayBuffer());}catch(e){if(e instanceof RangeError)bad('This log is cut off or damaged.');throw e;}
    const {rows,start,skipped}=d;
    if(!rows.length)bad(skipped.size?'This log has no CAN or CAN FD messages. Other bus types are not converted here.':'This log holds no messages.');
    const ident=m=>{const ext=m.id>=0x80000000;return (m.id&0x1FFFFFFF).toString(16).toUpperCase().padStart(ext?8:3,'0');};
    const out=[];
    if(target==='log'){
      // candump writes interfaces from can0; error frames have no equivalent line
      for(const m of rows){
        if(m.kind==='error')continue;
        const body=m.kind==='CAN FD'?'##'+((m.brs?1:0)|(m.esi?2:0)).toString(16)+hex(m.data):m.rtr?'#R'+(m.dlc||''):'#'+hex(m.data);
        out.push('('+seconds(start,m.ns)+') can'+Math.max(0,m.channel-1)+' '+ident(m)+body+'\n');
      }
      if(!out.length)bad('This log holds only error frames. Choose CSV to see them.');
      return new Blob(out,{type:'text/plain'});
    }
    out.push('time_s,timestamp_utc,channel,id_hex,extended,direction,type,remote,brs,esi,dlc,data_hex\r\n');
    for(const m of rows){
      let when='';if(start){const us=start*1000+Math.round(m.ns/1000);when=new Date(Math.floor(us/1e6)*1000).toISOString().slice(0,19)+'.'+String(us%1e6).padStart(6,'0')+'Z';}
      out.push([(m.ns/1e9).toFixed(9),when,m.channel,ident(m),m.id>=0x80000000?1:0,m.kind==='error'?'':m.tx?'Tx':'Rx',m.kind,m.rtr?1:0,m.brs?1:0,m.esi?1:0,m.dlc,hex(m.data)].join(',')+'\r\n');
    }
    return new Blob(out,{type:'text/csv'});
  };
})();
