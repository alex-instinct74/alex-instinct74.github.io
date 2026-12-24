// Outlook data files (.pst) to EML files in a ZIP, or a CSV or JSON message list, on device
(function(){
  const fail=m=>{throw Error(m);};
  const CAP=256*1024*1024;
  const b64=u=>{let s='';for(let i=0;i<u.length;i+=32768)s+=String.fromCharCode.apply(null,u.subarray(i,i+32768));return btoa(s);};
  const wrap=s=>s.replace(/.{76}/g,'$&\r\n');
  const utf=s=>new TextEncoder().encode(s);
  const clean=s=>String(s||'').replace(/[\r\n]+/g,' ').trim();
  const word=s=>{s=clean(s);if(/^[\x20-\x7e]*$/.test(s))return s;const out=[];const c=Array.from(s);for(let i=0;i<c.length;i+=14)out.push('=?UTF-8?B?'+b64(utf(c.slice(i,i+14).join('')))+'?=');return out.join('\r\n ');};
  const safe=(s,max)=>clean(s).replace(/[\\\/:*?"<>|\x00-\x1f]/g,'_').replace(/^\.+/,'_').slice(0,max).replace(/[. ]+$/,'')||'untitled';
  const get=(o,k,d='')=>{try{const v=o[k];return v===undefined||v===null?d:v;}catch(e){return d;}};
  const isMail=c=>/^(IPM\.Note|REPORT\.|IPM\.Schedule|IPM\.Post)/i.test(c)||c==='IPM'||c==='';
  let used=0;
  function attachments(m,depth){
    const out=[],n=get(m,'numberOfAttachments',0);
    for(let i=0;i<n;i++){
      let a,name='attachment-'+(i+1),type='application/octet-stream',data=null,eml=null;
      try{
        a=m.getAttachment(i);
        name=get(a,'longFilename')||get(a,'filename')||get(a,'displayName')||name;
        type=get(a,'mimeTag')||type;
        if(a.attachMethod===5){const inner=a.embeddedPSTMessage;if(inner&&depth<4){eml=message(inner,depth+1);name=(get(inner,'subject')||name)+'.eml';type='message/rfc822';}}
        else{const s=a.fileInputStream;if(s){const len=s.length.toNumber();used+=len;if(used>CAP)fail('limit');data=new Uint8Array(len);if(len)s.readCompletely(data);}}
      }catch(e){if(e.message==='limit')throw e;data=null;eml=null;}
      out.push({name:clean(name),type:clean(type),data,eml});
    }
    return out;
  }
  function message(m,depth){
    const atts=attachments(m,depth);
    const headers=get(m,'transportMessageHeaders');
    const from=()=>{const n=get(m,'senderName'),a=get(m,'senderEmailAddress');return a&&a.includes('@')?(n&&n!==a?word('"'+clean(n).replace(/["\\]/g,'')+'"')+' ':'')+'<'+clean(a)+'>':word(n||a);};
    const date=get(m,'clientSubmitTime',null)||get(m,'messageDeliveryTime',null);
    const kept=name=>{const x=new RegExp('^'+name+':[ \\t]*(.*(?:\\r?\\n[ \\t].*)*)','im').exec(headers);return x?x[1].replace(/\r?\n/g,'\r\n'):'';};
    const head=[['From',kept('From')||from()],['To',kept('To')||word(get(m,'displayTo'))],['Cc',kept('Cc')||word(get(m,'displayCC'))],['Subject',word(get(m,'subject'))],['Date',date?date.toUTCString().replace('GMT','+0000'):kept('Date')],['Message-ID',kept('Message-ID')||clean(get(m,'internetMessageId'))]].filter(h=>h[1]).map(h=>h[0]+': '+h[1]+'\r\n').join('')+'MIME-Version: 1.0\r\n';
    const text=get(m,'body'),html=get(m,'bodyHTML');
    let seq=0;const boundary=()=>'=_pst_'+depth+'_'+(++seq)+'_'+Math.random().toString(36).slice(2,10);
    const part=(type,s)=>'Content-Type: '+type+'; charset=utf-8\r\nContent-Transfer-Encoding: base64\r\n\r\n'+wrap(b64(utf(s)))+'\r\n';
    let body;
    if(html&&text){const b=boundary();body='Content-Type: multipart/alternative; boundary="'+b+'"\r\n\r\n--'+b+'\r\n'+part('text/plain',text)+'--'+b+'\r\n'+part('text/html',html)+'--'+b+'--\r\n';}
    else body=html?part('text/html',html):part('text/plain',text);
    if(!atts.length)return head+body;
    const b=boundary();let out=head+'Content-Type: multipart/mixed; boundary="'+b+'"\r\n\r\n--'+b+'\r\n'+body;
    for(const a of atts){
      const ascii=a.name.replace(/[^\x20-\x7e]|["\\]/g,'_'),disp='Content-Disposition: attachment; filename="'+ascii+'"'+(ascii===a.name?'':"; filename*=UTF-8''"+encodeURIComponent(a.name).replace(/['()*]/g,c=>'%'+c.charCodeAt(0).toString(16)))+'\r\n';
      if(a.eml!==null)out+='--'+b+'\r\nContent-Type: message/rfc822\r\n'+disp+'\r\n'+a.eml;
      else if(a.data)out+='--'+b+'\r\nContent-Type: '+(/^[\w.+-]+\/[\w.+-]+$/.test(a.type)?a.type:'application/octet-stream')+'\r\n'+disp+'Content-Transfer-Encoding: base64\r\n\r\n'+wrap(b64(a.data))+'\r\n';
    }
    return out+'--'+b+'--\r\n';
  }
  window.ConvertPst=async function(file,target){
    if(file.size>192*1024*1024)fail('This Outlook data file is too large to convert here (192 MB limit).');
    const bytes=new Uint8Array(await file.arrayBuffer());
    if(String.fromCharCode.apply(null,bytes.subarray(0,4))!=='!BDN')fail('This is not an Outlook .pst data file.');
    let root;
    try{root=window.PstLib(bytes).getRootFolder();}catch(e){fail('Could not read this .pst file. It may be damaged or use an unsupported version.');}
    used=0;
    const zip=target==='zip'?new window.JSZip():null,list=[];let unreadable=0,count=0;
    function walk(folder,path,depth){
      if(depth>40)return;
      const dir=path.map(p=>safe(p,60)).join('/');let index=0;
      try{
        if(folder.contentCount>0){
          let m=folder.getNextChild();
          while(m){
            if(++count>20000)fail('limit');
            index++;
            const cls=get(m,'messageClass'),date=get(m,'clientSubmitTime',null)||get(m,'messageDeliveryTime',null);
            const row={folder:path.join('/'),type:cls,subject:get(m,'subject'),fromName:get(m,'senderName'),fromEmail:get(m,'senderEmailAddress'),to:get(m,'displayTo'),cc:get(m,'displayCC'),date:date&&!Number.isNaN(date.getTime())?date.toISOString():'',body:get(m,'body')};
            if(zip){
              if(isMail(cls)){const eml=message(m,0);used+=eml.length;if(used>CAP*2)fail('limit');row.file=(dir?dir+'/':'')+String(index).padStart(4,'0')+' '+safe(row.subject,60)+'.eml';zip.file(row.file,eml);}
              row.attachments=get(m,'numberOfAttachments',0);
            }else{
              const names=[],n=get(m,'numberOfAttachments',0);
              for(let i=0;i<n;i++){try{const a=m.getAttachment(i);names.push(clean(get(a,'longFilename')||get(a,'filename')||get(a,'displayName')));}catch(e){names.push('');}}
              row.attachments=names;
            }
            list.push(row);
            m=folder.getNextChild();
          }
        }
      }catch(e){if(e.message==='limit')throw e;unreadable++;}
      let subs=[];try{if(folder.hasSubfolders)subs=folder.getSubFolders();}catch(e){unreadable++;}
      for(const s of subs)walk(s,path.concat(get(s,'displayName')||'folder'),depth+1);
    }
    try{walk(root,[],0);}catch(e){fail(e.message==='limit'?'This mailbox is too large to convert here. Try CSV for a message list, or export fewer folders from Outlook.':'Could not read this .pst file. It may be damaged.');}
    if(!list.length)fail('No messages or items were found in this .pst file.');
    if(target==='json')return new Blob([JSON.stringify({items:list.length,unreadableFolders:unreadable,list},null,1)],{type:'application/json'});
    const cell=v=>{v=String(v===undefined?'':v);if(/^[=+\-@\t\r]/.test(v))v="'"+v;return /[",\r\n]/.test(v)?'"'+v.replace(/"/g,'""')+'"':v;};
    const cols=zip?['folder','type','date','fromName','fromEmail','to','cc','subject','attachments','file']:['folder','type','date','fromName','fromEmail','to','cc','subject','attachments','body'];
    const csv='\ufeff'+[cols.join(','),...list.map(r=>cols.map(c=>cell(Array.isArray(r[c])?r[c].join('; '):r[c])).join(','))].join('\r\n')+'\r\n';
    if(!zip)return new Blob([csv],{type:'text/csv'});
    zip.file('index.csv',csv);
    if(unreadable)zip.file('note.txt',unreadable+' folder(s) could not be read completely.\n');
    return zip.generateAsync({type:'blob',compression:'DEFLATE'});
  };
})();
