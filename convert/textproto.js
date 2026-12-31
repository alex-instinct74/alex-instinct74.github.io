// Protocol Buffers text format (.pbtxt .textproto) to JSON, read on this device without the
// schema: a field written more than once becomes a list.
(function(){
  const bad=m=>{throw Error(m||'This is not a readable protocol buffer text file.');};
  const utf8=new TextDecoder(),enc=new TextEncoder();
  function parse(s){
    let p=0,depth=0,count=0;
    const space=()=>{for(;;){while(p<s.length&&/\s/.test(s[p]))p++;if(s[p]==='#'){while(p<s.length&&s[p]!=='\n')p++;continue;}return;}};
    const take=c=>{space();if(s[p]===c){p++;return true;}return false;};
    const fail=()=>bad('This file cannot be read near line '+(s.slice(0,p).split('\n').length)+'.');
    function quoted(){
      const q=s[p++],bytes=[];let run='';
      const flush=()=>{for(const b of enc.encode(run))bytes.push(b);run='';};
      const esc={n:10,r:13,t:9,a:7,b:8,f:12,v:11,'\\':92,'"':34,"'":39,'?':63};
      for(;;){
        if(p>=s.length||s[p]==='\n')fail();
        const c=s[p++];if(c===q)break;
        if(c!=='\\'){run+=c;continue;}
        flush();const e=s[p++];let m;
        if(e in esc)bytes.push(esc[e]);
        else if(/[0-7]/.test(e)){m=/^[0-7]{1,3}/.exec(s.slice(p-1,p+2))[0];bytes.push(parseInt(m,8)&255);p+=m.length-1;}
        else if(e==='x'){m=/^[0-9a-fA-F]{1,2}/.exec(s.slice(p,p+2));if(!m)fail();bytes.push(parseInt(m[0],16));p+=m[0].length;}
        else if(e==='u'||e==='U'){const n=e==='u'?4:8;m=s.slice(p,p+n);if(!new RegExp('^[0-9a-fA-F]{'+n+'}$').test(m)||parseInt(m,16)>0x10FFFF)fail();run+=String.fromCodePoint(parseInt(m,16));p+=n;flush();}
        else fail();
      }
      flush();return bytes;
    }
    function scalar(){
      space();
      if(s[p]==='"'||s[p]==="'"){
        // neighbouring strings join; bytes that are not text are written out as base64
        let bytes=[];while(s[p]==='"'||s[p]==="'"){bytes=bytes.concat(quoted());space();}
        try{return new TextDecoder('utf-8',{fatal:true}).decode(Uint8Array.from(bytes));}catch(e){return {base64:btoa(bytes.map(b=>String.fromCharCode(b)).join(''))};}
      }
      const m=/^-?\s*[A-Za-z0-9_.+-]+/.exec(s.slice(p,p+400));if(!m)fail();p+=m[0].length;
      const w=m[0].replace(/\s+/g,'');
      if(w==='true'||w==='false')return w==='true';
      if(/^-?(\d+\.?\d*([eE][+-]?\d+)?|\.\d+([eE][+-]?\d+)?)[fF]?$/.test(w)&&!/^-?0\d/.test(w)){
        const n=Number(w.replace(/[fF]$/,''));
        // very large whole numbers stay as text so no digits are lost
        return /^-?\d+$/.test(w)&&!Number.isSafeInteger(n)?w:n;
      }
      return w;
    }
    function value(){
      space();
      if(s[p]==='{'||s[p]==='<'){const close=s[p++]==='{'?'}':'>';return message(close);}
      return scalar();
    }
    function message(close){
      if(++depth>100)fail();
      const o=Object.create(null),lists=new Set();
      const add=(k,v)=>{if(++count>2e6)bad('This file has too many fields to read here.');if(!(k in o))o[k]=v;else{if(!lists.has(k)){o[k]=[o[k]];lists.add(k);}o[k].push(v);}};
      for(;;){
        space();
        if(close&&s[p]===close){p++;break;}
        if(p>=s.length){if(close)bad('This file ends early.');break;}
        const m=/^(\[[^\]\n]+\]|[A-Za-z_][A-Za-z0-9_]*)/.exec(s.slice(p,p+600));if(!m)fail();p+=m[0].length;
        const key=m[0],colon=take(':');space();
        if(s[p]==='['){
          p++;if(!(key in o))o[key]=[];else if(!lists.has(key))o[key]=[o[key]];lists.add(key);
          if(!take(']'))for(;;){o[key].push(value());if(take(']'))break;if(!take(','))fail();}
        }else{
          if(!colon&&s[p]!=='{'&&s[p]!=='<')fail();
          add(key,value());
        }
        take(',')||take(';');
      }
      depth--;return o;
    }
    return message('');
  }
  window.ConvertTextProto=async function(file){
    if(file.size>10*1024*1024)bad('This file is too large to read here.');
    const o=parse((await file.text()).replace(/^\uFEFF/,''));
    if(!Object.keys(o).length)bad('This file holds no fields.');
    return new Blob([JSON.stringify(o,null,2)],{type:'application/json'});
  };
})();
