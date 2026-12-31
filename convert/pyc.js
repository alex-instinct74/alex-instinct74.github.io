// Compiled Python (.pyc, CPython 3.7 to 3.14): an outline of the modules, classes and functions
// inside with their names and constants, read on this device. This does not rebuild source code.
(function(){
  const bad=m=>{throw Error(m||'This .pyc file is damaged or cut off.');};
  const VERSIONS=[[3390,3399,'3.7'],[3400,3419,'3.8'],[3420,3429,'3.9'],[3430,3449,'3.10'],[3450,3499,'3.11'],[3500,3549,'3.12'],[3550,3599,'3.13'],[3600,3699,'3.14']];
  function load(b,at,minor){
    const v=new DataView(b.buffer,b.byteOffset,b.length),refs=[];let p=at,depth=0,count=0;
    const need=n=>{if(n<0||p+n>b.length)bad();};
    const u8=()=>{need(1);return b[p++];},i32=()=>{need(4);const x=v.getInt32(p,true);p+=4;return x;};
    const bytes=n=>{need(n);const x=b.subarray(p,p+=n);return x;};
    const str=(n,enc)=>enc==='latin'?Array.from(bytes(n),c=>String.fromCharCode(c)).join(''):new TextDecoder().decode(bytes(n));
    const length=()=>{const n=i32();if(n<0||n>b.length)bad();return n;};
    function object(){
      if(++depth>200||++count>2e6)bad();
      const head=u8(),type=String.fromCharCode(head&0x7F);
      let slot=-1;if(head&0x80){slot=refs.length;refs.push(null);}
      const list=n=>{const out=[];for(let i=0;i<n;i++)out.push(object());return out;};
      let out;
      switch(type){
        case 'N':out=null;break;case 'F':out=false;break;case 'T':out=true;break;
        case '.':out={ellipsis:true};break;case 'S':out={stop:true};break;
        case 'i':out=i32();break;
        case 'I':{need(8);const x=v.getBigInt64(p,true);p+=8;out=Number.isSafeInteger(Number(x))?Number(x):x;break;}
        case 'l':{const n=i32();if(Math.abs(n)>100000)bad('This file holds a number too large to read.');let x=0n;const d=[];for(let i=0;i<Math.abs(n);i++){need(2);d.push(v.getUint16(p,true));p+=2;}for(let i=d.length-1;i>=0;i--)x=(x<<15n)|BigInt(d[i]);if(n<0)x=-x;out=Number.isSafeInteger(Number(x))?Number(x):x;break;}
        case 'g':{need(8);out=v.getFloat64(p,true);p+=8;break;}
        case 'y':{need(16);out={complex:[v.getFloat64(p,true),v.getFloat64(p+8,true)]};p+=16;break;}
        case 'f':out=Number(str(u8(),'latin'));break;
        case 'x':{const re=Number(str(u8(),'latin'));out={complex:[re,Number(str(u8(),'latin'))]};break;}
        case 's':out={bytes:bytes(length())};break;
        case 'u':case 't':out=str(length());break;
        case 'a':case 'A':out=str(length(),'latin');break;
        case 'z':case 'Z':out=str(u8(),'latin');break;
        case ')':out=list(u8());break;
        case '(':case '[':out=list(length());break;
        case '<':case '>':out={set:list(length())};break;
        case '{':{const pairs=[];for(;;){if(b[p]===48){p++;break;}pairs.push([object(),object()]);}out={dict:pairs};break;}
        case ':':out={slice:list(3)};break;
        case 'r':{const n=i32();if(n<0||n>=refs.length)bad();out=refs[n];break;}
        case 'c':{
          const c={code:true};c.args=i32();c.posonly=minor>=8?i32():0;c.kwonly=i32();if(minor<11)i32();i32();c.flags=i32();
          object();c.consts=object();c.names=object();
          if(minor>=11){
            const all=object(),kinds=object();c.varnames=all.filter((n,i)=>kinds.bytes[i]&0x20);
            c.filename=object();c.name=object();c.qualname=object();c.line=i32();object();object();
          }else{
            c.varnames=object();object();object();c.filename=object();c.name=object();c.line=i32();object();
          }
          if(!Array.isArray(c.consts)||!Array.isArray(c.names)||typeof c.name!=='string')bad();
          out=c;break;}
        default:bad('This .pyc file holds a value of a kind that is not supported.');
      }
      if(slot>=0)refs[slot]=out;
      depth--;return out;
    }
    return object();
  }
  // Python-style spelling of a constant
  function show(x,depth=0){
    if(depth>20)return '...';
    if(x===null)return 'None';if(x===true)return 'True';if(x===false)return 'False';
    if(typeof x==='string')return JSON.stringify(x);
    if(typeof x==='bigint')return x.toString();
    if(typeof x==='number')return String(x);
    const items=a=>a.map(y=>show(y,depth+1)).join(', ');
    if(Array.isArray(x))return '('+items(x)+(x.length===1?',':'')+')';
    if(x.bytes){let s='';for(const c of x.bytes.subarray(0,2000))s+=c===92?'\\\\':c===39?"\\'":c>=32&&c<127?String.fromCharCode(c):'\\x'+c.toString(16).padStart(2,'0');return "b'"+s+(x.bytes.length>2000?'...':'')+"'";}
    if(x.set)return '{'+items(x.set)+'}';
    if(x.complex)return (x.complex[0]?x.complex[0]+'+':'')+x.complex[1]+'j';
    if(x.ellipsis)return '...';
    if(x.dict)return '{'+x.dict.map(([k,v])=>show(k,depth+1)+': '+show(v,depth+1)).join(', ')+'}';
    if(x.slice)return 'slice('+items(x.slice)+')';
    if(x.code)return '<code '+x.name+'>';
    return '?';
  }
  function outline(c,parent){
    const qualname=c.qualname||(parent?parent+c.name:c.name);
    const isFunction=(c.flags&2)!==0;
    const o={name:c.name,qualname,line:c.line};
    if(isFunction){
      const v=c.varnames,n=c.args,k=c.kwonly,a=v.slice(0,n);
      if(c.posonly)a.splice(c.posonly,0,'/');
      let next=n+k;
      if(c.flags&4)a.push('*'+v[next++]);else if(k)a.push('*');
      a.push(...v.slice(n,n+k));
      if(c.flags&8)a.push('**'+v[next]);
      o.arguments=a;
      if(c.flags&0x80||c.flags&0x200)o.async=true;
    }
    o.names=c.names;
    o.constants=c.consts.filter(x=>!(x&&x.code)).map(x=>show(x));
    const prefix=c.name==='<module>'?'':qualname+(isFunction?'.<locals>.':'.');
    o.children=c.consts.filter(x=>x&&x.code).map(x=>outline(x,prefix));
    return o;
  }
  window.ConvertPyc=async function(file,target){
    if(file.size>5*1024*1024)bad('This file is too large to read here.');
    const b=new Uint8Array(await file.arrayBuffer());
    if(b.length<17||b[2]!==13||b[3]!==10)bad('This is not a compiled Python file.');
    const magic=b[0]|(b[1]<<8),found=VERSIONS.find(v=>magic>=v[0]&&magic<=v[1]);
    if(!found)bad(magic>20000?'This was compiled by Python 2, which is not supported.':'This was compiled by a Python version that is not supported (3.7 to 3.14 are).');
    const minor=Number(found[2].split('.')[1]),top=load(b,16,minor);
    if(!top||!top.code)bad();
    const tree=outline(top,'');
    if(target==='json')return new Blob([JSON.stringify({python:found[2],source:top.filename,module:tree},null,2)],{type:'application/json'});
    const lines=['# Outline of '+top.filename+' (compiled by Python '+found[2]+'). Not source code.',''];
    const walk=(n,depth)=>{
      const pad='    '.repeat(depth),head=n.arguments?(n.async?'async ':'')+'def '+n.qualname+'('+n.arguments.join(', ')+')':n.name==='<module>'?'module':'class '+n.qualname;
      lines.push(pad+head+'  # line '+n.line);
      if(n.names.length)lines.push(pad+'    names: '+n.names.join(', '));
      if(n.constants.length)lines.push(pad+'    constants: '+n.constants.join(', '));
      n.children.forEach(c=>walk(c,depth+1));
    };
    walk(tree,0);
    return new Blob([lines.join('\n')+'\n'],{type:'text/plain'});
  };
})();
