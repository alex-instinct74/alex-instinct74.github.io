// Terminology bases (.tbx) and Fluent translation files (.ftl) to CSV, Excel or JSON, on device
(function(){
  const fail=m=>{throw Error(m);};
  const clean=s=>s.replace(/\s+/g,' ').trim();
  function tbx(text){
    const d=new DOMParser().parseFromString(text,'application/xml');
    if(d.getElementsByTagName('parsererror').length)fail('This TBX file is damaged: its XML does not read.');
    if(!/^(tbx|martif)$/i.test(d.documentElement.localName))fail('This is not a TBX terminology file.');
    const ENTRY=['termEntry','conceptEntry'],LANG=['langSet','langSec'],TERM=['tig','ntig','termSec'];
    const kids=(e,names)=>Array.from(e.children).filter(c=>names.includes(c.localName));
    // notes that belong to one level only: never look down into the next level
    function notes(e,bag){
      for(const c of e.children){
        if([...LANG,...TERM,'term','transacGrp','transac'].includes(c.localName))continue;
        const key=c.getAttribute('type')||(c.localName==='descrip'?'definition':c.localName);
        if(['descripGrp','adminGrp','termNoteGrp','termGrp','xref','ref'].includes(c.localName))notes(c,bag);
        else{const v=clean(c.textContent);if(v)(bag[key]=bag[key]||[]).push(v);}
      }
      return bag;
    }
    const rows=[],join=a=>a?[...new Set(a)].join(' | '):'';
    let n=0;
    for(const entry of d.getElementsByTagName('*')){
      if(!ENTRY.includes(entry.localName))continue;
      const id=entry.getAttribute('id')||String(n+1);n++;const top=notes(entry,{});
      for(const set of kids(entry,LANG)){
        const lang=set.getAttribute('xml:lang')||set.getAttribute('lang')||'',mid=notes(set,{});
        for(const t of kids(set,TERM)){
          const holder=t.localName==='ntig'?kids(t,['termGrp'])[0]||t:t;
          const own=notes(t,{}),pick=k=>join(own[k]||mid[k]||top[k]);
          for(const term of kids(holder,['term']))rows.push({concept_id:id,language:lang,term:clean(term.textContent),part_of_speech:pick('partOfSpeech'),status:pick('administrativeStatus'),term_type:pick('termType'),definition:pick('definition'),subject_field:pick('subjectField'),context:pick('context'),note:pick('note')});
          if(rows.length>200000)fail('This term base is too large to convert here.');
        }
      }
    }
    if(!rows.length)fail('No terms were found in this file.');
    return rows;
  }
  // how many { are still open, not counting braces inside quoted text within a placeable
  function depthAfter(line,depth){
    let quoted=false;
    for(let i=0;i<line.length;i++){
      const c=line[i];
      if(quoted){if(c==='\\')i++;else if(c==='"')quoted=false;}
      else if(c==='{')depth++;else if(c==='}')depth=Math.max(0,depth-1);else if(c==='"'&&depth)quoted=true;
    }
    return depth;
  }
  function ftl(text){
    const lines=text.split(/\r\n|\n/),rows=[];let comment=[],message=null,part=null,depth=0,bad=0;
    const finish=()=>{
      if(!part)return;
      const [first,...rest]=part.lines;
      // the shared indent of the following lines is layout, not part of the text
      const widths=rest.filter(l=>l.trim()).map(l=>/^ */.exec(l)[0].length),cut=widths.length?Math.min(...widths):0;
      const value=[first.replace(/^ +/,''),...rest.map(l=>l.slice(cut))].join('\n').replace(/^(?:[ ]*\n)+/,'').replace(/[ \n]+$/,'');
      if(value!=='')rows.push({id:part.id,attribute:part.attribute,value,comment:part.comment});
      part=null;
    };
    for(const line of lines){
      let m;
      if(depth&&part){part.lines.push(line);depth=depthAfter(line,depth);continue;}
      if((m=/^(-?[A-Za-z][\w-]*) *=(.*)$/.exec(line))){finish();message=m[1];part={id:message,attribute:'',lines:[m[2]],comment:comment.join('\n')};comment=[];depth=depthAfter(m[2],0);}
      else if(message&&(m=/^ +\.([A-Za-z][\w-]*) *=(.*)$/.exec(line))){const note=part&&!part.attribute?part.comment:'';finish();part={id:message,attribute:m[1],lines:[m[2]],comment:''};depth=depthAfter(m[2],0);if(note&&!rows.some(r=>r.id===message))part.comment=note;}
      else if(line.startsWith('#')){finish();message=null;if(/^#( |$)/.test(line))comment.push(line.slice(2));else comment=[];}
      else if(!line.trim()){if(part)part.lines.push('');else comment=[];}
      else if(part&&/^[ {]/.test(line)){part.lines.push(line);depth=depthAfter(line,0);}
      else{finish();message=null;comment=[];bad++;}
    }
    if(depth&&part)fail('A { is never closed in the message "'+part.id+'", so the file cannot be read reliably.');
    finish();
    if(!rows.length)fail('No messages were found, so this does not look like a Fluent translation file.');
    if(bad>rows.length)fail('Most of this file is not Fluent syntax.');
    
    return rows;
  }
  window.ConvertTranslation=async function(file,ext,target){
    if(file.size>40*1024*1024)fail('This file is too large to convert here.');
    const bytes=new Uint8Array(await file.arrayBuffer());
    const code=bytes[0]===0xff&&bytes[1]===0xfe?'utf-16le':bytes[0]===0xfe&&bytes[1]===0xff?'utf-16be':'utf-8';
    let text=new TextDecoder(code).decode(bytes);
    const rows=ext==='tbx'?tbx(text):ftl(text);
    if(target==='json')return new Blob([JSON.stringify(rows,null,2)+'\n'],{type:'application/json'});
    const head=Object.keys(rows[0]),table=[head,...rows.map(r=>head.map(k=>r[k]))];
    if(target==='csv'){
      const cell=v=>{if(/^[=+\-@]/.test(v))v="'"+v;return /[",\r\n]/.test(v)?'"'+v.replace(/"/g,'""')+'"':v;};
      return new Blob(['\ufeff'+table.map(r=>r.map(cell).join(',')+'\r\n').join('')],{type:'text/csv'});
    }
    if(table.some(r=>r.some(v=>v.length>32767)))fail('A value is too long for an Excel cell. Choose CSV instead.');
    const X=window.XLSX,book=X.utils.book_new();X.utils.book_append_sheet(book,X.utils.aoa_to_sheet(table),ext==='tbx'?'Terms':'Messages');
    return new Blob([X.write(book,{type:'array',bookType:'xlsx',compression:true})],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});
  };
})();
