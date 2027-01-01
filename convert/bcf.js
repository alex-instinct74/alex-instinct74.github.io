// BCF (binary VCF) to VCF or CSV, read on this device
(function(){
  function fail(m){throw new Error(m);}
  var LIMIT=150*1024*1024;
  async function unbgzf(u){
    if(u[0]!==0x1f||u[1]!==0x8b)return u;
    var parts=[], total=0, p=0, v=new DataView(u.buffer,u.byteOffset,u.byteLength), last=-1;
    while(p<u.length){
      if(p+18>u.length||u[p]!==0x1f||u[p+1]!==0x8b||!(u[p+3]&4))fail("This BCF file's BGZF blocks are damaged or cut off.");
      var xlen=v.getUint16(p+10,true), size=0;
      for(var q=p+12;q+4<=p+12+xlen;q+=4+v.getUint16(q+2,true))if(u[q]===66&&u[q+1]===67)size=v.getUint16(q+4,true)+1;
      if(!size||p+size>u.length)fail("This BCF file is cut off.");
      var want=v.getUint32(p+size-4,true);
      var out=new Uint8Array(await new Response(new Blob([u.subarray(p+12+xlen,p+size-8)]).stream().pipeThrough(new DecompressionStream("deflate-raw"))).arrayBuffer());
      if(out.length!==want)fail("A compressed block in this BCF file is damaged.");
      parts.push(out);total+=out.length;last=want;p+=size;
      if(total>LIMIT)fail("This BCF file is too large to unpack here.");
    }
    if(last!==0)fail("This BCF file has no end-of-file block, so it was probably cut off.");
    var all=new Uint8Array(total), o=0;parts.forEach(function(x){all.set(x,o);o+=x.length;});
    return all;
  }
  function g(x){
    if(!isFinite(x))return isNaN(x)?"nan":x>0?"inf":"-inf";
    if(x===0)return Object.is(x,-0)?"-0":"0";
    var e=Number(x.toExponential(5).split("e")[1]);
    if(e<-4||e>=6){var m=x.toExponential(5).split("e");return m[0].replace(/\.?0+$/,"")+"e"+(e<0?"-":"+")+String(Math.abs(e)).padStart(2,"0");}
    var s=x.toFixed(Math.max(0,5-e));return s.indexOf(".")<0?s:s.replace(/\.?0+$/,"");
  }
  window.ConvertBcf=async function(file,target){
    if(file.size>40*1024*1024)fail("This BCF file is too large to read here.");
    var u=await unbgzf(new Uint8Array(await file.arrayBuffer())), v=new DataView(u.buffer,u.byteOffset,u.byteLength), p=0;
    if(u.length<9||u[0]!==66||u[1]!==67||u[2]!==70||u[3]!==2)fail("This is not a BCF2 file.");
    var text=new TextDecoder(), hl=v.getUint32(5,true);
    if(9+hl>u.length)fail("The BCF header is cut off.");
    var header=text.decode(u.subarray(9,9+hl)).replace(/\0+$/,"").replace(/\n$/,"");
    var dict=["PASS"], contigs=[], flags=new Set(), samples=[], next=1;
    var lines=header.split("\n");
    lines.forEach(function(l){
      var m=/^##(FILTER|INFO|FORMAT|contig)=<(.*)>$/.exec(l);
      if(!m){if(l.indexOf("#CHROM")===0)samples=l.split("\t").slice(9);return;}
      var id=/(?:^|,)ID=([^,]+)/.exec(m[2]), ix=/,IDX=(\d+)$/.exec(m[2]);
      if(!id)return;
      if(m[1]==="contig"){if(ix)contigs[+ix[1]]=id[1];else contigs.push(id[1]);return;}
      if(m[1]==="INFO"&&/(?:^|,)Type=Flag(?:,|$)/.test(m[2]))flags.add(id[1]);
      if(ix)dict[+ix[1]]=id[1];else if(dict.indexOf(id[1])<0)dict.push(id[1]);
    });
    var end=0;
    function need(n){if(p+n>end)fail("A BCF record is damaged or cut off.");}
    var SIZE={1:1,2:2,3:4,5:4,7:1};
    function desc(){
      need(1);var b=u[p++], n=b>>4, t=b&15;
      if(n===15){var d=desc();n=scalar(d);}
      if(t&&!SIZE[t])fail("A BCF record uses an unknown value type.");
      if(!(n>=0&&n<=1<<24))fail("A BCF record has a damaged length.");
      return {t:t,n:n};
    }
    function int(t){need(SIZE[t]);var x=t===1?v.getInt8(p):t===2?v.getInt16(p,true):v.getInt32(p,true);p+=SIZE[t];return x;}
    function scalar(d){if(d.n!==1||d.t<1||d.t>3)fail("A BCF record is damaged.");return int(d.t);}
    var LOW={1:-128,2:-32768,3:-2147483648};
    function string(n){need(n);var s=text.decode(u.subarray(p,p+n));p+=n;return s.replace(/\0+$/,"");}
    // returns the printed form of n values of type t
    function values(t,n){
      if(!t||!n)return ".";
      if(t===7)return string(n)||".";
      var out=[], done=false;
      for(var i=0;i<n;i++){
        if(t===5){need(4);var raw=v.getUint32(p,true), f=v.getFloat32(p,true);p+=4;if(raw===0x7f800002)done=true;if(!done)out.push(raw===0x7f800001?".":g(f));}
        else{var x=int(t);if(x===LOW[t]+1)done=true;if(!done)out.push(x===LOW[t]?".":String(x));}
      }
      return out.join(",")||".";
    }
    function genotype(t,n){
      if(t<1||t>3)return values(t,n);
      var s="", done=false;
      for(var i=0;i<n;i++){
        var x=int(t);if(x===LOW[t]+1)done=true;if(done)continue;
        var missing=x===LOW[t]||(x>>1)===0;
        s+=(i?(x&1?"|":"/"):"")+(missing?".":(x>>1)-1);
      }
      return s||".";
    }
    function key(){var i=scalar(desc());if(!dict[i])fail("A record refers to a field the header does not define.");return dict[i];}
    var rows=[];p=9+hl;
    while(p<u.length){
      if(p+32>u.length)fail("The last BCF record is cut off.");
      var ls=v.getUint32(p,true), li=v.getUint32(p+4,true), shared=p+8+ls, indiv=shared+li;
      if(ls<24||indiv>u.length)fail("A BCF record is damaged or cut off.");
      var chrom=contigs[v.getInt32(p+8,true)];
      if(chrom===undefined)fail("A record refers to a contig the header does not list.");
      var pos=v.getInt32(p+12,true)+1, qraw=v.getUint32(p+20,true), qual=qraw===0x7f800001?".":g(v.getFloat32(p+20,true));
      var nInfo=v.getUint16(p+24,true), nAllele=v.getUint16(p+26,true), ns=v.getUint32(p+28,true)&0xffffff, nFmt=u[p+31];
      p+=32;end=shared;
      var d=desc(), id=d.n?string(d.n):".", alleles=[];
      for(var a=0;a<nAllele;a++){d=desc();alleles.push(string(d.n));}
      d=desc();var filt=[];for(var k=0;k<d.n;k++){var fi=int(d.t);if(!dict[fi])fail("A record refers to an unknown filter.");filt.push(dict[fi]);}
      var info=[];
      for(var i=0;i<nInfo;i++){
        var name=key();d=desc();
        if(flags.has(name)){values(d.t,d.n);info.push(name);}
        else info.push(name+"="+values(d.t,d.n));
      }
      if(p!==shared)fail("A BCF record is damaged.");
      var row=[chrom,String(pos),id||".",alleles[0]||".",alleles.slice(1).join(",")||".",qual,filt.join(";")||".",info.join(";")||"."];
      if(samples.length){
        if(ns!==samples.length)fail("A record's sample count does not match the header.");
        end=indiv;
        var names=[], cols=samples.map(function(){return [];});
        for(var f=0;f<nFmt;f++){
          var fn=key();d=desc();names.push(fn);
          for(var s=0;s<ns;s++)cols[s].push(fn==="GT"?genotype(d.t,d.n):values(d.t,d.n));
        }
        if(p!==indiv)fail("A BCF record is damaged.");
        row.push(names.join(":")||".");cols.forEach(function(c){row.push(c.join(":")||".");});
      }
      p=indiv;rows.push(row);
      if(rows.length>500000)fail("This file has too many records to convert here.");
    }
    if(target==="csv"){
      var head=["CHROM","POS","ID","REF","ALT","QUAL","FILTER","INFO"].concat(samples.length?["FORMAT"].concat(samples):[]);
      var q=function(x){return /[",\r\n]/.test(x)?'"'+x.replace(/"/g,'""')+'"':x;};
      return new Blob([[head].concat(rows).map(function(r){return r.map(q).join(",");}).join("\r\n")+"\r\n"],{type:"text/csv"});
    }
    return new Blob([lines.map(function(l){return l.replace(/,IDX=\d+>$/,">");}).join("\n")+"\n"+rows.map(function(r){return r.join("\t")+"\n";}).join("")],{type:"text/plain"});
  };
})();
