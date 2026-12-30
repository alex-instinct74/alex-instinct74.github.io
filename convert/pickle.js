// Python pickle (.pkl, .pickle) to JSON or CSV. The file is read as data only: nothing it names is ever run.
(function(){
  const LIMIT=32*1024*1024, MAXNODES=3000000;
  const bad=m=>{throw Error(m||'This is not a readable Python pickle file.');};
  const MARK={};
  class Ref{constructor(name){this.name=name;}}
  class Obj{constructor(cls,args){this.cls=cls;this.args=args;this.state=undefined;this.items=undefined;this.entries=undefined;}}
  class Dict{constructor(){this.m=[];}}
  class Bytes{constructor(u){this.u=u;}}
  class Lit{constructor(v){this.v=v;}}           // already in JSON form
  class Dtype{constructor(code){this.code=code;this.order='<';}}
  class Arr{constructor(){this.data=null;}}
  const utf8=new TextDecoder('utf-8',{fatal:false}), latin=u=>{let s='';for(let i=0;i<u.length;i+=32768)s+=String.fromCharCode.apply(null,u.subarray(i,i+32768));return s;};
  const latinBytes=s=>Uint8Array.from(s,c=>c.charCodeAt(0)&255);
  function bigint(u){if(!u.length)return 0;let v=0n;for(let i=u.length-1;i>=0;i--)v=(v<<8n)|BigInt(u[i]);if(u[u.length-1]&128)v-=1n<<BigInt(u.length*8);return num(v);}
  const num=v=>v>=-9007199254740991n&&v<=9007199254740991n?Number(v):String(v);
  // protocol 0 string literals
  function unquote(s){
    if(s.length<2||s[0]!==s[s.length-1]||(s[0]!=="'"&&s[0]!=='"'))bad();
    return s.slice(1,-1).replace(/\\(x[0-9a-fA-F]{2}|[0-7]{1,3}|.)/g,(_,e)=>e[0]==='x'&&e.length===3?String.fromCharCode(parseInt(e.slice(1),16)):/^[0-7]+$/.test(e)?String.fromCharCode(parseInt(e,8)):({n:'\n',r:'\r',t:'\t'})[e]??e);
  }
  const rawUnicode=s=>s.replace(/\\u([0-9a-fA-F]{4})|\\U([0-9a-fA-F]{8})/g,(_,a,b)=>String.fromCodePoint(parseInt(a||b,16)));
  function construct(f,args){
    const n=f instanceof Ref?f.name:'';
    const a=args||[];
    if(/^torch\._utils\._rebuild_(tensor(_v2|_v3)?|qtensor)$/.test(n)&&a[0] instanceof Lit&&Array.isArray(a[2])){
      const dtype=a[6] instanceof Ref?a[6].name.replace(/^torch\./,''):a[0].v.dtype;
      return new Lit({'$tensor':{dtype,shape:a[2]}});
    }
    if(/^torch\._utils\._rebuild_parameter(_with_state)?$/.test(n)&&a.length)return a[0];
    if(n==='torch.Size'&&Array.isArray(a[0]))return a[0].slice();
    if(n==='_codecs.encode'&&typeof a[0]==='string')return new Bytes(latinBytes(a[0]));
    if((n==='builtins.bytearray'||n==='__builtin__.bytearray'||n==='builtins.bytes'||n==='__builtin__.bytes')){if(a[0] instanceof Bytes)return a[0];if(typeof a[0]==='string')return new Bytes(latinBytes(a[0]));if(!a.length)return new Bytes(new Uint8Array(0));}
    if(/^(__builtin__|builtins)\.(set|frozenset|list|tuple)$/.test(n)&&(!a.length||Array.isArray(a[0])))return (a[0]||[]).slice();
    if(n==='collections.OrderedDict'||n==='collections.defaultdict'||n==='__builtin__.dict'||n==='builtins.dict'||n==='collections.Counter'){const d=new Dict();if(n==='collections.Counter'&&a[0] instanceof Dict)d.m=a[0].m.slice();return d;}
    if(n==='collections.deque')return Array.isArray(a[0])?a[0].slice():[];
    if(/^(__builtin__|builtins)\.complex$/.test(n)&&a.length===2)return new Lit({real:a[0],imag:a[1]});
    if(n==='decimal.Decimal'&&typeof a[0]==='string')return a[0];
    if(/^datetime\.(date|datetime|time)$/.test(n)){
      let u=a[0] instanceof Bytes?a[0].u:typeof a[0]==='string'?latinBytes(a[0]):null;
      const p=(x,l=2)=>String(x).padStart(l,'0');
      const clock=o=>{const us=u[o+3]*65536+u[o+4]*256+u[o+5];return p(u[o])+':'+p(u[o+1])+':'+p(u[o+2])+(us?'.'+p(us,6):'');};
      const day=()=>p(u[0]*256+u[1],4)+'-'+p(u[2]&127)+'-'+p(u[3]);
      if(u&&a.length===1){
        if(n==='datetime.date'&&u.length===4)return day();
        if(n==='datetime.datetime'&&u.length===10){u=u.slice();u[4]&=127;return day()+'T'+clock(4);}
        if(n==='datetime.time'&&u.length===6){u=u.slice();u[0]&=127;return clock(0);}
      }
    }
    if(/^numpy(\._?core(\.multiarray)?)?\.dtype$/.test(n)&&typeof a[0]==='string')return new Dtype(a[0]);
    if(/^numpy\._?core\.multiarray\._reconstruct$/.test(n))return new Arr();
    if(/^numpy\._?core\.multiarray\.scalar$/.test(n)&&a[0] instanceof Dtype){
      const v=numbers(a[0],a[1] instanceof Bytes?a[1].u:typeof a[1]==='string'?latinBytes(a[1]):null,1);if(v)return v[0];}
    if(/^numpy\._?core\.numeric\._frombuffer$/.test(n)&&a[0] instanceof Bytes&&a[1] instanceof Dtype){const r=new Arr();fill(r,[1,a[2],a[1],a[3]==='F',a[0]]);return r;}
    if(n==='copyreg._reconstructor'||n==='copy_reg._reconstructor')return new Obj(a[0] instanceof Ref?a[0].name:'object',[]);
    return new Obj(n||(f instanceof Obj?f.cls:'unknown'),a);
  }
  // numeric numpy buffers; null when the element type is not a plain number
  function numbers(dt,u,count){
    const m=/^([biuf])(\d)$/.exec(dt.code);if(!m||!u)return null;
    const k=m[1],w=+m[2];
    const get={b1:'getUint8',i1:'getInt8',i2:'getInt16',i4:'getInt32',i8:'getBigInt64',u1:'getUint8',u2:'getUint16',u4:'getUint32',u8:'getBigUint64',f4:'getFloat32',f8:'getFloat64',f2:'getUint16'}[k+w];
    if(!get||u.length!==count*w)return null;
    const d=new DataView(u.buffer,u.byteOffset,u.byteLength),le=dt.order!=='>',out=new Array(count);
    for(let i=0;i<count;i++){
      let v=d[get](i*w,le);
      if(k==='b')v=!!v;else if(w===8&&k!=='f')v=num(v);
      else if(k==='f'&&w===2){const s=v&32768?-1:1,e=(v>>10)&31,f=v&1023;v=e===31?(f?NaN:s*Infinity):e?s*Math.pow(2,e-15)*(1+f/1024):s*Math.pow(2,-14)*(f/1024);}
      out[i]=v;
    }
    return out;
  }
  function fill(arr,state){
    const [,shape,dt,fortran,raw]=state;
    if(!Array.isArray(shape)||!(dt instanceof Dtype))return;
    const count=shape.reduce((x,y)=>x*y,1);
    if(!(count>=0&&count<=MAXNODES))bad('This array is too large to convert here.');
    let flat=Array.isArray(raw)?raw.slice():numbers(dt,raw instanceof Bytes?raw.u:typeof raw==='string'?latinBytes(raw):null,count);
    if(!flat){arr.data=new Lit({'$ndarray':{dtype:dt.code,shape,note:'element type not decoded'}});return;}
    const strides=new Array(shape.length);
    for(let i=0,s=1;i<shape.length;i++){const d=fortran?i:shape.length-1-i;strides[d]=s;s*=shape[d];}
    let nodes=0;
    const build=(d,off)=>{if(++nodes>MAXNODES)bad('This array is too large to convert here.');if(d===shape.length)return flat[off];const o=[];for(let i=0;i<shape[d];i++)o.push(build(d+1,off+i*strides[d]));return o;};
    arr.data=build(0,0);
  }
  // persist resolves stored-elsewhere references (used for PyTorch); start and end allow reading several pickles in a row
  function load(b,persist,start,end){
    let p=start||0;const stack=[],memo=new Map();let memoN=0,ops=0;
    const d=new DataView(b.buffer,b.byteOffset,b.byteLength);
    const take=n=>{if(n<0||p+n>b.length)bad('This pickle file is cut off.');const s=b.subarray(p,p+n);p+=n;return s;};
    const u1=()=>take(1)[0],u2=()=>{const s=p;take(2);return d.getUint16(s,true);},u4=()=>{const s=p;take(4);return d.getUint32(s,true);},i4=()=>{const s=p;take(4);return d.getInt32(s,true);},u8=()=>{const s=p;take(8);return Number(d.getBigUint64(s,true));};
    const line=()=>{const e=b.indexOf(10,p);if(e<0)bad('This pickle file is cut off.');const s=latin(b.subarray(p,e));p=e+1;return s;};
    const pop=()=>{if(!stack.length)bad();const v=stack.pop();if(v===MARK)bad();return v;};
    const top=()=>{if(!stack.length)bad();return stack[stack.length-1];};
    const toMark=()=>{const i=stack.lastIndexOf(MARK);if(i<0)bad();const r=stack.splice(i+1);stack.pop();return r;};
    const setItems=(t,kv)=>{if(kv.length%2)bad();if(t instanceof Dict)for(let i=0;i<kv.length;i+=2)t.m.push([kv[i],kv[i+1]]);else if(t instanceof Obj){t.entries=t.entries||[];for(let i=0;i<kv.length;i+=2)t.entries.push([kv[i],kv[i+1]]);}else bad();};
    const append=(t,v)=>{if(Array.isArray(t))for(const x of v)t.push(x);else if(t instanceof Obj){t.items=t.items||[];for(const x of v)t.items.push(x);}else bad();};
    for(;;){
      if(++ops>8000000)bad('This pickle file is too complex to convert here.');
      const op=String.fromCharCode(u1());
      switch(op){
        case '\x80':{const v=u1();if(v>5)bad('Pickle protocol '+v+' is not supported.');break;}
        case '.':{const v=pop();if(end)end.at=p;return v;}
        case '\x95':take(8);break;
        case '(':stack.push(MARK);break;
        case '0':stack.pop();break;
        case '1':toMark();break;
        case '2':stack.push(top());break;
        case 'N':stack.push(null);break;
        case '\x88':stack.push(true);break;
        case '\x89':stack.push(false);break;
        case 'I':{const s=line();stack.push(s==='01'?true:s==='00'?false:num(BigInt(s)));break;}
        case 'L':{stack.push(num(BigInt(line().replace(/L$/,''))));break;}
        case 'J':stack.push(i4());break;
        case 'K':stack.push(u1());break;
        case 'M':stack.push(u2());break;
        case '\x8a':stack.push(bigint(take(u1())));break;
        case '\x8b':{const n=u4();if(n>4096)bad('A number in this file is too large.');stack.push(bigint(take(n)));break;}
        case 'F':{const s=line();stack.push(s==='inf'?Infinity:s==='-inf'?-Infinity:Number(s));break;}
        case 'G':{const s=p;take(8);stack.push(d.getFloat64(s,false));break;}
        case 'S':stack.push(unquote(line()));break;
        case 'T':stack.push(latin(take(u4())));break;
        case 'U':stack.push(latin(take(u1())));break;
        case 'B':stack.push(new Bytes(take(u4())));break;
        case 'C':stack.push(new Bytes(take(u1())));break;
        case '\x8e':stack.push(new Bytes(take(u8())));break;
        case '\x96':stack.push(new Bytes(take(u8())));break;
        case '\x98':break;
        case 'V':stack.push(rawUnicode(line()));break;
        case 'X':stack.push(utf8.decode(take(u4())));break;
        case '\x8c':stack.push(utf8.decode(take(u1())));break;
        case '\x8d':stack.push(utf8.decode(take(u8())));break;
        case ']':stack.push([]);break;
        case ')':stack.push([]);break;
        case '}':stack.push(new Dict());break;
        case '\x8f':stack.push([]);break;
        case 'l':stack.push(toMark());break;
        case 't':stack.push(toMark());break;
        case '\x85':stack.push([pop()]);break;
        case '\x86':{const y=pop(),x=pop();stack.push([x,y]);break;}
        case '\x87':{const z=pop(),y=pop(),x=pop();stack.push([x,y,z]);break;}
        case '\x91':stack.push(toMark());break;
        case 'd':{const kv=toMark(),t=new Dict();setItems(t,kv);stack.push(t);break;}
        case 'a':{const v=pop();append(top(),[v]);break;}
        case 'e':{const v=toMark();append(top(),v);break;}
        case '\x90':{const v=toMark();append(top(),v);break;}
        case 's':{const v=pop(),k=pop();setItems(top(),[k,v]);break;}
        case 'u':{const kv=toMark();setItems(top(),kv);break;}
        case 'p':memo.set(+line(),top());break;
        case 'q':memo.set(u1(),top());break;
        case 'r':memo.set(u4(),top());break;
        case '\x94':memo.set(memoN++,top());break;
        case 'g':case 'h':case 'j':{const k=op==='g'?+line():op==='h'?u1():u4();if(!memo.has(k))bad();stack.push(memo.get(k));break;}
        case 'c':{const m=line(),n=line();stack.push(new Ref(m+'.'+n));break;}
        case '\x93':{const n=pop(),m=pop();stack.push(new Ref(m+'.'+n));break;}
        case 'R':{const a=pop(),f=pop();stack.push(construct(f,a));break;}
        case '\x81':{const a=pop(),f=pop();stack.push(new Obj(f instanceof Ref?f.name:'object',a));break;}
        case '\x92':{const k=pop(),a=pop(),f=pop();const o=new Obj(f instanceof Ref?f.name:'object',a);o.entries=k instanceof Dict&&k.m.length?k.m.slice():undefined;stack.push(o);break;}
        case 'i':{const m=line(),n=line();stack.push(construct(new Ref(m+'.'+n),toMark()));break;}
        case 'o':{const v=toMark();stack.push(construct(v.shift(),v));break;}
        case 'b':{const s=pop(),t=top();
          if(t instanceof Arr){if(Array.isArray(s))fill(t,s);}
          else if(t instanceof Dtype){if(Array.isArray(s)&&typeof s[1]==='string')t.order=s[1]==='>'?'>':'<';}
          else if(t instanceof Obj)t.state=s;
          break;}
        case 'Q':if(persist){stack.push(persist(pop()));break;}bad('This pickle refers to data stored outside the file.');break;
        case 'P':bad('This pickle refers to data stored outside the file.');break;
        case '\x82':case '\x83':case '\x84':case '\x97':bad('This pickle refers to data stored outside the file.');break;
        default:bad();
      }
    }
  }
  function toJSON(root){
    let nodes=0,chars=0;const open=new Set();
    const count=n=>{nodes+=1;chars+=n||0;if(nodes>MAXNODES||chars>96*1024*1024)bad('This file expands to more data than can be converted here.');};
    const b64=u=>{count(u.length*4/3);return btoa(latin(u));};
    function go(v,depth){
      count(typeof v==='string'?v.length:0);
      if(v===null||typeof v==='boolean'||typeof v==='string')return v;
      if(typeof v==='number')return Number.isFinite(v)?v:String(v);
      if(v instanceof Lit)return v.v;
      if(v instanceof Bytes)return {'$bytes':b64(v.u)};
      if(v instanceof Ref)return {'$global':v.name};
      if(v instanceof Dtype)return {'$dtype':v.code};
      if(depth>200)bad('This data is nested too deeply to convert.');
      if(open.has(v))return {'$cycle':true};
      open.add(v);let r;
      if(Array.isArray(v))r=v.map(x=>go(x,depth+1));
      else if(v instanceof Arr)r=v.data===null?{'$ndarray':'empty'}:go(v.data,depth+1);
      else if(v instanceof Dict)r=dict(v.m,depth);
      else{
        r={'$class':v.cls};
        if(v.args&&v.args.length)r.args=go(v.args,depth+1);
        if(v.state!==undefined)r.state=go(v.state,depth+1);
        if(v.items)r.items=go(v.items,depth+1);
        if(v.entries)r.entries=dict(v.entries,depth);
      }
      open.delete(v);return r;
    }
    function dict(m,depth){
      const map=new Map();let plain=true;
      for(const [k,val] of m){
        const key=typeof k==='string'?k:(typeof k==='number'||typeof k==='boolean'||k===null)?String(k):null;
        if(key===null||(map.has(key)&&map.get(key)[0]!==k)){plain=false;break;}
        map.set(key,[k,val]);
      }
      if(!plain)return {'$entries':m.map(([k,val])=>[go(k,depth+1),go(val,depth+1)])};
      const o=Object.create(null);for(const [key,[,val]] of map)o[key]=go(val,depth+1);return o;
    }
    return go(root,0);
  }
  const isObj=x=>x&&typeof x==='object'&&!Array.isArray(x);
  function table(j){
    const notTable=()=>bad('This pickle is not a simple table. Convert it to JSON instead.');
    if(Array.isArray(j)&&j.length){
      if(j.every(x=>isObj(x)&&!x.$class&&!x.$bytes)){const h=[...new Set(j.flatMap(x=>Object.keys(x)))];return [h,...j.map(x=>h.map(k=>k in x?x[k]:''))];}
      if(j.every(Array.isArray))return j;
      if(j.every(x=>x===null||typeof x!=='object'))return [['value'],...j.map(x=>[x])];
    }
    if(isObj(j)){
      const k=Object.keys(j),v=Object.values(j);
      if(k.length&&v.every(Array.isArray)&&v.every(x=>x.length===v[0].length))return [k,...v[0].map((_,i)=>v.map(c=>c[i]))];
      if(k.length&&!j.$class&&!j.$entries&&v.every(x=>x===null||typeof x!=='object'))return [['key','value'],...k.map(x=>[x,j[x]])];
    }
    notTable();
  }
  const readAt=(b,persist,start)=>{const end={at:0},v=load(b,persist,start,end);return {value:v,end:end.at};};
  window.PickleData={read:readAt,toJSON,Lit};
  window.ConvertPickle=async function(file,target){
    if(file.size>LIMIT)bad('This pickle file is larger than 32 MB.');
    const b=new Uint8Array(await file.arrayBuffer());
    if(b.length<2)bad();
    const j=toJSON(load(b));
    if(target==='json')return new Blob([JSON.stringify(j,null,2)+'\n'],{type:'application/json'});
    const rows=table(j);
    if(rows.length*Math.max(1,(rows[0]||[]).length)>MAXNODES)bad('This table is too large.');
    const cell=v=>{let s=v===null?'':typeof v==='object'?JSON.stringify(v):String(v);
      if(typeof v==='string'&&/^[=+\-@\t\r]/.test(s))s="'"+s;
      return /[",\r\n]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s;};
    return new Blob([rows.map(r=>r.map(cell).join(',')).join('\r\n')+'\r\n'],{type:'text/csv'});
  };
})();
