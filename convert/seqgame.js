// Chess games (.pgn) and DNA/protein sequences (.fasta, .fa, .fna, .faa, .fastq, .fq), read on this device
(function(){
  const LIMIT=40*1024*1024;
  const bad=m=>{throw Error(m);};
  const out=(s,type)=>new Blob([s],{type});
  const cell=v=>{let s=String(v??'');if(/^[=+\-@\t\r]/.test(s)&&!/^-?\d+(\.\d+)?$/.test(s))s="'"+s;return /[",\r\n]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s;};
  const csv=rows=>out(rows.map(r=>r.map(cell).join(',')).join('\r\n')+'\r\n','text/csv');
  const json=o=>out(JSON.stringify(o,null,1),'application/json');
  async function text(file){
    if(file.size>LIMIT)bad('This file is too large to read here.');
    const b=new Uint8Array(await file.arrayBuffer());
    if(b[0]===31&&b[1]===139)bad('This file is gzip-compressed. Unpack it first.');
    if(b.subarray(0,65536).includes(0))bad('This is not a text file.');
    let s;try{s=new TextDecoder('utf-8',{fatal:true}).decode(b);}catch(e){s=new TextDecoder('windows-1252').decode(b);}
    return s.replace(/^\uFEFF/,'');
  }
  function pgn(s){
    const games=[];let g=null,depth=0,i=0,lineStart=true;
    const n=s.length;
    const start=()=>{g={tags:{},moves:[],comments:0,result:'',body:false};games.push(g);depth=0;};
    const tag=/\[\s*([A-Za-z0-9_]+)\s+"((?:\\.|[^"\\\r\n])*)"\s*\]/y;
    const word=/[^\s{}();\[\]]+/y;
    while(i<n){
      const c=s[i];
      if(c==='\n'){lineStart=true;i++;continue;}
      if(c==='%'&&lineStart){const e=s.indexOf('\n',i);i=e<0?n:e;continue;}
      lineStart=false;
      if(/\s/.test(c)){i++;continue;}
      if(c==='{'){const e=s.indexOf('}',i+1);if(e<0)bad('This PGN is cut off inside a comment.');if(g)g.comments++;i=e+1;continue;}
      if(c===';'){const e=s.indexOf('\n',i);i=e<0?n:e;if(g)g.comments++;continue;}
      if(c==='('){depth++;i++;continue;}
      if(c===')'){if(depth)depth--;i++;continue;}
      if(c==='['&&!depth){tag.lastIndex=i;const m=tag.exec(s);if(m){if(!g||g.body)start();g.tags[m[1]]=m[2].replace(/\\(["\\])/g,'$1');i=tag.lastIndex;continue;}}
      word.lastIndex=i;const m=word.exec(s);
      if(!m){i++;continue;}
      i=word.lastIndex;let w=m[0];
      if(depth)continue;
      if(!g||g.result)start();
      if(/^(1-0|0-1|1\/2-1\/2|\*)$/.test(w)){g.result=w;g.body=true;continue;}
      w=w.replace(/^\d+\.*/,'').replace(/^\.+/,'');
      if(!w||/^\$\d+$/.test(w)||/^[!?]+$/.test(w)||w==='e.p.')continue;
      w=w.replace(/\$\d+$/,'').replace(/[!?]+$/,'').replace(/^0-0-0/,'O-O-O').replace(/^0-0/,'O-O');
      // standard algebraic moves, plus drops (crazyhouse) and coordinate moves; anything else is not a game
      if(!/^([KQRBNP]?[a-h]?[1-8]?[x-]?[a-h][1-8](=?[QRBNKqrbnk])?|O-O(-O)?|[PNBRQK]?@[a-h][1-8]|--|Z0|0000)[+#]*$/.test(w))bad('This does not look like a chess game file (unreadable move "'+w.slice(0,20)+'").');
      g.moves.push(w);g.body=true;
    }
    const real=games.filter(x=>x.moves.length||Object.keys(x.tags).length);
    if(!real.length)bad('No chess games were found in this file.');
    return real.map(x=>({tags:x.tags,result:x.result||x.tags.Result||'',plies:x.moves.length,comments:x.comments,moves:x.moves}));
  }
  function fasta(s){
    const recs=[];let r=null;
    for(let line of s.split(/\r\n|\r|\n/)){
      if(line[0]==='>'){const h=line.slice(1).trim(),m=h.match(/^(\S*)\s*(.*)$/);r={id:m[1],description:m[2],parts:[]};recs.push(r);continue;}
      line=line.replace(/\s+/g,'');
      if(!line||(!r&&line[0]===';')||(r&&line[0]===';'))continue;
      if(!r)bad('This is not FASTA: it has no ">" header before the sequence.');
      if(!/^[A-Za-z*.\-]+$/.test(line))bad('This is not FASTA: a sequence line has unexpected characters.');
      r.parts.push(line);
    }
    if(!recs.length)bad('No sequences were found in this file.');
    return recs.map(x=>{const q=x.parts.join('');return {id:x.id,description:x.description,length:q.length,sequence:q};});
  }
  function fastq(s){
    const L=s.split(/\r\n|\n/),recs=[];let i=0;
    const cut=()=>bad('This FASTQ file is damaged or cut off near line '+(i+1)+'.');
    while(i<L.length){
      if(L[i]===''){if(L.slice(i).some(x=>x!==''))cut();break;}
      if(L[i][0]!=='@')cut();
      const h=L[i].slice(1).trim(),m=h.match(/^(\S*)\s*(.*)$/);i++;
      let seq='';while(i<L.length&&L[i][0]!=='+'){if(!/^[A-Za-z*.\-]*$/.test(L[i]))cut();seq+=L[i++];}
      if(i>=L.length)cut();
      const again=L[i].slice(1).trim();if(again&&again!==h)cut();i++;
      let q='';do{if(i>=L.length||!/^[!-~]*$/.test(L[i]))cut();q+=L[i++];}while(q.length<seq.length);
      if(q.length!==seq.length)cut();
      recs.push({id:m[1],description:m[2],length:seq.length,sequence:seq,quality:q});
    }
    if(!recs.length)bad('No reads were found in this file.');
    return recs;
  }
  window.ConvertSeq=async function(file,ext,target){
    const s=await text(file);
    if(ext==='pgn'){
      const games=pgn(s);
      if(target==='json')return json({games});
      const main=['Event','Site','Date','Round','White','Black','Result','WhiteElo','BlackElo','ECO','Opening','TimeControl','Termination','Variant','FEN'];
      const have=main.filter(k=>k==='Result'||games.some(g=>k in g.tags));
      const more=[...new Set(games.flatMap(g=>Object.keys(g.tags)))].filter(k=>!main.includes(k));
      const cols=[...have,...more];
      return csv([[...cols,'Plies','Moves'],...games.map(g=>[...cols.map(k=>k==='Result'?g.result:g.tags[k]),g.plies,g.moves.map((m,i)=>i%2?m:(i/2+1)+'. '+m).join(' ')])]);
    }
    const q=ext==='fastq'||ext==='fq';
    const recs=q?fastq(s):fasta(s);
    if(target==='json')return json({records:recs});
    if(target==='fasta')return out(recs.map(r=>'>'+[r.id,r.description].filter(Boolean).join(' ')+'\n'+(r.sequence.match(/.{1,70}/g)||[]).join('\n')+'\n').join(''),'text/plain');
    const cols=q?['id','description','length','sequence','quality']:['id','description','length','sequence'];
    return csv([cols,...recs.map(r=>cols.map(c=>r[c]))]);
  };
})();
