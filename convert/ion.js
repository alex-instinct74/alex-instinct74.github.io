// Amazon Ion data (.ion text or binary, .10n binary) to JSON. Runs only on this device.
// Uses Amazon's ion-js reader (ion-lib.js, Apache 2.0). Types JSON lacks are written as noted below:
// timestamps and symbols become strings, blobs base64, annotations are dropped, big numbers keep every digit.
(function(){
  const bad=m=>{throw new Error(m||'This is not readable Amazon Ion data.');};
  let lib;
  const b64=u=>{let s='';for(let i=0;i<u.length;i+=32768)s+=String.fromCharCode.apply(null,u.subarray(i,i+32768));return btoa(s);};
  window.ConvertIon=async function(file){
    if(file.size>20*1024*1024)bad('This file is too large to open in a browser (20 MB limit).');
    lib=lib||await import(new URL('ion-lib.js?v=1',document.baseURI).href);
    const T=lib.IonTypes,buf=new Uint8Array(await file.arrayBuffer());
    let count=0,size=0;
    const binary=buf[0]===0xe0&&buf[1]===1&&buf[2]===0&&buf[3]===0xea;
    let reader;
    function value(type,depth,pad){
      if(++count>2000000||depth>200)bad('This file is too large or too deeply nested.');
      if(reader.isNull())return 'null';
      if(type===T.BOOL)return String(reader.booleanValue());
      if(type===T.INT)return String(reader.bigIntValue());
      if(type===T.FLOAT){const n=reader.numberValue();return Number.isFinite(n)?(Object.is(n,-0)?'-0':String(n)):JSON.stringify(String(n));}
      if(type===T.DECIMAL){
        // Ion writes exponents with d; JSON uses e
        const s=String(reader.decimalValue()).replace(/d/i,'e').replace(/\.(?=e|$)/,'');return s;
      }
      if(type===T.TIMESTAMP)return JSON.stringify(String(reader.timestampValue()));
      if(type===T.STRING||type===T.SYMBOL){const s=reader.stringValue();const q=JSON.stringify(s);size+=q.length;if(size>1e8)bad('The result would be too large.');return q;}
      if(type===T.BLOB||type===T.CLOB)return JSON.stringify(b64(reader.uInt8ArrayValue()));
      const struct=type===T.STRUCT,inner=pad+'  ',out=[];
      reader.stepIn();
      for(let t=reader.next();t!==null;t=reader.next()){
        const key=struct?JSON.stringify(String(reader.fieldName()))+': ':'';
        out.push(inner+key+value(t,depth+1,inner));
      }
      reader.stepOut();
      const open=struct?'{':'[',close=struct?'}':']';
      return out.length?open+'\n'+out.join(',\n')+'\n'+pad+close:open+close;
    }
    const tops=[];
    try{
      reader=lib.makeReader(binary?buf:new TextDecoder('utf-8',{fatal:true}).decode(buf));
      for(let t=reader.next();t!==null;t=reader.next())tops.push(value(t,0,''));
    }catch(e){if(/too large|too deeply/.test(e.message))throw e;bad();}
    if(!tops.length)bad('This file holds no Ion values.');
    // an Ion file is a stream; one value stays as it is, several become a list
    const out=tops.length===1?tops[0]:'[\n'+tops.map(s=>'  '+s.replace(/\n/g,'\n  ')).join(',\n')+'\n]';
    return new Blob([out+'\n'],{type:'application/json'});
  };
})();
