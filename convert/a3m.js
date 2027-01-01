// A3M and A2M protein/DNA alignments to aligned FASTA or Clustal, read on this device
(function(){
  function fail(m){throw new Error(m);}
  window.ConvertA3m=async function(file,target){
    if(file.size>20*1024*1024)fail("This alignment is too large to read here.");
    var u=new Uint8Array(await file.arrayBuffer());
    if(u.indexOf(0)>=0)fail("This file holds several alignments joined by zero bytes (or is not text). Split it into one alignment per file first.");
    var recs=[], cur=null;
    new TextDecoder().decode(u).split(/\r\n|\r|\n/).forEach(function(l,n){
      if(l[0]===">"){cur={name:l.slice(1).trim(),seq:""};recs.push(cur);return;}
      l=l.trim();if(!l||(!cur&&l[0]==="#"))return;
      if(!cur)fail("Sequence text appears before the first > header.");
      if(!/^[A-Za-z.\-*]+$/.test(l))fail("Line "+(n+1)+" has characters that do not belong in an alignment.");
      cur.seq+=l;
    });
    // ss_/sa_ records are HH-suite structure annotations, not sequences
    recs=recs.filter(function(r){return !/^(ss|sa)_/.test(r.name);});
    if(!recs.length)fail("No sequences were found.");
    var width=null;
    recs.forEach(function(r,i){
      var match=[], inserts=[""];
      for(var c of r.seq){
        if(c===".")continue;
        if(c>="a"&&c<="z")inserts[match.length]+=c;else{match.push(c);inserts.push("");}
      }
      if(width===null)width=match.length;
      if(!width||match.length!==width)fail("Sequence "+(i+1)+" has "+match.length+" match columns but the first has "+width+", so this is not a consistent alignment.");
      r.match=match;r.inserts=inserts;
    });
    var longest=new Array(width+1).fill(0);
    recs.forEach(function(r){r.inserts.forEach(function(s,k){if(s.length>longest[k])longest[k]=s.length;});});
    var total=longest.reduce(function(a,b){return a+b;},width);
    if(total*recs.length>40e6)fail("The padded alignment would be too large to build here.");
    recs.forEach(function(r){
      var s="";
      for(var k=0;k<=width;k++){s+=r.inserts[k]+"-".repeat(longest[k]-r.inserts[k].length);if(k<width)s+=r.match[k];}
      r.out=s;
    });
    if(target==="fasta")return new Blob([recs.map(function(r){return ">"+r.name+"\n"+r.out.replace(/.{1,60}/g,"$&\n");}).join("")],{type:"text/plain"});
    var seen=new Set(), ids=recs.map(function(r){
      var base=r.name.split(/\s+/)[0]||"seq", id=base, k=2;
      while(seen.has(id))id=base+"_"+(k++);
      seen.add(id);return id;
    });
    var pad=ids.reduce(function(a,b){return Math.max(a,b.length);},0)+2, out="CLUSTAL W multiple sequence alignment\n\n";
    for(var p=0;p<total;p+=60){
      out+="\n"+recs.map(function(r,i){return ids[i].padEnd(pad)+r.out.slice(p,p+60)+"\n";}).join("");
      if(out.length>60e6)fail("The Clustal output would be too large to build here.");
    }
    return new Blob([out],{type:"text/plain"});
  };
})();
