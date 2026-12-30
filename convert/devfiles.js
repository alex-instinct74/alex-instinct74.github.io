// Certificates, binary data, shortcuts, web archives and config files, read on this device
(function(){
  const LIMIT=50*1024*1024;
  const bad=m=>{throw Error(m||'This file is damaged or not in the expected format.');};
  const out=(t,type)=>new Blob([t],{type});
  const json=o=>out(JSON.stringify(o,(k,v)=>typeof v==='number'&&!isFinite(v)?String(v):typeof v==='bigint'?v.toString():v,2)+'\n','application/json');
  const hex=(b,sep='')=>[...b].map(x=>x.toString(16).padStart(2,'0')).join(sep);
  const b64=b=>{let s='';for(let i=0;i<b.length;i+=32768)s+=String.fromCharCode(...b.subarray(i,i+32768));return btoa(s);};
  const cell=v=>{v=String(v??'');if(/^[=+\-@\t\r]/.test(v))v="'"+v;return /[",\r\n]/.test(v)?'"'+v.replace(/"/g,'""')+'"':v;};
  const csv=rows=>out(rows.map(r=>r.map(cell).join(',')).join('\r\n')+'\r\n','text/csv');
  // Windows tools often save text as UTF-16
  const decode=u8=>new TextDecoder(u8[0]===255&&u8[1]===254?'utf-16le':u8[0]===254&&u8[1]===255?'utf-16be':'utf-8').decode(u8);
  const dict=()=>Object.create(null);

  /* ---------- ASN.1 (DER and BER) ---------- */
  function node(b,o,depth){
    if(depth>40||o+2>b.length)bad();
    let p=o,tag=b[p++];const cls=tag>>6,made=!!(tag&32);let num=tag&31;if(num===31){num=0;let x;do{x=b[p++];num=num*128+(x&127);}while(x&128);}
    let len=b[p++],kids=null,end;
    if(len===128){if(!made)bad();kids=[];while(b[p]!==0||b[p+1]!==0){const k=node(b,p,depth+1);kids.push(k);p=k.end;}end=p+2;return {cls,num,made,kids,body:b.subarray(o,p),raw:b.subarray(o,end),end};}
    if(len>128){let n=len&127;if(n>4)bad();len=0;while(n--)len=len*256+b[p++];}
    end=p+len;if(len===undefined||end>b.length)bad();
    const body=b.subarray(p,end);
    if(made){kids=[];while(p<end){const k=node(b,p,depth+1);kids.push(k);p=k.end;}}
    return {cls,num,made,kids,body,raw:b.subarray(o,end),end};
  }
  const need=x=>x||bad();
  const oid=n=>{const b=n.body,parts=[];let v=0n;for(const x of b){v=v*128n+BigInt(x&127);if(!(x&128)){if(!parts.length){const first=v<80n?v/40n:2n;parts.push(first,v-first*40n);}else parts.push(v);v=0n;}}return parts.join('.');};
  const OIDS={'2.5.4.3':'CN','2.5.4.4':'SN','2.5.4.5':'serialNumber','2.5.4.6':'C','2.5.4.7':'L','2.5.4.8':'ST','2.5.4.9':'street','2.5.4.10':'O','2.5.4.11':'OU','2.5.4.12':'title','2.5.4.42':'GN','1.2.840.113549.1.9.1':'emailAddress','0.9.2342.19200300.100.1.25':'DC','0.9.2342.19200300.100.1.1':'UID',
    '1.2.840.113549.1.1.1':'RSA','1.2.840.113549.1.1.5':'SHA-1 with RSA','1.2.840.113549.1.1.10':'RSA-PSS','1.2.840.113549.1.1.11':'SHA-256 with RSA','1.2.840.113549.1.1.12':'SHA-384 with RSA','1.2.840.113549.1.1.13':'SHA-512 with RSA','1.2.840.113549.1.1.4':'MD5 with RSA','1.2.840.10045.2.1':'EC','1.2.840.10045.4.1':'SHA-1 with ECDSA','1.2.840.10045.4.3.2':'SHA-256 with ECDSA','1.2.840.10045.4.3.3':'SHA-384 with ECDSA','1.2.840.10045.4.3.4':'SHA-512 with ECDSA','1.2.840.10040.4.1':'DSA','1.2.840.10040.4.3':'SHA-1 with DSA','2.16.840.1.101.3.4.3.2':'SHA-256 with DSA','1.3.101.112':'Ed25519','1.3.101.113':'Ed448','1.2.840.10045.3.1.7':'P-256','1.3.132.0.34':'P-384','1.3.132.0.35':'P-521','1.3.132.0.10':'secp256k1'};
  const algorithm=n=>{const id=oid(need(n.kids?.[0]));return OIDS[id]||id;};
  const text=n=>n.num===30?new TextDecoder('utf-16be').decode(n.body):n.num===20?new TextDecoder('latin1').decode(n.body):new TextDecoder().decode(n.body);
  const name=n=>need(n.kids).map(set=>need(set.kids).map(a=>{const id=oid(a.kids[0]);return [OIDS[id]||id,text(a.kids[1])];})).flat();
  const nameText=list=>list.map(([k,v])=>k+'='+v).join(', ');
  const time=n=>{const s=text(n),m=s.match(n.num===23?/^(\d\d)(\d\d)(\d\d)(\d\d)(\d\d)(\d\d)?Z$/:/^(\d{4})(\d\d)(\d\d)(\d\d)(\d\d)(\d\d)?(?:\.\d+)?Z$/);if(!m)return s;const y=n.num===23?(+m[1]<50?'20':'19')+m[1]:m[1];return y+'-'+m[2]+'-'+m[3]+'T'+m[4]+':'+m[5]+':'+(m[6]||'00')+'Z';};
  const serial=n=>{let v=0n;for(const x of n.body)v=v*256n+BigInt(x);if(n.body[0]&128)v-=1n<<BigInt(n.body.length*8);return v.toString(16);};
  function altNames(n){return need(n.kids).map(k=>{if(k.num===2)return 'DNS:'+text({body:k.body});if(k.num===1)return 'email:'+text({body:k.body});if(k.num===6)return 'URI:'+text({body:k.body});if(k.num===7)return 'IP:'+(k.body.length===4?k.body.join('.'):hex(k.body).match(/..../g).join(':'));if(k.num===4)return 'DirName:'+nameText(name(k.kids[0]));return 'other';});}
  function extensions(seq){
    const o={list:[]};
    for(const e of seq.kids){const id=oid(e.kids[0]),value=e.kids[e.kids.length-1].body;o.list.push(id);
      if(id==='2.5.29.17')o.subjectAltNames=altNames(node(value,0,0));
      else if(id==='2.5.29.19'){const s=node(value,0,0);o.isCertificateAuthority=!!s.kids?.some(k=>k.num===1&&k.body[0]);}}
    return o;
  }
  function publicKey(spki){
    const [alg,bits]=need(spki.kids),type=algorithm(alg),info={type};
    if(type==='RSA'||type==='RSA-PSS'){let m=node(bits.body.subarray(1),0,0).kids[0].body;while(m.length&&!m[0])m=m.subarray(1);info.bits=m.length*8-(Math.clz32(m[0])-24);}
    if(type==='EC'&&alg.kids[1]){const id=oid(alg.kids[1]);info.curve=OIDS[id]||id;}
    return info;
  }
  async function fingerprints(der){return {sha1:hex(new Uint8Array(await crypto.subtle.digest('SHA-1',der))),sha256:hex(new Uint8Array(await crypto.subtle.digest('SHA-256',der)))};}
  async function certificate(n){
    const tbs=need(n.kids?.[0]?.kids);let i=tbs[0].cls===2?1:0;const version=i?tbs[0].kids[0].body[0]+1:1;
    const [ser,,issuer,validity,subject,spki]=tbs.slice(i),ext=tbs.find(k=>k.cls===2&&k.num===3);
    const e=ext?extensions(ext.kids[0]):{list:[]};
    return {subject:nameText(name(subject)),issuer:nameText(name(issuer)),serialNumber:serial(ser),version,notBefore:time(validity.kids[0]),notAfter:time(validity.kids[1]),publicKey:publicKey(spki),signatureAlgorithm:algorithm(n.kids[1]),subjectAltNames:e.subjectAltNames,isCertificateAuthority:e.isCertificateAuthority,extensions:e.list,...await fingerprints(n.raw)};
  }
  const pem=(der,label)=>'-----BEGIN '+label+'-----\n'+b64(der).match(/.{1,64}/g).join('\n')+'\n-----END '+label+'-----\n';
  // accept both binary DER and base64 "PEM" text
  function unarmor(u8){
    if(u8[0]===48)return u8;
    const s=decode(u8),m=s.match(/-----BEGIN ([A-Z0-9 ]+)-----([A-Za-z0-9+\/=\s]+)-----END \1-----/);
    const body=(m?m[2]:s).replace(/\s+/g,'');if(!/^[A-Za-z0-9+\/]+=*$/.test(body))bad('This is not a certificate file.');
    let raw;try{raw=atob(body);}catch{bad();}return Uint8Array.from(raw,c=>c.charCodeAt(0));
  }
  function signedData(root){
    if(!root.kids||oid(root.kids[0])!=='1.2.840.113549.1.7.2')bad('This is not a PKCS #7 signed file.');
    return need(root.kids[1]?.kids?.[0]?.kids);
  }
  async function certs(ext,u8,target){
    const der=unarmor(u8),root=node(der,0,0);
    if(ext==='p7b'||ext==='p7c'){
      const set=signedData(root).find(k=>k.cls===2&&k.num===0);const list=(set?.kids||[]).filter(k=>k.cls===0&&k.num===16);
      if(!list.length)bad('There are no certificates inside this file.');
      if(target==='pem')return out(list.map(c=>pem(c.raw,'CERTIFICATE')).join(''),'application/x-pem-file');
      return json(await Promise.all(list.map(certificate)));
    }
    if(ext==='csr'){
      const info=need(root.kids?.[0]?.kids),[version,subject,spki,attrs]=info;if(version.num!==2||!spki?.kids)bad('This is not a certificate signing request.');
      let e={list:[]};for(const a of attrs?.kids||[])if(oid(a.kids[0])==='1.2.840.113549.1.9.14'&&a.kids[1]?.kids?.[0])e=extensions(a.kids[1].kids[0]);
      return json({subject:nameText(name(subject)),publicKey:publicKey(spki),signatureAlgorithm:algorithm(root.kids[1]),subjectAltNames:e.subjectAltNames,requestedExtensions:e.list,...await fingerprints(root.raw)});
    }
    const tbs=need(root.kids?.[0]?.kids);let i=tbs[0].num===2&&!tbs[0].made?1:0;
    const signatureAlgorithm=algorithm(tbs[i]),issuer=nameText(name(tbs[i+1])),thisUpdate=time(tbs[i+2]);i+=3;
    const nextUpdate=tbs[i]&&tbs[i].cls===0&&(tbs[i].num===23||tbs[i].num===24)?time(tbs[i++]):undefined;
    const reasons=['unspecified','keyCompromise','cACompromise','affiliationChanged','superseded','cessationOfOperation','certificateHold','','removeFromCRL','privilegeWithdrawn','aACompromise'];
    const list=tbs[i]&&tbs[i].cls===0&&tbs[i].num===16?tbs[i].kids:[];
    const revoked=list.map(r=>{let reason='';for(const e of r.kids[2]?.kids||[])if(oid(e.kids[0])==='2.5.29.21')reason=reasons[node(e.kids[e.kids.length-1].body,0,0).body[0]]||'';return {serialNumber:serial(r.kids[0]),revokedAt:time(r.kids[1]),reason};});
    if(target==='csv')return csv([['serialNumber','revokedAt','reason'],...revoked.map(r=>[r.serialNumber,r.revokedAt,r.reason])]);
    return json({issuer,thisUpdate,nextUpdate,signatureAlgorithm,revoked});
  }
  /* ---------- Apple provisioning profiles ---------- */
  async function provision(u8,target,config){
    const what=config?'configuration profile':'provisioning profile';
    // configuration profiles may be plain XML; provisioning profiles are always signed
    const signed=u8[0]===0x30;
    if(config&&!signed&&new TextDecoder().decode(u8.subarray(0,6))==='bplist')bad('This profile is a binary property list. Rename it to .plist to convert it.');
    if(!signed&&!config)bad('This is not a provisioning profile.');
    const data=signed?signedData(node(u8,0,0)):null,content=signed?data[2]?.kids?.[1]?.kids?.[0]:null;if(signed&&!content)bad('This is not a '+what+'.');
    const bytes=n=>n.kids?n.kids.map(bytes).reduce((a,b)=>{const c=new Uint8Array(a.length+b.length);c.set(a);c.set(b,a.length);return c;},new Uint8Array(0)):n.body;
    const plist=new TextDecoder().decode(signed?bytes(content):u8);if(!plist.includes('<plist'))bad('This is not a '+what+'.');
    if(target==='plist')return out(plist,'application/x-plist');
    const doc=new DOMParser().parseFromString(plist,'application/xml');if(doc.getElementsByTagName('parsererror').length)bad();
    const value=(e,d)=>{if(d>40)bad();const t=e.localName,k=[...e.children];
      if(t==='dict'){const o=dict();for(let i=0;i+1<k.length;i+=2)o[k[i].textContent]=value(k[i+1],d+1);return o;}
      if(t==='array')return k.map(x=>value(x,d+1));if(t==='true')return true;if(t==='false')return false;if(t==='integer'||t==='real')return Number(e.textContent);if(t==='data')return e.textContent.replace(/\s+/g,'');return e.textContent;};
    const profile=value(need(doc.documentElement.firstElementChild),0);
    if(Array.isArray(profile.DeveloperCertificates))profile.DeveloperCertificates=await Promise.all(profile.DeveloperCertificates.map(async c=>{try{return await certificate(node(Uint8Array.from(atob(c),x=>x.charCodeAt(0)),0,0));}catch{return c;}}));
    return json(profile);
  }
  /* ---------- CBOR and UBJSON ---------- */
  const safe=b=>b<=9007199254740991n&&b>=-9007199254740991n?Number(b):b.toString();
  function reader(u8){
    const v=new DataView(u8.buffer,u8.byteOffset,u8.byteLength);let p=0,left=5000000;
    const at=n=>{if(n<0||p+n>u8.length)bad();const o=p;p+=n;return o;};
    return {u8,v,at,get p(){return p;},peek:()=>{if(p>=u8.length)bad();return u8[p];},tick(){if(--left<0)bad('This file holds too many values to convert here.');},take:n=>{const o=at(n);return u8.subarray(o,o+n);}};
  }
  function cbor(u8){
    const r=reader(u8),{v}=r,STOP=Symbol();
    const half=x=>{const e=x>>10&31,f=x&1023,s=x&32768?-1:1;return s*(e===0?f*2**-24:e===31?(f?NaN:Infinity):(1+f/1024)*2**(e-15));};
    const key=k=>typeof k==='string'?k:JSON.stringify(k);
    function item(depth,inside){
      if(depth>200)bad();r.tick();
      const head=r.u8[r.at(1)],major=head>>5,low=head&31;let n;
      if(low<24)n=BigInt(low);else if(low===24)n=BigInt(r.u8[r.at(1)]);else if(low===25){const o=r.at(2);n=BigInt(v.getUint16(o));if(major===7)return half(Number(n));}
      else if(low===26){const o=r.at(4);if(major===7)return v.getFloat32(o);n=BigInt(v.getUint32(o));}else if(low===27){const o=r.at(8);if(major===7)return v.getFloat64(o);n=v.getBigUint64(o);}
      else if(low!==31||major===0||major===1||major===6)bad();
      const open=low===31,count=()=>{if(n>BigInt(r.u8.length))bad();return Number(n);};
      if(major===0)return safe(n);if(major===1)return safe(-1n-n);
      if(major===2||major===3){
        if(open){const parts=[];for(;;){if(r.peek()===255){r.at(1);break;}if(r.peek()>>5!==major||(r.peek()&31)===31)bad();parts.push(item(depth+1,true));}return parts.join('');}
        const bytes=r.take(count());if(major===3)return new TextDecoder().decode(bytes);return hex(bytes);
      }
      if(major===4){const a=[];if(open)for(;;){const x=item(depth+1,true);if(x===STOP)break;a.push(x);}else for(let i=count();i--;)a.push(item(depth+1));return a;}
      if(major===5){const o=dict();const pair=k=>{const name=key(k),value=item(depth+1);if(name in o)bad('This CBOR map has keys that would collide in JSON.');o[name]=value;};
        if(open)for(;;){const k=item(depth+1,true);if(k===STOP)break;pair(k);}else for(let i=count();i--;)pair(item(depth+1));return o;}
      if(major===6){const inner=item(depth+1);
        if((n===2n||n===3n)&&typeof inner==='string'){const big=BigInt('0x0'+inner);return safe(n===2n?big:-1n-big);}
        return n===55799n||n===0n?inner:{tag:safe(n),value:inner};}
      if(open){if(!inside)bad();return STOP;}
      const s=Number(n);return s===20?false:s===21?true:s===22?null:s===23?null:{simple:s};
    }
    const result=item(0);if(r.p!==u8.length)bad('This is not a single CBOR document.');return result;
  }
  function ubjson(u8){
    const r=reader(u8),{v}=r,ch=()=>String.fromCharCode(r.u8[r.at(1)]);
    const fixed={Z:()=>null,T:()=>true,F:()=>false,i:()=>v.getInt8(r.at(1)),U:()=>r.u8[r.at(1)],I:()=>v.getInt16(r.at(2)),l:()=>v.getInt32(r.at(4)),L:()=>safe(v.getBigInt64(r.at(8))),d:()=>v.getFloat32(r.at(4)),D:()=>v.getFloat64(r.at(8)),C:ch,
      S:()=>string(),H:()=>string()};
    const length=()=>{let t=ch();while(t==='N')t=ch();if(!'iUIlL'.includes(t))bad();const n=Number(fixed[t]());if(!(n>=0)||n>u8.length*8)bad();return n;};
    const string=()=>new TextDecoder().decode(r.take(length()));
    function value(t,depth){
      if(depth>200)bad();r.tick();
      if(fixed[t])return fixed[t]();
      if(t!=='['&&t!=='{')bad('This is not a UBJSON file.');
      let type=null,count=null;
      if(r.peek()===36){r.at(1);type=ch();if(r.peek()!==35)bad();}
      if(r.peek()===35){r.at(1);count=length();}
      const end=t==='['?']':'}',result=t==='['?[]:dict();
      const next=()=>{let c=type||ch();while(c==='N')c=ch();return c;};
      for(let i=0;;i++){
        if(count!==null){if(i>=count)break;}else{while(r.peek()===78)r.at(1);if(String.fromCharCode(r.peek())===end){r.at(1);break;}}
        if(t==='[')result.push(value(next(),depth+1));else{const k=string();result[k]=value(next(),depth+1);}
      }
      return result;
    }
    let first=ch();while(first==='N')first=ch();const result=value(first,0);
    while(r.p<u8.length)if(ch()!=='N')bad('This is not a UBJSON file.');return result;
  }
  /* ---------- Windows .lnk shortcut ---------- */
  function lnk(u8){
    const v=new DataView(u8.buffer,u8.byteOffset,u8.byteLength);
    if(u8.length<76||v.getUint32(0,true)!==76||hex(u8.subarray(4,20))!=='0114020000000000c000000000000046')bad('This is not a Windows shortcut.');
    const flags=v.getUint32(20,true),unicode=!!(flags&128);
    const filetime=o=>{const t=v.getBigUint64(o,true);return t?new Date(Number(t/10000n)-11644473600000).toISOString():null;};
    const ansi=o=>{let e=o;while(e<u8.length&&u8[e])e++;return new TextDecoder('windows-1252').decode(u8.subarray(o,e));};
    const wide=o=>{let e=o;while(e+1<u8.length&&(u8[e]||u8[e+1]))e+=2;return new TextDecoder('utf-16le').decode(u8.subarray(o,e));};
    const result={target:null,created:filetime(28),accessed:filetime(36),modified:filetime(44),targetSize:v.getUint32(52,true),attributes:v.getUint32(24,true),showCommand:{3:'maximized',7:'minimized'}[v.getUint32(60,true)]||'normal'};
    let p=76;if(flags&1)p+=2+v.getUint16(p,true);
    if(flags&2){
      const size=v.getUint32(p,true),head=v.getUint32(p+4,true),f=v.getUint32(p+8,true),suffix=head>=36?wide(p+v.getUint32(p+32,true)):ansi(p+v.getUint32(p+24,true));
      const join=(a,b)=>b?a.replace(/\\?$/,'\\')+b:a;
      if(f&1){result.target=join(head>=36?wide(p+v.getUint32(p+28,true)):ansi(p+v.getUint32(p+16,true)),suffix);const vol=p+v.getUint32(p+12,true);result.driveSerialNumber=v.getUint32(vol+8,true).toString(16).padStart(8,'0');}
      if(f&2){const net=p+v.getUint32(p+20,true),off=v.getUint32(net+8,true),share=off>20?wide(net+v.getUint32(net+20,true)):ansi(net+off);result.networkPath=join(share,suffix);result.target=result.target||result.networkPath;}
      p+=size;
    }
    for(const [bit,key] of [[4,'description'],[8,'relativePath'],[16,'workingDirectory'],[32,'arguments'],[64,'iconLocation']]){
      if(!(flags&bit))continue;const n=v.getUint16(p,true)*(unicode?2:1);p+=2;if(p+n>u8.length)bad();
      result[key]=new TextDecoder(unicode?'utf-16le':'windows-1252').decode(u8.subarray(p,p+n));p+=n;
    }
    while(p+8<=u8.length){const size=v.getUint32(p,true);if(size<8)break;const sig=v.getUint32(p+4,true);if(sig===0xa0000001&&size>=788){const s=wide(p+268);if(s)result.environmentTarget=s;}p+=size;}
    result.target=result.target||result.environmentTarget||result.relativePath||null;
    return result;
  }
  /* ---------- WARC web archives ---------- */
  async function warc(u8,target){
    if(u8[0]===31&&u8[1]===139){
      let size=0;const parts=[];try{const reader=new Blob([u8]).stream().pipeThrough(new DecompressionStream('gzip')).getReader();for(;;){const {done,value}=await reader.read();if(done)break;if((size+=value.length)>4*LIMIT)bad('This archive is too large to unpack here.');parts.push(value);}}
      catch(e){if(/too large/.test(e.message))throw e;bad('This compressed archive cannot be read here. Unzip it to a plain .warc first.');}
      u8=new Uint8Array(await new Blob(parts).arrayBuffer());
    }
    const latin=new TextDecoder('latin1'),records=[];
    const split=(b,o)=>{for(let i=o;i<b.length;i++){if(b[i]!==10)continue;if(b[i+1]===10)return [i,i+2];if(b[i+1]===13&&b[i+2]===10)return [i,i+3];}return null;};
    const headers=s=>{const h=dict();for(const l of s.split(/\r?\n/).slice(1)){const i=l.indexOf(':');if(i>0)h[l.slice(0,i).trim().toLowerCase()]=l.slice(i+1).trim();}return h;};
    let p=0;
    while(p<u8.length){
      while(u8[p]===13||u8[p]===10)p++;if(p>=u8.length)break;
      if(latin.decode(u8.subarray(p,p+5))!=='WARC/')bad(records.length?'This web archive is damaged or cut off.':'This is not a WARC web archive.');
      const cut=split(u8,p);if(!cut)bad();const h=headers(new TextDecoder().decode(u8.subarray(p,cut[0]))),length=Number(h['content-length']);
      if(!(length>=0)||cut[1]+length>u8.length)bad('This web archive is damaged or cut off.');
      records.push({h,block:u8.subarray(cut[1],cut[1]+length)});p=cut[1]+length;if(records.length>50000)bad('This archive has too many records to convert here.');
    }
    const rows=[],files=[];
    for(const {h,block} of records){
      const type=h['warc-type'],url=(h['warc-target-uri']||'').replace(/^<|>$/g,'');let status='',mime=(h['content-type']||'').split(';')[0],body=block,inner=null;
      if((type==='response'||type==='revisit')&&latin.decode(block.subarray(0,5))==='HTTP/'){
        const cut=split(block,0),head=latin.decode(block.subarray(0,cut?cut[0]:block.length));inner=headers(head);status=head.split(/\s+/)[1]||'';mime=(inner['content-type']||'').split(';')[0];body=cut?block.subarray(cut[1]):new Uint8Array(0);
      }
      rows.push([type,url,h['warc-date'],status,mime,body.length]);
      if(target==='zip'&&(type==='response'||type==='resource'))files.push({url,mime,body,inner});
    }
    if(!records.length)bad('This is not a WARC web archive.');
    if(target==='csv')return csv([['type','url','date','status','contentType','bytes'],...rows]);
    if(!files.length)bad('This archive holds no saved responses. Choose CSV to list its records.');
    const zip=new window.JSZip(),used=new Set(),kinds={'text/html':'html','text/css':'css','application/javascript':'js','text/javascript':'js','application/json':'json','image/png':'png','image/jpeg':'jpg','image/gif':'gif','image/svg+xml':'svg','text/plain':'txt','application/pdf':'pdf','image/webp':'webp','text/dns':'txt'};
    for(const f of files){
      let body=f.body;
      if(f.inner){
        if(/chunked/i.test(f.inner['transfer-encoding']||'')){const parts=[];let o=0,ok=false;while(o<body.length){let e=o;while(e<body.length&&body[e]!==10)e++;const n=parseInt(latin.decode(body.subarray(o,e)),16);if(!(n>=0))break;if(!n){ok=true;break;}if(e+1+n>body.length)break;parts.push(body.subarray(e+1,e+1+n));o=e+1+n;while(body[o]===13||body[o]===10)o++;}if(ok)body=new Uint8Array(await new Blob(parts).arrayBuffer());}
        const enc=(f.inner['content-encoding']||'').toLowerCase();
        if(enc==='gzip'||enc==='deflate'){try{body=new Uint8Array(await new Response(new Blob([body]).stream().pipeThrough(new DecompressionStream(enc))).arrayBuffer());}catch{}}
      }
      let path=f.url.replace(/^[a-z][a-z0-9+.\-]*:(\/\/)?/i,'').replace(/[?#]/g,'_').split('/').map(s=>s.replace(/[\\:*"<>|\x00-\x1f]/g,'_').replace(/^\.\.?$/,'_').slice(0,100)).filter((s,i,a)=>s||i===a.length-1).join('/')||'record';
      if(path.endsWith('/'))path+='index';
      const ext=kinds[f.mime];if(ext&&!new RegExp('\\.'+(ext==='jpg'?'jpe?g':ext==='html'?'html?':ext)+'$','i').test(path))path+='.'+ext;
      const dot=path.lastIndexOf('.'),stem=dot>path.lastIndexOf('/')?path.slice(0,dot):path,tail=path.slice(stem.length);
      let full=path;for(let i=2;used.has(full.toLowerCase());i++)full=stem+'-'+i+tail;used.add(full.toLowerCase());
      zip.file(full,body,{createFolders:false});
    }
    return zip.generateAsync({type:'blob',compression:'DEFLATE'});
  }
  /* ---------- EDN ---------- */
  function edn(src){
    let p=0,left=2000000;const n=src.length,SKIP=Symbol();
    const space=()=>{for(;p<n;p++){const c=src[p];if(c===';'){while(p<n&&src[p]!=='\n')p++;}else if(!/[\s,\uFEFF]/.test(c))break;}};
    function value(depth){
      if(depth>200||--left<0)bad();space();if(p>=n)bad('This EDN file ends early.');
      const c=src[p];
      if(c==='"'){let s='';for(p++;;p++){if(p>=n)bad();let x=src[p];if(x==='"'){p++;return s;}if(x==='\\'){x=src[++p];if(x==='u'){s+=String.fromCharCode(parseInt(src.slice(p+1,p+5),16));p+=4;continue;}const map={n:'\n',t:'\t',r:'\r',b:'\b',f:'\f','"':'"','\\':'\\'};if(!(x in map))bad();s+=map[x];}else s+=x;}}
      if(c==='('||c==='['){p++;return list(c==='('?')':']',depth);}
      if(c==='{'){p++;const items=list('}',depth);if(items.length%2)bad();const o=dict();for(let i=0;i<items.length;i+=2){const k=typeof items[i]==='string'?items[i]:JSON.stringify(items[i]);if(k in o)bad('This EDN map has keys that would collide in JSON.');o[k]=items[i+1];}return o;}
      if(c==='#'){p++;if(src[p]==='{'){p++;return list('}',depth);}if(src[p]==='_'){p++;value(depth+1);return SKIP;}if(src[p]==='#'){p++;return token();}const tag=token(),inner=read(depth+1);return tag==='inst'||tag==='uuid'?inner:{tag,value:inner};}
      if(c==='\\'){p++;let s=src[p++];while(p<n&&/[A-Za-z0-9]/.test(src[p]))s+=src[p++];const named={newline:'\n',space:' ',tab:'\t',return:'\r',backspace:'\b',formfeed:'\f'};if(s.length===1)return s;if(s in named)return named[s];if(/^u[0-9a-fA-F]{4}$/.test(s))return String.fromCharCode(parseInt(s.slice(1),16));bad();}
      if(')]}'.includes(c))bad();
      const t=token();if(!t)bad();
      if(t==='nil')return null;if(t==='true')return true;if(t==='false')return false;
      if(/^[+-]?\d+N?$/.test(t))return safe(BigInt(t.replace(/N$/,'').replace(/^\+/,'')));
      if(/^[+-]?\d+(\.\d*)?([eE][+-]?\d+)?M?$/.test(t))return t.endsWith('M')?t.slice(0,-1):Number(t);
      return t; // keywords and symbols stay as written, keywords keep their colon
    }
    const token=()=>{const s=p;while(p<n&&!/[\s,;()\[\]{}"]/.test(src[p]))p++;return src.slice(s,p);};
    const read=depth=>{let x;do x=value(depth);while(x===SKIP);return x;};
    function list(end,depth){const a=[];for(;;){space();if(p>=n)bad('This EDN file ends early.');if(src[p]===end){p++;return a;}const x=value(depth+1);if(x!==SKIP)a.push(x);}}
    const forms=[];for(;;){space();if(p>=n)break;const x=value(0);if(x!==SKIP)forms.push(x);}
    if(!forms.length)bad();return forms.length===1?forms[0]:forms;
  }
  /* ---------- Windows and Linux config files ---------- */
  function reg(s){
    const lines=s.replace(/^\uFEFF/,'').split(/\r?\n/);
    if(!/^(Windows Registry Editor Version 5\.00|REGEDIT4)\s*$/.test(lines[0]))bad('This is not a Windows registry export.');
    const version=lines[0].trim(),keys=[];let key=null;
    const unquote=t=>t.replace(/\\(.)/g,'$1');
    for(let i=1;i<lines.length;i++){
      let l=lines[i].trim();if(!l||l.startsWith(';'))continue;
      if(l.startsWith('[')){if(!l.endsWith(']'))bad();const del=l[1]==='-';key={key:l.slice(del?2:1,-1),...(del?{delete:true}:{}),values:dict()};keys.push(key);continue;}
      while(l.endsWith('\\')&&!l.startsWith('"')||(/=\s*hex/.test(l)&&l.endsWith('\\')))l=l.slice(0,-1)+(lines[++i]??bad()).trim();
      const m=l.match(/^(@|"(?:\\.|[^"\\])*")\s*=\s*(.*)$/);
      if(!key||!m)bad('This registry export has a line this converter cannot read.');
      const name=m[1]==='@'?'(Default)':unquote(m[1].slice(1,-1));let d=m[2],value;
      if(d.startsWith('"')){while(!/(^"|[^\\](\\\\)*)"$/.test(d)&&i+1<lines.length)d+='\n'+lines[++i];value={type:'REG_SZ',data:unquote(d.slice(1,-1))};}
      else if(d==='-')value={delete:true};
      else if(/^dword:[0-9a-f]{1,8}$/i.test(d))value={type:'REG_DWORD',data:parseInt(d.slice(6),16)};
      else{const h=d.match(/^hex(?:\(([0-9a-f]+)\))?:(.*)$/i);if(!h)bad();const bytes=Uint8Array.from(h[2].split(',').filter(x=>x.trim()),x=>parseInt(x,16)),type=h[1]===undefined?3:parseInt(h[1],16);
        const wide=()=>(version==='REGEDIT4'?new TextDecoder('windows-1252'):new TextDecoder('utf-16le')).decode(bytes).replace(/\0$/,'');
        if(type===2||type===1)value={type:type===2?'REG_EXPAND_SZ':'REG_SZ',data:wide()};
        else if(type===7)value={type:'REG_MULTI_SZ',data:wide().replace(/\0$/,'').split('\0')};
        else if(type===11&&bytes.length===8)value={type:'REG_QWORD',data:safe(new DataView(bytes.buffer).getBigUint64(0,true))};
        else value={type:type===3?'REG_BINARY':type===0?'REG_NONE':'type '+type,data:hex(bytes,' ')};}
      key.values[name]=value;
    }
    return {version,keys};
  }
  function ini(s,ext){
    const sections=[];let current={name:'',entries:[]};
    const lines=s.replace(/^\uFEFF/,'').split(/\r?\n/);
    for(let i=0;i<lines.length;i++){
      let l=lines[i].trim();if(!l||l.startsWith(';')||l.startsWith('#'))continue;
      if(ext==='inf'){l=l.replace(/("[^"]*")|;.*$/g,(m,q)=>q||'').trim();while(l.endsWith('\\')&&i+1<lines.length)l=l.slice(0,-1)+lines[++i].trim();}
      const head=l.match(/^\[(.*)\]$/);if(head){if(current.name||current.entries.length)sections.push(current);current={name:head[1],entries:[]};continue;}
      const at=l.indexOf('=');current.entries.push(at<0?{value:l}:{key:l.slice(0,at).trim(),value:l.slice(at+1).trim()});
    }
    if(current.name||current.entries.length)sections.push(current);
    if(!sections.some(x=>x.name))bad(ext==='desktop'?'This is not a Linux .desktop file.':'This is not a Windows setup information (.inf) file.');
    return {sections};
  }
  function rdp(s){
    const o=dict();
    for(const l of s.replace(/^\uFEFF/,'').split(/\r?\n/)){if(!l.trim())continue;const m=l.match(/^([^:]+):([isb]):(.*)$/);if(!m)bad('This is not a Remote Desktop (.rdp) file.');
      o[m[1]]=m[1]==='password 51'?'(saved password left out)':m[2]==='i'?Number(m[3]):m[3];}
    if(!Object.keys(o).length)bad('This is not a Remote Desktop (.rdp) file.');return o;
  }
  /* ---------- translation files ---------- */
  function arb(s,target){
    let data;try{data=JSON.parse(s.replace(/^\uFEFF/,''));}catch{bad('This is not a Flutter .arb file.');}
    if(!data||typeof data!=='object'||Array.isArray(data))bad('This is not a Flutter .arb file.');
    const rows=Object.entries(data).filter(([k,v])=>!k.startsWith('@')&&typeof v==='string').map(([key,value])=>({key,value,description:data['@'+key]?.description||''}));
    if(!rows.length)bad('No messages found in this .arb file.');
    if(target==='json')return json({locale:data['@@locale'],messages:rows});
    return csv([['key','value','description'],...rows.map(r=>[r.key,r.value,r.description])]);
  }
  function tmx(s,target){
    const doc=new DOMParser().parseFromString(s,'application/xml'),root=doc.documentElement;
    if(doc.getElementsByTagName('parsererror').length||root.localName!=='tmx')bad('This is not a TMX translation memory.');
    // inline codes (bpt, ept, ph, it) hold formatting markup, not translatable text
    const plain=n=>[...n.childNodes].map(c=>c.nodeType===3||c.nodeType===4?c.nodeValue:c.nodeType===1&&(c.localName==='hi'||c.localName==='sub')?plain(c):'').join('');
    const languages=[],units=[...root.getElementsByTagName('tu')].map(tu=>{
      const texts=dict();for(const tuv of tu.getElementsByTagName('tuv')){const lang=tuv.getAttribute('xml:lang')||tuv.getAttribute('lang')||'und',seg=tuv.getElementsByTagName('seg')[0];if(!seg)continue;const key=lang.toLowerCase();if(!languages.some(l=>l.toLowerCase()===key))languages.push(lang);texts[key]=(key in texts?texts[key]+' | ':'')+plain(seg);}
      return {id:tu.getAttribute('tuid')||'',texts};});
    if(!units.length)bad('No translation units found.');
    if(target==='json')return json(units.map(u=>({id:u.id||undefined,...Object.fromEntries(languages.filter(l=>l.toLowerCase() in u.texts).map(l=>[l,u.texts[l.toLowerCase()]]))})));
    return csv([['id',...languages],...units.map(u=>[u.id,...languages.map(l=>u.texts[l.toLowerCase()]??'')])]);
  }
  window.ConvertDev=async function(file,ext,target){
    if(file.size>LIMIT)throw Error('These files are limited to 50 MB.');
    const u8=new Uint8Array(await file.arrayBuffer());
    try{
      if(ext==='p7b'||ext==='p7c'||ext==='csr'||ext==='crl')return await certs(ext,u8,target);
      if(ext==='mobileprovision'||ext==='provisionprofile')return await provision(u8,target);
      if(ext==='mobileconfig')return await provision(u8,target,true);
      if(ext==='cbor')return json(cbor(u8));
      if(ext==='ubj')return json(ubjson(u8));
      if(ext==='lnk')return json(lnk(u8));
      if(ext==='warc')return await warc(u8,target);
      const s=decode(u8);
      if(ext==='edn')return json(edn(s));
      if(ext==='reg')return json(reg(s));
      if(ext==='inf'||ext==='desktop')return json(ini(s,ext));
      if(ext==='rdp')return json(rdp(s));
      if(ext==='arb')return arb(s,target);
      return tmx(s,target);
    }catch(e){if(e instanceof TypeError||e instanceof RangeError||e instanceof SyntaxError)bad();throw e;}
  };
})();
