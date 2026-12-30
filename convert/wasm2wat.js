// WebAssembly modules (.wasm) to readable text (.wat) or a JSON list of imports and exports.
// Runs only on this device. The module is read, never executed. Uses wabt (wabt-lib.js, Apache 2.0).
(function(){
  const bad=m=>{throw Error(m||'This is not a readable WebAssembly module.');};
  const FEATURES={exceptions:true,mutable_globals:true,sat_float_to_int:true,sign_extension:true,simd:true,threads:true,multi_value:true,tail_call:true,bulk_memory:true,reference_types:true,annotations:true,gc:true,memory64:true,extended_const:true,relaxed_simd:true};
  let wabt;
  window.ConvertWasm=async function(file,target){
    if(file.size>8*1024*1024)bad('This module is too large to read in a browser (8 MB limit).');
    const u=new Uint8Array(await file.arrayBuffer());
    if(u.length<8||u[0]!==0||u[1]!==0x61||u[2]!==0x73||u[3]!==0x6d)bad();
    if(u[4]!==1||u[6]!==0)bad(u[6]===1?'This is a WebAssembly component. Only core modules can be read here.':'This WebAssembly version is not supported.');
    if(target==='json'){
      let m;try{m=await WebAssembly.compile(u);}catch(e){bad('This browser could not read the module: '+String(e.message).slice(0,160));}
      const custom=[];let p=8;
      const leb=()=>{let v=0,s=0,b;do{b=u[p++];v+=(b&127)*Math.pow(2,s);s+=7;}while(b&128&&p<u.length);return v;};
      while(p<u.length){const id=u[p++],n=leb(),end=p+n;if(id===0){const len=leb();custom.push({name:new TextDecoder().decode(u.subarray(p,p+len)),bytes:end-p-len});}p=end;}
      return new Blob([JSON.stringify({bytes:u.length,imports:WebAssembly.Module.imports(m).map(x=>({module:x.module,name:x.name,kind:x.kind})),exports:WebAssembly.Module.exports(m).map(x=>({name:x.name,kind:x.kind})),custom_sections:custom},null,2)+'\n'],{type:'application/json'});
    }
    wabt=wabt||await window.WabtModule();
    let m,text;
    try{
      m=wabt.readWasm(u,Object.assign({readDebugNames:true},FEATURES));
      m.applyNames();
      text=m.toText({foldExprs:false,inlineExport:false});
    }catch(e){bad('This module could not be turned into text. It may use a newer WebAssembly feature.');}
    finally{if(m)m.destroy();}
    return new Blob([text],{type:'text/plain'});
  };
})();
