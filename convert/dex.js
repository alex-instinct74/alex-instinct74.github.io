// Android code files (.dex) to a JSON outline or CSV list of classes, fields and methods.
// Runs only on this device. Method bodies are not decompiled and nothing is run.
(function(){
  const bad=m=>{throw Error(m||'This is not a readable Android .dex file.');};
  const PRIM={B:'byte',C:'char',D:'double',F:'float',I:'int',J:'long',S:'short',Z:'boolean',V:'void'};
  const java=d=>{let n=0;while(d[n]==='[')n++;const t=d.slice(n);return (PRIM[t]||(t[0]==='L'?t.slice(1,-1).replace(/\//g,'.'):t))+'[]'.repeat(n);};
  const CLASS=[[1,'public'],[2,'private'],[4,'protected'],[8,'static'],[0x10,'final'],[0x400,'abstract'],[0x1000,'synthetic']];
  const FIELD=[[1,'public'],[2,'private'],[4,'protected'],[8,'static'],[0x10,'final'],[0x40,'volatile'],[0x80,'transient'],[0x1000,'synthetic']];
  const METHOD=[[1,'public'],[2,'private'],[4,'protected'],[8,'static'],[0x10,'final'],[0x20000,'synchronized'],[0x40,'bridge'],[0x80,'varargs'],[0x100,'native'],[0x400,'abstract'],[0x1000,'synthetic']];
  const words=(a,t)=>t.filter(([b])=>a&b).map(([,w])=>w);
  function read(u){
    if(u.length<112||u[0]!==0x64||u[1]!==0x65||u[2]!==0x78||u[3]!==0x0a)bad();
    const d=new DataView(u.buffer,u.byteOffset,u.byteLength);
    const u16=o=>{if(o+2>u.length)bad('This .dex file is cut off.');return d.getUint16(o,true);};
    const u32=o=>{if(o+4>u.length)bad('This .dex file is cut off.');return d.getUint32(o,true);};
    if(u32(40)!==0x12345678)bad('This .dex file uses an unsupported byte order.');
    let p=0;
    const uleb=()=>{let v=0,s=0,b;do{if(p>=u.length||s>28)bad();b=u[p++];v+=(b&127)*Math.pow(2,s);s+=7;}while(b&128);return v;};
    const table=(at,width)=>{const n=u32(at),off=u32(at+4);if(n&&off+n*width>u.length)bad('This .dex file is cut off.');return {n,off};};
    const strings=table(56,4),types=table(64,4),protos=table(72,12),fields=table(80,8),methods=table(88,8),classes=table(96,32);
    const cache=new Map();
    const string=i=>{
      if(i>=strings.n)bad();
      let s=cache.get(i);if(s!==undefined)return s;
      p=u32(strings.off+i*4);uleb();
      // modified UTF-8, ending with a zero byte
      s='';
      while(p<u.length&&u[p]){const a=u[p++];if(a<128)s+=String.fromCharCode(a);else if((a&0xe0)===0xc0)s+=String.fromCharCode((a&31)<<6|u[p++]&63);else s+=String.fromCharCode((a&15)<<12|(u[p++]&63)<<6|u[p++]&63);}
      cache.set(i,s);return s;
    };
    const type=i=>{if(i>=types.n)bad();return java(string(u32(types.off+i*4)));};
    const typeList=off=>{const out=[];if(off){const n=u32(off);if(n>65535)bad();for(let i=0;i<n;i++)out.push(type(u16(off+4+i*2)));}return out;};
    let members=0;
    const out=[];
    for(let c=0;c<classes.n;c++){
      const o=classes.off+c*32,access=u32(o+4),sup=u32(o+8),src=u32(o+16),data=u32(o+24);
      const k={name:type(u32(o)),kind:access&0x2000?'annotation':access&0x200?'interface':access&0x4000?'enum':'class',modifiers:words(access,CLASS).filter(w=>!(access&0x200&&w==='abstract')),
        extends:sup===0xffffffff?undefined:type(sup),implements:typeList(u32(o+12)),source_file:src===0xffffffff?undefined:string(src),fields:[],methods:[]};
      if(data){
        p=data;const counts=[uleb(),uleb(),uleb(),uleb()];
        if((members+=counts[0]+counts[1]+counts[2]+counts[3])>600000)bad('This .dex file has too many members to list here.');
        const items=[];
        for(let g=0;g<4;g++){let idx=0;for(let i=0;i<counts[g];i++){idx+=uleb();const acc=uleb();if(g>1)uleb();items.push([g,idx,acc]);}}
        for(const [g,idx,acc] of items){
          if(g<2){
            if(idx>=fields.n)bad();const f=fields.off+idx*8;
            k.fields.push({name:string(u32(f+4)),type:type(u16(f+2)),modifiers:words(acc,FIELD)});
          }else{
            if(idx>=methods.n)bad();const m=methods.off+idx*8,pr=u16(m+2);if(pr>=protos.n)bad();const q=protos.off+pr*12;
            k.methods.push({name:string(u32(m+4)),returns:type(u32(q+4)),parameters:typeList(u32(q+8)),modifiers:words(acc,METHOD)});
          }
        }
      }
      out.push(k);
    }
    return {dex_version:String.fromCharCode(u[4],u[5],u[6]),class_count:classes.n,method_references:methods.n,field_references:fields.n,classes:out};
  }
  window.ConvertDex=async function(file,target){
    if(file.size>48*1024*1024)bad('This .dex file is too large to inspect in a browser (48 MB limit).');
    const o=read(new Uint8Array(await file.arrayBuffer()));
    if(target==='json')return new Blob([JSON.stringify(o,null,2)+'\n'],{type:'application/json'});
    const cell=s=>{s=String(s);if(/^[=+\-@\t\r]/.test(s))s="'"+s;return /[",\r\n]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s;};
    const rows=['class,member,name,type,parameters,modifiers'];
    for(const c of o.classes){
      rows.push([c.name,c.kind,'',c.extends||'','',c.modifiers.join(' ')].map(cell).join(','));
      for(const f of c.fields)rows.push([c.name,'field',f.name,f.type,'',f.modifiers.join(' ')].map(cell).join(','));
      for(const m of c.methods)rows.push([c.name,'method',m.name,m.returns,m.parameters.join(', '),m.modifiers.join(' ')].map(cell).join(','));
    }
    return new Blob([rows.join('\r\n')+'\r\n'],{type:'text/csv'});
  };
})();
