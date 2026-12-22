import {XCFParser,XCFDataImage} from './xcfreader-1.1.0.mjs';
/* GIMP XCF simple RGB/gray project preview, not a substitute for a full editor. */
const IN=32*1024*1024, SIDE=4096, PIXELS=8000000, LAYER_PIXELS=24000000;
function error(s){throw Error(s||'This XCF image is incomplete or damaged.');}
function inspect(buffer){
  const b=new Uint8Array(buffer),v=new DataView(buffer);
  const str=(p,l)=>new TextDecoder().decode(b.subarray(p,p+l));
  function need(p,n){if(!Number.isSafeInteger(p)||n<0||p<0||p+n>v.byteLength)error();}
  function u(p){need(p,4);return v.getUint32(p);}
  const kind=str(9,4), modern=kind==='v011', step=modern?8:4;
  function ptr(p){if(modern&&u(p)!==0)error();return u(p+step-4);}
  if(b.length<40||b.length>IN||str(0,9)!=='gimp xcf '||b[13]!==0)error('Not a GIMP XCF file up to 32 MB.');
  if(!['file','v001','v002','v003','v011'].includes(kind))error('This XCF version is not supported. Export a PNG from GIMP for this file.');
  const w=u(14),h=u(18),base=u(22);
  if(!w||!h||w>SIDE||h>SIDE||w*h>PIXELS)error('XCF previews are limited to 8 megapixels and 4,096 pixels per side.');
  if(![0,1].includes(base)||(modern&&u(26)!==150))error('XCF preview supports 8-bit RGB or grayscale, not indexed or high-bit-depth color.');
  function props(start,visit){
    let p=start;
    for(let i=0;i<512;i++){
      const tag=u(p),n=u(p+4);p+=8;need(p,n);
      if(!tag){if(n)error();return p;}
      visit(tag,p,n);p+=n;
    }
    error();
  }
  let rle=false;
  let p=props(modern?30:26,(tag,at,n)=>{
    if(tag===17){if(n!==1||b[at]!==1)error('Only RLE-compressed XCF previews are supported.');rle=true;}
    if(tag===21&&n<IN&&/icc-profile/i.test(str(at,n)))error('An XCF with a custom color profile needs to be exported from GIMP for accurate color.');
  });
  if(!rle)error('Only RLE-compressed XCF previews are supported.');
  const layers=[];
  while(ptr(p)){
    const at=ptr(p);p+=step;
    if(layers.length>=80||layers.includes(at))error('Too many layers or an invalid XCF layer list.');
    layers.push(at);
  }
  if(!layers.length)error('This XCF image contains no layers.');
  let pixels=0;
  for(const at of layers){
    const lw=u(at),lh=u(at+4),type=u(at+8),name=u(at+12);
    if(!lw||!lh||lw>SIDE||lh>SIDE||(pixels+=lw*lh)>LAYER_PIXELS)error('XCF layers are too large to preview on this device.');
    need(at+16,name);if(!name||name>8192||b[at+15+name]!==0)error();
    let visible=true, group=false, extra=false;
    const end=props(at+16+name,(tag,pos,n)=>{
      if(tag===29||tag===30)group=true;
      if([5,7,8,11,13,35,36,37].includes(tag)){
        if(n!==4)error();const x=u(pos);
        if(tag===8)visible=x!==0;
        else if(tag===7)extra||=x!==0&&x!==28;
        else if([35,36,37].includes(tag))extra||=x!==0&&x!==4294967295;
        else extra||=x!==0;
      }
      if(tag===33){if(n!==4)error();extra||=v.getFloat32(pos)!==1;}
      if(tag===6){if(n!==4)error();extra||=u(pos)!==255;}
    });
    const hierarchy=ptr(end),mask=ptr(end+step);
    if(group||(visible&&(mask||extra)))error('This XCF uses layer groups, masks, non-normal blending or reduced layer opacity. Export it from GIMP for an accurate image.');
    if(!visible)continue;
    const bpp=u(hierarchy+8),level=ptr(hierarchy+12);
    if(!hierarchy||!level||![0,1,2,3].includes(type)||bpp!==[3,4,1,2][type]||u(hierarchy)!==lw||u(hierarchy+4)!==lh||u(level)!==lw||u(level+4)!==lh)error();
    const nx=Math.ceil(lw/64),ny=Math.ceil(lh/64),tiles=nx*ny,first=level+8;
    if(ptr(first+tiles*step)!==0)error();
    for(let i=0;i<tiles;i++){
      let op=ptr(first+i*step);
      const bound=i+1<tiles?ptr(first+(i+1)*step):b.length;
      if(!op||op>=bound||bound>b.length)error();
      const size=Math.min(64,lw-i%nx*64)*Math.min(64,lh-Math.floor(i/nx)*64);
      for(let chan=0;chan<bpp;chan++){
        let left=size;
        while(left){
          if(op>=bound)error();const code=b[op++];let count;
          if(code===127||code===128){if(op+2>bound)error();count=b[op]*256+b[op+1];op+=2;}
          else count=code<127?code+1:256-code;
          if(!count||count>left)error();op+=code<128?1:count;left-=count;
          if(op>bound)error();
        }
      }
    }
  }
  return [w,h,layers.length];
}
self.onmessage=async e=>{
  try{
    const data=e.data.buffer,[w,h,n]=inspect(data),file=XCFParser.parseBuffer(data);
    if(file.width!==w||file.height!==h||file.layers.length!==n)error();
    const img=new XCFDataImage(w,h);file.createImage(img);
    const canvas=new OffscreenCanvas(w,h),ctx=canvas.getContext('2d');ctx.putImageData(new ImageData(new Uint8ClampedArray(img.getPixelData()),w,h),0,0);
    self.postMessage({blob:await canvas.convertToBlob({type:'image/png'})});
  }catch(e){self.postMessage({error:e instanceof Error?e.message.slice(0,260):'Could not render this GIMP XCF.'});}
};
