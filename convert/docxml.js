// DocBook (.docbook .dbk) and JATS journal articles (.jats .nxml) to HTML, Markdown or plain text, on device
(function(){
  const fail=m=>{throw Error(m);};
  const esc=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
  const XLINK='http://www.w3.org/1999/xlink';
  const href=e=>e.getAttributeNS(XLINK,'href')||e.getAttribute('url')||e.getAttribute('href')||'';
  const safe=u=>/^\s*(javascript|vbscript|data):/i.test(u)?'':u.trim();
  const kids=(e,...n)=>Array.from(e.children).filter(c=>n.includes(c.localName));
  const first=(e,...n)=>e?kids(e,...n)[0]:undefined;
  function load(text){
    // DTD entities such as &nbsp; are not defined without the DTD: decode the HTML ones ourselves
    const holder=document.createElement('textarea');let missing=false;
    text=text.replace(/&([A-Za-z][\w.-]*);/g,(m,n)=>{if(['amp','lt','gt','quot','apos'].includes(n))return m;holder.innerHTML=m;const v=holder.value;if(v===m){missing=true;return esc('['+n+']');}return esc(v);});
    const d=new DOMParser().parseFromString(text,'application/xml');
    if(d.getElementsByTagName('parsererror').length)fail('This file is not valid XML. It may be damaged, cut off, or an older SGML file.');
    return d;
  }
  const SKIP=new Set(['info','articleinfo','bookinfo','chapterinfo','sectioninfo','sect1info','indexterm','object-id','journal-meta','processing-meta','article-meta','remark','annotation','title','titleabbrev','subtitle','label','colspec','spanspec','alt-text','long-desc','attrib-id']);
  function render(root){
    const notes=[];
    const run=(e,depth)=>Array.from(e.childNodes).map(c=>node(c,depth)).join('');
    const h=(n,s)=>s.trim()?'<h'+Math.min(6,n)+'>'+s.trim()+'</h'+Math.min(6,n)+'>\n':'';
    const heading=(e,depth)=>{const t=first(e,'title')||first(first(e,'info','sectioninfo','sect1info','chapterinfo'),'title');const label=first(e,'label');const sub=first(e,'subtitle');return t?h(depth+1,(label?esc(label.textContent)+' ':'')+run(t,depth))+(sub?'<p><em>'+run(sub,depth)+'</em></p>\n':''):'';};
    const items=(e,tag,depth)=>'<'+tag+'>\n'+kids(e,'listitem','list-item','member','step','callout').map(i=>'<li>'+run(i,depth).trim()+'</li>\n').join('')+'</'+tag+'>\n';
    function rows(e,depth,cell){return kids(e,'row','tr').map(r=>'<tr>'+kids(r,'entry','td','th').map(c=>{const t=c.localName==='th'||cell?'th':'td';const span=Number(c.getAttribute('colspan'))||0,down=Number(c.getAttribute('rowspan'))||(Number(c.getAttribute('morerows'))||0)+1;return '<'+t+(span>1?' colspan="'+span+'"':'')+(down>1?' rowspan="'+down+'"':'')+'>'+run(c,depth).trim()+'</'+t+'>';}).join('')+'</tr>\n').join('');}
    function node(n,depth){
      if(n.nodeType===3||n.nodeType===4)return esc(n.nodeValue);
      if(n.nodeType!==1)return '';
      if(depth>60)fail('This document is nested too deeply.');
      const t=n.localName;
      if(SKIP.has(t))return '';
      const inner=()=>run(n,depth);
      const block=(tag)=>'<'+tag+'>'+inner().trim()+'</'+tag+'>\n';
      if(['section','sect1','sect2','sect3','sect4','sect5','chapter','appendix','preface','part','refentry','refsect1','refsect2','refsect3','refsection','sec','simplesect','glossary','bibliography','article','book','set','app','ack','app-group','ref-list','fn-group','glossdiv','dedication','colophon','abstract','sidebar','example','figure','fig','table-wrap','boxed-text','statement'].includes(t)){
        const d=depth+1;let title=heading(n,d);
        if(!title&&t==='abstract')title=h(d+1,'Abstract');
        if(!title&&t==='ref-list')title=h(d+1,'References');
        if(t==='figure'||t==='fig'||t==='table-wrap'||t==='example'){const cap=first(n,'caption'),lab=first(n,'label'),tt=first(n,'title');const head=[lab?esc(lab.textContent):'',tt?run(tt,d):''].filter(Boolean).join('. ');return (head?'<p><strong>'+head+'</strong></p>\n':'')+(cap?'<p>'+kids(cap,'title','p').map(x=>run(x,d).trim()).join(' ')+'</p>\n':'')+Array.from(n.children).filter(c=>c.localName!=='caption').map(c=>node(c,d)).join('');}
        if(t==='ref-list')return title+'<ol>\n'+kids(n,'ref').map(r=>'<li>'+citation(r,d)+'</li>\n').join('')+'</ol>\n'+kids(n,'ref-list').map(c=>node(c,d)).join('');
        return title+run(n,d);
      }
      switch(t){
        case 'para':case 'simpara':case 'p':return block('p');
        case 'formalpara':{const tt=first(n,'title');return (tt?'<p><strong>'+run(tt,depth)+'</strong></p>\n':'')+inner();}
        case 'bridgehead':return h(depth+2,inner());
        case 'itemizedlist':case 'simplelist':return items(n,'ul',depth);
        case 'orderedlist':case 'procedure':case 'substeps':case 'calloutlist':return heading(n,depth+1)+items(n,'ol',depth);
        case 'list':return items(n,/^(order|alpha|roman)/.test(n.getAttribute('list-type')||'')?'ol':'ul',depth);
        case 'variablelist':return heading(n,depth+1)+'<dl>\n'+kids(n,'varlistentry').map(v=>kids(v,'term').map(x=>'<dt>'+run(x,depth)+'</dt>').join('')+kids(v,'listitem').map(x=>'<dd>'+run(x,depth).trim()+'</dd>').join('')+'\n').join('')+'</dl>\n';
        case 'def-list':return '<dl>\n'+kids(n,'def-item').map(v=>kids(v,'term').map(x=>'<dt>'+run(x,depth)+'</dt>').join('')+kids(v,'def').map(x=>'<dd>'+run(x,depth).trim()+'</dd>').join('')+'\n').join('')+'</dl>\n';
        case 'glossentry':return '<dl>'+kids(n,'glossterm').map(x=>'<dt>'+run(x,depth)+'</dt>').join('')+kids(n,'glossdef').map(x=>'<dd>'+run(x,depth).trim()+'</dd>').join('')+'</dl>\n';
        case 'programlisting':case 'screen':case 'literallayout':case 'synopsis':case 'preformat':case 'code':
          if(t==='code'&&!(n.textContent.includes('\n')))return '<code>'+esc(n.textContent)+'</code>';
          return '<pre><code>'+esc(n.textContent.replace(/^\r?\n|\r?\n[ \t]*$/g,''))+'</code></pre>\n';
        case 'literal':case 'command':case 'filename':case 'option':case 'function':case 'varname':case 'constant':case 'userinput':case 'computeroutput':case 'envar':case 'classname':case 'parameter':case 'type':case 'tag':case 'markup':case 'monospace':case 'prompt':case 'replaceable':case 'methodname':return '<code>'+inner()+'</code>';
        case 'emphasis':{const r=n.getAttribute('role');return r==='bold'||r==='strong'?'<strong>'+inner()+'</strong>':r==='strikethrough'?'<del>'+inner()+'</del>':'<em>'+inner()+'</em>';}
        case 'italic':case 'citetitle':case 'foreignphrase':case 'firstterm':return '<em>'+inner()+'</em>';
        case 'bold':return '<strong>'+inner()+'</strong>';
        case 'strike':return '<del>'+inner()+'</del>';
        case 'sup':case 'superscript':return '<sup>'+inner()+'</sup>';
        case 'sub':case 'subscript':return '<sub>'+inner()+'</sub>';
        case 'quote':case 'named-content-quote':return '&#8220;'+inner()+'&#8221;';
        case 'link':case 'ulink':case 'ext-link':case 'uri':case 'email':{
          let u=safe(href(n)||(t==='uri'?n.textContent:t==='email'?'mailto:'+n.textContent.trim():''));const s=inner();
          return u?'<a href="'+esc(u)+'">'+(s.trim()?s:esc(u))+'</a>':s;}
        case 'xref':{const s=inner();if(s.trim())return s;const id=n.getAttribute('linkend')||n.getAttribute('rid');const target=id&&byId.get(id);const tt=target&&first(target,'label','title');return tt?esc(tt.textContent.trim()):esc(id?'['+id+']':'');}
        case 'footnote':case 'fn':{if(n.parentElement.localName==='fn-group')return inner();notes.push(run(n,depth).trim());return '<sup>['+notes.length+']</sup>';}
        case 'blockquote':case 'disp-quote':case 'epigraph':{const by=first(n,'attribution','attrib');return '<blockquote>'+Array.from(n.childNodes).filter(c=>c!==by).map(c=>node(c,depth)).join('')+(by?'<p>&#8212; '+run(by,depth)+'</p>':'')+'</blockquote>\n';}
        case 'attribution':case 'attrib':return block('p');
        case 'note':case 'warning':case 'tip':case 'caution':case 'important':{const tt=first(n,'title');return '<blockquote><p><strong>'+(tt?run(tt,depth):t[0].toUpperCase()+t.slice(1))+'</strong></p>\n'+inner()+'</blockquote>\n';}
        case 'table':case 'informaltable':case 'array':{
          const tt=first(n,'title','caption'),head=tt?'<p><strong>'+run(tt,depth).trim()+'</strong></p>\n':'';
          let body='';for(const g of (kids(n,'tgroup').length?kids(n,'tgroup'):[n])){for(const c of g.children){if(c.localName==='thead')body+=rows(c,depth,true);else if(c.localName==='tbody'||c.localName==='tfoot')body+=rows(c,depth,false);}body+=rows(g,depth,false);}
          return head+'<table border="1">\n'+body+'</table>\n';}
        case 'imagedata':case 'graphic':case 'inline-graphic':{const u=safe(n.getAttribute('fileref')||href(n));return u?'<img src="'+esc(u)+'" alt="'+esc(u)+'">':'';}
        case 'mediaobject':case 'inlinemediaobject':{const o=first(n,'imageobject');return o?run(o,depth):esc(n.textContent);}
        case 'alternatives':{const pick=first(n,'tex-math','math','textual-form','graphic');return pick?node(pick,depth):'';}
        case 'tex-math':{const s=n.textContent.replace(/^[\s\S]*\\begin\{document\}|\\end\{document\}[\s\S]*$/g,'').trim();return '<code>'+esc(s)+'</code>';}
        case 'break':case 'sbr':return '<br>';
        case 'ref':return '<p>'+citation(n,depth)+'</p>';
        case 'term':return '<em>'+inner()+'</em>';
        case 'xi':case 'include':if(/XInclude/.test(n.namespaceURI||''))return '<p>[Included file not available: '+esc(n.getAttribute('href')||'')+']</p>';return inner();
        default:return inner();
      }
    }
    function citation(r,depth){
      const c=first(r,'mixed-citation','element-citation','citation','nlm-citation')||first(first(r,'citation-alternatives'),'mixed-citation','element-citation');
      if(!c)return run(r,depth).trim();
      if(c.localName==='mixed-citation'&&Array.from(c.childNodes).some(x=>x.nodeType===3&&x.nodeValue.trim()))return run(c,depth).replace(/\s+/g,' ').trim();
      // element citations have no punctuation of their own
      const parts=[];for(const e of c.children){if(e.localName==='person-group')parts.push(Array.from(e.children).map(p=>p.localName==='name'?[first(p,'surname'),first(p,'given-names')].filter(Boolean).map(x=>x.textContent).join(' '):p.textContent.trim()).join(', '));else if(e.localName==='name')parts.push(Array.from(e.children).map(x=>x.textContent).join(' '));else parts.push(e.textContent.trim());}
      return esc(parts.filter(Boolean).join('. ').replace(/\.\./g,'.'));
    }
    const byId=new Map();for(const e of root.getElementsByTagName('*')){const id=e.getAttribute('xml:id')||e.getAttribute('id');if(id&&!byId.has(id))byId.set(id,e);}
    return {run,node,h,heading,notes};
  }
  function toHtml(doc,jats){
    let root=doc.documentElement;
    if(jats){
      if(root.localName==='pmc-articleset')root=first(root,'article')||root;
      if(root.localName!=='article')fail('This is not a JATS article.');
      const r=render(root);let out='';
      const meta=first(first(root,'front'),'article-meta');
      let title='';
      if(meta){
        const t=first(first(meta,'title-group'),'article-title');if(t){title=t.textContent.replace(/\s+/g,' ').trim();out+=r.h(1,r.run(t,0));}
        const who=[];for(const g of kids(meta,'contrib-group'))for(const c of kids(g,'contrib')){if((c.getAttribute('contrib-type')||'author')!=='author')continue;const n=first(c,'name')||first(first(c,'name-alternatives'),'name');if(n)who.push([first(n,'given-names'),first(n,'surname')].filter(Boolean).map(x=>x.textContent).join(' '));else{const col=first(c,'collab');if(col)who.push(col.textContent.trim());}}
        if(who.length)out+='<p>'+esc(who.join(', '))+'</p>\n';
        for(const a of kids(meta,'abstract'))out+=r.node(a,0);
      }
      for(const part of kids(root,'body','back','floats-group','sub-article'))out+=r.run(part,part.localName==='sub-article'?1:0);
      return finish(out,r,title);
    }
    const names=['book','article','chapter','section','sect1','appendix','preface','part','set','refentry','reference','glossary','bibliography'];
    if(!names.includes(root.localName))fail('This is not a DocBook document.');
    const r=render(root);
    const info=first(root,'info',root.localName+'info','articleinfo','bookinfo');
    const t=first(root,'title')||first(info,'title')||first(first(root,'refmeta'),'refentrytitle');
    let title=t?t.textContent.replace(/\s+/g,' ').trim():'',out=t?r.h(1,r.run(t,0)):'';
    const sub=first(root,'subtitle')||first(info,'subtitle');if(sub)out+='<p><em>'+r.run(sub,0)+'</em></p>\n';
    if(info){const who=[];for(const e of info.getElementsByTagName('*'))if(e.localName==='author'){const p=first(e,'personname')||e;const s=['firstname','othername','surname'].map(n=>first(p,n)).filter(Boolean).map(x=>x.textContent).join(' ')||p.textContent.replace(/\s+/g,' ').trim();if(s&&!who.includes(s))who.push(s);}
      if(who.length)out+='<p>'+esc(who.join(', '))+'</p>\n';
      for(const a of kids(info,'abstract'))out+=r.node(a,0);}
    out+=r.run(root,0);
    return finish(out,r,title);
  }
  function finish(out,r,title){
    if(r.notes.length)out+='<hr>\n<ol>\n'+r.notes.map(n=>'<li>'+n+'</li>\n').join('')+'</ol>\n';
    if(!out.replace(/<[^>]+>/g,'').trim())fail('No readable text was found in this document.');
    return {title,body:out};
  }
  // walk the clean HTML tree and write Markdown or plain text
  function flat(body,md){
    const mdEsc=s=>s.replace(/([\\`*_<>\[\]])/g,'\\$1');
    const tidy=s=>s.replace(/[ \t]*\n[ \t]*/g,'\n');
    const walk=n=>{
      if(n.nodeType===3){
        const block=x=>!x||(x.nodeType===1&&/^(p|h[1-6]|ul|ol|li|table|thead|tbody|tr|td|th|blockquote|pre|dl|dt|dd|hr)$/.test(x.localName));
        if(!n.nodeValue.trim()&&(block(n.previousSibling)||block(n.nextSibling)))return '';
        const s=n.nodeValue.replace(/\s+/g,' ');return md&&!n.parentNode.closest('code,pre')?mdEsc(s):s;}
      if(n.nodeType!==1)return '';
      const t=n.localName,inner=()=>Array.from(n.childNodes).map(walk).join('');
      const wrap=w=>{const s=inner(),m=/^(\s*)([\s\S]*?)(\s*)$/.exec(s);return md&&m[2]?m[1]+w+m[2]+w+m[3]:s;};
      const para=s=>'\n\n'+s+'\n\n';
      if(t==='pre'){const c=n.textContent;const f=c.includes('```')?'````':'```';return para(md?f+'\n'+c+'\n'+f:c);}
      if(t==='code'){const c=n.textContent.replace(/\s+/g,' ');if(!md||!c)return c;const f=c.includes('`')?'``':'`';return f+(c.startsWith('`')||c.endsWith('`')?' '+c+' ':c)+f;}
      if(t==='br')return '\n';
      if(t==='hr')return para(md?'---':'');
      if(t==='strong')return wrap('**');
      if(t==='em')return wrap('*');
      if(t==='del')return wrap('~~');
      if(t==='img'){const u=n.getAttribute('src');return md?'![image]('+u.replace(/[\s()]/g,c=>encodeURIComponent(c))+')':'[image: '+u+']';}
      if(t==='a'){const u=n.getAttribute('href'),s=inner();if(u[0]==='#')return s;if(md)return '['+s+']('+u.replace(/[\s()]/g,c=>c==='('?'%28':c===')'?'%29':'%20')+')';return s.trim()===u||u==='mailto:'+s.trim()?s:s+' ('+u+')';}
      if(/^h[1-6]$/.test(t))return para((md?'#'.repeat(Number(t[1]))+' ':'')+tidy(inner()).replace(/\n/g,' ').trim());
      if(t==='p')return para(tidy(inner()).trim());
      if(t==='ul'||t==='ol'){let i=0;return para(Array.from(n.children).map(li=>{const mark=t==='ol'?(++i)+'. ':'- ';const s=tidyBlock(li).replace(/\n{2,}(?=(- |\d+\. ))/g,'\n');return mark+s.split('\n').join('\n'+' '.repeat(mark.length)).replace(/\n +(?=\n)/g,'\n');}).join('\n'));}
      if(t==='dt')return '\n\n'+wrap('**').trim()+'\n';
      if(t==='dd')return tidyBlock(n)+'\n';
      if(t==='blockquote'){const s=tidyBlock(n);return para(s.split('\n').map(l=>md?'> '+l:'    '+l).join('\n'));}
      if(t==='table'){const rows=Array.from(n.querySelectorAll('tr')).filter(r=>r.closest('table')===n).map(r=>Array.from(r.children).map(c=>tidyBlock(c).replace(/\n+/g,' ').replace(/\|/g,md?'\\|':'|')));if(!rows.length)return '';if(!md)return para(rows.map(r=>r.join('\t')).join('\n'));const w=Math.max(...rows.map(r=>r.length));const line=r=>'| '+Array.from({length:w},(_,i)=>r[i]||'').join(' | ')+' |';return para([line(rows[0]),'|'+' --- |'.repeat(w),...rows.slice(1).map(line)].join('\n'));}
      return inner();
    };
    const tidyBlock=e=>collapse(Array.from(e.childNodes).map(walk).join('')).trim();
    // squeeze blank lines, but never inside fenced or preformatted code
    const collapse=s=>s.replace(/\n{3,}/g,'\n\n');
    const holes=[];for(const p of body.querySelectorAll('pre')){const k='\u0001'+holes.length+'\u0001';holes.push(p.textContent);p.textContent=k;}
    let out=collapse(walk(body)).trim();
    out=out.replace(/^([> \t]*(?:- |\d+\. )?[ \t]*)(.*?)\u0001(\d+)\u0001/gm,(m,lead,before,i)=>{const pad=lead.replace(/- |\d+\. /,x=>' '.repeat(x.length));return lead+before+holes[Number(i)].split('\n').join('\n'+pad);});
    // code fences that followed a quote or list prefix need it on the closing fence too
    out=out.replace(/\u0001(\d+)\u0001/g,(m,i)=>holes[Number(i)]);
    return out+'\n';
  }
  window.ConvertHtmlFlat=flat;
  window.ConvertDocXml=async function(file,ext,target){
    if(file.size>8*1024*1024)fail('This file is too large to convert here.');
    const buf=await file.arrayBuffer();
    const head=new TextDecoder('latin1').decode(buf.slice(0,200)),enc=/encoding\s*=\s*["']([\w-]+)["']/.exec(head);
    let text;try{text=new TextDecoder(enc?enc[1]:'utf-8').decode(buf);}catch(e){text=new TextDecoder().decode(buf);}
    if(text.indexOf('\u0000')>=0)fail('This is not a text file.');
    const out=toHtml(load(text.replace(/^\uFEFF/,'')),ext==='jats'||ext==='nxml');
    if(target==='html')return new Blob(['<!doctype html>\n<meta charset="utf-8">\n<title>'+esc(out.title)+'</title>\n<body>\n'+out.body+'</body>\n'],{type:'text/html'});
    const body=new DOMParser().parseFromString('<!doctype html><body>'+out.body,'text/html').body;
    return new Blob([flat(body,target==='md')],{type:target==='md'?'text/markdown':'text/plain'});
  };
})();
