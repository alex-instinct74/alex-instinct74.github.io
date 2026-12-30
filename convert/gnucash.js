// GnuCash books (.gnucash, XML form, compressed or not) to CSV (one row per split) or JSON.
(function(){
  const bad=m=>{throw new Error(m||'This GnuCash file is damaged.');};
  const kids=(n,name)=>Array.from(n?n.children:[]).filter(c=>c.nodeName===name);
  const kid=(n,name)=>kids(n,name)[0];
  const text=(n,name)=>{const c=kid(n,name);return c?c.textContent:'';};
  // GnuCash stores amounts as exact fractions such as 45000/100
  function amount(s){
    const m=/^\s*(-?)(\d+)\/(\d+)\s*$/.exec(s);if(!m||/^0+$/.test(m[3]))bad('This file holds an amount that cannot be read: '+s.slice(0,40));
    const num=BigInt(m[2]),den=BigInt(m[3]);let places=0,scale=1n;
    while(places<18&&scale%den!==0n){places++;scale*=10n;}
    if(scale%den!==0n){places=10;scale=10n**10n;}
    const n=(num*scale*2n+den)/(den*2n),digits=String(n).padStart(places+1,'0');
    return (m[1]&&n?'-':'')+(places?digits.slice(0,-places)+'.'+digits.slice(-places):digits);
  }
  async function load(file){
    let bytes=new Uint8Array(await file.arrayBuffer());
    if(bytes[0]===0x1f&&bytes[1]===0x8b){
      try{bytes=new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());}catch(e){bad('This GnuCash file is cut off or damaged.');}
      if(bytes.length>3e8)bad('This book is too large to convert here.');
    }
    if(new TextDecoder().decode(bytes.subarray(0,15))==='SQLite format 3')bad('This book is saved in GnuCash database (SQLite) form. In GnuCash, use Save As with the XML data format, then convert that file.');
    const doc=new DOMParser().parseFromString(new TextDecoder().decode(bytes),'text/xml');
    if(doc.getElementsByTagName('parsererror').length)bad('This is not a readable GnuCash XML file. It may be cut off.');
    const book=doc.documentElement.nodeName==='gnc-v2'&&kid(doc.documentElement,'gnc:book');
    if(!book)bad('This is not a GnuCash book.');
    const byId=new Map();
    for(const a of kids(book,'gnc:account')){const c=kid(a,'act:commodity');byId.set(text(a,'act:id'),{id:text(a,'act:id'),name:text(a,'act:name'),type:text(a,'act:type'),code:text(a,'act:code')||undefined,description:text(a,'act:description')||undefined,commodity:c?text(c,'cmdty:id'):undefined,parent:text(a,'act:parent')});}
    const path=a=>{const out=[],seen=new Set();for(let x=a;x&&x.type!=='ROOT'&&!seen.has(x.id);x=byId.get(x.parent)){seen.add(x.id);out.unshift(x.name);}return out.join(':');};
    const accounts=[...byId.values()].filter(a=>a.type!=='ROOT').map(a=>({full_name:path(a),name:a.name,type:a.type,code:a.code,description:a.description,commodity:a.commodity}));
    const transactions=kids(book,'gnc:transaction').map(t=>{
      const posted=kid(t,'trn:date-posted'),currency=kid(t,'trn:currency');
      return {id:text(t,'trn:id'),date:text(posted,'ts:date').slice(0,10),num:text(t,'trn:num'),description:text(t,'trn:description'),currency:text(currency,'cmdty:id'),
        splits:kids(kid(t,'trn:splits'),'trn:split').map(s=>{const a=byId.get(text(s,'split:account'));if(!a)bad('A transaction in this book points to an account that is missing.');
          return {account:path(a),action:text(s,'split:action')||undefined,memo:text(s,'split:memo'),reconciled:text(s,'split:reconciled-state'),value:amount(text(s,'split:value')),quantity:amount(text(s,'split:quantity')),commodity:a.commodity};})};
    });
    transactions.sort((a,b)=>a.date<b.date?-1:a.date>b.date?1:0);
    return {accounts,transactions};
  }
  const NUMBER=/^-?\d+(\.\d+)?$/;
  const q=x=>{let s=x===undefined?'':String(x);if(/^[=+\-@\t\r]/.test(s)&&!NUMBER.test(s))s="'"+s;return /[",\r\n]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s;};
  window.ConvertGnucash=async function(file,target){
    if(file.size>100*1024*1024)bad('This file is too large to convert here.');
    const d=await load(file);
    if(target==='json')return new Blob([JSON.stringify(d,null,1)+'\n'],{type:'application/json'});
    if(!d.transactions.length)bad('This book holds no transactions yet. Choose JSON to get its account list.');
    const out=['date,num,description,account,memo,value,currency,quantity,commodity,reconciled,transaction_id\r\n'];
    for(const t of d.transactions)for(const s of t.splits)out.push([t.date,t.num,t.description,s.account,s.memo,s.value,t.currency,s.quantity,s.commodity,s.reconciled,t.id].map(q).join(',')+'\r\n');
    return new Blob(out,{type:'text/csv'});
  };
})();
