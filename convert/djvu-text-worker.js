/* External DjVu.js library (GPL-2.0-or-later). Unmodified 0.5.4 release.
   Source: https://github.com/RussCoder/djvujs/tree/L.0.5.4_V.0.10.1/library
   License: https://github.com/RussCoder/djvujs/blob/L.0.5.4_V.0.10.1/GNU_GPL_v2 */
const SCRIPT='https://djvu.js.org/assets/dist/djvu.js';
const EXPECTED='10a831d62cc7ced39c30c7350a11410402d082a0f0a5b073a88d3d7ca662add3';
const MAX_INPUT=32*1024*1024, MAX_PAGES=300, MAX_COMPONENTS=900, MAX_TEXT=8*1024*1024;
function tag(b,i,n=4){return String.fromCharCode(...b.subarray(i,i+n));}
function check(buffer){
  const b=new Uint8Array(buffer),view=new DataView(buffer);
  if(b.length>MAX_INPUT||b.length<28||tag(b,0)!=='AT&T'||tag(b,4)!=='FORM')throw Error('Not a self-contained DjVu file.');
  const end=view.getUint32(8)+12,kind=tag(b,12);
  if(end<28||end>b.length||b.length-end>1)throw Error('This DjVu file is incomplete or damaged.');
  if(kind==='DJVU')return;
  if(kind!=='DJVM'||tag(b,16)!=='DIRM')throw Error('Not a supported DjVu document.');
  const dirEnd=24+view.getUint32(20);
  if(dirEnd<31||dirEnd>end)throw Error('The DjVu document directory is incomplete.');
  if(!(b[24]&128))throw Error('Only self-contained DjVu documents are supported, not an index that refers to separate page files.');
  const count=view.getUint16(25);
  if(!count||count>MAX_COMPONENTS||27+4*count>=dirEnd)throw Error('The DjVu document has an invalid or too large directory.');
  for(let i=0;i<count;i++){
    const pos=view.getUint32(27+i*4);
    if(pos<dirEnd||pos+12>end||tag(b,pos)!=='FORM'||view.getUint32(pos+4)<4||pos+8+view.getUint32(pos+4)>end)throw Error('A stored DjVu component is incomplete.');
  }
}
async function loadDjVu(){
  const response=await fetch(SCRIPT,{credentials:'omit',referrerPolicy:'no-referrer'});
  if(!response.ok)throw Error('Could not download the on-device DjVu reader. Try again when connected.');
  const payload=await response.arrayBuffer();
  const digest=new Uint8Array(await crypto.subtle.digest('SHA-256',payload));
  if(Array.from(digest,b=>b.toString(16).padStart(2,'0')).join('')!==EXPECTED)throw Error('The DjVu reader version could not be verified.');
  const url=URL.createObjectURL(new Blob([payload],{type:'text/javascript'}));
  try{importScripts(url);}finally{URL.revokeObjectURL(url);}
  self.onmessage=null;
  if(self.DjVu?.VERSION!=='0.5.4')throw Error('The DjVu reader version could not be verified.');
  return self.DjVu.Document;
}
function textPage(text){
  return text.replace(/\r\n?/g,'\n').replace(/\x0b/g,'\n\n').replace(/[\x1d-\x1f]/g,'\n')
    .replace(/[\x00-\x08\x0c\x0e-\x1c\x7f]/g,'').split('\n').map(line=>line.trimEnd()).join('\n')
    .replace(/\n{3,}/g,'\n\n').trim();
}
self.addEventListener('message',async ev=>{
  const buffer=ev.data.buffer;
  try{
    check(buffer);
    const Document=await loadDjVu();
    const doc=new Document(buffer),count=doc.getPagesQuantity(),pages=doc.pages;
    if(!doc.isBundled()||!Array.isArray(pages)||count!==pages.length||!count||count>MAX_PAGES)throw Error('DjVu text export supports up to 300 stored pages.');
    const out=[];let total=0;
    for(let i=0;i<count;i++){
      // Read the existing page object directly. Do not follow separate page or image references.
      const text=textPage(pages[i].getText());
      if(text){total+=text.length;if(total>MAX_TEXT)throw Error('Too much embedded text to export.');out.push(count===1?text:`Page ${i+1}\n${text}`);}
      pages[i].reset();
    }
    if(!out.length)throw Error('No embedded text found. Image-only DjVu scans need OCR first.');
    self.postMessage({text:out.join('\n\n')+'\n'});
  }catch(e){self.postMessage({error:e instanceof Error?e.message.slice(0,240):'Unsupported or damaged DjVu document.'});}
},{once:true});
