// Tektronix oscilloscope waveforms (.isf) to CSV or a PNG trace, read on this device
(function(){
  function fail(m){throw new Error(m);}
  window.ConvertIsf=async function(file,target){
    if(file.size>80*1024*1024)fail("This waveform is too large to read here.");
    var u=new Uint8Array(await file.arrayBuffer());
    var head=new TextDecoder("latin1").decode(u.subarray(0,4096));
    var m=/:CURVE? #([1-9])/.exec(head);
    if(!m||!/^\s*:?(WFM|BYT)/i.test(head))fail("This is not a binary Tektronix .isf waveform (other programs also use that ending).");
    var nd=+m[1], at=m.index+m[0].length, len=Number(head.slice(at,at+nd));
    var start=at+nd;
    var fields={};
    (head.slice(0,m.index).match(/(?:[^;"]|"[^"]*")+/g)||[]).forEach(function(part){
      var x=/([A-Za-z_]+)\s+([\s\S]*)$/.exec(part.trim());if(x)fields[x[1].toUpperCase()]=x[2].trim().replace(/^"|"$/g,"");
    });
    function get(short){var k=Object.keys(fields).find(function(k){return k.indexOf(short)===0;});return k===undefined?undefined:fields[k];}
    function num(short){var v=get(short), n=Number(v);if(v===undefined||!isFinite(n))fail("The waveform header is missing its "+short+" value.");return n;}
    var width=num("BYT_N"), fmt=get("BN_F"), order=get("BYT_O"), kind=get("PT_F")||"Y";
    if((width!==1&&width!==2)||(fmt!=="RI"&&fmt!=="RP")||!/^BIN/i.test(get("ENC")||""))fail("This page reads 8 or 16 bit binary integer waveforms only.");
    if(width===2&&order!=="MSB"&&order!=="LSB")fail("The waveform header does not say the byte order.");
    if(kind!=="Y"&&kind!=="ENV")fail("This page reads Y and envelope waveforms only.");
    if(!Number.isInteger(len)||len%width||start+len>u.length)fail("This waveform is cut off.");
    if(u.length-start-len>2)fail("This file holds more data after the first waveform, which this page does not read.");
    var n=len/width, dv=new DataView(u.buffer,start,len), lsb=order==="LSB";
    if(!n||n!==num("NR_P"))fail("The number of samples does not match the header.");
    if(kind==="ENV"&&n%2)fail("An envelope waveform needs pairs of samples.");
    var xi=num("XIN"), xz=num("XZE"), po=num("PT_O"), ym=num("YMU"), yo=num("YOF"), yz=num("YZE");
    function y(i){var raw=width===1?(fmt==="RI"?dv.getInt8(i):dv.getUint8(i)):(fmt==="RI"?dv.getInt16(i*2,lsb):dv.getUint16(i*2,lsb));return yz+ym*(raw-yo);}
    function x(i){return xz+xi*(i-po);}
    function f(v){return String(+v.toPrecision(12));}
    var env=kind==="ENV", rows=env?n/2:n;
    function row(i){if(!env)return [x(i),y(i)];var a=y(2*i),b=y(2*i+1);return [x(2*i),Math.min(a,b),Math.max(a,b)];}
    var xu=get("XUN")||"x", yu=get("YUN")||"y";
    if(target==="png"){
      var W=1200,H=520,L=90,B=40,T=30,lo=Infinity,hi=-Infinity;
      for(var i=0;i<rows;i++){var r=row(i);lo=Math.min(lo,r[1]);hi=Math.max(hi,r[r.length-1]);}
      if(hi===lo){hi+=1;lo-=1;}
      var c=document.createElement("canvas");c.width=W;c.height=H;var g=c.getContext("2d");
      g.fillStyle="#fff";g.fillRect(0,0,W,H);g.font="13px sans-serif";g.fillStyle="#222";g.strokeStyle="#ddd";
      var pw=W-L-20,ph=H-T-B,py=function(v){return T+ph-(v-lo)/(hi-lo)*ph;};
      for(var k=0;k<=5;k++){var v=lo+(hi-lo)*k/5,yy=py(v);g.beginPath();g.moveTo(L,yy);g.lineTo(L+pw,yy);g.stroke();g.fillText(String(+v.toPrecision(4))+" "+yu,6,yy+4);}
      var t0=row(0)[0],t1=row(rows-1)[0];
      for(k=0;k<=5;k++){var xx=L+pw*k/5;g.beginPath();g.moveTo(xx,T);g.lineTo(xx,T+ph);g.stroke();g.fillText(String(+(t0+(t1-t0)*k/5).toPrecision(4))+" "+xu,Math.min(xx-14,W-70),H-16);}
      g.fillText(get("WFI")||"",L,18);
      g.strokeStyle="#1456a0";g.beginPath();
      // one vertical min-to-max stroke per pixel column keeps short spikes visible
      var cols=Math.min(pw,rows);
      for(var col=0;col<cols;col++){
        var a=Math.floor(col*rows/cols),b=Math.max(a+1,Math.floor((col+1)*rows/cols)),mn=Infinity,mx=-Infinity;
        for(i=a;i<b;i++){r=row(i);mn=Math.min(mn,r[1]);mx=Math.max(mx,r[r.length-1]);}
        var X=L+(cols>1?col*pw/(cols-1):0);
        if(col===0)g.moveTo(X,py(mn));else g.lineTo(X,py(mn));g.lineTo(X,py(mx));
      }
      g.stroke();
      return new Promise(function(ok,no){c.toBlob(function(b){b?ok(b):no(new Error("The trace could not be drawn."));},"image/png");});
    }
    var cell=function(s){return /[",\r\n]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s;};
    var parts=[[cell("time_"+xu)].concat(env?[cell("min_"+yu),cell("max_"+yu)]:[cell("value_"+yu)]).join(",")+"\r\n"], chunk="";
    for(var i=0;i<rows;i++){chunk+=row(i).map(f).join(",")+"\r\n";if(chunk.length>1<<20){parts.push(chunk);chunk="";}}
    parts.push(chunk);
    return new Blob(parts,{type:"text/csv"});
  };
})();
