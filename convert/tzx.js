// ZX Spectrum .tzx tape images to .tap or a CSV block list, read on this device
(function(){
  function fail(m){throw new Error(m);}
  var NAMES={16:"standard speed data",17:"turbo speed data",18:"pure tone",19:"pulse sequence",20:"pure data",21:"direct recording",24:"CSW recording",25:"generalized data",32:"pause",33:"group start",34:"group end",35:"jump",36:"loop start",37:"loop end",38:"call sequence",39:"return",40:"select",42:"stop if 48K",43:"set signal level",48:"text",49:"message",50:"archive info",51:"hardware type",53:"custom info",90:"glue"};
  function blocks(u){
    if(u.length<10||String.fromCharCode.apply(null,u.subarray(0,7))!=="ZXTape!"||u[7]!==0x1a)fail("This is not a TZX tape image.");
    if(u[8]!==1)fail("This TZX version is not supported.");
    var p=10, out=[];
    function need(n){if(p+n>u.length)fail("This tape image is cut off.");}
    function le(o,n){need(o+n);var v=0;for(var i=n-1;i>=0;i--)v=v*256+u[p+o+i];return v;}
    while(p<u.length){
      var id=u[p++], len, b={id:id};
      switch(id){
        case 0x10:b.pause=le(0,2);len=4+le(2,2);need(len);b.data=u.subarray(p+4,p+len);break;
        case 0x11:len=18+le(15,3);b.pause=le(13,2);need(len);b.data=u.subarray(p+18,p+len);break;
        case 0x12:len=4;break;
        case 0x13:len=1+2*le(0,1);break;
        case 0x14:len=10+le(7,3);b.pause=le(5,2);need(len);b.data=u.subarray(p+10,p+len);break;
        case 0x15:len=8+le(5,3);break;
        case 0x18:case 0x19:len=4+le(0,4);break;
        case 0x20:b.pause=le(0,2);len=2;break;
        case 0x21:case 0x30:len=1+le(0,1);break;
        case 0x22:case 0x25:case 0x27:len=0;break;
        case 0x23:case 0x24:len=2;break;
        case 0x26:len=2+2*le(0,2);break;
        case 0x28:case 0x32:len=2+le(0,2);break;
        case 0x2a:len=4;break;
        case 0x2b:len=5;break;
        case 0x31:len=2+le(1,1);break;
        case 0x33:len=1+3*le(0,1);break;
        case 0x35:len=20+le(16,4);break;
        case 0x5a:len=9;break;
        default:fail("This tape uses block type 0x"+id.toString(16)+", which this page does not know.");
      }
      need(len);
      if(id===0x30)b.text=String.fromCharCode.apply(null,u.subarray(p+1,p+len));
      b.size=len;p+=len;out.push(b);
    }
    return out;
  }
  function describe(d){
    var o={flag:"",file_type:"",name:"",checksum_ok:""};
    if(!d||!d.length)return o;
    o.flag=d[0];var x=0;for(var i=0;i<d.length;i++)x^=d[i];o.checksum_ok=x===0?"yes":"no";
    if(d[0]===0&&d.length===19){o.file_type=["Program","Number array","Character array","Code"][d[1]]||String(d[1]);o.name=String.fromCharCode.apply(null,d.subarray(2,12)).replace(/[^\x20-\x7e]/g,"?").replace(/ +$/,"");}
    return o;
  }
  window.ConvertTzx=async function(file,target){
    if(file.size>20*1024*1024)fail("This tape image is too large to read here.");
    var list=blocks(new Uint8Array(await file.arrayBuffer()));
    if(target==="csv"){
      var q=function(v){v=String(v);return /[",\r\n]/.test(v)?'"'+v.replace(/"/g,'""')+'"':v;};
      var rows=[["block","type_id","type","data_bytes","pause_ms","flag","file_type","name","checksum_ok","text"]].concat(list.map(function(b,i){
        var d=describe(b.data);
        return [i+1,"0x"+b.id.toString(16).padStart(2,"0"),NAMES[b.id]||"",b.data?b.data.length:"",b.pause!==undefined?b.pause:"",d.flag,d.file_type,d.name,d.checksum_ok,b.text||""];
      }));
      return new Blob([rows.map(function(r){return r.map(q).join(",");}).join("\r\n")+"\r\n"],{type:"text/csv"});
    }
    // .tap can only hold standard speed blocks played once, in order
    var custom=list.filter(function(b){return [0x11,0x12,0x13,0x14,0x15,0x18,0x19,0x23,0x24,0x26].indexOf(b.id)>=0;});
    if(custom.length)fail("This tape uses a custom loader ("+NAMES[custom[0].id]+"), which a .tap file cannot hold. Keep the .tzx, or choose CSV to list its blocks.");
    var parts=[];
    list.forEach(function(b){if(b.id===0x10&&b.data.length){parts.push(new Uint8Array([b.data.length&255,b.data.length>>8]),b.data);}});
    if(!parts.length)fail("This tape has no data blocks.");
    return new Blob(parts,{type:"application/octet-stream"});
  };
})();
