// Microsoft Works word processor (.wps) body text: Works 3/4 (MN0 stream) and Works 2000 to 9 (CONTENTS stream)
(function(){
  const bad=m=>{throw Error(m);};
  const le32=(b,o)=>(b[o]|b[o+1]<<8|b[o+2]<<16|b[o+3]<<24)>>>0;
  const clean=t=>t.replace(/\r\n?/g,'\n').replace(/\f/g,'\n').replace(/[\x00-\x08\x0b\x0e-\x1f\ufffc\ufeff]/g,'');
  function extract(b,CFB){
    if(!(b[0]===0xd0&&b[1]===0xcf&&b[2]===0x11&&b[3]===0xe0))bad('This is not a Microsoft Works 3 or later document.');
    let box;try{box=CFB.read(b,{type:'array'});}catch(e){bad('This document is damaged.');}
    const stream=n=>{const i=box.FullPaths.findIndex(p=>p.replace(/^[^\/]*\//,'')===n);return i>=0&&box.FileIndex[i].content?Uint8Array.from(box.FileIndex[i].content):null;};
    let d=stream('MN0'),text;
    if(d){
      const start=le32(d,0x22),end=le32(d,0x26);
      if(start!==0x100&&(start<0x100||start>0x200)||end<start||end>d.length)bad('This Works document is damaged or uses a layout this page cannot read.');
      text=new TextDecoder('windows-1252').decode(d.subarray(start,end));
    }else if((d=stream('CONTENTS'))){
      if(!/^CHNK(WKS|INK)/.test(String.fromCharCode(...d.subarray(0,7))))bad('This is not a Works word processor document.');
      // index entries: size 24, name, two ids, name again, offset, length
      const parts=[];
      for(let p=8;p+24<=Math.min(d.length,8192);p++){
        if(d[p]!==24||d[p+1]!==0||String.fromCharCode(d[p+2],d[p+3],d[p+4],d[p+5])!=='TEXT')continue;
        const off=le32(d,p+16),len=le32(d,p+20);
        if(off+len>d.length)bad('This Works document is damaged.');
        parts.push(new TextDecoder('utf-16le').decode(d.subarray(off,off+len)));p+=23;
      }
      text=parts.join('');
    }else if(stream('WordDocument'))bad('This .wps file was made by WPS Office and is really a Word document. Rename it to .doc and drop it in again.');
    else bad('This is not a Works word processor document.');
    text=clean(text);
    if(!text.trim())bad('No text was found in this document.');
    return text;
  }
  window.ConvertWorks=async(file,CFB)=>{
    if(file.size>50<<20)bad('Works files are limited to 50 MB here.');
    return new Blob([extract(new Uint8Array(await file.arrayBuffer()),CFB)],{type:'text/plain;charset=utf-8'});
  };
})();
