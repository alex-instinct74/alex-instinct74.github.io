// Unix manual pages written with the man macros (.man, .1, .3, .5, .8): a readable HTML or
// plain text page, formatted on this device. BSD mdoc pages are not handled.
(function(){
  const bad=m=>{throw Error(m||'This is not a readable manual page.');};
  const CHARS={bu:'•',em:'—',en:'–',hy:'-',co:'©',rg:'®',tm:'™',aq:"'",dq:'"',lq:'\u201c',rq:'\u201d',oq:'\u2018',cq:'\u2019','->':'→','<-':'←','>=':'≥','<=':'≤','!=':'≠','==':'≡',mu:'×',di:'÷','+-':'±',de:'°',ga:'`',aa:'´',ha:'^',ti:'~',rs:'\\',sl:'/',ul:'_',br:'│',or:'|',ba:'|',sq:'□',ci:'○',dg:'†',dd:'‡',sc:'§',ps:'¶','**':'∗',pl:'+',mi:'−',eq:'=',at:'@',sh:'#',Do:'$',lB:'[',rB:']',lC:'{',rC:'}',la:'⟨',ra:'⟩',Fo:'«',Fc:'»',fo:'‹',fc:'›',fm:'′',sd:'″',"'e":'é',':o':'ö',':u':'ü',':a':'ä',ss:'ß','12':'½','14':'¼','34':'¾',OK:'✓',CL:'♣',lh:'☜',rh:'☞','~~':'≈',ap:'∼',if:'∞','.i':'ı'};
  const B='\x01',I='\x02',R='\x03',P='\x04',M='\x05';
  function page(src){
    const strings={R:'®',S:'',lq:'\u201c',rq:'\u201d',Tm:'™'},macros={},out=[];
    let pre=false,indent=0,pending=null,title=null,cont=false,steps=0;
    const stack=[];
    let block={kind:'p',text:'',indent:0};
    const flush=()=>{if(block.text.replace(/[\x01-\x05]/g,'').trim()||block.tag)out.push(block);block={kind:pre?'pre':'p',text:'',indent};};
    const add=t=>{
      if(pending){const f=pending;pending=null;f(t);return;}
      if(pre)block.text+=t+(cont?'':'\n');
      else{if(/^\s/.test(t)&&block.text){flush();}block.text+=t+(cont?'':' ');}
    };
    // escapes: font changes become markers, everything else becomes its character or nothing
    function esc(s){
      let r='',i=0;cont=false;
      const name=()=>{if(s[i]==='('){const n=s.substr(i+1,2);i+=3;return n;}if(s[i]==='['){const e=s.indexOf(']',i);if(e<0){i=s.length;return '';}const n=s.slice(i+1,e);i=e+1;return n;}return s[i++]||'';};
      const quoted=()=>{const q=s[i++],e=s.indexOf(q,i),v=s.slice(i,e<0?s.length:e);i=e<0?s.length:e+1;return v;};
      while(i<s.length){
        const c=s[i++];
        if(c!=='\\'){r+=c;continue;}
        const e=s[i++];
        if(e===undefined)break;
        if(e==='"'||e==='#')break;
        if(e==='f'){const f=name();r+=f==='B'||f==='3'||f==='CB'?B:f==='I'||f==='2'||f==='CI'?I:f==='R'||f==='1'||f==='CW'||f==='CR'?R:f==='BI'||f==='4'?B:f==='P'||f===''?P:R;}
        else if(e==='-')r+='-';
        else if(e==='e'||e==='\\'||e==='E')r+='\\';
        else if(e==='('||e==='['){i--;const n=name();r+=CHARS[n]??(/^u[0-9A-F]{4,5}$/.test(n)?String.fromCodePoint(parseInt(n.slice(1),16)):/^char\d+$/.test(n)?String.fromCharCode(+n.slice(4)):'');}
        else if(e==='*'){const n=name();r+=Object.hasOwn(strings,n)?strings[n]:'';}
        else if(e==='n'){if(s[i]==='+'||s[i]==='-')i++;name();r+='0';}
        else if(e==='s'){const m=/^[+-]?(\(\d\d|\[[^\]]*\]|'[^']*'|\d)/.exec(s.slice(i));if(m)i+=m[0].length;}
        else if(e==='m'||e==='M'||e==='F'||e==='k'||e==='g'||e==='Y'||e==='V')name();
        else if(e==='h'){const v=quoted();if(!/^\|?-/.test(v))r+=' ';}
        else if('vwlLDbxXZoNRSHAB'.includes(e)){const v=quoted();if(e==='o'||e==='Z')r+=v.slice(-1);if(e==='N')r+=String.fromCharCode(+v||32);}
        else if(e===' '||e==='~'||e==='0')r+='\u00a0';
        else if(e==='c')cont=true;
        else if('&|^)/,%:{}ud!?'.includes(e)){}
        else if(e==='$'){}
        else if(e==="'")r+='´';else if(e==='`')r+='`';else if(e==='.')r+='.';else if(e==='t')r+='\t';
        else r+=e;
      }
      return r;
    }
    function args(s){
      const a=[];let i=0;
      while(i<s.length){
        while(s[i]===' '||s[i]==='\t')i++;
        if(i>=s.length)break;
        let v='';
        if(s[i]==='"'){i++;while(i<s.length){if(s[i]==='"'){if(s[i+1]==='"'){v+='"';i+=2;continue;}i++;break;}v+=s[i++];}}
        else while(i<s.length&&s[i]!==' '&&s[i]!=='\t'){if(s[i]==='\\'&&s[i+1]===' '){v+='\\ ';i+=2;continue;}v+=s[i++];}
        a.push(v);
      }
      return a;
    }
    function truth(c){
      let neg=false;while(c[0]==='!'){neg=!neg;c=c.slice(1).trimStart();}
      let v=false,rest='',m;
      if(/^[nt](\s|\\\{|$)/.test(c)){v=c[0]==='n';rest=c.slice(1);}
      else if(/^[oev](\s|\\\{|$)/.test(c)){v=c[0]==='o';rest=c.slice(1);}
      else if((m=/^[dr]\s*(\S+)/.exec(c))){v=c[0]==='d'&&(Object.hasOwn(strings,m[1])||Object.hasOwn(macros,m[1]));rest=c.slice(m[0].length);}
      else if(c[0]==="'"||c[0]==='"'){const q=c[0],p=c.slice(1).split(q);if(p.length>=3){v=esc(p[0])===esc(p[1]);rest=p.slice(2).join(q);}}
      else{m=/^(\S+)/.exec(c)||[''];const x=esc(m[0]).replace(/[()uinpcm]/g,''),n=/^(-?[\d.]+)(?:(>=|<=|=|==|>|<)(-?[\d.]+))?$/.exec(x);if(n){const a=+n[1],b=+n[3];v=n[2]==='>'?a>b:n[2]==='<'?a<b:n[2]==='>='?a>=b:n[2]==='<='?a<=b:n[2]?a===b:a>0;}rest=c.slice(m[0].length);}
      return {yes:neg?!v:v,rest:rest.replace(/^[ \t]+/,'')};
    }
    const font=(f,t)=>f+t+R;
    const ALT={BR:[B,R],RB:[R,B],BI:[B,I],IB:[I,B],RI:[R,I],IR:[I,R]},ONE={B:B,SB:B,I:I,SM:R};
    function run(lines,depth){
      if(depth>20)bad('This page nests its macros too deeply.');
      let elses=[];
      for(let n=0;n<lines.length;n++){
        if(++steps>200000)bad('This page is too long to format here.');
        let l=lines[n];
        while(/(^|[^\\])(\\\\)*\\$/.test(l)&&n+1<lines.length&&!/\\"/.test(l))l=l.slice(0,-1)+lines[++n];
        const req=/^[.'][ \t]*([^ \t\\]*|\\")[ \t]*(.*)$/.exec(l);
        if(!req){
          if(!l.trim()){if(pre)block.text+='\n';else flush();continue;}
          add(esc(l));continue;
        }
        const k=req[1];let rest=req[2];
        if(!k||k==='\\"')continue;
        if(k==='de'||k==='de1'||k==='am'||k==='am1'||k==='ig'){
          const a=args(rest),end='.'+((k==='ig'?a[0]:a[1])||'.'),body=[];
          while(++n<lines.length&&lines[n].trimEnd()!==end)body.push(lines[n].replace(/\\\\/g,'\\'));
          if(k!=='ig')macros[a[0]]=k[0]==='a'?(macros[a[0]]||[]).concat(body):body;
          continue;
        }
        if(k==='if'||k==='ie'||k==='el'){
          let yes,body;
          if(k==='el'){yes=!elses.pop();body=rest;}
          else{const t=truth(rest);yes=t.yes;body=t.rest;if(k==='ie')elses.push(yes);}
          if(body.startsWith('\\{')){
            const inner=[body.slice(2).replace(/^[ \t]+/,'')];let open=1;
            const count=s=>(s.match(/\\\{/g)||[]).length-(s.match(/\\\}/g)||[]).length;
            open+=count(inner[0]);
            while(open>0&&n+1<lines.length){const x=lines[++n];open+=count(x);inner.push(x);}
            if(yes)run(inner.map(x=>x.replace(/\\[{}]/g,'')).filter(x=>x!==''&&x!=='.'&&x!=="'"),depth+1);
          }else if(yes&&body)run([body.replace(/\\\}/g,'')],depth+1);
          continue;
        }
        if(k==='ds'||k==='ds1'||k==='as'){const m=/^(\S+)[ \t]*"?(.*)$/.exec(rest);if(m)strings[m[1]]=(k==='as'?strings[m[1]]||'':'')+esc(m[2].replace(/\\\\/g,'\\'));continue;}
        if(Object.hasOwn(macros,k)){
          const a=args(rest);
          run(macros[k].map(x=>x.replace(/\\\$(\d)/g,(m,d)=>a[d-1]||'').replace(/\\\$[*@]/g,()=>a.join(' ')).replace(/\\n\(\.\$/g,()=>String(a.length))),depth+1);
          continue;
        }
        if(k==='Dd'||k==='Sh')bad('This page uses the BSD mdoc macros, which are not supported yet.');
        if(k==='so')bad('This file only points to another page ('+args(rest).join(' ')+'). Convert that file instead.');
        if(k==='TH'){flush();const a=args(rest).map(x=>clean(esc(x)));title={name:a[0]||'',section:a[1]||'',date:a[2]||'',source:a[3]||'',manual:a[4]||''};continue;}
        if(k==='SH'||k==='SS'){
          flush();pre=false;indent=0;stack.length=0;block.indent=0;block.kind='p';
          const a=args(rest),head=t=>{out.push({kind:k==='SH'?'h':'sh',text:t,indent:0});};
          if(a.length)head(esc(a.join(' ')));else pending=head;
          continue;
        }
        if(k==='PP'||k==='LP'||k==='P'){flush();indent=stack.length?stack[stack.length-1]:0;block.indent=indent;continue;}
        if(k==='TP'||k==='TQ'){
          flush();indent=stack.length?stack[stack.length-1]:0;
          const at=indent;pending=t=>{block={kind:pre?'pre':'p',text:'',indent:at+1,tag:t};};continue;
        }
        if(k==='IP'||k==='HP'){
          flush();const a=args(rest),at=stack.length?stack[stack.length-1]:0;
          block.indent=at+1;indent=at;if(k==='IP'&&a[0])block.tag=esc(a[0]);
          continue;
        }
        if(k==='RS'){flush();stack.push((stack.length?stack[stack.length-1]:0)+1);indent=stack[stack.length-1];block.indent=indent;continue;}
        if(k==='RE'){flush();stack.pop();indent=stack.length?stack[stack.length-1]:0;block.indent=indent;continue;}
        if(k==='nf'||k==='EX'){const keep=block.indent,tag=block.text?undefined:block.tag;if(!tag)flush();pre=true;block.kind='pre';block.indent=keep;continue;}
        if(k==='fi'||k==='EE'){const keep=block.indent;pre=false;flush();block.indent=keep;continue;}
        if(k==='br'||k==='sp'){if(pre){if(k==='sp')block.text+='\n';}else if(block.text){const keep=block.indent;flush();block.indent=keep;block.joined=true;if(k==='sp')block.joined=false;}continue;}
        if(Object.hasOwn(ONE,k)){
          const a=args(rest),f=t=>add(font(ONE[k],t));
          if(a.length)f(esc(a.join(' ')));else pending=f;continue;
        }
        if(Object.hasOwn(ALT,k)){const a=args(rest);if(a.length){let t='';a.forEach((x,i)=>{t+=ALT[k][i%2]+esc(x);});add(t+R);}continue;}
        if(k==='UR'||k==='MT'){const url=esc(args(rest)[0]||'');stack.url=url;continue;}
        if(k==='UE'||k==='ME'){if(stack.url)add('⟨'+stack.url+'⟩'+esc(args(rest).join(' ')));stack.url='';continue;}
        if(k==='MR'){const a=args(rest);add(font(B,esc(a[0]||''))+'('+esc(a[1]||'')+')'+esc(a[2]||''));continue;}
        if(k==='SY'){flush();add(font(B,esc(args(rest)[0]||'')));continue;}
        if(k==='OP'){const a=args(rest);add('['+font(B,esc(a[0]||''))+(a[1]?' '+font(I,esc(a[1])):'')+']');continue;}
        if(k==='YS'){flush();continue;}
        if(k==='TS'){
          flush();let tab='\t';const rows=[];let format=true;
          while(++n<lines.length&&!/^\.[ \t]*TE/.test(lines[n])){
            let x=lines[n];
            if(format){const t=/tab[ \t]*\((.)\)/.exec(x);if(t)tab=t[1];if(/\.[ \t]*$/.test(x))format=false;continue;}
            if(/^\.[ \t]*T&/.test(x)){format=true;continue;}
            if(/^[_=]?$/.test(x.trim())||x.startsWith('.'))continue;
            const cells=[];let parts=x.split(tab);
            for(let i=0;i<parts.length;i++){
              if(parts[i].trim()==='T{'){
                const body=[];
                while(++n<lines.length&&!lines[n].startsWith('T}'))body.push(lines[n]);
                cells.push(body.map(y=>{const m=/^\.(\S+)\s*(.*)$/.exec(y);return m?esc(args(m[2]).join(ALT[m[1]]?'':' ')):esc(y);}).join(' '));
                const tail=(lines[n]||'').slice(2);
                if(tail.startsWith(tab))parts=parts.slice(0,i+1).concat(tail.slice(1).split(tab));
              }else cells.push(esc(parts[i]));
            }
            rows.push(cells);
          }
          if(rows.length)out.push({kind:'table',rows,indent,text:''});
          continue;
        }
      }
    }
    run(src.split(/\r\n?|\n/),0);flush();
    if(!title&&!out.some(b=>b.kind==='h'))bad('This is not a manual page: it has no title or section headings.');
    if(!out.length)bad('This manual page has no text.');
    return {title:title||{name:'',section:'',date:'',source:'',manual:''},blocks:out};
  }
  const clean=s=>s.replace(/[\x01-\x05]/g,'');
  // turns font markers into spans
  function spans(text){
    const parts=[];let f=R,prev=R;
    for(const piece of text.split(/([\x01-\x04])/)){
      if(piece===P){[f,prev]=[prev,f];}
      else if(piece===B||piece===I||piece===R){prev=f;f=piece;}
      else if(piece)parts.push([f,piece]);
    }
    return parts;
  }
  const h=s=>s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
  const rich=t=>spans(t).map(([f,s])=>f===B?'<b>'+h(s)+'</b>':f===I?'<i>'+h(s)+'</i>':h(s)).join('');
  function html(doc){
    const t=doc.title,name=(t.name+(t.section?'('+t.section+')':''))||'Manual page';
    const body=doc.blocks.map(b=>{
      const style=b.indent?' style="margin-left:'+b.indent*2.5+'em"':'';
      if(b.kind==='h')return '<h2>'+rich(b.text)+'</h2>';
      if(b.kind==='sh')return '<h3>'+rich(b.text)+'</h3>';
      if(b.kind==='table')return '<table'+style+'>'+b.rows.map(r=>'<tr>'+r.map(c=>'<td>'+rich(c.trim())+'</td>').join('')+'</tr>').join('')+'</table>';
      const tag=b.tag?'<p class="tag"'+(b.indent>1?' style="margin-left:'+(b.indent-1)*2.5+'em"':'')+'>'+rich(b.tag)+'</p>':'';
      if(!clean(b.text).trim())return tag;
      return tag+(b.kind==='pre'?'<pre'+style+'>'+rich(b.text.replace(/\n+$/,''))+'</pre>':'<p'+style+'>'+rich(b.text.trim())+'</p>');
    }).join('\n');
    return '<!doctype html>\n<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'+h(name)+'</title><style>body{font:16px/1.5 system-ui,sans-serif;max-width:52em;margin:2em auto;padding:0 1em;color:#1b1b1b;background:#fff}header,footer{display:flex;justify-content:space-between;gap:1em;color:#666;font-size:.85em}h2{font-size:1.1em;margin:1.6em 0 .4em}h3{font-size:1em;margin:1.2em 0 .3em}p{margin:.5em 0}p.tag{margin:.8em 0 0}.tag+p,.tag+pre{margin-top:.1em}pre{white-space:pre-wrap;font-size:.9em}td{vertical-align:top;padding:.1em .8em .1em 0}</style></head><body>\n<header><span>'+h(name)+'</span><span>'+h(t.manual)+'</span></header>\n'+body+'\n<footer><span>'+h(t.source)+'</span><span>'+h(t.date)+'</span></footer>\n</body></html>\n';
  }
  function txt(doc){
    const t=doc.title,name=(t.name+(t.section?'('+t.section+')':''))||'';
    const out=[[name,t.manual].filter(Boolean).join('    '),''];
    const wrap=(s,pad)=>{
      let line='';const lines=[];
      for(const w of s.split(/[ \t\n]+/).filter(Boolean)){
        if(line&&line.length+1+w.length>Math.max(30,78-pad)){lines.push(line);line=w;}else line=line?line+' '+w:w;
      }
      if(line)lines.push(line);
      return lines.map(x=>' '.repeat(pad)+x);
    };
    let last=null;
    for(const b of doc.blocks){
      const pad=4+b.indent*4,plain=clean(b.text);
      if(b.kind==='h'){out.push('',plain.trim().replace(/\s+/g,' '));}
      else if(b.kind==='sh'){out.push('','  '+plain.trim().replace(/\s+/g,' '));}
      else{
        if(last&&last!=='h'&&last!=='sh'&&!b.joined)out.push('');
        if(b.kind==='table')for(const r of b.rows)out.push(' '.repeat(pad)+r.map(c=>clean(c).trim()).join('  '));
        else{
          if(b.tag)out.push(...wrap(clean(b.tag),Math.max(4,pad-4)));
          if(b.kind==='pre')out.push(...plain.replace(/\n+$/,'').split('\n').filter((x,i,a)=>plain.trim()).map(x=>x?' '.repeat(pad)+x:''));
          else out.push(...wrap(plain,pad));
        }
      }
      last=b.kind;
    }
    const foot=[t.source,t.date].filter(Boolean).join('    ');
    if(foot)out.push('',foot);
    return out.join('\n').replace(/\u00a0/g,' ').replace(/\n{3,}/g,'\n\n')+'\n';
  }
  window.ConvertMan=async function(file,target){
    if(file.size>3*1024*1024)bad('This file is too large to read here.');
    const bytes=new Uint8Array(await file.arrayBuffer());
    if(bytes.subarray(0,4000).includes(0))bad('This is not a text manual page.');
    let src;try{src=new TextDecoder('utf-8',{fatal:true}).decode(bytes);}catch(e){src=new TextDecoder('windows-1252').decode(bytes);}
    const doc=page(src);
    return new Blob([target==='html'?html(doc):txt(doc)],{type:target==='html'?'text/html':'text/plain'});
  };
})();
