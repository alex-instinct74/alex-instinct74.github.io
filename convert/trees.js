// Phylogenetic trees (.nwk .newick .tree) and NEXUS files (.nex .nexus), on device
(function(){
  const fail=m=>{throw Error(m);};
  const cell=v=>{v=String(v===undefined||v===null?'':v);return /[",\r\n]/.test(v)?'"'+v.replace(/"/g,'""')+'"':v;};
  const blob=(s,t)=>new Blob([s],{type:t||'text/plain'});
  // split NEXUS/Newick text into tokens; comments in [] are dropped, quoted names are kept whole
  function tokens(s){
    const out=[];let i=0;const n=s.length;
    while(i<n){
      const c=s[i];
      if(c==='['){let d=1;i++;while(i<n&&d){if(s[i]==='[')d++;else if(s[i]===']')d--;i++;}if(d)fail('This file has an unclosed comment.');continue;}
      if(c==="'"||c==='"'){let v='';i++;for(;;){if(i>=n)fail('This file has an unclosed quoted name.');if(s[i]===c){if(s[i+1]===c){v+=c;i+=2;continue;}i++;break;}v+=s[i++];}out.push({t:v,q:true});continue;}
      if(c==='\n'){out.push({nl:true});i++;continue;}
      if(/\s/.test(c)){i++;continue;}
      if('(),:;={}'.includes(c)){out.push({p:c});i++;continue;}
      let j=i+1;while(j<n&&!/[\s\[\](),:;='"{}]/.test(s[j]))j++;
      out.push({t:s.slice(i,j)});i=j;
      if(out.length>5e6)fail('This file is too large to convert here.');
    }
    return out;
  }
  function newick(tk,translate){
    let i=0,count=0;const next=()=>tk[i];
    const root={name:'',children:[]};let node=root;const stack=[];
    for(;i<tk.length;i++){
      const k=next();
      if(k.p==='('){const c={name:'',children:[]};node.children.push(c);stack.push(node);node=c;if(stack.length>5000)fail('This tree is nested too deeply.');}
      else if(k.p===','){if(!stack.length)fail('This tree is damaged (unbalanced brackets).');const c={name:'',children:[]};stack[stack.length-1].children.push(c);node=c;}
      else if(k.p===')'){if(!stack.length)fail('This tree is damaged (unbalanced brackets).');node=stack.pop();}
      else if(k.p===':'){const v=tk[++i];const x=v&&Number(v.t);if(!v||!Number.isFinite(x))fail('This tree has a bad branch length.');node.length=x;}
      else if(k.t!==undefined){if(node.name)fail('This tree is damaged (two names on one node).');node.name=translate&&!node.children.length&&translate.has(k.t)?translate.get(k.t):k.t;}
      else fail('This tree is damaged.');
      if(++count>2e6)fail('This tree is too large to convert here.');
    }
    if(stack.length)fail('This tree is cut off or has unbalanced brackets.');
    return root;
  }
  function splitAt(tk,mark){const out=[];let cur=[];for(const k of tk){if(k.p===mark){out.push(cur);cur=[];}else cur.push(k);}if(cur.length)out.push(cur);return out;}
  const quote=s=>/[\s\[\](),:;='"{}]/.test(s)?"'"+s.replace(/'/g,"''")+"'":s;
  function write(root){
    // iterative so very deep trees do not overflow
    let out='';const stack=[[root,0]];
    while(stack.length){
      const top=stack[stack.length-1],[n,i]=top;
      if(n.children.length&&i<n.children.length){out+=i?',':'(';top[1]++;stack.push([n.children[i],0]);continue;}
      out+=(n.children.length?')':'')+quote(n.name)+(n.length!==undefined?':'+n.length:'');stack.pop();
    }
    return out+';';
  }
  function treeOutput(trees,target){
    if(!trees.length)fail('No trees were found in this file.');
    if(target==='nwk')return blob(trees.map(t=>write(t.root)).join('\n')+'\n');
    if(target==='json')return blob(JSON.stringify({trees:trees.map(t=>({name:t.name,root:t.root}))}),'application/json');
    let s='tree,node,parent,name,branch_length,is_leaf\n';
    for(const t of trees){let id=0;const stack=[[t.root,'']];while(stack.length){const [n,parent]=stack.pop();const mine=++id;s+=[t.name,mine,parent,n.name,n.length,n.children.length?'no':'yes'].map(cell).join(',')+'\n';for(let i=n.children.length-1;i>=0;i--)stack.push([n.children[i],mine]);}}
    return blob(s,'text/csv');
  }
  function plainTrees(text){
    // wrapped files may break a label across two lines
    const parts=splitAt(tokens(text.replace(/\r?\n/g,'')).filter(k=>!k.nl),';').filter(p=>p.length).map(p=>p.length>1&&/^\d+$/.test(p[0].t||'')&&p[1].p==='('?p.slice(1):p);
    if(!parts.length||!parts.every(p=>p[0].p==='('||p[0].t!==undefined))fail('This is not a Newick tree file.');
    if(!/;/.test(text))fail('This tree is cut off (no closing semicolon).');
    if(!parts.some(p=>p[0].p==='('))fail('This is not a Newick tree file.');
    return parts.map((p,i)=>({name:'tree_'+(i+1),root:newick(p)}));
  }
  function nexus(text){
    if(!/^\uFEFF?\s*#NEXUS/i.test(text))fail('This is not a NEXUS file.');
    const tk=tokens(text.replace(/^\uFEFF?\s*#NEXUS/i,''));
    let block='',command=[],nchar=0,interleave=false,match='',continuous=false,done=false,skipped=0;const sequences=new Map(),shown=new Map(),trees=[];let translate=null,order=[];
    const word=k=>k&&k.t!==undefined?k.t.toUpperCase():'';
    for(const k of tk){
      if(k.p!==';'){command.push(k);continue;}
      const c=command.filter(x=>!x.nl),head=word(c[0]);
      if(head==='BEGIN'){block=word(c[1]);translate=null;}
      else if(head==='END'||head==='ENDBLOCK')block='';
      else if(done&&(block==='DATA'||block==='CHARACTERS')){if(head==='MATRIX')skipped++;}
      else if((block==='DATA'||block==='CHARACTERS'||block==='TAXA')&&head==='DIMENSIONS'){for(let i=1;i<c.length-2;i++)if(word(c[i])==='NCHAR'&&c[i+1].p==='=')nchar=Number(c[i+2].t);}
      else if((block==='DATA'||block==='CHARACTERS')&&head==='FORMAT'){for(let i=1;i<c.length;i++){if(word(c[i])==='DATATYPE'&&c[i+1]&&c[i+1].p==='=')continuous=word(c[i+2])==='CONTINUOUS';if(word(c[i])==='INTERLEAVE')interleave=!(c[i+1]&&c[i+1].p==='='&&word(c[i+2])==='NO');if(word(c[i])==='MATCHCHAR'&&c[i+1]&&c[i+1].p==='=')match=c[i+2].t;}}
      else if((block==='DATA'||block==='CHARACTERS')&&head==='MATRIX'){
        const start=command.findIndex(x=>word(x)==='MATRIX')+1;let name=null,row=false,group=null;
        for(let i=start;i<command.length;i++){
          const x=command[i];
          if(x.nl){if(interleave&&!group){if(name!==null)name=null;}continue;}
          if(name===null){if(x.t===undefined)fail('This NEXUS matrix is damaged.');name=x.q?x.t:x.t.replace(/_/g,' ');if(!sequences.has(name)){sequences.set(name,[]);order.push(name);shown.set(name,x.t);}continue;}
          const seq=sequences.get(name);
          if(x.p==='('||x.p==='{'){group=x.p;continue;}
          if(x.p===')'||x.p==='}'){seq.push(group==='('?'('+row+')':'{'+row+'}');group=null;row=false;if(!interleave&&nchar&&seq.length>=nchar)name=null;continue;}
          if(group){if(x.t!==undefined)row=(row||'')+x.t;continue;}
          if(x.t===undefined)continue;
          if(continuous)seq.push(x.t);else for(const ch of x.t){seq.push(ch);}
          if(!interleave&&nchar&&seq.length>=nchar)name=null;
        }
        done=true;
        if(match){const first=sequences.get(order[0]);for(const n of order.slice(1)){const s=sequences.get(n);for(let i=0;i<s.length;i++)if(s[i]===match)s[i]=first[i];}}
        if(nchar)for(const n of order)if(sequences.get(n).length!==nchar)fail('This NEXUS matrix is damaged: a row does not have '+nchar+' characters.');
      }
      else if(block==='TREES'&&head==='TRANSLATE'){translate=new Map();for(const pair of splitAt(c.slice(1),','))if(pair.length>=2)translate.set(pair[0].t,pair[1].t);}
      else if(block==='TREES'&&(head==='TREE'||head==='UTREE')){
        const eq=c.findIndex(x=>x.p==='=');if(eq<0)fail('This NEXUS tree is damaged.');
        const named=c.slice(1,eq).find(x=>x.t!==undefined&&x.t!=='*');
        trees.push({name:named?named.t:'tree_'+(trees.length+1),root:newick(c.slice(eq+1),translate)});
      }
      command=[];
    }
    if(command.some(x=>!x.nl))fail('This NEXUS file is cut off.');
    return {sequences:order.map(n=>({name:shown.get(n),sequence:sequences.get(n).join(continuous?' ':'')})),trees,continuous,skippedMatrices:skipped};
  }
  window.ConvertTrees=async function(file,ext,target){
    if(file.size>64*1024*1024)fail('This file is too large to convert here.');
    const text=await file.text();
    if(ext!=='nex'&&ext!=='nexus')return treeOutput(plainTrees(text),target);
    const doc=nexus(text);
    if(target==='nwk'){if(!doc.trees.length)fail('This NEXUS file has no trees. Try FASTA or CSV.');return treeOutput(doc.trees,'nwk');}
    if(target==='json')return blob(JSON.stringify({sequences:doc.sequences,trees:doc.trees,skippedMatrices:doc.skippedMatrices}),'application/json');
    if(!doc.sequences.length)fail('This NEXUS file has no character matrix. Try Newick or JSON.');
    if(target==='fasta'&&doc.continuous)fail('This matrix holds continuous measurements, not sequences. Use CSV.');
    if(target==='fasta')return blob(doc.sequences.map(x=>'>'+x.name+'\n'+x.sequence.replace(/.{1,70}/g,'$&\n')).join(''));
    return blob('name,length,sequence\n'+doc.sequences.map(x=>[x.name,x.sequence.length,x.sequence].map(cell).join(',')+'\n').join(''),'text/csv');
  };
})();
