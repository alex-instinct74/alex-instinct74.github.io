// NumPy arrays, X.509 certificates and DICOM images, read on this device
(function(){
  const LIMIT=200*1024*1024;
  const csvCell=v=>{v=v===null?'':String(v);if(/^[=+@\t\r]|^-(?![\d.])/.test(v))v="'"+v;return /[",\r\n]/.test(v)?'"'+v.replace(/"/g,'""')+'"':v;};
  /* ---------- .npy ---------- */
  function npy(u8){
    if(u8.length<12||u8[0]!==0x93||String.fromCharCode(...u8.subarray(1,6))!=='NUMPY')throw Error('This is not a NumPy .npy file.');
    const v=new DataView(u8.buffer,u8.byteOffset,u8.byteLength),major=u8[6],hl=major===1?v.getUint16(8,true):v.getUint32(8,true),start=major===1?10:12;
    const head=new TextDecoder().decode(u8.subarray(start,start+hl));
    const d=/'descr':\s*'([<>|=])([biufcSUMm])(\d+)(?:\[[^\]]*\])?'/.exec(head),f=/'fortran_order':\s*(True|False)/.exec(head),s=/'shape':\s*\(([^)]*)\)/.exec(head);
    if(!d||!f||!s){if(/'descr':\s*'\|?O/.test(head))throw Error('Arrays of Python objects cannot be read safely.');throw Error('This array layout (such as a structured record type) is not supported.');}
    const little=d[1]!=='>',kind=d[2],size=+d[3]*(kind==='U'?4:1),shape=s[1].split(',').map(x=>x.trim()).filter(Boolean).map(Number);
    const n=shape.reduce((a,b)=>a*b,1);if(n>2000000)throw Error('This array has more than 2,000,000 values.');
    let o=start+hl;if(o+n*size>u8.length)throw Error('This .npy file is cut off.');
    const num=(at,k,sz)=>{
      if(k==='b')return !!u8[at];
      if(k==='f'){if(sz===4)return Math.fround(v.getFloat32(at,little));if(sz===8)return v.getFloat64(at,little);
        if(sz===2){const h=v.getUint16(at,little),e=h>>10&31,m=h&1023,sg=h>>15?-1:1;return e===31?(m?NaN:sg*Infinity):e?sg*(1+m/1024)*2**(e-15):sg*m*2**-24;}}
      if(k==='i'||k==='u'){const S=k==='i';if(sz===1)return S?v.getInt8(at):u8[at];if(sz===2)return S?v.getInt16(at,little):v.getUint16(at,little);if(sz===4)return S?v.getInt32(at,little):v.getUint32(at,little);
        if(sz===8){const b=S?v.getBigInt64(at,little):v.getBigUint64(at,little);return b>9007199254740991n||b<-9007199254740991n?b.toString():Number(b);}}
      throw Error('This number type is not supported.');
    };
    const read=at=>{
      if(kind==='S')return new TextDecoder().decode(u8.subarray(at,at+size)).replace(/\0+$/,'');
      if(kind==='U'){let t='';for(let i=0;i<size;i+=4){const c=v.getUint32(at+i,little);if(c)t+=String.fromCodePoint(c);}return t;}
      if(kind==='c')return [num(at,'f',size/2),num(at+size/2,'f',size/2)];
      if(kind==='M'||kind==='m'){const b=v.getBigInt64(at,little);return b===-9223372036854775808n?null:b.toString();}
      return num(at,kind,size);
    };
    const flat=new Array(n);for(let i=0;i<n;i++)flat[i]=read(o+i*size);
    const step=[];let acc=1;const dims=shape.map((_,i)=>i);for(const i of f[1]==='True'?dims:dims.reverse()){step[i]=acc;acc*=shape[i];}
    const build=(axis,offset)=>axis===shape.length?flat[offset]:Array.from({length:shape[axis]},(_,i)=>build(axis+1,offset+i*step[axis]));
    return {shape,dtype:d[1]+kind+d[3],data:build(0,0)};
  }
  function arrayCsv(a){
    if(a.shape.length>2)throw Error('CSV holds one or two dimensions; this array has '+a.shape.length+'. Choose JSON.');
    const rows=a.shape.length===2?a.data:a.shape.length===1?a.data.map(x=>[x]):[[a.data]];
    return rows.map(r=>r.map(x=>csvCell(Array.isArray(x)?x[0]+(x[1]<0?'':'+')+x[1]+'j':x)).join(',')).join('\r\n')+'\r\n';
  }
  const json=o=>JSON.stringify(o,(k,v)=>typeof v==='number'&&!isFinite(v)?String(v):v)+'\n';
  /* ---------- certificates ---------- */
  function tlv(u8,o,end){
    if(o+2>end)throw Error('This certificate is damaged.');
    const tag=u8[o];let len=u8[o+1],p=o+2;
    if(len&128){let k=len&127;if(!k||k>4)throw Error('This certificate is damaged.');len=0;while(k--)len=len*256+u8[p++];}
    if(p+len>end)throw Error('This certificate is damaged.');
    return {tag,start:o,body:p,end:p+len};
  }
  const kids=(u8,n)=>{const out=[];for(let o=n.body;o<n.end;){const c=tlv(u8,o,n.end);out.push(c);o=c.end;}return out;};
  function oid(b){const out=[];let v=0;for(let i=0;i<b.length;i++){v=v*128+(b[i]&127);if(!(b[i]&128)){if(!out.length){const a=v<80?Math.floor(v/40):2;out.push(a,v-a*40);}else out.push(v);v=0;}}return out.join('.');}
  const hex=b=>[...b].map(x=>x.toString(16).padStart(2,'0')).join(':').toUpperCase();
  const NAMES={'2.5.4.3':'CN','2.5.4.6':'C','2.5.4.7':'L','2.5.4.8':'ST','2.5.4.9':'STREET','2.5.4.10':'O','2.5.4.11':'OU','2.5.4.5':'serialNumber','1.2.840.113549.1.9.1':'emailAddress','0.9.2342.19200300.100.1.25':'DC'};
  const ALGS={'1.2.840.113549.1.1.1':'RSA','1.2.840.113549.1.1.4':'MD5 with RSA','1.2.840.113549.1.1.5':'SHA-1 with RSA','1.2.840.113549.1.1.11':'SHA-256 with RSA','1.2.840.113549.1.1.12':'SHA-384 with RSA','1.2.840.113549.1.1.13':'SHA-512 with RSA','1.2.840.113549.1.1.10':'RSA-PSS','1.2.840.10045.2.1':'Elliptic curve','1.2.840.10045.4.3.2':'ECDSA with SHA-256','1.2.840.10045.4.3.3':'ECDSA with SHA-384','1.2.840.10045.4.3.4':'ECDSA with SHA-512','1.3.101.112':'Ed25519','1.3.101.113':'Ed448','1.2.840.10040.4.1':'DSA'};
  const CURVES={'1.2.840.10045.3.1.7':'P-256','1.3.132.0.34':'P-384','1.3.132.0.35':'P-521','1.3.132.0.10':'secp256k1'};
  const bytesOf=(u8,n)=>u8.subarray(n.body,n.end);
  function text(u8,n){const b=bytesOf(u8,n);if(n.tag===0x1e){let s='';for(let i=0;i+1<b.length;i+=2)s+=String.fromCharCode(b[i]*256+b[i+1]);return s;}try{return new TextDecoder('utf-8',{fatal:true}).decode(b);}catch{return new TextDecoder('windows-1252').decode(b);}}
  const dn=(u8,n)=>kids(u8,n).flatMap(set=>kids(u8,set).map(pair=>{const [k,v]=kids(u8,pair),id=oid(bytesOf(u8,k));return (NAMES[id]||id)+'='+text(u8,v);})).join(', ');
  function time(u8,n){let s=text(u8,n);if(n.tag===0x17)s=(+s.slice(0,2)<50?'20':'19')+s;return s.slice(0,4)+'-'+s.slice(4,6)+'-'+s.slice(6,8)+'T'+s.slice(8,10)+':'+s.slice(10,12)+':'+s.slice(12,14)+'Z';}
  async function certificate(der){
    const root=tlv(der,0,der.length),parts=kids(der,root);
    if(root.tag!==0x30||parts.length!==3||parts[0].tag!==0x30)throw Error('This is not an X.509 certificate.');
    const t=kids(der,parts[0]),v3=t[0].tag===0xa0;if(v3)t.shift();
    if(t.length<6||t[0].tag!==2)throw Error('This is not an X.509 certificate.');
    const [serial,sig,issuer,validity,subject,spki]=t,[from,to]=kids(der,validity),[alg,key]=kids(der,spki),[algId,param]=kids(der,alg);
    const keyType=ALGS[oid(bytesOf(der,algId))]||oid(bytesOf(der,algId));
    let keyDetail='';
    if(keyType==='RSA'){const rsa=tlv(der,key.body+1,key.end),m=bytesOf(der,kids(der,rsa)[0]);let i=0;while(!m[i]&&i<m.length)i++;keyDetail=((m.length-i-1)*8+m[i].toString(2).length)+' bits';}
    else if(param&&param.tag===6)keyDetail=CURVES[oid(bytesOf(der,param))]||'';
    const out={subject:dn(der,subject),issuer:dn(der,issuer),serialNumber:hex(bytesOf(der,serial)).replace(/^00:/,''),notBefore:time(der,from),notAfter:time(der,to),version:v3?3:1,signatureAlgorithm:ALGS[oid(bytesOf(der,kids(der,sig)[0]))]||oid(bytesOf(der,kids(der,sig)[0])),publicKey:(keyType+' '+keyDetail).trim()};
    const ext=t.find(x=>x.tag===0xa3);
    if(ext)for(const e of kids(der,kids(der,ext)[0])){
      const p=kids(der,e),id=oid(bytesOf(der,p[0])),val=p[p.length-1],inner=()=>tlv(der,val.body,val.end);
      if(id==='2.5.29.17')out.subjectAltNames=kids(der,inner()).map(g=>{const b=bytesOf(der,g);if(g.tag===0x82)return 'DNS:'+text(der,g);if(g.tag===0x81)return 'email:'+text(der,g);if(g.tag===0x86)return 'URI:'+text(der,g);
        if(g.tag===0x87)return 'IP:'+(b.length===4?b.join('.'):Array.from({length:8},(_,i)=>(b[i*2]*256+b[i*2+1]).toString(16)).join(':'));return 'other';});
      if(id==='2.5.29.19'){const c=kids(der,inner());out.isCertificateAuthority=!!(c[0]&&c[0].tag===1&&der[c[0].body]);}
    }
    for(const h of ['SHA-1','SHA-256'])out[h.replace('-','').toLowerCase()+'Fingerprint']=hex(new Uint8Array(await crypto.subtle.digest(h,der)));
    return out;
  }
  function certificates(u8){
    const s=new TextDecoder('latin1').decode(u8);
    if(!s.includes('-----BEGIN')){if(u8[0]!==0x30)throw Error('This is not a certificate file.');return [u8];}
    const list=[...s.matchAll(/-----BEGIN (?:X509 |TRUSTED )?CERTIFICATE-----([\s\S]*?)-----END (?:X509 |TRUSTED )?CERTIFICATE-----/g)].map(m=>Uint8Array.from(atob(m[1].replace(/\s+/g,'')),c=>c.charCodeAt(0)));
    if(!list.length)throw Error(/PRIVATE KEY/.test(s)?'This file holds a private key, not a certificate. Keys are not read.':'No certificate found in this file.');
    if(list.length>500)throw Error('This bundle has more than 500 certificates.');
    return list;
  }
  const pem=list=>list.map(d=>{let s='';for(const b of d)s+=String.fromCharCode(b);return '-----BEGIN CERTIFICATE-----\n'+btoa(s).match(/.{1,64}/g).join('\n')+'\n-----END CERTIFICATE-----\n';}).join('');
  const out=(d,type)=>new Blob([d],{type});
  window.ConvertScience=async function(file,ext,target){
    if(file.size>LIMIT)throw Error('This file is too large to convert here.');
    const u8=new Uint8Array(await file.arrayBuffer());
    if(ext==='npy'){const a=npy(u8);return target==='csv'?out(arrayCsv(a),'text/csv'):out(json(a),'application/json');}
    if(ext==='npz'){
      let zip;try{zip=await window.JSZip.loadAsync(u8);}catch{throw Error('This is not a NumPy .npz file.');}
      const names=Object.keys(zip.files).filter(n=>n.endsWith('.npy'));if(!names.length)throw Error('This is not a NumPy .npz file.');
      const all={};let total=0;
      for(const n of names){const d=await zip.files[n].async('uint8array');total+=d.length;if(total>LIMIT)throw Error('These arrays are too large to convert here.');all[n.slice(0,-4)]=npy(d);}
      if(target==='json')return out(json(all),'application/json');
      const z=new window.JSZip();for(const [n,a] of Object.entries(all))a.shape.length>2?z.file(n+'.json',json(a)):z.file(n+'.csv',arrayCsv(a));
      return z.generateAsync({type:'blob',compression:'DEFLATE'});
    }
    const list=certificates(u8),info=[];for(const d of list)info.push(await certificate(d));
    if(target==='pem')return out(pem(list),'application/x-pem-file');
    if(target==='der'){if(list.length>1)throw Error('DER holds one certificate; this bundle has '+list.length+'.');return out(list[0],'application/pkix-cert');}
    if(target==='json')return out(JSON.stringify(info,null,2)+'\n','application/json');
    return out(info.map((c,i)=>(list.length>1?'Certificate '+(i+1)+'\n':'')+Object.entries(c).map(([k,v])=>k+': '+(Array.isArray(v)?v.join(', '):v)).join('\n')).join('\n\n')+'\n','text/plain');
  };
})();
