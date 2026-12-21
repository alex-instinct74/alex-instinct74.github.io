(()=>{
  'use strict';
  const COLS={ofx:['date','amount','currency','type','payee','memo','id','checkNumber','accountType','statement'],qif:['date','amount','payee','memo','number','category','cleared','accountType','account']};
  const TYPES={__proto__:null,bank:'Bank',ccard:'Credit card',cash:'Cash'};
  const ERR=()=>Error('This file contains unsupported or malformed OFX data.');
  const dec=(b,e='utf-8')=>new TextDecoder(e,{fatal:true}).decode(b);
  function decode(b,ext){
    const utf16=b[0]===255&&b[1]===254?'utf-16le':b[0]===254&&b[1]===255?'utf-16be':null;
    if(utf16)return dec(b,utf16);
    const preview=new TextDecoder().decode(b.subarray(0,8192));
    if(ext==='ofx'){
      const pre=preview.split(/<OFX(?=[\s>])/i)[0];
      const value=pre.match(/^CHARSET:\s*([^\s]+)/im)?.[1]??pre.match(/^<\?xml\s[^?]*?\bencoding\s*=\s*['"]([^'"]+)['"]/i)?.[1];
      if(value&&!/^(?:NONE|UTF-?8|US-ASCII|ASCII|UNICODE)$/i.test(value)){
        const enc=/^\d+$/.test(value)?'windows-'+value:value;
        if(!/^(?:windows-125[0-8]|iso-8859-[0-9]{1,2}|shift[-_]jis)$/i.test(enc))throw Error('Unsupported OFX text encoding.');
        return dec(b,enc);
      }
    }
    try{return dec(b);}catch{if(ext==='qif')return dec(b,'windows-1252');throw Error('Unsupported OFX text encoding.');}
  }
  function csv(out,ext){
    function field(value){
      let s=String(value??'');
      const numeric=/^-?\d+(?:(?:,\d{3})+(?:\.\d+)?|[.,]\d+)?$/.test(s);
      if((!numeric&&/^\s*[=+@-]/.test(s))||/^[\t\r\n]/.test(s))s="'"+s;
      return /[",\r\n]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s;
    }
    return COLS[ext].join(',')+'\r\n'+out.map(r=>COLS[ext].map(c=>field(r[c])).join(',')).join('\r\n')+'\r\n';
  }
  function qif(s){
    let section='',account='',type='',p=Object.create(null),fields=0;
    const out=[];
    function finish(){
      if(!fields)return;
      if(section==='account')account=p.N||'';
      else if(section==='statement'){
        const amount=p.T===undefined?p.U:p.T;
        if(!p.D||p.D.length>64||!amount||!/^[-+]?\d(?:[0-9., '\u00a0]*\d)?$/.test(amount)||amount.length>72)throw Error('A QIF transaction is missing a usable date or amount.');
        if(out.length>=30000)throw Error('This statement exceeds 30,000 transactions.');
        out.push({date:p.D,amount,payee:p.P||'',memo:p.M||'',number:p.N||'',category:p.L||'',cleared:p.C||'',accountType:type,account});
      }
      p=Object.create(null);fields=0;
    }
    for(const raw of s.split(/\r\n?|\n/)){
      const line=raw.trim();if(!line)continue;
      if(line[0]==='!'){
        if(fields)throw Error('A QIF record is missing its end marker.');
        if(/^!account$/i.test(line)){section='account';continue;}
        const name=line.match(/^!type\s*:\s*(.+)$/i)?.[1]?.toLowerCase();
        section=name&&TYPES[name]?'statement':'';type=TYPES[name]||'';continue;
      }
      if(/^\^+$/.test(line)){finish();continue;}
      if(!section)continue;
      fields++;
      const key=line[0];if(!/^[DTPMNLUC]$/.test(key))continue;
      if(p[key]!==undefined){if(key==='D'||key==='T'||key==='U')throw Error('A QIF record has duplicate dates or amounts.');continue;}
      p[key]=line.slice(1).trim();
    }
    if(fields)throw Error('A QIF record is missing its end marker.');
    if(!out.length)throw Error('No supported bank, card or cash transactions found in this QIF file.');
    return out;
  }
  const knownSections=new Set('OFX BANKMSGSRSV1 STMTTRNRS STMTRS CREDITCARDMSGSRSV1 CCSTMTTRNRS CCSTMTRS BANKTRANLIST STMTTRN'.split(' '));
  const ents={__proto__:null,amp:'&',lt:'<',gt:'>',quot:'"',apos:"'",nbsp:' '};
  function expand(s){return s.replace(/&(#x[0-9a-f]{1,6}|#[0-9]{1,7}|amp|lt|gt|quot|apos|nbsp);/gi,(raw,v)=>{
    if(v[0]!=='#')return ents[v.toLowerCase()]||raw;
    const cp=v[1]?.toLowerCase()==='x'?parseInt(v.slice(2),16):parseInt(v.slice(1),10);
    return (cp>=32||[9,10,13].includes(cp))&&cp<=0x10ffff&&!(cp>=0xd800&&cp<=0xdfff)?String.fromCodePoint(cp):raw;
  });}
  function sgml(body){
    const closers=new Set();for(const m of body.matchAll(/<\/([A-Z][A-Z0-9_.-]*)\s*>/gi))closers.add(m[1].toUpperCase());
    const stack=[], root={name:'',children:[]};let offset=0,nodes=0;
    const addText=(n,s)=>{if(s.trim()){if(!n||n.children.length)throw ERR();n.text+=s;}};
    function implicit(nextClose){
      const e=stack.at(-1);if(!e||knownSections.has(e.name))return;
      const leaf=!e.children.length&&(!!e.text.trim()||!closers.has(e.name));
      if(leaf&&e.name!==nextClose)stack.pop();
    }
    for(const m of body.matchAll(/<!--[\s\S]*?-->|<(\/)?([A-Z][A-Z0-9_.-]*)(?:\s*)(\/?)>/gi)){
      const literal=body.slice(offset,m.index);if(literal.includes('<'))throw ERR();addText(stack.at(-1),literal);offset=m.index+m[0].length;
      if(!m[2])continue;
      const name=m[2].toUpperCase();
      implicit(m[1]?name:null);
      if(m[1]){if(m[3]||stack.pop()?.name!==name)throw ERR();continue;}
      if(++nodes>240000||stack.length>=64||stack.at(-1)?.text.trim())throw ERR();
      const n={name,children:[],text:''};(stack.at(-1)||root).children.push(n);
      if(!m[3])stack.push(n);
    }
    if(stack.length||body.slice(offset).trim()||root.children.length!==1||root.children[0].name!=='OFX')throw ERR();
    return root.children[0];
  }
  function parseOFX(s){
    if(/<!DOCTYPE\b|<!ENTITY\b/i.test(s))throw Error('Custom OFX document types and entities are unsupported.');
    const at=s.search(/<OFX\s*>/i);if(at<0)throw ERR();
    const prefix=s.slice(0,at).trim();
    if(/^<\?xml\s/i.test(prefix)||/^<\?OFX\s/i.test(prefix)){
      const d=new DOMParser().parseFromString(s,'application/xml');
      if(!d.querySelector('parsererror')&&d.documentElement.localName==='OFX'&&!d.documentElement.namespaceURI)return d.documentElement;
      // Some exporters attach an XML/OFX prolog to a complete 1.x-style SGML body.
      if(/^(?:<\?xml\b[^?]*\?>\s*)?(?:<\?OFX\s[^?]*\?>)?$/i.test(prefix))return sgml(s.slice(at));
      throw ERR();
    }
    if(prefix&&(!/^OFXHEADER\s*:\s*100\b/i.test(prefix)||prefix.includes('<')))throw ERR();
    return sgml(s.slice(at));
  }
  function ofx(s){
    const root=parseOFX(s), out=[];let statement=0;
    const children=(n,k)=>Array.from(n?.children||[]).filter(e=>e.name?e.name===k:e.localName===k&&e.namespaceURI===null);
    const one=(n,k)=>{const m=children(n,k);if(m.length>1)throw ERR();return m[0];};
    const get=(n,k)=>{const e=one(n,k);if(!e)return '';if(e.children.length)throw ERR();return (e.name?expand(e.text):e.textContent).trim();};
    for(const [message,trn,rsp,accountType] of [['BANKMSGSRSV1','STMTTRNRS','STMTRS','Bank'],['CREDITCARDMSGSRSV1','CCSTMTTRNRS','CCSTMTRS','Credit card']]){
      for(const container of children(root,message))for(const response of children(container,trn)){
        const status=one(response,'STATUS'), code=get(status,'CODE');
        if(code&&code!=='0')continue;
        const db=one(response,rsp);if(!db)continue;
        const list=one(db,'BANKTRANLIST');if(!list)continue;
        const items=children(list,'STMTTRN');if(!items.length)continue;
        statement++;const currency=get(db,'CURDEF');
        for(const t of items){
          const date=get(t,'DTPOSTED'),amount=get(t,'TRNAMT');
          if(!/^\d{8}(?:\d{6})?(?:\.\d+)?(?:\[[^\r\n\[\]]{1,40}\])?$/.test(date)||!/^[-+]?\d+(?:\.\d+)?$/.test(amount))throw Error('An OFX transaction is missing a usable posted date or amount.');
          if(out.length>=30000)throw Error('This statement exceeds 30,000 transactions.');
          out.push({date,amount,currency,type:get(t,'TRNTYPE'),payee:get(t,'NAME')||get(one(t,'PAYEE'),'NAME'),memo:get(t,'MEMO'),id:get(t,'FITID'),checkNumber:get(t,'CHECKNUM'),accountType,statement});
        }
      }
    }
    if(!out.length)throw Error('No supported bank or card transactions found in this OFX file.');
    return out;
  }
  window.ConvertBankExport=async function(file,ext,target){
    if(file.size>8*1024*1024)throw Error('Bank exports are limited to 8 MB.');
    const s=decode(new Uint8Array(await file.arrayBuffer()),ext), out=ext==='ofx'?ofx(s):qif(s);
    return target==='json'?new Blob([JSON.stringify(out)+'\n'],{type:'application/json'}):new Blob([csv(out,ext)],{type:'text/csv'});
  };
})();
