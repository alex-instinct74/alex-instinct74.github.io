// Legacy Windows event logs (.evt, Windows XP / Server 2003), read on this device
(function(){
  function fail(m){throw new Error(m);}
  var SIG=0x654c664c, TYPES={0:"Success",1:"Error",2:"Warning",4:"Information",8:"AuditSuccess",16:"AuditFailure"};
  function read(u){
    var v=new DataView(u.buffer,u.byteOffset,u.byteLength), n=u.length;
    if(n<0x30||v.getUint32(0,true)!==0x30||v.getUint32(4,true)!==SIG){
      if(n>7&&String.fromCharCode.apply(null,u.subarray(0,7))==="ElfFile")fail("This is a newer .evtx log saved with an .evt name. Rename it to .evtx.");
      fail("This is not a Windows .evt event log.");
    }
    var start=v.getUint32(16,true), end=v.getUint32(20,true);
    // the end-of-log marker is newer than the header when the log was not closed cleanly
    for(var p=0x30;p+40<=n;p+=4){
      if(v.getUint32(p,true)===0x28&&v.getUint32(p+4,true)===0x11111111&&v.getUint32(p+8,true)===0x22222222&&v.getUint32(p+12,true)===0x33333333&&v.getUint32(p+16,true)===0x44444444){
        start=v.getUint32(p+20,true);end=p;break;
      }
    }
    if(start<0x30||start>=n||end<0x30||end>n)fail("The log's record pointers are damaged.");
    var ring=n-0x30, pos=start, out=[], used=0;
    function take(at,len){
      var b=new Uint8Array(len), first=Math.min(len,n-at);
      b.set(u.subarray(at,at+first));
      if(first<len)b.set(u.subarray(0x30,0x30+len-first),first);
      return b;
    }
    function step(at,len){var q=at+len;return q>=n?q-ring:q;}
    while(pos!==end){
      // a wrapped log pads the unused tail of the file
      if(n-pos<0x38||v.getUint32(pos,true)===0x27){used+=n-pos;pos=0x30;if(used>ring)break;continue;}
      var len=v.getUint32(pos,true);
      if(len<0x38||len%4||len>ring||v.getUint32(pos+4,true)!==SIG||(used+=len)>ring)fail("Record "+(out.length+1)+" in this log is damaged or the file is cut off.");
      out.push(record(take(pos,len)));
      pos=step(pos,len);
    }
    if(!out.length)fail("This event log has no records.");
    return out;
  }
  function record(b){
    var v=new DataView(b.buffer), len=b.length;
    function u32(o){return v.getUint32(o,true);}
    function u16(o){return v.getUint16(o,true);}
    if(u32(len-4)!==len)fail("A record's two length fields disagree, so the log is damaged.");
    function wstr(o,limit){
      var e=o;while(e+1<limit&&(b[e]||b[e+1]))e+=2;
      if(e+1>=limit)fail("A record contains an unterminated text field.");
      return [new TextDecoder("utf-16le").decode(b.subarray(o,e)),e+2];
    }
    function time(o){return new Date(u32(o)*1000).toISOString().replace(".000Z","Z");}
    var src=wstr(0x38,len-4), comp=wstr(src[1],len-4);
    var nstr=u16(26), so=u32(36), sidLen=u32(40), sidOff=u32(44), dataLen=u32(48), dataOff=u32(52);
    var sid="";
    if(sidLen){
      if(sidOff+sidLen>len||sidLen<8||8+4*b[sidOff+1]!==sidLen)fail("A record has a damaged security identifier.");
      var auth=0;for(var i=2;i<8;i++)auth=auth*256+b[sidOff+i];
      sid="S-"+b[sidOff]+"-"+auth;
      for(var j=0;j<b[sidOff+1];j++)sid+="-"+u32(sidOff+8+4*j);
    }
    var strings=[], at=so;
    for(var k=0;k<nstr;k++){var s=wstr(at,len-4);strings.push(s[0]);at=s[1];}
    if(dataLen&&dataOff+dataLen>len-4)fail("A record's data runs past its end.");
    var id=u32(20), type=u16(24);
    return {record_number:u32(8),time_generated:time(12),time_written:time(16),event_id:id&0xffff,event_identifier:id,
      type:TYPES[type]||String(type),category:u16(28),source:src[0],computer:comp[0],user_sid:sid,strings:strings,
      data_hex:Array.from(b.subarray(dataOff,dataOff+dataLen),function(x){return x.toString(16).padStart(2,"0");}).join("")};
  }
  window.ConvertEvtLog=async function(file,target){
    if(file.size>100*1024*1024)fail("This log is too large to read here.");
    var recs=read(new Uint8Array(await file.arrayBuffer()));
    if(target==="json")return new Blob([JSON.stringify(recs,null,2)],{type:"application/json"});
    var cols=Object.keys(recs[0]);
    function q(x){x=String(Array.isArray(x)?x.join(" | "):x);return /[",\r\n]/.test(x)?'"'+x.replace(/"/g,'""')+'"':x;}
    return new Blob([[cols.join(",")].concat(recs.map(function(r){return cols.map(function(c){return q(r[c]);}).join(",");})).join("\r\n")+"\r\n"],{type:"text/csv"});
  };
})();
