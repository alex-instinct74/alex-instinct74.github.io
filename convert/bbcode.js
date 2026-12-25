// Forum BBCode (.bbcode) to HTML, Markdown or plain text, on device
(function(){
  const fail=m=>{throw Error(m);};
  const KNOWN=new Set(['b','i','u','s','url','email','img','quote','code','list','*','color','size','font','center','left','right','spoiler','table','tr','td','th','h1','h2','h3','sub','sup','hr','youtube','ul','ol','li','noparse']);
  const RAW=new Set(['code','noparse','img','youtube']);
  function parse(text){
    const root={tag:'',kids:[]},stack=[root];
    const re=/\[(\/?)(\*|[A-Za-z][A-Za-z0-9]*)((?:[= ][^\[\]\n]*(?:\[[^\[\]\n]*\][^\[\]\n]*)?)?)\]/g;
    let last=0,m,count=0;
    const top=()=>stack[stack.length-1];
    const txt=s=>{if(s)top().kids.push(s);};
    while((m=re.exec(text))){
      const tag=m[2].toLowerCase(),close=m[1]==='/';
      if(!KNOWN.has(tag))continue;
      if(++count>2e5)fail('This file is too large to convert here.');
      txt(text.slice(last,m.index));last=re.lastIndex;
      if(close){
        let k=stack.length-1;while(k&&stack[k].tag!==tag)k--;
        if(k)stack.length=k;else txt(m[0]);
        continue;
      }
      let arg=m[3].replace(/^=/,'').trim().replace(/^(["'])(.*)\1$/,'$2');
      if(tag==='*'||tag==='li'){let k=stack.length-1;while(k&&!['list','ul','ol'].includes(stack[k].tag)){if(['*','li'].includes(stack[k].tag)){stack.length=k;break;}k--;}}
      const node={tag,arg,kids:[]};top().kids.push(node);
      if(tag==='hr')continue;
      if(RAW.has(tag)){
        const end=new RegExp('\\[/'+tag+'\\]','ig');end.lastIndex=last;const e=end.exec(text);
        const stop=e?e.index:text.length;node.kids.push(text.slice(last,stop));last=re.lastIndex=e?end.lastIndex:text.length;
        continue;
      }
      if(stack.length>60)fail('The tags in this file are nested too deeply.');
      stack.push(node);
    }
    txt(text.slice(last));
    return root;
  }
  const esc=s=>s.replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
  const plain=n=>typeof n==='string'?n:n.kids.map(plain).join('');
  const safeUrl=u=>{u=u.trim();if(/^(https?:\/\/|mailto:|#|\/)/i.test(u))return u;if(/^www\./i.test(u))return 'http://'+u;if(/^[\w.-]+\.[a-z]{2,}(\/|$)/i.test(u))return 'http://'+u;return '';};
  const tube=v=>{v=v.trim();const m=/(?:v=|youtu\.be\/|embed\/)([\w-]{11})/.exec(v)||/^([\w-]{11})$/.exec(v);return m?'https://www.youtube.com/watch?v='+m[1]:safeUrl(v);};
  const isItem=c=>typeof c!=='string'&&(c.tag==='*'||c.tag==='li');
  function html(n,inPre){
    if(typeof n==='string')return esc(n).replace(/\r?\n/g,'<br>\n');
    const inner=()=>n.kids.map(k=>html(k)).join('');
    const block=()=>inner().replace(/^(<br>\n)+|(<br>\n)+$/g,'');
    const t=n.tag,a=n.arg||'';
    if(!t)return inner();
    if(['b','i','u','s','sub','sup','h1','h2','h3'].includes(t))return '<'+t+'>'+inner()+'</'+t+'>';
    if(t==='url'||t==='email'){const raw=a||plain(n),u=t==='email'?'mailto:'+raw.trim():safeUrl(raw);return u?'<a href="'+esc(u)+'">'+inner()+'</a>':inner();}
    if(t==='img'){const u=safeUrl(plain(n));return u?'<img src="'+esc(u)+'" alt="">':esc(plain(n));}
    if(t==='youtube'){const u=tube(plain(n));return u?'<a href="'+esc(u)+'">'+esc(u)+'</a>':esc(plain(n));}
    if(t==='code')return '<pre><code>'+esc(plain(n).replace(/^\r?\n/,''))+'</code></pre>';
    if(t==='noparse')return html(plain(n));
    if(t==='quote')return '<blockquote>'+(a?'<cite>'+esc(a.replace(/^name=/i,''))+' wrote:</cite><br>\n':'')+block()+'</blockquote>';
    if(t==='list'||t==='ul'||t==='ol'){const tag=t==='ol'||(t==='list'&&a)?'ol':'ul';const items=n.kids.filter(isItem);const before=n.kids.filter(c=>!isItem(c)).map(c=>html(c)).join('').replace(/(<br>\n|\s)+/g,m=>m.includes('<br>')?'':m);return before+'<'+tag+(tag==='ol'&&/^[aAiI]$/.test(a)?' type="'+a+'"':'')+'>\n'+items.map(i=>'<li>'+i.kids.map(k=>html(k)).join('').replace(/(<br>\n|\s)+$/,'')+'</li>\n').join('')+'</'+tag+'>';}
    if(t==='*'||t==='li')return '&#8226; '+inner();
    if(t==='color')return /^(#[0-9a-f]{3,8}|[a-z]+)$/i.test(a)?'<span style="color:'+a+'">'+inner()+'</span>':inner();
    if(t==='size'){const v=Number(a.replace(/(px|pt|%)$/,''));return v>0&&v<=200?'<span style="font-size:'+(v<=7?[0.6,0.8,1,1.2,1.5,2,3][Math.ceil(v)-1]+'em':/%$/.test(a)?v+'%':v+'px')+'">'+inner()+'</span>':inner();}
    if(t==='font')return /^[\w ,-]+$/.test(a)?'<span style="font-family:'+a+'">'+inner()+'</span>':inner();
    if(t==='center'||t==='left'||t==='right')return '<div style="text-align:'+t+'">'+block()+'</div>';
    if(t==='spoiler')return '<details><summary>'+esc(a||'Spoiler')+'</summary>'+block()+'</details>';
    if(t==='table'||t==='tr')return '<'+t+(t==='table'?' border="1"':'')+'>'+n.kids.filter(c=>typeof c!=='string'||c.trim()).map(c=>html(c)).join('')+'</'+t+'>';
    if(t==='td'||t==='th')return '<'+t+'>'+block()+'</'+t+'>';
    if(t==='hr')return '<hr>';
    return inner();
  }
  function text(n,md,depth){
    if(typeof n==='string')return md?n.replace(/([\\`*_<>\[\]])/g,'\\$1').replace(/^([ \t]*)(#{1,6} |[-+] |\d+\. )/gm,(m,s,x)=>s+(/^\d/.test(x)?x.replace('.','\\.'):'\\'+x)):n;
    const inner=d=>n.kids.map(k=>text(k,md,d===undefined?depth:d)).join('');
    const t=n.tag,a=n.arg||'';
    const wrap=(w)=>{const s=inner();const m=/^(\s*)([\s\S]*?)(\s*)$/.exec(s);return m[2]?m[1]+w+m[2]+w+m[3]:s;};
    if(t==='b')return md?wrap('**'):inner();
    if(t==='i')return md?wrap('*'):inner();
    if(t==='s')return md?wrap('~~'):inner();
    if(t==='url'||t==='email'){const label=inner(),raw=a||plain(n),u=t==='email'?raw.trim():safeUrl(raw);if(!u)return label;if(plain(n).trim()===raw.trim())return md?'<'+(t==='email'?u:safeUrl(raw))+'>':plain(n);return md?'['+label+']('+u.replace(/[()\s]/g,c=>encodeURIComponent(c).replace('(','%28').replace(')','%29'))+')':label+' ('+u+')';}
    if(t==='img'){const u=safeUrl(plain(n));if(!u)return plain(n).trim();return md?'![image]('+u.replace(/\s/g,'%20')+')':u;}
    if(t==='youtube')return tube(plain(n))||plain(n);
    if(t==='code'){const c=plain(n).replace(/^\r?\n|\r?\n$/g,'');const f=c.includes('```')?'````':'```';return md?'\n'+f+'\n'+c+'\n'+f+'\n':c;}
    if(t==='noparse')return text(plain(n),md,depth);
    if(t==='quote'){const body=inner().replace(/^\s+|\s+$/g,'');const who=a?a.replace(/^name=/i,'')+' wrote:\n':'';return '\n'+(who+body).split('\n').map(l=>'> '+l).join('\n')+'\n';}
    if(t==='list'||t==='ul'||t==='ol'){const ordered=t==='ol'||(t==='list'&&a);let i=0;const d=depth||0;return '\n'+n.kids.map(c=>{if(!isItem(c))return text(c,md,d).trim()?text(c,md,d).trim()+'\n':'';const body=c.kids.map(k=>text(k,md,d+1)).join('').trim().replace(/\n{2,}/g,'\n').replace(/\n(?!\s)/g,'\n  ');return '  '.repeat(d)+(ordered?++i+'. ':'- ')+body+'\n';}).join('');}
    if(t==='*'||t==='li')return '- '+inner();
    if(md&&/^h[123]$/.test(t))return '\n'+'#'.repeat(Number(t[1]))+' '+inner().trim()+'\n';
    if(t==='tr')return n.kids.filter(c=>typeof c!=='string').map(c=>text(c,md,depth).trim().replace(/\n/g,' ')).join(md?' | ':'\t')+'\n';
    if(t==='table'){const rows=n.kids.filter(c=>typeof c!=='string').map(c=>text(c,md,depth).trim());if(!rows.length)return inner();if(!md)return '\n'+rows.join('\n')+'\n';const cols=(n.kids.find(c=>typeof c!=='string').kids.filter(c=>typeof c!=='string').length)||1;return '\n| '+rows[0]+' |\n|'+' --- |'.repeat(cols)+'\n'+rows.slice(1).map(r=>'| '+r+' |\n').join('');}
    if(t==='hr')return md?'\n---\n':'\n';
    return inner();
  }
  window.ConvertBBCode=async function(file,target){
    if(file.size>5*1024*1024)fail('This file is too large to convert here.');
    let s=await file.text();if(s.indexOf('\u0000')>=0)fail('This is not a text file.');
    s=s.replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n');
    if(!s.trim())fail('This file is empty.');
    const root=parse(s);
    if(target==='html')return new Blob(['<!doctype html>\n<meta charset="utf-8">\n<body>\n'+html(root)+'\n</body>\n'],{type:'text/html'});
    // tidy spacing outside code blocks; in Markdown keep the author's line breaks
    const lines=text(root,target==='md').split('\n'),kept=[];let fence='';
    const block=/^\s*(>|[-|#`]|\d+\. |$)/;
    for(let i=0;i<lines.length;i++){
      let l=lines[i];const f=/^(?:> |\s)*(`{3,})\s*$/.exec(l);
      if(fence){kept.push(l);if(f&&f[1]===fence)fence='';continue;}
      if(f){fence=f[1];kept.push(l);continue;}
      if(!l.trim()&&kept.length&&!kept[kept.length-1].trim())continue;
      if(target==='md'&&!block.test(l)&&i+1<lines.length&&!block.test(lines[i+1]))l+='  ';
      if(target==='md'&&/^\s*> (?!```)/.test(l)&&i+1<lines.length&&/^\s*> (?!```)/.test(lines[i+1]))l+='  ';
      kept.push(l);
    }
    const out=kept.join('\n').trim();
    return new Blob([out+'\n'],{type:target==='md'?'text/markdown':'text/plain'});
  };
})();
