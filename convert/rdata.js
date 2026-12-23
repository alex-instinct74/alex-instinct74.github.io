// R data files (.rds, .rdata, .rda): data frames and other stored values, read on this device
(function(){
  const LIMIT=100*1024*1024, MAXITEMS=3000000;
  const bad=m=>{throw Error(m||'This R data file is damaged or cut off.');};
  const cell=v=>{v=v===null||v===undefined?'':typeof v==='object'?JSON.stringify(v):String(v);if(/^[=+\-@\t\r]/.test(v)&&!/^-?(\d+(\.\d+)?([eE][+-]?\d+)?|Inf)$/.test(v))v="'"+v;return /[",\r\n]/.test(v)?'"'+v.replace(/"/g,'""')+'"':v;};
  function unserialize(u){
    const v=new DataView(u.buffer,u.byteOffset,u.byteLength),refs=[];let p=0,items=0,depth=0,native='utf-8';
    const need=n=>{if(n<0||p+n>u.length)bad();const at=p;p+=n;return at;};
    const int=()=>v.getInt32(need(4));
    const length=()=>{let n=int();if(n===-1)n=int()*4294967296+v.getUint32(need(4));if(n<0||n>u.length-p)bad();if((items+=n)>MAXITEMS*3)bad('This R data file is too large to read here.');return n;};
    function chars(levels,n){
      const bytes=u.subarray(need(n),p);
      return new TextDecoder(levels&8?'utf-8':levels&4?'windows-1252':native).decode(bytes);
    }
    const pairs=()=>{const list=[];for(;;){const x=item();if(x===null)return list;if(!x||x.type!=='pair')bad();list.push(...x.list);return list;}};
    const attributes=()=>Object.fromEntries(pairs().map(e=>[e.tag,e.value]));
    function item(){
      if(++items>MAXITEMS*4||++depth>400)bad('This R data file is too large or too deeply nested to read here.');
      const x=read();depth--;return x;
    }
    function read(){
      const flags=int(),type=flags&255,levels=flags>>>12,hasAttr=flags&512,hasTag=flags&1024;
      if(type===254||type===0)return null;
      if(type===255){let i=flags>>>8;if(!i)i=int();if(i<1||i>refs.length)bad();return refs[i-1];}
      if(type===253||type===242||type===241||type===252||type===251||type===250)return {type:'environment'};
      if(type===1){const name=item();const s={type:'symbol',name:name?.value};refs.push(s);return s;}
      if(type===249||type===248||type===247){int();const n=int();for(let i=0;i<n;i++)item();const s={type:'environment'};refs.push(s);return s;}
      if(type===9){const n=int();return {type:'char',value:n===-1?null:chars(levels,n)};}
      if(type===2){
        // a pairlist is walked in a loop so that long ones do not nest
        const list=[];let f=flags;
        for(;;){
          if(f&512)attributes();
          const tag=f&1024?item():null,value=item();
          list.push({tag:tag?.name??'',value});
          if(list.length>MAXITEMS)bad('This R data file is too large to read here.');
          f=int();
          if((f&255)===254||(f&255)===0)return {type:'pair',list};
          // a pair may end in a plain value instead of another pair
          if((f&255)!==2){p-=4;list.push({tag:'',value:item()});return {type:'pair',list};}
        }
      }
      if(type===238)return altrep();
      if(type===4){const e={type:'environment'};refs.push(e);int();item();item();item();item();return e;}
      if(type===3||type===5||type===6||type===7||type===8||type===17||type===18||type===21||type===22||type===23)bad('This file holds R code or live objects (such as a function or a model), which cannot be turned into a table.');
      let out;
      if(type===10||type===13){const n=length(),a=new Array(n);for(let i=0;i<n;i++){const x=int();a[i]=x===-2147483648?null:type===10?x!==0:x;}out={type:type===10?'logical':'integer',value:a};}
      else if(type===14){const n=length(),a=new Array(n),na=new Set();for(let i=0;i<n;i++){const at=need(8),x=v.getFloat64(at);if(Number.isNaN(x)&&v.getUint32(at+4)===1954){a[i]=null;}else a[i]=x;}out={type:'double',value:a,offset:p-8*n};}
      else if(type===15){const n=length(),a=new Array(n);for(let i=0;i<n;i++){const r=v.getFloat64(need(8)),m=v.getFloat64(need(8));a[i]=Number.isNaN(r)||Number.isNaN(m)?null:r+(m<0||Object.is(m,-0)?'':'+')+m+'i';}out={type:'complex',value:a};}
      else if(type===16){const n=length(),a=new Array(n);for(let i=0;i<n;i++){const x=item();if(x?.type!=='char')bad();a[i]=x.value;}out={type:'character',value:a};}
      else if(type===19||type===20){const n=length(),a=new Array(n);for(let i=0;i<n;i++)a[i]=item();out={type:'list',value:a};}
      else if(type===24){const n=length();out={type:'raw',value:Array.from(u.subarray(need(n),p),x=>x.toString(16).padStart(2,'0'))};}
      else if(type===25)out={type:'S4',value:[]};
      else bad('This R data file uses a value type this page cannot read ('+type+').');
      if(hasAttr)out.attributes=attributes();
      return out;
    }
    // compact forms R uses for sequences and wrapped vectors
    function altrep(){
      const info=item(),state=item(),attr=item();
      const name=info?.list?.[0]?.value?.name;
      let out;
      if(name==='compact_intseq'||name==='compact_realseq'){
        const [n,start,step]=state?.value||[];if(!(n>=0&&n<=MAXITEMS))bad('This R data file is too large to read here.');
        out={type:name==='compact_intseq'?'integer':'double',value:Array.from({length:n},(_,i)=>start+i*step)};
      }else if(/^wrap_/.test(name)){const inner=state?.value?.[0]??state?.list?.[0]?.value;if(!inner)bad();out={...inner};}
      else if(name==='deferred_string'){
        const source=state?.list?.[0]?.value??state?.value?.[0];if(!source)bad();
        out={type:'character',value:source.value.map(x=>x===null?null:String(x)),attributes:source.attributes};
      }else bad('This R data file uses a compact form this page cannot read.');
      if(attr&&attr.type==='pair')out.attributes={...out.attributes,...Object.fromEntries(attr.list.map(e=>[e.tag,e.value]))};
      return out;
    }
    // header: format, versions and, from version 3, the writer's character set
    if(String.fromCharCode(u[0],u[1])!=='X\n')bad('This page reads the standard binary R format only, not the text or native variants.');
    p=2;const version=int();int();int();
    if(version===3){const n=int();const name=new TextDecoder().decode(u.subarray(need(n),p));try{native=new TextDecoder(name).encoding;}catch(e){}}
    else if(version!==2)bad('This R serialization version is not supported.');
    return item();
  }
  const attr=(x,n)=>x?.attributes?.[n];
  const classes=x=>attr(x,'class')?.value||[];
  const pad=(n,w=2)=>String(n).padStart(w,'0');
  function day(d){if(!Number.isFinite(d))return d>0?'Inf':'-Inf';const t=new Date(Math.floor(d)*86400000);return isNaN(t)?String(d):t.toISOString().slice(0,10);}
  function instant(s,zone){if(!Number.isFinite(s))return s>0?'Inf':'-Inf';
    const t=new Date(Math.floor(s)*1000);if(isNaN(t))return String(s);
    const frac=Math.round((s-Math.floor(s))*1e6);
    // times are written in UTC; the zone R would show them in is kept in the JSON column type
    return t.toISOString().slice(0,19)+(frac?'.'+pad(frac,6).replace(/0+$/,''):'')+'Z';
  }
  // the values of one vector as plain JSON-friendly items
  function values(x,buf){
    if(x===null)return [];
    const c=classes(x);
    if(c.includes('factor')){const l=attr(x,'levels').value;return x.value.map(i=>i===null?null:l[i-1]??null);}
    if(c.includes('Date'))return x.value.map(d=>d===null||Number.isNaN(d)?null:day(d));
    if(c.includes('POSIXct'))return x.value.map(s=>s===null||Number.isNaN(s)?null:instant(s));
    if(c.includes('integer64')&&x.offset!==undefined){
      const view=new DataView(buf.buffer,buf.byteOffset+x.offset,8*x.value.length);
      return x.value.map((_,i)=>{const n=view.getBigInt64(8*i);return n===-9223372036854775808n?null:n>=-9007199254740991n&&n<=9007199254740991n?Number(n):String(n);});
    }
    if(x.type==='double')return x.value.map(n=>n===null?null:Number.isFinite(n)?n:Number.isNaN(n)?'NaN':n>0?'Inf':'-Inf');
    if(x.type==='list')return x.value.map(e=>plain(e,buf));
    if(x.value)return x.value;
    bad('This file holds an R object that cannot be turned into a table.');
  }
  function plain(x,buf){
    if(x===null)return null;
    if(classes(x).includes('data.frame')){const t=frame(x,buf);return t.rows.map(r=>Object.fromEntries(t.names.map((n,i)=>[n,r[i]])));}
    if(x.type==='S4')return Object.fromEntries(Object.entries(x.attributes||{}).filter(([k])=>k!=='class').map(([k,v])=>[k,plain(v,buf)]));
    if(x.type==='symbol')return x.name;
    if(x.type==='pair')return Object.fromEntries(x.list.map((e,i)=>[e.tag||String(i+1),plain(e.value,buf)]));
    if(x.type==='environment')return null;
    const v=values(x,buf),dim=attr(x,'dim')?.value,names=attr(x,'names')?.value;
    if(dim)return {dim,dimnames:attr(x,'dimnames')?plain(attr(x,'dimnames'),buf):null,values:v};
    if(names)return Object.fromEntries(v.map((e,i)=>[names[i]||String(i+1),e]));
    return v.length===1&&x.type!=='list'?v[0]:v;
  }
  function frame(x,buf){
    const names=(attr(x,'names')?.value||[]).slice(),cols=x.value.map(c=>classes(c).includes('data.frame')?plain(c,buf):values(c,buf));
    const rn=attr(x,'row.names');let n,labels=null;
    // compact row names are stored as c(NA, -n)
    if(rn&&rn.type==='integer'&&rn.value.length===2&&rn.value[0]===null)n=Math.abs(rn.value[1]);
    else{n=rn?.value.length??cols[0]?.length??0;if(rn&&rn.type==='character')labels=rn.value;}
    if(cols.some(c=>c.length!==n))bad('This data frame has a column of a shape this page cannot put in a table.');
    if(labels){names.unshift('row_names');cols.unshift(labels);}
    if(n*cols.length>MAXITEMS)bad('This table is too large to write here.');
    return {names,rows:Array.from({length:n},(_,i)=>cols.map(c=>c[i]))};
  }
  function table(x,buf){
    if(classes(x).includes('data.frame'))return frame(x,buf);
    const dim=attr(x,'dim')?.value;
    if(dim&&dim.length===2){
      const [r,c]=dim,v=values(x,buf),dn=attr(x,'dimnames')?.value||[];
      const rn=dn[0]?values(dn[0],buf):null,cn=dn[1]?values(dn[1],buf):Array.from({length:c},(_,i)=>'V'+(i+1));
      return {names:[...(rn?['row_names']:[]),...cn],rows:Array.from({length:r},(_,i)=>[...(rn?[rn[i]]:[]),...Array.from({length:c},(_,j)=>v[j*r+i])])};
    }
    if(x&&['logical','integer','double','character','complex'].includes(x.type)&&!dim){
      const v=values(x,buf),n=attr(x,'names')?.value;
      return {names:n?['name','value']:['value'],rows:v.map((e,i)=>n?[n[i],e]:[e])};
    }
    return null;
  }
  async function inflate(b){
    if(b[0]===0x1f&&b[1]===0x8b){
      const parts=[];let size=0;
      try{const r=new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip')).getReader();
        for(;;){const {done,value}=await r.read();if(done)break;if((size+=value.length)>LIMIT)bad('This R data file is too large to read here.');parts.push(value);}}
      catch(e){if(/too large/.test(e.message))throw e;bad();}
      return new Uint8Array(await new Blob(parts).arrayBuffer());
    }
    if((b[0]===0x42&&b[1]===0x5a)||(b[0]===0xfd&&b[1]===0x37))bad('This file uses bzip2 or xz compression. Re-save it in R with the default (gzip) compression.');
    return b;
  }
  window.ConvertR=async function(file,target){
    if(file.size>LIMIT)bad('This R data file is too large to read here.');
    let b=await inflate(new Uint8Array(await file.arrayBuffer()));
    // saved workspaces start with their own tag and hold named objects
    const workspace=/^RD[XAB][23]\n$/.test(String.fromCharCode(...b.subarray(0,5)));
    if(workspace){if(b[2]!==0x58)bad('This page reads the standard binary R format only, not the text or native variants.');b=b.subarray(5);}
    const top=unserialize(b);
    const objects=workspace?(top?.type==='pair'?top.list.map(e=>[e.tag,e.value]):bad()):[['value',top]];
    if(target==='json'){
      const out=workspace?Object.fromEntries(objects.map(([n,x])=>[n,plain(x,b)])):plain(top,b);
      return new Blob([JSON.stringify(out,null,1)],{type:'application/json'});
    }
    const frames=objects.filter(([,x])=>classes(x).includes('data.frame'));
    const pick=frames.length===1?frames[0]:objects.length===1?objects[0]:null;
    const t=pick&&table(pick[1],b);
    if(!t)bad(frames.length>1||objects.length>1?'This file holds several objects, so one CSV cannot carry them. Choose JSON.':'This file does not hold a single table. Choose JSON.');
    return new Blob([[t.names,...t.rows].map(r=>r.map(cell).join(',')).join('\r\n')+'\r\n'],{type:'text/csv'});
  };
})();
