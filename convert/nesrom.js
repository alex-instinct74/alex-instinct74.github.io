// NES ROM (.nes) graphics sheet and header details, read on this device
(function(){
  function fail(m){throw new Error(m);}
  window.ConvertNesRom=async function(file,target){
    var u=new Uint8Array(await file.arrayBuffer());
    if(u.length<16||u[0]!==0x4e||u[1]!==0x45||u[2]!==0x53||u[3]!==0x1a)fail("This is not an iNES or NES 2.0 ROM.");
    var nes2=(u[7]&0x0c)===0x08;
    function size(lsb,msb,unit){return msb===15?Math.pow(2,lsb>>2)*((lsb&3)*2+1):((msb<<8)|lsb)*unit;}
    var prg=nes2?size(u[4],u[9]&15,16384):u[4]*16384, chr=nes2?size(u[5],u[9]>>4,8192):u[5]*8192;
    var start=16+(u[6]&4?512:0)+prg;
    if(start+chr>u.length)fail("This ROM is shorter than its header says.");
    if(target==="json"){
      // old dumps often have junk in bytes 7-15, which would corrupt the upper mapper bits
      var dirty=!nes2&&u.subarray(12,16).some(function(x){return x!==0;});
      var mapper=(u[6]>>4)|(dirty?0:u[7]&0xf0)|(nes2?(u[8]&15)<<8:0);
      return new Blob([JSON.stringify({format:nes2?"NES 2.0":"iNES",mapper:mapper,submapper:nes2?u[8]>>4:null,prg_rom_bytes:prg,chr_rom_bytes:chr,trainer:!!(u[6]&4),battery:!!(u[6]&2),mirroring:u[6]&8?"four-screen":u[6]&1?"vertical":"horizontal",file_bytes:u.length,extra_bytes:u.length-start-chr},null,2)],{type:"application/json"});
    }
    if(!chr)fail("This ROM has no separate graphics data (it draws its tiles into CHR RAM while running). Choose JSON for its header details.");
    if(chr%16||chr>4*1024*1024)fail("The graphics data is an unusual size this page cannot draw.");
    // 16x16 tiles per 4 KB table, two tables side by side for each 8 KB
    var rows=Math.ceil(chr/8192), W=256, H=rows*128, c=document.createElement("canvas");c.width=W;c.height=H;
    var g=c.getContext("2d"), img=g.createImageData(W,H), d=img.data, shades=[0,85,170,255];
    for(var i=3;i<d.length;i+=4)d[i]=255;
    for(var t=0;t<chr/16;t++){
      var n=t%256, table=Math.floor(t/256), ox=(table%2)*128+(n%16)*8, oy=Math.floor(table/2)*128+Math.floor(n/16)*8;
      for(var y=0;y<8;y++){
        var a=u[start+t*16+y], b=u[start+t*16+y+8];
        for(var x=0;x<8;x++){var v=shades[((a>>(7-x))&1)|(((b>>(7-x))&1)<<1)], o=((oy+y)*W+ox+x)*4;d[o]=d[o+1]=d[o+2]=v;}
      }
    }
    g.putImageData(img,0,0);
    return new Promise(function(ok,no){c.toBlob(function(b){b?ok(b):no(new Error("The tile sheet could not be drawn."));},"image/png");});
  };
})();
