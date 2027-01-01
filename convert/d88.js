// PC-88 / PC-98 / X1 / FM-7 .d88 floppy images to a raw .img or a CSV sector list, read on this device
(function(){
  function fail(m){throw new Error(m);}
  function disks(u){
    var v=new DataView(u.buffer,u.byteOffset,u.byteLength), base=0, out=[];
    while(base<u.length){
      if(base+0x2b0>u.length)fail("This is not a .d88 disk image, or it is cut off.");
      var size=v.getUint32(base+0x1c,true);
      if(size<0x2a0||base+size>u.length)fail("This is not a .d88 disk image, or it is cut off.");
      var tracks=[], first=v.getUint32(base+0x20,true);
      var slots=first&&first<0x2b0?(first-0x20)>>2:164;
      if(slots<1||slots>164)fail("This disk image has a damaged track table.");
      for(var t=0;t<slots;t++){
        var at=v.getUint32(base+0x20+t*4,true);
        if(!at)continue;
        if(at<0x2a0||at+16>size)fail("This disk image has a damaged track table.");
        var p=base+at, count=v.getUint16(p+4,true), sectors=[];
        if(!count||count>64)fail("A track on this disk is damaged.");
        for(var s=0;s<count;s++){
          if(p+16>base+size)fail("This disk image is cut off.");
          var len=v.getUint16(p+14,true);
          if(p+16+len>base+size)fail("This disk image is cut off.");
          sectors.push({c:u[p],h:u[p+1],r:u[p+2],n:u[p+3],density:u[p+6],deleted:u[p+7],status:u[p+8],data:u.subarray(p+16,p+16+len)});
          p+=16+len;
        }
        tracks[t]=sectors;
      }
      var name="";try{var z=u.subarray(base,base+17);z=z.subarray(0,z.indexOf(0)<0?17:z.indexOf(0));name=new TextDecoder("shift_jis").decode(z);}catch(e){}
      out.push({name:name,tracks:tracks});
      base+=size;
    }
    if(!out.length)fail("This disk image is empty.");
    return out;
  }
  window.ConvertD88=async function(file,target){
    if(file.size>20*1024*1024)fail("This disk image is too large to read here.");
    var list=disks(new Uint8Array(await file.arrayBuffer()));
    if(target==="csv"){
      var q=function(v){v=String(v);return /[",\r\n]/.test(v)?'"'+v.replace(/"/g,'""')+'"':v;};
      var rows=[["disk","disk_name","track","cylinder","head","sector","bytes","density","deleted","status"]];
      list.forEach(function(d,i){d.tracks.forEach(function(t,n){t.forEach(function(s){rows.push([i+1,d.name,n,s.c,s.h,s.r,s.data.length,s.density&0x40?"FM":"MFM",s.deleted?"yes":"no",s.status]);});});});
      return new Blob([rows.map(function(r){return r.map(q).join(",");}).join("\r\n")+"\r\n"],{type:"text/csv"});
    }
    var why=" A raw .img cannot keep that, so keep the .d88 or choose CSV to list its sectors.";
    if(list.length>1)fail("This file holds "+list.length+" disks."+why);
    var tr=list[0].tracks, ref=tr[0];
    if(!ref)fail("The first track of this disk is unformatted."+why);
    var size=ref[0].data.length, per=ref.length, parts=[];
    for(var t=0;t<tr.length;t++){
      var s=tr[t];
      if(!s)fail("This disk has unformatted tracks in the middle."+why);
      if(s.length!==per)fail("This disk has a different number of sectors on different tracks."+why);
      var byR=[];
      s.forEach(function(x){
        if(x.data.length!==size||x.density!==ref[0].density)fail("This disk mixes sector sizes or recording modes."+why);
        if(x.deleted||x.status)fail("This disk has deleted or error-flagged sectors (often copy protection)."+why);
        if(x.c!==t>>1||x.h!==(t&1)||x.r<1||x.r>per||byR[x.r])fail("This disk uses unusual sector numbering (often copy protection)."+why);
        byR[x.r]=x.data;
      });
      for(var r=1;r<=per;r++)parts.push(byR[r]);
    }
    return new Blob(parts,{type:"application/octet-stream"});
  };
})();
