// MediaWiki markup (.mediawiki .wiki) to HTML, Markdown or plain text, on device. Templates cannot be expanded offline.
(function(){
  const fail=m=>{throw Error(m);};
  const esc=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
  const TAGS='br|sup|sub|small|big|s|u|b|i|em|strong|del|ins|code|tt|blockquote|center|p|cite|var|kbd';
  function convert(src){
    const holes=[],notes=[],refs=new Map(),cats=[];
    const hole=h=>'\u0001'+(holes.push(h)-1)+'\u0001';
    let s=src.replace(/\u0001|\u0002/g,'');
    // literal blocks first so nothing inside them is read as markup
    s=s.replace(/<nowiki>([\s\S]*?)<\/nowiki>|<pre\b[^>]*>([\s\S]*?)<\/pre>|<(syntaxhighlight|source)\b([^>]*)>([\s\S]*?)<\/\3>|<math\b[^>]*>([\s\S]*?)<\/math>|<!--[\s\S]*?(?:-->|$)/gi,(m,nowiki,pre,tag,attrs,code,math)=>{
      if(nowiki!==undefined)return hole(esc(nowiki));
      if(pre!==undefined)return hole('<pre><code>'+esc(pre.replace(/^\n|\n$/g,''))+'</code></pre>');
      if(code!==undefined)return hole(/\binline\b/.test(attrs)?'<code>'+esc(code)+'</code>':'<pre><code>'+esc(code.replace(/^\n|\n$/g,''))+'</code></pre>');
      if(math!==undefined)return hole('<code>'+esc(math.trim())+'</code>');
      return '';
    });
    s=s.replace(/<ref\b([^>]*?)\/>/gi,(m,a)=>'\u0002R'+((/name\s*=\s*["']?([^"'\/>]+)/i.exec(a)||[])[1]||'').trim()+'\u0002');
    s=s.replace(/<ref\b([^>]*)>([\s\S]*?)<\/ref>/gi,(m,a,body)=>{const name=((/name\s*=\s*["']?([^"'\/>]+)/i.exec(a)||[])[1]||'').trim();notes.push(body.trim());if(name)refs.set(name,notes.length);return '\u0002N'+notes.length+'\u0002';});
    s=templates(s);
    for(let i=0;i<notes.length;i++)notes[i]=templates(notes[i]);
    s=s.replace(/__[A-Z]+__/g,'').replace(/<(references|gallery)\b[^>]*\/>/gi,'').replace(/<gallery\b[^>]*>([\s\S]*?)<\/gallery>/gi,(m,b)=>b.split('\n').filter(x=>x.trim()).map(x=>'[['+x.trim()+']]').join('\n'));
    let html=blocks(s);
    if(notes.length)html+='<hr>\n<ol>\n'+notes.map(n=>'<li>'+inline(n.replace(/\n+/g,' '))+'</li>\n').join('')+'</ol>\n';
    if(cats.length)html+='<p>Categories: '+esc(cats.join(', '))+'</p>\n';
    const restore=t=>t.replace(/\u0001(\d+)\u0001/g,(m,i)=>restore(holes[Number(i)]));
    return restore(html);

    function split(body){ // split on | outside links and nested templates
      const out=[];let depth=0,cur='';
      for(let i=0;i<body.length;i++){const two=body.substr(i,2);if(two==='[['||two==='{{'){depth++;cur+=two;i++;continue;}if(two===']]'||two==='}}'){depth--;cur+=two;i++;continue;}if(body[i]==='|'&&depth<=0){out.push(cur);cur='';continue;}cur+=body[i];}
      out.push(cur);return out;
    }
    function templates(t){
      const stack=[''];const re=/\{\{|\}\}/g;let last=0,m,count=0;
      while((m=re.exec(t))){
        stack[stack.length-1]+=t.slice(last,m.index);last=re.lastIndex;
        if(m[0]==='{{'){stack.push('');if(stack.length>60||++count>5e4)fail('This page has too many templates to convert here.');}
        else if(stack.length>1){const body=stack.pop();const r=template(body),head=stack[stack.length-1];stack[stack.length-1]+=r;if(!r&&(!head||head.endsWith('\n'))){while(t[last]===' '||t[last]==='\t')last++;re.lastIndex=last;}}
        else stack[0]+='}}';
      }
      stack[stack.length-1]+=t.slice(last);
      while(stack.length>1){const b=stack.pop();stack[stack.length-1]+='{{'+b;}
      return stack[0];
    }
    function template(body){
      if(body[0]==='{'&&body[body.length-1]!=='}')return '';
      const parts=split(body),name=parts[0].trim().toLowerCase().replace(/_/g,' ');
      const pos=[],named=[];
      for(const p of parts.slice(1)){const k=/^\s*([^=\[\]{}<>|]+?)\s*=([\s\S]*)$/.exec(p);if(k)named.push([k[1],k[2].trim()]);else pos.push(p.trim());}
      const get=k=>(named.find(x=>x[0].toLowerCase()===k)||[])[1]||'';
      if(name==='!')return '|';
      if(name.startsWith('infobox')){const rows=named.filter(x=>x[1]&&!/^(image|map|logo|signature)|(_size|width|upright|_alt|alt)$/i.test(x[0]));return rows.length?'\n{|\n'+rows.map(([k,v])=>'|-\n! '+k.replace(/_/g,' ')+'\n|\n'+v).join('\n')+'\n|}\n':'';}
      if(/^(cite|citation)/.test(name)){const who=[get('last')||get('last1'),get('first')||get('first1')].filter(Boolean).join(', ')||get('author');const url=get('url');const title=get('title');return [who,title?(url?'['+url+' '+title.replace(/[\[\]]/g,'')+']':title):url,get('journal')||get('website')||get('work')||get('publisher'),get('date')||get('year')].filter(Boolean).join('. ');}
      if(/^(quote|blockquote|quotation|cquote)$/.test(name))return '<blockquote>'+(get('text')||get('quote')||pos[0]||'')+'</blockquote>';
      if(/^(lang|transl|transliteration)$/.test(name)||name.startsWith('lang-'))return pos[pos.length-1]||'';
      if(/^(nowrap|nobr|small|big|smaller|larger|mono|code|em|strong|var|sc|smallcaps|abbr|tooltip)$/.test(name))return pos[0]||'';
      if(name==='convert'||name==='cvt')return pos.length>2&&/^(-|–|to|and|or|by|x)$/.test(pos[1])?pos[0]+(pos[1]==='-'||pos[1]==='–'?'–':' '+pos[1]+' ')+pos[2]+' '+(pos[3]||''):pos.slice(0,2).join(' ');
      if(name==='val')return pos[0]||'';
      if(name==='as of'&&/^\d{4}$/.test(pos[0]||'')){const M=['January','February','March','April','May','June','July','August','September','October','November','December'];return get('alt')||(/^y/i.test(get('lc'))?'as of ':'As of ')+[pos[2]&&Number(pos[2]),M[Number(pos[1])-1],pos[0]].filter(Boolean).join(' ');}
      if(/^(main|see also|further|further information|details)$/.test(name))return '\n\'\''+(name==='main'?'Main article':'See also')+': '+pos.join(', ')+'\'\'\n';
      return '';
    }
    function inline(t){
      // links, innermost first
      let prev;
      do{prev=t;t=t.replace(/\[\[((?:(?!\[\[|\]\])[\s\S])*)\]\]/g,(m,body)=>{
        const p=split(body);const target=p[0].trim();
        if(/^(file|image):/i.test(target)){const cap=p.slice(1).filter(x=>!/^\s*(thumb|thumbnail|frame|frameless|border|left|right|center|none|upright.*|\d*x?\d+px|(alt|link|lang)\s*=.*)\s*$/i.test(x)).pop();const file=target.replace(/^[^:]+:/,'');return '[Image: '+file+']'+(cap?' \'\''+cap.trim()+'\'\'':'');}
        if(/^category:/i.test(target)){cats.push(target.slice(9));return '';}
        if(/^[a-z]{2,3}(-[a-z]+)?:/.test(target)&&p.length===1)return '';
        let label=p.length>1?p.slice(1).join('|'):target.replace(/^:/,'');
        if(!label)label=target.replace(/^[^:]+:/,'').replace(/\s*\(.*\)$|,.*$/,'');
        return label;
      });}while(t!==prev);
      // keep a few harmless HTML tags, escape the rest
      const kept=[];
      t=t.replace(new RegExp('<(/?)('+TAGS+')\\b[^<>]*?(/?)>','gi'),(m,close,tag,self)=>{tag=tag.toLowerCase();if(tag==='tt')tag='code';if(tag==='center'||tag==='big')return '';return '\u0002K'+(kept.push('<'+close+tag+'>')-1)+'\u0002';});
      t=t.replace(/<\/?(span|div|font|onlyinclude|includeonly|noinclude|abbr|poem|section|references|mark|ruby|rt|rp|wbr|hiero|score|timeline)\b[^<>]*>/gi,'');
      const holder=document.createElement('textarea');
      t=t.replace(/&(#\d+|#x[0-9a-f]+|[a-z]\w*);/gi,m=>{holder.innerHTML=m;return holder.value;});
      t=esc(t);
      t=t.replace(/\[((?:https?|ftp):\/\/[^\s\]]+|mailto:[^\s\]]+|\/\/[^\s\]]+)(?:\s+([^\]]*))?\]|\b(https?:\/\/[^\s<>\[\]"\u0001\u0002']+[^\s<>\[\]"\u0001\u0002'.,;:)])/g,(m,u,label,bare)=>{const url=u||bare;return '\u0002K'+(kept.push('<a href="'+url+'">')-1)+'\u0002'+(u?(label&&label.trim()?label:'['+url.replace(/^.*?\/\//,'')+']'):url)+'</a\u0002>';});
      t=t.replace(/<\/a\u0002>/g,'</a>');
      t=t.split('\n').map(quotes).join('\n');
      t=t.replace(/\u0002N(\d+)\u0002/g,'<sup>[$1]</sup>').replace(/\u0002R([^\u0002]*)\u0002/g,(m,n)=>refs.has(n)?'<sup>['+refs.get(n)+']</sup>':'');
      return t.replace(/\u0002K(\d+)\u0002/g,(m,i)=>kept[Number(i)]);
    }
    function quotes(line){ // '' italic, ''' bold, ''''' both, closed at end of line
      const open=[];let out='';
      const toggle=tag=>{const at=open.lastIndexOf(tag);if(at<0){open.push(tag);return '<'+tag+'>';}const above=open.splice(at).slice(1);let r=above.slice().reverse().map(x=>'</'+x+'>').join('')+'</'+tag+'>';for(const x of above){open.push(x);r+='<'+x+'>';}return r;};
      const parts=line.split(/('{2,})/);
      for(let i=0;i<parts.length;i++){
        if(i%2===0){out+=parts[i];continue;}
        let n=parts[i].length;
        if(n===4){out+="'";n=3;}else if(n>5){out+="'".repeat(n-5);n=5;}
        if(n===2)out+=toggle('em');else if(n===3)out+=toggle('strong');else{if(open[open.length-1]==='strong'){out+=toggle('strong');out+=toggle('em');}else{out+=toggle('em');out+=toggle('strong');}}
      }
      return (out+open.reverse().map(x=>'</'+x+'>').join('')).replace(/<(em|strong)><\/\1>/g,'');
    }
    function blocks(t){
      const lines=t.split('\n');let out='',para=[],i=0;
      const flush=()=>{if(para.length){const x=inline(para.join('\n')).trim();if(x)out+=/^(\u0001\d+\u0001|<blockquote>[\s\S]*<\/blockquote>)$/.test(x)?x+'\n':'<p>'+x+'</p>\n';}para=[];};
      while(i<lines.length){
        const l=lines[i];let m;
        if(!l.trim()){flush();i++;continue;}
        if((m=/^(={1,6})\s*(.*?)\s*\1\s*(\u0002[^\u0002]*\u0002\s*)*$/.exec(l))){flush();out+='<h'+m[1].length+'>'+inline(m[2])+'</h'+m[1].length+'>\n';i++;continue;}
        if(/^\s*:*\s*\{\|/.test(l)){flush();out+=table(lines,()=>i,v=>i=v);continue;}
        if(/^----+/.test(l)){flush();out+='<hr>\n';para.push(l.replace(/^-+/,''));i++;continue;}
        if(/^[*#:;]/.test(l)){flush();const run=[];while(i<lines.length&&/^[*#:;]/.test(lines[i]))run.push(lines[i++]);out+=list(run.map(x=>{const p=/^[*#:;]+/.exec(x)[0];return {p,text:x.slice(p.length).trim()};}),0);continue;}
        if(/^ /.test(l)&&!/^\s*(\{\||<blockquote|\u0002)/.test(l)){flush();const pre=[];while(i<lines.length&&/^ /.test(lines[i])&&lines[i].trim())pre.push(lines[i++].slice(1));out+='<pre>'+inline(pre.join('\n'))+'</pre>\n';continue;}
        para.push(l);i++;
      }
      flush();return out;
    }
    function list(items,depth){
      if(depth>30)fail('A list in this page is nested too deeply.');
      let out='',i=0;
      while(i<items.length){
        const kind=items[i].p[depth];const same=k=>k===kind||(':;'.includes(k)&&':;'.includes(kind));
        const tag=kind==='*'?'ul':kind==='#'?'ol':'dl';out+='<'+tag+'>\n';
        while(i<items.length&&same(items[i].p[depth])){
          const it=items[i];let body='',child=[];
          if(it.p.length===depth+1){body=it.text;i++;}
          while(i<items.length&&items[i].p.length>depth+1&&same(items[i].p[depth]))child.push(items[i++]);
          const sub=child.length?list(child,depth+1):'';
          if(tag==='dl'){const k=it.p.length===depth+1?it.p[depth]:':';const d=k===';'?/^((?:\[\[[^\]]*\]\]|[^:]|:\/\/)*?)\s*:\s+([\s\S]*)$/.exec(body):null;out+=d?'<dt>'+inline(d[1])+'</dt><dd>'+inline(d[2])+sub+'</dd>\n':k===';'?'<dt>'+inline(body)+'</dt>'+(sub?'<dd>'+sub+'</dd>':'')+'\n':'<dd>'+inline(body)+sub+'</dd>\n';}
          else out+='<li>'+inline(body)+sub+'</li>\n';
        }
        out+='</'+tag+'>\n';
      }
      return out;
    }
    function table(lines,at,to,depth){
      depth=depth||0;if(depth>12)fail('A table in this page is nested too deeply.');
      let i=at()+1,caption='',rows=[],row=[],cell=null;
      const endCell=()=>{if(cell){const body=cell.lines.join('\n').trim();const inner=/\n|^[*#:;{ ]/.test(body)?blocks(body).replace(/^<p>([\s\S]*)<\/p>\n$/,'$1'):inline(body);row.push('<'+cell.tag+cell.span+'>'+inner+cell.extra+'</'+cell.tag+'>');}cell=null;};
      const endRow=()=>{endCell();if(row.length)rows.push('<tr>'+row.join('')+'</tr>\n');row=[];};
      const start=(tag,raw)=>{endCell();const p=split(raw);let attrs='',body=raw;if(p.length>1&&!/\[\[/.test(p[0])){attrs=p[0];body=p.slice(1).join('|');}const span=['colspan','rowspan'].map(a=>{const m=new RegExp(a+'\\s*=\\s*["\']?(\\d{1,3})','i').exec(attrs);return m?' '+a+'="'+m[1]+'"':'';}).join('');cell={tag,span,lines:[body],extra:''};};
      for(;i<lines.length;i++){
        const l=lines[i].trim();
        if(/^:*\s*\{\|/.test(l)){const nested=table(lines,()=>i,v=>i=v,depth+1);i--;if(cell)cell.extra+=nested;continue;}
        if(l.startsWith('|}')){i++;break;}
        if(l.startsWith('|+')){endCell();const p=split(l.slice(2));caption=inline(p[p.length-1].trim());continue;}
        if(l.startsWith('|-')){endRow();continue;}
        if(l[0]==='!'){l.slice(1).split(/!!|\|\|/).forEach(c=>start('th',c));continue;}
        if(l[0]==='|'){const cs=[];let d=0,cur='';const b=l.slice(1);for(let k=0;k<b.length;k++){const two=b.substr(k,2);if(two==='[['){d++;cur+=two;k++;continue;}if(two===']]'){d--;cur+=two;k++;continue;}if(two==='||'&&d<=0){cs.push(cur);cur='';k++;continue;}cur+=b[k];}cs.push(cur);cs.forEach(c=>start('td',c));continue;}
        if(cell)cell.lines.push(lines[i]);
      }
      endRow();to(i);
      return '<table border="1">\n'+(caption?'<caption>'+caption+'</caption>\n':'')+rows.join('')+'</table>\n';
    }
  }
  window.ConvertMediaWiki=async function(file,target){
    if(file.size>2*1024*1024)fail('This file is too large to convert here.');
    let s=await file.text();if(s.indexOf('\u0000')>=0)fail('This is not a text file.');
    s=s.replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n');
    if(!s.trim())fail('This file is empty.');
    const html=convert(s);
    const body=new DOMParser().parseFromString('<!doctype html><body>'+html,'text/html').body;
    if(!body.textContent.trim())fail('No readable text was found on this page.');
    if(target==='html')return new Blob(['<!doctype html>\n<meta charset="utf-8">\n<body>\n'+body.innerHTML+'</body>\n'],{type:'text/html'});
    for(const c of body.querySelectorAll('caption')){const p=body.ownerDocument.createElement('p');p.innerHTML='<strong>'+c.innerHTML+'</strong>';c.closest('table').before(p);c.remove();}
    return new Blob([window.ConvertHtmlFlat(body,target==='md')],{type:target==='md'?'text/markdown':'text/plain'});
  };
})();
