// KTX 2.0 textures with plain 8-bit pixels to PNG, read on this device
(function(){
  function fail(m){throw new Error(m);}
  // vkFormat: [bytes per pixel, channel layout]
  var F={9:[1,"r"],15:[1,"r"],16:[2,"rg"],22:[2,"rg"],23:[3,"rgb"],29:[3,"rgb"],30:[3,"bgr"],36:[3,"bgr"],37:[4,"rgba"],43:[4,"rgba"],44:[4,"bgra"],50:[4,"bgra"]};
  var ID=[0xab,0x4b,0x54,0x58,0x20,0x32,0x30,0xbb,0x0d,0x0a,0x1a,0x0a];
  async function inflate(data,scheme,size){
    if(scheme===0)return data;
    var out;
    if(scheme===2){var z=await import("https://cdn.jsdelivr.net/npm/fzstd@0.1.1/+esm");out=z.decompress(data,new Uint8Array(size));}
    else{out=new Uint8Array(await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream("deflate"))).arrayBuffer());}
    if(out.length!==size)fail("The compressed texture data does not match its declared size.");
    return out;
  }
  var CRC=new Uint32Array(256).map(function(_,n){for(var k=0;k<8;k++)n=n&1?0xedb88320^(n>>>1):n>>>1;return n;});
  function chunk(type,data){
    var b=new Uint8Array(12+data.length), v=new DataView(b.buffer), c=0xffffffff;
    v.setUint32(0,data.length);for(var i=0;i<4;i++)b[4+i]=type.charCodeAt(i);b.set(data,8);
    for(i=4;i<8+data.length;i++)c=CRC[(c^b[i])&255]^(c>>>8);
    v.setUint32(8+data.length,(c^0xffffffff)>>>0);return b;
  }
  async function png(w,h,rgba){
    var raw=new Uint8Array((w*4+1)*h);for(var y=0;y<h;y++)raw.set(rgba.subarray(y*w*4,(y+1)*w*4),y*(w*4+1)+1);
    var z=new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new CompressionStream("deflate"))).arrayBuffer());
    var head=new Uint8Array(13), v=new DataView(head.buffer);v.setUint32(0,w);v.setUint32(4,h);head[8]=8;head[9]=6;
    return new Blob([new Uint8Array([137,80,78,71,13,10,26,10]),chunk("IHDR",head),chunk("IDAT",z),chunk("IEND",new Uint8Array(0))],{type:"image/png"});
  }
  window.ConvertKtx2=async function(file,target){
    var u=new Uint8Array(await file.arrayBuffer()), v=new DataView(u.buffer);
    if(u.length<104||ID.some(function(x,i){return u[i]!==x;}))fail("This is not a KTX 2.0 texture.");
    function u32(o){return v.getUint32(o,true);}
    function u64(o){var x=Number(v.getBigUint64(o,true));if(x>Number.MAX_SAFE_INTEGER)fail("This texture has a damaged index.");return x;}
    var fmt=u32(12), w=u32(20), h=u32(24)||1, depth=u32(28)||1, layers=u32(32)||1, faces=u32(36), scheme=u32(44);
    if(fmt===0||scheme===1)fail("This texture uses Basis Universal compression, which this page cannot unpack yet.");
    if(!F[fmt])fail("This page reads 8-bit R, RG, RGB, BGR, RGBA and BGRA KTX2 textures. This one uses GPU block compression or another pixel format (vkFormat "+fmt+").");
    if(scheme!==0&&scheme!==2&&scheme!==3)fail("This texture uses an unknown supercompression scheme.");
    if(!w||(faces!==1&&faces!==6))fail("This texture has damaged dimensions.");
    var images=depth*layers*faces;
    if(w>16384||h>16384||images>512||w*h*images>1<<26)fail("This texture is too large to unpack here.");
    var bpp=F[fmt][0], layout=F[fmt][1], size=w*h*bpp*images;
    var off=u64(80), len=u64(88), full=u64(96);
    if(off+len>u.length||(scheme===0?len:full)!==size)fail("The largest mip level is cut off or has the wrong size.");
    var premultiplied=false, dfd=u32(48);
    if(dfd&&dfd+16<=u.length)premultiplied=!!(u[dfd+15]&1);
    var flipX=false, flipY=false, p=u32(56), end=p+u32(60);
    if(end>u.length)fail("This texture's metadata is cut off.");
    while(p&&p+4<=end){
      var n=u32(p), entry=new TextDecoder().decode(u.subarray(p+4,p+4+n)).split("\0");
      if(entry[0]==="KTXorientation"){flipX=entry[1][0]==="l";flipY=entry[1][1]==="u";}
      if(entry[0]==="KTXswizzle"&&entry[1]!=="rgba")fail("This texture asks for a channel swizzle, which this page does not apply.");
      p+=4+n+((4-n%4)%4);
    }
    var data=await inflate(u.subarray(off,off+len),scheme,size);
    function image(i){
      var out=new Uint8Array(w*h*4), base=i*w*h*bpp;
      for(var y=0;y<h;y++)for(var x=0;x<w;x++){
        var s=base+((flipY?h-1-y:y)*w+(flipX?w-1-x:x))*bpp, d=(y*w+x)*4;
        var r=data[s], g=r, b=r, a=255;
        if(layout==="rg"){g=data[s+1];b=0;}
        else if(bpp>2){var swap=layout[0]==="b";r=data[s+(swap?2:0)];g=data[s+1];b=data[s+(swap?0:2)];if(bpp===4)a=data[s+3];}
        if(premultiplied&&a&&a<255){r=Math.min(255,Math.round(r*255/a));g=Math.min(255,Math.round(g*255/a));b=Math.min(255,Math.round(b*255/a));}
        out[d]=r;out[d+1]=g;out[d+2]=b;out[d+3]=a;
      }
      return out;
    }
    if(target==="png")return png(w,h,image(0));
    var zip=new window.JSZip(), sides=["posx","negx","posy","negy","posz","negz"], i=0;
    for(var l=0;l<layers;l++)for(var f=0;f<faces;f++)for(var z=0;z<depth;z++,i++){
      var name=[layers>1?"layer"+l:"",faces>1?sides[f]:"",depth>1?"slice"+z:""].filter(Boolean).join("-")||"image";
      zip.file(name+".png",await png(w,h,image(i)));
    }
    return zip.generateAsync({type:"blob"});
  };
})();
