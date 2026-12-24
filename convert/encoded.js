// Text-encoded files (.uu .uue .xxe .hqx) back to the original file inside a ZIP, on device
(function(){
  const fail=m=>{throw Error(m);};
  const damaged='This encoded file is damaged or cut off.';
  const safe=n=>String(n).replace(/[\\\/:*?"<>|\x00-\x1f]/g,'_').replace(/^\.+/,'_').slice(0,120)||'decoded.bin';
  const XX='+-0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
  function uu(text,xx){
    const lines=text.split(/\r?\n/),files=[];let i=0,total=0;
    while(i<lines.length){
      const m=/^begin(-base64)? [0-7]{3,4} (.+)$/.exec(lines[i++]);if(!m)continue;
      const parts=[];let ended=false;
      if(m[1]){
        let s='';while(i<lines.length){if(lines[i].trim()==='===='){ended=true;i++;break;}s+=lines[i++].trim();}
        let raw;try{raw=atob(s);}catch(e){fail(damaged);}
        parts.push(Uint8Array.from(raw,c=>c.charCodeAt(0)));
      }else{
        const value=c=>{if(c===undefined)return 0;if(xx){const v=XX.indexOf(c);if(v<0)fail(damaged);return v;}const v=c.charCodeAt(0)-32;if(v<0||v>64)fail(damaged);return v&63;};
        while(i<lines.length){
          const l=lines[i++];
          if(l.trim()==='end'){ended=true;break;}
          if(!l.length)continue;
          const n=value(l[0]);if(!n)continue;
          // trailing spaces are often stripped in transit, so missing characters count as zero
          if(xx&&l.length-1<Math.ceil(n*4/3))fail(damaged);
          const out=new Uint8Array(n);let o=0;
          for(let p=1;o<n;p+=4){const a=value(l[p]),b=value(l[p+1]),c=value(l[p+2]),d=value(l[p+3]);for(const byte of [(a<<2|b>>4)&255,(b<<4|c>>2)&255,(c<<6|d)&255])if(o<n)out[o++]=byte;}
          parts.push(out);
        }
      }
      if(!ended)fail(damaged);
      for(const p of parts)total+=p.length;
      if(total>256*1024*1024)fail('This file is too large to decode here.');
      files.push({name:safe(m[2].trim()),data:new Blob(parts)});
    }
    if(!files.length)fail('This is not '+(xx?'an XXencoded':'a uuencoded')+' file (no "begin" line).');
    return files;
  }
  const HQX='!"#$%&\'()*+,-012345689@ABCDEFGHIJKLMNPQRSTUVXYZ[`abcdefhijklmpqr';
  function crc(u){let c=0;for(const b of u){c^=b<<8;for(let k=0;k<8;k++)c=c&0x8000?(c<<1^0x1021)&0xffff:c<<1&0xffff;}return c;}
  function hqx(text){
    const at=text.indexOf('(This file must be converted with BinHex');
    const from=text.indexOf(':',at<0?0:text.indexOf('\n',at));
    if(at<0||from<0)fail('This is not a BinHex 4.0 file.');
    const bytes=[];let acc=0,bits=0,closed=false;
    for(let i=from+1;i<text.length;i++){
      const c=text[i];if(c===':'){closed=true;break;}if(/\s/.test(c))continue;
      const v=HQX.indexOf(c);if(v<0)fail(damaged);
      acc=(acc<<6|v)&0xffff;bits+=6;if(bits>=8){bits-=8;bytes.push(acc>>bits&255);}
      if(bytes.length>64e6)fail('This file is too large to decode here.');
    }
    if(!closed)fail(damaged);
    const out=[];let last=0;
    for(let i=0;i<bytes.length;i++){
      const b=bytes[i];
      if(b!==0x90){out.push(b);last=b;continue;}
      const n=bytes[++i];if(n===undefined)fail(damaged);
      if(n===0){out.push(0x90);last=0x90;}else{for(let k=1;k<n;k++)out.push(last);}
      if(out.length>128e6)fail('This file is too large to decode here.');
    }
    const u=Uint8Array.from(out),d=new DataView(u.buffer);
    const len=u[0];if(!len||len>63||u.length<len+22)fail(damaged);
    const name=new TextDecoder('macintosh').decode(u.subarray(1,1+len));
    let p=len+2+8+2;const dataLength=d.getUint32(p),resourceLength=d.getUint32(p+4);p+=8;
    const check=(a,b)=>{if(b+2>u.length||crc(u.subarray(a,b))!==d.getUint16(b))fail(damaged);};
    check(0,p);p+=2;
    check(p,p+dataLength);const data=u.subarray(p,p+dataLength);p+=dataLength+2;
    check(p,p+resourceLength);const resource=u.subarray(p,p+resourceLength);
    const files=[];
    if(dataLength||!resourceLength)files.push({name:safe(name),data});
    if(resourceLength)files.push({name:safe(name)+'.rsrc',data:resource});
    return files;
  }
  window.ConvertEncoded=async function(file,ext){
    if(file.size>128*1024*1024)fail('This file is too large to decode here.');
    const text=await file.text();
    const files=ext==='hqx'?hqx(text):uu(text,ext==='xxe');
    const zip=new window.JSZip(),used=new Set();
    for(const f of files){let n=f.name,i=2;while(used.has(n))n=i++ +'-'+f.name;used.add(n);zip.file(n,f.data);}
    return zip.generateAsync({type:'blob'});
  };
})();
