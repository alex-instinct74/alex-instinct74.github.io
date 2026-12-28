// LyX documents (.lyx) to Markdown or plain text, read on this device
(function(){
  const bad=m=>{throw Error(m||'This is not a readable LyX document.');};
  const HEAD={Title:1,Part:1,Chapter:2,Section:2,Subsection:3,Subsubsection:4,Paragraph:5,Subparagraph:6,Frametitle:3};
  function parse(src){
    const lines=src.replace(/^\uFEFF/,'').split(/\r?\n/);let i=lines.indexOf('\\begin_body');
    if(!/^#LyX /.test(lines[0])&&!lines.slice(0,5).some(l=>l.startsWith('\\lyxformat')))bad();
    if(i<0)bad();i++;
    let depth=0;
    function block(end){
      const out=[];
      while(i<lines.length){
        const l=lines[i++];
        if(l===end)return out;
        if(l.startsWith('\\begin_inset ')){const spec=l.slice(13);
          if(depth++>60)bad('This document is nested too deeply.');
          const inset={inset:spec,raw:[],kids:[]};
          if(/^(Formula|CommandInset|Graphics|Info|External|Quotes|space|Newline|VSpace)\b/.test(spec)){while(i<lines.length&&lines[i]!=='\\end_inset')inset.raw.push(lines[i++]);i++;}
          else inset.kids=block('\\end_inset');
          depth--;out.push(inset);}
        else if(l.startsWith('\\begin_layout '))out.push({layout:l.slice(14).trim(),kids:block('\\end_layout')});
        else if(l==='\\begin_deeper')out.push({deeper:block('\\end_deeper')});
        else if(end==='\\end_inset'&&!out.some(x=>x.layout)&&/^status (open|collapsed|inlined)$/.test(l))continue;
        else{const k=l.indexOf('\\SpecialChar');if(k>0)out.push(l.slice(0,k),l.slice(k));else out.push(l);}
      }
      return out;
    }
    return block('\\end_body');
  }
  const val=(raw,k)=>{const l=raw.find(x=>x.startsWith(k+' '));return l?l.slice(k.length+1).replace(/^"|"$/g,'').replace(/\\(["\\])/g,'$1'):'';};
  function quote(code){const s=code.slice(0,1),open=code[1]==='l',dbl=code[2]==='d';
    const t={e:['“”','‘’'],g:['„“','‚‘'],f:['«»','‹›'],c:['«»','‹›'],s:['””','’’'],p:['„”','‚’'],a:['»«','›‹'],q:['""',"''"],r:['„“','’‘'],i:['»»','››'],h:['„”','’’'],j:['「」','『』'],k:['《》','〈〉'],b:['‘’','“”'],w:['«»','“”']}[s]||['""',"''"];
    return t[dbl?0:1][open?0:1];}
  function render(tree,md){
    const notes=[],esc=s=>md?s.replace(/[\\`*_\[\]<>$]/g,'\\$&'):s;
    let deleted=false;
    function inline(items){
      let s='';
      for(const n of items){
        if(typeof n==='string'){
          if(n.startsWith('\\change_')){deleted=n.startsWith('\\change_deleted');continue;}
          if(deleted)continue;
          if(n.startsWith('\\')){
            if(n==='\\backslash')s+=esc('\\');
            else if(n.startsWith('\\SpecialChar')){const c=n.slice(13).trim();
              const m={LyX:'LyX',TeX:'TeX',LaTeX:'LaTeX',LaTeX2e:'LaTeX2e','\\ldots{}':'…',ldots:'…','\\@.':'.',endofsentence:'.','\\menuseparator':' ▹ ',menuseparator:' ▹ ','\\nobreakdash-':'-',nobreakdash:'-','\\slash{}':'/',breakableslash:'/','\\-':'',softhyphen:''};
              s+=esc(c in m?m[c]:'');}
            else if(n.startsWith('\\twohyphens'))s+='--';
            else if(n.startsWith('\\threehyphens'))s+='---';
            continue;} // fonts, alignment and other settings
          s+=esc(n);
        }else if(n.inset){const x=inset(n);if(!deleted)s+=x;}
        else if(n.layout){const t=inline(n.kids).trim();if(t)s+=(s.trim()?' ':'')+t;}
      }
      return s;
    }
    function inset(n){
      const [kind,a='']=n.inset.split(' ');
      if(kind==='Formula'){const f=[n.inset.slice(8),...n.raw].join('\n').trim();return /^\$[\s\S]*\$$/.test(f)?f:'\n\n'+(f.startsWith('\\[')?'$$\n'+f.slice(2,-2).trim()+'\n$$':'$$\n'+f+'\n$$')+'\n\n';}
      if(kind==='Quotes')return quote(a);
      if(kind==='space')return ' ';
      if(kind==='Newline')return md?'  \n':'\n';
      if(kind==='VSpace'||kind==='Separator'||kind==='ERT'||kind==='Index'||kind==='Phantom'||kind==='Argument'||(kind==='Note'&&a!=='Greyedout'))return '';
      if(kind==='Graphics')return '['+(md?'Image\\':'Image')+': '+esc(val(n.raw.map(x=>x.trim()),'filename').split('/').pop())+(md?'\\]':']');
      if(kind==='External')return '';
      if(kind==='Info')return esc(val(n.raw,'arg'));
      if(kind==='CommandInset'){
        const c=val(n.raw,'LatexCommand'),name=val(n.raw,'name'),key=val(n.raw,'key');
        if(a==='citation')return md?'['+key.split(',').map(k=>'@'+k.trim()).join('; ')+']':'['+key+']';
        if(a==='ref')return esc('['+val(n.raw,'reference')+']');
        if(a==='href'){const t=val(n.raw,'target'),u=(val(n.raw,'type')||'')+t;return md?'['+esc(name||t)+']('+u.replace(/[()<>\s]/g,encodeURIComponent)+')':(name?name+' ('+u+')':u);}
        if(a==='bibitem')return esc('['+(val(n.raw,'label')||key)+'] ');
        if(a==='include'){const f=val(n.raw,'filename');return esc('[Included file: '+f+']');}
        if(a==='nomenclature')return '';
        if(a==='line')return md?'\n\n---\n\n':'\n';
        return '';
      }
      if(kind==='Tabular')return '\n\n'+table(n.kids)+'\n\n';
      if(kind==='listings'){const code=n.kids.filter(k=>k.layout).map(k=>plainText(k.kids)).join('\n');return md?'\n\n```\n'+code+'\n```\n\n':'\n\n'+code+'\n\n';}
      if(kind==='Foot'||kind==='Marginal'){const t=paragraphs(n.kids).join(' ').trim();notes.push(t);return md?'[^'+notes.length+']':' ['+notes.length+']';}
      if(kind==='Text')return paragraphs(n.kids).join('\n\n');
      if(kind==='Float'||kind==='Wrap')return '\n\n'+paragraphs(n.kids).join('\n\n')+'\n\n';
      const p=n.kids.filter(k=>k.layout);
      if(p.length>1)return '\n\n'+paragraphs(n.kids).join('\n\n')+'\n\n';
      return inline(n.kids).trim();
    }
    function plainText(items){const was=md;md=false;const e=items.map(n=>typeof n==='string'?(n==='\\backslash'?'\\':n.startsWith('\\')?'':n):n.inset&&/^Quotes/.test(n.inset)?'"':n.inset?inline(n.kids):'').join('');md=was;return e;}
    function table(kids){
      const rows=[];let row=null,cell=null;
      for(const k of kids){
        if(typeof k==='string'){if(k.startsWith('<row'))rows.push(row=[]);else if(k.startsWith('<cell')){cell={t:'',skip:/multicolumn="2"|multirow="4"/.test(k)};row&&row.push(cell);}}
        else if(k.inset&&cell)cell.t=paragraphs(k.kids).join(' ').replace(/\s*\n\s*/g,' ').trim();
      }
      if(!rows.length)return '';
      if(!md)return rows.map(r=>r.map(c=>c.t).join('\t')).join('\n');
      const w=Math.max(...rows.map(r=>r.length));
      const line=r=>'| '+Array.from({length:w},(_,j)=>(r[j]?.t||'').replace(/\|/g,'\\|')).join(' | ')+' |';
      return [line(rows[0]),'|'+' --- |'.repeat(w),...rows.slice(1).map(line)].join('\n');
    }
    function paragraphs(items,level=0){
      const out=[];let prevList=false,num=0,code=null;
      const flush=()=>{if(code){out.push(md?'```\n'+code.join('\n')+'\n```':code.join('\n'));code=null;}};
      for(const n of items){
        if(typeof n==='string'){if(n.startsWith('\\change_'))deleted=n.startsWith('\\change_deleted');continue;}
        if(n.deeper){flush();const sub=paragraphs(n.deeper,level+1);if(sub.length){if(prevList&&out.length)out[out.length-1]+='\n'+sub.join('\n');else out.push(...sub);}continue;}
        if(n.inset){flush();const t=inset(n).trim();if(t&&!deleted)out.push(t);prevList=false;continue;}
        const name=n.layout.replace(/\*$/,'');
        if(/^(LyX-Code|Code|Scrap|Chunk|Verbatim)$/.test(name)){(code||(code=[])).push(plainText(n.kids));prevList=false;continue;}
        flush();
        const frameTitle=/Frame$/.test(name)?n.kids.find(k=>k.inset==='Argument 4'):null;
        if(frameTitle)out.push((md?'### ':'')+paragraphs(frameTitle.kids).join(' '));
        let t=inline(n.kids).replace(/^[ \t]+|[ \t]+$/g,'').replace(/^\n+|\n+$/g,'');
        const isList=/^(Itemize|Enumerate|Description|Labeling)$/.test(name);
        if(name!=='Enumerate')num=0;
        if(!t)continue;
        if(HEAD[name])t=md?'#'.repeat(HEAD[name])+' '+t.replace(/\s*\n\s*/g,' '):t;
        else if(isList){
          const pad='  '.repeat(level),mark=name==='Enumerate'?(++num)+'. ':'- ';
          if(md&&(name==='Description'||name==='Labeling'))t=t.replace(/^(\S+)(?=\s|$)/,'**$1**');
          t=pad+mark+t.replace(/\n+/g,'\n'+pad+'  ');
          if(prevList&&out.length){out[out.length-1]+='\n'+t;continue;}
        }else{
          if(md)t=t.replace(/^([#+\-]|\d+[.)])(?=\s)/,'\\$1');
          if(md&&/^(Quote|Quotation|Verse)$/.test(name))t=t.replace(/^/gm,'> ');
        }
        prevList=isList;out.push(t);
      }
      flush();return out;
    }
    let s=paragraphs(tree).join('\n\n').replace(/\n{3,}/g,'\n\n');
    if(notes.length)s+='\n\n'+notes.map((t,j)=>(md?'[^'+(j+1)+']: ':'['+(j+1)+'] ')+t).join('\n');
    if(!s.trim())bad('This LyX document has no text to convert.');
    return s.trim()+'\n';
  }
  window.ConvertLyx=async function(file,ext,target){
    if(file.size>20*1024*1024)bad('This file is too large to convert here.');
    const tree=parse(await file.text());
    return new Blob([render(tree,target==='md')],{type:target==='md'?'text/markdown':'text/plain'});
  };
})();
