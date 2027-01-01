// Outlook for Mac archives (.olm) to MBOX or CSV, read on this device
(function(){
  function fail(m){throw new Error(m);}
  var LIMIT=600*1024*1024, enc=new TextEncoder();
  function b64(bytes){
    var s="";for(var i=0;i<bytes.length;i+=32768)s+=String.fromCharCode.apply(null,bytes.subarray(i,i+32768));
    return btoa(s).replace(/.{76}/g,"$&\r\n").replace(/\r\n$/,"");
  }
  function clean(s){return String(s||"").replace(/[\x00-\x1f\x7f]+/g," ").trim();}
  // non-ASCII header text is split into short RFC 2047 words
  function word(s){
    s=clean(s);if(/^[\x20-\x7e]*$/.test(s))return s;
    var out=[], cur="";
    for(var ch of s){if(enc.encode(cur+ch).length>42){out.push(cur);cur="";}cur+=ch;}
    out.push(cur);
    return out.map(function(p){return "=?UTF-8?B?"+b64(enc.encode(p))+"?=";}).join("\r\n ");
  }
  function addr(a){
    var mail=clean(a.addr).replace(/[<>\s,]/g,"");
    if(!a.name||a.name===a.addr)return mail;
    var n=/^[\x20-\x7e]*$/.test(clean(a.name))?'"'+clean(a.name).replace(/["\\]/g,"\\$&")+'"':word(a.name);
    return n+" <"+mail+">";
  }
  function kid(e,n){return Array.from(e.children).find(function(c){return c.nodeName===n;});}
  function text(e,n){var c=kid(e,n);return c?c.textContent:"";}
  function people(e,n){
    var c=kid(e,n);if(!c)return [];
    return Array.from(c.children).map(function(x){return {addr:(x.getAttribute("OPFContactEmailAddressAddress")||x.textContent||"").trim(),name:(x.getAttribute("OPFContactEmailAddressName")||"").trim()};}).filter(function(a){return a.addr;});
  }
  function plain(h){
    var d=new DOMParser().parseFromString(h,"text/html");
    d.querySelectorAll("script,style,title").forEach(function(x){x.remove();});
    d.querySelectorAll("br,p,div,tr,li,h1,h2,h3,h4,h5,h6,blockquote,table").forEach(function(x){x.after("\n");});
    return d.body.textContent.replace(/[ \t]+\n/g,"\n").replace(/\n{3,}/g,"\n\n").trim();
  }
  var DAYS=["Sun","Mon","Tue","Wed","Thu","Fri","Sat"], MON=["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
  function stamp(raw){
    var m=/^(\d{4})-(\d\d)-(\d\d)T(\d\d):(\d\d):(\d\d)(?:\.\d+)?(Z|[+-]\d\d:?\d\d)?$/.exec((raw||"").trim());
    if(!m)return null;
    var day=new Date(Date.UTC(+m[1],m[2]-1,+m[3]));
    if(!MON[m[2]-1]||isNaN(day))return null;
    var t=m[4]+":"+m[5]+":"+m[6], zone=!m[7]?"-0000":m[7]==="Z"?"+0000":m[7].replace(":","");
    return {header:DAYS[day.getUTCDay()]+", "+m[3]+" "+MON[m[2]-1]+" "+m[1]+" "+t+" "+zone,
      sep:DAYS[day.getUTCDay()]+" "+MON[m[2]-1]+" "+String(+m[3]).padStart(2," ")+" "+t+" "+m[1]};
  }
  function part(type,extra,bytes){return "Content-Type: "+type+"\r\nContent-Transfer-Encoding: base64\r\n"+extra+"\r\n"+b64(bytes)+"\r\n";}
  function multi(kind,parts,n){
    var bound="=_olm_"+kind+"_"+n;
    return "Content-Type: multipart/"+kind+'; boundary="'+bound+'"\r\n\r\n'+parts.map(function(p){return "--"+bound+"\r\n"+p;}).join("")+"--"+bound+"--\r\n";
  }
  window.ConvertOlm=async function(file,target){
    if(file.size>300*1024*1024)fail("This archive is too large to unpack in the browser (the limit is 300 MB).");
    var zip=await window.JSZip.loadAsync(await file.arrayBuffer()).catch(function(){fail("This is not a readable Outlook for Mac .olm archive (it may be cut off).");});
    var names=Object.keys(zip.files).filter(function(n){return /com\.microsoft\.__Messages\/(?:.*\/)?message_\d+\.xml$/.test(n);}).sort();
    if(!names.length)fail("No email messages were found. This page reads mail only, not Outlook contacts, calendars or notes.");
    if(names.length>50000)fail("This archive has too many messages to convert in the browser.");
    var messages=[], skipped=[], total=0, missing=0, n=0;
    for(var name of names){
      var m=/^(?:.*?Accounts\/([^\/]+)\/)?.*?com\.microsoft\.__Messages\/(.*?)\/?message_\d+\.xml$/.exec(name);
      var account=m[1]||"Local", folder=m[2]||"Messages";
      var xml=(await zip.file(name).async("string")).replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g,"").replace(/&#(?:x0*(?:[0-8bcef]|1[0-9a-f])|0*(?:[0-8]|1[124-9]|2\d|3[01]));/gi,"");
      if(/<!DOCTYPE/i.test(xml.slice(0,2000))){skipped.push(name);continue;}
      var doc=new DOMParser().parseFromString(xml,"application/xml");
      if(doc.getElementsByTagName("parsererror").length){skipped.push(name);continue;}
      var root=doc.documentElement, list=root.nodeName==="email"?[root]:Array.from(root.children).filter(function(c){return c.nodeName==="email";});
      if(!list.length){skipped.push(name);continue;}
      for(var e of list){
        n++;
        var from=people(e,"OPFMessageCopyFromAddresses")[0]||people(e,"OPFMessageCopySenderAddress")[0]||{addr:"",name:""};
        var to=people(e,"OPFMessageCopyToAddresses"), cc=people(e,"OPFMessageCopyCCAddresses"), bcc=people(e,"OPFMessageCopyBCCAddresses"), reply=people(e,"OPFMessageCopyReplyToAddresses");
        var subject=text(e,"OPFMessageCopySubject").trim(), when=stamp(text(e,"OPFMessageCopySentTime"))||stamp(text(e,"OPFMessageCopyReceivedTime"));
        var id=clean(text(e,"OPFMessageCopyMessageID")).replace(/[<>\s]/g,"");
        var body=text(e,"OPFMessageCopyBody"), html=text(e,"OPFMessageCopyHTMLBody");
        var looks=/<(?:!doctype|html|body|div|p|br|table|span|head|meta)\b/i;
        if(!html&&looks.test(body)){html=body;body="";}
        var txt=body&&!looks.test(body)?body:html?plain(html):text(e,"OPFMessageCopyPreview");
        var files=[], lost=[];
        var refs=[];
        var al=kid(e,"OPFMessageCopyAttachmentList");
        if(al)Array.from(al.children).forEach(function(a){refs.push({url:a.getAttribute("OPFAttachmentURL")||"",name:a.getAttribute("OPFAttachmentName")||"",type:a.getAttribute("OPFAttachmentContentType")||"",cid:a.getAttribute("OPFAttachmentContentID")||""});});
        for(var r of refs){
          var f=r.url&&zip.file(r.url.replace(/^\//,""));
          var label=clean(r.name||r.url.split("/").pop()||"attachment");
          if(!f){lost.push(label);missing++;continue;}
          var data=await f.async("uint8array");
          if((total+=data.length)>LIMIT)fail("The attachments are too large to convert in the browser.");
          files.push({name:label,type:/^[\w.+-]+\/[\w.+-]+$/.test(r.type)?r.type:"application/octet-stream",cid:clean(r.cid).replace(/[<>\s]/g,""),data:data});
        }
        messages.push({account:account,folder:folder,from:from,to:to,cc:cc,bcc:bcc,reply:reply,subject:subject,when:when,id:id,text:txt,html:html,files:files,lost:lost,n:n});
        if((total+=xml.length)>LIMIT)fail("This archive is too large to convert in the browser.");
      }
    }
    if(!messages.length)fail("None of the message files in this archive could be read.");
    if(target==="csv"){
      var q=function(v){v=String(v);return /[",\r\n]/.test(v)?'"'+v.replace(/"/g,'""')+'"':v;};
      var who=function(l){return l.map(function(a){return a.name&&a.name!==a.addr?a.name+" <"+a.addr+">":a.addr;}).join("; ");};
      var rows=[["account","folder","date","from","to","cc","subject","attachments","missing_attachments","text"]].concat(messages.map(function(x){
        return [x.account,x.folder,x.when?x.when.header:"",who(x.from.addr?[x.from]:[]),who(x.to),who(x.cc),x.subject,x.files.map(function(f){return f.name;}).join("; "),x.lost.join("; "),x.text.slice(0,32000)];
      })).concat(skipped.map(function(s){return ["","","","","","","(could not read "+s+")","","",""];}));
      return new Blob([rows.map(function(r){return r.map(q).join(",");}).join("\r\n")+"\r\n"],{type:"text/csv"});
    }
    if(skipped.length)fail(skipped.length+" message file(s) in this archive are damaged and could not be read. Choose CSV to get every readable message and see which ones failed.");
    var out=messages.map(function(x){
      var head=["X-Outlook-Folder: "+word(x.account+"/"+x.folder)];
      if(x.from.addr)head.push("From: "+addr(x.from));
      [["To",x.to],["Cc",x.cc],["Bcc",x.bcc],["Reply-To",x.reply]].forEach(function(h){if(h[1].length)head.push(h[0]+": "+h[1].map(addr).join(",\r\n "));});
      head.push("Subject: "+word(x.subject));
      if(x.when)head.push("Date: "+x.when.header);
      if(x.id)head.push("Message-ID: <"+x.id+">");
      if(x.lost.length)head.push("X-Missing-Attachments: "+word(x.lost.join("; ")));
      head.push("MIME-Version: 1.0");
      var body=part("text/plain; charset=utf-8","",enc.encode(x.text));
      if(x.html)body=multi("alternative",[body,part("text/html; charset=utf-8","",enc.encode(x.html))],x.n);
      if(x.files.length)body=multi("mixed",[body].concat(x.files.map(function(f){
        var fn=/^[\x20-\x7e]*$/.test(f.name)?'filename="'+f.name.replace(/["\\]/g,"_")+'"':"filename*=utf-8''"+encodeURIComponent(f.name).replace(/['()*]/g,function(c){return "%"+c.charCodeAt(0).toString(16);});
        return part(f.type,"Content-Disposition: attachment; "+fn+"\r\n"+(f.cid?"Content-ID: <"+f.cid+">\r\n":""),f.data);
      })),x.n);
      return "From MAILER-DAEMON "+(x.when?x.when.sep:"Thu Jan  1 00:00:00 1970")+"\r\n"+head.join("\r\n")+"\r\n"+body+"\r\n";
    });
    return new Blob(out,{type:"application/mbox"});
  };
})();
