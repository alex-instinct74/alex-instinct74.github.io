// WiX installer localization files (.wxl), read on this device
(function(){
  function fail(m){throw new Error(m);}
  function decode(u){
    var enc="utf-8";
    if(u[0]===0xff&&u[1]===0xfe)enc="utf-16le"; else if(u[0]===0xfe&&u[1]===0xff)enc="utf-16be";
    else{var m=/^(?:\xEF\xBB\xBF)?<\?xml[^>]*encoding=["']([A-Za-z0-9._-]+)["']/.exec(String.fromCharCode.apply(null,u.subarray(0,120)));if(m)enc=m[1];}
    try{return new TextDecoder(enc,{fatal:true}).decode(u);}catch(e){fail("The text encoding of this file could not be read. Save it as UTF-8.");}
  }
  window.ConvertWxl=async function(file,target){
    var text=decode(new Uint8Array(await file.arrayBuffer()));
    if(/<!DOCTYPE/i.test(text))fail("Localization files with a DTD are not supported.");
    var d=new DOMParser().parseFromString(text.replace(/^\s*<\?xml[^>]*\?>/,""),"application/xml");
    if(d.getElementsByTagName("parsererror").length)fail("This .wxl file is not well-formed XML.");
    var root=d.documentElement;
    if(root.localName!=="WixLocalization")fail("Not a WiX localization file: the root element is not WixLocalization.");
    var seen=new Set(), rows=Array.from(root.children).filter(function(e){return e.localName==="String";}).map(function(e){
      var id=e.getAttribute("Id"); if(!id)fail("A String entry has no Id.");
      if(seen.has(id))fail("The String Id "+id+" appears twice."); seen.add(id);
      var attr=e.getAttribute("Value"), body=e.textContent;
      if(attr!==null&&body.trim()&&body!==attr)fail("The String "+id+" has both a Value and different text.");
      return {id:id,value:attr!==null?attr:body,overridable:e.getAttribute("Overridable")||"",localizable:e.getAttribute("Localizable")||""};
    });
    if(!rows.length)fail("This localization file has no String entries.");
    if(target==="json")return new Blob([JSON.stringify({format:"WiX localization",culture:root.getAttribute("Culture")||"",language:root.getAttribute("Language")||"",codepage:root.getAttribute("Codepage")||"",strings:rows},null,2)],{type:"application/json"});
    function q(v){return /[",\r\n]/.test(v)?'"'+v.replace(/"/g,'""')+'"':v;}
    var cols=["id","value","overridable","localizable"];
    return new Blob([[cols.join(",")].concat(rows.map(function(r){return cols.map(function(c){return q(r[c]);}).join(",");})).join("\r\n")+"\r\n"],{type:"text/csv"});
  };
})();
