// Python cProfile / profile dumps (.pstats, .prof): per-function CSV or JSON with callers
(function(){
  const bad=m=>{throw Error(m||'This is not a Python cProfile statistics file.');};
  // the subset of Python's marshal format that profile dumps use
  function load(u){
    const v=new DataView(u.buffer,u.byteOffset,u.length),utf=new TextDecoder(),refs=[];let p=0,depth=0,made=0;
    const byte=()=>{if(p>=u.length)bad('This profile is cut off.');return u[p++];};
    const i32=()=>{const x=v.getInt32(p,true);p+=4;return x;};
    const take=n=>{if(n<0||p+n>u.length)bad('This profile is cut off.');const s=u.subarray(p,p+n);p+=n;return s;};
    const END={};
    function value(){
      if(++depth>64||++made>2e7)bad();
      const c=byte(),t=String.fromCharCode(c&127);let slot=-1;
      if(c&128){slot=refs.length;refs.push(null);}
      let x;
      switch(t){
        case '0':x=END;break;
        case 'N':x=null;break;case 'T':x=true;break;case 'F':x=false;break;
        case 'i':x=i32();break;
        case 'I':x=Number(v.getBigInt64(p,true));p+=8;break;
        case 'l':{const n=i32();let val=0,m=1;for(let i=0;i<Math.abs(n);i++){val+=v.getUint16(p,true)*m;p+=2;m*=32768;}x=n<0?-val:val;break;}
        case 'g':x=v.getFloat64(p,true);p+=8;break;
        case 'f':x=Number(utf.decode(take(byte())));break;
        case 'z':case 'Z':x=utf.decode(take(byte()));break;
        case 's':case 't':case 'u':case 'a':case 'A':x=utf.decode(take(i32()));break;
        case ')':case '(':case '[':{const n=t===')'?byte():i32();if(n<0||n>u.length)bad();x=[];for(let i=0;i<n;i++)x.push(value());break;}
        case '{':{x=[];for(;;){const k=value();if(k===END)break;x.push([k,value()]);}x={entries:x};break;}
        case 'r':{const i=i32();if(i<0||i>=refs.length||refs[i]===null)bad();x=refs[i];break;}
        default:bad();
      }
      if(slot>=0)refs[slot]=x;
      depth--;return x;
    }
    return value();
  }
  function read(buf){
    const u=new Uint8Array(buf);
    if((u[0]&127)!==123)bad();
    let root;try{root=load(u);}catch(e){if(e instanceof RangeError)bad('This profile is cut off or damaged.');throw e;}
    const func=k=>Array.isArray(k)&&k.length===3?{file:String(k[0]),line:Number(k[1]),function:String(k[2])}:bad();
    const counts=s=>Array.isArray(s)?{primitive_calls:s[0],calls:s[1],total_s:s[2],cumulative_s:s[3]}:{calls:s};
    const rows=root.entries.map(([k,s])=>{
      if(!Array.isArray(s)||s.length!==5||!s[4]?.entries)bad();
      // the four numbers are stored as (primitive calls, calls, own time, cumulative time)
      return {...func(k),primitive_calls:s[0],calls:s[1],total_s:s[2],cumulative_s:s[3],
        callers:s[4].entries.map(([ck,cs])=>{const c=Array.isArray(cs)?{calls:cs[0],primitive_calls:cs[1],total_s:cs[2],cumulative_s:cs[3]}:{calls:cs};return {...func(ck),...c};})};
    });
    if(!rows.length)bad('This profile recorded no function calls.');
    rows.sort((a,b)=>b.cumulative_s-a.cumulative_s||b.total_s-a.total_s);
    return rows;
  }
  window.ConvertPyprof=async function(file,target){
    if(file.size>100*1024*1024)bad('This file is too large to convert here.');
    const rows=read(await file.arrayBuffer());
    if(target==='json')return new Blob([JSON.stringify({total_calls:rows.reduce((a,r)=>a+r.calls,0),total_time_s:rows.reduce((a,r)=>a+r.total_s,0),functions:rows},null,2)+'\n'],{type:'application/json'});
    const cell=v=>{let s=String(v);if(typeof v==='string'&&/^[=+\-@\t\r]/.test(s))s="'"+s;return /[",\r\n]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s;};
    const cols=['function','file','line','calls','primitive_calls','total_s','cumulative_s'];
    return new Blob(['\uFEFF'+[cols.join(','),...rows.map(r=>cols.map(c=>cell(r[c])).join(','))].join('\r\n')+'\r\n'],{type:'text/csv'});
  };
})();
