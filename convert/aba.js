// Australian bank direct entry files (.aba) to CSV or JSON. Runs only on this device.
(function(){
  const bad=m=>{throw new Error(m||'This is not an ABA direct entry file.');};
  const CODE={'13':'debit','50':'credit','51':'credit (government security interest)','52':'credit (family allowance)','53':'credit (pay)','54':'credit (pension)','55':'credit (allotment)','56':'credit (dividend)','57':'credit (debenture interest)'};
  const money=s=>{if(!/^\d+$/.test(s.trim()))bad('This ABA file has an amount that is not a number.');const c=s.trim().padStart(3,'0');return c.slice(0,-2).replace(/^0+(?=\d)/,'')+'.'+c.slice(-2);};
  const date=s=>/^\d{6}$/.test(s)?'20'+s.slice(4)+'-'+s.slice(2,4)+'-'+s.slice(0,2):s.trim();
  const HEAD=['Processing date','Description','BSB','Account','Account name','Transaction code','Type','Amount','Reference','Trace BSB','Trace account','Remitter','Withholding tax','Indicator'];
  const quote=s=>{if(/^[=+\-@\t\r]/.test(s))s="'"+s;return /[",\r\n]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s;};
  function parse(text){
    const batches=[];let b=null;
    for(const line of text.split(/\r\n|\n|\r/)){
      if(!line.trim())continue;
      const f=(a,z)=>line.slice(a-1,z).trim();
      if(line[0]==='0'&&!b){
        b={bsb:f(2,8),account:f(9,17),sequence:f(19,20),bank:f(21,23),userName:f(31,56),userId:f(57,62),description:f(63,74),date:date(line.slice(74,80)),transactions:[],totals:null};
      }else if(line[0]==='1'&&b){
        if(line.length<112)bad('This ABA file has a transaction line that is cut short.');
        const code=f(19,20);
        b.transactions.push({bsb:f(2,8),account:f(9,17),indicator:f(18,18),code,type:CODE[code]||'code '+code,amount:money(line.slice(20,30)),name:f(31,62),reference:f(63,80),traceBsb:f(81,87),traceAccount:f(88,96),remitter:f(97,112),withholdingTax:money(line.slice(112,120)||'0')});
      }else if(line[0]==='7'&&b){
        b.totals={net:money(line.slice(20,30)),credits:money(line.slice(30,40)),debits:money(line.slice(40,50)),count:Number(f(75,80))};
        const cents=x=>Math.round(Number(x)*100),sum=d=>b.transactions.reduce((a,t)=>a+((t.code==='13')===d?cents(t.amount):0),0);
        b.totalsMatch=b.totals.count===b.transactions.length&&cents(b.totals.credits)===sum(false)&&cents(b.totals.debits)===sum(true);
        batches.push(b);b=null;
      }else if(!batches.length)bad();
      else break;
    }
    if(b)bad('This ABA file is cut off before its total record.');
    if(!batches.length||!batches.some(x=>x.transactions.length))bad('This ABA file holds no transactions.');
    return batches;
  }
  window.ConvertAba=async function(file,target){
    if(file.size>20*1024*1024)bad('This file is too large to convert here.');
    const batches=parse(new TextDecoder('windows-1252').decode(await file.arrayBuffer()));
    if(target==='json')return new Blob([JSON.stringify({batches},null,1)+'\n'],{type:'application/json'});
    const rows=batches.flatMap(b=>b.transactions.map(t=>[b.date,b.description,t.bsb,t.account,t.name,t.code,t.type,t.amount,t.reference,t.traceBsb,t.traceAccount,t.remitter,t.withholdingTax,t.indicator]));
    return new Blob([[HEAD,...rows].map(r=>r.map(x=>quote(String(x))).join(',')).join('\r\n')+'\r\n'],{type:'text/csv'});
  };
})();
