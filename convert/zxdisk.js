// ZX Spectrum TR-DOS disk images (.trd, .scl): take the files out, read on this device
(function(){
  function fail(m){throw new Error(m);}
  function parse(u,ext){
    var files=[];
    function add(h,data){
      var name="";for(var i=0;i<8;i++)name+=String.fromCharCode(h[i]);
      files.push({raw:h.subarray(0,9),name:name.replace(/ +$/,""),type:String.fromCharCode(h[8]),start:h[9]|(h[10]<<8),length:h[11]|(h[12]<<8),sectors:h[13],data:data});
    }
    if(ext==="scl"){
      if(u.length<13||String.fromCharCode.apply(null,u.subarray(0,8))!=="SINCLAIR")fail("This is not a TR-DOS .scl archive.");
      var n=u[8], at=9+n*14, end=at;
      for(var i=0;i<n;i++)end+=(u[9+i*14+13]||0)*256;
      if(end+4>u.length)fail("This .scl archive is cut off.");
      var sum=0;for(var k=0;k<end;k++)sum=(sum+u[k])>>>0;
      if(sum!==((u[end]|(u[end+1]<<8)|(u[end+2]<<16)|(u[end+3]<<24))>>>0))fail("This .scl archive is damaged (its checksum does not match).");
      for(i=0;i<n;i++){var h=u.subarray(9+i*14,23+i*14), size=h[13]*256;add(h,u.subarray(at,at+size));at+=size;}
    }else{
      if(u.length<0x900||u.length>1024*1024||u[0x8e7]!==0x10)fail("This is not a TR-DOS .trd disk (the disk information sector is missing).");
      for(var e=0;e<128;e++){
        var d=u.subarray(e*16,e*16+16);
        if(d[0]===0)break;
        if(d[0]===1)continue;
        var from=(d[15]*16+d[14])*256, len=d[13]*256;
        if(d[15]<1||d[14]>15||from+len>u.length)fail("A file on this disk points outside the image, so it is cut off or damaged.");
        add(d.subarray(0,14),u.subarray(from,from+len));
      }
    }
    if(!files.length)fail("This disk has no files on it.");
    return files;
  }
  window.ConvertZxDisk=async function(file,target){
    if(file.size>2*1024*1024)fail("This disk image is too large for a TR-DOS disk.");
    var files=parse(new Uint8Array(await file.arrayBuffer()),file.name.split(".").pop().toLowerCase());
    var used=new Set();
    files.forEach(function(f){
      var safe=function(s){return s.replace(/[^\x20-\x7e]|[\\\/:*?"<>|]/g,"_");};
      var base=safe(f.name)||"_", ext=".$"+safe(f.type), path=base+ext, n=2;
      while(used.has(path.toLowerCase()))path=base+"_"+n+++ext;
      used.add(path.toLowerCase());f.path=path;
    });
    if(target==="csv"){
      var q=function(v){v=String(v);return /[",\r\n]/.test(v)?'"'+v.replace(/"/g,'""')+'"':v;};
      return new Blob([[["name","type","start","length","sectors","file_in_zip"]].concat(files.map(function(f){return [f.name,f.type,f.start,f.length,f.sectors,f.path];})).map(function(r){return r.map(q).join(",");}).join("\r\n")+"\r\n"],{type:"text/csv"});
    }
    var zip=new window.JSZip();
    files.forEach(function(f){
      // hobeta: 17-byte header (name, type, start, length, sectors, checksum) then the sector data
      var out=new Uint8Array(17+f.data.length);
      out.set(f.raw,0);out[9]=f.start&255;out[10]=f.start>>8;out[11]=f.length&255;out[12]=f.length>>8;out[13]=f.sectors;
      var sum=105;for(var i=0;i<15;i++)sum+=out[i]*257;
      out[15]=sum&255;out[16]=(sum>>8)&255;out.set(f.data,17);
      zip.file(f.path,out);
    });
    return zip.generateAsync({type:"blob",compression:"DEFLATE"});
  };
})();
