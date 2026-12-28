// Visual Studio test results (.trx) to CSV, JSON, a readable HTML report or JUnit XML
(function(){
  const bad=m=>{throw Error(m||'This is not a Visual Studio test results (.trx) file.');};
  const kids=(el,n)=>el?[...el.children].filter(c=>c.localName===n):[],kid=(el,n)=>kids(el,n)[0];
  const at=(el,n)=>el?.getAttribute(n)||'',txt=(el,n)=>kid(el,n)?.textContent.replace(/\r/g,'').trimEnd()||'';
  const secs=d=>{const m=/^(?:(\d+)\.)?(\d+):(\d+):(\d+(?:\.\d+)?)$/.exec(d);return m?+((+(m[1]||0))*86400+ +m[2]*3600+ +m[3]*60+ +m[4]).toFixed(7):0;};
  function read(text){
    const d=new DOMParser().parseFromString(text.replace(/^\uFEFF/,''),'application/xml'),root=d.documentElement;
    if(d.getElementsByTagName('parsererror').length||root.localName!=='TestRun')bad();
    const defs=new Map();
    for(const u of kids(kid(root,'TestDefinitions'),'UnitTest'))defs.set(at(u,'id'),at(kid(u,'TestMethod'),'className').split(',')[0]);
    const results=[];
    (function walk(list,depth){
      if(depth>20)bad('The results are nested too deeply.');
      for(const r of list){
        if(!/Result$|^TestResultAggregation$/.test(r.localName))continue;
        const out=kid(r,'Output'),err=kid(out,'ErrorInfo'),inner=kids(kid(r,'InnerResults'),r.localName).concat([...(kid(r,'InnerResults')?.children||[])].filter(c=>c.localName!==r.localName));
        results.push({class:defs.get(at(r,'testId'))||'',name:at(r,'testName'),outcome:at(r,'outcome')||'NotExecuted',seconds:secs(at(r,'duration')),start:at(r,'startTime'),
          message:txt(err,'Message'),stack_trace:txt(err,'StackTrace'),stdout:txt(out,'StdOut'),stderr:txt(out,'StdErr'),group:inner.length>0});
        walk(inner,depth+1);
      }
    })([...(kid(root,'Results')?.children||[])],0);
    const times=kid(root,'Times'),summary=kid(root,'ResultSummary');
    return {name:at(root,'name'),start:at(times,'start'),finish:at(times,'finish'),outcome:at(summary,'outcome'),results};
  }
  const x=s=>String(s).replace(/[^\t\n\r\x20-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu,'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
  const kind=o=>o==='Passed'||o==='PassedButRunAborted'||o==='Warning'?'passed':/^(Failed|Timeout|Aborted)$/.test(o)?'failed':o==='Error'?'error':'skipped';
  const cell=v=>{let s=String(v);if(typeof v==='string'&&/^[=+\-@\t\r]/.test(s))s="'"+s;return /[",\r\n]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s;};
  window.ConvertTrx=async function(file,target){
    if(file.size>60*1024*1024)bad('This file is too large to convert here.');
    const run=read(await file.text());
    // data-driven parents only summarise their rows, so totals count the rows themselves
    const leaves=run.results.filter(r=>!r.group);
    const count=k=>leaves.filter(r=>kind(r.outcome)===k).length;
    const totals={tests:leaves.length,passed:count('passed'),failed:count('failed'),errors:count('error'),skipped:count('skipped')};
    if(target==='json')return new Blob([JSON.stringify({...run,totals},null,2)+'\n'],{type:'application/json'});
    if(target==='csv'){const cols=['class','name','outcome','seconds','start','message','stack_trace','stdout','stderr'];
      return new Blob(['\uFEFF'+[cols.join(','),...leaves.map(r=>cols.map(c=>cell(r[c])).join(','))].join('\r\n')+'\r\n'],{type:'text/csv'});}
    if(target==='xml'){
      const groups=new Map();for(const r of leaves){const k=r.class||'Tests';if(!groups.has(k))groups.set(k,[]);groups.get(k).push(r);}
      const sum=l=>l.reduce((a,r)=>a+r.seconds,0).toFixed(3),n=(l,k)=>l.filter(r=>kind(r.outcome)===k).length;
      const suites=[...groups].map(([name,l])=>'  <testsuite name="'+x(name)+'" tests="'+l.length+'" failures="'+n(l,'failed')+'" errors="'+n(l,'error')+'" skipped="'+n(l,'skipped')+'" time="'+sum(l)+'">\n'+l.map(r=>{
        const k=kind(r.outcome),tag=k==='failed'?'failure':k==='error'?'error':null;
        let body=tag?'      <'+tag+' message="'+x(r.message).replace(/\n/g,'&#10;')+'">'+x(r.stack_trace)+'</'+tag+'>\n':k==='skipped'?'      <skipped'+(r.message?' message="'+x(r.message).replace(/\n/g,'&#10;')+'"':'')+'/>\n':'';
        if(r.stdout)body+='      <system-out>'+x(r.stdout)+'</system-out>\n';
        if(r.stderr)body+='      <system-err>'+x(r.stderr)+'</system-err>\n';
        return '    <testcase classname="'+x(name)+'" name="'+x(r.name)+'" time="'+r.seconds.toFixed(3)+'"'+(body?'>\n'+body+'    </testcase>':'/>')+'\n';}).join('')+'  </testsuite>\n').join('');
      return new Blob(['<?xml version="1.0" encoding="UTF-8"?>\n<testsuites tests="'+totals.tests+'" failures="'+totals.failed+'" errors="'+totals.errors+'">\n'+suites+'</testsuites>\n'],{type:'application/xml'});
    }
    const order={failed:0,error:0,skipped:1,passed:2},color={failed:'#b3261e',error:'#b3261e',skipped:'#8a6d00',passed:'#1b6e3a'};
    const pre=s=>s?'<pre>'+x(s)+'</pre>':'';
    const rows=[...leaves].sort((a,b)=>order[kind(a.outcome)]-order[kind(b.outcome)]).map(r=>'<tr><td style="color:'+color[kind(r.outcome)]+';font-weight:600">'+x(r.outcome)+'</td><td><div>'+x(r.name)+'</div><small>'+x(r.class)+'</small>'+pre(r.message)+pre(r.stack_trace)+pre(r.stdout)+pre(r.stderr)+'</td><td>'+r.seconds.toFixed(3)+' s</td></tr>').join('\n');
    return new Blob(['<!doctype html>\n<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Test results</title><style>body{font:15px system-ui,sans-serif;margin:24px;color:#222}table{border-collapse:collapse;width:100%}td,th{border-bottom:1px solid #ddd;padding:8px;vertical-align:top;text-align:left}pre{white-space:pre-wrap;word-break:break-word;background:#f5f5f5;padding:8px;font-size:12px}small{color:#666}td:last-child{white-space:nowrap}</style></head><body>\n<h1>Test results</h1>\n<p>'+x(run.name)+'</p>\n<p><b>'+totals.tests+'</b> tests: '+totals.passed+' passed, '+totals.failed+' failed, '+totals.errors+' errors, '+totals.skipped+' skipped</p>\n<table><tr><th>Outcome</th><th>Test</th><th>Time</th></tr>\n'+rows+'\n</table></body></html>\n'],{type:'text/html'});
  };
})();
