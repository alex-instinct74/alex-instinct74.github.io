// Terraform and OpenTofu variable files (.tfvars) to JSON. Runs only on this device.
// Variable files hold plain values only, so anything that needs evaluating is rejected.
(function(){
  function parse(src){
    let p=0,depth=0;
    const bad=m=>{const line=src.slice(0,p).split('\n').length;throw Error((m||'This is not a readable .tfvars file')+' (line '+line+').');};
    // newlines matter between entries, so they are only skipped when asked
    function skip(lines){
      for(;;){
        const c=src[p];
        if(c===' '||c==='\t'||c==='\r'||(lines&&c==='\n'))p++;
        else if(c==='#'||(c==='/'&&src[p+1]==='/')){while(p<src.length&&src[p]!=='\n')p++;}
        else if(c==='/'&&src[p+1]==='*'){const e=src.indexOf('*/',p+2);if(e<0)bad('A comment is never closed');p=e+2;}
        else return;
      }
    }
    const word=()=>{const m=/[\p{L}_][\p{L}\p{N}_-]*/uy;m.lastIndex=p;const r=m.exec(src);if(!r)return null;p=m.lastIndex;return r[0];};
    function template(s){
      return s.replace(/\$\$\{|%%\{|\$\{|%\{/g,m=>{if(m.length===3)return m.slice(1);bad('Expressions such as ${...} are not allowed in variable files');});
    }
    function quoted(){
      p++;let out='',raw='';
      const flush=()=>{out+=template(raw);raw='';};
      for(;;){
        const c=src[p++];
        if(c===undefined||c==='\n')bad('A string is never closed');
        if(c==='"')break;
        if(c!=='\\'){raw+=c;continue;}
        flush();
        const e=src[p++];
        if(e==='n')out+='\n';else if(e==='t')out+='\t';else if(e==='r')out+='\r';else if(e==='"'||e==='\\')out+=e;
        else if(e==='u'||e==='U'){const n=e==='u'?4:8,h=src.substr(p,n);if(h.length!==n||!/^[0-9a-fA-F]+$/.test(h)||parseInt(h,16)>0x10ffff)bad('A string has a bad escape');out+=String.fromCodePoint(parseInt(h,16));p+=n;}
        else bad('A string has a bad escape');
      }
      flush();return out;
    }
    function heredoc(){
      const m=/<<(-?)([\p{L}_][\p{L}\p{N}_-]*)\r?\n/uy;m.lastIndex=p;const h=m.exec(src);if(!h)bad();p=m.lastIndex;
      const lines=[];
      for(;;){
        if(p>=src.length)bad('A heredoc is never closed');
        let e=src.indexOf('\n',p);if(e<0)e=src.length;
        const line=src.slice(p,e);
        if(line.trim()===h[2]){p=e;break;}
        lines.push(line);p=e+1;
      }
      if(h[1]){const pad=Math.min(...lines.filter(l=>l.trim()).map(l=>/^[ \t]*/.exec(l)[0].length));if(Number.isFinite(pad))for(let i=0;i<lines.length;i++)lines[i]=lines[i].slice(Math.min(pad,/^[ \t]*/.exec(lines[i])[0].length));}
      return template(lines.map(l=>l+'\n').join(''));
    }
    // values come back as JSON text, so long numbers keep every digit
    function value(){
      if(++depth>100)bad('This file is nested too deeply');
      const c=src[p];let out;
      if(c==='"')out=JSON.stringify(quoted());
      else if(c==='<'&&src[p+1]==='<')out=JSON.stringify(heredoc());
      else if(c==='['){
        p++;const items=[];skip(true);
        while(src[p]!==']'){items.push(value());skip(true);if(src[p]===','){p++;skip(true);}else if(src[p]!==']')bad('A list needs a comma or ]');}
        p++;out='['+items.join(',')+']';
      }else if(c==='{'){
        p++;const map=new Map();skip(true);
        while(src[p]!=='}'){
          let k;if(src[p]==='"')k=quoted();else{const m=/[\p{L}\p{N}_.-]+/uy;m.lastIndex=p;const r=m.exec(src);if(!r)bad('A map key is missing');p=m.lastIndex;k=r[0];}
          skip(false);if(src[p]!=='='&&src[p]!==':')bad('A map entry needs = or :');p++;skip(true);
          if(map.has(k))bad('A map repeats the key '+JSON.stringify(k));
          map.set(k,value());skip(false);
          if(src[p]===','){p++;skip(true);}else if(src[p]==='\n')skip(true);else if(src[p]!=='}')bad('A map needs a new line, comma or }');
        }
        p++;out='{'+[...map].map(([k,v])=>JSON.stringify(k)+':'+v).join(',')+'}';
      }else{
        const n=/-?\s*(\d+)(\.\d+)?([eE][+-]?\d+)?/y;n.lastIndex=p;const r=n.exec(src);
        if(r){p=n.lastIndex;out=(r[0][0]==='-'?'-':'')+r[1].replace(/^0+(?=\d)/,'')+(r[2]||'')+(r[3]||'');}
        else{const w=word();if(w!=='true'&&w!=='false'&&w!=='null')bad('Only plain values are allowed in variable files');out=w;}
      }
      depth--;return out;
    }
    const vars=new Map();
    skip(true);
    while(p<src.length){
      const k=src[p]==='"'?bad('Variable names are written without quotes'):word();
      if(!k)bad();
      skip(false);if(src[p]!=='=')bad('Expected = after '+k);p++;skip(false);
      if(vars.has(k))bad('The variable '+k+' is set twice');
      vars.set(k,value());skip(false);
      if(p<src.length&&src[p]!=='\n')bad('Put each variable on its own line');
      skip(true);
    }
    if(!vars.size)bad('This file sets no variables');
    return '{'+[...vars].map(([k,v])=>JSON.stringify(k)+':'+v).join(',')+'}';
  }
  // indent without re-reading numbers as JavaScript numbers
  function pretty(s){
    let out='',depth=0,quote=false;
    for(let i=0;i<s.length;i++){
      const c=s[i];
      if(quote){out+=c;if(c==='\\')out+=s[++i];else if(c==='"')quote=false;continue;}
      if(c==='"'){quote=true;out+=c;}
      else if(c==='{'||c==='['){if(s[i+1]==='}'||s[i+1]===']'){out+=c+s[++i];}else out+=c+'\n'+'  '.repeat(++depth);}
      else if(c==='}'||c===']')out+='\n'+'  '.repeat(--depth)+c;
      else if(c===',')out+=',\n'+'  '.repeat(depth);
      else if(c===':')out+=': ';
      else out+=c;
    }
    return out+'\n';
  }
  window.ConvertTfvars=async function(file){
    if(file.size>4*1024*1024)throw Error('This variable file is too large (4 MB limit).');
    return new Blob([pretty(parse((await file.text()).replace(/^\uFEFF/,'')))],{type:'application/json'});
  };
})();
