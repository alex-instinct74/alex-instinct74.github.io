// DIMACS graph files (.col, .clq), read on this device
(function(){
  function fail(m){throw new Error(m);}
  window.ConvertDimacs=async function(file,target){
    if(file.size>20*1024*1024)fail("This graph is too large to read here.");
    var u=new Uint8Array(await file.arrayBuffer());
    if(u.indexOf(0)>=0)fail("This is not a text DIMACS graph. Other programs use this ending for binary files.");
    var n=null,m=0,edges=[],weights=new Map();
    new TextDecoder().decode(u).split(/\r\n|\r|\n/).forEach(function(line,i){
      var f=line.trim().split(/\s+/),bad=function(){fail("Line "+(i+1)+" is not valid DIMACS graph text.");};
      function node(s){if(!/^\d+$/.test(s)||+s<1||+s>n)bad();return +s;}
      if(!f[0]||f[0]==="c")return;
      if(f[0]==="p"){if(n!==null||f.length!==4||!/^(edge|edges|col)$/i.test(f[1])||!/^\d+$/.test(f[2])||!/^\d+$/.test(f[3]))bad();n=+f[2];m=+f[3];if(!n||n>200000)fail("This graph has no nodes or too many to convert here.");}
      else if(f[0]==="e"){if(n===null||f.length!==3)bad();edges.push([node(f[1]),node(f[2])]);}
      else if(f[0]==="n"){if(n===null||f.length!==3||!isFinite(+f[2]))bad();weights.set(node(f[1]),f[2]);}
      else bad();
    });
    if(n===null)fail("Not a DIMACS graph: the p (problem) line is missing.");
    if(edges.length!==m&&edges.length*2!==m)fail("The file declares "+m+" edges but lists "+edges.length+", so it may be cut off.");
    function out(s,t){return new Blob([s],{type:t});}
    var ids=Array.from({length:n},function(_,i){return i+1;});
    if(target==="csv")return out("source,target\r\n"+edges.map(function(e){return e[0]+","+e[1]+"\r\n";}).join(""),"text/csv");
    if(target==="dot")return out("graph dimacs {\n"+ids.map(function(i){return "  "+i+(weights.has(i)?" [weight="+JSON.stringify(weights.get(i))+"]":"")+";\n";}).join("")+edges.map(function(e){return "  "+e[0]+" -- "+e[1]+";\n";}).join("")+"}\n","text/vnd.graphviz");
    return out('<?xml version="1.0" encoding="UTF-8"?>\n<graphml xmlns="http://graphml.graphdrawing.org/xmlns">\n <key id="w" for="node" attr.name="weight" attr.type="double"/>\n <graph edgedefault="undirected">\n'+ids.map(function(i){return weights.has(i)?'  <node id="'+i+'"><data key="w">'+Number(weights.get(i))+'</data></node>\n':'  <node id="'+i+'"/>\n';}).join("")+edges.map(function(e){return '  <edge source="'+e[0]+'" target="'+e[1]+'"/>\n';}).join("")+" </graph>\n</graphml>\n","application/xml");
  };
})();
