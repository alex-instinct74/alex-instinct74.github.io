// HxC .hfe floppy emulator images (IBM MFM) to a raw .img or a CSV sector list, read on this device
(function(){
  function fail(m){throw new Error(m);}
  function crc(bytes){var c=0xffff;for(var i=0;i<bytes.length;i++){c^=bytes[i]<<8;for(var k=0;k<8;k++)c=c&0x8000?((c<<1)^0x1021)&0xffff:(c<<1)&0xffff;}return c;}
  function decodeTrack(raw){
    var n=raw.length*8, bits=new Uint8Array(n);
    // HFE stores each byte least significant bit first
    for(var i=0;i<raw.length;i++)for(var k=0;k<8;k++)bits[i*8+k]=(raw[i]>>k)&1;
    function byteAt(p){var b=0;for(var i=0;i<8;i++)b=(b<<1)|bits[(p+i*2+1)%n];return b;}
    var marks=[], w=0;
    for(i=0;i<n+64;i++){
      w=((w<<1)|bits[i%n])&0xffff;
      // an address mark follows the last A1 sync word
      if(w===0x4489&&i>=15){var at=(i+1)%n, m=byteAt(at);if(m>=0xf8&&m<=0xfe&&i<n+16)marks.push({at:at,mark:m,pos:i});}
    }
    function field(at,len){var out=new Uint8Array(len+6);out[0]=out[1]=out[2]=0xa1;for(var i=0;i<len+3;i++)out[3+i]=byteAt(at+i*16);return out;}
    var sectors=[], seen=new Set(), pending=null;
    var all=marks.concat(marks.map(function(m){return {at:m.at,mark:m.mark,pos:m.pos+n};}));
    for(var j=0;j<all.length;j++){
      var mk=all[j];
      if(mk.mark===0xfe){
        var id=field(mk.at,4);pending={c:id[4],h:id[5],r:id[6],n:id[7],idOk:crc(id.subarray(0,10))===0,pos:mk.pos,start:mk.at};
      }else if((mk.mark===0xfb||mk.mark===0xf8)&&pending){
        var s=pending;pending=null;
        if(mk.pos-s.pos>1200||seen.has(s.start))continue;
        seen.add(s.start);
        if(s.n>6)fail("This disk has a sector size this page does not read.");
        var len=128<<s.n, f=field(mk.at,len+1);
        s.data=f.slice(4,4+len);s.crcOk=s.idOk&&crc(f.subarray(0,len+6))===0;s.deleted=mk.mark===0xf8;
        sectors.push(s);
      }
    }
    return sectors;
  }
  window.ConvertHfe=async function(file,target){
    if(file.size>20*1024*1024)fail("This disk image is too large to read here.");
    var u=new Uint8Array(await file.arrayBuffer()), v=new DataView(u.buffer);
    var sig=String.fromCharCode.apply(null,u.subarray(0,8));
    if(sig==="HXCHFEV3")fail("HFE version 3 images are not supported. Save the disk as HFE (v1) or keep the original.");
    if(u.length<1024||sig!=="HXCPICFE"||u[8]!==0)fail("This is not an HFE floppy image.");
    var tracks=u[9], sides=u[10], enc=u[11];
    if(enc!==0&&enc!==0xff)fail("This page reads IBM MFM disks only (PC, Atari ST and similar), not Amiga or FM encodings.");
    if(!tracks||sides<1||sides>2)fail("This HFE image has a damaged header.");
    var lut=v.getUint16(18,true)*512, list=[];
    if(lut+tracks*4>u.length)fail("This HFE image is cut off.");
    for(var t=0;t<tracks;t++){
      var off=v.getUint16(lut+t*4,true)*512, len=v.getUint16(lut+t*4+2,true);
      if(off+len>u.length)fail("This HFE image is cut off.");
      for(var h=0;h<sides;h++){
        var raw=[];
        for(var p=h*256;p<len;p+=512)for(var i=p;i<p+256&&i<len;i++)raw.push(u[off+i]);
        list.push({t:t,h:h,sectors:raw.length?decodeTrack(raw):[]});
      }
    }
    if(!list.some(function(x){return x.sectors.length;}))fail("No IBM MFM sectors were found on this disk.");
    if(target==="csv"){
      var rows=[["track","side","cylinder_id","head_id","sector","bytes","crc_ok","deleted"]];
      list.forEach(function(x){x.sectors.forEach(function(s){rows.push([x.t,x.h,s.c,s.h,s.r,s.data.length,s.crcOk?"yes":"no",s.deleted?"yes":"no"]);});});
      return new Blob([rows.map(function(r){return r.join(",");}).join("\r\n")+"\r\n"],{type:"text/csv"});
    }
    var why=" A raw .img cannot keep that, so keep the .hfe or choose CSV to list its sectors.";
    // some images carry extra unformatted tracks after the last formatted one
    var last=list.length-1;while(!list[last].sectors.length)last--;
    last+=sides-1-(last%sides);
    var ref=list[0].sectors, per=ref.length, parts=[];
    if(!per)fail("The first track of this disk is unformatted."+why);
    var base=Math.min.apply(null,ref.map(function(s){return s.r;})), size=ref[0].data.length;
    for(var q=0;q<=last;q++){
      var x=list[q], byR=[], where="Track "+x.t+", side "+x.h;
      if(x.sectors.length!==per)fail(where+" has a different number of sectors from the first track."+why);
      x.sectors.forEach(function(s){
        if(!s.crcOk)fail(where+" has a read error (bad checksum)."+why);
        if(s.deleted||s.data.length!==size||s.c!==x.t||s.h!==x.h||s.r<base||s.r>=base+per||byR[s.r-base])fail(where+" has unusual sector numbering or sizes (often copy protection)."+why);
        byR[s.r-base]=s.data;
      });
      for(var r=0;r<per;r++)parts.push(byR[r]);
    }
    return new Blob(parts,{type:"application/octet-stream"});
  };
})();
