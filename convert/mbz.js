// Moodle course backups (.mbz): get the course files back with their real names, read on this device
(function(){
  function fail(m){throw new Error(m);}
  var LIMIT=500*1024*1024;
  function safe(s){return String(s||"").replace(/[\x00-\x1f\\/:*?"<>|]+/g,"_").replace(/^\.+/,"_").trim().slice(0,120)||"_";}
  async function gunzip(u){
    var reader=new Blob([u]).stream().pipeThrough(new DecompressionStream("gzip")).getReader(), parts=[], total=0;
    try{for(;;){var r=await reader.read();if(r.done)break;parts.push(r.value);total+=r.value.length;if(total>LIMIT)break;}}
    catch(e){fail("This backup is cut off or damaged.");}
    if(total>LIMIT)fail("This backup is too large to unpack in the browser.");
    var out=new Uint8Array(total), o=0;parts.forEach(function(p){out.set(p,o);o+=p.length;});return out;
  }
  function tar(b){
    var files=new Map(), p=0, long=null, dec=new TextDecoder();
    function str(o,n){var s=b.subarray(o,o+n), z=s.indexOf(0);return dec.decode(z<0?s:s.subarray(0,z));}
    while(p+512<=b.length){
      if(!b[p])break;
      var size=parseInt(str(p+124,12).trim()||"0",8), type=String.fromCharCode(b[p+156]||48), name=str(p,100);
      if(str(p+257,5)==="ustar"&&b[p+345])name=str(p+345,155)+"/"+name;
      if(!Number.isFinite(size)||p+512+size>b.length)fail("This backup is cut off or damaged.");
      var data=b.subarray(p+512,p+512+size);
      if(type==="L")long=dec.decode(data).replace(/\0+$/,"");
      else if(type==="x"){var m=/\d+ path=([^\n]*)\n/.exec(dec.decode(data));if(m)long=m[1];}
      else{if(type==="0"||type==="7")files.set((long||name).replace(/^\.\//,""),data);long=null;}
      p+=512+Math.ceil(size/512)*512;
    }
    return {has:function(n){return files.has(n);},names:Array.from(files.keys()),get:async function(n){return files.get(n);}};
  }
  async function open(u){
    if(u[0]===0x1f&&u[1]===0x8b)return tar(await gunzip(u));
    if(u[0]!==0x50||u[1]!==0x4b)fail("This is not a Moodle backup (it is neither a zip nor a gzip archive).");
    var zip=await window.JSZip.loadAsync(u).catch(function(){fail("This backup is cut off or damaged.");});
    var total=0;
    return {has:function(n){return !!zip.file(n);},names:Object.keys(zip.files),get:async function(n){var d=await zip.file(n).async("uint8array");if((total+=d.length)>LIMIT)fail("This backup is too large to unpack in the browser.");return d;}};
  }
  window.ConvertMbz=async function(file,target){
    if(file.size>250*1024*1024)fail("This backup is too large to read here.");
    var a=await open(new Uint8Array(await file.arrayBuffer()));
    if(!a.has("moodle_backup.xml")||!a.has("files.xml"))fail("This archive has no moodle_backup.xml and files.xml, so it is not a Moodle course backup.");
    async function xml(n){
      var text=new TextDecoder().decode(await a.get(n));
      if(/<!DOCTYPE/i.test(text))fail("This backup contains XML with a DTD, which is not read.");
      var d=new DOMParser().parseFromString(text,"application/xml");
      if(d.getElementsByTagName("parsererror").length)fail(n+" inside this backup is damaged.");
      return d;
    }
    var activity={};
    for(var n of a.names){
      if(!/^activities\/([a-z]+)_\d+\/\1\.xml$/.test(n))continue;
      var root=(await xml(n)).documentElement, cx=root.getAttribute("contextid"), name=root.querySelector(":scope > * > name");
      if(cx&&name)activity[cx]=name.textContent.trim();
    }
    var used=new Set(), list=[];
    for(var el of Array.from((await xml("files.xml")).documentElement.children)){
      var f=function(k){var c=Array.from(el.children).find(function(x){return x.nodeName===k;});return c&&c.textContent!=="$@NULL@$"?c.textContent:"";};
      var fname=f("filename"), hash=f("contenthash");
      if(!fname||fname===".")continue;
      if(!/^[0-9a-f]{40}$/.test(hash))fail("files.xml lists a file with a damaged content hash.");
      var where=[activity[f("contextid")]!==undefined?activity[f("contextid")]:f("component")+"_"+f("filearea")].concat(f("filepath").split("/").filter(Boolean)).map(safe);
      var base=safe(fname), dot=base.lastIndexOf("."), path=where.concat(base).join("/"), k=2;
      while(used.has(path.toLowerCase()))path=where.concat(dot>0?base.slice(0,dot)+"_"+k+++base.slice(dot):base+"_"+k++).join("/");
      used.add(path.toLowerCase());
      var src="files/"+hash.slice(0,2)+"/"+hash;
      list.push({path:path,original_name:fname,size:f("filesize"),type:f("mimetype"),component:f("component"),area:f("filearea"),included:a.has(src)?"yes":"no",src:src,hash:hash});
    }
    function q(v){v=String(v);return /[",\r\n]/.test(v)?'"'+v.replace(/"/g,'""')+'"':v;}
    var cols=["path","original_name","size","type","component","area","included"];
    var csv=[cols.join(",")].concat(list.map(function(r){return cols.map(function(c){return q(r[c]);}).join(",");})).join("\r\n")+"\r\n";
    if(target==="csv"){if(!list.length)fail("This backup lists no course files.");return new Blob([csv],{type:"text/csv"});}
    var out=new window.JSZip(), count=0;
    for(var r of list){
      if(r.included!=="yes")continue;
      var data=await a.get(r.src);
      var sha=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-1",data)),function(x){return x.toString(16).padStart(2,"0");}).join("");
      if(sha!==r.hash)fail("The stored copy of "+r.original_name+" is damaged (its checksum does not match).");
      out.file(r.path,data);count++;
    }
    if(!count)fail("This backup contains no course files (it may have been made without them).");
    out.file(used.has("files.csv")?"moodle-files-list.csv":"files.csv",csv);
    return out.generateAsync({type:"blob",compression:"DEFLATE"});
  };
})();
