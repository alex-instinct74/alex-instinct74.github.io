// Text-encoded files (.uu .uue .xxe .hqx .yenc .ync .b64 .base64) back to the original file inside a ZIP, on device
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
  function crc32(u){let c=~0;for(const b of u){c^=b;for(let k=0;k<8;k++)c=c>>>1^(c&1?0xEDB88320:0);}return ~c>>>0;}
  // yEnc (.yenc, .ync): every byte is shifted by 42; "=" escapes the few that cannot appear as-is
  function yenc(u){
    let text='';for(let i=0;i<u.length;i+=32768)text+=String.fromCharCode.apply(null,u.subarray(i,i+32768)); // one char per byte
    const lines=text.split('\n'),posts=new Map();let cur=null,total=0;
    const field=(l,k)=>{const m=new RegExp(' '+k+'=([0-9a-fA-F]+)').exec(l);return m?m[1]:null;};
    for(let l of lines){
      if(l.endsWith('\r'))l=l.slice(0,-1);
      if(l.startsWith('=ybegin ')){
        const at=l.indexOf(' name='),size=Number(field(l.slice(0,at<0?l.length:at),'size'));
        if(at<0||!(size>=0)||size>256*1024*1024||cur)fail(damaged);
        cur={name:safe(l.slice(at+6).trim()),size,part:field(l.slice(0,at),'part'),begin:0,data:[]};continue;
      }
      if(!cur)continue;
      if(l.startsWith('=ypart ')){cur.begin=Number(field(l,'begin'))-1;if(!(cur.begin>=0))fail(damaged);continue;}
      if(l.startsWith('=yend')){
        const data=Uint8Array.from(cur.data),want=field(l,cur.part?'pcrc32':'crc32');
        if(Number(field(l,'size'))!==data.length)fail('A yEnc block is shorter or longer than it says. The file is damaged.');
        if(want&&parseInt(want,16)!==crc32(data))fail('A yEnc checksum does not match. The file is damaged.');
        const key=cur.name+'\0'+cur.size;let post=posts.get(key);
        if(!post){total+=cur.size;if(total>256*1024*1024)fail('This file is too large to decode here.');posts.set(key,post={name:cur.name,size:cur.size,pieces:new Map()});}
        post.pieces.set(cur.begin,data);cur=null;continue;
      }
      for(let i=0;i<l.length;i++){
        let c=l.charCodeAt(i);
        if(c===61){if(++i>=l.length)fail(damaged);c=l.charCodeAt(i)-64;}
        cur.data.push((c-42)&255);
      }
    }
    if(cur)fail(damaged);
    if(!posts.size)fail('This is not a yEnc file (no "=ybegin" line).');
    return [...posts.values()].map(post=>{
      const out=new Uint8Array(post.size);let next=0;
      for(const at of [...post.pieces.keys()].sort((a,b)=>a-b)){
        const d=post.pieces.get(at);if(at!==next||at+d.length>post.size)break;out.set(d,at);next+=d.length;
      }
      if(next!==post.size)fail('This is only part of a multi-part yEnc post. Join all of its parts into one text file, then convert that.');
      return {name:post.name,data:out};
    });
  }
  // Plain Base64 text (.b64, .base64), with or without a data: prefix or PEM-style marker lines
  function base64(text,name){
    let t=text.replace(/^\uFEFF/,'').trim(),type='';
    const m=/^data:([^;,]*)(?:;[^;,]*)*;base64,/i.exec(t);if(m){type=m[1];t=t.slice(m[0].length);}
    t=t.replace(/^-----.*-----$/gm,'').replace(/\s+/g,'').replace(/-/g,'+').replace(/_/g,'/');
    if(!t||!/^[A-Za-z0-9+\/]*={0,2}$/.test(t)||t.replace(/=+$/,'').length%4===1)fail('This is not Base64 text.');
    const raw=atob(t.replace(/=+$/,'')),u=new Uint8Array(raw.length);for(let i=0;i<raw.length;i++)u[i]=raw.charCodeAt(i);
    let base=safe(name.replace(/\.(b64|base64)$/i,''));
    if(!/\.[A-Za-z0-9]{1,6}$/.test(base)){
      // name the result after what the bytes are
      const head=raw.slice(0,16);
      const kind=head.startsWith('\x89PNG')?'png':head.startsWith('\xff\xd8\xff')?'jpg':head.startsWith('GIF8')?'gif':head.startsWith('%PDF')?'pdf':head.startsWith('PK\x03\x04')?'zip':head.startsWith('\x1f\x8b')?'gz':head.startsWith('RIFF')&&head.slice(8,12)==='WEBP'?'webp':head.startsWith('RIFF')&&head.slice(8,12)==='WAVE'?'wav':head.startsWith('ID3')?'mp3':head.slice(4,8)==='ftyp'?'mp4':type==='text/plain'?'txt':'bin';
      base+='.'+kind;
    }
    return [{name:base,data:u}];
  }
  window.ConvertEncoded=async function(file,ext){
    if(file.size>128*1024*1024)fail('This file is too large to decode here.');
    const files=ext==='yenc'||ext==='ync'?yenc(new Uint8Array(await file.arrayBuffer())):ext==='b64'||ext==='base64'?base64(await file.text(),file.name):ext==='hqx'?hqx(await file.text()):uu(await file.text(),ext==='xxe');
    const zip=new window.JSZip(),used=new Set();
    for(const f of files){let n=f.name,i=2;while(used.has(n))n=i++ +'-'+f.name;used.add(n);zip.file(n,f.data);}
    return zip.generateAsync({type:'blob'});
  };
})();
