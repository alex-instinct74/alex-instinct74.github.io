// Microsoft Project exchange files (.mpx) to CSV tables or JSON. Values are written as the file holds them.
(function(){
  const bad=m=>{throw new Error(m||'This project exchange file is damaged.');};
  const TASK={"32":"Actual Cost","42":"Actual Duration","59":"Actual Finish","58":"Actual Start","22":"Actual Work","31":"Baseline Cost","41":"Baseline Duration","57":"Baseline Finish","56":"Baseline Start","21":"Baseline Work","86":"Bcwp","85":"Bcws","135":"Confirmed","68":"Constraint Date","91":"Constraint Type","15":"Contact","30":"Cost","34":"Cost Variance","36":"Cost1","37":"Cost2","38":"Cost3","125":"Created","82":"Critical","88":"Cv","92":"Leveling Delay","40":"Duration","45":"Duration Variance","46":"Duration1","47":"Duration2","48":"Duration3","53":"Early Finish","52":"Early Start","51":"Finish","67":"Finish Variance","61":"Finish1","63":"Finish2","65":"Finish3","127":"Finish4","129":"Finish5","35":"Fixed Cost","110":"Flag1","119":"Flag10","111":"Flag2","112":"Flag3","113":"Flag4","114":"Flag5","115":"Flag6","116":"Flag7","117":"Flag8","118":"Flag9","93":"Free Slack","123":"Hide Bar","90":"ID","55":"Late Finish","54":"Late Start","122":"Linked Fields","83":"Marked","81":"Milestone","1":"Name","14":"Notes","140":"Number1","141":"Number2","142":"Number3","143":"Number4","144":"Number5","121":"Objects","3":"Outline Level","99":"Outline Number","44":"Percent Complete","25":"Percent Work Complete","70":"Predecessors","95":"Priority","97":"Project","33":"Remaining Cost","43":"Remaining Duration","23":"Remaining Work","16":"Resource Group","73":"Resource Initials","72":"Resource Names","151":"Resume","152":"Resume","84":"Rollup","50":"Start","66":"Start Variance","60":"Start1","62":"Start2","64":"Start3","126":"Start4","128":"Start5","150":"Stop","96":"Subproject File","71":"Successors","120":"Summary","87":"Sv","4":"Text1","13":"Text10","5":"Text2","6":"Text3","7":"Text4","8":"Text5","9":"Text6","10":"Text7","11":"Text8","12":"Text9","94":"Total Slack","80":"Type","98":"Unique ID","74":"Unique Id Predecessors","75":"Unique Id Successors","136":"Update Needed","2":"Wbs","20":"Work","24":"Work Variance"};
  const RESOURCE={"45":"Accrue At","32":"Actual Cost","22":"Actual Work","48":"Base Calendar","31":"Baseline Cost","21":"Baseline Work","4":"Code","30":"Cost","44":"Cost Per Use","34":"Cost Variance","11":"Email Address","3":"Group","40":"ID","2":"Initials","51":"Linked Fields","41":"Max Units","1":"Name","50":"Objects","46":"Overallocated","43":"Overtime Rate","24":"Overtime Work","47":"Peak","26":"Percent Work Complete","33":"Remaining Cost","23":"Remaining Work","42":"Standard Rate","5":"Text1","6":"Text2","7":"Text3","8":"Text4","9":"Text5","49":"Unique ID","20":"Work","25":"Work Variance"};
  const OEM={'437':"\u00c7\u00fc\u00e9\u00e2\u00e4\u00e0\u00e5\u00e7\u00ea\u00eb\u00e8\u00ef\u00ee\u00ec\u00c4\u00c5\u00c9\u00e6\u00c6\u00f4\u00f6\u00f2\u00fb\u00f9\u00ff\u00d6\u00dc\u00a2\u00a3\u00a5\u20a7\u0192\u00e1\u00ed\u00f3\u00fa\u00f1\u00d1\u00aa\u00ba\u00bf\u2310\u00ac\u00bd\u00bc\u00a1\u00ab\u00bb\u2591\u2592\u2593\u2502\u2524\u2561\u2562\u2556\u2555\u2563\u2551\u2557\u255d\u255c\u255b\u2510\u2514\u2534\u252c\u251c\u2500\u253c\u255e\u255f\u255a\u2554\u2569\u2566\u2560\u2550\u256c\u2567\u2568\u2564\u2565\u2559\u2558\u2552\u2553\u256b\u256a\u2518\u250c\u2588\u2584\u258c\u2590\u2580\u03b1\u00df\u0393\u03c0\u03a3\u03c3\u00b5\u03c4\u03a6\u0398\u03a9\u03b4\u221e\u03c6\u03b5\u2229\u2261\u00b1\u2265\u2264\u2320\u2321\u00f7\u2248\u00b0\u2219\u00b7\u221a\u207f\u00b2\u25a0\u00a0",'850':"\u00c7\u00fc\u00e9\u00e2\u00e4\u00e0\u00e5\u00e7\u00ea\u00eb\u00e8\u00ef\u00ee\u00ec\u00c4\u00c5\u00c9\u00e6\u00c6\u00f4\u00f6\u00f2\u00fb\u00f9\u00ff\u00d6\u00dc\u00f8\u00a3\u00d8\u00d7\u0192\u00e1\u00ed\u00f3\u00fa\u00f1\u00d1\u00aa\u00ba\u00bf\u00ae\u00ac\u00bd\u00bc\u00a1\u00ab\u00bb\u2591\u2592\u2593\u2502\u2524\u00c1\u00c2\u00c0\u00a9\u2563\u2551\u2557\u255d\u00a2\u00a5\u2510\u2514\u2534\u252c\u251c\u2500\u253c\u00e3\u00c3\u255a\u2554\u2569\u2566\u2560\u2550\u256c\u00a4\u00f0\u00d0\u00ca\u00cb\u00c8\u0131\u00cd\u00ce\u00cf\u2518\u250c\u2588\u2584\u00a6\u00cc\u2580\u00d3\u00df\u00d4\u00d2\u00f5\u00d5\u00b5\u00fe\u00de\u00da\u00db\u00d9\u00fd\u00dd\u00af\u00b4\u00ad\u00b1\u2017\u00be\u00b6\u00a7\u00f7\u00b8\u00b0\u00a8\u00b7\u00b9\u00b3\u00b2\u25a0\u00a0"};
  function records(text,sep){
    const out=[];let row=[],cell='',quoted=false,start=true;
    for(let i=0;i<text.length;i++){
      const ch=text[i];
      if(quoted){if(ch==='"'){if(text[i+1]==='"'){cell+='"';i++;}else quoted=false;}else cell+=ch;continue;}
      if(ch==='"'&&start){quoted=true;start=false;continue;}
      if(ch===sep){row.push(cell);cell='';start=true;continue;}
      if(ch==='\n'||ch==='\r'){if(ch==='\r'&&text[i+1]==='\n')i++;if(row.length||cell)out.push([...row,cell]);row=[];cell='';start=true;continue;}
      cell+=ch;start=false;
    }
    if(quoted)bad('This project exchange file is cut off inside a quoted value.');
    if(row.length||cell)out.push([...row,cell]);
    return out;
  }
  function decode(bytes){
    const head=new TextDecoder('windows-1252').decode(bytes.subarray(0,200));
    if(!head.startsWith('MPX'))bad('This is not a Microsoft Project exchange (.mpx) file. Project .mpp files are a different format.');
    const sep=head[3],page=head.split(/\r|\n/)[0].split(sep)[3]||'ANSI';
    let text;
    if(OEM[page]){const table=OEM[page],parts=[];for(let i=0;i<bytes.length;i+=8192){let s='';for(const b of bytes.subarray(i,i+8192))s+=b<128?String.fromCharCode(b):table[b-128];parts.push(s);}text=parts.join('');}
    else if(/mac/i.test(page))text=new TextDecoder('macintosh').decode(bytes);
    else text=new TextDecoder('windows-1252').decode(bytes);
    return {sep,text:text.replace(/\x1a+$/,'')};
  }
  function parse(bytes){
    const {sep,text}=decode(bytes);
    const tables={resource:{names:null,ids:null,rows:[]},task:{names:null,ids:null,rows:[]}},assignments=[],project={};
    let task=null,last=null;
    const note=v=>v.join(sep).replace(/\x7f/g,'\n');
    for(const [code,...v] of records(text,sep)){
      if(code==='40')tables.resource.names=v;else if(code==='41')tables.resource.ids=v.map(Number);
      else if(code==='60')tables.task.names=v;else if(code==='61')tables.task.ids=v.map(Number);
      else if(code==='50'){last={values:v,note:''};tables.resource.rows.push(last);task=null;}
      else if(code==='70'){task=last={values:v,note:''};tables.task.rows.push(task);}
      else if(code==='51'||code==='71'){if(last)last.note+=(last.note?'\n':'')+note(v);}
      else if(code==='75'&&task)assignments.push({task,values:v});
      else if(code==='30')project.header=v;else if(code==='80')project.name=v[0];
    }
    const shape=(t,map)=>{
      let names=t.names&&t.names.length?t.names.slice():(t.ids||[]).map(i=>map[i]||'Field '+i);
      const width=t.rows.reduce((a,r)=>Math.max(a,r.values.length),names.length);
      for(let i=names.length;i<width;i++)names.push('Column '+(i+1));
      if(t.rows.some(r=>r.note))names.push('Notes');
      const used=new Set();names=names.map(n=>{let m=n||'Column',k=2;while(used.has(m))m=(n||'Column')+' '+k++;used.add(m);return m;});
      const rows=t.rows.map(r=>names.map((_,i)=>i===names.length-1&&t.rows.some(x=>x.note)?r.note:r.values[i]===undefined?'':r.values[i]));
      return {names,rows};
    };
    const tasks=shape(tables.task,TASK),resources=shape(tables.resource,RESOURCE);
    if(!tasks.rows.length&&!resources.rows.length)bad('This project exchange file holds no tasks or resources.');
    // field numbers: tasks 1 name, 90 ID, 98 unique ID; resources 1 name, 40 ID, 49 unique ID
    const at=(t,id)=>(t.ids||[]).indexOf(id);
    const taskName=at(tables.task,1),taskId=at(tables.task,90),resName=at(tables.resource,1),resId=at(tables.resource,40),resUnique=at(tables.resource,49);
    const A=['Units','Work','Planned Work','Actual Work','Overtime Work','Cost','Planned Cost','Actual Cost','Start','Finish','Delay'];
    const links=assignments.map(a=>{
      // the last value is the resource unique ID when present, otherwise the first value is the resource ID
      const unique=a.values[12],found=tables.resource.rows.find(r=>unique&&resUnique>=0?r.values[resUnique]===unique:resId>=0&&r.values[resId]===a.values[0]);
      return [taskId>=0?a.task.values[taskId]||'':'',taskName>=0?a.task.values[taskName]||'':'',a.values[0]||'',found&&resName>=0?found.values[resName]:'',...A.map((_,i)=>a.values[i+1]||'')];
    });
    return {project,tasks,resources,assignments:{names:['Task ID','Task Name','Resource ID','Resource Name',...A],rows:links}};
  }
  const q=x=>{let s=String(x);if(/^[=+\-@\t\r]/.test(s)&&Number.isNaN(Number(s)))s="'"+s;return /[",\r\n]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s;};
  window.ConvertMpx=async function(file,target){
    if(file.size>50*1024*1024)bad('This file is too large to convert here.');
    const d=parse(new Uint8Array(await file.arrayBuffer()));
    if(target==='json'){
      const objects=t=>t.rows.map(r=>Object.fromEntries(t.names.map((n,i)=>[n,r[i]]).filter(([,v])=>v!=='')));
      return new Blob([JSON.stringify({project:d.project,tasks:objects(d.tasks),resources:objects(d.resources),assignments:objects(d.assignments)},null,1)+'\n'],{type:'application/json'});
    }
    const base=file.name.replace(/\.[^.]+$/,'');
    const files=['tasks','resources','assignments'].filter(k=>d[k].rows.length).map(k=>({name:base+'-'+k+'.csv',blob:new Blob([[d[k].names,...d[k].rows].map(r=>r.map(q).join(',')).join('\r\n')+'\r\n'],{type:'text/csv'})}));
    return {multi:files};
  };
})();
