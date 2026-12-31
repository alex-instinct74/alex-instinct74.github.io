// DNS zone files (.zone, BIND master format) to CSV or JSON records
(function(){
  const bad=m=>{throw Error(m);};
  const TYPES=new Set(['A','AAAA','AFSDB','ALIAS','ANAME','CAA','CDNSKEY','CDS','CERT','CNAME','DHCID','DNAME','DNSKEY','DS','HINFO','HTTPS','LOC','MX','NAPTR','NS','NSEC','NSEC3','NSEC3PARAM','OPENPGPKEY','PTR','RP','RRSIG','SMIMEA','SOA','SPF','SRV','SSHFP','SVCB','TLSA','TXT','URI','ZONEMD']);
  const TTL=/^(?:\d+[smhdwSMHDW]?)+$/;
  const seconds=t=>{let n=0;for(const m of t.matchAll(/(\d+)([smhdw]?)/gi))n+=Number(m[1])*({'':1,s:1,m:60,h:3600,d:86400,w:604800})[m[2].toLowerCase()];return n;};
  // split into logical lines of tokens; parentheses continue a line, quotes keep spaces and semicolons
  function logical(text){
    const out=[];let tokens=[],token=null,paren=0,quote=false,indented=false,start=true,line=1,first=1;
    const push=()=>{if(token!==null){tokens.push(token);token=null;}};
    for(let i=0;i<=text.length;i++){
      const c=i<text.length?text[i]:'\n';
      if(start){indented=(c===' '||c==='\t');start=false;first=line;}
      if(quote){
        if(c==='\\'&&i+1<text.length){token+=c+text[++i];continue;}
        token+=c;if(c==='"'){quote=false;push();}else if(c==='\n')bad('Line '+line+' has a quoted string that never closes.');
        continue;
      }
      if(c==='\\'&&i+1<text.length){token=(token||'')+c+text[++i];continue;}
      if(c==='"'){push();token='"';quote=true;}
      else if(c===';'){while(i+1<text.length&&text[i+1]!=='\n')i++;}
      else if(c==='('){push();paren++;}
      else if(c===')'){push();if(--paren<0)bad('Line '+line+' closes a bracket that was never opened.');}
      else if(c===' '||c==='\t'||c==='\r')push();
      else if(c==='\n'){
        push();line++;
        if(!paren){if(tokens.length)out.push({tokens,indented,line:first});tokens=[];start=true;}
      }else token=(token||'')+c;
    }
    if(paren||quote)bad('This zone file ends inside a bracket or a quoted string.');
    return out;
  }
  function parse(text){
    let origin='',ttl=null,last=null,lastTtl=null;const records=[];
    const full=n=>{if(n==='@')return origin||'@';if(/(^|[^\\])(\\\\)*\.$/.test(n))return n;return origin?n+(origin==='.'?'.':'.'+origin):n;};
    // which record data fields are domain names
    const NAMES={NS:[0],CNAME:[0],DNAME:[0],PTR:[0],ALIAS:[0],ANAME:[0],MX:[1],SRV:[3],SOA:[0,1],RP:[0,1],AFSDB:[1],SVCB:[1],HTTPS:[1]};
    for(const {tokens,indented,line} of logical(text)){
      const t=tokens.slice(),head=t[0].toUpperCase();
      if(!indented&&head[0]==='$'){
        if(head==='$ORIGIN'&&t[1]){origin=t[1].endsWith('.')?t[1]:full(t[1]);if(!origin.endsWith('.'))origin+='.';}
        else if(head==='$TTL'&&TTL.test(t[1]||''))ttl=seconds(t[1]);
        else if(head==='$INCLUDE')bad('This zone file pulls in another file with $INCLUDE, which is not available here.');
        else if(head==='$GENERATE')bad('This zone file uses $GENERATE, which is not expanded here.');
        else bad('Line '+line+' has a directive this page does not read.');
        continue;
      }
      let name=last;if(!indented)name=full(t.shift());
      if(name===null)bad('Line '+line+' has no record name.');
      let own=null,cls='IN';
      for(let k=0;k<2;k++){
        const u=(t[0]||'').toUpperCase();
        if(own===null&&TTL.test(u))own=seconds(t.shift());
        else if(u==='IN'||u==='CH'||u==='HS'){cls=u;t.shift();}
      }
      const type=(t.shift()||'').toUpperCase();
      if(!TYPES.has(type)&&!/^TYPE\d+$/.test(type))bad('Line '+line+' is not a DNS record. This reads BIND-style zone files.');
      if(!t.length)bad('Line '+line+' has a '+type+' record with no value.');
      for(const i of NAMES[type]||[])if(t[i]!==undefined)t[i]=full(t[i]);
      if(type==='SOA')for(let i=2;i<7;i++)if(t[i]&&TTL.test(t[i]))t[i]=String(seconds(t[i]));
      const effective=own??ttl??lastTtl??(type==='SOA'&&t[6]?Number(t[6]):null);
      if(own!==null)lastTtl=own;
      last=name;
      records.push({name,ttl:effective,class:cls,type,value:t.join(' ')});
      if(records.length>300000)bad('This zone is too large to convert here.');
    }
    if(!records.length)bad('No DNS records were found.');
    return records;
  }
  window.ConvertZone=async function(file,target){
    if(file.size>20*1024*1024)bad('This zone file is too large (20 MB limit).');
    const records=parse((await file.text()).replace(/^\uFEFF/,''));
    if(target==='json')return new Blob([JSON.stringify(records,null,2)],{type:'application/json'});
    const cell=v=>{let s=v===null?'':String(v);if(/^[=+\-@\t\r]/.test(s))s="'"+s;return /[",\r\n]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s;};
    return new Blob([[['name','ttl','class','type','value'],...records.map(r=>[r.name,r.ttl,r.class,r.type,r.value])].map(r=>r.map(cell).join(',')).join('\r\n')+'\r\n'],{type:'text/csv'});
  };
})();
