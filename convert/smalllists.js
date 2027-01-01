(function(){
  function fail(m){throw new Error(m);}
  function decode(buf){
    var u=new Uint8Array(buf), enc="utf-8";
    if(u[0]===0xff&&u[1]===0xfe)enc="utf-16le"; else if(u[0]===0xfe&&u[1]===0xff)enc="utf-16be";
    else{
      var head=String.fromCharCode.apply(null,u.subarray(0,120)), m=/^(?:\xEF\xBB\xBF)?<\?xml[^>]*encoding=["']([A-Za-z0-9._-]+)["']/.exec(head);
      if(m)enc=m[1];
    }
    try{return new TextDecoder(enc,{fatal:true}).decode(u);}catch(e){fail("The text encoding of this file could not be read. Save it as UTF-8.");}
  }
  function out(data,type){return new Blob([data],{type:type});}
  function csvOut(rows){
    return rows.map(function(r){return r.map(function(v){v=v==null?"":String(v);return /[",\r\n]/.test(v)?'"'+v.replace(/"/g,'""')+'"':v;}).join(",");}).join("\r\n")+"\r\n";
  }
  function b4s(text){
    if(/<!DOCTYPE/i.test(text))fail("Playlists with a DTD are not supported.");
    var d=new DOMParser().parseFromString(text.replace(/^\s*<\?xml[^>]*\?>/,""),"application/xml");
    if(d.getElementsByTagName("parsererror").length)fail("This .b4s playlist is not well-formed XML.");
    var root=d.documentElement; if(root.nodeName!=="WinampXML")fail("Not a Winamp .b4s playlist.");
    var list=root.getElementsByTagName("playlist")[0];
    var tracks=Array.from(root.getElementsByTagName("entry")).map(function(e){
      var p=e.getAttribute("Playstring")||e.getAttribute("playstring"); if(!p)fail("A playlist entry has no Playstring location.");
      var get=function(n){var c=Array.from(e.children).find(function(x){return x.nodeName===n;});return c?c.textContent.trim():"";};
      var ms=get("Length");
      return {location:p.replace(/^file:/i,"").replace(/[\r\n]/g,""),title:get("Name").replace(/[\r\n]+/g," "),seconds:/^\d+$/.test(ms)?Number(ms)/1000:null};
    });
    if(!tracks.length)fail("This playlist has no entries.");
    return {title:list?list.getAttribute("label")||"":"",tracks:tracks};
  }
  function tgf(text){
    var nodes=[], ids=new Map(), edges=[], inEdges=false;
    text.split(/\r\n|\r|\n/).forEach(function(raw,n){
      var l=raw.trim(); if(!l)return;
      if(l==="#"){if(inEdges)fail("This TGF file has two # separator lines.");inEdges=true;return;}
      if(!inEdges){
        var m=/^(\S+)(?:\s+(.*))?$/.exec(l);
        if(ids.has(m[1]))fail("Node "+m[1]+" is listed twice (line "+(n+1)+").");
        ids.set(m[1],nodes.length);nodes.push({id:m[1],label:m[2]||""});
      }else{
        var e=/^(\S+)\s+(\S+)(?:\s+(.*))?$/.exec(l);
        if(!e||!ids.has(e[1])||!ids.has(e[2]))fail("Edge on line "+(n+1)+" does not join two listed nodes.");
        edges.push({source:e[1],target:e[2],label:e[3]||""});
      }
    });
    if(!inEdges)fail("Not a Trivial Graph Format file: the # line between nodes and edges is missing.");
    if(!nodes.length)fail("This graph has no nodes.");
    return {nodes:nodes,edges:edges,ids:ids};
  }
  function xml(s){return s.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g,"").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;");}
  function dq(s){return '"'+s.replace(/\\/g,"\\\\").replace(/"/g,'\\"')+'"';}
  window.ConvertSmallLists=async function(file,target){
    var ext=file.name.split(".").pop().toLowerCase(), text=decode(await file.arrayBuffer());
    if(ext==="b4s"){
      var p=b4s(text);
      if(target==="m3u")return out("#EXTM3U\n"+p.tracks.map(function(t){return "#EXTINF:"+(t.seconds==null?-1:Math.round(t.seconds))+","+t.title+"\n"+t.location+"\n";}).join(""),"audio/x-mpegurl");
      if(target==="csv")return out(csvOut([["title","location","seconds"]].concat(p.tracks.map(function(t){return [t.title,t.location,t.seconds];}))),"text/csv");
      return out(JSON.stringify(p,null,2),"application/json");
    }
    var g=tgf(text);
    if(target==="dot")return out("digraph tgf {\n"+g.nodes.map(function(n){return "  "+dq(n.id)+(n.label?" [label="+dq(n.label)+"]":"")+";\n";}).join("")+g.edges.map(function(e){return "  "+dq(e.source)+" -> "+dq(e.target)+(e.label?" [label="+dq(e.label)+"]":"")+";\n";}).join("")+"}\n","text/vnd.graphviz");
    if(target==="graphml")return out('<?xml version="1.0" encoding="UTF-8"?>\n<graphml xmlns="http://graphml.graphdrawing.org/xmlns">\n <key id="n" for="node" attr.name="label" attr.type="string"/>\n <key id="e" for="edge" attr.name="label" attr.type="string"/>\n <graph edgedefault="directed">\n'+g.nodes.map(function(n){return '  <node id="'+xml(n.id)+'"><data key="n">'+xml(n.label)+'</data></node>\n';}).join("")+g.edges.map(function(e){return '  <edge source="'+xml(e.source)+'" target="'+xml(e.target)+'"><data key="e">'+xml(e.label)+'</data></edge>\n';}).join("")+" </graph>\n</graphml>\n","application/xml");
    var lab=function(id){return g.nodes[g.ids.get(id)].label;};
    return out(csvOut([["source","source_label","target","target_label","label"]].concat(g.edges.map(function(e){return [e.source,lab(e.source),e.target,lab(e.target),e.label];}))),"text/csv");
  };
})();
