// Smile (Jackson binary JSON) to JSON, read on this device
(function(){
  function fail(m){throw new Error(m||"This Smile file is damaged or cut off.");}
  function Raw(s){this.s=s;}
  function Obj(){this.p=[];}
  function read(u){
    var p=0, n=u.length, names, values, sharedNames, sharedValues, count=0;
    var text=new TextDecoder("utf-8",{fatal:true});
    function byte(){if(p>=n)fail();return u[p++];}
    function header(){
      if(u[p]!==0x3a||u[p+1]!==0x29||u[p+2]!==0x0a||p+4>n)fail("This is not a Smile file (the :) header is missing).");
      var f=u[p+3];if(f>>4)fail("This Smile version is not supported.");
      sharedNames=!!(f&1);sharedValues=!!(f&2);names=[];values=[];p+=4;
    }
    function str(len){if(p+len>n)fail();var s;try{s=text.decode(u.subarray(p,p+len));}catch(e){fail("A text value is not valid UTF-8.");}p+=len;return s;}
    function long(){var e=u.indexOf(0xfc,p);if(e<0)fail();var s=str(e-p);p++;return s;}
    function vint(){
      var v=0n;
      for(var i=0;i<11;i++){var b=byte();if(b&0x80)return (v<<6n)|BigInt(b&0x3f);v=(v<<7n)|BigInt(b);}
      fail();
    }
    function zig(v){return (v&1n)?-((v+1n)>>1n):v>>1n;}
    function length(){var v=vint();if(v>BigInt(n))fail();return Number(v);}
    function packed(len){
      var full=Math.floor(len/7), rest=len%7, out=new Uint8Array(len), o=0;
      for(var c=0;c<=full;c++){
        var r=c<full?7:rest;if(!r)break;
        var v=0n;for(var i=0;i<r;i++)v=(v<<7n)|BigInt(byte()&0x7f);
        v=(v<<BigInt(c<full?7:r))|BigInt(byte()&(c<full?0x7f:(1<<r)-1));
        for(var k=r-1;k>=0;k--)out[o++]=Number((v>>BigInt(8*k))&255n);
      }
      return out;
    }
    function signed(b){var v=0n;for(var x of b)v=(v<<8n)|BigInt(x);if(b.length&&b[0]&0x80)v-=1n<<BigInt(8*b.length);return v;}
    function floating(len,bits){
      var v=0n;for(var i=0;i<len;i++)v=(v<<7n)|BigInt(byte()&0x7f);
      var d=new DataView(new ArrayBuffer(8));
      d.setBigUint64(0,BigInt.asUintN(64,v));
      var x=bits===32?(d.setUint32(0,Number(BigInt.asUintN(32,v))),d.getFloat32(0)):d.getFloat64(0);
      if(!Number.isFinite(x))fail("This file holds NaN or Infinity, which JSON cannot store.");
      return Object.is(x,-0)?new Raw("-0.0"):x;
    }
    function base64(b){var s="";for(var i=0;i<b.length;i+=32768)s+=String.fromCharCode.apply(null,b.subarray(i,i+32768));return btoa(s);}
    function remember(table,s){if(table.length>=1024)table.length=0;table.push(s);}
    function ref(table,i){if(i>=table.length)fail("A back-reference points outside the table.");return table[i];}
    function value(t,depth){
      if(++count>3e6||depth>500)fail("This file is too large or too deeply nested to read here.");
      if(t>=0x01&&t<=0x1f){if(!sharedValues)fail();return ref(values,t-1);}
      if(t>=0x40&&t<=0xbf){
        var len=(t&0x1f)+(t<0x60?1:t<0x80?33:t<0xa0?2:34), s=str(len);
        if(sharedValues)remember(values,s);return s;
      }
      if(t>=0xc0&&t<=0xdf)return Number(zig(BigInt(t&0x1f)));
      if(t>=0xec&&t<=0xef){if(!sharedValues)fail();return ref(values,((t&3)<<8)|byte());}
      switch(t){
        case 0x20:return "";
        case 0x21:return null;
        case 0x22:return false;
        case 0x23:return true;
        case 0x24:case 0x25:var i=zig(vint());return new Raw(i.toString());
        case 0x26:return new Raw(signed(packed(length())).toString());
        case 0x28:return floating(5,32);
        case 0x29:return floating(10,64);
        case 0x2a:
          var scale=Number(zig(vint())), v=signed(packed(length()));
          if(Math.abs(scale)>100000)fail();
          var neg=v<0n, d=(neg?-v:v).toString();
          if(scale>0){d=d.padStart(scale+1,"0");d=d.slice(0,-scale)+"."+d.slice(-scale);}
          else if(scale<0&&v!==0n)d+="e"+(-scale);
          return new Raw((neg?"-":"")+d);
        case 0xe0:case 0xe4:return long();
        case 0xe8:return base64(packed(length()));
        case 0xfd:var l=length();if(p+l>n)fail();p+=l;return base64(u.subarray(p-l,p));
        case 0xf8:var a=[];for(var x=byte();x!==0xf9;x=byte())a.push(value(x,depth+1));return a;
        case 0xfa:
          var o=new Obj();
          for(var k=byte();k!==0xfb;k=byte()){var name=key(k);o.p.push([name,value(byte(),depth+1)]);}
          return o;
      }
      fail("This file uses a reserved Smile token.");
    }
    function key(t){
      var s;
      if(t===0x20)return "";
      if(t>=0x30&&t<=0x33){if(!sharedNames)fail();return ref(names,((t&3)<<8)|byte());}
      if(t>=0x40&&t<=0x7f){if(!sharedNames)fail();return ref(names,t&0x3f);}
      if(t===0x34)s=long();
      else if(t>=0x80&&t<=0xbf)s=str((t&0x3f)+1);
      else if(t>=0xc0&&t<=0xf7)s=str(t-0xc0+2);
      else fail();
      if(sharedNames)remember(names,s);
      return s;
    }
    var docs=[];header();
    while(p<n){
      if(u[p]===0xff){p++;continue;}
      if(u[p]===0x3a){header();continue;}
      docs.push(value(byte(),0));
    }
    if(!docs.length)fail("This Smile file holds no value.");
    return docs.length===1?docs[0]:docs;
  }
  function write(v,pad,out){
    var inner=pad+"  ";
    if(v instanceof Raw)out.push(v.s);
    else if(v instanceof Obj||Array.isArray(v)){
      var obj=v instanceof Obj, list=obj?v.p:v;
      if(!list.length){out.push(obj?"{}":"[]");return;}
      out.push(obj?"{":"[");
      list.forEach(function(e,i){
        out.push((i?",\n":"\n")+inner);
        if(obj)out.push(JSON.stringify(e[0])+": ");
        write(obj?e[1]:e,inner,out);
      });
      out.push("\n"+pad+(obj?"}":"]"));
    }else out.push(JSON.stringify(v));
  }
  window.ConvertSmile=async function(file){
    if(file.size>20*1024*1024)fail("This file is too large to read here.");
    var out=[];write(read(new Uint8Array(await file.arrayBuffer())),"",out);out.push("\n");
    return new Blob(out,{type:"application/json"});
  };
})();
