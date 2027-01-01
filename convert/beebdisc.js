// BBC Micro / Acorn DFS disc images (.ssd, .dsd): take the files out, read on this device
(function(){
  function fail(m){throw new Error(m);}
  function hex(n){return (n>>>0).toString(16).toUpperCase().padStart(8,"0");}
  window.ConvertBeebDisc=async function(file,target){
    var u=new Uint8Array(await file.arrayBuffer()), double=/\.dsd$/i.test(file.name);
    if(u.length<512||u.length>(double?2:1)*80*10*256+4096||u.length%256)fail("This is not an Acorn DFS disc image (the size does not fit).");
    var files=[], titles=[];
    for(var side=0;side<(double?2:1);side++){
      var offset=function(n){return double?((Math.floor(n/10)*2+side)*10+n%10)*256:n*256;};
      var sector=function(n){var o=offset(n);if(o+256>u.length)fail("This disc image is cut off: a file or catalogue runs past its end.");return u.subarray(o,o+256);};
      if(double&&side===1&&offset(1)+256>u.length)break;
      var a=sector(0), b=sector(1), count=b[5]/8, total=((b[6]&3)<<8)|b[7], drive=side?2:0;
      if(!Number.isInteger(count)||count>31||(b[6]&0x0c))fail("This does not look like an Acorn DFS catalogue.");
      if(offset(2)+8<=u.length&&sector(2).subarray(0,8).every(function(x){return x===0xaa;}))fail("This disc uses the Watford 62-file catalogue, which this page does not read.");
      var title="";for(var t=0;t<12;t++){var c=(t<8?a[t]:b[t-8])&0x7f;if(!c)break;title+=String.fromCharCode(c);}
      titles.push(title.trim());
      for(var i=0;i<count;i++){
        var e=8+i*8, name="";
        for(var k=0;k<7;k++)name+=String.fromCharCode(a[e+k]&0x7f);
        name=name.replace(/[ \0]+$/,"");
        var dir=String.fromCharCode(a[e+7]&0x7f), m=b[e+6];
        if(!name||/[^\x21-\x7e]/.test(name+dir))fail("This disc image has a damaged file name in its catalogue.");
        var load=b[e]|(b[e+1]<<8)|(((m>>2)&3)<<16), exec=b[e+2]|(b[e+3]<<8)|(((m>>6)&3)<<16), len=b[e+4]|(b[e+5]<<8)|(((m>>4)&3)<<16), start=b[e+7]|((m&3)<<8);
        // an 18-bit address with both top bits set means the I/O processor, written FFFFxxxx
        if((load&0x30000)===0x30000)load|=0xffff0000;
        if((exec&0x30000)===0x30000)exec|=0xffff0000;
        var sectors=Math.ceil(len/256);
        if(start<2||(total&&start+sectors>total))fail("File "+dir+"."+name+" points outside the disc, so the catalogue is damaged.");
        var data=new Uint8Array(len);
        for(var s=0;s<sectors;s++)data.set(sector(start+s).subarray(0,Math.min(256,len-s*256)),s*256);
        files.push({drive:drive,name:dir+"."+name,load:hex(load),exec:hex(exec),length:len,locked:a[e+7]&0x80?"yes":"no",data:data});
      }
    }
    if(!files.length)fail("This disc has no files on it.");
    var used=new Set();
    files.forEach(function(f){
      var base=(double?"side"+f.drive+"/":"")+f.name.replace(/[\\/:*?"<>|]/g,"_"), path=base, n=2;
      while(used.has(path.toLowerCase()))path=base+"_"+n++;
      used.add(path.toLowerCase());f.path=path;
    });
    if(target==="csv"){
      var q=function(v){v=String(v);return /[",\r\n]/.test(v)?'"'+v.replace(/"/g,'""')+'"':v;};
      var cols=["drive","name","load","exec","length","locked"];
      return new Blob([[["disc_title"].concat(cols)].concat(files.map(function(f){return [titles[f.drive?1:0]].concat(cols.map(function(c){return f[c];}));})).map(function(r){return r.map(q).join(",");}).join("\r\n")+"\r\n"],{type:"text/csv"});
    }
    var zip=new window.JSZip();
    files.forEach(function(f){
      zip.file(f.path,f.data);
      zip.file(f.path+".inf",f.name+" "+f.load+" "+f.exec+" "+hex(f.length)+(f.locked==="yes"?" L":"")+"\n");
    });
    return zip.generateAsync({type:"blob",compression:"DEFLATE"});
  };
})();
