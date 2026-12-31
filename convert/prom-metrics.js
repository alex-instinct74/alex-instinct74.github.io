// Prometheus text exposition (.prom) and OpenMetrics (.openmetrics) to CSV or JSON
(function(){
  const bad=m=>{throw Error(m);};
  const NAME=/^[A-Za-z_:][A-Za-z0-9_:]*/,LABEL=/^[A-Za-z_][A-Za-z0-9_]*/;
  const VALUE=/^[+-]?(Inf(inity)?|NaN|(\d[\d_]*\.?\d*|\.\d+)([eE][+-]?\d+)?|0x[0-9a-fA-F.]+(p[+-]?\d+)?)$/i;
  const unescape=s=>s.replace(/\\(\\|n|")/g,(x,c)=>c==='n'?'\n':c);
  function quoted(s,i,fail){
    // s[i] is the opening quote; returns [text, index after the closing quote]
    let j=i+1;while(j<s.length&&s[j]!=='"')j+=s[j]==='\\'?2:1;
    if(j>=s.length)fail();
    return [unescape(s.slice(i+1,j)),j+1];
  }
  function labelSet(s,i,fail){
    // s[i] is "{"; a quoted string with no "=" is the metric name (UTF-8 names)
    const labels=[];let name='';i++;
    const space=()=>{while(s[i]===' '||s[i]==='\t')i++;};
    for(;;){
      space();if(s[i]==='}')return {labels,name,end:i+1};
      let key;
      if(s[i]==='"'){[key,i]=quoted(s,i,fail);space();if(s[i]!=='='){if(name)fail();name=key;key=null;}}
      else{const m=LABEL.exec(s.slice(i));if(!m)fail();key=m[0];i+=key.length;space();if(s[i]!=='=')fail();}
      if(key!==null){i++;space();if(s[i]!=='"')fail();let v;[v,i]=quoted(s,i,fail);labels.push([key,v]);}
      space();if(s[i]===',')i++;else if(s[i]!=='}')fail();
    }
  }
  const SUFFIXES={counter:['_total','_created'],histogram:['_bucket','_count','_sum','_created'],summary:['_count','_sum','_created'],gaugehistogram:['_bucket','_gcount','_gsum'],info:['_info']};
  function parse(text,open){
    const meta=new Map(),samples=[],lines=text.split('\n');let ended=false;
    const of=n=>{let m=meta.get(n);if(!m){m={type:'',help:'',unit:''};meta.set(n,m);}return m;};
    for(let n=0;n<lines.length;n++){
      const fail=()=>bad('Line '+(n+1)+' is not valid '+(open?'OpenMetrics':'Prometheus text format')+'.');
      const s=lines[n].replace(/\r$/,'').replace(/^[ \t]+/,'');
      if(!s)continue;
      if(ended)bad('There is content after the # EOF line.');
      if(s[0]==='#'){
        if(s.trim()==='# EOF'){ended=true;continue;}
        const m=/^#[ \t]+(HELP|TYPE|UNIT)[ \t]+("(?:\\.|[^"\\])*"|[^ \t]+)(?:[ \t]+(.*))?$/.exec(s);
        if(!m)continue;
        const name=m[2][0]==='"'?unescape(m[2].slice(1,-1)):m[2],rest=m[3]||'';
        if(m[1]==='HELP')of(name).help=unescape(rest);else of(name)[m[1].toLowerCase()]=rest.trim().toLowerCase();
        continue;
      }
      let i=0,name='',labels=[];
      const m=NAME.exec(s);if(m){name=m[0];i=name.length;}
      while(s[i]===' '||s[i]==='\t')i++;
      if(s[i]==='{'){const set=labelSet(s,i,fail);labels=set.labels;i=set.end;if(set.name){if(name)fail();name=set.name;}}
      else if(!m||(s[name.length]!==' '&&s[name.length]!=='\t'))fail();
      if(!name)fail();
      let rest=s.slice(i),exemplar=null;
      if(open){
        const x=/[ \t]+#[ \t]+(?=\{)/.exec(rest);
        if(x){
          const tail=rest.slice(x.index+x[0].length);rest=rest.slice(0,x.index);
          const set=labelSet(tail,0,fail),f=tail.slice(set.end).trim().split(/[ \t]+/);
          if(!VALUE.test(f[0])||f.length>2)fail();
          exemplar={labels:Object.fromEntries(set.labels),value:f[0],timestamp:f[1]||''};
        }
      }
      const f=rest.trim().split(/[ \t]+/);
      if(!VALUE.test(f[0])||f.length>2||(f[1]!==undefined&&!VALUE.test(f[1])))fail();
      samples.push({name,labels,value:f[0],timestamp:f[1]||'',exemplar});
      if(samples.length>500000)bad('This file has too many samples to convert here.');
    }
    if(!samples.length)bad('No metric samples were found.');
    if(open&&!ended)bad('This OpenMetrics file has no # EOF line, so it looks cut off.');
    return samples.map(x=>{
      let family=x.name,m=meta.get(family);
      if(!m||!m.type)for(const [type,list] of Object.entries(SUFFIXES)){
        const s=list.find(e=>x.name.endsWith(e)&&meta.get(x.name.slice(0,-e.length))?.type===type);
        if(s){family=x.name.slice(0,-s.length);m=meta.get(family);break;}
      }
      const out={name:x.name,family,type:m?.type||'',unit:m?.unit||'',help:m?.help||'',labels:Object.fromEntries(x.labels),value:x.value,timestamp:x.timestamp};
      if(x.exemplar)out.exemplar=x.exemplar;
      return out;
    });
  }
  window.ConvertPromMetrics=async function(file,target){
    if(file.size>50*1024*1024)bad('This metrics file is too large (50 MB limit).');
    const bytes=new Uint8Array(await file.arrayBuffer());
    if(bytes.subarray(0,4096).includes(0))bad('This is not a text metrics file (the binary protobuf format is not supported).');
    const rows=parse(new TextDecoder().decode(bytes).replace(/^\uFEFF/,''),/\.openmetrics$/i.test(file.name));
    if(target==='json')return new Blob([JSON.stringify(rows,null,2)],{type:'application/json'});
    const keys=new Set();for(const r of rows)for(const k in r.labels)keys.add(k);
    const wide=keys.size<=200,labels=wide?Array.from(keys):[],ex=rows.some(r=>r.exemplar);
    const cell=v=>{let c=String(v);if(/^[=+\-@\t\r]/.test(c)&&!VALUE.test(c))c="'"+c;return /[",\r\n]/.test(c)?'"'+c.replace(/"/g,'""')+'"':c;};
    const table=[['metric','type','value','timestamp',...(wide?labels.map(k=>'label:'+k):['labels']),...(ex?['exemplar']:[]),'unit','help']];
    for(const r of rows)table.push([r.name,r.type,r.value,r.timestamp,...(wide?labels.map(k=>Object.hasOwn(r.labels,k)?r.labels[k]:''):[JSON.stringify(r.labels)]),...(ex?[r.exemplar?JSON.stringify(r.exemplar):'']:[]),r.unit,r.help]);
    if(table.length*table[0].length>5e6)bad('This table is too large to build here. Try JSON instead.');
    return new Blob([table.map(r=>r.map(cell).join(',')).join('\r\n')+'\r\n'],{type:'text/csv'});
  };
})();
