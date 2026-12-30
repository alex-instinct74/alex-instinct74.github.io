// HCL configuration (.hcl: Terraform, Nomad, Packer, lock files) to JSON. Runs only on this device.
// Nothing is evaluated: plain values become JSON, other expressions are kept as "${...}" text,
// the same shape the hcl2json tool produces.
(function(){
  function convert(src){
    let p=0,depth=0;
    const bad=m=>{throw Error((m||'This is not a readable HCL file')+' (line '+src.slice(0,p).split('\n').length+').');};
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
    // steps over a ${ } or %{ } sequence, which may hold strings and braces of its own
    function template(){
      let open=1;p+=2;
      while(open){
        const c=src[p];
        if(c===undefined)bad('A ${ is never closed');
        if(c==='"'){string();continue;}
        if(c==='{')open++;else if(c==='}')open--;
        p++;
      }
    }
    function string(){
      p++;let out='';
      for(;;){
        const c=src[p];
        if(c===undefined||c==='\n')bad('A string is never closed');
        if(c==='"'){p++;return out;}
        if((c==='$'||c==='%')&&src[p+1]===c&&src[p+2]==='{'){out+=c+c+'{';p+=3;continue;}
        if((c==='$'||c==='%')&&src[p+1]==='{'){const a=p;template();out+=src.slice(a,p);continue;}
        if(c!=='\\'){out+=c;p++;continue;}
        const e=src[p+1];p+=2;
        if(e==='n')out+='\n';else if(e==='t')out+='\t';else if(e==='r')out+='\r';else if(e==='"'||e==='\\')out+=e;
        else if(e==='u'||e==='U'){const n=e==='u'?4:8,h=src.substr(p,n);if(h.length!==n||!/^[0-9a-fA-F]+$/.test(h)||parseInt(h,16)>0x10ffff)bad('A string has a bad escape');out+=String.fromCodePoint(parseInt(h,16));p+=n;}
        else bad('A string has a bad escape');
      }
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
      return lines.map(l=>l+'\n').join('');
    }
    // the source text of an expression that is not a plain value
    function raw(){
      const start=p;let open=0,end=p;
      while(p<src.length){
        const c=src[p];
        if(!open&&(c==='\n'||c===','||c===')'||c===']'||c==='}'||c==='#'||(c==='/'&&(src[p+1]==='/'||src[p+1]==='*'))))break;
        if(c==='"')string();
        else if(c==='<'&&src[p+1]==='<')heredoc();
        else if(c==='#'||(c==='/'&&(src[p+1]==='/'||src[p+1]==='*'))){skip(false);continue;}
        else{if(c==='('||c==='['||c==='{')open++;else if(c===')'||c===']'||c==='}')open--;p++;}
        if(c!==' '&&c!=='\t'&&c!=='\r'&&c!=='\n')end=p;
      }
      if(open||end===start)bad('An expression is incomplete');
      return JSON.stringify('${'+src.slice(start,end)+'}');
    }
    const ends=()=>{const q=p;skip(false);const c=src[p];p=q;return c===undefined||c==='\n'||c===','||c==='}'||c===']'||c===')';};
    const isFor=()=>{const q=p;p++;skip(true);const w=word();const yes=w==='for'&&/\s/.test(src[p]);p=q;return yes;};
    // a plain value as JSON text, or null when the text has to be kept as an expression
    function plain(){
      const c=src[p];
      if(c==='"')return JSON.stringify(string());
      if(c==='<'&&src[p+1]==='<')return JSON.stringify(heredoc());
      if(c==='['){
        if(isFor())return null;
        p++;const items=[];skip(true);
        while(src[p]!==']'){items.push(value());skip(true);if(src[p]===','){p++;skip(true);}else if(src[p]!==']')bad('A list needs a comma or ]');}
        p++;return '['+items.join(',')+']';
      }
      if(c==='{'){
        if(isFor())return null;
        p++;const map=new Map();skip(true);
        while(src[p]!=='}'){
          let k;
          if(src[p]==='"')k=string();
          else{
            const m=/[\p{L}\p{N}_.-]+/uy;m.lastIndex=p;const r=m.exec(src);
            if(r){p=m.lastIndex;k=r[0];}
            else if(src[p]==='('){const a=p;let open=0;do{const x=src[p];if(x===undefined)bad();if(x==='"'){string();continue;}if(x==='(')open++;else if(x===')')open--;p++;}while(open);k='${'+src.slice(a,p)+'}';}
            else bad('A map key is missing');
          }
          skip(false);if(src[p]!=='='&&src[p]!==':')bad('A map entry needs = or :');p++;skip(true);
          map.set(k,value());skip(false);
          if(src[p]===','){p++;skip(true);}else if(src[p]==='\n')skip(true);else if(src[p]!=='}')bad('A map needs a new line, comma or }');
        }
        p++;return '{'+[...map].map(([k,v])=>JSON.stringify(k)+':'+v).join(',')+'}';
      }
      const n=/-?(\d+)(\.\d+)?([eE][+-]?\d+)?/y;n.lastIndex=p;const r=n.exec(src);
      if(r){p=n.lastIndex;return (r[0][0]==='-'?'-':'')+r[1].replace(/^0+(?=\d)/,'')+(r[2]||'')+(r[3]||'');}
      const w=word();return w==='true'||w==='false'||w==='null'?w:null;
    }
    function value(){
      if(++depth>100)bad('This file is nested too deeply');
      const start=p;let out=plain();
      if(out===null||!ends()){p=start;out=raw();}
      depth--;return out;
    }
    // blocks collect under their type and labels, as lists
    function body(top){
      if(++depth>100)bad('This file is nested too deeply');
      const node={attrs:new Map(),blocks:new Map()};
      for(;;){
        skip(true);
        if(p>=src.length){if(!top)bad('A block is never closed');break;}
        if(src[p]==='}'){if(top)bad('There is an extra }');p++;break;}
        const name=word();if(!name)bad();
        skip(false);
        if(src[p]==='='){
          p++;skip(false);
          if(node.attrs.has(name)||node.blocks.has(name))bad(name+' is set twice');
          node.attrs.set(name,value());skip(false);
          if(p<src.length&&src[p]!=='\n'&&src[p]!=='}')bad('Put each setting on its own line');
          continue;
        }
        const path=[name];
        while(src[p]!=='{'){
          const label=src[p]==='"'?string():word();if(label===null)bad('Expected = or { after '+name);
          path.push(label);skip(false);
        }
        p++;
        const child=body(false);
        let at=node.blocks;
        for(let i=0;i<path.length-1;i++){
          if(!at.has(path[i]))at.set(path[i],new Map());
          at=at.get(path[i]);if(!(at instanceof Map))bad('Blocks named '+name+' have different numbers of labels');
        }
        const last=path[path.length-1];
        if(!at.has(last))at.set(last,[]);
        if(!Array.isArray(at.get(last)))bad('Blocks named '+name+' have different numbers of labels');
        at.get(last).push(child);
      }
      depth--;
      const write=v=>Array.isArray(v)?'['+v.join(',')+']':'{'+[...v].map(([k,x])=>JSON.stringify(k)+':'+write(x)).join(',')+'}';
      for(const [k,v] of node.blocks){if(node.attrs.has(k))bad(k+' is both a setting and a block');node.attrs.set(k,write(v));}
      return '{'+[...node.attrs].map(([k,v])=>JSON.stringify(k)+':'+v).join(',')+'}';
    }
    return body(true);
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
  window.ConvertHcl=async function(file){
    if(file.size>2*1024*1024)throw Error('This HCL file is too large (2 MB limit).');
    const out=convert((await file.text()).replace(/^\uFEFF/,''));
    if(out==='{}')throw Error('This file holds no settings or blocks.');
    return new Blob([pretty(out)],{type:'application/json'});
  };
})();
