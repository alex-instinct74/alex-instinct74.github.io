// China's Unified Office Format (.uot text, .uos spreadsheets, .uop slides): the stored text
// or cell values, read on this device.
(function(){
  const bad=m=>{throw Error(m||'This is not a readable UOF document.');};
  const kids=(e,n)=>[...e.children].filter(c=>c.localName===n),kid=(e,n)=>kids(e,n)[0];
  const all=(e,n)=>[...e.getElementsByTagNameNS('*',n)];
  const attr=(e,n)=>{for(const a of e.attributes)if(a.localName===n)return a.value;return null;};
  const count=(e,n,d)=>{const v=Number(attr(e,n));return Number.isInteger(v)&&v>0?Math.min(v,100000):d;};
  function paragraph(p){
    let s='';
    const walk=e=>{
      for(const c of e.children){
        const n=c.localName;
        if(n==='文本串')s+=c.textContent;
        else if(n==='空格符')s+=' '.repeat(Math.min(count(c,'个数',1),1000));
        else if(n==='制表符')s+='\t';
        else if(n==='换行符')s+='\n';
        else if(!/属性$/.test(n)&&n!=='段落'&&n!=='域代码'&&n!=='删除内容')walk(c);
      }
    };
    walk(p);return s;
  }
  // paragraphs in order, with each table row on one tab-separated line
  function blocks(root){
    const out=[];
    const walk=e=>{
      for(const c of e.children){
        const n=c.localName;
        if(n==='段落')out.push(paragraph(c));
        else if(n==='行'&&kid(c,'单元格'))out.push(kids(c,'单元格').map(cell=>all(cell,'段落').map(paragraph).join(' ')).join('\t'));
        else if(!/属性$/.test(n))walk(c);
      }
    };
    walk(root);return out;
  }
  const text=s=>new Blob([s.replace(/\n{3,}/g,'\n\n').trim()+'\n'],{type:'text/plain'});
  function words(root){
    const body=all(root,'主体').find(e=>e.parentElement.localName==='文字处理');
    if(!body)bad('This file has no text document inside.');
    const out=blocks(body).join('\n');if(!out.trim())bad('This document has no text.');
    return text(out);
  }
  function slides(root){
    const list=all(root,'幻灯片').filter(e=>e.parentElement.localName==='幻灯片集');
    if(!list.length)bad('This file has no slides inside.');
    const shapes=new Map(all(root,'图形').map(e=>[attr(e,'标识符'),e]));
    return text(list.map((slide,i)=>{
      const lines=[];
      const add=(id,seen)=>{
        const shape=shapes.get(id);if(!shape||seen.has(id))return;seen.add(id);
        for(const c of shape.children)if(/^文本/.test(c.localName))lines.push(...blocks(c).filter(l=>l.trim()));
        // grouped shapes list their members
        String(attr(shape,'组合列表')||'').split(/\s+/).filter(Boolean).forEach(x=>add(x,seen));
      };
      const seen=new Set();kids(slide,'锚点').forEach(a=>add(attr(a,'图形引用'),seen));
      return 'Slide '+(i+1)+'\n'+lines.join('\n');
    }).join('\n\n'));
  }
  function sheets(root){
    const q=v=>{let s=String(v);if(/^[=+\-@\t\r]/.test(s)&&!/^-?\d+(\.\d+)?$/.test(s))s="'"+s;return /[",\n\r]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s;};
    const out=[];let cells=0;
    for(const sheet of all(root,'工作表')){
      const content=kid(sheet,'工作表内容'),rows=[];let y=0,width=0;
      for(const row of content?kids(content,'行'):[]){
        const at=Number(attr(row,'行号'));if(at>y)y=at-1;
        const values=[];let x=0;
        for(const cell of kids(row,'单元格')){
          const col=Number(attr(cell,'列号'));if(col>x)x=col-1;
          const data=kid(cell,'数据');
          if(data){
            const shown=kids(data,'句').map(paragraphRun).join(''),stored=attr(data,'数据数值');
            const v=attr(data,'数据类型')==='number'&&stored!==null&&stored!==''?stored:shown||stored||'';
            if(v!==''){if(x>16383)bad('This sheet is too wide to read here.');values[x]=v;}
          }
          x+=1+count(cell,'跨度',0);
        }
        if(values.length){if(y>200000)bad('This sheet is too long to read here.');rows[y]=values;width=Math.max(width,values.length);cells+=width;if(cells>3e6)bad('This spreadsheet is too large to read here.');}
        y+=1;
      }
      const lines=Array.from({length:rows.length},(u,i)=>Array.from({length:width},(w,j)=>q(rows[i]?.[j]??'')).join(','));
      if(lines.length)out.push({name:attr(sheet,'名称')||'Sheet'+(out.length+1),csv:'\uFEFF'+lines.join('\r\n')+'\r\n'});
    }
    if(!out.length)bad('This spreadsheet has no cell values.');
    const blob=s=>new Blob([s],{type:'text/csv'});
    if(out.length===1)return blob(out[0].csv);
    const used=new Set();
    return {multi:out.map((s,i)=>{let name=s.name.replace(/[\\/:*?"<>|\x00-\x1f]/g,'_').slice(0,60)||'Sheet';if(used.has(name.toLowerCase()))name+=' '+(i+1);used.add(name.toLowerCase());return {name:name+'.csv',blob:blob(s.csv)};})};
  }
  function paragraphRun(run){return paragraph({children:[run]});}
  window.ConvertUof=async function(file){
    if(file.size>30*1024*1024)bad('This file is too large to read here.');
    const src=(await file.text()).replace(/^\uFEFF/,'');
    if(src.startsWith('PK'))bad('This is the newer zipped UOF 2.0 layout, which is not supported yet.');
    const d=new DOMParser().parseFromString(src,'application/xml'),root=d.documentElement;
    if(d.getElementsByTagName('parsererror').length||root.localName!=='UOF')bad();
    const ext=file.name.split('.').pop().toLowerCase();
    return ext==='uos'?sheets(root):ext==='uop'?slides(root):words(root);
  };
})();
