// Weka data sets (.arff), read on this device
(function(){
  const LIMIT=30*1024*1024;
  const bad=m=>{throw Error(m);};
  const cell=v=>{v=String(v??'');if(/^[=+\-@\t\r]/.test(v)&&!/^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/.test(v))v="'"+v;return /[",\r\n]/.test(v)?'"'+v.replace(/"/g,'""')+'"':v;};
  const ESC={n:'\n',r:'\r',t:'\t'};
  // one value starting at i; quoted values may hold commas and backslash escapes
  function token(s,i,stop){
    while(s[i]===' '||s[i]==='\t')i++;
    const q=s[i];
    if(q==='"'||q==="'"){
      let v='';for(i++;i<s.length&&s[i]!==q;i++){if(s[i]==='\\'&&i+1<s.length){i++;v+=ESC[s[i]]??s[i];}else v+=s[i];}
      if(i>=s.length)return null;
      return {v,quoted:true,end:i+1};
    }
    let j=i;while(j<s.length&&!stop.includes(s[j]))j++;
    return {v:s.slice(i,j).trim(),quoted:false,end:j};
  }
  function list(s,n){
    const out=[];let i=0;
    for(;;){
      const t=token(s,i,',');if(!t)bad('Line '+n+' has an unclosed quote.');
      out.push(t);i=t.end;
      while(s[i]===' '||s[i]==='\t')i++;
      if(i>=s.length)return out;
      if(s[i]!==',')bad('Line '+n+' is not a valid list of values.');
      i++;
    }
  }
  function parse(text){
    const attrs=[],rows=[],weights=[];let relation=null,data=false;
    const lines=text.split(/\r\n|\r|\n/);
    for(let i=0;i<lines.length;i++){
      let l=lines[i].trim();const n=i+1;
      if(!l||l[0]==='%')continue;
      if(!data){
        const m=l.match(/^@(\w+)\s*([\s\S]*)$/);if(!m)bad('Line '+n+' is not a valid ARFF header.');
        const k=m[1].toLowerCase();
        if(k==='relation'){const t=token(m[2],0,'');relation=t?t.v:m[2];}
        else if(k==='attribute'){
          const t=token(m[2],0,' \t{');if(!t||(!t.v&&!t.quoted))bad('Line '+n+' is missing an attribute name.');
          const rest=m[2].slice(t.end).trim();
          if(rest[0]==='{'){
            const close=rest.lastIndexOf('}');if(close<0)bad('Line '+n+' has an unclosed value set.');
            attrs.push({name:t.v,type:'nominal',values:list(rest.slice(1,close),n).map(x=>x.v)});
          }else{
            const type=rest.split(/\s+/)[0].toLowerCase();
            if(type==='relational')bad('This data set uses relational attributes, which this page does not read.');
            if(!['numeric','real','integer','string','date'].includes(type))bad('Line '+n+' has an unknown attribute type.');
            attrs.push({name:t.v,type,...(type==='date'&&rest.length>4?{format:token(rest.slice(4),0,'')?.v}:{})});
          }
        }else if(k==='data'){if(!attrs.length)bad('This ARFF file declares no attributes.');data=true;}
        else if(k!=='end')bad('Line '+n+' is not a valid ARFF header.');
        continue;
      }
      let weight=null;
      const w=l.match(/,\s*\{\s*([\d.eE+-]+)\s*\}$/);
      if(w){weight=Number(w[1]);l=l.slice(0,w.index).trim();}
      const kept=[];
      if(l[0]==='{'&&l.endsWith('}')){
        const row=attrs.map(a=>a.type==='nominal'?a.values[0]:a.type==='string'||a.type==='date'?'':'0');
        const inner=l.slice(1,-1).trim();
        for(let p=0;p<inner.length;){
          const m=inner.slice(p).match(/^\s*(\d+)\s+/);if(!m||+m[1]>=attrs.length)bad('Line '+n+' is not a valid sparse row.');
          const t=token(inner,p+m[0].length,',');if(!t)bad('Line '+n+' has an unclosed quote.');
          row[+m[1]]=t.v==='?'&&!t.quoted?null:t.v;p=t.end;
          while(inner[p]===' '||inner[p]==='\t')p++;
          if(p<inner.length){if(inner[p]!==',')bad('Line '+n+' is not a valid sparse row.');p++;}
        }
        kept.push(...row);
      }else{
        const t=list(l,n);
        if(t.length!==attrs.length)bad('Line '+n+' has '+t.length+' values but the file declares '+attrs.length+' attributes.');
        kept.push(...t.map(x=>x.v==='?'&&!x.quoted?null:x.v));
      }
      rows.push(kept);weights.push(weight);
      if(rows.length*attrs.length>3000000)bad('This data set is too large to read here.');
    }
    if(!data)bad('This file has no @data section, so it is not a readable ARFF file.');
    return {relation,attrs,rows,weights};
  }
  window.ConvertArff=async function(file,target){
    if(file.size>LIMIT)bad('This file is too large to read here.');
    const b=new Uint8Array(await file.arrayBuffer());
    if(b.includes(0))bad('This is not a text file.');
    let s;try{s=new TextDecoder('utf-8',{fatal:true}).decode(b);}catch(e){s=new TextDecoder('windows-1252').decode(b);}
    const d=parse(s.replace(/^\uFEFF/,''));
    const weighted=d.weights.some(w=>w!==null);
    if(target==='json'){
      const numeric=d.attrs.map(a=>['numeric','real','integer'].includes(a.type));
      return new Blob([JSON.stringify({relation:d.relation,attributes:d.attrs,data:d.rows.map(r=>r.map((v,i)=>v!==null&&numeric[i]&&Number.isFinite(Number(v))&&v!==''?Number(v):v)),...(weighted?{weights:d.weights.map(w=>w??1)}:{})},null,1)],{type:'application/json'});
    }
    const rows=[[...d.attrs.map(a=>a.name),...(weighted?['instance_weight']:[])],...d.rows.map((r,i)=>[...r,...(weighted?[d.weights[i]??1]:[])])];
    return new Blob([rows.map(r=>r.map(cell).join(',')).join('\r\n')+'\r\n'],{type:'text/csv'});
  };
})();
