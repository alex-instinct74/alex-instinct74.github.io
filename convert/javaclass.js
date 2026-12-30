// Compiled Java classes (.class) to their declarations: a .txt listing in javap's style, or JSON.
// Runs only on this device. Method bodies are not decompiled and nothing is run.
(function(){
  const bad=m=>{throw Error(m||'This is not a readable Java class file.');};
  const PRIM={B:'byte',C:'char',D:'double',F:'float',I:'int',J:'long',S:'short',Z:'boolean',V:'void'};
  const dotted=s=>s.replace(/\//g,'.');
  // modified UTF-8, as class files store text
  function mutf8(u){
    let s='';
    for(let i=0;i<u.length;){
      const a=u[i++];
      if(a<128)s+=String.fromCharCode(a);
      else if((a&0xe0)===0xc0)s+=String.fromCharCode((a&31)<<6|u[i++]&63);
      else s+=String.fromCharCode((a&15)<<12|(u[i++]&63)<<6|u[i++]&63);
    }
    return s;
  }
  // reads descriptors and generic signatures
  function types(s){
    let p=0,depth=0;
    const need=c=>{if(s[p++]!==c)bad();};
    function type(){
      if(++depth>60||p>=s.length)bad();
      const c=s[p++];let out;
      if(PRIM[c])out=PRIM[c];
      else if(c==='[')out=type()+'[]';
      else if(c==='T'){const e=s.indexOf(';',p);if(e<0)bad();out=s.slice(p,e);p=e+1;}
      else if(c==='L'){
        out='';
        for(;;){
          const m=/[^<;.]*/y;m.lastIndex=p;out+=dotted(m.exec(s)[0]);p=m.lastIndex;
          if(s[p]==='<'){p++;const args=[];while(s[p]!=='>'){if(s[p]==='*'){p++;args.push('?');}else if(s[p]==='+'){p++;args.push('? extends '+type());}else if(s[p]==='-'){p++;args.push('? super '+type());}else args.push(type());}p++;out+='<'+args.join(', ')+'>';}
          if(s[p]==='.'){p++;out+='.';continue;}
          need(';');break;
        }
      }else bad();
      depth--;return out;
    }
    function formals(){
      if(s[p]!=='<')return '';
      p++;const out=[];
      while(s[p]!=='>'){
        const e=s.indexOf(':',p);if(e<0)bad();const name=s.slice(p,e);p=e;
        const bounds=[];
        while(s[p]===':'){p++;if(s[p]!==':'&&s[p]!=='>')bounds.push(type());}
        if(bounds.length===1&&bounds[0]==='java.lang.Object')bounds.pop();
        out.push(name+(bounds.length?' extends '+bounds.join(' & '):''));
      }
      p++;return '<'+out.join(', ')+'>';
    }
    return {
      one:type,
      method(){const generics=formals();need('(');const params=[];while(s[p]!==')')params.push(type());p++;const result=type(),throws=[];while(s[p]==='^'){p++;throws.push(type());}return {generics,params,result,throws};},
      clazz(){const generics=formals(),parent=type(),interfaces=[];while(p<s.length)interfaces.push(type());return {generics,parent,interfaces};}
    };
  }
  function read(u){
    const d=new DataView(u.buffer,u.byteOffset,u.byteLength);let p=0;
    const need=n=>{if(p+n>u.length)bad('This class file is cut off.');p+=n;return p-n;};
    const u1=()=>d.getUint8(need(1)),u2=()=>d.getUint16(need(2)),u4=()=>d.getUint32(need(4));
    if(u.length<24||u4()!==0xcafebabe)bad();
    const minor=u2(),major=u2();
    if(major<45||major>100)bad('This is not a Java class file (Apple universal binaries share its first bytes).');
    const pool=[null],count=u2();
    for(let i=1;i<count;i++){
      const tag=u1();let v;
      if(tag===1){const n=u2(),o=need(n);v=mutf8(u.subarray(o,o+n));}
      else if(tag===3)v=d.getInt32(need(4));
      else if(tag===4)v=d.getFloat32(need(4));
      else if(tag===5)v=d.getBigInt64(need(8));
      else if(tag===6)v=d.getFloat64(need(8));
      else if([7,8,16,19,20].includes(tag))v={ref:u2()};
      else if([9,10,11,12,17,18].includes(tag))need(4);
      else if(tag===15)need(3);
      else bad();
      pool[i]=v;
      if(tag===5||tag===6)pool[++i]=null;
    }
    const utf=i=>typeof pool[i]==='string'?pool[i]:bad();
    const cls=i=>dotted(utf(pool[i]&&pool[i].ref));
    const attributes=()=>{const out=new Map(),n=u2();for(let i=0;i<n;i++){const name=utf(u2()),len=u4(),o=need(len);out.set(name,{o,len});}return out;};
    const sig=a=>a.has('Signature')?utf(d.getUint16(a.get('Signature').o)):null;
    const list=a=>{const out=[];if(a){const n=d.getUint16(a.o);for(let i=0;i<n;i++)out.push(cls(d.getUint16(a.o+2+i*2)));}return out;};
    const flags=u2(),name=cls(u2()),superIndex=u2(),parent=superIndex?cls(superIndex):null;
    const interfaces=[];for(let i=0,n=u2();i<n;i++)interfaces.push(cls(u2()));
    const members=()=>{const out=[];for(let i=0,n=u2();i<n;i++){const access=u2(),mname=utf(u2()),desc=utf(u2());out.push({access,name:mname,desc,attrs:attributes()});}return out;};
    const fields=members(),methods=members(),attrs=attributes();
    return {minor,major,flags,name,parent,interfaces,fields,methods,attrs,pool,utf,sig,list,d};
  }
  const words=(access,table)=>table.filter(([bit])=>access&bit).map(([,w])=>w);
  const VIS=[[1,'public'],[4,'protected'],[2,'private']];
  // writes numbers the way Java does (1.0E300, shortest form that keeps the value)
  function number(v,single){
    if(!Number.isFinite(v))return String(v);
    if(single)for(let n=1;n<10;n++){const x=+v.toPrecision(n);if(Math.fround(x)===v){v=x;break;}}
    const a=Math.abs(v);
    if(a===0||(a>=1e-3&&a<1e7)){const s=String(v);return s.includes('.')?s:s+'.0';}
    const [m,e]=v.toExponential().split('e');
    return (m.includes('.')?m:m+'.0')+'E'+e.replace('+','');
  }
  function literal(v,type){
    if(typeof v==='bigint')return v+'l';
    if(v&&v.ref!==undefined)return null;
    if(type==='boolean')return v?'true':'false';
    if(type==='char')return "'"+(v<32||v===127||(v>=0xd800&&v<=0xdfff)?'\\u'+v.toString(16).padStart(4,'0'):String.fromCharCode(v))+"'";
    if(type==='float'||type==='double'){const s=number(v,type==='float');return s+(type==='float'?'f':'d');}
    return String(v);
  }
  function describe(c){
    const isInterface=!!(c.flags&0x200);
    const s=c.sig(c.attrs),g=s?types(s).clazz():null;
    const out={name:c.name,kind:c.flags&0x2000?'annotation':isInterface?'interface':c.flags&0x4000?'enum':c.attrs.has('Record')?'record':c.flags&0x8000?'module':'class',
      java_version:c.major>=49?String(c.major-44):'1.'+(c.major-44),class_file_version:c.major+'.'+c.minor,
      source_file:c.attrs.has('SourceFile')?c.utf(c.d.getUint16(c.attrs.get('SourceFile').o)):undefined,
      modifiers:words(c.flags,[[1,'public'],[0x400,'abstract'],[0x10,'final']]).filter(w=>!(isInterface&&w==='abstract')),
      type_parameters:g&&g.generics||undefined,extends:g?g.parent:c.parent||undefined,implements:g?g.interfaces:c.interfaces,
      permitted_subclasses:c.attrs.has('PermittedSubclasses')?c.list(c.attrs.get('PermittedSubclasses')):undefined};
    out.fields=c.fields.map(f=>{
      const fs=c.sig(f.attrs),type=types(fs||f.desc).one();
      const m={name:f.name,type,modifiers:words(f.access,VIS.concat([[8,'static'],[0x10,'final'],[0x40,'volatile'],[0x80,'transient']]))};
      const cv=f.attrs.get('ConstantValue');
      if(cv&&f.access&8){let v=c.pool[c.d.getUint16(cv.o)];if(v&&v.ref!==undefined)m.value=JSON.stringify(c.utf(v.ref));else m.value=literal(v,type);}
      if(f.access&0x1000)m.synthetic=true;if(f.attrs.has('Deprecated'))m.deprecated=true;
      return m;
    });
    out.methods=c.methods.map(f=>{
      const fs=c.sig(f.attrs),plain=types(f.desc).method();let t=plain;
      if(fs)t=types(fs).method();
      // compiler-added parameters are missing from the generic form
      const params=t.params.slice();
      const thrown=t.throws.length?t.throws:c.list(f.attrs.get('Exceptions'));
      if(f.access&0x80&&params.length)params[params.length-1]=params[params.length-1].replace(/\[\]$/,'...');
      const mods=words(f.access,VIS.concat([[0x400,'abstract'],[8,'static'],[0x10,'final'],[0x20,'synchronized'],[0x100,'native']]));
      if(isInterface&&!(f.access&(0x400|8|2)))mods.splice(mods[0]==='public'?1:0,0,'default');
      const m={name:f.name,modifiers:mods,type_parameters:t.generics||undefined,parameters:params,returns:f.name==='<init>'||f.name==='<clinit>'?undefined:t.result,throws:thrown.length?thrown:undefined};
      if(f.access&0x1000)m.synthetic=true;if(f.attrs.has('Deprecated'))m.deprecated=true;
      return m;
    });
    return out;
  }
  function listing(o){
    const lines=[];
    if(o.source_file)lines.push('Compiled from "'+o.source_file+'"');
    const isInterface=o.kind==='interface'||o.kind==='annotation';
    let head=o.modifiers.concat(isInterface?'interface':o.kind==='module'?'module':'class',o.name+(o.type_parameters||'')).join(' ');
    if(isInterface){if(o.implements.length)head+=' extends '+o.implements.join(', ');}
    else{if(o.extends&&o.extends!=='java.lang.Object')head+=' extends '+o.extends;if(o.implements.length)head+=' implements '+o.implements.join(', ');}
    lines.push(head+' {');
    for(const f of o.fields)lines.push('  '+f.modifiers.concat(f.type,f.name).join(' ')+(f.value!==undefined&&f.value!==null?' = '+f.value:'')+';');
    for(const m of o.methods){
      if(m.name==='<clinit>'){lines.push('  static {};');continue;}
      const parts=m.modifiers.slice();if(m.type_parameters)parts.push(m.type_parameters);
      if(m.name!=='<init>')parts.push(m.returns);
      parts.push((m.name==='<init>'?o.name:m.name)+'('+m.parameters.join(', ')+')');
      lines.push('  '+parts.join(' ')+(m.throws?' throws '+m.throws.join(', '):'')+';');
    }
    lines.push('}');
    return lines.join('\n')+'\n';
  }
  window.ConvertJavaClass=async function(file,target){
    if(file.size>8*1024*1024)bad('This class file is too large (8 MB limit).');
    const o=describe(read(new Uint8Array(await file.arrayBuffer())));
    return target==='json'?new Blob([JSON.stringify(o,null,2)+'\n'],{type:'application/json'}):new Blob([listing(o)],{type:'text/plain'});
  };
})();
