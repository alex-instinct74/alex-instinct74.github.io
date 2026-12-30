// LIBSVM / SVMlight sparse datasets (.libsvm, .svmlight) to CSV (one column per feature) or JSON.
(function(){
  const bad=m=>{throw Error(m||'This is not a LIBSVM format dataset.');};
  const NUM=/^[+-]?(?:\d+\.?\d*(?:[eE][+-]?\d+)?|\.\d+(?:[eE][+-]?\d+)?|inf(?:inity)?|nan)$/i;
  function read(src){
    const rows=[],used=new Set();let multi=false,qid=false,comments=false,values=0;
    const lines=src.replace(/^\uFEFF/,'').split(/\r?\n/);
    for(let n=0;n<lines.length;n++){
      let line=lines[n],comment='';const h=line.indexOf('#');
      if(h>=0){comment=line.slice(h+1).trim();line=line.slice(0,h);}
      line=line.trim();if(!line)continue;
      const w=line.split(/\s+/),row={label:'',features:[]};
      let i=0;
      if(!w[0].includes(':')){row.label=w[0];i=1;if(!row.label.split(',').every(x=>x===''||NUM.test(x)))bad('Line '+(n+1)+' does not start with a numeric label.');if(row.label.includes(','))multi=true;}
      let last=-1;
      for(;i<w.length;i++){
        const c=w[i].indexOf(':'),k=w[i].slice(0,c),v=w[i].slice(c+1);
        if(c<1||!NUM.test(v))bad('Line '+(n+1)+' has an entry that is not index:value.');
        if(k==='qid'){row.qid=v;qid=true;continue;}
        if(!/^\d+$/.test(k)||+k<=last)bad('Line '+(n+1)+' has feature numbers that are not increasing whole numbers.');
        last=+k;used.add(last);row.features.push([last,v]);
      }
      values+=row.features.length;
      if(comment){row.comment=comment;comments=true;}
      rows.push(row);
      if(rows.length>1000000||values>5000000)bad('This dataset is too large to convert here.');
    }
    if(!rows.length||!values)bad();
    let max=0,zero=false;for(const k of used){if(k>max)max=k;if(k===0)zero=true;}
    return {rows,first:zero?0:1,last:max,used:used.size,multi,qid,comments};
  }
  const cell=s=>{s=String(s);if(/^[=+\-@\t\r]/.test(s)&&!NUM.test(s))s="'"+s;return /[",\r\n]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s;};
  function csv(d){
    const width=d.last-d.first+1;
    if(width*d.rows.length>5000000||width>100000)bad('As a full table this dataset would have '+d.rows.length+' rows and '+width+' columns, which is too large. Use JSON, which keeps it sparse.');
    const head=['label'];if(d.qid)head.push('qid');for(let k=d.first;k<=d.last;k++)head.push('f'+k);if(d.comments)head.push('comment');
    const out=[head.join(',')];
    for(const r of d.rows){
      const a=new Array(width).fill('0');for(const [k,v] of r.features)a[k-d.first]=v;
      out.push([cell(r.label),...(d.qid?[cell(r.qid??'')]:[]),...a,...(d.comments?[cell(r.comment||'')]:[])].join(','));
    }
    return out.join('\n')+'\n';
  }
  window.ConvertLibsvm=async function(file,target){
    if(file.size>30*1024*1024)bad('This dataset is too large (30 MB limit).');
    const d=read(await file.text());
    if(target==='csv')return new Blob([csv(d)],{type:'text/csv'});
    const num=v=>{const x=Number(v);return Number.isFinite(x)?x:v;};
    return new Blob([JSON.stringify({rows:d.rows.length,firstFeature:d.first,lastFeature:d.last,data:d.rows.map(r=>{const o={label:d.multi?r.label.split(',').filter(Boolean).map(num):num(r.label)};if(r.qid!==undefined)o.qid=num(r.qid);o.features=Object.fromEntries(r.features.map(([k,v])=>[k,num(v)]));if(r.comment)o.comment=r.comment;return o;})})],{type:'application/json'});
  };
})();
