// BPMN 2.0 process diagrams (.bpmn) drawn to SVG or PNG from the layout stored in the file.
// Runs only on this device. Icons are simplified; files without layout information cannot be drawn.
(function(){
  const bad=m=>{throw Error(m||'This is not a readable BPMN diagram.');};
  const esc=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c])).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g,'');
  const n2=v=>+v.toFixed(2);
  const kids=(e,name)=>[...e.children].filter(c=>c.localName===name);
  const kid=(e,name)=>kids(e,name)[0];
  let ctx;
  function wrap(text,width,size){
    ctx=ctx||document.createElement('canvas').getContext('2d');ctx.font=size+'px Arial, sans-serif';
    const lines=[];
    for(const para of String(text).split(/\r?\n/)){
      let line='';
      for(let word of para.split(/\s+/).filter(Boolean)){
        if(line&&ctx.measureText(line+' '+word).width>width){lines.push(line);line='';}
        while(ctx.measureText(word).width>width&&word.length>2){let k=word.length-1;while(k>1&&ctx.measureText(word.slice(0,k)).width>width)k--;if(line){lines.push(line);line='';}lines.push(word.slice(0,k));word=word.slice(k);}
        line=line?line+' '+word:word;
      }
      if(line)lines.push(line);
    }
    return lines.slice(0,60);
  }
  // text block centred on (cx, cy), or starting at the top when top is set
  function label(text,cx,cy,width,opts){
    if(!text)return '';
    const size=opts&&opts.size||11,lines=wrap(text,Math.max(30,width),size),step=size*1.2;
    let y=opts&&opts.top?cy+size:cy-(lines.length-1)*step/2+size*0.35;
    const anchor=opts&&opts.left?'start':'middle';
    return '<text font-size="'+size+'" text-anchor="'+anchor+'" fill="#111" stroke="none"'+(opts&&opts.turn?' transform="rotate(-90 '+n2(opts.turn[0])+' '+n2(opts.turn[1])+')"':'')+'>'+lines.map((l,i)=>'<tspan x="'+n2(cx)+'" y="'+n2(y+i*step)+'">'+esc(l)+'</tspan>').join('')+'</text>';
  }
  const path=(d,extra)=>'<path d="'+d+'" '+(extra||'fill="none"')+'/>';
  const circle=(x,y,r,extra)=>'<circle cx="'+n2(x)+'" cy="'+n2(y)+'" r="'+n2(r)+'" '+(extra||'fill="none"')+'/>';
  const rect=(x,y,w,h,extra)=>'<rect x="'+n2(x)+'" y="'+n2(y)+'" width="'+n2(w)+'" height="'+n2(h)+'" '+(extra||'fill="#fff"')+'/>';
  const poly=(pts,extra)=>'<polygon points="'+pts.map(p=>n2(p[0])+','+n2(p[1])).join(' ')+'" '+(extra||'fill="none"')+'/>';
  const envelope=(x,y,w,h,filled)=>rect(x,y,w,h,'fill="'+(filled?'#111':'#fff')+'"')+path('M'+x+' '+y+' l'+w/2+' '+h*0.55+' l'+w/2+' '+-h*0.55,'fill="none"'+(filled?' stroke="#fff"':''));
  function eventIcon(kind,x,y,s,filled){
    const f=filled?'fill="#111"':'fill="#fff"';
    if(kind==='message')return envelope(x-s*0.6,y-s*0.42,s*1.2,s*0.84,filled);
    if(kind==='timer')return circle(x,y,s*0.7)+path('M'+x+' '+(y-s*0.5)+' L'+x+' '+y+' L'+(x+s*0.4)+' '+y);
    if(kind==='error')return poly([[x-s*0.6,y+s*0.6],[x-s*0.25,y-s*0.5],[x+s*0.2,y],[x+s*0.6,y-s*0.6],[x+s*0.25,y+s*0.5],[x-s*0.2,y]],f);
    if(kind==='signal')return poly([[x,y-s*0.65],[x+s*0.6,y+s*0.4],[x-s*0.6,y+s*0.4]],f);
    if(kind==='escalation')return poly([[x,y-s*0.65],[x+s*0.45,y+s*0.55],[x,y+s*0.05],[x-s*0.45,y+s*0.55]],f);
    if(kind==='conditional')return rect(x-s*0.45,y-s*0.6,s*0.9,s*1.2)+path([-0.35,-0.1,0.15,0.4].map(d=>'M'+(x-s*0.3)+' '+(y+s*d)+' h'+s*0.6).join(' '));
    if(kind==='link')return poly([[x-s*0.6,y-s*0.2],[x+s*0.1,y-s*0.2],[x+s*0.1,y-s*0.5],[x+s*0.65,y],[x+s*0.1,y+s*0.5],[x+s*0.1,y+s*0.2],[x-s*0.6,y+s*0.2]],f);
    if(kind==='compensate')return poly([[x-s*0.65,y],[x-s*0.05,y-s*0.4],[x-s*0.05,y+s*0.4]],f)+poly([[x-s*0.05,y],[x+s*0.55,y-s*0.4],[x+s*0.55,y+s*0.4]],f);
    if(kind==='cancel')return path('M'+(x-s*0.45)+' '+(y-s*0.45)+' l'+s*0.9+' '+s*0.9+' M'+(x+s*0.45)+' '+(y-s*0.45)+' l'+-s*0.9+' '+s*0.9,'fill="none" stroke-width="3"');
    if(kind==='terminate')return circle(x,y,s*0.65,'fill="#111"');
    return poly([[x,y-s*0.6],[x+s*0.57,y-s*0.19],[x+s*0.35,y+s*0.49],[x-s*0.35,y+s*0.49],[x-s*0.57,y-s*0.19]],f);
  }
  function taskIcon(t,x,y){
    if(t==='userTask')return circle(x+8,y+5,3.5)+path('M'+(x+1)+' '+(y+16)+' q0 -7 7 -7 q7 0 7 7 z');
    if(t==='serviceTask')return circle(x+8,y+8,6,'fill="none" stroke-dasharray="3 1.7" stroke-width="3"')+circle(x+8,y+8,2);
    if(t==='sendTask')return envelope(x,y+2,17,12,true);
    if(t==='receiveTask')return envelope(x,y+2,17,12,false);
    if(t==='scriptTask')return rect(x+2,y,12,16)+path('M'+(x+4)+' '+(y+4)+' h8 M'+(x+4)+' '+(y+8)+' h8 M'+(x+4)+' '+(y+12)+' h8');
    if(t==='businessRuleTask')return rect(x,y+1,17,13)+rect(x,y+1,17,4,'fill="#ccc"')+path('M'+x+' '+(y+9)+' h17 M'+(x+5)+' '+(y+5)+' v9');
    if(t==='manualTask')return path('M'+(x+1)+' '+(y+5)+' q3 -3 6 -3 h9 q2 1.5 0 3 h-6 h7 q2 1.5 0 3 h-7 h6 q2 1.5 0 3 h-6 h4 q2 1.5 0 3 h-9 q-2 0 -4 -2 z');
    return '';
  }
  const ACTIVITY=/^(task|userTask|serviceTask|sendTask|receiveTask|manualTask|scriptTask|businessRuleTask|callActivity|subProcess|transaction|adHocSubProcess)$/;
  function shape(sh,el,byId){
    const b=kid(sh,'Bounds');if(!b)return {svg:'',box:null};
    const x=+b.getAttribute('x'),y=+b.getAttribute('y'),w=+b.getAttribute('width'),h=+b.getAttribute('height');
    if(![x,y,w,h].every(Number.isFinite))return {svg:'',box:null};
    const t=el?el.localName:'task',name=el&&el.getAttribute('name')||'',cx=x+w/2,cy=y+h/2,flag=a=>sh.getAttribute(a);
    let s='',outside=false,container=false;
    if(t==='participant'||t==='lane'){
      const across=flag('isHorizontal')!=='false';
      s=rect(x,y,w,h,t==='participant'?'fill="#fff"':'fill="none"');
      if(t==='participant'&&!(w<=0||h<=0)&&el.getAttribute('processRef'))s+=path(across?'M'+(x+30)+' '+y+' v'+h:'M'+x+' '+(y+30)+' h'+w);
      if(t==='participant'&&!el.getAttribute('processRef'))s+=label(name,cx,cy,w-10);
      else s+=across?label(name,x+15,cy,h-10,{turn:[x+15,cy]}):label(name,cx,y+15,w-10);
    }else if(ACTIVITY.test(t)){
      const open=(t==='subProcess'||t==='transaction'||t==='adHocSubProcess'||t==='callActivity')&&flag('isExpanded')==='true';
      container=open;
      s=rect(x,y,w,h,'rx="10" fill="#fff"'+(t==='callActivity'?' stroke-width="4"':'')+(el&&el.getAttribute('triggeredByEvent')==='true'?' stroke-dasharray="6 3"':''));
      if(t==='transaction')s+=rect(x+3,y+3,w-6,h-6,'rx="8" fill="none"');
      s+=taskIcon(t,x+6,y+6);
      s+=open?label(name,cx,y+6,w-16,{top:true}):label(name,cx,cy,w-10);
      const marks=[];
      if((t==='subProcess'||t==='transaction'||t==='adHocSubProcess'||(t==='callActivity'&&flag('isExpanded')==='false'))&&!open)marks.push('plus');
      if(el){const multi=kid(el,'multiInstanceLoopCharacteristics');if(multi)marks.push(multi.getAttribute('isSequential')==='true'?'sequential':'parallel');if(kid(el,'standardLoopCharacteristics'))marks.push('loop');if(el.getAttribute('isForCompensation')==='true')marks.push('compensate');if(t==='adHocSubProcess')marks.push('adhoc');}
      marks.forEach((m,i)=>{const mx=cx+(i-(marks.length-1)/2)*18,my=y+h-10;
        if(m==='plus')s+=rect(mx-7,my-7,14,14)+path('M'+(mx-4)+' '+my+' h8 M'+mx+' '+(my-4)+' v8');
        else if(m==='parallel')s+=path('M'+(mx-5)+' '+(my-6)+' v12 M'+mx+' '+(my-6)+' v12 M'+(mx+5)+' '+(my-6)+' v12','fill="none" stroke-width="2.5"');
        else if(m==='sequential')s+=path('M'+(mx-6)+' '+(my-5)+' h12 M'+(mx-6)+' '+my+' h12 M'+(mx-6)+' '+(my+5)+' h12','fill="none" stroke-width="2.5"');
        else if(m==='loop')s+=path('M'+(mx-2)+' '+(my+6)+' a6 6 0 1 1 5 -1 m-5 1 l-4 0 m4 0 l0 -4');
        else if(m==='compensate')s+=eventIcon('compensate',mx,my,10,false);
        else s+=path('M'+(mx-7)+' '+my+' q3.5 -5 7 0 t7 0','fill="none" stroke-width="2"');});
    }else if(/Event$/.test(t)){
      const r=Math.min(w,h)/2,end=t==='endEvent',throwing=end||t==='intermediateThrowEvent',twice=/^(intermediate|boundary)/.test(t);
      const dashed=el.getAttribute('cancelActivity')==='false'||el.getAttribute('isInterrupting')==='false'?' stroke-dasharray="4 3"':'';
      s=circle(cx,cy,r,'fill="#fff"'+(end?' stroke-width="4"':'')+dashed);
      if(twice)s+=circle(cx,cy,r-3,'fill="none"'+dashed);
      const defs=[...el.children].map(c=>/^(\w+)EventDefinition$/.exec(c.localName)).filter(Boolean).map(m=>m[1]);
      const refs=kids(el,'eventDefinitionRef').length;
      if(defs.length||refs)s+=eventIcon(defs.length+refs>1?(el.getAttribute('parallelMultiple')==='true'?'parallelMultiple':'multiple'):defs[0],cx,cy,r*0.8,throwing);
      outside=true;
    }else if(/Gateway$/.test(t)){
      s=poly([[cx,y],[x+w,cy],[cx,y+h],[x,cy]],'fill="#fff"');
      const r=Math.min(w,h)/4,thick='fill="none" stroke-width="3.5"';
      if(t==='parallelGateway')s+=path('M'+(cx-r)+' '+cy+' h'+2*r+' M'+cx+' '+(cy-r)+' v'+2*r,thick);
      else if(t==='inclusiveGateway')s+=circle(cx,cy,r,thick);
      else if(t==='eventBasedGateway')s+=circle(cx,cy,r*1.2)+circle(cx,cy,r*0.95)+eventIcon('multiple',cx,cy,r*0.9,false);
      else if(t==='complexGateway')s+=path('M'+(cx-r)+' '+cy+' h'+2*r+' M'+cx+' '+(cy-r)+' v'+2*r+' M'+(cx-r*0.7)+' '+(cy-r*0.7)+' l'+r*1.4+' '+r*1.4+' M'+(cx+r*0.7)+' '+(cy-r*0.7)+' l'+-r*1.4+' '+r*1.4,thick);
      else if(flag('isMarkerVisible')==='true')s+=path('M'+(cx-r*0.7)+' '+(cy-r*0.8)+' l'+r*1.4+' '+r*1.6+' M'+(cx+r*0.7)+' '+(cy-r*0.8)+' l'+-r*1.4+' '+r*1.6,thick);
      outside=true;
    }else if(/^data(Object|ObjectReference|Input|Output)$/.test(t)){
      const k=Math.min(10,w/3);
      s=path('M'+x+' '+y+' h'+(w-k)+' l'+k+' '+k+' v'+(h-k)+' h'+-w+' z M'+(x+w-k)+' '+y+' v'+k+' h'+k,'fill="#fff"');
      if(t==='dataInput'||t==='dataOutput')s+=poly([[x+4,y+7],[x+11,y+7],[x+11,y+4],[x+17,y+10],[x+11,y+16],[x+11,y+13],[x+4,y+13]],'fill="'+(t==='dataOutput'?'#111':'#fff')+'"');
      outside=true;
    }else if(t==='dataStoreReference'){
      const k=h*0.15;
      s=path('M'+x+' '+(y+k)+' a'+w/2+' '+k+' 0 0 1 '+w+' 0 v'+(h-2*k)+' a'+w/2+' '+k+' 0 0 1 '+-w+' 0 z','fill="#fff"')+path('M'+x+' '+(y+k)+' a'+w/2+' '+k+' 0 0 0 '+w+' 0');
      outside=true;
    }else if(t==='textAnnotation'){
      const body=kid(el,'text');
      s=path('M'+(x+15)+' '+y+' H'+x+' v'+h+' h15')+label(body?body.textContent.trim():'',x+6,y+2,w-10,{top:true,left:true});
    }else if(t==='group'){
      const v=byId.get(el.getAttribute('categoryValueRef'));
      s=rect(x,y,w,h,'rx="10" fill="none" stroke-dasharray="10 4 2 4"')+label(v&&v.getAttribute('value')||'',cx,y+4,w-10,{top:true});
    }else s=rect(x,y,w,h)+label(name||t,cx,cy,w-10);
    const box=[x,y,x+w,y+h];
    let text='';
    if(outside&&name){
      const l=kid(sh,'BPMNLabel'),lb=l&&kid(l,'Bounds');
      let lx=cx,ly=y+h+3,lw=Math.max(90,w);
      if(lb){lw=Math.max(+lb.getAttribute('width')+8,40);lx=+lb.getAttribute('x')+(+lb.getAttribute('width'))/2;ly=+lb.getAttribute('y');}
      text=label(name,lx,ly,lw,{top:true});
      const lines=wrap(name,lw,11).length;box[0]=Math.min(box[0],lx-lw/2);box[2]=Math.max(box[2],lx+lw/2);box[1]=Math.min(box[1],ly);box[3]=Math.max(box[3],ly+lines*13.2+3);
    }
    // anything drawn expanded sits under the shapes and lines inside it
    return {svg:s,text,box,kind:container?'subProcess':t};
  }
  function edge(ed,el,byId){
    const pts=kids(ed,'waypoint').map(p=>[+p.getAttribute('x'),+p.getAttribute('y')]).filter(p=>p.every(Number.isFinite));
    if(pts.length<2)return {svg:'',box:null};
    const t=el?el.localName:'sequenceFlow',d='M'+pts.map(p=>n2(p[0])+' '+n2(p[1])).join(' L');
    let attrs='fill="none"';
    if(t==='messageFlow')attrs+=' stroke-dasharray="7 5" marker-start="url(#dot)" marker-end="url(#open)"';
    else if(t==='association'){attrs+=' stroke-dasharray="2 4"';const dir=el.getAttribute('associationDirection');if(dir==='One'||dir==='Both')attrs+=' marker-end="url(#thin)"';}
    else if(/^data(Input|Output)Association$/.test(t))attrs+=' stroke-dasharray="2 4" marker-end="url(#thin)"';
    else{
      attrs+=' marker-end="url(#full)"';
      const from=byId.get(el&&el.getAttribute('sourceRef'));
      if(from&&from.getAttribute('default')===el.getAttribute('id'))attrs+=' marker-start="url(#slash)"';
      else if(from&&kid(el,'conditionExpression')&&!/Gateway$/.test(from.localName))attrs+=' marker-start="url(#diamond)"';
    }
    const box=[Math.min(...pts.map(p=>p[0])),Math.min(...pts.map(p=>p[1])),Math.max(...pts.map(p=>p[0])),Math.max(...pts.map(p=>p[1]))];
    let text='';const name=el&&el.getAttribute('name');
    if(name){
      const l=kid(ed,'BPMNLabel'),lb=l&&kid(l,'Bounds'),mid=Math.floor((pts.length-1)/2);
      let lx=(pts[mid][0]+pts[mid+1][0])/2,ly=(pts[mid][1]+pts[mid+1][1])/2-15,lw=100;
      if(lb){lw=Math.max(+lb.getAttribute('width')+8,30);lx=+lb.getAttribute('x')+(+lb.getAttribute('width'))/2;ly=+lb.getAttribute('y');}
      text=label(name,lx,ly,lw,{top:true});
      box[0]=Math.min(box[0],lx-lw/2);box[2]=Math.max(box[2],lx+lw/2);box[1]=Math.min(box[1],ly);box[3]=Math.max(box[3],ly+wrap(name,lw,11).length*13.2+3);
    }
    return {svg:path(d,attrs),text,box};
  }
  function draw(xml){
    const doc=new DOMParser().parseFromString(xml,'application/xml');
    if(doc.getElementsByTagName('parsererror').length||doc.documentElement.localName!=='definitions')bad();
    const all=[...doc.getElementsByTagName('*')];
    if(all.length>100000)bad('This diagram is too large to draw.');
    const byId=new Map();for(const e of all){const id=e.getAttribute('id');if(id&&!byId.has(id)&&!/^BPMN(Shape|Edge|Diagram|Plane)$/.test(e.localName))byId.set(id,e);}
    const planes=all.filter(e=>e.localName==='BPMNPlane');
    const parts=[];let top=0,width=0;
    for(const plane of planes){
      const items=[...plane.children].map(c=>c.localName==='BPMNShape'?shape(c,byId.get((c.getAttribute('bpmnElement')||'').split(':').pop()),byId):c.localName==='BPMNEdge'?edge(c,byId.get((c.getAttribute('bpmnElement')||'').split(':').pop()),byId):null).filter(i=>i&&i.box);
      if(!items.length)continue;
      const box=[Math.min(...items.map(i=>i.box[0])),Math.min(...items.map(i=>i.box[1])),Math.max(...items.map(i=>i.box[2])),Math.max(...items.map(i=>i.box[3]))];
      // containers first, then lines, then nodes, then words
      const rank=i=>i.kind==='participant'?0:i.kind==='lane'?1:i.kind==='subProcess'||i.kind==='transaction'||i.kind==='adHocSubProcess'?2:i.kind===undefined?3:4;
      items.sort((a,b)=>rank(a)-rank(b));
      parts.push('<g transform="translate('+n2(20-box[0])+' '+n2(top+20-box[1])+')">'+items.map(i=>i.svg).join('')+items.map(i=>i.text||'').join('')+'</g>');
      width=Math.max(width,box[2]-box[0]+40);top+=box[3]-box[1]+40;
    }
    if(!parts.length)bad('This BPMN file has no diagram layout to draw (it only describes the process).');
    const w=Math.ceil(width),h=Math.ceil(top);
    const marker=(id,body,ref,size)=>'<marker id="'+id+'" viewBox="0 0 12 12" refX="'+ref+'" refY="6" markerWidth="'+size+'" markerHeight="'+size+'" markerUnits="userSpaceOnUse" orient="auto">'+body+'</marker>';
    return {w,h,xml:'<svg xmlns="http://www.w3.org/2000/svg" width="'+w+'" height="'+h+'" viewBox="0 0 '+w+' '+h+'" font-family="Arial, sans-serif"><defs>'+
      marker('full','<path d="M1 1 L11 6 L1 11 z" fill="#111"/>',11,12)+marker('open','<path d="M1 1 L11 6 L1 11 z" fill="#fff" stroke="#111"/>',11,12)+marker('thin','<path d="M2 1 L11 6 L2 11" fill="none" stroke="#111" stroke-width="1.5"/>',11,12)+
      marker('dot','<circle cx="6" cy="6" r="4" fill="#fff" stroke="#111"/>',6,12)+marker('slash','<path d="M3 10 L9 2" stroke="#111" stroke-width="1.5"/>',-4,12)+marker('diamond','<path d="M0 6 L6 3 L12 6 L6 9 z" fill="#fff" stroke="#111"/>',0,14)+
      '</defs><rect width="'+w+'" height="'+h+'" fill="#fff"/><g stroke="#111" stroke-width="1.4">'+parts.join('')+'</g></svg>'};
  }
  window.ConvertBpmn=async function(file,target){
    if(file.size>8*1024*1024)bad('This diagram is too large (8 MB limit).');
    const d=draw((await file.text()).replace(/^\uFEFF/,''));
    if(target==='svg')return new Blob([d.xml],{type:'image/svg+xml'});
    const scale=Math.min(2,8000/Math.max(d.w,d.h));
    const img=new Image();
    await new Promise((res,rej)=>{img.onload=res;img.onerror=()=>rej(Error('This drawing could not be turned into a picture. Try SVG.'));img.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(d.xml);});
    const c=document.createElement('canvas');c.width=Math.max(1,Math.round(d.w*scale));c.height=Math.max(1,Math.round(d.h*scale));
    c.getContext('2d').drawImage(img,0,0,c.width,c.height);
    return await new Promise((res,rej)=>c.toBlob(b=>b?res(b):rej(Error('This picture is too large. Try SVG.')),'image/png'));
  };
})();
