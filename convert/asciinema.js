// asciinema terminal recordings (.cast, versions 1 to 3) replayed on this device
// into a text transcript, a PNG of the last screen or an animated GIF.
(function(){
  const bad=m=>{throw Error(m||'This is not a readable asciinema recording.');};
  const DEF=['#000000','#cd3131','#0dbc79','#e5e510','#2472c8','#bc3fbc','#11a8cd','#e5e5e5','#666666','#f14c4c','#23d18b','#f5f543','#3b8eea','#d670d6','#29b8db','#ffffff'];
  const hex=(r,g,b)=>'#'+[r,g,b].map(v=>Math.max(0,Math.min(255,v|0)).toString(16).padStart(2,'0')).join('');
  const LV=[0,95,135,175,215,255];
  const DRAWING={'`':'◆',a:'▒',f:'°',g:'±',j:'┘',k:'┐',l:'┌',m:'└',n:'┼',o:'⎺',p:'⎻',q:'─',r:'⎼',s:'⎽',t:'├',u:'┤',v:'┴',w:'┬',x:'│',y:'≤',z:'≥','{':'π','|':'≠','}':'£','~':'·'};
  const WIDE=/^(?:[\u1100-\u115f\u2329\u232a\u2e80-\u303e\u3041-\u33ff\u3400-\u4dbf\u4e00-\u9fff\ua000-\ua4cf\uac00-\ud7a3\uf900-\ufaff\ufe30-\ufe4f\uff00-\uff60\uffe0-\uffe6]|\p{Emoji_Presentation}|[\u{20000}-\u{3fffd}])$/u;
  const ZERO=/^[\p{Mn}\p{Me}\p{Cf}\ufe00-\ufe0f]$/u;

  function read(text){
    const src=text.replace(/^\uFEFF/,'');
    let head=null,events=[];
    try{const all=JSON.parse(src);if(all&&all.version===1&&Array.isArray(all.stdout)){head=all;let t=0;for(const e of all.stdout){t+=Math.max(0,+e[0]||0);events.push([t,'o',String(e[1])]);}}}catch(_){}
    if(!head){
      const lines=src.split(/\r?\n/);
      try{head=JSON.parse(lines[0]);}catch(_){bad();}
      if(!head||(head.version!==2&&head.version!==3))bad();
      let t=0;
      for(let i=1;i<lines.length;i++){
        const l=lines[i].trim();if(!l||l[0]==='#')continue;
        let e;try{e=JSON.parse(l);}catch(_){if(i===lines.length-1)break;bad('Line '+(i+1)+' of this recording is damaged.');}
        if(!Array.isArray(e))bad();
        t=head.version===3?t+Math.max(0,+e[0]||0):Math.max(t,+e[0]||0);
        if(e[1]==='o'||e[1]==='r')events.push([t,e[1],String(e[2])]);else events.push([t,'w','']);
      }
    }
    const term=head.version===3?head.term||{}:head;
    const cols=(head.version===3?term.cols:term.width)|0,rows=(head.version===3?term.rows:term.height)|0;
    if(cols<1||rows<1||cols>600||rows>300)bad('This recording has an unsupported terminal size.');
    const theme=term.theme||{},pal=String(theme.palette||'').split(':').filter(c=>/^#[0-9a-f]{6}$/i.test(c));
    const colour=(c,d)=>/^#[0-9a-f]{6}$/i.test(c||'')?c:d;
    const colours=DEF.map((c,i)=>pal[i]||(i>7&&pal[i-8])||c);
    return {cols,rows,events,idle:+head.idle_time_limit>0?+head.idle_time_limit:2,fg:colour(theme.fg,'#cccccc'),bg:colour(theme.bg,'#121314'),colours};
  }

  function Terminal(cols,rows){
    const PLAIN={f:null,b:null,a:0};
    let pen=PLAIN,x=0,y=0,top=0,bottom=rows-1,wrap=false,autowrap=true,alt=null,saved=null,state=0,args='',graphics=[false,false],shift=0,which=0,last=' ';
    const history=[];
    const blank=()=>Array.from({length:cols},()=>[' ',pen.b===null?PLAIN:{f:null,b:pen.b,a:0}]);
    let grid=Array.from({length:rows},blank);
    const t={cursor:true};
    const keep=row=>{if(alt)return;history.push(row.map(c=>c[0]).join('').replace(/ +$/,''));if(history.length>50000)history.splice(0,history.length-50000);};
    const up=n=>{for(let i=0;i<Math.min(n,bottom-top+1);i++){const gone=grid.splice(top,1)[0];if(top===0)keep(gone);grid.splice(bottom,0,blank());}};
    const down=n=>{for(let i=0;i<Math.min(n,bottom-top+1);i++){grid.splice(bottom,1);grid.splice(top,0,blank());}};
    const index=()=>{if(y===bottom)up(1);else if(y<rows-1)y++;};
    const move=(nx,ny)=>{x=Math.max(0,Math.min(cols-1,nx));y=Math.max(0,Math.min(rows-1,ny));wrap=false;};
    const clear=(row,from,to)=>{const b=blank();for(let i=Math.max(0,from);i<Math.min(cols,to);i++)grid[row][i]=b[i];};
    function put(ch){
      if(ZERO.test(ch)){const at=wrap?x:x-1;if(at>=0){let i=at;if(grid[y][i][0]===''&&i)i--;grid[y][i]=[grid[y][i][0]+ch,grid[y][i][1]];}return;}
      const w=WIDE.test(ch)?2:1;
      if(wrap||(w===2&&x===cols-1&&autowrap)){x=0;index();wrap=false;}
      grid[y][x]=[ch,pen];if(w===2&&x+1<cols)grid[y][x+1]=['',pen];
      last=ch;
      if(x+w>=cols){x=cols-1;wrap=autowrap;}else x+=w;
    }
    function reset(){pen=PLAIN;x=y=0;top=0;bottom=rows-1;wrap=false;autowrap=true;alt=null;saved=null;graphics=[false,false];shift=0;t.cursor=true;grid=Array.from({length:rows},blank);}
    function sgr(list){
      let f=pen.f,b=pen.b,a=pen.a;
      for(let i=0;i<list.length;i++){
        const part=list[i].split(':'),n=+part[0]||0;
        if(n===0){f=b=null;a=0;}
        else if(n===1)a|=1;else if(n===2)a|=2;else if(n===3)a|=4;else if(n===4){a=part[1]==='0'?a&~8:a|8;}else if(n===7)a|=16;else if(n===8)a|=32;else if(n===9)a|=64;
        else if(n===22)a&=~3;else if(n===23)a&=~4;else if(n===24)a&=~8;else if(n===27)a&=~16;else if(n===28)a&=~32;else if(n===29)a&=~64;
        else if(n>=30&&n<=37)f=n-30;else if(n===39)f=null;else if(n>=40&&n<=47)b=n-40;else if(n===49)b=null;
        else if(n>=90&&n<=97)f=n-82;else if(n>=100&&n<=107)b=n-92;
        else if(n===38||n===48||n===58){
          let p=part.slice(1),used=0;if(!p.length){p=list.slice(i+1).map(Number);used=p[0]===5?2:p[0]===2?4:0;}
          let c=null;
          if(+p[0]===5)c=+p[1]&255;else if(+p[0]===2){const rgb=p.slice(-3);const v=used?p.slice(1,4):rgb;c=hex(+v[0],+v[1],+v[2]);}
          i+=used;if(c!==null){if(n===38)f=c;else if(n===48)b=c;}
        }
      }
      pen=f===null&&b===null&&!a?PLAIN:{f,b,a};
    }
    function csi(seq,final){
      const priv=/^[?<=>]/.test(seq)?seq[0]:'';
      if(/[ -\/]$/.test(seq))return;
      const list=(priv?seq.slice(1):seq).split(';'),n=+list[0]||0,m=n||1;
      if(priv){
        if(priv!=='?'||(final!=='h'&&final!=='l'))return;
        const on=final==='h';
        for(const v of list){
          if(v==='25')t.cursor=on;else if(v==='7')autowrap=on;
          else if(v==='47'||v==='1047'||v==='1049'){
            if(on&&!alt){alt={grid,x,y,pen};grid=Array.from({length:rows},blank);}
            else if(!on&&alt){grid=alt.grid;if(v==='1049'){move(alt.x,alt.y);pen=alt.pen;}alt=null;}
          }
        }
        return;
      }
      switch(final){
        case 'A':move(x,Math.max(y>=top?top:0,y-m));break;
        case 'B':case 'e':move(x,Math.min(y<=bottom?bottom:rows-1,y+m));break;
        case 'C':case 'a':move(x+m,y);break;
        case 'D':move(x-m,y);break;
        case 'E':move(0,y+m);break;
        case 'F':move(0,y-m);break;
        case 'G':case '`':move(m-1,y);break;
        case 'H':case 'f':move((+list[1]||1)-1,m-1);break;
        case 'd':move(x,m-1);break;
        case 'J':
          wrap=false;
          if(n===0){clear(y,x,cols);for(let r=y+1;r<rows;r++)clear(r,0,cols);}
          else if(n===1){for(let r=0;r<y;r++)clear(r,0,cols);clear(y,0,x+1);}
          else if(n===2){let end=rows;while(end&&grid[end-1].every(c=>c[0]===' '))end--;for(let r=0;r<end;r++)keep(grid[r]);for(let r=0;r<rows;r++)clear(r,0,cols);}
          break;
        case 'K':wrap=false;clear(y,n===0?x:0,n===1?x+1:cols);break;
        case 'L':if(y>=top&&y<=bottom){for(let i=0;i<Math.min(m,bottom-y+1);i++){grid.splice(bottom,1);grid.splice(y,0,blank());}x=0;}break;
        case 'M':if(y>=top&&y<=bottom){for(let i=0;i<Math.min(m,bottom-y+1);i++){grid.splice(y,1);grid.splice(bottom,0,blank());}x=0;}break;
        case 'P':{const k=Math.min(m,cols-x);grid[y].splice(x,k);grid[y].push(...blank().slice(0,k));wrap=false;break;}
        case '@':{const k=Math.min(m,cols-x);grid[y].splice(x,0,...blank().slice(0,k));grid[y].length=cols;wrap=false;break;}
        case 'X':clear(y,x,x+m);wrap=false;break;
        case 'b':for(let i=0;i<Math.min(m,cols*rows);i++)put(last);break;
        case 'S':up(m);break;
        case 'T':down(m);break;
        case 'm':sgr(list);break;
        case 'r':{const a=(n||1)-1,b=(+list[1]||rows)-1;if(a<b&&b<rows){top=a;bottom=b;move(0,0);}break;}
        case 's':saved={x,y,pen};break;
        case 'u':if(saved){move(saved.x,saved.y);pen=saved.pen;}break;
      }
    }
    t.write=s=>{
      for(const ch of s){
        const c=ch.codePointAt(0);
        if(state===3){if(c===7||c===0x9c)state=0;else if(c===27)state=5;else if(c===24||c===26)state=0;continue;}
        if(state===5){state=ch==='\\'?0:1;if(!state)continue;}
        if(c<32){
          if(c===27){state=1;continue;}
          if(c===8)move(x-1,y);else if(c===9)move((Math.floor(x/8)+1)*8,y);else if(c===10||c===11||c===12){index();wrap=false;}else if(c===13)move(0,y);
          else if(c===14)shift=1;else if(c===15)shift=0;else if(c===24||c===26)state=0;
          continue;
        }
        if(state===1){
          state=0;
          if(ch==='['){state=2;args='';}
          else if(ch===']'||ch==='P'||ch==='_'||ch==='^'||ch==='X')state=3;
          else if(ch==='('||ch===')'){state=4;which=ch==='('?0:1;}
          else if(ch==='*'||ch==='+'||ch==='#'||ch==='%'||ch===' ')state=6;
          else if(ch==='7')saved={x,y,pen};else if(ch==='8'){if(saved){move(saved.x,saved.y);pen=saved.pen;}}
          else if(ch==='D')index();else if(ch==='E'){move(0,y);index();}else if(ch==='M'){if(y===top)down(1);else if(y)y--;wrap=false;}
          else if(ch==='c')reset();
          continue;
        }
        if(state===2){if(c>=0x40&&c<=0x7e){state=0;csi(args,ch);}else if(args.length<200)args+=ch;continue;}
        if(state===4){graphics[which]=ch==='0';state=0;continue;}
        if(state===6){state=0;continue;}
        if(c===127||(c>=128&&c<160))continue;
        put(graphics[shift]&&DRAWING[ch]?DRAWING[ch]:ch);
      }
    };
    t.resize=(c,r)=>{
      if(!(c>0&&r>0&&c<=600&&r<=300))return;
      const fit=g=>{while(g.length>r){if(y>=r){keep(g.shift());y--;}else g.pop();}for(const row of g){while(row.length<c)row.push([' ',PLAIN]);row.length=c;}while(g.length<r)g.push(Array.from({length:c},()=>[' ',PLAIN]));};
      fit(grid);if(alt)fit(alt.grid);cols=c;rows=r;top=0;bottom=r-1;move(x,y);
    };
    t.state=()=>({grid,x,y,cursor:t.cursor});
    t.transcript=()=>{
      const primary=alt?alt.grid:grid;
      const all=history.concat(primary.map(r=>r.map(c=>c[0]).join('').replace(/ +$/,'')));
      while(all.length&&!all[all.length-1])all.pop();
      return all.join('\n')+'\n';
    };
    return t;
  }

  function painter(rec,maxCols,maxRows){
    const size=Math.max(6,Math.min(14,Math.floor(1600/(maxCols*0.61)))),font=size+'px "DejaVu Sans Mono", "Cascadia Mono", Menlo, Consolas, monospace';
    const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d',{willReadFrequently:true});
    ctx.font=font;const cw=Math.max(4,Math.round(ctx.measureText('M'.repeat(20)).width/20)),lh=Math.round(size*1.25),pad=8;
    canvas.width=maxCols*cw+pad*2;canvas.height=maxRows*lh+pad*2;
    if(canvas.width*canvas.height>16e6)bad('This terminal is too large to draw. The text output still works.');
    ctx.fillStyle=rec.bg;ctx.fillRect(0,0,canvas.width,canvas.height);
    const rgb=(v,d)=>v===null?d:typeof v==='string'?v:v<16?rec.colours[v]:v<232?hex(LV[Math.floor((v-16)/36)],LV[Math.floor((v-16)/6)%6],LV[(v-16)%6]):hex(8+(v-232)*10,8+(v-232)*10,8+(v-232)*10);
    const seen=[];
    const BLOCK={'▀':[0,0,8,4],'▁':[0,7,8,1],'▂':[0,6,8,2],'▃':[0,5,8,3],'▄':[0,4,8,4],'▅':[0,3,8,5],'▆':[0,2,8,6],'▇':[0,1,8,7],'█':[0,0,8,8],'▉':[0,0,7,8],'▊':[0,0,6,8],'▋':[0,0,5,8],'▌':[0,0,4,8],'▍':[0,0,3,8],'▎':[0,0,2,8],'▏':[0,0,1,8],'▐':[4,0,4,8]};
    // redraws rows that changed and returns the pixel band they cover
    function draw(term){
      const s=term.state();let lo=null,hi=0;
      for(let r=0;r<maxRows;r++){
        const row=s.grid[r]||[],cur=s.cursor&&r===s.y?s.x:-1;
        const sig=cur+'|'+row.map(c=>c[0]+','+c[1].f+','+c[1].b+','+c[1].a).join(';');
        if(seen[r]===sig)continue;seen[r]=sig;
        const top=pad+r*lh;if(lo===null)lo=top;hi=top+lh;
        ctx.save();ctx.beginPath();ctx.rect(0,top,canvas.width,lh);ctx.clip();
        ctx.fillStyle=rec.bg;ctx.fillRect(0,top,canvas.width,lh);
        const paint=row.map((c,i)=>{
          const p=c[1];let f=rgb(p.a&1&&typeof p.f==='number'&&p.f<8?p.f+8:p.f,rec.fg),b=rgb(p.b,rec.bg);
          if(p.a&16)[f,b]=[b,f];if(i===cur)[f,b]=[b,f];
          if(b!==rec.bg){ctx.fillStyle=b;ctx.fillRect(pad+i*cw,top,cw,lh);}
          return f;
        });
        ctx.textBaseline='middle';
        row.forEach((c,i)=>{
          const ch=c[0],a=c[1].a,x=pad+i*cw;if(!ch||a&32)return;
          ctx.globalAlpha=a&2?0.6:1;ctx.fillStyle=paint[i];
          const q=BLOCK[ch];
          if(q)ctx.fillRect(x+q[0]*cw/8,top+q[1]*lh/8,q[2]*cw/8,q[3]*lh/8);
          else if(ch!==' '){ctx.font=(a&4?'italic ':'')+(a&1?'bold ':'')+font;ctx.fillText(ch,x,top+lh/2+1,row[i+1]&&row[i+1][0]===''?cw*2:undefined);}
          if(a&8)ctx.fillRect(x,top+lh-2,cw,1);if(a&64)ctx.fillRect(x,top+lh/2,cw,1);
          ctx.globalAlpha=1;
        });
        ctx.restore();
      }
      return lo===null?null:[lo,hi];
    }
    return {canvas,ctx,draw};
  }

  function largest(rec){
    let c=rec.cols,r=rec.rows;
    for(const e of rec.events)if(e[1]==='r'){const m=/^(\d+)x(\d+)$/.exec(e[2]);if(m&&+m[1]<=600&&+m[2]<=300){c=Math.max(c,+m[1]);r=Math.max(r,+m[2]);}}
    return [c,r];
  }
  function apply(term,e){
    if(e[1]==='o')term.write(e[2]);
    else if(e[1]==='r'){const m=/^(\d+)x(\d+)$/.exec(e[2]);if(m)term.resize(+m[1],+m[2]);}
  }

  function gif(rec){
    const [cols,rows]=largest(rec),p=painter(rec,cols,rows),term=Terminal(rec.cols,rec.rows);
    const W=p.canvas.width,H=p.canvas.height;
    // long pauses are shortened the way the recording asks (2 seconds by default)
    let clock=0,prev=0;
    const events=rec.events.map(e=>{clock+=Math.min(rec.idle,e[0]-prev);prev=e[0];return [clock,e[1],e[2]];});
    const step=Math.max(0.08,clock/500);
    const parts=h=>[1,3,5].map(i=>parseInt(h.slice(i,i+2),16));
    const pal=[];const bg=parts(rec.bg),fg=parts(rec.fg);
    for(let i=0;i<24;i++)pal.push(bg.map((v,k)=>Math.round(v+(fg[k]-v)*i/23)));
    for(const c of rec.colours)pal.push(parts(c));
    for(const r of LV)for(const g of LV)for(const b of LV)pal.push([r,g,b]);
    const near=new Map();
    const nearest=(r,g,b)=>{const k=r<<16|g<<8|b;let v=near.get(k);if(v===undefined){let best=1e9;for(let i=0;i<pal.length;i++){const q=pal[i],d=(q[0]-r)**2+(q[1]-g)**2+(q[2]-b)**2;if(d<best){best=d;v=i;}}near.set(k,v);}return v;};
    const lib=window.omggif||window,out=[];
    const writer=new lib.GifWriter(out,W,H,{loop:0,palette:pal.map(c=>c[0]<<16|c[1]<<8|c[2])});
    const now=new Uint8Array(W*H).fill(nearest(...bg));
    let pending=null,shown=0,total=0,frames=0;
    const flush=until=>{if(!pending)return;const delay=Math.max(2,Math.round((until-shown)*100));writer.addFrame(pending.x,pending.y,pending.w,pending.h,pending.px,{delay,disposal:1});frames++;};
    const frame=at=>{
      const band=p.draw(term);
      let x0=W,x1=-1,y0=H,y1=-1;
      if(!pending){p.draw(term);x0=0;y0=0;x1=W-1;y1=H-1;}
      if(band){
        const [lo,hi]=band,d=p.ctx.getImageData(0,lo,W,hi-lo).data;
        for(let y=lo,j=0;y<hi;y++)for(let x=0;x<W;x++,j+=4){const v=nearest(d[j],d[j+1],d[j+2]),k=y*W+x;if(v!==now[k]){now[k]=v;if(x<x0)x0=x;if(x>x1)x1=x;if(y<y0)y0=y;if(y>y1)y1=y;}}
      }
      if(x1<0)return;
      flush(at);
      const w=x1-x0+1,h=y1-y0+1,px=new Uint8Array(w*h);
      for(let y=0;y<h;y++)px.set(now.subarray((y0+y)*W+x0,(y0+y)*W+x0+w),y*w);
      total+=w*h;if(total>6e7||out.length>25e6)bad('This recording is too long or busy for a GIF. The text and picture outputs still work.');
      pending={x:x0,y:y0,w,h,px};shown=at;
    };
    for(let i=0;i<events.length;i++){
      apply(term,events[i]);
      const next=events[i+1];
      if(!next||Math.floor(next[0]/step)!==Math.floor(events[i][0]/step))frame(events[i][0]);
    }
    if(!pending)frame(0);
    flush(Math.max(clock,shown)+3);
    return new Blob([Uint8Array.from(out.slice(0,writer.end()))],{type:'image/gif'});
  }

  window.ConvertCast=async function(file,target){
    if(file.size>30*1024*1024)bad('This recording is too large (30 MB limit).');
    const rec=read(await file.text());
    if(target==='gif')return gif(rec);
    const term=Terminal(rec.cols,rec.rows);
    for(const e of rec.events)apply(term,e);
    if(target==='txt')return new Blob([term.transcript()],{type:'text/plain'});
    const [cols,rows]=largest(rec),p=painter(rec,cols,rows);p.draw(term);
    return await new Promise((res,rej)=>p.canvas.toBlob(b=>b?res(b):rej(Error('This picture could not be saved.')),'image/png'));
  };
})();
