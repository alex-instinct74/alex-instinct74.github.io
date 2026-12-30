// Compiled Qt translation files (.qm): every stored message back as a CSV table, JSON or a
// Qt Linguist .ts file, read on this device.
(function(){
  const bad=m=>{throw Error(m||'This is not a readable Qt translation file.');};
  const MAGIC=[0x3c,0xb8,0x64,0x18,0xca,0xef,0x9c,0x95,0xcd,0x21,0x1c,0xbf,0x60,0xa1,0xbd,0xdd];
  function read(b){
    if(MAGIC.some((v,i)=>b[i]!==v))bad();
    const d=new DataView(b.buffer,b.byteOffset,b.byteLength),utf8=new TextDecoder(),u16=new TextDecoder('utf-16be');
    const cut='This translation file is cut short.';
    const sections={};
    for(let p=16;p<b.length;){
      if(p+5>b.length)bad(cut);
      const tag=b[p],len=d.getUint32(p+1);p+=5;
      if(p+len>b.length)bad(cut);
      sections[tag]=b.subarray(p,p+len);p+=len;
    }
    const language=sections[0xa7]?utf8.decode(sections[0xa7]):'';
    const s=sections[0x69],rows=[];
    if(!s)bad('This translation file holds no messages.');
    const sd=new DataView(s.buffer,s.byteOffset,s.byteLength);
    let p=0,row={context:'',source:'',comment:'',forms:[]};
    const u32=()=>{if(p+4>s.length)bad(cut);const v=sd.getUint32(p);p+=4;return v;};
    const bytes=()=>{let n=u32();if(n===0xffffffff)n=0;if(p+n>s.length)bad(cut);const v=s.subarray(p,p+n);p+=n;return v;};
    const text=()=>utf8.decode(bytes()).replace(/\0+$/,'');
    while(p<s.length){
      const tag=s[p++];
      if(tag===1){rows.push(row);row={context:'',source:'',comment:'',forms:[]};}
      else if(tag===3)row.forms.push(u16.decode(bytes()));
      else if(tag===6)row.source=text();
      else if(tag===7)row.context=text();
      else if(tag===8)row.comment=text();
      else if(tag===2)row.source=u16.decode(bytes());
      else if(tag===4)row.context=u16.decode(bytes());
      else if(tag===5)u32();
      else bad('This translation file has a record this reader does not know.');
    }
    if(!rows.length)bad('This translation file holds no messages.');
    const order=(a,b)=>a<b?-1:a>b?1:0;
    rows.sort((a,b)=>order(a.context,b.context)||order(a.source,b.source)||order(a.comment,b.comment));
    return {language,rows};
  }
  const xml=s=>s.replace(/[&<>"'\x00-\x08\x0b-\x1f]/g,c=>c==='&'?'&amp;':c==='<'?'&lt;':c==='>'?'&gt;':c==='"'?'&quot;':c==="'"?'&apos;':'<byte value="x'+c.charCodeAt(0).toString(16)+'"/>');
  // Qt keeps shorter wordings of one string after U+009C
  function body(tag,t){
    const v=t.split('\u009c');
    return v.length>1?'<'+tag+' variants="yes">'+v.map(x=>'<lengthvariant>'+xml(x)+'</lengthvariant>').join('')+'</'+tag+'>':'<'+tag+'>'+xml(t)+'</'+tag+'>';
  }
  function ts({language,rows}){
    const out=['<?xml version="1.0" encoding="utf-8"?>','<!DOCTYPE TS>','<TS version="2.1"'+(language?' language="'+xml(language)+'"':'')+'>'];
    let current=null;
    for(const r of rows){
      if(r.context!==current){if(current!==null)out.push('</context>');current=r.context;out.push('<context>','    <name>'+xml(current)+'</name>');}
      const plural=r.forms.length>1;
      out.push('    <message'+(plural?' numerus="yes"':'')+'>','        <source>'+xml(r.source)+'</source>');
      if(r.comment)out.push('        <comment>'+xml(r.comment)+'</comment>');
      out.push('        '+(plural?'<translation>'+r.forms.map(f=>body('numerusform',f)).join('')+'</translation>':body('translation',r.forms[0]||'')),'    </message>');
    }
    if(current!==null)out.push('</context>');
    out.push('</TS>');return out.join('\n')+'\n';
  }
  window.ConvertQtQm=async function(file,target){
    if(file.size>30*1024*1024)bad('This file is too large to read here.');
    const data=read(new Uint8Array(await file.arrayBuffer()));
    if(target==='ts')return new Blob([ts(data)],{type:'application/xml'});
    if(target==='json')return new Blob([JSON.stringify({language:data.language,messages:data.rows.map(r=>({context:r.context,source:r.source,comment:r.comment,translations:r.forms}))},null,2)],{type:'application/json'});
    const q=v=>{let s=String(v);if(/^[=+\-@\t\r]/.test(s))s="'"+s;return /[",\n\r]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s;};
    const out=['context,source,comment,plural_form,translation'];
    for(const r of data.rows)(r.forms.length?r.forms:['']).forEach((f,i)=>out.push([q(r.context),q(r.source),q(r.comment),r.forms.length>1?i+1:'',q(f)].join(',')));
    return new Blob(['\uFEFF'+out.join('\r\n')+'\r\n'],{type:'text/csv'});
  };
})();
