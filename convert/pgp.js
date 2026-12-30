// OpenPGP key and message files (.gpg, .pgp) to a JSON description. Runs only on this device.
// Nothing is decrypted, signatures are not verified, and secret key material is never written out.
(function(){
  const bad=m=>{throw new Error(m||'This is not a readable OpenPGP file.');};
  const ALGO={1:'RSA',2:'RSA (encrypt only)',3:'RSA (sign only)',16:'ElGamal',17:'DSA',18:'ECDH',19:'ECDSA',22:'EdDSA',25:'X25519',26:'X448',27:'Ed25519',28:'Ed448'};
  const CURVE={'2a8648ce3d030107':'NIST P-256','2b81040022':'NIST P-384','2b81040023':'NIST P-521','2b2403030208010107':'brainpoolP256r1','2b240303020801010b':'brainpoolP384r1','2b240303020801010d':'brainpoolP512r1','2b06010401da470f01':'Ed25519','2b060104019755010501':'Curve25519','2b8104000a':'secp256k1'};
  const hex=u=>Array.from(u,b=>b.toString(16).padStart(2,'0')).join('').toUpperCase();
  const u32=(u,o)=>u[o]*16777216+(u[o+1]<<16)+(u[o+2]<<8)+u[o+3];
  const date=s=>new Date(s*1000).toISOString().replace('.000Z','Z');
  function dearmor(u){
    if(u[0]&128)return u;
    const text=new TextDecoder().decode(u),out=[];
    for(const m of text.matchAll(/-----BEGIN PGP ([A-Z ,0-9\/]+)-----\r?\n([\s\S]*?)-----END PGP \1-----/g)){
      // skip armor headers up to the blank line, then drop the checksum line
      const body=m[2].replace(/^(?:[A-Za-z]+: [^\n]*\n)*[ \t]*\r?\n/,'').replace(/^=[A-Za-z0-9+\/]{4}\s*$/m,'').replace(/\s+/g,'');
      let raw;try{raw=atob(body);}catch(e){bad('The armored block in this file is damaged.');}
      for(let i=0;i<raw.length;i++)out.push(raw.charCodeAt(i));
    }
    if(!out.length)bad();
    return Uint8Array.from(out);
  }
  function* packets(u){
    let p=0,n=0;
    while(p<u.length){
      const c=u[p++];if(!(c&128))bad(n?'This OpenPGP file is damaged.':undefined);
      let tag,len,body;
      if(c&64){
        tag=c&63;const parts=[];
        for(;;){
          const a=u[p++];let partial=false;
          if(a<192)len=a;else if(a<224)len=(a-192)*256+u[p++]+192;else if(a===255){len=u32(u,p);p+=4;}else{len=1<<(a&31);partial=true;}
          if(!(p+len<=u.length))bad('This OpenPGP file is cut off.');
          parts.push(u.subarray(p,p+len));p+=len;
          if(!partial)break;
        }
        if(parts.length===1)body=parts[0];else{body=new Uint8Array(parts.reduce((s,x)=>s+x.length,0));let o=0;for(const x of parts){body.set(x,o);o+=x.length;}}
      }else{
        tag=(c>>2)&15;const t=c&3;
        if(t===0)len=u[p++];else if(t===1){len=u[p]*256+u[p+1];p+=2;}else if(t===2){len=u32(u,p);p+=4;}else len=u.length-p;
        if(!(p+len<=u.length))bad('This OpenPGP file is cut off.');
        body=u.subarray(p,p+len);p+=len;
      }
      if(++n>100000)bad('This file has too many parts to list.');
      yield [tag,body];
    }
  }
  async function key(b,secret){
    const k={version:b[0]};
    if(b[0]!==4){k.note='Version '+b[0]+' keys are listed without details.';return k;}
    const algo=b[5];k.created=u32(b,1);k.algorithm=ALGO[algo]||'algorithm '+algo;
    let o=6;
    const mpi=()=>{const bits=b[o]*256+b[o+1];o+=2+Math.ceil(bits/8);return bits;};
    if([18,19,22].includes(algo)){
      const n=b[o],id=hex(b.subarray(o+1,o+1+n)).toLowerCase();o+=1+n;k.curve=CURVE[id]||id;mpi();if(algo===18)o+=1+b[o];
    }else if([1,2,3,16,17].includes(algo)){
      k.bits=mpi();for(let i=1;i<(algo===17?4:algo===16?3:2);i++)mpi();
    }else if({25:32,26:56,27:32,28:57}[algo])o+={25:32,26:56,27:32,28:57}[algo];
    else o=secret?-1:b.length;
    if(o<0||o>b.length||o>65535){k.note='No fingerprint: this key type is not recognized.';return k;}
    const pub=new Uint8Array(3+o);pub.set([0x99,o>>8,o&255]);pub.set(b.subarray(0,o),3);
    k.fingerprint=hex(new Uint8Array(await crypto.subtle.digest('SHA-1',pub)));
    k.key_id=k.fingerprint.slice(-16);
    return k;
  }
  function signature(b){
    const s={version:b[0]};
    if(b[0]===3){s.type=b[2];s.created=u32(b,3);s.issuer=hex(b.subarray(7,15));s.algorithm=ALGO[b[15]];return s;}
    if(b[0]!==4)return s;
    s.type=b[1];s.algorithm=ALGO[b[2]]||'algorithm '+b[2];
    let o=4;
    for(let area=0;area<2;area++){
      const end=o+2+b[o]*256+b[o+1];o+=2;
      while(o<end&&o<b.length){
        let n=b[o++];if(n>=192&&n<255)n=(n-192)*256+b[o++]+192;else if(n===255){n=u32(b,o);o+=4;}
        const t=b[o]&127,d=b.subarray(o+1,o+n);o+=n||1;
        if(t===2&&area===0)s.created=u32(d,0);
        else if(t===9&&area===0)s.keyLifetime=u32(d,0);
        else if(t===16)s.issuer=hex(d);
        else if(t===33)s.issuerFingerprint=hex(d.subarray(1));
        else if(t===25&&area===0)s.primary=!!d[0];
      }
      o=end;
    }
    if(!s.issuer&&s.issuerFingerprint)s.issuer=s.issuerFingerprint.slice(-16);
    return s;
  }
  async function describe(u){
    const keys=[],messages={encrypted_for:[],signatures:[]};let primary=null,current=null,uid=null,parts=0,other=false;
    for(const [tag,b] of packets(u)){
      parts++;
      if(tag===6||tag===5){primary={...await key(b,tag===5),secret_key_included:tag===5,user_ids:[],subkeys:[]};keys.push(primary);current=primary;uid=null;}
      else if((tag===14||tag===7)&&primary){current=await key(b,tag===7);primary.subkeys.push(current);uid=null;}
      else if(tag===13&&primary){uid=new TextDecoder().decode(b);primary.user_ids.push(uid);current=primary;}
      else if(tag===17&&primary){uid=null;current=null;primary.photo_ids=(primary.photo_ids||0)+1;}
      else if(tag===2){
        const s=signature(b);
        if(!primary){messages.signatures.push({signer_key_id:s.issuer,algorithm:s.algorithm,created:s.created?date(s.created):undefined});continue;}
        if(!current)continue;
        const own=s.issuer&&s.issuer===primary.key_id;
        if(own&&(s.type===0x20||s.type===0x28))current.revoked=true;
        if(own&&s.type===0x30&&uid!==null)(primary.revoked_user_ids=primary.revoked_user_ids||[]).push(uid);
        // the newest self-signature decides when the key expires
        if(own&&[0x10,0x11,0x12,0x13,0x18,0x1f].includes(s.type)&&(s.created||0)>=(current.signed||0)){current.signed=s.created||0;current.lifetime=s.keyLifetime;}
      }
      else if(tag===1){const v3=b[0]===3;const id=v3?hex(b.subarray(1,9)):'';messages.encrypted_for.push({key_id:/^0+$/.test(id)?'hidden recipient':id||'not listed',algorithm:v3?ALGO[b[9]]:undefined});}
      else if(tag===3)messages.password_protected=true;
      else if(tag===9||tag===18||tag===20)messages.encrypted=true;
      else if(tag===8)messages.compressed=true;
      else if(tag===11){messages.literal_file={name:new TextDecoder().decode(b.subarray(2,2+b[1])),bytes:Math.max(0,b.length-6-b[1])};}
      else if(tag!==4&&tag!==10&&tag!==12&&tag!==19&&tag!==21)other=true;
    }
    if(!parts)bad();
    const finish=k=>{
      if(k.created!==undefined){if(k.lifetime)k.expires=date(k.created+k.lifetime);k.created=date(k.created);}
      delete k.signed;delete k.lifetime;if(k.subkeys)k.subkeys.forEach(finish);
    };
    keys.forEach(finish);
    const out={note:'Read only: nothing was decrypted and no signature was verified.'};
    if(keys.length)out.keys=keys;
    else{
      if(!messages.encrypted_for.length)delete messages.encrypted_for;
      if(!messages.signatures.length)delete messages.signatures;
      if(!Object.keys(messages).length)bad(other?'No keys or message details were found in this file.':undefined);
      out.message=messages;
    }
    return out;
  }
  window.ConvertPgp=async function(file){
    if(file.size>20*1024*1024)bad('This file is too large to inspect in a browser (20 MB limit).');
    const out=await describe(dearmor(new Uint8Array(await file.arrayBuffer())));
    return new Blob([JSON.stringify(out,null,2)],{type:'application/json'});
  };
})();
