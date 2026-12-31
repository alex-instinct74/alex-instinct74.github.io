// KDL documents (.kdl, versions 1 and 2) and Rust Object Notation (.ron) to JSON, on device.
(function(){
  const bad=m=>{throw Error(m);};
  function reader(s){
    const r={s,p:0,fail(){bad('This file cannot be read near line '+(s.slice(0,r.p).split('\n').length)+'.');}};
    r.blockComment=()=>{let d=0;do{if(s.startsWith('/*',r.p)){d++;r.p+=2;}else if(s.startsWith('*/',r.p)){d--;r.p+=2;}else if(r.p>=s.length)r.fail();else r.p++;}while(d);};
    return r;
  }
  const number=w=>{
    const t=w.replace(/_/g,''),m=/^([+-]?)(0x[0-9a-fA-F]+|0o[0-7]+|0b[01]+|\d+(\.\d+)?([eE][+-]?\d+)?)$/.exec(t);
    if(!m||/^[+-]?_|^[+-]?0[xob]_/.test(w))return undefined;
    if(/^0[xob]/.test(m[2])){const big=BigInt(m[2])*(m[1]==='-'?-1n:1n);return Number.isSafeInteger(Number(big))?Number(big):big.toString();}
    const n=Number(t);
    // numbers JSON cannot hold exactly stay as text
    return !Number.isFinite(n)||(!m[3]&&!m[4]&&!Number.isSafeInteger(n))?t:n;
  };
  // ---------- KDL
  function kdl(text){
    const r=reader(text),s=text;
    const NL='\r\n\u0085\u000B\f\u2028\u2029',WS=' \t\u00a0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200a\u202f\u205f\u3000\ufeff';
    const isNL=c=>c!==undefined&&NL.includes(c),isWS=c=>c!==undefined&&WS.includes(c);
    const lineEnd=()=>{while(r.p<s.length&&!isNL(s[r.p]))r.p++;};
    // whitespace, block comments and escaped line breaks; true if anything was skipped
    function space(){
      const start=r.p;
      for(;;){
        if(isWS(s[r.p]))r.p++;
        else if(s.startsWith('/*',r.p))r.blockComment();
        else if(s[r.p]==='\\'){r.p++;while(isWS(s[r.p])||s.startsWith('/*',r.p))s[r.p]==='/'?r.blockComment():r.p++;if(s.startsWith('//',r.p))lineEnd();if(r.p<s.length){if(!isNL(s[r.p]))r.fail();r.p+=s.startsWith('\r\n',r.p)?2:1;}}
        else return r.p>start;
      }
    }
    function lines(){for(;;){space();if(s.startsWith('//',r.p))lineEnd();else if(isNL(s[r.p])||s[r.p]===';')r.p++;else return;}}
    const dedent=body=>{
      const rows=body.split(/\r\n|[\r\n\u0085\u000B\f\u2028\u2029]/);
      if(rows.length<2||rows[0]!=='')r.fail();
      const last=rows.pop();if(![...last].every(isWS))r.fail();rows.shift();
      return rows.map(l=>{if([...l].every(isWS))return '';if(!l.startsWith(last))r.fail();return l.slice(last.length);}).join('\n');
    };
    const unescape=t=>t.replace(/\\(u\{([0-9a-fA-F]{1,6})\}|[ \t\r\n\u00a0\u2028\u2029\f\u000B\u0085\u3000\ufeff\u1680\u2000-\u200a\u202f\u205f]+|.|$)/g,(m,e,u)=>{
      if(u){const c=parseInt(u,16);if(c>0x10FFFF||(c>=0xD800&&c<=0xDFFF))r.fail();return String.fromCodePoint(c);}
      const map={n:'\n',r:'\r',t:'\t','\\':'\\','"':'"',b:'\b',f:'\f',s:' ','/':'/'};
      if(e in map)return map[e];if(e&&[...e].every(c=>isWS(c)||isNL(c)))return '';return r.fail();
    });
    // returns a string if one starts here, otherwise undefined
    function string(){
      let hashes=0,q=r.p;
      if(s[q]==='r'&&(s[q+1]==='#'||s[q+1]==='"'))q++;                    // version 1 raw string
      const legacy=q>r.p;
      while(s[q]==='#'){hashes++;q++;}
      if(s[q]!=='"')return undefined;
      const raw=legacy||hashes>0,multi=s.startsWith('"""',q)&&isNL(s[q+3]),quote=multi?'"""':'"',end=quote+'#'.repeat(hashes);
      let i=q+quote.length;
      for(;;i++){
        if(i>=s.length)r.fail();
        if(!raw&&s[i]==='\\'){i++;continue;}
        if(s.startsWith(end,i))break;
      }
      let body=s.slice(q+quote.length,i);r.p=i+end.length;
      if(multi){
        // escaped line breaks are applied before the indentation is removed
        if(!raw)body=body.replace(/(\\\\)|\\[ \t\r\n\u00a0\u3000]+/g,(m,keep)=>keep||'');
        body=dedent(body);
      }
      return raw?body:unescape(body);
    }
    const word=()=>{const at=r.p;while(r.p<s.length){const c=s[r.p];if(isWS(c)||isNL(c)||'\\/(){};[]="'.includes(c))break;r.p++;}return s.slice(at,r.p);};
    function name(){
      const q=string();if(q!==undefined)return q;
      const w=word();if(!w||w[0]==='#'||/^[+-]?\.?\d/.test(w)||/^(true|false|null|inf|-inf|nan)$/.test(w))r.fail();
      return w;
    }
    function typed(){
      if(s[r.p]!=='(')return undefined;
      r.p++;space();const t=name();space();if(s[r.p]!==')')r.fail();r.p++;space();return t;
    }
    function value(){
      const type=typed();let v=string();
      if(v===undefined){
        const w=word();if(!w)r.fail();
        if(w==='true'||w==='#true')v=true;else if(w==='false'||w==='#false')v=false;else if(w==='null'||w==='#null')v=null;
        else if(w==='#inf'||w==='#-inf'||w==='#nan')v=w.slice(1);
        else if(/^[+-]?\.?\d/.test(w)){v=number(w);if(v===undefined)r.fail();}
        else if(w[0]==='#')r.fail();else v=w;
      }
      return type===undefined?v:{type,value:v};
    }
    let count=0;
    function nodes(depth){
      if(depth>100)r.fail();
      const out=[];
      for(;;){
        lines();
        if(r.p>=s.length||s[r.p]==='}')return out;
        let skip=false;
        if(s.startsWith('/-',r.p)){r.p+=2;lines();skip=true;}
        const node={},type=typed();node.name=name();if(type!==undefined)node.type=type;
        const args=[],props=new Map();let children=null,sawChildren=false;
        for(;;){
          const spaced=space();
          if(r.p>=s.length||s[r.p]==='}')break;
          if(s[r.p]===';'||isNL(s[r.p])){r.p++;break;}
          if(s.startsWith('//',r.p)){lineEnd();break;}
          let drop=false;
          if(s.startsWith('/-',r.p)){r.p+=2;lines();drop=true;}
          if(s[r.p]==='{'){
            r.p++;const kids=nodes(depth+1);if(s[r.p]!=='}')r.fail();r.p++;
            if(!drop){if(sawChildren)r.fail();sawChildren=true;children=kids;}
            continue;
          }
          if(!spaced&&!drop||sawChildren&&!drop)r.fail();
          // a property is a name followed by "="
          const at=r.p;let key=string();
          if(key===undefined&&s[r.p]!=='('){const w=word();if(w&&!/^[+-]?\.?\d/.test(w)&&w[0]!=='#')key=w;}
          const afterKey=r.p;space();
          if(key!==undefined&&s[r.p]==='='){r.p++;space();const v=value();if(!drop){props.delete(key);props.set(key,v);}}
          else{r.p=at;const v=value();if(!drop)args.push(v);}
          if(r.p===afterKey&&afterKey===at)r.fail();
        }
        if(args.length)node.args=args;if(props.size)node.props=Object.fromEntries(props);if(children&&children.length)node.children=children;
        if(!skip){out.push(node);if(++count>200000)bad('This document has too many nodes to read here.');}
      }
    }
    // control and text-direction characters are not allowed anywhere in a document
    const banned=/[\u0000-\u0008\u000e-\u001f\u007f\u200e\u200f\u202a-\u202e\u2066-\u2069]|(?!^)\ufeff/.exec(s);
    if(banned){r.p=banned.index;r.fail();}
    if(s.startsWith('\ufeff'))r.p=1;
    const out=nodes(0);if(r.p<s.length)r.fail();
    return out;
  }
  // ---------- RON
  function ron(text){
    const r=reader(text),s=text;
    function space(){
      for(;;){
        while(r.p<s.length&&/\s/.test(s[r.p]))r.p++;
        if(s.startsWith('//',r.p)){while(r.p<s.length&&s[r.p]!=='\n')r.p++;}
        else if(s.startsWith('/*',r.p))r.blockComment();
        else return;
      }
    }
    const take=c=>{space();if(s[r.p]===c){r.p++;return true;}return false;};
    function quoted(q){
      r.p++;let out='';const esc={n:'\n',r:'\r',t:'\t','0':'\0','\\':'\\','"':'"',"'":"'"};
      for(;;){
        if(r.p>=s.length)r.fail();
        let c=s[r.p++];
        if(c===q)return out;
        if(c!=='\\'){out+=c;continue;}
        c=s[r.p++];let m;
        if(c in esc)out+=esc[c];
        else if(c==='x'&&(m=/^[0-9a-fA-F]{2}/.exec(s.slice(r.p,r.p+2)))){out+=String.fromCharCode(parseInt(m[0],16));r.p+=2;}
        else if(c==='u'&&(m=/^\{([0-9a-fA-F]{1,6})\}|^([0-9a-fA-F]{4})/.exec(s.slice(r.p,r.p+8)))){out+=String.fromCodePoint(parseInt(m[1]||m[2],16));r.p+=m[0].length;}
        else if(/\s/.test(c)){while(/\s/.test(s[r.p]||''))r.p++;}
        else r.fail();
      }
    }
    let depth=0;
    // "( ... )" is either named fields or a list of values
    function parens(){
      r.p++;space();
      const fields=/^(r#)?[A-Za-z_][A-Za-z0-9_]*(\s|\/\*[\s\S]*?\*\/|\/\/[^\n]*\n)*:(?!:)/.test(s.slice(r.p,r.p+300));
      const o=Object.create(null),list=[];
      while(!take(')')){
        if(fields){const m=/^(?:r#)?([A-Za-z_][A-Za-z0-9_]*)/.exec(s.slice(r.p,r.p+300));if(!m)r.fail();r.p+=m[0].length;if(!take(':'))r.fail();o[m[1]]=value();}
        else list.push(value());
        if(!take(',')){if(!take(')'))r.fail();break;}
        space();
      }
      return fields?{fields:o}:{list};
    }
    function value(){
      if(++depth>100)r.fail();
      space();let out;const c=s[r.p];let m;
      if(c==='"')out=quoted('"');
      else if(c==="'")out=quoted("'");
      else if((m=/^b?r(#*)"/.exec(s.slice(r.p,r.p+260)))){const end='"'+m[1],at=r.p+m[0].length,stop=s.indexOf(end,at);if(stop<0)r.fail();out=s.slice(at,stop);r.p=stop+end.length;}
      else if(c==='b'&&(s[r.p+1]==='"'||s[r.p+1]==="'")){r.p++;out=quoted(s[r.p]);}
      else if(c==='['){r.p++;out=[];while(!take(']')){out.push(value());if(!take(',')){if(!take(']'))r.fail();break;}}}
      else if(c==='{'){r.p++;out=Object.create(null);while(!take('}')){const k=value();if(!take(':'))r.fail();out[typeof k==='string'?k:JSON.stringify(k)]=value();if(!take(',')){if(!take('}'))r.fail();break;}}}
      else if(c==='('){const p=parens();out=p.fields||p.list;}
      else if((m=/^[+-]?(inf|NaN)\b/.exec(s.slice(r.p,r.p+5)))){out=m[0];r.p+=m[0].length;}
      else if((m=/^[+-]?(0x[0-9a-fA-F_]+|0o[0-7_]+|0b[01_]+|(\d[\d_]*(\.[\d_]*)?|\.\d[\d_]*)([eE][+-]?\d[\d_]*)?)([iuf](8|16|32|64|128|size))?/.exec(s.slice(r.p,r.p+400)))){
        r.p+=m[0].length;let w=m[0].replace(/^\+/,'');if(m[5])w=w.slice(0,-m[5].length);
        w=w.replace(/_/g,'').replace(/^(-?)\./,'$10.').replace(/\.(?=$|[eE])/,'');
        out=number(w);if(out===undefined)r.fail();
      }else if((m=/^(?:r#)?([A-Za-z_][A-Za-z0-9_]*)/.exec(s.slice(r.p,r.p+300)))){
        r.p+=m[0].length;const word=m[1];space();
        if(word==='true'||word==='false')out=word==='true';
        else if(word==='None')out=null;
        else if(s[r.p]==='('){
          const p=parens();
          if(word==='Some'&&p.list&&p.list.length===1)out=p.list[0];
          else if(p.fields)out=Object.assign({$type:word},p.fields);
          else out={[word]:p.list.length===1?p.list[0]:p.list};
        }else out=word;
      }else r.fail();
      depth--;return out;
    }
    if(s.startsWith('\ufeff'))r.p=1;
    for(;;){space();if(!s.startsWith('#![',r.p))break;const end=s.indexOf(']',r.p);if(end<0)r.fail();r.p=end+1;}
    const out=value();space();if(r.p<s.length)r.fail();
    return out;
  }
  window.ConvertKdlRon=async function(file){
    if(file.size>10*1024*1024)bad('This file is too large to read here.');
    const text=await file.text(),isKdl=file.name.toLowerCase().endsWith('.kdl');
    const out=isKdl?kdl(text):ron(text);
    return new Blob([JSON.stringify(out,null,2)],{type:'application/json'});
  };
})();
