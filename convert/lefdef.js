// Chip layout exchange files: LEF libraries and DEF designs to CSV, JSON and (DEF) an SVG placement view
(function(){
  const bad=m=>{throw Error(m||'This file is damaged or cut off.');};
  function lex(text){
    const t=[],re=/"(?:[^"\\]|\\.)*"|#[^\n]*|[^\s"]+/g;let m;
    while((m=re.exec(text))){const v=m[0];if(v[0]==='#')continue;t.push(v);if(t.length>12e6)bad('This file is too large to convert here.');}
    return t;
  }
  function cursor(t){
    let p=0;
    return {done:()=>p>=t.length,peek:(o=0)=>t[p+o],next(){if(p>=t.length)bad();return t[p++];},
      // the rest of a statement, up to its semicolon
      rest(){const out=[];for(;;){const v=this.next();if(v===';')return out;out.push(v);}},
      skipTo(name){for(;;){const v=this.next();if(v==='END'&&t[p]===name){p++;return;}}}};
  }
  const num=v=>{const n=Number(v);if(!Number.isFinite(n))bad('A number in this file could not be read: '+String(v).slice(0,20));return n;};
  const unq=v=>v&&v[0]==='"'?v.slice(1,-1):v;
  // ---------- LEF ----------
  function lef(t){
    const c=cursor(t),lib={version:'',database_units:null,layers:[],vias:[],sites:[],macros:[]};
    const sizeOf=(o,a)=>{o.width=num(a[0]);o.height=num(a[2]);};
    function pin(name){
      const pin={name,direction:'',use:'',layers:[]};
      for(;;){
        const k=c.next();
        if(k==='END'){const n=c.next();if(n!==name)bad('A pin block is closed with the wrong name.');return pin;}
        if(k==='PORT'){for(;;){const v=c.next();if(v==='END')break;if(v==='LAYER'){const layer=c.rest()[0];if(!pin.layers.includes(layer))pin.layers.push(layer);}else c.rest();}continue;}
        const a=c.rest();
        if(k==='DIRECTION')pin.direction=a.join(' ');else if(k==='USE')pin.use=a[0];else if(k==='SHAPE')pin.shape=a[0];
      }
    }
    function macro(name){
      const m={name,class:'',width:null,height:null,origin:null,site:'',symmetry:'',foreign:'',pins:[]};
      for(;;){
        const k=c.next();
        if(k==='END'){if(c.next()!==name)bad('A macro block is closed with the wrong name.');return m;}
        if(k==='PIN'){m.pins.push(pin(c.next()));continue;}
        if(k==='OBS'||k==='DENSITY'){for(;;){if(c.next()==='END')break;c.rest();}continue;}
        if(k==='TIMING'){c.skipTo('TIMING');continue;}
        const a=c.rest();
        if(k==='CLASS')m.class=a.join(' ');else if(k==='SIZE')sizeOf(m,a);else if(k==='ORIGIN')m.origin=[num(a[0]),num(a[1])];else if(k==='SITE')m.site=a[0];else if(k==='SYMMETRY')m.symmetry=a.join(' ');else if(k==='FOREIGN')m.foreign=a[0];
      }
    }
    const simple=(name,keys)=>{
      const o={name};
      for(;;){
        const k=c.next();
        if(k==='END'){if(c.next()!==name)bad('A block is closed with the wrong name.');return o;}
        const a=c.rest();
        if(keys.includes(k))o[k.toLowerCase()]=a.map(unq).join(' ');
        else if(k==='SIZE'&&keys.includes('size'))sizeOf(o,a);
      }
    };
    while(!c.done()){
      const k=c.next();
      if(k==='MACRO'){lib.macros.push(macro(c.next()));if(lib.macros.length>100000)bad('This library is too large to convert here.');}
      else if(k==='LAYER')lib.layers.push(simple(c.next(),['TYPE','DIRECTION','PITCH','WIDTH']));
      else if(k==='SITE')lib.sites.push(simple(c.next(),['CLASS','SYMMETRY','size']));
      else if(k==='VIA'){const name=c.next();c.skipTo(name);lib.vias.push(name);}
      else if(k==='VIARULE'||k==='NONDEFAULTRULE'){c.skipTo(c.next());}
      else if(k==='UNITS'){for(;;){const v=c.next();if(v==='END'){c.next();break;}const a=c.rest();if(v==='DATABASE'&&a[0]==='MICRONS')lib.database_units=num(a[1]);}}
      else if(k==='PROPERTYDEFINITIONS'||k==='SPACING'||k==='IRDROP'){c.skipTo(k);}
      else if(k==='BEGINEXT'){while(c.next()!=='ENDEXT');}
      else if(k==='END'){const n=c.next();if(n==='LIBRARY')break;bad('This LEF file has a block closed that was never opened.');}
      else{const a=c.rest();if(k==='VERSION')lib.version=a[0];}
    }
    if(!lib.macros.length&&!lib.layers.length&&!lib.sites.length)bad('No LEF layers, sites or macros were found.');
    return lib;
  }
  // ---------- DEF ----------
  function def(t){
    const c=cursor(t),d={version:'',design:'',units:1000,die_area:[],rows:0,components:[],pins:[],nets:[],special_nets:[]};
    // "( x y ) ( x y ) ..." where * repeats the previous value
    const points=(a,i,out)=>{while(a[i]==='('){const prev=out[out.length-1]||[0,0];const x=a[i+1]==='*'?prev[0]:num(a[i+1]),y=a[i+2]==='*'?prev[1]:num(a[i+2]);out.push([x,y]);i+=3;while(a[i]!==')'){if(i>=a.length)bad();i++;}i++;}return i;};
    const placement=(o,a,i)=>{o.status=a[i];if(a[i]!=='UNPLACED'){const pt=[];const j=points(a,i+1,pt);if(!pt.length)bad();o.x=pt[0][0];o.y=pt[0][1];o.orientation=a[j];}};
    const section=(name,handle)=>{
      c.rest();
      for(;;){
        const k=c.next();
        if(k==='END'){if(c.next()!==name)bad('A section is closed with the wrong name.');return;}
        if(k!=='-')bad('The '+name+' section holds something this page does not read.');
        handle(c.rest());
      }
    };
    const PLACED=['PLACED','FIXED','COVER','UNPLACED'];
    while(!c.done()){
      const k=c.next();
      if(k==='COMPONENTS')section(k,a=>{
        const o={name:a[0],macro:a[1],status:'UNPLACED',x:null,y:null,orientation:'',source:''};
        for(let i=2;i<a.length;i++)if(a[i]==='+'){const w=a[i+1];if(PLACED.includes(w))placement(o,a,i+1);else if(w==='SOURCE')o.source=a[i+2];}
        d.components.push(o);if(d.components.length>1e6)bad('This design is too large to convert here.');
      });
      else if(k==='PINS')section(k,a=>{
        const o={name:a[0],net:'',direction:'',use:'',status:'UNPLACED',x:null,y:null,orientation:'',layer:''};
        for(let i=1;i<a.length;i++)if(a[i]==='+'){const w=a[i+1];if(w==='NET')o.net=a[i+2];else if(w==='DIRECTION')o.direction=a[i+2];else if(w==='USE')o.use=a[i+2];else if(w==='LAYER'&&!o.layer)o.layer=a[i+2];else if(PLACED.includes(w))placement(o,a,i+1);}
        d.pins.push(o);
      });
      else if(k==='NETS'||k==='SPECIALNETS')section(k,a=>{
        const o={name:a[0],use:'',connections:[]};
        let i=1;while(a[i]==='('){o.connections.push([a[i+1],a[i+2]]);while(a[i]!==')'){if(i>=a.length)bad();i++;}i++;}
        for(;i<a.length;i++)if(a[i]==='+'&&a[i+1]==='USE')o.use=a[i+2];
        (k==='NETS'?d.nets:d.special_nets).push(o);
      });
      else if(['VIAS','NONDEFAULTRULES','REGIONS','GROUPS','BLOCKAGES','FILLS','SLOTS','STYLES','SCANCHAINS','PINPROPERTIES'].includes(k)){c.rest();c.skipTo(k);}
      else if(k==='PROPERTYDEFINITIONS'){c.skipTo(k);}
      else if(k==='BEGINEXT'){while(c.next()!=='ENDEXT');}
      else if(k==='END'){if(c.next()==='DESIGN')break;bad('This DEF file has a section closed that was never opened.');}
      else{
        const a=c.rest();
        if(k==='VERSION')d.version=a[0];else if(k==='DESIGN')d.design=a[0];else if(k==='UNITS'&&a[0]==='DISTANCE')d.units=num(a[2]);else if(k==='DIEAREA')points(a,0,d.die_area);else if(k==='ROW')d.rows++;
      }
    }
    if(!d.design)bad('This is not a DEF design file. Windows module-definition .def files are a different thing and are not read here.');
    return d;
  }
  function svg(d){
    let area=d.die_area.length===2?[d.die_area[0],[d.die_area[1][0],d.die_area[0][1]],d.die_area[1],[d.die_area[0][0],d.die_area[1][1]]]:d.die_area;
    const placed=d.components.filter(o=>o.x!==null),pins=d.pins.filter(o=>o.x!==null);
    let x0=Infinity,y0=Infinity,x1=-Infinity,y1=-Infinity;
    for(const [x,y] of [...area,...placed.map(o=>[o.x,o.y]),...pins.map(o=>[o.x,o.y])]){x0=Math.min(x0,x);y0=Math.min(y0,y);x1=Math.max(x1,x);y1=Math.max(y1,y);}
    if(!(x1>x0||y1>y0))bad('This design has no die area or placed cells to draw. The CSV option lists its components.');
    const u=d.units||1000,span=Math.max(x1-x0,y1-y0)||1,pad=span*0.03,W=1200,scale=W/(span+2*pad);
    const vw=x1-x0+2*pad,vh=y1-y0+2*pad+span*0.04,r=Math.max(span/600,Math.min(span/150,span/Math.sqrt(placed.length+1)/6));
    const f=v=>String(Math.round(v*100)/100),X=x=>f(x-x0+pad),Y=y=>f(y1-y+pad);
    const dots=list=>list.map(o=>'M'+X(o.x-r/2)+' '+Y(o.y+r/2)+'h'+f(r)+'v'+f(r)+'h'+f(-r)+'z').join('');
    return '<svg xmlns="http://www.w3.org/2000/svg" width="'+Math.round(vw*scale)+'" height="'+Math.round(vh*scale)+'" viewBox="0 0 '+f(vw)+' '+f(vh)+'"><rect width="100%" height="100%" fill="#fff"/>'+
      (area.length?'<polygon points="'+area.map(([x,y])=>X(x)+','+Y(y)).join(' ')+'" fill="#f4f6fa" stroke="#14365c" stroke-width="'+f(1.5/scale)+'"/>':'')+
      '<path d="'+dots(placed.filter(o=>o.status!=='FIXED'))+'" fill="#2f6fb0"/><path d="'+dots(placed.filter(o=>o.status==='FIXED'))+'" fill="#7a4ea3"/><path d="'+dots(pins)+'" fill="#d9480f"/>'+
      '<text x="'+f(pad)+'" y="'+f(vh-pad*0.6)+'" font-family="sans-serif" font-size="'+f(14/scale)+'" fill="#444">'+String(d.design).replace(/[&<>]/g,'')+': '+f((x1-x0)/u)+' x '+f((y1-y0)/u)+' um, '+placed.length+' cells (blue, fixed purple), '+pins.length+' pins (orange); dots mark origins, not cell sizes</text></svg>\n';
  }
  window.ConvertLefDef=async function(file,target){
    if(file.size>100e6)bad('This file is too large (100 MB limit).');
    const isDef=/\.def$/i.test(file.name),tokens=lex(await file.text());
    const d=isDef?def(tokens):lef(tokens);
    if(target==='json')return new Blob([JSON.stringify(d,null,2)],{type:'application/json'});
    if(target==='svg')return new Blob([svg(d)],{type:'image/svg+xml'});
    const cell=v=>{let s=String(v??'');if(/^[=+\-@\t\r]/.test(s)&&!/^-?\d+(\.\d+)?$/.test(s))s="'"+s;return /[",\r\n]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s;};
    let rows;
    if(isDef){
      const um=v=>v===null?'':v/d.units;
      rows=[['kind','name','macro_or_net','status','x_um','y_um','orientation','direction'],...d.components.map(o=>['component',o.name,o.macro,o.status,um(o.x),um(o.y),o.orientation,'']),...d.pins.map(o=>['pin',o.name,o.net,o.status,um(o.x),um(o.y),o.orientation,o.direction])];
    }else{
      rows=[['macro','class','width_um','height_um','site','pin','direction','use','layers']];
      for(const m of d.macros)for(const p of m.pins.length?m.pins:[{layers:[]}])rows.push([m.name,m.class,m.width,m.height,m.site,p.name,p.direction,p.use,p.layers.join(' ')]);
    }
    if(rows.length===1)bad(isDef?'This design has no components or pins. The JSON option shows what it holds.':'This LEF file has no macros (it may only describe layers). Use the JSON option.');
    return new Blob([rows.map(r=>r.map(cell).join(',')).join('\r\n')+'\r\n'],{type:'text/csv'});
  };
})();
