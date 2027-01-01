(function(){
  function fail(m){throw new Error(m);}
  function decode(buf){
    var u=new Uint8Array(buf), enc="utf-8";
    if(u[0]===0xff&&u[1]===0xfe)enc="utf-16le"; else if(u[0]===0xfe&&u[1]===0xff)enc="utf-16be";
    try{return new TextDecoder(enc,{fatal:true}).decode(u);}catch(e){fail("This log is not UTF-8 or UTF-16 text. Re-export it as UTF-8.");}
  }
  function csvOut(cols,rows){
    function q(v){v=v==null?"":String(v);return /[",\r\n]/.test(v)?'"'+v.replace(/"/g,'""')+'"':v;}
    return [cols].concat(rows).map(function(r){return r.map(q).join(",");}).join("\r\n")+"\r\n";
  }
  function ale(text){
    var lines=text.split(/\r\n|\r|\n/), i=0, heading={}, cols, rows=[];
    while(i<lines.length&&!lines[i].trim())i++;
    if((lines[i]||"").trim()!=="Heading")fail("Not an Avid Log Exchange file: missing the Heading section.");
    for(i++;i<lines.length&&lines[i].trim()!=="Column";i++){
      if(!lines[i].trim())continue;
      var p=lines[i].split("\t"); heading[p[0].trim()]=p.slice(1).join("\t").trim();
    }
    if(heading.FIELD_DELIM&&heading.FIELD_DELIM!=="TABS")fail("Only tab-delimited ALE files are supported.");
    if(i>=lines.length)fail("ALE is missing the Column section.");
    for(i++;i<lines.length&&!lines[i].trim();i++);
    cols=(lines[i]||"").split("\t");
    while(cols.length&&!cols[cols.length-1].trim())cols.pop();
    if(!cols.length)fail("ALE has no column names.");
    var seen=new Set();
    cols=cols.map(function(c){var n=c.trim()||"column",b=n,k=2;while(seen.has(n))n=b+"_"+(k++);seen.add(n);return n;});
    for(i++;i<lines.length&&!lines[i].trim();i++);
    if((lines[i]||"").trim()!=="Data")fail("ALE is missing the Data section.");
    for(i++;i<lines.length;i++){
      if(!lines[i].trim())continue;
      var r=lines[i].split("\t");
      if(r.slice(cols.length).some(function(v){return v!=="";}))fail("ALE data row "+(rows.length+1)+" has more fields than there are columns.");
      r=r.slice(0,cols.length); while(r.length<cols.length)r.push("");
      rows.push(r);
    }
    if(!rows.length)fail("ALE has no clips in its Data section.");
    return {cols:cols,rows:rows,json:{format:"ALE",heading:heading,columns:cols,clips:rows.map(function(r){return Object.fromEntries(cols.map(function(c,j){return [c,r[j]];}));})}};
  }
  var ALGS=["md5","sha1","sha256","sha512","xxhash","xxhash64","xxhash64be","xxh64","xxh3","xxh128","c4","null"];
  function kids(el,name){return Array.from(el.children).filter(function(c){return c.localName===name;});}
  function mhl(text){
    if(/<!DOCTYPE/i.test(text))fail("MHL files with a DTD are not supported.");
    var d=new DOMParser().parseFromString(text,"application/xml");
    if(d.getElementsByTagName("parsererror").length)fail("This MHL file is not well-formed XML.");
    var root=d.documentElement;
    if(root.localName!=="hashlist")fail("Not a Media Hash List: the root element is not hashlist.");
    var holder=kids(root,"hashes")[0]||root, recs=[];
    kids(holder,"hash").forEach(function(h){
      var r={}, path=kids(h,"path")[0]||kids(h,"file")[0];
      if(!path||!path.textContent)fail("An MHL hash entry has no file path.");
      r.path=path.textContent;
      var size=path.getAttribute("size")||(kids(h,"size")[0]||{}).textContent;
      var mod=path.getAttribute("lastmodificationdate")||(kids(h,"lastmodificationdate")[0]||{}).textContent;
      var cre=path.getAttribute("creationdate")||(kids(h,"creationdate")[0]||{}).textContent;
      if(size!=null)r.size=size.trim(); if(mod)r.modified=mod.trim(); if(cre)r.created=cre.trim();
      var prev=kids(h,"previousPath")[0]; if(prev)r.previous_path=prev.textContent;
      var n=0;
      Array.from(h.children).forEach(function(c){
        var a=c.localName; if(ALGS.indexOf(a)<0)return;
        if(r[a]!==undefined)fail("An MHL entry repeats the "+a+" hash.");
        r[a]=c.textContent.trim(); n++;
        if(c.getAttribute("action"))r[a+"_action"]=c.getAttribute("action");
        if(c.getAttribute("hashdate"))r[a+"_hashdate"]=c.getAttribute("hashdate");
      });
      var hd=kids(h,"hashdate")[0]; if(hd)r.hashdate=hd.textContent.trim();
      if(!n)fail("MHL entry "+r.path+" has no recognized hash value.");
      recs.push(r);
    });
    if(!recs.length)fail("This MHL file lists no file hashes. Directory-chain manifests are not supported.");
    var cols=[]; recs.forEach(function(r){Object.keys(r).forEach(function(k){if(cols.indexOf(k)<0)cols.push(k);});});
    return {cols:cols,rows:recs.map(function(r){return cols.map(function(c){return r[c];});}),json:{format:"MHL",version:root.getAttribute("version"),files:recs}};
  }
  window.ConvertFilmLog=async function(file,target){
    var ext=file.name.split(".").pop().toLowerCase(), text=decode(await file.arrayBuffer());
    var o=ext==="ale"?ale(text):mhl(text);
    if(target==="json")return new Blob([JSON.stringify(o.json,null,2)],{type:"application/json"});
    return new Blob([csvOut(o.cols,o.rows)],{type:"text/csv"});
  };
})();
