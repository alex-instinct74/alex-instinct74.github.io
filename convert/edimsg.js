// X12, EDIFACT and HL7 v2 messages to CSV, JSON or one-segment-per-line text, on device
(function(){
  const fail=m=>{throw Error(m);};
  // split on a separator, leaving escaped characters (EDIFACT release) attached
  function cut(s,sep,release){
    if(!release)return s.split(sep);
    const out=[];let cur='';
    for(let i=0;i<s.length;i++){const c=s[i];if(c===release&&i+1<s.length){cur+=c+s[++i];}else if(c===sep){out.push(cur);cur='';}else cur+=c;}
    out.push(cur);return out;
  }
  // composite elements become arrays; repeats become {repeats:[...]}
  function value(raw,comp,repeat,sub,unescape,release){
    if(repeat){const r=cut(raw,repeat,release);if(r.length>1)return {repeats:r.map(x=>value(x,comp,'',sub,unescape,release))};}
    const part=x=>{if(sub){const s=cut(x,sub,release);if(s.length>1)return s.map(unescape);}return unescape(x);};
    const c=cut(raw,comp,release);return c.length>1?c.map(part):part(raw);
  }
  function x12(t){
    if(!t.startsWith('ISA')||t.length<106)fail('This is not an X12 file: it does not start with an ISA header.');
    const el=t[3],comp=t[104],end=t[105],head=t.slice(0,105).split(el);
    if(head.length!==17||/[A-Za-z0-9 ]/.test(end))fail('The ISA header in this file is not the fixed width X12 requires.');
    const repeat=Number(head[12])>=402&&!/[A-Za-z0-9 ]/.test(head[11])?head[11]:'';
    const segments=t.split(end).map(s=>s.replace(/^[\r\n\s]+|[\r\n]+$/g,'')).filter(Boolean);
    return {standard:'X12',end,parse:segments.map(s=>{const p=s.split(el),isa=p[0]==='ISA';return {raw:p,tag:p[0],elements:p.slice(1).map(x=>isa?x:value(x,comp,repeat,'',y=>y,''))};})};
  }
  function edifact(t){
    let comp=':',el='+',release='?',end="'",body=t;
    if(t.startsWith('UNA')){comp=t[3];el=t[4];release=t[6]===' '?'':t[6];end=t[8];body=t.slice(9);}
    body=body.replace(/^\s+/,'');
    if(!/^(UNB|UNH)/.test(body))fail('This is not an EDIFACT interchange.');
    const segments=cut(body,end,release).map(s=>s.replace(/^[\r\n\s]+/,'')).filter(Boolean);
    const clean=x=>release?x.replace(new RegExp('\\'+release+'([^])','g'),'$1'):x;
    return {standard:'EDIFACT',end,parse:segments.map(s=>{const p=cut(s,el,release);return {raw:p,tag:p[0].split(comp)[0],elements:p.slice(1).map(x=>value(x,comp,'','',clean,release))};})};
  }
  function hl7(t){
    if(!/^(MSH|FHS|BHS)./.test(t))fail('This is not an HL7 v2 message: it does not start with an MSH segment.');
    const field=t[3],enc=t.slice(4).split(field)[0];
    if(enc.length<2||enc.length>5)fail('The HL7 header in this file is damaged.');
    const comp=enc[0],repeat=enc[1],esc=enc[2]||'',sub=enc[3]||'';
    const map={F:field,S:comp,T:sub,R:repeat,E:esc};
    const clean=x=>esc?x.split(esc).reduce((out,piece,i,all)=>{if(i%2===0)return out+piece;if(i===all.length-1)return out+esc+piece;return out+(Object.prototype.hasOwnProperty.call(map,piece)?map[piece]:piece==='.br'?'\n':esc+piece+esc);},''):x;
    const lines=t.split(/\r\n|\r|\n/).filter(l=>l.trim());
    return {standard:'HL7 v2',end:'',parse:lines.map(l=>{
      const p=l.split(field),tag=p[0];if(!/^[A-Z][A-Z0-9]{2}$/.test(tag))fail('A line in this message is not an HL7 segment.');
      // in header segments the field separator itself counts as field 1
      const header=/^(MSH|FHS|BHS)$/.test(tag);
      const raw=header?[tag,field,...p.slice(1)]:p;
      return {raw,tag,elements:raw.slice(1).map((x,i)=>header&&i<2?x:value(x,comp,repeat,sub,clean,''))};
    })};
  }
  window.ConvertEdi=async function(file,ext,target){
    if(file.size>20*1024*1024)fail('This file is too large to convert here.');
    const bytes=new Uint8Array(await file.arrayBuffer());let text;
    try{text=new TextDecoder('utf-8',{fatal:true}).decode(bytes);}catch(e){text=new TextDecoder('windows-1252').decode(bytes);}
    text=text.replace(/^[\ufeff\s\x0b]+/,'').replace(/[\x0b\x1c]/g,'');
    // the content decides the standard: .edi is used for both X12 and EDIFACT
    const doc=ext==='hl7'?hl7(text):/^(UNA|UNB|UNH)/.test(text)?edifact(text):/^(MSH|FHS|BHS)\W/.test(text)?hl7(text):x12(text);
    if(doc.parse.length>300000)fail('This file has too many segments to convert here.');
    if(target==='json')return new Blob([JSON.stringify({standard:doc.standard,segments:doc.parse.map(s=>({tag:s.tag,elements:s.elements}))},null,1)+'\n'],{type:'application/json'});
    if(target==='txt'){const sep=doc.end.trim()?doc.end:'';
      if(doc.standard==='HL7 v2')return new Blob([text.split(/\r\n|\r|\n/).filter(l=>l.trim()).join('\n')+'\n'],{type:'text/plain'});
      // keep the original separators so the lines are still the same message
      const el=doc.standard==='X12'?text[3]:text.startsWith('UNA')?text[4]:'+';
      return new Blob([(text.startsWith('UNA')?text.slice(0,9)+'\n':'')+doc.parse.map(s=>s.raw.join(el)+sep).join('\n')+'\n'],{type:'text/plain'});}
    const width=doc.parse.reduce((m,s)=>Math.max(m,s.raw.length-1),0);if(width*doc.parse.length>5e6)fail('This file is too large to lay out as a table. Choose JSON.');
    const cell=v=>{if(/^[=+\-@]/.test(v)&&isNaN(v))v="'"+v;return /[",\r\n]/.test(v)?'"'+v.replace(/"/g,'""')+'"':v;};
    const head=['segment_number','segment',...Array.from({length:width},(_,i)=>'e'+String(i+1).padStart(2,'0'))];
    return new Blob(['\ufeff'+[head,...doc.parse.map((s,i)=>[String(i+1),s.tag,...Array.from({length:width},(_,k)=>s.raw[k+1]||'')])].map(r=>r.map(cell).join(',')+'\r\n').join('')],{type:'text/csv'});
  };
})();
