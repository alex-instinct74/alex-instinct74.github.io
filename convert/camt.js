// ISO 20022 bank statements (camt.052, .053, .054) to CSV or JSON, read on this device
(function(){
  function fail(m){throw new Error(m);}
  function kids(e,n){return e?Array.from(e.children).filter(function(c){return c.localName===n;}):[];}
  function at(e,path){path.split("/").forEach(function(n){e=kids(e,n)[0];});return e;}
  function txt(e,path){var x=path?at(e,path):e;return x?x.textContent.trim():"";}
  function first(e,paths){for(var i=0;i<paths.length;i++){var v=txt(e,paths[i]);if(v)return v;}return "";}
  function units(s){
    var m=/^(\d{1,18})(?:\.(\d{0,5}))?$/.exec(s);if(!m)fail("A statement amount is not a readable number.");
    return BigInt(m[1]+(m[2]||"").padEnd(5,"0"));
  }
  function money(e,ind){
    var a=kids(e,"Amt")[0];if(!a)fail("A balance or entry has no amount.");
    var s=a.textContent.trim();units(s);
    if(ind!=="CRDT"&&ind!=="DBIT")fail("A balance or entry does not say whether it is a credit or a debit.");
    return {amount:(ind==="DBIT"&&units(s)!==0n?"-":"")+s,currency:a.getAttribute("Ccy")||""};
  }
  function date(e,n){var d=kids(e,n)[0];return first(d,["Dt","DtTm"]);}
  function account(e){return first(e,["Id/IBAN","Id/Othr/Id"]);}
  function detail(t,ind){
    var p=at(t,"RltdPties"), who=ind==="DBIT"?"Cdtr":"Dbtr";
    var rmt=kids(t,"RmtInf")[0], info=kids(rmt,"Ustrd").map(function(x){return x.textContent.trim();});
    kids(rmt,"Strd").forEach(function(s){var r=txt(s,"CdtrRefInf/Ref");if(r)info.push(r);kids(s,"AddtlRmtInf").forEach(function(x){info.push(x.textContent.trim());});});
    return {counterparty:first(p,[who+"/Nm",who+"/Pty/Nm"]),counterparty_account:account(at(p,who+"Acct")),
      remittance:info.join(" "),end_to_end_id:txt(t,"Refs/EndToEndId"),transaction_id:first(t,["Refs/TxId","Refs/AcctSvcrRef"]),
      additional:txt(t,"AddtlTxInf")};
  }
  var COLS=["statement","account","entry","booking_date","value_date","amount","currency","status","reversal","counterparty","counterparty_account","remittance","end_to_end_id","transaction_id","bank_reference","transaction_code","description"];
  window.ConvertCamt=async function(file,target){
    if(file.size>20*1024*1024)fail("This statement is too large to read here.");
    var u=new Uint8Array(await file.arrayBuffer()), enc="utf-8";
    if(u[0]===0xff&&u[1]===0xfe)enc="utf-16le"; else if(u[0]===0xfe&&u[1]===0xff)enc="utf-16be";
    else{var em=/^(?:\xEF\xBB\xBF)?<\?xml[^>]*encoding=["']([A-Za-z0-9._-]+)["']/.exec(String.fromCharCode.apply(null,u.subarray(0,120)));if(em)enc=em[1];}
    var text;try{text=new TextDecoder(enc,{fatal:true}).decode(u);}catch(e){fail("The text encoding of this statement could not be read.");}
    if(/<!DOCTYPE/i.test(text))fail("Statements with a DTD are not read.");
    var doc=new DOMParser().parseFromString(text.replace(/^\s*<\?xml[^>]*\?>/,""),"application/xml");
    if(doc.getElementsByTagName("parsererror").length)fail("This statement is not well-formed XML (it may be cut off).");
    var root=doc.documentElement, body=null, item="";
    [["BkToCstmrStmt","Stmt"],["BkToCstmrAcctRpt","Rpt"],["BkToCstmrDbtCdtNtfctn","Ntfctn"]].forEach(function(k){var b=kids(root,k[0])[0];if(b){body=b;item=k[1];}});
    if(root.localName!=="Document"||!body)fail("This is not a camt.052, camt.053 or camt.054 bank message.");
    var rows=[], statements=kids(body,item).map(function(s){
      var id=txt(s,"Id"), acct=account(at(s,"Acct"));
      var balances=kids(s,"Bal").map(function(b){var m=money(b,txt(b,"CdtDbtInd"));return {type:first(b,["Tp/CdOrPrtry/Cd","Tp/CdOrPrtry/Prtry"]),date:date(b,"Dt"),amount:m.amount,currency:m.currency};});
      var entries=0;
      kids(s,"Ntry").forEach(function(n){
        entries++;
        var ind=txt(n,"CdtDbtInd"), m=money(n,ind), dom=at(n,"BkTxCd/Domn");
        var base={statement:id,account:acct,entry:entries,booking_date:date(n,"BookgDt"),value_date:date(n,"ValDt"),amount:m.amount,currency:m.currency,
          status:first(n,["Sts/Cd","Sts/Prtry","Sts"]),reversal:txt(n,"RvslInd"),bank_reference:first(n,["AcctSvcrRef","NtryRef"]),
          transaction_code:dom?[txt(dom,"Cd"),txt(dom,"Fmly/Cd"),txt(dom,"Fmly/SubFmlyCd")].filter(Boolean).join("/"):txt(n,"BkTxCd/Prtry/Cd"),description:txt(n,"AddtlNtryInf")};
        var txs=[];kids(n,"NtryDtls").forEach(function(d){txs=txs.concat(kids(d,"TxDtls"));});
        // split a batch into one row per payment only when the payment amounts add up to the booked amount
        var parts=txs.map(function(t){var a=kids(t,"Amt")[0]||at(t,"AmtDtls/TxAmt/Amt"), i=txt(t,"CdtDbtInd")||ind;
          return a&&a.getAttribute("Ccy")===m.currency&&/^\d+(\.\d{0,5})?$/.test(a.textContent.trim())?{s:a.textContent.trim(),i:i}:null;});
        var split=txs.length>1&&parts.every(Boolean)&&parts.reduce(function(sum,p){return sum+(p.i===ind?1n:-1n)*units(p.s);},0n)===units(m.amount.replace("-",""));
        function row(extra){var r={};COLS.forEach(function(c){r[c]=extra[c]!==undefined?extra[c]:base[c]!==undefined?base[c]:"";});rows.push(r);}
        if(split)txs.forEach(function(t,i){var d=detail(t,parts[i].i);d.amount=(parts[i].i==="DBIT"&&units(parts[i].s)!==0n?"-":"")+parts[i].s;row(d);});
        else{
          var ds=txs.map(function(t){return detail(t,txt(t,"CdtDbtInd")||ind);}), joined={};
          ds.forEach(function(d){Object.keys(d).forEach(function(k){if(d[k]){joined[k]=joined[k]||[];if(joined[k].indexOf(d[k])<0)joined[k].push(d[k]);}});});
          Object.keys(joined).forEach(function(k){joined[k]=joined[k].join(" | ");});
          if(joined.additional&&!base.description)joined.description=joined.additional;
          row(joined);
        }
      });
      return {id:id,account:acct,currency:txt(s,"Acct/Ccy"),balances:balances,entry_count:entries};
    });
    if(!statements.length)fail("This bank message holds no statement.");
    if(target==="json")return new Blob([JSON.stringify({message:(root.namespaceURI||"").split(":").pop(),statements:statements,transactions:rows},null,2)],{type:"application/json"});
    if(!rows.length)fail("This statement has no booked entries. Choose JSON to see its balances.");
    function q(v){v=String(v);return /[",\r\n]/.test(v)?'"'+v.replace(/"/g,'""')+'"':v;}
    return new Blob([[COLS.join(",")].concat(rows.map(function(r){return COLS.map(function(c){return q(r[c]);}).join(",");})).join("\r\n")+"\r\n"],{type:"text/csv"});
  };
})();
