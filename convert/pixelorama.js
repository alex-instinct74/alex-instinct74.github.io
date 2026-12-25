// Pixelorama projects (.pxo) to the saved preview (PNG) or every frame's layer drawings (ZIP), on device
(function(){
  const fail=m=>{throw Error(m);};
  const CRC=new Uint32Array(256).map((_,n)=>{for(let k=0;k<8;k++)n=n&1?0xedb88320^(n>>>1):n>>>1;return n>>>0;});
  function chunk(type,data){
    const out=new Uint8Array(12+data.length),d=new DataView(out.buffer);d.setUint32(0,data.length);
    for(let i=0;i<4;i++)out[4+i]=type.charCodeAt(i);out.set(data,8);
    let c=0xffffffff;for(let i=4;i<8+data.length;i++)c=CRC[(c^out[i])&255]^(c>>>8);d.setUint32(8+data.length,(c^0xffffffff)>>>0);return out;
  }
  // written directly so see-through pixels keep their exact colors
  async function png(rgba,w,h){
    const raw=new Uint8Array(h*(w*4+1));for(let y=0;y<h;y++)raw.set(rgba.subarray(y*w*4,(y+1)*w*4),y*(w*4+1)+1);
    const z=new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer());
    const head=new Uint8Array(13),d=new DataView(head.buffer);d.setUint32(0,w);d.setUint32(4,h);head[8]=8;head[9]=6;
    return new Blob([new Uint8Array([137,80,78,71,13,10,26,10]),chunk('IHDR',head),chunk('IDAT',z),chunk('IEND',new Uint8Array(0))]);
  }
  const pair=(s,d)=>{const m=/\(\s*(-?\d+)(?:\.\d+)?\s*,\s*(-?\d+)(?:\.\d+)?\s*\)/.exec(s||'');return m?[+m[1],+m[2]]:d;};
  window.ConvertPixelorama=async function(file,target){
    if(file.size>200*1024*1024)fail('This file is too large to convert here.');
    let zip,doc;
    try{zip=await window.JSZip.loadAsync(await file.arrayBuffer());doc=JSON.parse(await zip.file('data.json').async('string'));}
    catch(e){fail('This is damaged, not a Pixelorama project, or saved by an old version. Open and save it again in a current Pixelorama.');}
    if(!Array.isArray(doc.frames)||!Array.isArray(doc.layers))fail('This is not a Pixelorama project.');
    if(target==='png'){
      const p=zip.file('preview.png');if(!p)fail('This project was saved without a preview picture. Choose ZIP.');
      return new Blob([await p.async('uint8array')],{type:'image/png'});
    }
    const W=doc.size_x,H=doc.size_y;
    if(!(W>0&&H>0&&W*H<=36e6&&Number.isInteger(W)&&Number.isInteger(H)))fail('This canvas is too large to convert here.');
    if(doc.frames.length*doc.layers.length*W*H>600e6)fail('This project has too many frames and layers to unpack on this device.');
    const out=new window.JSZip(),index=[];let count=0;
    for(let f=0;f<doc.frames.length;f++){
      for(let l=0;l<doc.layers.length;l++){
        const raw=zip.file('image_data/frames/'+(f+1)+'/layer_'+(l+1));if(!raw)continue; // groups, 3D and sound layers have no pixels of their own
        const bytes=await raw.async('uint8array'),cel=(doc.frames[f].cels||[])[l]||{};
        const [w,h]=pair(cel.image_size,[W,H]),[x,y]=pair(cel.offset,[0,0]);
        if(!(w>0&&h>0&&bytes.length===w*h*4))fail('A layer in this project uses a pixel layout that is not supported here.');
        const sized=cel.image_size!==undefined;
        const canvas=new Uint8Array(W*H*4);
        for(let row=0;row<h;row++){
          const cy=(sized?y:0)+row,cx=sized?x:0,from=Math.max(0,-cx),to=Math.min(w,W-cx);
          if(cy<0||cy>=H||to<=from)continue;
          canvas.set(bytes.subarray((row*w+from)*4,(row*w+to)*4),(cy*W+cx+from)*4);
        }
        const layer=doc.layers[l],name='frame'+String(f+1).padStart(3,'0')+'_layer'+String(l+1).padStart(2,'0')+'_'+String(layer.name||'').replace(/[^\p{L}\p{N}_-]+/gu,'_').slice(0,50)+'.png';
        out.file(name,await png(canvas,W,H));count++;
        index.push({file:name,frame:f+1,layer:l+1,name:layer.name||'',visible:layer.visible!==false,opacity:layer.opacity===undefined?1:layer.opacity});
      }
    }
    if(!count)fail('No layer drawings were found in this project.');
    out.file('layers.json',JSON.stringify({width:W,height:H,fps:doc.fps,layers:index},null,2)+'\n');
    return out.generateAsync({type:'blob',compression:'STORE'});
  };
})();
