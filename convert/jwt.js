// JSON Web Tokens (.jwt) to readable JSON. Decodes only: signatures are NOT checked. Runs only on this device.
(function(){
  const bad=m=>{throw new Error(m||'This is not a readable JSON Web Token.');};
  function part(s,label){
    if(!/^[A-Za-z0-9_-]+={0,2}$/.test(s))bad('The '+label+' of this token is not valid base64url.');
    let t;try{const b=atob(s.replace(/-/g,'+').replace(/_/g,'/'));t=new TextDecoder('utf-8',{fatal:true}).decode(Uint8Array.from(b,c=>c.charCodeAt(0)));}catch(e){bad('The '+label+' of this token could not be decoded.');}
    return t;
  }
  const json=t=>{try{return JSON.parse(t);}catch(e){return undefined;}};
  window.ConvertJwt=async function(file){
    if(file.size>1024*1024)bad('This file is too large for a token.');
    const token=(await file.text()).replace(/^\uFEFF/,'').trim().replace(/^Bearer\s+/i,'');
    const p=token.split('.');
    if(p.length!==3&&p.length!==5)bad();
    const head=part(p[0],'header'),h=json(head);
    if(!h||typeof h!=='object'||Array.isArray(h))bad('The header of this token is not a JSON object.');
    // decoded text is placed as it is, so long numbers keep every digit
    const out=['"header": '+head.trim()];
    if(p.length===5){
      out.push('"note": "This token is encrypted (JWE). Only its header can be read without the key."');
    }else{
      const body=p[1]?part(p[1],'payload'):'',v=json(body);
      out.push('"payload": '+(v!==undefined?body.trim():JSON.stringify(body)));
      const times={};
      if(v&&typeof v==='object')for(const [k,label] of [['iat','issued at'],['nbf','not valid before'],['exp','expires'],['auth_time','authenticated at']])
        if(typeof v[k]==='number'&&Math.abs(v[k])<1e11)times[label]=new Date(v[k]*1000).toISOString();
      if(Object.keys(times).length)out.push('"times (UTC)": '+JSON.stringify(times));
      out.push('"signature": '+JSON.stringify(p[2]?'present, not checked':'none (unsigned token)'));
    }
    return new Blob(['{\n  '+out.join(',\n  ')+'\n}\n'],{type:'application/json'});
  };
})();
