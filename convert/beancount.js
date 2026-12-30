// Beancount plain-text accounting ledgers (.beancount) to CSV (one row per posting) or JSON,
// read on this device. Included files are not followed and balance assertions are not checked.
(function(){
  const bad=m=>{throw Error(m||'No Beancount entries were found in this file.');};
  const S=10n**18n;
  const dec=s=>{const m=/^(\d*)(?:\.(\d*))?$/.exec(s.replace(/,/g,''));if(!m||!(m[1]||m[2]))bad('Unreadable number "'+s.slice(0,30)+'".');return BigInt(m[1]||0)*S+BigInt(((m[2]||'')+'0'.repeat(18)).slice(0,18));};
  const places=s=>{const m=/\.(\d+)/.exec(s);return m?m[1].length:0;};
  const text=(v,min)=>{const neg=v<0n;if(neg)v=-v;let f=(v%S).toString().padStart(18,'0').replace(/0+$/,'');if(f.length<(min||0))f=f.padEnd(min,'0');return (neg&&v?'-':'')+(v/S)+(f?'.'+f:'');};
  const mul=(a,b)=>a*b/S;
  // arithmetic such as 40.00/3 or (2+3)*4 is allowed wherever a number is
  function number(src,at){
    let i=at,max=0,found=false;
    const ws=()=>{while(src[i]===' '||src[i]==='\t')i++;};
    function factor(depth){
      ws();if(depth>40)bad();
      if(src[i]==='-'){i++;return -factor(depth+1);}
      if(src[i]==='+'){i++;return factor(depth+1);}
      if(src[i]==='('){i++;const v=sum(depth+1);ws();if(src[i]!==')')bad('A bracket is not closed in an amount.');i++;return v;}
      const m=/^\d[\d,]*(?:\.\d*)?/.exec(src.slice(i,i+60));if(!m)return null;
      i+=m[0].length;found=true;max=Math.max(max,places(m[0]));return dec(m[0]);
    }
    function term(d){let v=factor(d);for(;v!==null;){ws();const op=src[i];if(op!=='*'&&op!=='/')break;i++;const w=factor(d);if(w===null)bad();if(op==='/'&&!w)bad('Division by zero in an amount.');v=op==='*'?mul(v,w):v*S/w;}return v;}
    function sum(d){let v=term(d);for(;v!==null;){ws();const op=src[i];if(op!=='+'&&op!=='-')break;i++;const w=term(d);if(w===null)bad();v=op==='+'?v+w:v-w;}return v;}
    const v=sum(0);
    return found&&v!==null?{value:v,places:max,end:i}:null;
  }
  const CUR=/^\s*([A-Z\/][A-Z0-9'._\/-]*)/;
  function amount(src){
    const n=number(src,0);let rest=n?src.slice(n.end):src;
    const c=CUR.exec(rest);if(c)rest=rest.slice(c[0].length);
    return {n:n?n.value:null,places:n?n.places:0,currency:c?c[1]:'',rest:rest.trim()};
  }
  // cut a comment that is not inside a string
  function strip(line){let q=false;for(let i=0;i<line.length;i++){const c=line[i];if(c==='\\'&&q)i++;else if(c==='"')q=!q;else if(c===';'&&!q)return line.slice(0,i);}return line;}
  const odd=s=>(s.replace(/\\./g,'').split('"').length-1)%2===1;
  const unquote=s=>s.slice(1,-1).replace(/\\(.)/g,(_,c)=>c==='n'?'\n':c==='t'?'\t':c);
  const strings=s=>(s.match(/"(?:\\.|[^"\\])*"/g)||[]).map(unquote);
  function metaValue(v){v=v.trim();if(v[0]==='"')return strings(v)[0]??v;return v;}

  function posting(line){
    const m=/^([!*#&?%PSTCURM]\s+)?([^\s:]+(?::[^\s:]+)+)\s*(.*)$/.exec(line);if(!m)return null;
    const p={account:m[2]};if(m[1])p.flag=m[1].trim();
    let rest=m[3].trim();
    if(rest){
      const u=amount(rest);
      if(u.n!==null){p.n=u.n;p.places=Math.max(u.places,places(text(u.n)));}
      p.currency=u.currency;rest=u.rest;
      if(rest[0]==='{'){
        const total=rest[1]==='{',end=rest.indexOf('}');if(end<0)bad('A cost in braces is not closed.');
        const inner=rest.slice(total?2:1,end);rest=rest.slice(end+(total?2:1)).trim();
        const cost={total};
        for(const part of inner.split(/,(?!\d{3}\b)/).map(x=>x.trim()).filter(Boolean)){
          if(/^\d{4}[-\/]\d\d[-\/]\d\d$/.test(part))cost.date=part.replace(/\//g,'-');
          else if(part[0]==='"')cost.label=strings(part)[0];
          else if(part!=='*'){
            const hash=part.indexOf('#'),c=amount(hash<0?part:part.slice(0,hash));
            if(c.n!==null){cost.n=c.n;cost.places=c.places;}
            if(c.currency)cost.currency=c.currency;
            if(hash>=0){const t=amount(part.slice(hash+1));cost.extra=t.n;if(t.currency)cost.currency=t.currency;}
          }
        }
        p.cost=cost;
      }
      if(rest[0]==='@'){
        const total=rest[1]==='@',c=amount(rest.slice(total?2:1));
        p.price={total,currency:c.currency};if(c.n!==null){p.price.n=c.n;p.price.places=c.places;}
      }
    }
    return p;
  }

  // what a posting contributes to the balance of its transaction
  function weight(p){
    if(p.n===undefined)return null;
    const sign=p.n<0n?-1n:1n,c=p.cost;
    if(c){
      if(c.n===undefined&&c.extra===undefined)return null;
      const v=c.total?sign*(c.n??c.extra):mul(p.n,c.n??0n)+(c.extra!==undefined&&c.extra!==null?sign*c.extra:0n);
      return c.currency?[c.currency,v]:null;
    }
    if(p.price){if(p.price.n===undefined||!p.price.currency)return null;return [p.price.currency,p.price.total?sign*p.price.n:mul(p.n,p.price.n)];}
    return p.currency?[p.currency,p.n]:null;
  }
  function balance(t){
    const open=t.postings.filter(p=>p.n===undefined);
    if(open.length!==1)return;
    const gap=open[0];if(gap.cost||gap.price)return;
    const sums=new Map(),scale=new Map();
    for(const p of t.postings){
      if(p===gap)continue;
      const w=weight(p);if(!w)return;
      sums.set(w[0],(sums.get(w[0])||0n)+w[1]);
      if(!p.cost&&!p.price)scale.set(w[0],Math.max(scale.get(w[0])||0,p.places||0));
    }
    const filled=[];
    for(const [currency,total] of sums){
      if(gap.currency&&gap.currency!==currency)continue;
      let v=-total;
      // round to the precision the other amounts in this currency are written with
      const d=scale.get(currency);
      if(d){const q=10n**BigInt(18-Math.min(d,18)),a=v<0n?-v:v;let k=a/q;const r=a%q;if(r*2n>q||(r*2n===q&&k%2n===1n))k++;v=(v<0n?-k:k)*q;}
      if(v)filled.push(Object.assign({},gap,{n:v,places:d||0,currency,computed:true}));
    }
    if(filled.length)t.postings.splice(t.postings.indexOf(gap),1,...filled);
  }

  function read(src){
    const raw=src.replace(/^\uFEFF/,'').split(/\r?\n/);
    const entries=[],options={},includes=[],plugins=[],tags=[];
    let cur=null,post=null,unread=0;
    for(let i=0;i<raw.length;i++){
      let line=raw[i];
      if(!/^\s*;/.test(line)&&!/^[*#:]/.test(line))for(let k=0;odd(strip(line))&&i+1<raw.length&&k<200;k++)line+='\n'+raw[++i];
      line=strip(line).replace(/\s+$/,'');
      if(!line.trim())continue;
      if(/^\s/.test(line)){
        if(!cur)continue;
        const body=line.trim();
        const meta=/^([a-z][\w-]*):(?:\s+([\s\S]*))?$/.exec(body);
        if(meta){const on=post||cur;(on.meta=on.meta||{})[meta[1]]=metaValue(meta[2]||'');continue;}
        if(cur.type!=='transaction')continue;
        if(/^[#^]/.test(body)){for(const w of body.split(/\s+/))(w[0]==='#'?cur.tags:cur.links).push(w.slice(1));continue;}
        const p=posting(body);
        if(p){cur.postings.push(p);post=p;}else unread++;
        continue;
      }
      cur=post=null;
      let m;
      if((m=/^(\d{4})[-\/](\d\d)[-\/](\d\d)\s+(\S+)\s*([\s\S]*)$/.exec(line))){
        const date=m[1]+'-'+m[2]+'-'+m[3],word=m[4];let rest=m[5];
        if(word==='txn'||/^[*!&#?%PSTCURM]$/.test(word)){
          const s=strings(rest),left=rest.replace(/"(?:\\.|[^"\\])*"/g,' ');
          cur={type:'transaction',date,flag:word==='txn'?'*':word,payee:s.length>1?s[0]:'',narration:s.length>1?s[1]:s[0]||'',tags:[...tags],links:[],postings:[]};
          for(const w of left.split(/[\s|]+/)){if(w[0]==='#')cur.tags.push(w.slice(1));else if(w[0]==='^')cur.links.push(w.slice(1));}
        }else if(['open','close','balance','price','commodity','pad','note','document','event','custom','query'].includes(word)){
          cur={type:word,date};
          const words=rest.split(/\s+/).filter(Boolean);
          if(word==='open'){cur.account=words[0]||'';const s=rest.slice(cur.account.length);const b=strings(s)[0];if(b)cur.booking=b;cur.currencies=s.replace(/"[^"]*"/,'').split(/[\s,]+/).filter(Boolean);}
          else if(word==='close')cur.account=words[0]||'';
          else if(word==='commodity')cur.currency=words[0]||'';
          else if(word==='pad'){cur.account=words[0]||'';cur.sourceAccount=words[1]||'';}
          else if(word==='balance'||word==='price'){
            cur[word==='balance'?'account':'currency']=words[0]||'';
            const body=rest.slice((words[0]||'').length),tol=body.indexOf('~'),a=amount(tol<0?body:body.slice(0,tol)+' '+body.slice(tol+1).replace(/^\s*[\d.,]+/,''));
            if(a.n===null)unread++;else{cur.amount=text(a.n,a.places);cur.amountCurrency=a.currency;}
          }else if(word==='note'||word==='document'){cur.account=words[0]||'';cur[word==='note'?'comment':'path']=strings(rest)[0]||'';}
          else if(word==='event'||word==='query'){const s=strings(rest);cur.name=s[0]||'';cur.value=s[1]||'';}
          else cur.values=rest.trim();
        }else{unread++;continue;}
        entries.push(cur);
        if(entries.length>300000)bad('This ledger has too many entries to convert here.');
      }else if((m=/^option\s+(.*)$/.exec(line))){const s=strings(m[1]);(options[s[0]]=options[s[0]]||[]).push(s[1]??'');}
      else if((m=/^include\s+(.*)$/.exec(line)))includes.push(strings(m[1])[0]||'');
      else if((m=/^plugin\s+(.*)$/.exec(line)))plugins.push(strings(m[1])[0]||'');
      else if((m=/^pushtag\s+#(\S+)/.exec(line)))tags.push(m[1]);
      else if((m=/^poptag\s+#(\S+)/.exec(line))){const k=tags.lastIndexOf(m[1]);if(k>=0)tags.splice(k,1);}
      else if(/^(pushmeta|popmeta)\b/.test(line)||/^[*#:!&?%;]/.test(line)){}
      else unread++;
    }
    if(!entries.length&&!includes.length)bad();
    for(const e of entries)if(e.type==='transaction')balance(e);
    entries.sort((a,b)=>a.date<b.date?-1:a.date>b.date?1:0);
    return {options,includes,plugins,unreadLines:unread,entries};
  }
  const money=(n,d)=>n===undefined||n===null?'':text(n,d);
  function flat(p){
    const o={account:p.account};if(p.flag)o.flag=p.flag;
    o.amount=money(p.n,p.places);o.currency=p.currency||'';
    if(p.computed)o.computed=true;
    if(p.cost){const c=p.cost;o.cost={amount:money(c.n,c.places),currency:c.currency||'',total:c.total};if(c.extra!==undefined&&c.extra!==null)o.cost.extraTotal=money(c.extra);if(c.date)o.cost.date=c.date;if(c.label)o.cost.label=c.label;}
    if(p.price)o.price={amount:money(p.price.n,p.price.places),currency:p.price.currency,total:p.price.total};
    if(p.meta)o.meta=p.meta;
    return o;
  }
  const cell=(v,isNumber)=>{let s=String(v);if(!isNumber&&/^[=+\-@\t\r]/.test(s))s="'"+s;return /[",\r\n]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s;};
  function csv(d){
    const out=['date,flag,payee,narration,account,amount,currency,cost,cost_currency,cost_is_total,price,price_currency,price_is_total,computed,tags,links'];
    for(const t of d.entries){
      if(t.type!=='transaction')continue;
      for(const x of t.postings){
        const p=flat(x),c=p.cost||{},q=p.price||{};
        out.push([t.date,cell(p.flag||t.flag),cell(t.payee),cell(t.narration),cell(p.account),p.amount,p.currency,c.amount||'',c.currency||'',p.cost?c.total:'',q.amount||'',q.currency||'',p.price?q.total:'',p.computed?'yes':'',cell(t.tags.join(' ')),cell(t.links.join(' '))].join(','));
      }
    }
    if(out.length===1)bad('This ledger has no transactions. Try the JSON output for its other entries.');
    return out.join('\n')+'\n';
  }
  window.ConvertBeancount=async function(file,target){
    if(file.size>20*1024*1024)bad('This ledger is too large (20 MB limit).');
    const d=read(await file.text());
    if(target==='csv')return new Blob([csv(d)],{type:'text/csv'});
    for(const e of d.entries)if(e.postings)e.postings=e.postings.map(flat);
    return new Blob([JSON.stringify(d,null,1)],{type:'application/json'});
  };
})();
