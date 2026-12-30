// 1Password export (.1pux, a ZIP holding export.data) to one CSV row per item, or JSON. Runs only on this device.
(function(){
  const bad=m=>{throw new Error(m||'This 1Password export is damaged.');};
  const CAT={'001':'Login','002':'Credit Card','003':'Secure Note','004':'Identity','005':'Password','006':'Document','100':'Software License','101':'Bank Account','102':'Database','103':'Driver License','104':'Outdoor License','105':'Membership','106':'Passport','107':'Reward Program','108':'Social Security Number','109':'Wireless Router','110':'Server','111':'Email Account','112':'API Credential','113':'Medical Record','114':'SSH Key','115':'Crypto Wallet'};
  const list=x=>Array.isArray(x)?x:[];
  function value(v){
    if(!v||typeof v!=='object')return '';
    const [kind,x]=Object.entries(v)[0]||[];
    if(x===null||x===undefined||x==='')return '';
    if(kind==='date'&&typeof x==='number')return new Date(x*1000).toISOString().slice(0,10);
    if(kind==='monthYear'&&typeof x==='number'&&x>0)return String(x).replace(/^(\d{4})(\d\d)$/,'$1-$2');
    if(kind==='address')return [x.street,x.city,x.state,x.zip,x.country].filter(Boolean).join(', ');
    if(kind==='email'&&typeof x==='object')return x.email_address||'';
    if(kind==='file')return 'file: '+(x.fileName||x.documentId||'');
    if(kind==='sshKey')return x.privateKey||JSON.stringify(x);
    return typeof x==='object'?JSON.stringify(x):String(x);
  }
  function row(item,vault,account){
    const d=item.details||{},o=item.overview||{},fields=[],totps=[];
    let username='',password=d.password||'';
    for(const f of list(d.loginFields)){
      if(f.designation==='username'&&!username)username=f.value||'';
      else if(f.designation==='password'&&f.value)password=f.value;
      else if(f.value)fields.push([f.name||f.id||'form field',String(f.value)]);
    }
    for(const s of list(d.sections))for(const f of list(s.fields)){
      const v=value(f.value);if(!v)continue;
      if(f.value.totp!==undefined&&!totps.length)totps.push(v);
      else fields.push([[s.title,f.title||f.id].filter(Boolean).join(' / '),v]);
    }
    for(const u of list(o.urls))if(u.url&&u.url!==o.url)fields.push([u.label||'website',u.url]);
    for(const h of list(d.passwordHistory))if(h.value)fields.push(['previous password'+(h.time?' ('+new Date(h.time*1000).toISOString().slice(0,10)+')':''),h.value]);
    const files=[];if(d.documentAttributes&&d.documentAttributes.fileName)files.push(d.documentAttributes.fileName);
    return {account,vault,type:CAT[item.categoryUuid]||'Category '+(item.categoryUuid||'unknown'),title:o.title||'',url:o.url||'',username,password,totp:totps[0]||'',notes:d.notesPlain||'',fields,tags:list(o.tags),files,favorite:!!item.favIndex,archived:item.state==='archived'};
  }
  const guard=s=>/^[=+\-@\t\r]/.test(s)?"'"+s:s;
  const quote=s=>/[",\r\n]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s;
  window.ConvertOnepux=async function(file,target){
    if(file.size>200*1024*1024)bad('This export is too large to convert here.');
    let zip;try{zip=await window.JSZip.loadAsync(await file.arrayBuffer());}catch(e){bad('This is not a 1Password export (.1pux), or it is damaged.');}
    const entry=zip.file('export.data');if(!entry)bad('This is not a 1Password export: export.data is missing.');
    let data;try{data=JSON.parse(await entry.async('string'));}catch(e){bad();}
    const items=[];
    for(const a of list(data.accounts))for(const v of list(a.vaults))for(const i of list(v.items)){
      const item=i.item||i;if(item.trashed===true||item.trashed==='Y')continue;
      items.push(row(item,(v.attrs&&v.attrs.name)||'',(a.attrs&&(a.attrs.accountName||a.attrs.name))||''));
    }
    if(!items.length)bad('This export holds no items.');
    if(target==='json')return new Blob([JSON.stringify({items:items.map(r=>({...r,fields:r.fields.map(([name,v])=>({name,value:v}))}))},null,1)+'\n'],{type:'application/json'});
    const head=['title','url','username','password','totp','notes','type','vault','tags','favorite','archived','fields','attached files'];
    // usernames, passwords and one-time codes are written exactly; other cells are kept from running as spreadsheet formulas
    const lines=items.map(r=>[guard(r.title),guard(r.url),r.username,r.password,r.totp,guard(r.notes),r.type,guard(r.vault),guard(r.tags.join('; ')),r.favorite?'yes':'',r.archived?'yes':'',guard(r.fields.map(([n,v])=>n+': '+v).join('\n')),guard(r.files.join('; '))].map(x=>quote(String(x))).join(','));
    return new Blob([head.join(',')+'\r\n'+lines.join('\r\n')+'\r\n'],{type:'text/csv'});
  };
})();
