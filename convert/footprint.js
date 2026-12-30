// KiCad footprints (.kicad_mod) drawn to SVG or PNG, or listed as a pad table in CSV.
(function(){
  const bad=m=>{throw Error(m||'This is not a readable KiCad footprint.');};
  function parse(src){
    const re=/\(|\)|"((?:[^"\\]|\\.)*)"|[^\s()"]+/g;
    const stack=[[]];let m,n=0;
    while((m=re.exec(src))){
      if(m[0]==='('){const l=[];stack[stack.length-1].push(l);stack.push(l);if(stack.length>60)bad();}
      else if(m[0]===')'){if(stack.length<2)bad();stack.pop();}
      else stack[stack.length-1].push(m[1]!==undefined?m[1].replace(/\\(.)/g,(_,c)=>c==='n'?'\n':c):m[0]);
      if(++n>2e6)bad('This footprint is too large.');
    }
    if(stack.length!==1)bad('This footprint file is cut short.');
    return stack[0][0];
  }
  const all=(n,k)=>n.filter(c=>Array.isArray(c)&&c[0]===k),one=(n,k)=>n.find(c=>Array.isArray(c)&&c[0]===k);
  const num=(v,d)=>{const x=Number(v);return Number.isFinite(x)?x:d||0;};
  const xy=(n,k)=>{const e=one(n,k);return e?[num(e[1]),num(e[2])]:[0,0];};
  const flag=(n,w)=>n.includes(w)||(one(n,w)&&one(n,w)[1]==='yes');
  const layers=n=>{const l=one(n,'layers')||one(n,'layer');return l?l.slice(1):[];};
  const esc=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c])).replace(/[\u0000-\u0008\u000b-\u001f]/g,'');
  const f=v=>+v.toFixed(4);
  function arc(e){
    let s=xy(e,'start'),end=xy(e,'end'),mid=one(e,'mid')?xy(e,'mid'):null,centre,r,sweep,a0;
    if(mid){
      const [ax,ay]=s,[bx,by]=mid,[cx,cy]=end,d=2*(ax*(by-cy)+bx*(cy-ay)+cx*(ay-by));
      if(Math.abs(d)<1e-9)return {points:[s,mid,end]};
      const sq=(x,y)=>x*x+y*y;
      centre=[(sq(ax,ay)*(by-cy)+sq(bx,by)*(cy-ay)+sq(cx,cy)*(ay-by))/d,(sq(ax,ay)*(cx-bx)+sq(bx,by)*(ax-cx)+sq(cx,cy)*(bx-ax))/d];
      a0=Math.atan2(ay-centre[1],ax-centre[0]);
      const rel=p=>{let a=Math.atan2(p[1]-centre[1],p[0]-centre[0])-a0;while(a<0)a+=2*Math.PI;return a%(2*Math.PI);};
      sweep=rel(end);if(rel(mid)>sweep)sweep-=2*Math.PI;
    }else{
      // older files give the centre as "start", the first point as "end" and a sweep angle
      centre=s;s=end;a0=Math.atan2(s[1]-centre[1],s[0]-centre[0]);sweep=num(one(e,'angle')?.[1])*Math.PI/180;
    }
    r=Math.hypot(s[0]-centre[0],s[1]-centre[1]);
    const n=Math.max(4,Math.ceil(Math.abs(sweep)/(Math.PI/36)));
    return {points:Array.from({length:n+1},(_,i)=>[centre[0]+r*Math.cos(a0+sweep*i/n),centre[1]+r*Math.sin(a0+sweep*i/n)])};
  }
  const points=e=>{const p=one(e,'pts');if(!p)return [];const out=[];for(const c of p.slice(1)){if(c[0]==='xy')out.push([num(c[1]),num(c[2])]);else if(c[0]==='arc')out.push(...arc(c).points);}return out;};
  // a drawing item (fp_* in the footprint, gr_* inside a custom pad) as shape data
  function shape(e){
    const kind=e[0].slice(3),stroke=one(e,'stroke'),width=num((stroke&&one(stroke,'width')||one(e,'width'))?.[1]);
    const fill=one(e,'fill'),filled=!!fill&&!['no','none'].includes(Array.isArray(fill[1])?fill[1][1]:fill[1]);
    if(kind==='line')return {kind:'path',pts:[xy(e,'start'),xy(e,'end')],width};
    if(kind==='rect'){const a=xy(e,'start'),b=xy(e,'end');return {kind:'path',pts:[a,[b[0],a[1]],b,[a[0],b[1]]],closed:true,filled,width};}
    if(kind==='circle'){const c=xy(e,'center'),p=xy(e,'end');return {kind:'circle',c,r:Math.hypot(p[0]-c[0],p[1]-c[1]),filled,width};}
    if(kind==='arc')return {kind:'path',pts:arc(e).points,width};
    if(kind==='poly')return {kind:'path',pts:points(e),closed:true,filled:fill?filled:true,width};
    if(kind==='curve')return {kind:'curve',pts:points(e),width};
    return null;
  }
  function read(text){
    const root=parse(text.replace(/^\uFEFF/,''));
    if(!Array.isArray(root)||(root[0]!=='footprint'&&root[0]!=='module'))bad();
    const shapes=[],pads=[],texts=[];
    for(const e of root){
      if(!Array.isArray(e))continue;
      if(/^fp_(line|rect|circle|arc|poly|curve)$/.test(e[0])){const s=shape(e);if(s)shapes.push({...s,layer:layers(e)[0]||''});}
      else if(e[0]==='fp_text'||e[0]==='property'){
        const at=one(e,'at');if(!at||flag(e,'hide')||(one(e,'effects')&&flag(one(e,'effects'),'hide')))continue;
        const font=one(one(e,'effects')||[],'font')||[],size=one(font,'size');
        let value=String(e[2]??'');
        texts.push({value,x:num(at[1]),y:num(at[2]),angle:num(at[3]),size:size?num(size[1],1):1,layer:layers(e)[0]||''});
      }else if(e[0]==='pad'){
        const at=one(e,'at')||[],size=one(e,'size')||[],drill=one(e,'drill');
        const p={number:String(e[1]??''),type:String(e[2]||''),shape:String(e[3]||''),x:num(at[1]),y:num(at[2]),angle:num(at[3]),w:num(size[1]),h:num(size[2]),layers:layers(e),drillW:0,drillH:0,dx:0,dy:0,
          rratio:num(one(e,'roundrect_rratio')?.[1],0.25),chamfer:num(one(e,'chamfer_ratio')?.[1]),corners:(one(e,'chamfer')||[]).slice(1),delta:one(e,'rect_delta'),primitives:[]};
        if(drill){const oval=drill[1]==='oval',i=oval?2:1;if(!Array.isArray(drill[i])){p.drillW=num(drill[i]);p.drillH=oval?num(drill[i+1],p.drillW):p.drillW;}const o=one(drill,'offset');if(o){p.dx=num(o[1]);p.dy=num(o[2]);}}
        if(p.shape==='custom'){p.anchor=one(one(e,'options')||[],'anchor')?.[1]||'circle';for(const g of (one(e,'primitives')||[]).slice(1)){const s=shape(g);if(s)p.primitives.push(s);}}
        pads.push(p);
      }
    }
    if(!pads.length&&!shapes.length)bad('This footprint has nothing to draw.');
    const name=String(root[1]||'footprint');
    for(const t of texts)t.value=t.value.replace(/\$\{REFERENCE\}|%R/g,'REF**').replace(/\$\{VALUE\}|%V/g,name);
    return {name,shapes,pads,texts};
  }
  const COLOUR={'F.Cu':'#c83434','B.Cu':'#4d7fc4','F.SilkS':'#f2eda1','F.Silkscreen':'#f2eda1','B.SilkS':'#e8b2a7','B.Silkscreen':'#e8b2a7','F.Fab':'#8f8f8f','B.Fab':'#58708a','F.CrtYd':'#ff26e2','F.Courtyard':'#ff26e2','B.CrtYd':'#26e9ff','B.Courtyard':'#26e9ff','Edge.Cuts':'#d0d2cd','Dwgs.User':'#c2c2c2','Cmts.User':'#5994dc'};
  const ORDER=['B.Cu','B.Fab','B.CrtYd','B.Courtyard','B.SilkS','B.Silkscreen','Dwgs.User','Cmts.User','Edge.Cuts','F.Fab','F.CrtYd','F.Courtyard','F.Cu','F.SilkS','F.Silkscreen'];
  const path=(pts,closed)=>'M'+pts.map(p=>f(p[0])+' '+f(p[1])).join('L')+(closed?'Z':'');
  function draw(s,colour){
    const st=' stroke="'+colour+'" stroke-width="'+f(s.width||(s.filled?0:0.05))+'" stroke-linecap="round" stroke-linejoin="round" fill="'+(s.filled?colour:'none')+'"';
    if(s.kind==='circle')return '<circle cx="'+f(s.c[0])+'" cy="'+f(s.c[1])+'" r="'+f(s.r)+'"'+st+'/>';
    if(s.kind==='curve'&&s.pts.length===4){const p=s.pts.map(q=>f(q[0])+' '+f(q[1]));return '<path d="M'+p[0]+'C'+p[1]+' '+p[2]+' '+p[3]+'"'+st+'/>';}
    return s.pts.length?'<path d="'+path(s.pts,s.closed)+'"'+st+'/>':'';
  }
  function padShape(p,colour){
    const w=p.w,h=p.h,x=-w/2+p.dx,y=-h/2+p.dy,fill=' fill="'+colour+'"';
    const rect=rx=>'<rect x="'+f(x)+'" y="'+f(y)+'" width="'+f(w)+'" height="'+f(h)+'" rx="'+f(rx)+'"'+fill+'/>';
    if(p.shape==='circle')return '<circle cx="'+f(p.dx)+'" cy="'+f(p.dy)+'" r="'+f(w/2)+'"'+fill+'/>';
    if(p.shape==='oval')return rect(Math.min(w,h)/2);
    if(p.shape==='roundrect'&&!p.corners.length)return rect(Math.min(w,h)*p.rratio);
    if(p.shape==='roundrect'){
      // chamfered corners, with the remaining corners rounded
      const c=Math.min(w,h)*p.chamfer,r=Math.min(w,h)*p.rratio,X=x+w,Y=y+h;
      const corner=(name,px,py,ax,ay,bx,by)=>p.corners.includes(name)?'L'+f(px+ax*c)+' '+f(py+ay*c)+'L'+f(px+bx*c)+' '+f(py+by*c):'L'+f(px+ax*r)+' '+f(py+ay*r)+'Q'+f(px)+' '+f(py)+' '+f(px+bx*r)+' '+f(py+by*r);
      return '<path d="M'+f(x+w/2)+' '+f(y)+corner('top_right',X,y,-1,0,0,1)+corner('bottom_right',X,Y,0,-1,-1,0)+corner('bottom_left',x,Y,1,0,0,-1)+corner('top_left',x,y,0,1,1,0)+'Z"'+fill+'/>';
    }
    if(p.shape==='trapezoid'){
      const dy=p.delta?num(p.delta[1])/2:0,dx=p.delta?num(p.delta[2])/2:0,a=w/2,b=h/2;
      return '<path d="'+path([[-a-dy,b+dx],[a+dy,b-dx],[a-dy,-b+dx],[-a+dy,-b-dx]].map(q=>[q[0]+p.dx,q[1]+p.dy]),true)+'"'+fill+'/>';
    }
    if(p.shape==='custom')return (p.anchor==='rect'?rect(0):'<circle cx="'+f(p.dx)+'" cy="'+f(p.dy)+'" r="'+f(w/2)+'"'+fill+'/>')+'<g transform="translate('+f(p.dx)+' '+f(p.dy)+')">'+p.primitives.map(s=>draw(s,colour)).join('')+'</g>';
    return rect(0);
  }
  function svg(m){
    let lo=[Infinity,Infinity],hi=[-Infinity,-Infinity];
    const grow=(x,y,r)=>{r=r||0;lo=[Math.min(lo[0],x-r),Math.min(lo[1],y-r)];hi=[Math.max(hi[0],x+r),Math.max(hi[1],y+r)];};
    for(const s of m.shapes){if(s.kind==='circle')grow(s.c[0],s.c[1],s.r+s.width);else for(const p of s.pts)grow(p[0],p[1],s.width);}
    for(const p of m.pads){
      const a=-p.angle*Math.PI/180,R=(x,y)=>grow(p.x+x*Math.cos(a)-y*Math.sin(a),p.y+x*Math.sin(a)+y*Math.cos(a));
      for(const sx of [-1,1])for(const sy of [-1,1])R(p.dx+sx*p.w/2,p.dy+sy*p.h/2);
      for(const s of p.primitives){if(s.kind==='circle')R(p.dx+s.c[0]+s.r,p.dy+s.c[1]+s.r);else for(const q of s.pts)R(p.dx+q[0],p.dy+q[1]);}
    }
    for(const t of m.texts){const half=t.value.length*t.size*0.4,upright=Math.abs(t.angle%180)===90;grow(t.x-(upright?t.size:half),t.y-(upright?half:t.size));grow(t.x+(upright?t.size:half),t.y+(upright?half:t.size));}
    if(!(hi[0]>=lo[0]))bad();
    const pad=Math.max(0.5,(hi[0]-lo[0])*0.03),x=lo[0]-pad,y=lo[1]-pad,w=hi[0]-lo[0]+2*pad,h=hi[1]-lo[1]+2*pad;
    const scale=Math.min(120,1600/Math.max(w,h));
    const parts=['<rect x="'+f(x)+'" y="'+f(y)+'" width="'+f(w)+'" height="'+f(h)+'" fill="#001023"/>'];
    const rank=l=>{const i=ORDER.indexOf(l);return i<0?0:i;};
    const drawn=m.shapes.filter(s=>!/\.(Mask|Paste|Adhes|Adhesive)$/.test(s.layer));
    const layer=l=>drawn.filter(s=>s.layer===l).map(s=>draw(s,COLOUR[l]||'#999999')).join('');
    const names=[...new Set(drawn.map(s=>s.layer))].sort((a,b)=>rank(a)-rank(b));
    for(const l of names)if(!l.startsWith('F.Silk'))parts.push(layer(l));
    const place=(p,body)=>'<g transform="translate('+f(p.x)+' '+f(p.y)+') rotate('+f(-p.angle)+')">'+body+'</g>';
    const copper=p=>p.type.includes('thru_hole')?'#c2a14a':p.layers.some(l=>l==='F.Cu'||l==='*.Cu'||l==='F&B.Cu')?'#c83434':p.layers.includes('B.Cu')?'#4d7fc4':null;
    for(const p of m.pads){
      const colour=copper(p);
      if(p.type==='np_thru_hole')parts.push(place(p,padShape(p,'#2bb5b5')));
      else if(colour)parts.push(place(p,padShape(p,colour)));
      if(p.drillW)parts.push(place(p,'<rect x="'+f(-p.drillW/2)+'" y="'+f(-p.drillH/2)+'" width="'+f(p.drillW)+'" height="'+f(p.drillH)+'" rx="'+f(Math.min(p.drillW,p.drillH)/2)+'" fill="#001023"/>'));
    }
    for(const l of names)if(l.startsWith('F.Silk'))parts.push(layer(l));
    const word=(x,y,size,colour,value,angle)=>'<text x="'+f(x)+'" y="'+f(y)+'" font-size="'+f(size)+'" fill="'+colour+'" text-anchor="middle" dominant-baseline="central"'+(angle?' transform="rotate('+f(angle)+' '+f(x)+' '+f(y)+')"':'')+'>'+esc(value)+'</text>';
    for(const p of m.pads)if(p.number&&p.type!=='np_thru_hole'&&copper(p)&&p.w){const small=Math.min(p.w,p.h);parts.push(word(p.x,p.y,Math.min(small*0.6,Math.max(p.w,p.h)/Math.max(2,p.number.length)),'#ffffff',p.number,0));}
    for(const t of m.texts){let a=((-t.angle%180)+180)%180;if(a>90)a-=180;parts.push(word(t.x,t.y,t.size*1.1,COLOUR[t.layer]||'#999999',t.value,a));}
    return {w:Math.round(w*scale),h:Math.round(h*scale),xml:'<svg xmlns="http://www.w3.org/2000/svg" width="'+Math.round(w*scale)+'" height="'+Math.round(h*scale)+'" viewBox="'+[f(x),f(y),f(w),f(h)].join(' ')+'" font-family="Arial, sans-serif">'+parts.join('')+'</svg>'};
  }
  const cell=v=>{let s=String(v);if(/^[=+\-@\t\r]/.test(s)&&!Number.isFinite(+s))s="'"+s;return /[",\r\n]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s;};
  const csv=m=>'pad,type,shape,x_mm,y_mm,rotation_deg,width_mm,height_mm,drill_width_mm,drill_height_mm,layers\n'+m.pads.map(p=>[p.number,p.type,p.shape,p.x,p.y,p.angle,p.w,p.h,p.drillW||'',p.drillH||'',p.layers.join(' ')].map(cell).join(',')).join('\n')+'\n';
  window.ConvertFootprint=async function(file,target){
    if(file.size>8*1024*1024)bad('This footprint is too large (8 MB limit).');
    const m=read(await file.text());
    if(target==='csv'){if(!m.pads.length)bad('This footprint has no pads to list.');return new Blob([csv(m)],{type:'text/csv'});}
    const d=svg(m);
    if(target==='svg')return new Blob([d.xml],{type:'image/svg+xml'});
    const img=new Image();
    await new Promise((res,rej)=>{img.onload=res;img.onerror=()=>rej(Error('This drawing could not be turned into a picture. Try SVG.'));img.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(d.xml);});
    const c=document.createElement('canvas');c.width=d.w;c.height=d.h;c.getContext('2d').drawImage(img,0,0,d.w,d.h);
    return await new Promise((res,rej)=>c.toBlob(b=>b?res(b):rej(Error('This picture could not be saved.')),'image/png'));
  };
})();
