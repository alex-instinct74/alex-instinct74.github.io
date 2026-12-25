// R Markdown (.rmd) and Quarto (.qmd) to Jupyter notebook, Markdown or a code script, on device
(function(){
  const fail=m=>{throw Error(m);};
  function parse(text){
    const lines=text.replace(/^\uFEFF/,'').split(/\r?\n/);
    const parts=[];let md=[],i=0,front='';
    if(lines[0]&&lines[0].trim()==='---'){
      for(let j=1;j<lines.length;j++)if(/^(---|\.\.\.)\s*$/.test(lines[j])){front=lines.slice(0,j+1).join('\n');i=j+1;break;}
    }
    const flush=()=>{while(md.length&&!md[0].trim())md.shift();while(md.length&&!md[md.length-1].trim())md.pop();if(md.length)parts.push({type:'md',text:md.join('\n')});md=[];};
    for(;i<lines.length;i++){
      const m=/^([ \t]*)(`{3,}|~{3,})[ \t]*(.*)$/.exec(lines[i]);
      if(!m||(m[2][0]==='`'&&m[3].includes('`'))){md.push(lines[i]);continue;}
      const [,indent,fence,info]=m;
      const chunk=fence[0]==='`'&&/^\{([A-Za-z][\w]*)((?:[ \t,].*)?)\}[ \t]*$/.exec(info);
      const close=new RegExp('^[ \\t]*'+fence[0]+'{'+fence.length+',}[ \\t]*$');
      let j=i+1;while(j<lines.length&&!close.test(lines[j]))j++;
      if(!chunk){md.push(...lines.slice(i,Math.min(j+1,lines.length)));i=j;continue;}
      if(j>=lines.length)fail('The code chunk on line '+(i+1)+' is never closed. The file may be cut off.');
      flush();
      const code=lines.slice(i+1,j).map(l=>l.startsWith(indent)?l.slice(indent.length):l.replace(/^[ \t]+/,''));
      const options=chunk[2].replace(/^[ \t,]+/,'').trim();
      let label=/^([^=,]+?)\s*(,|$)/.exec(options);label=label?label[1].trim():'';
      const piped=code.find(l=>/^#\|\s*label\s*:/.test(l));if(piped)label=piped.replace(/^#\|\s*label\s*:\s*/,'').trim();
      const off=/(^|,)\s*eval\s*=\s*(FALSE|F)\b/.test(options)||code.some(l=>/^(#|\/\/|--)\|\s*eval\s*:\s*false\s*$/i.test(l));
      parts.push({type:'code',lang:chunk[1].toLowerCase(),options,label,off,text:code.join('\n')});
      i=j;
    }
    flush();
    return {front,parts};
  }
  const source=s=>s.match(/[^\n]*\n|[^\n]+$/g)||[];
  window.ConvertRmd=async function(file,ext,target){
    if(file.size>20*1024*1024)fail('This file is too large to convert here.');
    const text=await file.text();
    if(text.indexOf('\u0000')>=0)fail('This is not a text document.');
    const doc=parse(text);
    if(!doc.front&&!doc.parts.length)fail('This file is empty.');
    const code=doc.parts.filter(p=>p.type==='code');
    if(target==='md'){
      const out=[];if(doc.front)out.push(doc.front);
      for(const p of doc.parts){if(p.type==='md'){out.push(p.text);continue;}const f=p.text.includes('```')?'````':'```';out.push(f+p.lang+'\n'+(p.text?p.text+'\n':'')+f);}
      return new Blob([out.join('\n\n')+'\n'],{type:'text/markdown'});
    }
    if(target==='r'||target==='py'){
      const want=target==='r'?'r':'python',mine=code.filter(p=>p.lang===want);
      if(!mine.length)fail('This file has no '+(target==='r'?'R':'Python')+' code chunks.');
      return new Blob([mine.map((p,n)=>'# ---- '+(p.label||'chunk '+(n+1))+' ----\n'+(p.off?p.text.split('\n').map(l=>'# '+l).join('\n'):p.text)+'\n').join('\n')],{type:'text/plain'});
    }
    const count=l=>code.filter(p=>p.lang===l).length;
    let main=ext==='rmd'?'r':'python';
    for(const l of ['r','python','julia'])if(count(l)>count(main))main=l;
    const kernels={r:{name:'ir',display_name:'R',language:'R'},python:{name:'python3',display_name:'Python 3',language:'python'},julia:{name:'julia',display_name:'Julia',language:'julia'}};
    const cells=[];
    const add=c=>{c.id='cell-'+(cells.length+1);cells.push(c);};
    const prose=s=>add({cell_type:'markdown',metadata:{},source:source(s)});
    if(doc.front)add({cell_type:'raw',metadata:{},source:source(doc.front)});
    for(const p of doc.parts){
      if(p.type==='md'){prose(p.text);continue;}
      let magic='';
      if(p.lang!==main){
        if(main==='python'&&(p.lang==='bash'||p.lang==='sh'))magic='%%bash\n';
        else if(main==='python'&&p.lang==='r')magic='%%R\n';
        else{prose('```'+p.lang+'\n'+p.text+'\n```');continue;}
      }
      add({cell_type:'code',metadata:p.options?{chunk_options:p.options}:{},execution_count:null,outputs:[],source:source(magic+p.text)});
    }
    const k=kernels[main];
    return new Blob([JSON.stringify({cells,metadata:{kernelspec:{name:k.name,display_name:k.display_name,language:k.language},language_info:{name:k.language}},nbformat:4,nbformat_minor:5},null,1)+'\n'],{type:'application/x-ipynb+json'});
  };
})();
