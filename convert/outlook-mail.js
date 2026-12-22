// Outlook .msg/.oft messages and winmail.dat (TNEF) attachments, read on this device
(function(){
  const LIMIT=25*1024*1024;
  const load=()=>import('https://cdn.jsdelivr.net/npm/@kenjiuno/decompressrtf@0.1.4/+esm');
  const txt=(b,label)=>{try{return new TextDecoder(label||'utf-8',{fatal:true}).decode(b).replace(/\0+$/,'');}catch{return new TextDecoder('windows-1252').decode(b).replace(/\0+$/,'');}};
  async function rtfText(bytes){
    const m=await load(),fn=m.decompressRTF||m.default.decompressRTF,out=fn(Array.from(bytes));
    return window.rtfToTxt(txt(Uint8Array.from(out),'windows-1252'));
  }
  async function readMsg(u8){
    if(!(u8[0]===0xd0&&u8[1]===0xcf&&u8[2]===0x11&&u8[3]===0xe0))throw Error('This is not an Outlook message file.');
    const m=await import('https://cdn.jsdelivr.net/npm/@kenjiuno/msgreader@1.29.0/+esm');
    let R=m.default;while(R&&typeof R!=='function')R=R.default;
    const reader=new R(u8.buffer),d=reader.getFileData();
    if(d.error)throw Error('This Outlook message could not be read.');
    const addr=(name,...emails)=>{const e=emails.find(x=>x&&x.includes('@'))||'';return name&&e&&name!==e?name+' <'+e+'>':e||name||'';};
    const list=type=>(d.recipients||[]).filter(r=>(r.recipType||'to')===type).map(r=>addr(r.name,r.smtpAddress,r.email)).join(', ');
    let body=d.body||'';
    const html=d.bodyHtml||(d.html?txt(d.html):'');
    if(!body&&d.compressedRtf)body=await rtfText(d.compressedRtf);
    if(!body&&html)body=new DOMParser().parseFromString(html,'text/html').body.textContent.trim();
    const files=(d.attachments||[]).map(a=>{const got=reader.getAttachment(a);return {name:got.fileName||a.fileName||a.name||'attachment',type:a.attachMimeTag||'application/octet-stream',data:got.content};});
    return {subject:d.subject||'',from:addr(d.senderName,d.senderSmtpAddress,d.senderEmail),to:list('to'),cc:list('cc'),bcc:list('bcc'),date:d.messageDeliveryTime||d.clientSubmitTime||'',kind:d.messageClass||'',body,html,files};
  }
  function readTnef(u8){
    const v=new DataView(u8.buffer,u8.byteOffset,u8.byteLength);
    if(u8.length<6||v.getUint32(0,true)!==0x223e9f78)throw Error('This file is not a winmail.dat (TNEF) attachment.');
    const bad=()=>{throw Error('This winmail.dat file is damaged or cut off.');};
    // MAPI property list: returns {id: bytes} for the variable-length values we use
    function props(b){
      const p=new DataView(b.buffer,b.byteOffset,b.byteLength),out={};let o=0;
      const u32=()=>{if(o+4>b.length)bad();const n=p.getUint32(o,true);o+=4;return n;};
      let count=u32();if(count>5000)bad();
      while(count--){
        const tag=u32(),type=tag&0xffff,id=tag>>>16,base=type&0x0fff,multi=type&0x1000;
        if(id>=0x8000){o+=16;const kind=u32();if(kind===0)o+=4;else{const n=u32();o+=n+(4-n%4)%4;}}
        const variable=base===0x1e||base===0x1f||base===0x102||base===0x0d;
        let values=variable||multi?u32():1;if(values>5000)bad();
        while(values--){
          if(variable){const n=u32();if(o+n>b.length)bad();out[id]={type:base,data:b.subarray(o,o+n)};o+=n+(4-n%4)%4;}
          else{const n={2:4,3:4,4:4,5:8,6:8,7:8,10:4,11:4,20:8,64:8,72:16}[base];if(!n)bad();out[id]={type:base,data:b.subarray(o,o+n)};o+=n;}
        }
      }
      return out;
    }
    const msg={subject:'',body:'',html:'',rtf:null,files:[]};let o=6,cur=null,charset='windows-1252';
    const str=x=>x.type===0x1f?new TextDecoder('utf-16le').decode(x.data).replace(/\0+$/,''):txt(x.data,charset);
    while(o+9<=u8.length){
      const level=u8[o],id=v.getUint32(o+1,true)&0xffff,len=v.getUint32(o+5,true);
      if(level!==1&&level!==2)break; // trailing padding added by some mail servers
      if(o+9+len>u8.length)bad(); // some writers drop the last checksum
      const data=u8.subarray(o+9,o+9+len);o+=9+len+2;
      const plain=()=>txt(data,charset);
      if(id===0x9007&&len>=4){const cp=new DataView(data.buffer,data.byteOffset).getUint32(0,true);
        charset={65001:'utf-8',932:'shift_jis',936:'gbk',949:'euc-kr',950:'big5',1250:'windows-1250',1251:'windows-1251',1253:'windows-1253',1254:'windows-1254',1255:'windows-1255',1256:'windows-1256',1257:'windows-1257'}[cp]||'windows-1252';}
      else if(level===1&&id===0x8004)msg.subject=plain();
      else if(level===1&&id===0x800c)msg.body=plain();
      else if(level===1&&id===0x9003){const p=props(data);
        if(p[0x37])msg.subject=str(p[0x37]);
        if(p[0x1000])msg.body=str(p[0x1000]);
        if(p[0x1013])msg.html=str(p[0x1013]);
        if(p[0x1009])msg.rtf=p[0x1009].data;}
      else if(level===2){
        if(id===0x9002){cur={name:'',type:'application/octet-stream',data:new Uint8Array()};msg.files.push(cur);if(msg.files.length>1000)bad();}
        if(!cur)continue;
        if(id===0x8010&&!cur.long)cur.name=plain();
        if(id===0x800f)cur.data=data;
        if(id===0x9005){const p=props(data);
          if(p[0x3707]){cur.name=str(p[0x3707]);cur.long=true;}
          if(p[0x370e])cur.type=str(p[0x370e]);
          // embedded messages arrive as an object value instead of attach data
          const o37=p[0x3701];
          if(o37&&o37.type===0x0d){cur.data=o37.data.subarray(16);
            const d=cur.data;if(d.length>4&&d[0]===0x78&&d[1]===0x9f&&d[2]===0x3e&&d[3]===0x22&&!/\.(tnef|dat)$/i.test(cur.name))cur.name=(cur.name||'attached message')+'.tnef';}
          else if(o37&&!cur.data.length)cur.data=o37.data;}
      }
    }
    return msg;
  }
  function names(files){
    const used=new Set();
    return files.map((f,i)=>{
      let n=String(f.name).replace(/[\x00-\x1f\\/:*?"<>|]+/g,'_').replace(/^\.+/,'').slice(-180)||'attachment-'+(i+1);
      const dot=n.lastIndexOf('.'),stem=dot>0?n.slice(0,dot):n,end=dot>0?n.slice(dot):'';
      for(let k=2;used.has(n.toLowerCase());k++)n=stem+' ('+k+')'+end;
      used.add(n.toLowerCase());return n;
    });
  }
  const b64=u=>{let s='';for(let i=0;i<u.length;i+=32768)s+=String.fromCharCode.apply(null,u.subarray(i,i+32768));return btoa(s).replace(/.{76}/g,'$&\r\n');};
  const utf=s=>new TextEncoder().encode(s);
  const head=s=>/^[\x20-\x7e]*$/.test(s)?s:(s.replace(/[\r\n]+/g,' ').match(/.{1,20}/gu)||[]).map(p=>'=?UTF-8?B?'+b64(utf(p))+'?=').join('\r\n ');
  const person=s=>s.split(', ').map(p=>{const m=/^(.*) <([^<>]+)>$/.exec(p);return m?(/^[\x20-\x7e]*$/.test(m[1])?'"'+m[1].replace(/["\\]/g,'')+'"':head(m[1]))+' <'+m[2]+'>':head(p);}).join(', ');
  function eml(m){
    const L=[],add=(k,v)=>{if(v)L.push(k+': '+String(v).replace(/[\r\n]+/g,' '));};
    add('From',m.from&&person(m.from));add('To',m.to&&person(m.to));add('Cc',m.cc&&person(m.cc));add('Bcc',m.bcc&&person(m.bcc));
    if(m.subject)L.push('Subject: '+head(m.subject));
    const d=new Date(m.date);if(m.date&&!isNaN(d))add('Date',d.toUTCString().replace('GMT','+0000'));
    const id=Math.random().toString(36).slice(2),part=(type,data,extra)=>['Content-Type: '+type,'Content-Transfer-Encoding: base64',...(extra||[]),'',b64(data)];
    const text=part('text/plain; charset=UTF-8',utf(m.body));
    const content=m.html?['Content-Type: multipart/alternative; boundary="alt'+id+'"','','--alt'+id,...text,'--alt'+id,...part('text/html; charset=UTF-8',utf(m.html)),'--alt'+id+'--']:text;
    L.push('MIME-Version: 1.0','Content-Type: multipart/mixed; boundary="mix'+id+'"','','--mix'+id,...content);
    names(m.files).forEach((n,i)=>{const f=m.files[i],q=encodeURIComponent(n);
      L.push('--mix'+id,...part(f.type.replace(/[\r\n"]/g,''),f.data,["Content-Disposition: attachment; filename*=UTF-8''"+q]));});
    L.push('--mix'+id+'--','');
    return L.join('\r\n');
  }
  const report=m=>[['From',m.from],['To',m.to],['Cc',m.cc],['Bcc',m.bcc],['Date',m.date],['Subject',m.subject],['Attachments',names(m.files).join(', ')]].filter(x=>x[1]).map(x=>x[0]+': '+x[1]).join('\n')+'\n\n'+m.body.replace(/\r\n?/g,'\n')+'\n';
  window.ConvertOutlook=async function(file,ext,target){
    if(file.size>LIMIT)throw Error('Outlook files are limited to 25 MB.');
    const u8=new Uint8Array(await file.arrayBuffer());
    const tnef=ext==='tnef'||ext==='dat';
    const m=tnef?readTnef(u8):await readMsg(u8);
    if(tnef&&!m.body){if(m.rtf)m.body=await rtfText(m.rtf);else if(m.html)m.body=new DOMParser().parseFromString(m.html,'text/html').body.textContent.trim();}
    if(target==='eml')return new Blob([eml(m)],{type:'message/rfc822'});
    if(target==='txt'){
      if(tnef&&!m.body&&!m.files.length)throw Error('No message text or attachments found in this file.');
      return new Blob([report(m)],{type:'text/plain'});
    }
    if(target==='json'){
      const n=names(m.files),o={subject:m.subject,from:m.from,to:m.to,cc:m.cc,bcc:m.bcc,date:m.date,messageClass:m.kind,body:m.body,attachments:m.files.map((f,i)=>({name:n[i],bytes:f.data.length}))};
      return new Blob([JSON.stringify(o,null,2)],{type:'application/json'});
    }
    const files=names(m.files).map((n,i)=>[n,m.files[i].data]);
    if(tnef&&m.body)files.push([files.some(f=>f[0].toLowerCase()==='message.txt')?'message (body).txt':'message.txt',utf(m.body)]);
    if(tnef&&m.html)files.push(['message.html',utf(m.html)]);
    if(!files.length)throw Error(tnef?'This winmail.dat has no attachments or message text.':'This message has no attachments.');
    const zip=new window.JSZip();for(const [n,d] of files)zip.file(n,d);
    return zip.generateAsync({type:'blob',compression:'DEFLATE'});
  };
})();
