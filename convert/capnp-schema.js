// Cap'n Proto schemas (.capnp) to JSON or CSV
(function(){
  const bad=m=>{throw Error(m);};
  function tokenize(src){
    const out=[];let i=0,line=1;const n=src.length;
    const re=/0x"[0-9a-fA-F\s]*"|[A-Za-z_][A-Za-z0-9_]*|-?0[xX][0-9a-fA-F]+|-?\d+(\.\d*)?([eE][+-]?\d+)?|->|[{}()\[\];:=@$.,*+\-\/<>!]/y;
    while(i<n){
      const c=src[i];
      if(c==='\n'){line++;i++;continue;}
      if(/[\s\uFEFF]/.test(c)){i++;continue;}
      if(c==='#'){while(i<n&&src[i]!=='\n')i++;continue;}
      // text blocks: each line starting with a backtick is part of one string
      if(c==='`'){let j=i;while(j<n&&src[j]!=='\n')j++;out.push(src.slice(i,j).replace(/\r$/,''));i=j;continue;}
      if(c==='"'||c==="'"){
        let j=i+1;while(j<n&&src[j]!==c&&src[j]!=='\n')j+=src[j]==='\\'?2:1;
        if(src[j]!==c)bad('Unclosed string on line '+line+'.');
        out.push(src.slice(i,j+1));i=j+1;continue;
      }
      re.lastIndex=i;const m=re.exec(src);
      if(!m)bad('Unexpected character on line '+line+'. This does not look like a Cap\'n Proto schema.');
      if(m[0]!=='!')out.push(m[0]);i+=m[0].length;
      if(out.length>2e6)bad('This schema is too large to convert here.');
    }
    return out;
  }
  // every declaration is a run of tokens ending in ";" or in a { } body
  function statements(tokens){
    let i=0;
    function block(depth){
      if(depth>60)bad('This schema is nested too deeply to convert.');
      const list=[];let head=[],parens=0;
      while(i<tokens.length){
        const t=tokens[i++];
        if(t==='('||t==='[')parens++;else if(t===')'||t===']')parens--;
        if(!parens&&t===';'){if(head.length)list.push({head,body:null});head=[];}
        else if(!parens&&t==='{'){list.push({head,body:block(depth+1)});head=[];}
        else if(!parens&&t==='}'){if(!depth||head.length)bad('The braces or semicolons in this schema do not match up.');return list;}
        else head.push(t);
      }
      if(depth||head.length||parens)bad('This schema ends in the middle of a declaration.');
      return list;
    }
    return block(0);
  }
  // put the spacing back without touching what is inside strings
  const join=t=>t.reduce((s,x,i)=>{const p=t[i-1];return s+(i&&![')',']',',',':','.','('].includes(x)&&!['.','(','[','$','-'].includes(p)?' ':'')+x;},'');
  function find(t,want,from){
    let d=0;
    for(let i=from||0;i<t.length;i++){if(!d&&want.includes(t[i]))return i;if(t[i]==='('||t[i]==='[')d++;else if(t[i]===')'||t[i]===']')d--;}
    return -1;
  }
  // split off trailing $annotations
  function annotated(t){const a=find(t,['$']);return a<0?[t,[]]:[t.slice(0,a),join(t.slice(a)).split(/(?=\$)/).map(s=>s.trim())];}
  function typed(t){
    // ":" type ["=" value]
    const eq=find(t,['=']);
    return eq<0?{type:join(t)}:{type:join(t.slice(0,eq)),default:join(t.slice(eq+1))};
  }
  function member(st,scope){
    const [t,annotations]=annotated(st.head),w=t[0];
    const done=o=>{if(annotations.length)o.annotations=annotations;return o;};
    // a field, enumerant or method may be named like a keyword ("union @3 :Void")
    const named=t[1]==='@'||t[1]===':';
    if(!w)return null;
    if(w[0]==='@'&&scope==='file')return null;
    if(!named&&w==='union'&&scope==='struct'&&st.body)return done({kind:'union',name:'',members:members(st.body,'struct')});
    if(!named&&(scope==='file'||scope==='struct'||scope==='interface')){
      if(w==='using'){const eq=t.indexOf('=');return done(eq<0?{kind:'using',name:t[t.length-1],type:join(t.slice(1))}:{kind:'using',name:t[1],type:join(t.slice(eq+1))});}
      if((w==='struct'||w==='enum'||w==='interface')&&st.body){
        const o={kind:w,name:t[1]};let k=2;
        if(t[k]==='@'){o.id='@'+t[k+1];k+=2;}
        if(t[k]==='('){const e=t.indexOf(')',k);o.parameters=t.slice(k+1,e).filter(x=>x!==',');k=e+1;}
        if(t[k]==='extends')o.extends=join(t.slice(k+2,t.length-1)).split(', ');
        o.members=members(st.body,w);return done(o);
      }
      if(w==='const'){const c=t.indexOf(':');if(c<0)bad('A constant has no type.');const o={kind:'const',name:t[1],...typed(t.slice(c+1))};return done({...o,default:undefined,value:o.default});}
      if(w==='annotation'){
        const o={kind:'annotation',name:t[1]};let k=2;
        if(t[k]==='@'){o.id='@'+t[k+1];k+=2;}
        if(t[k]==='('){const e=t.indexOf(')',k);o.targets=t.slice(k+1,e).filter(x=>x!==',');k=e+1;}
        if(t[k]===':')o.type=join(t.slice(k+1));
        return done(o);
      }
    }
    if(scope==='enum'&&t[1]==='@')return done({kind:'enumerant',name:w,ordinal:Number(t[2])});
    if(scope==='struct'){
      let k=1,ordinal;
      if(t[k]==='@'){ordinal=Number(t[k+1]);k+=2;}
      if(t[k]!==':')bad('Could not read the field "'+w+'".');
      if(st.body&&(t[k+1]==='group'||t[k+1]==='union'))return done({kind:t[k+1],name:w,...(ordinal===undefined?{}:{ordinal}),members:members(st.body,'struct')});
      if(ordinal===undefined||st.body)bad('Could not read the field "'+w+'".');
      return done({kind:'field',name:w,ordinal,...typed(t.slice(k+1))});
    }
    if(scope==='interface'&&t[1]==='@'){
      const o={kind:'method',name:w,ordinal:Number(t[2])};let k=3;
      if(t[k]==='['){const e=t.indexOf(']',k);o.parameters=t.slice(k+1,e).filter(x=>x!==',');k=e+1;}
      const arrow=find(t,['->'],k);
      o.params=join(t.slice(k,arrow<0?t.length:arrow));
      o.results=arrow<0?'()':join(t.slice(arrow+1));
      return done(o);
    }
    bad('Could not read a declaration starting with "'+w+'".');
  }
  const members=(list,scope)=>list.map(s=>member(s,scope)).filter(Boolean);
  function rows(list,container,out){
    for(const d of list){
      const type=d.kind==='method'?d.params+' -> '+d.results:d.type||'';
      out.push([container,d.kind,d.name,d.ordinal===undefined?'':d.ordinal,type,d.default??d.value??'',(d.annotations||[]).join(' ')]);
      if(d.members){
        // an unnamed union keeps its members in the surrounding container
        rows(d.members,d.name?(container?container+'.':'')+d.name:container,out);
      }
    }
    return out;
  }
  window.ConvertCapnp=async function(file,target){
    if(file.size>5*1024*1024)bad('This schema is too large (5 MB limit).');
    const bytes=new Uint8Array(await file.arrayBuffer());
    if(bytes.includes(0))bad('This is not a text Cap\'n Proto schema (binary Cap\'n Proto messages are not supported).');
    const top=statements(tokenize(new TextDecoder().decode(bytes)));
    const id=top.find(s=>s.head[0]==='@');
    const notes=top.filter(s=>s.head[0]==='$').map(s=>join(s.head));
    const declarations=members(top.filter(s=>s.head[0]!=='$'),'file');
    if(!declarations.length)bad('No Cap\'n Proto declarations were found.');
    if(target==='json')return new Blob([JSON.stringify({id:id?'@'+id.head[1]:'',annotations:notes,declarations},null,2)],{type:'application/json'});
    const cell=v=>{let c=String(v);if(/^[=+\-@\t\r]/.test(c))c="'"+c;return /[",\r\n]/.test(c)?'"'+c.replace(/"/g,'""')+'"':c;};
    const table=[['container','kind','name','ordinal','type','default','annotations'],...rows(declarations,'',[])];
    return new Blob([table.map(r=>r.map(cell).join(',')).join('\r\n')+'\r\n'],{type:'text/csv'});
  };
})();
