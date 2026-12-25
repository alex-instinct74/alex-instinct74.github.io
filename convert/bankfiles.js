// ACH/NACHA payment files and BAI2 bank statements to CSV, Excel or JSON, on device
(function(){
  const fail=m=>{throw Error(m);};
  const money=(digits,places=2)=>{
    const m=/^\s*([+-]?)(\d*)\s*$/.exec(digits||'');if(!m||!m[2])return '';
    const n=m[2].replace(/^0+(?=\d)/,'').padStart(places+1,'0');
    return (m[1]==='-'?'-':'')+(places?n.slice(0,-places)+'.'+n.slice(-places):n);
  };
  const date=s=>/^\d{6}$/.test(s)?'20'+s.slice(0,2)+'-'+s.slice(2,4)+'-'+s.slice(4):s.trim();
  function ach(text){
    let lines=text.split(/\r\n|\n|\r/).filter(l=>l.trim());
    if(lines.length&&lines[0].length>94&&lines[0].startsWith('101'))lines=lines.flatMap(l=>l.match(/[^]{1,94}/g)); // files saved without line breaks
    if(!lines.length||!lines[0].startsWith('101'))fail('This is not an ACH (NACHA) payment file.');
    if(lines.length>300000)fail('This file is too large to convert here.');
    const file={},batches=[],rows=[];let batch=null,entry=null;
    lines.forEach((raw,i)=>{
      const l=raw.padEnd(94),f=(a,b)=>l.slice(a,b).trim(),type=l[0];
      if(type==='1')Object.assign(file,{immediate_destination:f(3,13),immediate_origin:f(13,23),created_date:date(l.slice(23,29)),destination_name:f(40,63),origin_name:f(63,86)});
      else if(type==='5'){batch={batch_number:f(87,94),company_name:f(4,20),company_id:f(40,50),sec_code:f(50,53),description:f(53,63),effective_date:date(l.slice(69,75)),entries:0,debit_total:'',credit_total:''};batches.push(batch);entry=null;}
      else if(type==='6'){
        if(!batch)fail('Line '+(i+1)+' is a payment outside any batch, so the file looks damaged.');
        const sec=batch.sec_code,code=f(1,3),iat=sec==='IAT',adv=sec==='ADV';
        const amount=adv?l.slice(27,39):l.slice(29,39);if(!/^\d+$/.test(amount))fail('Line '+(i+1)+' has an unreadable amount.');
        const direction=(sec==='ADV'?(+code%2?'credit':'debit'):/^(21|22|23|24|31|32|33|34|41|42|43|44|51|52|53|54)$/.test(code)?'credit':/^(26|27|28|29|36|37|38|39|46|47|48|49|55|56)$/.test(code)?'debit':'');
        entry={batch_number:batch.batch_number,company_name:batch.company_name,sec_code:sec,effective_date:batch.effective_date,transaction_code:code,direction,amount:money(amount),
          routing_number:l.slice(3,12).trim(),account_number:iat?f(39,74):adv?f(12,27):f(12,29),individual_id:iat||adv?'':f(39,54),name:iat?'':sec==='CTX'?f(58,74):f(54,76),trace_number:adv?'':f(79,94),addenda:''};
        batch.entries++;rows.push(entry);
      }
      else if(type==='7'){if(entry)entry.addenda+=(entry.addenda?' | ':'')+(l.slice(1,3)==='99'||l.slice(1,3)==='98'?l.slice(1,3)+' '+f(3,6)+' '+f(35,79):f(3,83)).replace(/\s+/g,' ').trim();}
      else if(type==='8'&&batch){const adv=batch.sec_code==='ADV';batch.debit_total=money(adv?l.slice(20,40):l.slice(20,32));batch.credit_total=money(adv?l.slice(40,60):l.slice(32,44));entry=null;}
      else if(type!=='9'&&type!=='8')fail('Line '+(i+1)+' is not an ACH record.');
    });
    if(!rows.length)fail('No payments were found in this file.');
    // compare each batch with its own control record so a damaged file is visible
    const cents=s=>s===''?null:BigInt(s.replace('.',''));
    for(const b of batches){
      const sum=d=>rows.filter(r=>r.batch_number===b.batch_number&&r.direction===d).reduce((a,r)=>a+cents(r.amount),0n);
      b.totals_match=b.debit_total===''?null:sum('debit')===cents(b.debit_total)&&sum('credit')===cents(b.credit_total);
    }
    return {rows,doc:{file,batches,entries:rows}};
  }
  function bai(text){
    const records=[];
    let number=0;
    for(const raw of text.split(/\r\n|\n|\r/)){
      number++;
      const line=raw.trim();if(!line)continue;
      const code=line.slice(0,2),owner=code==='88'&&records.length?records[records.length-1].slice(0,2):code;
      if(owner!=='16'&&/\/\s*[^\s\/]/.test(line))fail('Line '+number+' holds more than one record, a layout that is not supported here.');
      if(code==='88'){
        const last=records[records.length-1];if(!last)fail('This is not a BAI2 bank statement.');
        const rest=line.slice(3);
        if(last.endsWith('/'))records[records.length-1]=last.slice(0,-1)+','+rest;
        else records[records.length-1]=last+(last.startsWith('16')?' ':',')+rest;
      }else if(/^(01|02|03|16|49|98|99),/.test(line))records.push(line);
      else fail('Line '+number+' is not a BAI2 record, so the statement cannot be read reliably.');
      if(records.length>300000)fail('This file is too large to convert here.');
    }
    if(!records.length||!records[0].startsWith('01,'))fail('This is not a BAI2 bank statement.');
    const file={},accounts=[],rows=[];let group={},account=null;
    const places=c=>/^(JPY|KRW|CLP|ISK|VND)$/.test(c)?0:/^(BHD|KWD|JOD|OMR|TND|IQD|LYD)$/.test(c)?3:2;
    // reads the funds type and whatever extra fields it carries, returning how far to move
    function funds(f,i){
      const t=f[i]||'';
      if(t==='S')return [t,4];if(t==='V')return [t,3];
      if(t==='D'){const n=Number(f[i+1]||0);if(!(n>=0&&n<100))fail('A funds schedule in this file is damaged.');return [t,2+2*n];}
      return [t,1];
    }
    for(const record of records){
      const code=record.slice(0,2);
      if(code==='16'){
        if(!account)fail('A transaction appears outside any account, so the file looks damaged.');
        const f=record.split(','),type=f[1],[fund,used]=funds(f,3),at=3+used,n=Number(type);
        const bank=(f[at]||'').replace(/\/$/,''),customer=(f[at+1]||'').replace(/\/$/,'');
        rows.push({account:account.account,currency:account.currency,as_of_date:group.as_of_date,type_code:type,direction:n>=100&&n<400?'credit':n>=400&&n<700?'debit':'',amount:money((f[2]||'').replace(/\/$/,''),places(account.currency)),funds_type:fund.replace(/\/$/,''),bank_reference:bank,customer_reference:customer,text:f.slice(at+2).join(',').replace(/\s*\/\s*$/,'').trim()});
        continue;
      }
      const f=record.replace(/\/\s*$/,'').split(',');
      if(code==='01')Object.assign(file,{sender:f[1],receiver:f[2],created_date:date(f[3]||''),file_id:f[5]});
      else if(code==='02'){group={originator:f[2],as_of_date:date(f[4]||''),currency:f[6]||'USD'};account=null;}
      else if(code==='03'){
        const currency=f[2]||group.currency||'USD';
        account={account:f[1],currency,as_of_date:group.as_of_date,summaries:[]};accounts.push(account);
        for(let i=3;i<f.length;){
          if(!f[i]){i+=4;continue;}
          const [fund,used]=funds(f,i+3);
          account.summaries.push({type_code:f[i],amount:money(f[i+1],places(currency)),item_count:f[i+2]||'',funds_type:fund});i+=3+used;
        }
      }else if(code==='49'){if(account)account.control_total=money(f[1],places(account.currency));account=null;}
    }
    if(!accounts.length)fail('No accounts were found in this statement.');
    return {rows,doc:{file,accounts,transactions:rows}};
  }
  window.ConvertBankFile=async function(file,ext,target){
    if(file.size>30*1024*1024)fail('This file is too large to convert here.');
    const text=new TextDecoder().decode(await file.arrayBuffer()).replace(/^\ufeff/,'');
    const {rows,doc}=ext==='bai'||ext==='bai2'?bai(text):ach(text);
    if(target==='json')return new Blob([JSON.stringify(doc,null,2)+'\n'],{type:'application/json'});
    if(!rows.length)fail('This statement has balances but no transactions. Choose JSON to get the balances.');
    const head=Object.keys(rows[0]),table=[head,...rows.map(r=>head.map(k=>String(r[k]??'')))];
    if(target==='csv'){
      const cell=v=>{if(/^[=+\-@]/.test(v)&&isNaN(v))v="'"+v;return /[",\r\n]/.test(v)?'"'+v.replace(/"/g,'""')+'"':v;};
      return new Blob(['\ufeff'+table.map(r=>r.map(cell).join(',')+'\r\n').join('')],{type:'text/csv'});
    }
    const X=window.XLSX,book=X.utils.book_new();X.utils.book_append_sheet(book,X.utils.aoa_to_sheet(table),'Transactions');
    return new Blob([X.write(book,{type:'array',bookType:'xlsx',compression:true})],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});
  };
})();
