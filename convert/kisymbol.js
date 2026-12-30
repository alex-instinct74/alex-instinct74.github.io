// KiCad symbol libraries (.kicad_sym): a drawing sheet in SVG or PNG, or a pin table in CSV.
(function(){
  const bad=m=>{throw Error(m||'This is not a readable KiCad symbol library.');};
  function parse(src){
    const re=/\(|\)|"((?:[^"\\]|\\.)*)"|[^\s()"]+/g;
    const stack=[[]];let m,n=0;
    while((m=re.exec(src))){
      if(m[0]==='('){const l=[];stack[stack.length-1].push(l);stack.push(l);if(stack.length>60)bad();}
      else if(m[0]===')'){if(stack.length<2)bad();stack.pop();}
      else stack[stack.length-1].push(m[1]!==undefined?m[1].replace(/\\(.)/g,(_,c)=>c==='n'?'\n':c):m[0]);
      if(++n>6e6)bad('This library is too large.');
    }
    if(stack.length!==1)bad('This library file is cut short.');
    return stack[0][0];
  }
  const all=(n,k)=>n.filter(c=>Array.isArray(c)&&c[0]===k),one=(n,k)=>n.find(c=>Array.isArray(c)&&c[0]===k);
  const num=(v,d)=>{const x=Number(v);return Number.isFinite(x)?x:d||0;};
  // symbol coordinates point up; drawings point down
  const xy=(n,k)=>{const e=one(n,k);return e?[num(e[1]),-num(e[2])]:[0,0];};
  const hidden=n=>!!n&&(n.includes('hide')||one(n,'hide')?.[1]==='yes');
  const esc=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c])).replace(/[\u0000-\u0008\u000b-\u001f]/g,'');
  const f=v=>+v.toFixed(3);
  function read(text){
    const root=parse(text.replace(/^\uFEFF/,''));
    if(!Array.isArray(root)||root[0]!=='kicad_symbol_lib')bad();
    const byName=new Map(all(root,'symbol').map(s=>[String(s[1]),s]));
    if(!byName.size)bad('This library holds no symbols.');
    return [...byName].map(([name,own])=>{
      let base=own;for(let i=0;i<8&&one(base,'extends');i++)base=byName.get(String(one(base,'extends')[1]))||bad('A symbol extends another that is not in this library.');
      const prop=(s,k)=>String(all(s,'property').find(p=>p[1]===k)?.[2]??'');
      const units=new Map();const baseName=String(base[1]);
      for(const child of all(base,'symbol')){
        const m=/_(\d+)_(\d+)$/.exec(String(child[1]).slice(baseName.length));
        const unit=m?+m[1]:0,style=m?+m[2]:0;if(style>1)continue; // alternate (De Morgan) body style is skipped
        if(!units.has(unit))units.set(unit,[]);units.get(unit).push(...child.slice(2).filter(Array.isArray));
      }
      const common=units.get(0)||[],numbered=[...units.keys()].filter(u=>u>0).sort((a,b)=>a-b);
      const views=numbered.length?numbered.map(u=>({unit:u,items:[...common,...units.get(u)]})):[{unit:0,items:common}];
      const names=one(base,'pin_names'),numbers=one(base,'pin_numbers');
      return {name,reference:prop(own,'Reference'),description:prop(own,'Description')||prop(own,'ki_description'),footprint:prop(own,'Footprint'),datasheet:prop(own,'Datasheet'),
        views,units:numbered.length,common,perUnit:numbered.map(u=>({unit:u,items:units.get(u)})),
        nameOffset:names&&one(names,'offset')?num(one(names,'offset')[1]):0.508,hideNames:hidden(names),hideNumbers:hidden(numbers)};
    });
  }
  const pin=p=>{const at=one(p,'at')||[];return {type:String(p[1]),shape:String(p[2]),x:num(at[1]),y:num(at[2]),angle:num(at[3]),length:num(one(p,'length')?.[1],2.54),name:String(one(p,'name')?.[1]??''),number:String(one(p,'number')?.[1]??''),hidden:hidden(p)};};
  function arcPath(e){
    const s=xy(e,'start'),m=xy(e,'mid'),end=xy(e,'end');
    const [ax,ay]=s,[bx,by]=m,[cx,cy]=end,d=2*(ax*(by-cy)+bx*(cy-ay)+cx*(ay-by));
    if(Math.abs(d)<1e-9)return [s,m,end];
    const q=(x,y)=>x*x+y*y,o=[(q(ax,ay)*(by-cy)+q(bx,by)*(cy-ay)+q(cx,cy)*(ay-by))/d,(q(ax,ay)*(cx-bx)+q(bx,by)*(ax-cx)+q(cx,cy)*(bx-ax))/d];
    const a0=Math.atan2(ay-o[1],ax-o[0]),rel=p=>{const a=Math.atan2(p[1]-o[1],p[0]-o[0])-a0;return ((a%(2*Math.PI))+2*Math.PI)%(2*Math.PI);};
    let sweep=rel(end);if(rel(m)>sweep)sweep-=2*Math.PI;
    const r=Math.hypot(ax-o[0],ay-o[1]),n=Math.max(4,Math.ceil(Math.abs(sweep)/(Math.PI/36)));
    return Array.from({length:n+1},(_,i)=>[o[0]+r*Math.cos(a0+sweep*i/n),o[1]+r*Math.sin(a0+sweep*i/n)]);
  }
  // one unit of one symbol, with the box it covers
  function drawView(sym,items){
    let lo=[-1,-1],hi=[1,1];const grow=(x,y)=>{lo=[Math.min(lo[0],x),Math.min(lo[1],y)];hi=[Math.max(hi[0],x),Math.max(hi[1],y)];};
    const back=[],front=[];
    const word=(x,y,value,colour,anchor,angle,size)=>{
      const len=value.length*size*0.62,dir=anchor==='start'?[0,len]:anchor==='end'?[-len,0]:[-len/2,len/2];
      if(angle){grow(x-size,y-dir[1]);grow(x+size,y-dir[0]);}else{grow(x+dir[0],y-size);grow(x+dir[1],y+size);}
      // a name written as ~{X} is drawn with a bar over it
      const over=/~\{([^}]*)\}/g;let body='',last=0,m;
      while((m=over.exec(value))){body+=esc(value.slice(last,m.index))+'<tspan text-decoration="overline">'+esc(m[1])+'</tspan>';last=over.lastIndex;}
      body+=esc(value.slice(last));
      front.push('<text x="'+f(x)+'" y="'+f(y)+'" font-size="'+size+'" fill="'+colour+'" text-anchor="'+anchor+'"'+(angle?' transform="rotate(-90 '+f(x)+' '+f(y)+')"':'')+'>'+body+'</text>');
    };
    const style=e=>{
      const w=num(one(one(e,'stroke')||[],'width')?.[1])||0.152,t=one(one(e,'fill')||[],'type')?.[1];
      return {w,fill:t==='background'?'#ffffc2':t==='outline'?'#840000':'none'};
    };
    const add=(st,tag)=>(st.fill==='#ffffc2'?back:front).push(tag+' stroke="#840000" stroke-width="'+f(st.w)+'" stroke-linecap="round" stroke-linejoin="round" fill="'+st.fill+'"/>');
    const path=(pts,close)=>{for(const p of pts)grow(p[0],p[1]);return '<path d="M'+pts.map(p=>f(p[0])+' '+f(p[1])).join('L')+(close?'Z':'')+'"';};
    for(const e of items){
      const k=e[0];
      if(k==='rectangle'){const a=xy(e,'start'),b=xy(e,'end');add(style(e),path([a,[b[0],a[1]],b,[a[0],b[1]]],true));}
      else if(k==='circle'){const c=xy(e,'center'),r=num(one(e,'radius')?.[1]);grow(c[0]-r,c[1]-r);grow(c[0]+r,c[1]+r);add(style(e),'<circle cx="'+f(c[0])+'" cy="'+f(c[1])+'" r="'+f(r)+'"');}
      else if(k==='arc'){add(style(e),path(arcPath(e)));}
      else if(k==='polyline'||k==='bezier'){const pts=(one(e,'pts')||[]).slice(1).map(p=>[num(p[1]),-num(p[2])]);if(!pts.length)continue;
        if(k==='bezier'&&pts.length===4){for(const p of pts)grow(p[0],p[1]);const s=pts.map(p=>f(p[0])+' '+f(p[1]));add(style(e),'<path d="M'+s[0]+'C'+s[1]+' '+s[2]+' '+s[3]+'"');}else add(style(e),path(pts));}
      else if(k==='text'){const at=one(e,'at')||[],size=num(one(one(one(e,'effects')||[],'font')||[],'size')?.[1],1.27);if(!hidden(one(e,'effects')))word(num(at[1]),-num(at[2]),String(e[1]),'#000084','middle',Math.abs(num(at[3]))>=900||Math.abs(num(at[3]))===90,size);}
      else if(k==='pin'){
        const p=pin(e);if(p.hidden)continue;
        const rad=p.angle*Math.PI/180,dx=Math.round(Math.cos(rad)),dy=-Math.round(Math.sin(rad)),x=p.x,y=-p.y,ex=x+dx*p.length,ey=y+dy*p.length,up=!!dy;
        grow(x,y);grow(ex,ey);
        const inverted=/inverted/.test(p.shape),r=0.508;
        front.push('<path d="M'+f(x)+' '+f(y)+'L'+f(ex-(inverted?2*r*dx:0))+' '+f(ey-(inverted?2*r*dy:0))+'" stroke="#840000" stroke-width="0.152" fill="none"/>');
        if(inverted)front.push('<circle cx="'+f(ex-r*dx)+'" cy="'+f(ey-r*dy)+'" r="'+r+'" stroke="#840000" stroke-width="0.152" fill="#fff"/>');
        if(/clock/.test(p.shape))front.push('<path d="M'+f(ex+dy*0.6)+' '+f(ey+dx*0.6)+'L'+f(ex+dx*0.9)+' '+f(ey+dy*0.9)+'L'+f(ex-dy*0.6)+' '+f(ey-dx*0.6)+'" stroke="#840000" stroke-width="0.152" fill="none"/>');
        if(p.type==='no_connect')front.push('<path d="M'+f(x-.4)+' '+f(y-.4)+'l.8 .8m0-.8l-.8 .8" stroke="#000084" stroke-width="0.12"/>');
        const inside=sym.nameOffset>0,mx=(x+ex)/2,my=(y+ey)/2;
        if(p.name&&p.name!=='~'&&!sym.hideNames){
          if(inside){const o=sym.nameOffset+0.1;
            if(up)word(ex+0.4,ey+dy*o,p.name,'#006464',dy<0?'start':'end',true,1.1);else word(ex+dx*o,ey+0.4,p.name,'#006464',dx>0?'start':'end',false,1.1);}
          else if(up)word(mx+1.1,my,p.name,'#006464','middle',true,1.1);else word(mx,my+1.2,p.name,'#006464','middle',false,1.1);
        }
        if(p.number&&!sym.hideNumbers){if(up)word(mx-0.25,my,p.number,'#a90000','middle',true,0.9);else word(mx,my-0.25,p.number,'#a90000','middle',false,0.9);}
      }
    }
    return {body:back.join('')+front.join(''),lo,hi,word};
  }
  const LIMIT=48;
  function sheet(symbols){
    const cells=[];
    for(const s of symbols){for(const v of s.views){if(cells.length>=LIMIT)break;const d=drawView(s,v.items);cells.push({title:s.name+(s.units>1?' ('+(v.unit<=26?String.fromCharCode(64+v.unit):v.unit)+')':''),d});}}
    const total=symbols.reduce((n,s)=>n+s.views.length,0);
    const cw=Math.max(...cells.map(c=>Math.max(c.d.hi[0]-c.d.lo[0],c.title.length*1.1)))+3,ch=Math.max(...cells.map(c=>c.d.hi[1]-c.d.lo[1]))+6;
    const cols=Math.max(1,Math.min(cells.length,Math.round(Math.sqrt(cells.length*ch/cw*1.3)))),rows=Math.ceil(cells.length/cols);
    const foot=total>cells.length?4:0,W=cols*cw,H=rows*ch+foot;
    const parts=cells.map((c,i)=>{
      const x=(i%cols)*cw,y=Math.floor(i/cols)*ch,w=c.d.hi[0]-c.d.lo[0],h=c.d.hi[1]-c.d.lo[1];
      return '<g transform="translate('+f(x+(cw-w)/2-c.d.lo[0])+' '+f(y+4+(ch-6-h)/2-c.d.lo[1])+')">'+c.d.body+'</g><text x="'+f(x+cw/2)+'" y="'+f(y+2.5)+'" font-size="1.7" font-weight="bold" text-anchor="middle" fill="#111">'+esc(c.title)+'</text>';
    });
    if(foot)parts.push('<text x="'+f(W/2)+'" y="'+f(H-1.5)+'" font-size="1.7" text-anchor="middle" fill="#555">Showing the first '+cells.length+' of '+total+' drawings. The CSV lists every pin.</text>');
    const scale=Math.min(16,4000/Math.max(W,H)),pw=Math.round(W*scale),ph=Math.round(H*scale);
    return {w:pw,h:ph,xml:'<svg xmlns="http://www.w3.org/2000/svg" width="'+pw+'" height="'+ph+'" viewBox="0 0 '+f(W)+' '+f(H)+'" font-family="Arial, sans-serif"><rect width="100%" height="100%" fill="#fff"/>'+parts.join('')+'</svg>'};
  }
  const cell=v=>{let s=String(v);if(/^[=+\-@\t\r]/.test(s)&&!Number.isFinite(+s))s="'"+s;return /[",\r\n]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s;};
  function csv(symbols){
    const out=['symbol,reference,unit,pin_number,pin_name,electrical_type,graphic_style,hidden,x_mm,y_mm,rotation_deg,footprint'];
    for(const s of symbols){
      for(const g of [{unit:0,items:s.common},...s.perUnit])for(const e of g.items){
        if(e[0]!=='pin')continue;const p=pin(e);
        out.push([s.name,s.reference,s.units>1?g.unit||'all':1,p.number,p.name,p.type,p.shape,p.hidden?'yes':'',p.x,p.y,p.angle,s.footprint].map(cell).join(','));
        if(out.length>300000)bad('This library has too many pins to list.');
      }
    }
    if(out.length===1)bad('These symbols have no pins to list.');
    return out.join('\n')+'\n';
  }
  window.ConvertKsym=async function(file,target){
    if(file.size>12*1024*1024)bad('This library is too large (12 MB limit).');
    const symbols=read(await file.text());
    if(target==='csv')return new Blob([csv(symbols)],{type:'text/csv'});
    const d=sheet(symbols);
    if(target==='svg')return new Blob([d.xml],{type:'image/svg+xml'});
    const img=new Image();
    await new Promise((res,rej)=>{img.onload=res;img.onerror=()=>rej(Error('This drawing could not be turned into a picture. Try SVG.'));img.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(d.xml);});
    const c=document.createElement('canvas');c.width=d.w;c.height=d.h;c.getContext('2d').drawImage(img,0,0,d.w,d.h);
    return await new Promise((res,rej)=>c.toBlob(b=>b?res(b):rej(Error('This picture could not be saved.')),'image/png'));
  };
})();
