(function(){
  function fail(m){throw new Error(m);}
  function decode(buf){
    var u=new Uint8Array(buf), enc="utf-8";
    if(u[0]===0xff&&u[1]===0xfe||u[1]===0&&u[0]!==0)enc="utf-16le"; else if(u[0]===0xfe&&u[1]===0xff)enc="utf-16be";
    try{return new TextDecoder(enc,{fatal:true}).decode(u);}catch(e){fail("This file is not UTF-8 or UTF-16 text.");}
  }
  function csvOut(cols,rows){
    function q(v){v=v==null?"":String(v);return /[",\r\n]/.test(v)?'"'+v.replace(/"/g,'""')+'"':v;}
    return [cols].concat(rows.map(function(r){return cols.map(function(c){return r[c];});})).map(function(r){return r.map(q).join(",");}).join("\r\n")+"\r\n";
  }
  function out(data,type){return new Blob([data],{type:type});}
  function qp(s,charset){
    var bytes=[];
    s=s.replace(/=\n/g,"");
    for(var i=0;i<s.length;i++){
      var m=s[i]==="="&&/^[0-9A-Fa-f]{2}/.exec(s.substr(i+1,2));
      if(m){bytes.push(parseInt(m[0],16));i+=2;}
      else new TextEncoder().encode(String.fromCodePoint(s.codePointAt(i))).forEach(function(b){bytes.push(b);}),s.codePointAt(i)>0xffff&&i++;
    }
    try{return new TextDecoder(charset||"utf-8",{fatal:true}).decode(new Uint8Array(bytes));}catch(e){fail("A message uses a character set that could not be decoded.");}
  }
  function vmg(text){
    var lines=text.split(/\r\n|\r|\n/), stack=[], msgs=[], m=null, body=null;
    function finish(){
      var head=true, rest=[], value=null;
      for(var i=0;i<body.length;i++){
        var l=body[i], h;
        if(head){
          if((h=/^(Date|X-[A-Za-z0-9-]+):(.*)$/i.exec(l))){
            var k=h[1].toUpperCase();
            if(k==="DATE")m.date=h[2].trim(); else if(k==="X-IRMC-BOX")m.box=h[2].trim(); else if(k==="X-IRMC-STATUS")m.status=h[2].trim();
            continue;
          }
          if((h=/^(TEXT|Subject)((?:;[^:]*)?):(.*)$/i.exec(l))){
            var par=h[2], v=h[3];
            if(/QUOTED-PRINTABLE/i.test(par)){
              while(/=$/.test(v)&&i+1<body.length)v+="\n"+body[++i];
              var cs=/CHARSET=([^;]+)/i.exec(par);
              v=qp(v,cs&&cs[1]);
            }
            value=value==null?v:value+"\n"+v; continue;
          }
          head=false;
        }
        rest.push(l);
      }
      while(rest.length&&!rest[rest.length-1])rest.pop();
      m.text=value==null?rest.join("\n"):[value].concat(rest).join("\n");
    }
    lines.forEach(function(line){
      var t=line.trim().toUpperCase();
      if(body){ if(t==="END:VBODY"){finish();body=null;} else body.push(line); return; }
      var b=/^BEGIN:(.+)$/.exec(t), e=/^END:(.+)$/.exec(t);
      if(b){
        if(b[1]==="VMSG"){if(m)fail("Nested vMessage entries are not supported.");m={box:"",status:"",date:"",type:"",timestamp:"",sender:"",recipient:"",name:"",text:null};}
        if(b[1]==="VBODY"&&m){body=[];return;}
        stack.push(b[1]); return;
      }
      if(e){
        if(e[1]==="VMSG"&&m){if(m.text==null)fail("A message has no VBODY text section.");msgs.push(m);m=null;stack=[];}
        else if(stack[stack.length-1]===e[1])stack.pop();
        return;
      }
      if(!m)return;
      var p=/^([A-Za-z0-9-]+)((?:;[^:]*)?):(.*)$/.exec(line.trim()); if(!p)return;
      var k=p[1].toUpperCase(), v=p[3];
      if(k==="X-IRMC-BOX")m.box=v; else if(k==="X-IRMC-STATUS")m.status=v;
      else if(k==="X-MESSAGE-TYPE")m.type=v; else if(k==="X-NOK-DT")m.timestamp=v;
      else if(stack.indexOf("VCARD")>=0){
        var who=stack.indexOf("VENV")>=0?"recipient":"sender";
        if(k==="TEL"&&v)m[who]=m[who]?m[who]+"; "+v:v;
        if(k==="FN"&&v&&!m.name)m.name=/QUOTED-PRINTABLE/i.test(p[2])?qp(v):v;
      }
    });
    if(m||body)fail("The vMessage file ends before END:VMSG, so it looks truncated.");
    if(!msgs.length)fail("No vMessage (BEGIN:VMSG) entries were found.");
    return msgs;
  }
  var NS="http://schemas.microsoft.com/Contact";
  function contact(text){
    if(/<!DOCTYPE/i.test(text))fail("Contact files with a DTD are not supported.");
    var d=new DOMParser().parseFromString(text,"application/xml");
    if(d.getElementsByTagName("parsererror").length)fail("This .contact file is not well-formed XML.");
    var root=d.documentElement;
    if(root.localName!=="contact"||root.namespaceURI!==NS)fail("Not a Windows Contacts file.");
    function kid(el,n){return el&&Array.from(el.children).find(function(c){return c.localName===n&&c.namespaceURI===NS;});}
    function val(el,n){var c=kid(el,n);return c?c.textContent.trim():"";}
    function list(col,item){var c=kid(root,col);return c?Array.from(c.children).filter(function(x){return x.localName===item&&x.namespaceURI===NS;}):[];}
    function labels(el){var c=kid(el,"LabelCollection");return c?Array.from(c.children).map(function(x){return x.textContent.trim();}).filter(Boolean):[];}
    function group(col,item,fields){
      return list(col,item).map(function(el){
        var o={},any=false; fields.forEach(function(f){var v=val(el,f);if(v){o[f]=v;any=true;}});
        if(!any)return null; o.labels=labels(el); return o;
      }).filter(Boolean);
    }
    var c={
      names:group("NameCollection","Name",["FormattedName","Title","Prefix","GivenName","MiddleName","FamilyName","Generation","Suffix","NickName"]),
      emails:group("EmailAddressCollection","EmailAddress",["Address"]),
      phones:group("PhoneNumberCollection","PhoneNumber",["Number"]),
      addresses:group("PhysicalAddressCollection","PhysicalAddress",["POBox","ExtendedAddress","Street","Locality","Region","PostalCode","Country"]),
      positions:group("PositionCollection","Position",["Company","Organization","Department","JobTitle","Office"]),
      urls:group("UrlCollection","Url",["Value"]),
      dates:group("Dates","Date",["Value"]),
      notes:val(root,"Notes")
    };
    if(!c.names.length&&!c.emails.length&&!c.phones.length)fail("This contact has no name, email or phone number.");
    return c;
  }
  function esc(s){return String(s||"").replace(/\\/g,"\\\\").replace(/\r\n|\r|\n/g,"\\n").replace(/,/g,"\\,").replace(/;/g,"\\;");}
  function types(l){
    var map={voice:"VOICE",business:"WORK",personal:"HOME",mobile:"CELL",cellular:"CELL",fax:"FAX",pager:"PAGER",car:"CAR",preferred:"PREF",video:"VIDEO",modem:"MODEM",isdn:"ISDN",pcs:"PCS",bbs:"BBS"};
    var t=l.map(function(x){return map[x.toLowerCase().replace(/^wab:/,"")];}).filter(Boolean);
    return t.length?";TYPE="+Array.from(new Set(t)).join(","):"";
  }
  function fold(line){
    var enc=new TextEncoder(), o="", n=0;
    for(var ch of line){var s=enc.encode(ch).length;if(n+s>75){o+="\r\n ";n=1;}o+=ch;n+=s;}
    return o;
  }
  function vcard(c,fallback){
    var n=c.names[0]||{}, L=["BEGIN:VCARD","VERSION:3.0"];
    var full=n.FormattedName||[n.GivenName,n.MiddleName,n.FamilyName].filter(Boolean).join(" ")||(c.emails[0]||{}).Address||fallback;
    L.push("FN:"+esc(full));
    L.push("N:"+[n.FamilyName,n.GivenName,n.MiddleName,n.Title||n.Prefix,[n.Generation,n.Suffix].filter(Boolean).join(" ")].map(esc).join(";"));
    if(n.NickName)L.push("NICKNAME:"+esc(n.NickName));
    c.emails.forEach(function(e){if(e.Address)L.push("EMAIL"+types(e.labels)+":"+esc(e.Address));});
    c.phones.forEach(function(p){L.push("TEL"+types(p.labels)+":"+esc(p.Number));});
    c.addresses.forEach(function(a){L.push("ADR"+types(a.labels)+":"+[a.POBox,a.ExtendedAddress,a.Street,a.Locality,a.Region,a.PostalCode,a.Country].map(esc).join(";"));});
    var p=c.positions[0];
    if(p){var org=p.Company||p.Organization;if(org||p.Department)L.push("ORG:"+esc(org)+(p.Department?";"+esc(p.Department):""));if(p.JobTitle)L.push("TITLE:"+esc(p.JobTitle));}
    c.urls.forEach(function(u){L.push("URL:"+u.Value.replace(/[\r\n]/g,""));});
    c.dates.forEach(function(x){var m=/^(\d{4}-\d{2}-\d{2})/.exec(x.Value);if(m&&x.labels.some(function(l){return /birthday/i.test(l);}))L.push("BDAY:"+m[1]);});
    if(c.notes)L.push("NOTE:"+esc(c.notes));
    L.push("END:VCARD");
    return L.map(fold).join("\r\n")+"\r\n";
  }
  function flat(c){
    var r={}, n=c.names[0]||{};
    r.name=n.FormattedName||""; r.given_name=n.GivenName||""; r.family_name=n.FamilyName||""; r.nickname=n.NickName||"";
    function join(a,f){return a.map(function(x){return f(x)+(x.labels.length?" ("+x.labels.join("/")+")":"");}).join("; ");}
    r.emails=join(c.emails,function(e){return e.Address;});
    r.phones=join(c.phones,function(p){return p.Number;});
    r.addresses=join(c.addresses,function(a){return [a.POBox,a.ExtendedAddress,a.Street,a.Locality,a.Region,a.PostalCode,a.Country].filter(Boolean).join(", ");});
    r.organizations=join(c.positions,function(p){return [p.Company||p.Organization,p.Department,p.JobTitle].filter(Boolean).join(", ");});
    r.urls=join(c.urls,function(u){return u.Value;});
    r.dates=join(c.dates,function(d){return d.Value;});
    r.notes=c.notes;
    return r;
  }
  window.ConvertOldContacts=async function(file,target){
    var ext=file.name.split(".").pop().toLowerCase(), text=decode(await file.arrayBuffer());
    if(ext==="contact"){
      var c=contact(text);
      if(target==="vcf")return out(vcard(c,file.name.replace(/\.contact$/i,"")),"text/vcard");
      if(target==="json")return out(JSON.stringify(c,null,2),"application/json");
      var r=flat(c);return out(csvOut(Object.keys(r),[r]),"text/csv");
    }
    var msgs=vmg(text);
    if(target==="json")return out(JSON.stringify({format:"vMessage",messages:msgs},null,2),"application/json");
    if(target==="txt")return out(msgs.map(function(m){
      return [m.date||m.timestamp,m.box,m.sender?"From: "+m.sender:"",m.recipient?"To: "+m.recipient:""].filter(Boolean).join(" | ")+"\n"+m.text+"\n";
    }).join("\n"),"text/plain");
    return out(csvOut(["box","status","type","date","timestamp","sender","recipient","name","text"],msgs),"text/csv");
  };
})();
