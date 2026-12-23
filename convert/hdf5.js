// HDF5 files (.h5, .hdf5, .he5): groups, attributes and datasets, read on this device
(function(){
  const LIMIT=100*1024*1024, MAXCELLS=2000000, MAXNODES=20000;
  const bad=m=>{throw Error(m);};
  const cell=v=>{v=v===null||v===undefined?'':typeof v==='object'?JSON.stringify(v):String(v);if(/^[=+\-@\t\r]/.test(v)&&!/^-?(\d+(\.\d+)?([eE][+-]?\d+)?|Infinity)$/.test(v))v="'"+v;return /[",\r\n]/.test(v)?'"'+v.replace(/"/g,'""')+'"':v;};
  function clean(v){
    if(typeof v==='bigint')return v>=BigInt(Number.MIN_SAFE_INTEGER)&&v<=BigInt(Number.MAX_SAFE_INTEGER)?Number(v):String(v);
    if(typeof v==='number')return Number.isFinite(v)?v:String(v);
    if(ArrayBuffer.isView(v)||Array.isArray(v))return Array.from(v,clean);
    return v===undefined?null:v;
  }
  const count=shape=>shape.reduce((a,b)=>a*Number(b),1);
  function typeName(d){const t=d.dtype;return typeof t==='string'?t:'compound';}
  // values nested to match the dataset's shape
  function read(d){
    const v=d.value;
    if(v===null||v===undefined)bad('This dataset could not be decoded.');
    if(!d.shape.length)return clean(v);
    const flat=Array.from(v,clean);
    let out=flat;
    for(let k=d.shape.length-1;k>0;k--){const w=Number(d.shape[k]),next=[];for(let i=0;i<out.length;i+=w)next.push(out.slice(i,i+w));out=next;}
    return out;
  }
  function attributes(node){
    const out={};
    for(const [name,a] of Object.entries(node.attrs)){
      try{out[name]=clean(a.value);}catch(e){out[name]=null;}
    }
    return out;
  }
  function walk(group,path,state){
    const node={type:'group',attributes:attributes(group),members:{}};
    for(const name of group.keys()){
      if(++state.nodes>MAXNODES)bad('This file holds too many objects to list here.');
      const full=path+'/'+name,item=group.get(name);
      if(!item){node.members[name]={type:'link',note:'could not be opened'};continue;}
      if(item.type==='Group'){
        if(full.split('/').length>40)bad('This file is nested too deeply to read here.');
        node.members[name]=walk(item,full,state);
      }else if(item.type==='Dataset'){
        const shape=(item.shape||[]).map(Number),d={type:'dataset',shape,dtype:typeName(item),attributes:attributes(item)};
        const members=item.metadata.compound_type?.members?.map(m=>m.name);
        if(members)d.columns=members;
        const n=item.shape===null?0:count(shape);
        if(item.shape===null)d.value=null;
        else if(n===0)d.value=[];
        else if((state.cells+=n*(members?members.length:1))>MAXCELLS)d.note='values left out: too large';
        // an unsupported filter would hand back still-compressed bytes, so only the built-in ones are read
        else if(item.filters.some(f=>![1,2,3,5,6].includes(Number(f.id))))d.note='values left out: compressed with a filter this page cannot decode';
        else{try{d.value=read(item);}catch(e){d.note='values could not be decoded (unsupported type or compression filter)';}}
        node.members[name]=d;
        if(d.value!==undefined&&d.value!==null&&shape.length<=2)state.tables.push({path:full.slice(1),d});
        else state.skipped.push(full.slice(1));
      }else node.members[name]={type:item.type,...(item.target?{target:item.target}:{}),...(item.filename?{file:item.filename,path:item.obj_path}:{})};
    }
    return node;
  }
  function csvText({d}){
    const rows=d.shape.length===0?[[d.value]]:d.columns&&d.shape.length===1?d.value:d.shape.length===1?d.value.map(v=>[v]):d.value;
    const width=d.columns?d.columns.length:d.shape.length===2?d.shape[1]:1;
    const head=d.columns&&d.shape.length<2?d.columns:d.shape.length===2?Array.from({length:width},(_,i)=>'V'+(i+1)):['value'];
    const body=d.columns&&d.shape.length===0?[d.value]:rows;
    return [head,...body].map(r=>r.map(cell).join(',')).join('\r\n')+'\r\n';
  }
  // NetCDF classic (CDF-1, 64-bit offset and CDF-5), which is not HDF5
  function netcdf(b){
    const v=new DataView(b.buffer,b.byteOffset,b.byteLength),version=b[3],td=new TextDecoder();let p=4;
    const damaged=()=>bad('This NetCDF file is damaged or cut off.');
    const need=n=>{if(!(n>=0)||p+n>b.length)damaged();const at=p;p+=n;return at;};
    const u32=()=>v.getUint32(need(4));
    const size=()=>version===5?Number(v.getBigUint64(need(8))):u32();
    const pad=n=>(4-n%4)%4;
    const name=()=>{const n=size(),at=need(n);need(pad(n));return td.decode(b.subarray(at,at+n));};
    const TYPES={1:['int8',1,at=>v.getInt8(at)],2:['char',1],3:['int16',2,at=>v.getInt16(at)],4:['int32',4,at=>v.getInt32(at)],5:['float32',4,at=>v.getFloat32(at)],6:['float64',8,at=>v.getFloat64(at)],7:['uint8',1,at=>v.getUint8(at)],8:['uint16',2,at=>v.getUint16(at)],9:['uint32',4,at=>v.getUint32(at)],10:['int64',8,at=>v.getBigInt64(at)],11:['uint64',8,at=>v.getBigUint64(at)]};
    const list=(tag,each)=>{const t=u32(),n=size();if(t===0&&n===0)return [];if(t!==tag||n>100000)damaged();return Array.from({length:n},each);};
    const text=(at,n)=>td.decode(b.subarray(at,at+n)).replace(/\0+$/,'');
    const attrs=()=>Object.fromEntries(list(12,()=>{
      const k=name(),t=TYPES[u32()],n=size();if(!t)damaged();
      const at=need(n*t[1]);need(pad(n*t[1]));
      if(t[0]==='char')return [k,text(at,n)];
      const out=Array.from({length:n},(_,i)=>clean(t[2](at+i*t[1])));return [k,n===1?out[0]:out];
    }));
    const records=size();
    const dims=list(10,()=>({name:name(),length:size()})),global=attrs();
    const vars=list(11,()=>{
      const k=name(),ids=Array.from({length:size()},()=>size()),a=attrs(),type=TYPES[u32()];
      const vsize=size(),begin=version===1?u32():Number(v.getBigUint64(need(8)));
      if(!type||ids.some(i=>!dims[i]))damaged();
      return {name:k,ids,attributes:a,type,vsize,begin,record:ids.length>0&&dims[ids[0]].length===0};
    });
    if(records===0xffffffff)bad('This NetCDF file was never finished being written.');
    const rec=vars.filter(x=>x.record);
    // a lone record variable is packed without padding
    const stride=rec.length===1?rec[0].ids.slice(1).reduce((n,i)=>n*dims[i].length,rec[0].type[1]):rec.reduce((n,x)=>n+x.vsize,0);
    const state={nodes:0,cells:0,tables:[],skipped:[]},variables={};
    for(const x of vars){
      const shape=x.ids.map((i,k)=>k===0&&x.record?records:dims[i].length);
      const d={type:'dataset',shape,dimensions:x.ids.map(i=>dims[i].name),dtype:x.type[0],attributes:x.attributes};
      variables[x.name]=d;
      const n=count(shape);
      if(n===0){d.value=[];}
      else if((state.cells+=n)>MAXCELLS){d.note='values left out: too large';}
      else{
        const per=x.record?n/records:n,flat=new Array(n);
        for(let r=0,i=0;r<(x.record?records:1);r++){
          let at=x.begin+r*stride;if(at+per*x.type[1]>b.length)damaged();
          for(let k=0;k<per;k++,i++,at+=x.type[1])flat[i]=x.type[0]==='char'?b[at]:clean(x.type[2](at));
        }
        if(x.type[0]==='char'){
          // the last dimension of a character variable is the string length
          const w=shape.length?shape[shape.length-1]:1,strings=[];
          for(let i=0;i<n;i+=w)strings.push(td.decode(Uint8Array.from(flat.slice(i,i+w))).replace(/\0+$/,''));
          d.stringLength=w;d.shape=shape.slice(0,-1);
          d.value=nest(strings,d.shape);
        }else d.value=nest(flat,shape);
      }
      if(d.value!==undefined&&d.shape.length<=2)state.tables.push({path:x.name,d});else state.skipped.push(x.name);
    }
    const tree={type:'group',format:'NetCDF '+(version===1?'classic':version===2?'64-bit offset':'CDF-5'),dimensions:Object.fromEntries(dims.map(d=>[d.name,d.length||records])),attributes:global,members:variables};
    return {tree,state};
  }
  function nest(flat,shape){
    if(!shape.length)return flat[0];
    let out=flat;
    for(let k=shape.length-1;k>0;k--){const w=shape[k],next=[];for(let i=0;i<out.length;i+=w)next.push(out.slice(i,i+w));out=next;}
    return out;
  }
  window.ConvertHdf5=async function(file,target,h5){
    if(file.size>LIMIT)bad('This file is too large to read here (100 MB at most).');
    const bytes=new Uint8Array(await file.arrayBuffer());
    const classic=bytes[0]===67&&bytes[1]===68&&bytes[2]===70&&[1,2,5].includes(bytes[3]);
    let name=null,FS=null,f=null;
    try{
      let tree,state;
      if(classic)({tree,state}=netcdf(bytes));
      else{
        ({FS}=await h5.ready);
        name='in-'+Math.random().toString(36).slice(2)+'.h5';
        FS.writeFile(name,bytes);
        state={nodes:0,cells:0,tables:[],skipped:[]};
        try{f=new h5.File(name,'r');if(!(f.file_id>0n))throw Error('open');tree=walk(f,'',state);}
        catch(e){bad(/too /.test(e.message)?e.message:'This is not a readable HDF5 or NetCDF file, or it is damaged. (CNC programs also use .nc; those are not read here.)');}
      }
      if(target==='json')return new Blob([JSON.stringify(tree,null,1)],{type:'application/json'});
      if(!state.tables.length)bad('There is no one- or two-dimensional dataset to make a table from. Choose JSON.');
      if(target==='csv'){
        if(state.tables.length>1||state.skipped.length)bad('This file holds more than one dataset. Choose ZIP for one CSV per dataset.');
        return new Blob([csvText(state.tables[0])],{type:'text/csv'});
      }
      const zip=new window.JSZip(),used=new Set();
      for(const t of state.tables){
        const base=t.path.split('/').map(p=>p.replace(/[^\w.\- ]+/g,'_').replace(/^\.+/,'_')||'_').join('/');
        let n=base+'.csv';for(let i=2;used.has(n.toLowerCase());i++)n=base+'_'+i+'.csv';
        used.add(n.toLowerCase());zip.file(n,csvText(t));
      }
      if(state.skipped.length)zip.file('NOT-INCLUDED.txt','These datasets have three or more dimensions, or could not be decoded:\n'+state.skipped.join('\n')+'\n');
      return zip.generateAsync({type:'blob',compression:'DEFLATE'});
    }finally{
      try{f&&f.close();}catch(e){}
      if(name)try{FS.unlink(name);}catch(e){}
    }
  };
})();
