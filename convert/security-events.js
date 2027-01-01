// ArcSight CEF (.cef) and IBM QRadar LEEF (.leef) security event logs to CSV or JSON
(function(){
  const bad=m=>{throw Error(m);};
  // split off `count` pipe separated header fields; "\|" and "\\" are escapes
  function header(s,count){
    const out=[];let f='',i=0;
    for(;i<s.length&&out.length<count;i++){
      if(s[i]==='\\'&&(s[i+1]==='|'||s[i+1]==='\\')){f+=s[++i];continue;}
      if(s[i]==='|'){out.push(f);f='';}else f+=s[i];
    }
    if(out.length<count){out.push(f);i=s.length;}
    return [out,s.slice(i)];
  }
  const cefValue=v=>v.replace(/\\(\\|=|n|r|\|)/g,(x,c)=>c==='n'?'\n':c==='r'?'\r':c);
  function cefExtension(s){
    const re=/(^|\s)([A-Za-z0-9_.\-\[\]]+)=/g,keys=[];let m;
    while((m=re.exec(s)))keys.push({key:m[2],at:m.index,from:re.lastIndex});
    if(s.trim()&&(!keys.length||s.slice(0,keys[0].at).trim()))return null;
    return keys.map((k,i)=>[k.key,cefValue(s.slice(k.from,i+1<keys.length?keys[i+1].at:s.length).replace(/\s+$/,''))]);
  }
  function event(line,kind){
    const at=line.indexOf(kind==='cef'?'CEF:':'LEEF:');if(at<0)return null;
    const prefix=line.slice(0,at).trim(),body=line.slice(at);
    if(kind==='cef'){
      const [h,rest]=header(body,7);
      if(h.length<7||!/^CEF:\d+$/.test(h[0]))return null;
      const ext=cefExtension(rest);if(!ext)return null;
      return {prefix,header:{cef_version:h[0].slice(4),device_vendor:h[1],device_product:h[2],device_version:h[3],signature_id:h[4],name:h[5],severity:h[6]},fields:ext};
    }
    let [h,rest]=header(body,5);
    if(h.length<5||!/^LEEF:[12]\.0$/.test(h[0]))return null;
    let delimiter='\t';
    if(h[0]==='LEEF:2.0'){
      const m=/^((?:0?x[0-9A-Fa-f]{1,4})|[^=]?)\|/.exec(rest);
      if(m){
        const d=m[1];rest=rest.slice(m[0].length);
        if(d.length>1)delimiter=String.fromCharCode(parseInt(d.replace(/^0?x/,''),16));else if(d)delimiter=d;
      }
    }
    const fields=[];
    for(const part of rest.split(delimiter)){
      if(!part.trim())continue;
      const e=part.indexOf('=');if(e<1)return null;
      fields.push([part.slice(0,e).trim(),part.slice(e+1)]);
    }
    return {prefix,header:{leef_version:h[0].slice(5),vendor:h[1],product:h[2],product_version:h[3],event_id:h[4]},fields};
  }
  window.ConvertSecurityEvents=async function(file,target){
    if(file.size>50*1024*1024)bad('This log is too large (50 MB limit).');
    const bytes=new Uint8Array(await file.arrayBuffer());
    if(bytes.subarray(0,4096).includes(0))bad('This is not a text event log.');
    const kind=/\.leef$/i.test(file.name)?'leef':'cef',label=kind.toUpperCase();
    const lines=new TextDecoder().decode(bytes).replace(/^\uFEFF/,'').split(/\r\n?|\n/);
    const events=[];
    for(let n=0;n<lines.length;n++){
      if(!lines[n].trim())continue;
      const e=event(lines[n],kind);
      if(!e)bad('Line '+(n+1)+' is not a '+label+' event, so nothing was converted.');
      events.push(e);
      if(events.length>300000)bad('This log has too many events to convert here.');
    }
    if(!events.length)bad('No '+label+' events were found.');
    if(target==='json'){
      // a repeated key keeps every value
      const out=events.map(e=>{const f=new Map();for(const [k,v] of e.fields)f.set(k,f.has(k)?[].concat(f.get(k),v):v);return {prefix:e.prefix,...e.header,extension:Object.fromEntries(f)};});
      return new Blob([JSON.stringify(out,null,2)],{type:'application/json'});
    }
    const keys=new Set();for(const e of events)for(const [k] of e.fields)keys.add(k);
    if(keys.size>500)bad('This log has too many different keys for a table. Try JSON instead.');
    const head=Object.keys(events[0].header),all=Array.from(keys),hasPrefix=events.some(e=>e.prefix);
    if(events.length*(head.length+all.length)>5e6)bad('This table is too large to build here. Try JSON instead.');
    const cell=v=>{let c=String(v);if(/^[=+\-@\t\r]/.test(c)&&!/^-?\d+(\.\d+)?$/.test(c))c="'"+c;return /[",\r\n]/.test(c)?'"'+c.replace(/"/g,'""')+'"':c;};
    const table=[[...(hasPrefix?['prefix']:[]),...head,...all]];
    for(const e of events){
      const f=new Map();for(const [k,v] of e.fields)f.set(k,f.has(k)?f.get(k)+'; '+v:v);
      table.push([...(hasPrefix?[e.prefix]:[]),...head.map(h=>e.header[h]),...all.map(k=>f.get(k)??'')]);
    }
    return new Blob([table.map(r=>r.map(cell).join(',')).join('\r\n')+'\r\n'],{type:'text/csv'});
  };
})();
