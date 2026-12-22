// MATLAB .mat, SAS transport .xpt and Apache Avro files, read on this device
(function(){
  const LIMIT=100*1024*1024,CELLS=3000000;
  const bad=()=>{throw Error('This file is damaged or cut off.');};
  async function inflate(bytes,kind,lenient){
    try{return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream(kind))).arrayBuffer());}
    catch{if(!lenient)bad();}
    const parts=[],reader=new Blob([bytes]).stream().pipeThrough(new DecompressionStream(kind)).getReader();
    try{for(;;){const {done,value}=await reader.read();if(done)break;parts.push(value);}}catch{}
    return new Uint8Array(await new Blob(parts).arrayBuffer());
  }
  const safe=b=>b>9007199254740991n||b<-9007199254740991n?b.toString():Number(b);
  const cell=v=>{if(v===null||v===undefined)return '';const n=typeof v==='number';v=typeof v==='object'?JSON.stringify(v):String(v);if(!n&&/^[=+@\t\r]|^-(?![\d.])/.test(v))v="'"+v;return /[",\r\n]/.test(v)?'"'+v.replace(/"/g,'""')+'"':v;};
  const table=rows=>rows.map(r=>r.map(cell).join(',')).join('\r\n')+'\r\n';
  const json=o=>JSON.stringify(o,(k,v)=>typeof v==='number'&&!isFinite(v)?String(v):v)+'\n';
  const out=(t,type)=>new Blob([t],{type});

  /* ---------- MATLAB level 5 ---------- */
  async function mat(u8){
    const head=new TextDecoder('latin1').decode(u8.subarray(0,128));
    if(head.startsWith('MATLAB 7.3'))throw Error('This is a MATLAB 7.3 (HDF5) file, which is not supported yet. Save it with -v7 to convert it.');
    const mark=head.slice(126,128);
    if(u8.length<128||(mark!=='IM'&&mark!=='MI'))throw Error('This is not a MATLAB 5 to 7 .mat file.');
    const le=mark==='IM';if(u8[le?125:124]===2)throw Error('This is a MATLAB 7.3 (HDF5) file, which is not supported yet. Save it with -v7 to convert it.');let budget=CELLS,inflated=0;
    const view=b=>new DataView(b.buffer,b.byteOffset,b.byteLength);
    function element(b,o){
      if(o+8>b.length)bad();const v=view(b);let type=v.getUint32(o,le),size=v.getUint32(o+4,le),start=o+8,next;
      if(type>>>16){size=type>>>16;type&=0xffff;start=o+4;next=o+8;}
      else next=type===15?start+size:start+size+((8-size%8)%8);
      if(start+size>b.length)bad();
      return {type,data:b.subarray(start,start+size),next};
    }
    function numbers(e){
      const w={1:1,2:1,3:2,4:2,5:4,6:4,7:4,9:8,12:8,13:8}[e.type];if(!w)bad();
      const v=view(e.data),n=e.data.length/w;if((budget-=n)<0)throw Error('This file has more than 3,000,000 values.');
      const get={1:o=>v.getInt8(o),2:o=>v.getUint8(o),3:o=>v.getInt16(o,le),4:o=>v.getUint16(o,le),5:o=>v.getInt32(o,le),6:o=>v.getUint32(o,le),7:o=>v.getFloat32(o,le),9:o=>v.getFloat64(o,le),12:o=>safe(v.getBigInt64(o,le)),13:o=>safe(v.getBigUint64(o,le))}[e.type];
      return Array.from({length:n},(_,i)=>get(i*w));
    }
    // MATLAB stores columns first
    function shape(flat,dims){
      const step=[];let acc=1;for(let i=0;i<dims.length;i++){step[i]=acc;acc*=dims[i];}
      const build=(axis,off)=>axis===dims.length?flat[off]:Array.from({length:dims[axis]},(_,i)=>build(axis+1,off+i*step[axis]));
      return build(0,0);
    }
    function matrix(b,depth){
      if(depth>20)bad();if(!b.length)return {name:'',class:'empty',size:[0,0],value:[]};
      let e=element(b,0);const flags=view(e.data).getUint32(0,le),kind=flags&255,complex=!!(flags&0x800),logical=!!(flags&0x200);
      const read=()=>{e=element(b,e.next);return e;};
      // newer class instances (string, table, datetime) live in a private block only MATLAB can read
      if(kind===17){const name=new TextDecoder().decode(read().data);return {name,class:'object',size:[1,1],value:'(MATLAB object, not readable outside MATLAB)'};}
      if(kind===16){const dims=numbers(read()),name=new TextDecoder().decode(read().data);return {name,class:'struct',size:dims,value:matrix(read().data,depth+1).value};}
      const dims=numbers(read()),name=new TextDecoder().decode(read().data),count=dims.reduce((a,x)=>a*x,1);
      if(count>CELLS&&kind!==5)throw Error('This file has more than 3,000,000 values.');
      if(kind===1){const items=Array.from({length:count},()=>matrix(read().data,depth+1).value);return {name,class:'cell',size:dims,value:shape(items,dims)};}
      if(kind===2||kind===3){
        if(kind===3)read(); // class name
        const len=numbers(read())[0],raw=read().data,fields=[];
        for(let i=0;len&&i<raw.length;i+=len){
          let f=new TextDecoder().decode(raw.subarray(i,i+len)).replace(/\0.*$/s,'');for(let k=1,f0=f;fields.includes(f);k++)f='_'+k+'_'+f0; // keep repeated names
          fields.push(f);}
        const items=Array.from({length:count},()=>Object.fromEntries(fields.map(f=>[f,matrix(read().data,depth+1).value])));
        return {name,class:'struct',size:dims,value:count===1?items[0]:shape(items,dims)};
      }
      if(kind===4){
        const d=read();let chars;
        if(d.type===16)chars=Array.from(new TextDecoder().decode(d.data));
        else if(d.type===17)chars=Array.from(new TextDecoder(le?'utf-16le':'utf-16be').decode(d.data));
        else chars=numbers(d).map(c=>String.fromCharCode(c));
        const rows=dims[0],cols=count/(rows||1),text=Array.from({length:rows},(_,r)=>Array.from({length:cols},(_,c)=>chars[r+c*rows]||'').join(''));
        return {name,class:'char',size:dims,value:rows===1?text[0]:rows?text:''};
      }
      if(kind===5){
        const ir=numbers(read()),jc=numbers(read());let d=read();
        if(logical&&d.type===9&&d.data.length<jc[dims[1]]*8)d={type:2,data:d.data}; // MATLAB tags logical bytes as doubles
        const re=numbers(d),im=complex?numbers(read()):null,entries=[];
        for(let c=0;c<dims[1];c++)for(let k=jc[c];k<jc[c+1];k++)entries.push({row:ir[k]+1,column:c+1,value:im?[re[k],im[k]]:logical?!!re[k]:re[k]});
        return {name,class:'sparse',size:dims,value:entries};
      }
      if(kind<6||kind>15)bad();
      let re=numbers(read());if(re.length!==count)bad();
      if(complex){const im=numbers(read());re=re.map((x,i)=>[x,im[i]]);}else if(logical)re=re.map(Boolean);
      return {name,class:logical?'logical':['double','single','int8','uint8','int16','uint16','int32','uint32','int64','uint64'][kind-6],size:dims,complex,value:shape(re,dims)};
    }
    const vars=[];
    for(let o=128;o+8<=u8.length;){
      const e=element(u8,o);o=e.next;let body=e;
      if(e.type===15){const d=await inflate(e.data,'deflate');if((inflated+=d.length)>3*LIMIT)throw Error('This file is too large to convert here.');body=element(d,0);}
      if(body.type!==14)continue;
      const m=matrix(body.data,0);if(m.name)vars.push(m); // unnamed entries hold MATLAB internals
      if(vars.length>10000)bad();
    }
    if(!vars.length)throw Error('No variables found in this .mat file.');
    return vars;
  }
  function matCsv(v){
    if(v.class==='sparse')return table([['row','column','value'],...v.value.map(x=>[x.row,x.column,x.value])]);
    if(v.class==='char')return table([].concat(v.value).map(x=>[x]));
    if(v.size.length!==2||v.class==='struct'||v.class==='object')return null;
    return table(v.value.map(r=>r.map(x=>v.complex?x[0]+(x[1]<0?'':'+')+x[1]+'j':x)));
  }
  /* ---------- SAS transport (version 5) ---------- */
  function xpt(u8){
    const latin=new TextDecoder('windows-1252'),text=(o,n)=>latin.decode(u8.subarray(o,o+n)).replace(/[ \0]+$/,'');
    if(u8.length%80&&latin.decode(u8.subarray(0,13))==='HEADER RECORD')bad(); // transport files are whole 80-byte records
    const header=(o,name)=>o+80<=u8.length&&latin.decode(u8.subarray(o,o+28))==='HEADER RECORD*******'+name;
    if(!header(0,'LIBRARY '))throw Error(header(0,'LIBV8   ')?'This is a version 8 SAS transport file, which is not supported yet.':'This is not a SAS transport (.xpt) file.');
    const v=new DataView(u8.buffer,u8.byteOffset,u8.byteLength),datasets=[];let o=240,cells=0;
    const ibm=(at,len)=>{
      const first=u8[at];let rest=true;for(let i=1;i<len;i++)if(u8[at+i])rest=false;
      if(rest&&(first===46||first===95||(first>=65&&first<=90)))return null;
      let frac=0;for(let i=1;i<8;i++)frac=frac*256+(i<len?u8[at+i]:0);
      return (first&128?-1:1)*frac*Math.pow(16,(first&127)-64-14);
    };
    const stamp=(x,format)=>{
      if(x===null)return null;const day=Date.UTC(1960,0,1),iso=ms=>{const d=new Date(ms);return isNaN(d)?x:d.toISOString();};
      if(/^(DATETIME|E8601DT)/.test(format))return String(iso(day+x*1000)).slice(0,19).replace('T',' ');
      if(/^(DATE|YYMMDD|MMDDYY|DDMMYY|E8601DA|JULIAN|WEEKDATE|WORDDATE)/.test(format))return String(iso(day+x*86400000)).slice(0,10);
      if(/^(TIME|E8601TM)/.test(format))return (x<0?'-':'')+[Math.floor(Math.abs(x)/3600),Math.floor(Math.abs(x)%3600/60),Math.floor(Math.abs(x)%60)].map(n=>String(n).padStart(2,'0')).join(':');
      return x;
    };
    while(header(o,'MEMBER  ')){
      const size=+text(o+74,4)||140;o+=160; // member header and descriptor header
      const name=text(o+8,8);o+=160;
      if(!header(o,'NAMESTR '))bad();const n=+text(o+54,4);o+=80;if(!n||n>10000)bad();
      const vars=[];
      for(let i=0;i<n;i++){const at=o+i*size;if(at+size>u8.length)bad();
        vars.push({numeric:v.getInt16(at)===1,length:v.getInt16(at+4),name:text(at+8,8),label:text(at+16,40),format:text(at+56,8).toUpperCase(),pos:v.getInt32(at+84)});}
      o+=Math.ceil(n*size/80)*80;
      if(!header(o,'OBS     '))bad();o+=80;
      const width=vars.reduce((a,x)=>a+x.length,0);if(width<1||vars.some(x=>x.length<1||x.pos<0||x.pos+x.length>width||(x.numeric&&x.length>8)))bad();
      let end=o;while(end<u8.length&&!header(end,'MEMBER  '))end+=80;end=Math.min(end,u8.length);
      let count=Math.floor((end-o)/width);
      const blank=r=>{for(let i=o+r*width;i<o+(r+1)*width;i++)if(u8[i]!==32)return false;return true;};
      for(let i=o+count*width;i<end;i++)if(u8[i]!==32)bad(); // a partial row means the file was cut
      while(count&&blank(count-1))count--; // the last 80-byte record is padded with spaces
      if((cells+=count*n)>CELLS)throw Error('This file has more than 3,000,000 values.');
      const rows=Array.from({length:count},(_,r)=>vars.map(x=>{const at=o+r*width+x.pos;return x.numeric?stamp(ibm(at,x.length),x.format):text(at,x.length);}));
      datasets.push({name,variables:vars.map(x=>({name:x.name,label:x.label})),rows});
      o=end;
    }
    if(!datasets.length)bad();
    return datasets;
  }
  /* ---------- Avro object container ---------- */
  function snappy(src){
    let p=0,len=0,shift=0,b;do{b=src[p++];len+=(b&127)*2**shift;shift+=7;}while(b&128&&shift<35);
    if(len>LIMIT)bad();const o8=new Uint8Array(len);let o=0;
    while(p<src.length){const tag=src[p++];let n,back;
      if((tag&3)===0){n=tag>>2;if(n>=60){const k=n-59;n=0;for(let i=0;i<k;i++)n+=src[p++]*2**(8*i);}n++;if(o+n>len||p+n>src.length)bad();o8.set(src.subarray(p,p+n),o);p+=n;o+=n;continue;}
      if((tag&3)===1){n=((tag>>2)&7)+4;back=(tag>>5)*256+src[p++];}else{n=(tag>>2)+1;const k=(tag&3)===2?2:4;back=0;for(let i=0;i<k;i++)back+=src[p++]*2**(8*i);}
      if(!back||back>o||o+n>len)bad();while(n--){o8[o]=o8[o-back];o++;}}
    if(o!==len)bad();return o8;
  }
  function cursor(b){
    const c={b,p:0,
      take(n){if(n<0||c.p+n>b.length)bad();const s=b.subarray(c.p,c.p+n);c.p+=n;return s;},
      long(){let n=0n,shift=0n,x;do{if(c.p>=b.length||shift>63n)bad();x=b[c.p++];n|=BigInt(x&127)<<shift;shift+=7n;}while(x&128);return (n>>1n)^-(n&1n);},
      int(){return Number(c.long());},
      bytes(){return c.take(c.int());},
      str(){return new TextDecoder().decode(c.bytes());},
      blocks(fn){let total=0;for(;;){let n=c.int();if(!n)return;if(n<0){n=-n;c.long();}if((total+=n)>CELLS)bad();while(n--)fn();}}};
    return c;
  }
  async function avro(u8){
    if(!(u8[0]===79&&u8[1]===98&&u8[2]===106&&u8[3]===1))throw Error('This is not an Avro data file.');
    const c=cursor(u8);c.p=4;const meta={};c.blocks(()=>{const k=c.str();meta[k]=c.bytes();});
    const sync=c.take(16),dec=new TextDecoder();let schema;
    try{schema=JSON.parse(dec.decode(meta['avro.schema']));}catch{bad();}
    const codec=meta['avro.codec']?dec.decode(meta['avro.codec']):'null';
    if(!['null','deflate','snappy'].includes(codec))throw Error('This Avro file uses '+codec+' compression, which is not supported yet.');
    const named={};let budget=CELLS;
    const full=(name,space)=>name.includes('.')||!space?name:space+'.'+name;
    function compile(s,space,depth){
      if(depth>60)bad();
      if(Array.isArray(s)){const options=s.map(x=>compile(x,space,depth+1));return c=>{const f=options[c.int()];if(!f)bad();return f(c);};}
      const type=typeof s==='string'?s:s.type,logical=typeof s==='object'?s.logicalType:null;
      const decimal=bytes=>{let n=0n;for(const x of bytes)n=n*256n+BigInt(x);if(bytes.length&&bytes[0]&128)n-=1n<<BigInt(bytes.length*8);const scale=s.scale||0;let t=(n<0n?-n:n).toString().padStart(scale+1,'0');return (n<0n?'-':'')+(scale?t.slice(0,-scale)+'.'+t.slice(-scale):t);};
      const hex=bytes=>[...bytes].map(x=>x.toString(16).padStart(2,'0')).join('');
      const when=(ms,digits)=>{const d=new Date(ms);return isNaN(d)?ms:d.toISOString().slice(0,digits);};
      switch(type){
        case 'null':return ()=>null;
        case 'boolean':return c=>!!c.take(1)[0];
        case 'int':return logical==='date'?c=>when(c.int()*86400000,10):c=>c.int();
        case 'long':return logical==='timestamp-millis'||logical==='local-timestamp-millis'?c=>when(c.int(),23):logical==='timestamp-micros'||logical==='local-timestamp-micros'?c=>{const n=c.long(),ms=Number(n/1000n-(n%1000n<0n?1n:0n)),frac=((n%1000000n)+1000000n)%1000000n;const t=when(ms,19);return typeof t==='string'?t+'.'+String(frac).padStart(6,'0'):safe(n);}:c=>safe(c.long());
        case 'float':return c=>{const b=c.take(4);return new DataView(b.buffer,b.byteOffset).getFloat32(0,true);};
        case 'double':return c=>{const b=c.take(8);return new DataView(b.buffer,b.byteOffset).getFloat64(0,true);};
        case 'bytes':return logical==='decimal'?c=>decimal(c.bytes()):c=>hex(c.bytes());
        case 'string':return c=>c.str();
        case 'record':case 'error':{
          const name=full(s.name,s.namespace||space),ns=name.includes('.')?name.slice(0,name.lastIndexOf('.')):'';let fields;
          const f=c=>{if((budget-=fields.length||1)<0)throw Error('This file has more than 3,000,000 values.');const o={};for(const [k,g] of fields)o[k]=g(c);return o;};
          named[name]=f;fields=s.fields.map(x=>[x.name,compile(x.type,ns,depth+1)]);return f;}
        case 'enum':{const f=c=>{const x=s.symbols[c.int()];if(x===undefined)bad();return x;};named[full(s.name,s.namespace||space)]=f;return f;}
        case 'fixed':{const f=logical==='decimal'?c=>decimal(c.take(s.size)):c=>hex(c.take(s.size));named[full(s.name,s.namespace||space)]=f;return f;}
        case 'array':{const item=compile(s.items,space,depth+1);return c=>{const a=[];c.blocks(()=>{if(--budget<0)bad();a.push(item(c));});return a;};}
        case 'map':{const item=compile(s.values,space,depth+1);return c=>{const o={};c.blocks(()=>{if(--budget<0)bad();const k=c.str();o[k]=item(c);});return o;};}
        default:{if(typeof s==='object'&&typeof type!=='string')return compile(type,space,depth+1);const key=full(type,space),f=named[key]||named[type];if(!f){if(typeof type!=='string')bad();return c=>{const g=named[key]||named[type];if(!g)bad();return g(c);};}return f;}
      }
    }
    const read=compile(schema,'',0),rows=[];let total=0;
    while(c.p<u8.length){
      const n=c.int();let data=c.bytes();
      if(codec==='deflate')data=await inflate(data,'deflate-raw',true);else if(codec==='snappy')data=snappy(data.subarray(0,data.length-4));
      if((total+=data.length)>3*LIMIT||n<0||n>CELLS)throw Error('This file is too large to convert here.');
      const d=cursor(data);for(let i=0;i<n;i++){rows.push(read(d));if(rows.length>CELLS)throw Error('This file is too large to convert here.');}
      if(d.p!==data.length)bad();
      const mark=c.take(16);if(mark.some((x,i)=>x!==sync[i]))bad();
    }
    return {schema,rows};
  }
  window.ConvertData=async function(file,ext,target){
    if(file.size>LIMIT)throw Error('These files are limited to 100 MB.');
    const u8=new Uint8Array(await file.arrayBuffer());
    if(ext==='mat'){
      const vars=await mat(u8);
      if(target==='json')return out(json(Object.fromEntries(vars.map(v=>[v.name,v.value]))),'application/json');
      const zip=new window.JSZip();
      for(const v of vars){const t=matCsv(v);zip.file(v.name+(t===null?'.json':'.csv'),t===null?json(v.value):t);}
      return zip.generateAsync({type:'blob',compression:'DEFLATE'});
    }
    if(ext==='xpt'){
      const d=xpt(u8);
      if(target==='json')return out(json(d.length===1?d[0]:{datasets:d}),'application/json');
      if(d.length>1)throw Error('This file holds '+d.length+' datasets. Choose JSON to get all of them.');
      return out(table([d[0].variables.map(v=>v.name),...d[0].rows]),'text/csv');
    }
    const {schema,rows}=await avro(u8);
    if(target==='json')return out(json(rows),'application/json');
    if(target==='jsonl')return out(rows.map(r=>json(r)).join(''),'application/x-ndjson');
    const record=rows.every(r=>r&&typeof r==='object'&&!Array.isArray(r));
    const cols=record?(schema.fields?schema.fields.map(f=>f.name):[...new Set(rows.flatMap(Object.keys))]):['value'];
    return out(table([cols,...rows.map(r=>record?cols.map(k=>r[k]):[r])]),'text/csv');
  };
})();
