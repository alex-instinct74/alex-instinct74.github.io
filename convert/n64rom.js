// Nintendo 64 ROM byte order: z64 (big-endian), v64 (byte-swapped) and n64 (little-endian), on device
(function(){
  const fail=m=>{throw Error(m);};
  window.ConvertN64=async function(file,target){
    if(file.size>128*1024*1024)fail('This file is too large to be a Nintendo 64 ROM.');
    const b=new Uint8Array(await file.arrayBuffer());
    // every retail and homebrew ROM starts with the word 80 37 12 40; its order shows the layout
    const head=Array.from(b.subarray(0,4),x=>x.toString(16).padStart(2,'0')).join('');
    const from={'80371240':'z64','37804012':'v64','40123780':'n64'}[head];
    if(!from)fail('This does not start like a Nintendo 64 ROM.');
    if(b.length%4)fail('This ROM is cut off: its size is not a whole number of words.');
    const swap=(order)=>{
      if(order==='v64')for(let i=0;i<b.length;i+=2){const t=b[i];b[i]=b[i+1];b[i+1]=t;}
      if(order==='n64')for(let i=0;i<b.length;i+=4){let t=b[i];b[i]=b[i+3];b[i+3]=t;t=b[i+1];b[i+1]=b[i+2];b[i+2]=t;}
    };
    swap(from);swap(target); // to big-endian, then to the chosen layout (each swap undoes itself)
    return new Blob([b],{type:'application/octet-stream'});
  };
})();
