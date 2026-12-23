// Excalidraw drawings (.excalidraw) and JSON Canvas boards (.canvas), drawn on this device
(function(){
  const LIMIT=30*1024*1024;
  const bad=m=>{throw Error(m);};
  const esc=s=>String(s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g,'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'})[c]);
  const num=(v,d=0)=>Number.isFinite(v)&&Math.abs(v)<1e6?v:d;
  const color=(c,d)=>typeof c==='string'&&/^(#[0-9a-fA-F]{3,8}|[a-zA-Z]{3,30}|rgba?\([\d\s.,%]+\))$/.test(c)?c:d;
  const r2=v=>Math.round(v*100)/100;
  function box(){let a=Infinity,b=Infinity,c=-Infinity,d=-Infinity;return {add(x,y){a=Math.min(a,x);b=Math.min(b,y);c=Math.max(c,x);d=Math.max(d,y);},get(){return a===Infinity?null:{x:a,y:b,w:c-a,h:d-b};}};}
  function svg(bounds,body,defs){
    const pad=24,w=Math.ceil(bounds.w+pad*2),h=Math.ceil(bounds.h+pad*2);
    if(w>60000||h>60000)bad('This board spreads too far apart to draw.');
    return {w,h,text:'<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" width="'+w+'" height="'+h+'" viewBox="'+[r2(bounds.x-pad),r2(bounds.y-pad),w,h].join(' ')+'">'+(defs?'<defs>'+defs+'</defs>':'')+'<rect x="'+r2(bounds.x-pad)+'" y="'+r2(bounds.y-pad)+'" width="'+w+'" height="'+h+'" fill="'+body.background+'"/>'+body.parts.join('')+'</svg>\n'};
  }
  const lines=(x,y,rows,size,lh,anchor,fill,family)=>'<text font-family="'+family+'" font-size="'+r2(size)+'" fill="'+fill+'" text-anchor="'+anchor+'" xml:space="preserve">'+rows.map((t,i)=>'<tspan x="'+r2(x)+'" y="'+r2(y+size*.85+i*lh)+'">'+esc(t)+'</tspan>').join('')+'</text>';

  function excalidraw(d){
    if(!d||!Array.isArray(d.elements)||(d.type&&d.type!=='excalidraw'&&d.type!=='excalidraw/clipboard'))bad('This is not an Excalidraw drawing.');
    const els=d.elements.filter(e=>e&&!e.isDeleted);
    if(!els.length)bad('This drawing is empty.');
    if(els.length>20000)bad('This drawing is too large to draw here.');
    const parts=[],b=box(),patterns=new Map();
    const byId=new Map(els.map(e=>[e.id,e])),background=color(d.appState?.viewBackgroundColor,'#ffffff');
    const fillFor=e=>{
      const c=color(e.backgroundColor,'transparent');
      if(c==='transparent')return 'none';
      if(e.fillStyle==='solid')return c;
      const key=(e.fillStyle==='cross-hatch'?'x':'h')+c;
      if(!patterns.has(key))patterns.set(key,{id:'p'+patterns.size,c,cross:key[0]==='x'});
      return 'url(#'+patterns.get(key).id+')';
    };
    for(const e of els){
      const x=num(e.x),y=num(e.y),w=num(e.width),h=num(e.height),angle=num(e.angle),cx=x+w/2,cy=y+h/2,sw=Math.max(0,num(e.strokeWidth,1));
      const stroke=color(e.strokeColor,'#1e1e1e');
      const points=(Array.isArray(e.points)?e.points:[]).map(p=>[x+num(p?.[0]),y+num(p?.[1])]);
      let mx=cx,my=cy;
      if(points.length){const xs=points.map(p=>p[0]),ys=points.map(p=>p[1]);mx=(xs.reduce((a,v)=>Math.min(a,v))+xs.reduce((a,v)=>Math.max(a,v)))/2;my=(ys.reduce((a,v)=>Math.min(a,v))+ys.reduce((a,v)=>Math.max(a,v)))/2;}
      for(const [px,py] of points.length?points:[[x,y],[x+w,y],[x,y+h],[x+w,y+h]]){const dx=px-mx,dy=py-my;b.add(mx+dx*Math.cos(angle)-dy*Math.sin(angle),my+dx*Math.sin(angle)+dy*Math.cos(angle));}
      const dash=e.strokeStyle==='dashed'?' stroke-dasharray="'+(8+sw)+' '+(8+sw)+'"':e.strokeStyle==='dotted'?' stroke-dasharray="'+r2(sw*1.5)+' '+(6+sw)+'"':'';
      const pen=' stroke="'+(stroke==='transparent'?'none':stroke)+'" stroke-width="'+sw+'" stroke-linecap="round" stroke-linejoin="round"'+dash;
      let s='';
      if(e.type==='rectangle'||e.type==='stickynote'||e.type==='embeddable'||e.type==='iframe')s='<rect x="'+r2(x)+'" y="'+r2(y)+'" width="'+r2(Math.abs(w))+'" height="'+r2(Math.abs(h))+'"'+(e.roundness?' rx="'+r2(Math.min(32,Math.min(Math.abs(w),Math.abs(h))*.25))+'"':'')+' fill="'+fillFor(e)+'"'+(e.type==='stickynote'?'':pen)+'/>';
      else if(e.type==='ellipse')s='<ellipse cx="'+r2(cx)+'" cy="'+r2(cy)+'" rx="'+r2(Math.abs(w/2))+'" ry="'+r2(Math.abs(h/2))+'" fill="'+fillFor(e)+'"'+pen+'/>';
      else if(e.type==='diamond')s='<polygon points="'+[[cx,y],[x+w,cy],[cx,y+h],[x,cy]].map(p=>r2(p[0])+','+r2(p[1])).join(' ')+'" fill="'+fillFor(e)+'"'+pen+'/>';
      else if((e.type==='line'||e.type==='arrow'||e.type==='freedraw'||e.type==='draw')&&points.length){
        const first=points[0],last=points[points.length-1],closed=points.length>2&&Math.hypot(first[0]-last[0],first[1]-last[1])<8;
        let path='M'+r2(first[0])+' '+r2(first[1]);
        if(e.roundness&&points.length>2&&e.type!=='freedraw'){
          // a smooth curve through every point
          for(let i=0;i<points.length-1;i++){const p0=points[i-1]||points[i],p1=points[i],p2=points[i+1],p3=points[i+2]||p2;path+='C'+[p1[0]+(p2[0]-p0[0])/6,p1[1]+(p2[1]-p0[1])/6,p2[0]-(p3[0]-p1[0])/6,p2[1]-(p3[1]-p1[1])/6,p2[0],p2[1]].map(r2).join(' ');}
        }else path+=points.slice(1).map(p=>'L'+r2(p[0])+' '+r2(p[1])).join('');
        s='<path d="'+path+'" fill="'+(closed?fillFor(e):'none')+'"'+(e.type==='freedraw'?pen.replace('stroke-width="'+sw+'"','stroke-width="'+r2(sw*2)+'"'):pen)+'/>';
        const head=(tip,from,kind)=>{
          if(!kind)return '';
          const a=Math.atan2(tip[1]-from[1],tip[0]-from[0]),len=Math.min(20,Math.max(8,Math.hypot(tip[0]-from[0],tip[1]-from[1])/2));
          const at=(t,l)=>r2(tip[0]-l*Math.cos(a+t))+' '+r2(tip[1]-l*Math.sin(a+t));
          if(kind==='dot'||kind==='circle')return '<circle cx="'+r2(tip[0])+'" cy="'+r2(tip[1])+'" r="'+r2(len/3)+'" fill="'+stroke+'"/>';
          if(kind==='bar')return '<path d="M'+at(Math.PI/2,len/2)+'L'+at(-Math.PI/2,len/2)+'" fill="none"'+pen+'/>';
          const tri=kind==='triangle';
          return '<path d="M'+at(.45,len)+'L'+r2(tip[0])+' '+r2(tip[1])+'L'+at(-.45,len)+(tri?'Z':'')+'" fill="'+(tri?stroke:'none')+'" stroke="'+stroke+'" stroke-width="'+sw+'" stroke-linecap="round" stroke-linejoin="round"/>';
        };
        if(points.length>1){s+=head(last,points[points.length-2],e.endArrowhead);s+=head(first,points[1],e.startArrowhead);}
      }else if(e.type==='text'){
        const size=Math.max(1,num(e.fontSize,20)),rows=String(e.text??'').split('\n'),align=e.textAlign;
        const family=e.fontFamily===3||e.fontFamily===8?'monospace':e.fontFamily===2||e.fontFamily===6||e.fontFamily===9?'Helvetica, Arial, sans-serif':'Virgil, \'Comic Sans MS\', cursive';
        s=lines(align==='center'?cx:align==='right'?x+w:x,y,rows,size,size*num(e.lineHeight,1.25),align==='center'?'middle':align==='right'?'end':'start',stroke,esc(family));
        // labels on arrows cover the line under them
        if(e.containerId&&/^(arrow|line)$/.test(byId.get(e.containerId)?.type))s='<rect x="'+r2(x-4)+'" y="'+r2(y)+'" width="'+r2(Math.abs(w)+8)+'" height="'+r2(Math.abs(h))+'" fill="'+background+'"/>'+s;
      }else if(e.type==='image'){
        const url=d.files?.[e.fileId]?.dataURL;
        if(typeof url==='string'&&/^data:image\/(png|jpeg|gif|webp|svg\+xml|bmp);base64,[A-Za-z0-9+/=\s]+$/.test(url))s='<image x="'+r2(x)+'" y="'+r2(y)+'" width="'+r2(Math.abs(w))+'" height="'+r2(Math.abs(h))+'" preserveAspectRatio="none" href="'+url+'"/>';
        else s='<rect x="'+r2(x)+'" y="'+r2(y)+'" width="'+r2(Math.abs(w))+'" height="'+r2(Math.abs(h))+'" fill="#eeeeee" stroke="#999999"/>';
      }else if(e.type==='frame'||e.type==='magicframe'){
        s='<rect x="'+r2(x)+'" y="'+r2(y)+'" width="'+r2(Math.abs(w))+'" height="'+r2(Math.abs(h))+'" rx="8" fill="none" stroke="#bbbbbb"/>'+lines(x,y-20,[String(e.name||'Frame')],14,18,'start','#999999','sans-serif');
        b.add(x,y-20);
      }else if(e.type==='selection')continue;
      else bad('This drawing uses an element type this page cannot draw yet ('+String(e.type).slice(0,30)+').');
      const opacity=Math.max(0,Math.min(100,num(e.opacity,100)))/100;
      parts.push('<g'+(opacity<1?' opacity="'+opacity+'"':'')+(angle?' transform="rotate('+r2(angle*180/Math.PI)+' '+r2(mx)+' '+r2(my)+')"':'')+'>'+s+'</g>');
    }
    if(!parts.length)bad('There is nothing this page can draw in that file.');
    const defs=[...patterns.values()].map(p=>'<pattern id="'+p.id+'" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><path d="M0 0V8'+(p.cross?'M0 0H8':'')+'" stroke="'+p.c+'" stroke-width="'+(p.cross?2.5:4)+'"/></pattern>').join('');
    return svg(b.get(),{parts,background},defs);
  }

  const CANVAS_COLORS={1:'#fb464c',2:'#e9973f',3:'#e0de71',4:'#44cf6e',5:'#53dfdd',6:'#a882ff'};
  function wrap(g,text,width){
    const out=[];
    for(const raw of String(text).split('\n')){
      let row='';
      for(const word of raw.split(/(\s+)/)){
        if(g.measureText(row+word).width<=width){row+=word;continue;}
        if(row.trim())out.push(row.trimEnd());
        row=word.trim()?word:'';
        while(g.measureText(row).width>width&&row.length>1){let n=1;while(n<row.length&&g.measureText(row.slice(0,n+1)).width<=width)n++;out.push(row.slice(0,n));row=row.slice(n);}
        if(out.length>500)return out;
      }
      out.push(row.trimEnd());
    }
    return out;
  }
  function readCanvas(d){
    if(!d||!Array.isArray(d.nodes))bad('This is not a JSON Canvas board.');
    const nodes=d.nodes.filter(n=>n&&typeof n.id==='string'&&[n.x,n.y,n.width,n.height].every(Number.isFinite));
    if(!nodes.length)bad('This board has no cards.');
    if(nodes.length>5000)bad('This board is too large to draw here.');
    return {nodes,edges:(Array.isArray(d.edges)?d.edges:[]).filter(Boolean),ids:new Map(nodes.map(n=>[n.id,n]))};
  }
  const content=n=>n.type==='text'?String(n.text??''):n.type==='file'?String(n.file??'')+String(n.subpath??''):n.type==='link'?String(n.url??''):n.type==='group'?String(n.label??''):'';
  const oneLine=n=>(content(n).split('\n').find(l=>l.trim())||n.type||'card').replace(/^#+\s*/,'').slice(0,60);
  function markdown(d){
    const c=readCanvas(d),out=[];
    const groups=c.nodes.filter(n=>n.type==='group').sort((a,b)=>a.width*a.height-b.width*b.height);
    const home=n=>groups.find(g=>g!==n&&n.x>=g.x&&n.y>=g.y&&n.x+n.width<=g.x+g.width&&n.y+n.height<=g.y+g.height);
    const order=(a,b)=>a.y-b.y||a.x-b.x,cards=c.nodes.filter(n=>n.type!=='group').sort(order);
    const card=n=>n.type==='link'?'<'+content(n)+'>':n.type==='file'?'File: `'+content(n)+'`':content(n);
    for(const g of [null,...groups.slice().sort(order)]){
      const mine=cards.filter(n=>(home(n)||null)===g);
      if(g)out.push('## '+(g.label||'Group'));
      out.push(...mine.map(card));
    }
    const links=c.edges.filter(e=>c.ids.has(e.fromNode)&&c.ids.has(e.toNode));
    if(links.length)out.push('## Connections',links.map(e=>'- '+oneLine(c.ids.get(e.fromNode))+' → '+oneLine(c.ids.get(e.toNode))+(e.label?' ('+e.label+')':'')).join('\n'));
    return out.join('\n\n')+'\n';
  }
  function canvasSvg(d){
    const c=readCanvas(d),g=document.createElement('canvas').getContext('2d'),parts=[],b=box();
    g.font='14px sans-serif';
    for(const n of c.nodes){b.add(n.x,n.y-(n.type==='group'?26:0));b.add(n.x+n.width,n.y+n.height);}
    const tint=v=>CANVAS_COLORS[v]||color(v,'#8a8a8a');
    const rect=(n,extra)=>'<rect x="'+r2(n.x)+'" y="'+r2(n.y)+'" width="'+r2(Math.abs(n.width))+'" height="'+r2(Math.abs(n.height))+'" rx="8" '+extra+'/>';
    for(const n of c.nodes.filter(n=>n.type==='group'))parts.push(rect(n,'fill="'+tint(n.color)+'" fill-opacity="0.08" stroke="'+tint(n.color)+'" stroke-width="2"')+lines(n.x+4,n.y-24,[String(n.label??'')],16,20,'start','#333333','sans-serif'));
    const anchor=(n,side,other)=>{
      if(!['top','bottom','left','right'].includes(side)){const dx=other.x+other.width/2-n.x-n.width/2,dy=other.y+other.height/2-n.y-n.height/2;side=Math.abs(dx)>Math.abs(dy)?(dx>0?'right':'left'):(dy>0?'bottom':'top');}
      const v={top:[0,-1],bottom:[0,1],left:[-1,0],right:[1,0]}[side];
      return {p:[n.x+n.width*(v[0]+1)/2,n.y+n.height*(v[1]+1)/2],v};
    };
    for(const e of c.edges){
      const a=c.ids.get(e.fromNode),z=c.ids.get(e.toNode);if(!a||!z)continue;
      const s=anchor(a,e.fromSide,z),t=anchor(z,e.toSide,a),k=Math.max(30,Math.hypot(t.p[0]-s.p[0],t.p[1]-s.p[1])/3),stroke=e.color?tint(e.color):'#8a8a8a';
      const c1=[s.p[0]+s.v[0]*k,s.p[1]+s.v[1]*k],c2=[t.p[0]+t.v[0]*k,t.p[1]+t.v[1]*k];
      b.add(...c1);b.add(...c2);
      parts.push('<path d="M'+s.p.map(r2).join(' ')+'C'+[...c1,...c2,...t.p].map(r2).join(' ')+'" fill="none" stroke="'+stroke+'" stroke-width="2"/>');
      const head=q=>'<path d="M'+q.p.map(r2).join(' ')+'L'+[q.p[0]+q.v[0]*10-q.v[1]*6,q.p[1]+q.v[1]*10+q.v[0]*6,q.p[0]+q.v[0]*10+q.v[1]*6,q.p[1]+q.v[1]*10-q.v[0]*6].map(r2).join(' ')+'Z" fill="'+stroke+'"/>';
      if(e.toEnd!=='none')parts.push(head(t));
      if(e.fromEnd==='arrow')parts.push(head(s));
      if(e.label)parts.push(lines((s.p[0]+3*c1[0]+3*c2[0]+t.p[0])/8,(s.p[1]+3*c1[1]+3*c2[1]+t.p[1])/8-10,[String(e.label)],13,17,'middle','#222222','sans-serif'));
    }
    for(const n of c.nodes.filter(n=>n.type!=='group')){
      const rows=wrap(g,content(n),Math.max(20,n.width-24)),room=Math.max(1,Math.floor((n.height-16)/20));
      if(rows.length>room){rows.length=room;rows[room-1]+=' …';}
      parts.push(rect(n,'fill="#ffffff" stroke="'+(n.color?tint(n.color):'#b5b5b5')+'" stroke-width="2"')+lines(n.x+12,n.y+10,rows,14,20,'start','#222222','sans-serif'));
    }
    return svg(b.get(),{parts,background:'#fafafa'});
  }
  async function raster(pic){
    const scale=Math.min(1,8000/pic.w,8000/pic.h,Math.sqrt(24e6/(pic.w*pic.h)));
    const url=URL.createObjectURL(new Blob([pic.text],{type:'image/svg+xml'}));
    try{
      const img=new Image();img.src=url;await img.decode().catch(()=>bad('This drawing could not be rendered. Try SVG instead.'));
      const c=document.createElement('canvas');c.width=Math.max(1,Math.round(pic.w*scale));c.height=Math.max(1,Math.round(pic.h*scale));
      c.getContext('2d').drawImage(img,0,0,c.width,c.height);
      return await new Promise((ok,no)=>c.toBlob(v=>v?ok(v):no(Error('This drawing is too large for a PNG. Try SVG instead.')),'image/png'));
    }finally{URL.revokeObjectURL(url);}
  }
  window.ConvertBoard=async function(file,ext,target){
    if(file.size>LIMIT)bad('This file is too large to read here.');
    let d;try{d=JSON.parse((await file.text()).replace(/^\uFEFF/,''));}catch(e){bad('This file is damaged: it is not valid JSON.');}
    if(ext==='canvas'&&target==='md')return new Blob([markdown(d)],{type:'text/markdown'});
    const pic=ext==='canvas'?canvasSvg(d):excalidraw(d);
    return target==='svg'?new Blob([pic.text],{type:'image/svg+xml'}):raster(pic);
  };
})();
