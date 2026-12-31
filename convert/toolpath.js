// CNC programs (.ngc .tap .cnc): plain G-code toolpath to an SVG top view or a CSV move list
(function(){
  const bad=m=>{throw Error(m);};
  const MAXSEG=400000;
  function parse(text){
    const lines=text.split(/\r\n?|\n/);
    const pos={x:0,y:0,z:0},off={x:0,y:0,z:0},seg=[];
    let motion=null,unit=1,abs=true,arcAbs=false,plane=17,feed=0,units='',r99=false,cycle=null,skipped=0,seen=false,points=0;
    const add=(type,pts,line)=>{points+=pts.length;if(seg.length>=MAXSEG||points>MAXSEG*4)bad('This program is too long to draw here.');seg.push({type,pts,line,feed:type==='rapid'?'':feed});};
    for(let n=0;n<lines.length;n++){
      let s=lines[n].replace(/\([^)]*\)/g,' ').replace(/;.*/,'').trim();
      if(!s||s[0]==='%')continue;
      if(s[0]==='/')s=s.slice(1);
      if(/^\s*[oO]\s*[\d<]/.test(s)&&/[a-z]{2}/i.test(s.replace(/<[^>]*>/,'')))bad('Line '+(n+1)+' uses subroutines or loops. This page draws plain G-code only; post-process the program to plain moves first.');
      if(/[#\[\]=]/.test(s))bad('Line '+(n+1)+' uses variables or expressions. This page draws plain G-code only.');
      s=s.replace(/\s+/g,'').toUpperCase();
      const words=[];const re=/([A-Z])([+-]?(?:\d+\.?\d*|\.\d+))/y;let m,at=0;
      while((m=re.exec(s))){words.push([m[1],Number(m[2])]);at=re.lastIndex;}
      if(at!==s.length){
        if(/^(MSG|DEBUG|PRINT)/.test(s)||!words.length&&/^O\d/.test(s))continue;
        if(!words.length)bad('Line '+(n+1)+' is not G-code this page reads.');
        if(!/^\*\d+$/.test(s.slice(at)))bad('Line '+(n+1)+' is not plain G-code.');
      }
      const v={};let nonmodal=0,g;
      for(const [k,x] of words){
        if(k==='G'){g=Math.round(x*10)/10;
          if(g===0||g===1||g===2||g===3){motion=g;cycle=null;}
          else if([73,74,76,81,82,83,84,85,86,87,88,89].includes(g)){if(g===76)bad('Line '+(n+1)+' uses a G76 threading cycle, which this page does not draw.');motion=null;if(!cycle)cycle={initial:pos.z,z:null,r:null};}
          else if(g>=70&&g<73&&g===Math.floor(g)&&('P' in v||words.some(w=>w[0]==='P')))bad('Line '+(n+1)+' uses a lathe repeat cycle, which this page does not draw.');
          else if(g===80){motion=null;cycle=null;}
          else if(g===17||g===18||g===19)plane=g;
          else if(g===20){unit=25.4;units='inch';}else if(g===21){unit=1;units='mm';}else if(g===70){unit=25.4;units='inch';}else if(g===71){unit=1;units='mm';}
          else if(g===90)abs=true;else if(g===91)abs=false;else if(g===90.1)arcAbs=true;else if(g===91.1)arcAbs=false;
          else if(g===98)r99=false;else if(g===99)r99=true;
          else if(g===4||g===10||g===28||g===30||g===53||g===92||g===52)nonmodal=g;
          else if(g>=5&&g<6)bad('Line '+(n+1)+' uses spline moves (G5), which this page does not draw.');
          else if(g===7||g===8)bad('Lathe diameter and radius modes (G7/G8) are not supported.');
        }else if(k==='F')feed=x*unit;
        else v[k]=x;
      }
      const has=['X','Y','Z'].some(k=>k in v);
      if(nonmodal===92){for(const k of ['x','y','z'])if(k.toUpperCase() in v){const want=v[k.toUpperCase()]*unit;off[k]=pos[k]-want;}continue;}
      if(nonmodal===28||nonmodal===30||nonmodal===53){if(has)skipped++;continue;}
      if(nonmodal===4||nonmodal===10||nonmodal===52)continue;
      const to=(k,base)=>k.toUpperCase() in v?(abs?v[k.toUpperCase()]*unit+off[k]:base+v[k.toUpperCase()]*unit):base;
      if(cycle){
        if(!has&&!('R' in v))continue;
        if('R' in v)cycle.r=abs?v.R*unit+off.z:cycle.initial+v.R*unit;
        if('Z' in v)cycle.z=abs?v.Z*unit+off.z:(cycle.r??pos.z)+v.Z*unit;
        if(cycle.z===null||cycle.r===null)bad('Line '+(n+1)+' starts a drill cycle without Z and R.');
        const repeats=Math.min(Math.max(1,v.L??1),10000);
        for(let k=0;k<repeats;k++){
          const x=to('x',pos.x),y=to('y',pos.y);
          if(pos.z<cycle.r){add('rapid',[[pos.x,pos.y,pos.z],[pos.x,pos.y,cycle.r]],n+1);pos.z=cycle.r;}
          add('rapid',[[pos.x,pos.y,pos.z],[x,y,pos.z]],n+1);pos.x=x;pos.y=y;
          if(pos.z!==cycle.r)add('rapid',[[x,y,pos.z],[x,y,cycle.r]],n+1);
          add('drill',[[x,y,cycle.r],[x,y,cycle.z]],n+1);
          const back=r99?cycle.r:Math.max(cycle.initial,cycle.r);
          add('rapid',[[x,y,cycle.z],[x,y,back]],n+1);pos.z=back;seen=true;
        }
        continue;
      }
      const arc=(motion===2||motion===3)&&(has||['I','J','K','R'].some(k=>k in v));
      if(!has&&!arc)continue;
      if(motion===null)bad('Line '+(n+1)+' moves without a motion command (G0, G1, G2 or G3).');
      const a=[pos.x,pos.y,pos.z],b=[to('x',pos.x),to('y',pos.y),to('z',pos.z)];
      if(motion<2)add(motion===0?'rapid':'cut',[a,b],n+1);
      else{
        // axis indexes of the arc plane (first, second, helical)
        const [i,j,h]=plane===17?[0,1,2]:plane===18?[2,0,1]:[1,2,0];
        let ci,cj;const cw=motion===2;
        if('R' in v){
          const r=v.R*unit,dx=b[i]-a[i],dy=b[j]-a[j],d=Math.hypot(dx,dy);
          if(!d)bad('Line '+(n+1)+' has an R arc that ends where it starts.');
          if(d>2*Math.abs(r)*1.001+1e-6)bad('Line '+(n+1)+' has an arc radius too small to reach its end point.');
          const q=Math.sqrt(Math.max(0,r*r-d*d/4))*((cw===(r>0))?-1:1);
          ci=a[i]+dx/2-dy/d*q;cj=a[j]+dy/2+dx/d*q;
        }else{
          const K=['I','J','K'];
          ci=K[i] in v?(arcAbs?v[K[i]]*unit+off['xyz'[i]]:a[i]+v[K[i]]*unit):a[i];
          cj=K[j] in v?(arcAbs?v[K[j]]*unit+off['xyz'[j]]:a[j]+v[K[j]]*unit):a[j];
        }
        const r0=Math.hypot(a[i]-ci,a[j]-cj),r1=Math.hypot(b[i]-ci,b[j]-cj);
        if(!r0||Math.abs(r0-r1)>Math.max(0.05,r0*0.01))bad('Line '+(n+1)+' has an arc whose center does not match its end points.');
        const s0=Math.atan2(a[j]-cj,a[i]-ci);let sweep=Math.atan2(b[j]-cj,b[i]-ci)-s0;
        if(cw){while(sweep>=-1e-9)sweep-=2*Math.PI;}else{while(sweep<=1e-9)sweep+=2*Math.PI;}
        if(v.P>1)sweep+=(cw?-1:1)*2*Math.PI*(Math.min(1000,v.P)-1);
        const steps=Math.min(2000,2*Math.max(1,Math.ceil(Math.abs(sweep)/(Math.PI/45)))),pts=[a];
        for(let k=1;k<steps;k++){const t=k/steps,ang=s0+sweep*t,rad=r0+(r1-r0)*t,p=[0,0,0];p[i]=ci+rad*Math.cos(ang);p[j]=cj+rad*Math.sin(ang);p[h]=a[h]+(b[h]-a[h])*t;pts.push(p);}
        pts.push(b);add(cw?'arc_cw':'arc_ccw',pts,n+1);
      }
      seen=true;pos.x=b[0];pos.y=b[1];pos.z=b[2];
    }
    if(!seen)bad('No G-code moves were found. Other programs also use this file extension.');
    return {seg,units,skipped};
  }
  const num=v=>String(Math.round(v*1e4)/1e4);
  window.ConvertToolpath=async function(file,target){
    if(file.size>20*1024*1024)bad('This program is too large (20 MB limit).');
    const bytes=new Uint8Array(await file.arrayBuffer());
    if(bytes.subarray(0,4096).includes(0))bad('This is not a text G-code program.');
    const {seg,units}=parse(new TextDecoder('windows-1252').decode(bytes));
    if(target==='csv'){
      // inch programs (G20) are written out in millimetres
      const out=['line,move,x,y,z,end_x,end_y,end_z,feed\r\n'];
      for(const s of seg)out.push([s.line,s.type,...s.pts[0].map(num),...s.pts[s.pts.length-1].map(num),s.feed===''?'':num(s.feed)].join(',')+'\r\n');
      return new Blob(out,{type:'text/csv'});
    }
    let x0=Infinity,y0=Infinity,x1=-Infinity,y1=-Infinity;
    // the starting point is machine zero by assumption, so a leading rapid does not stretch the view
    const lead=seg[0].type==='rapid'&&seg.length>1?1:0;
    for(let k=lead;k<seg.length;k++)for(const p of seg[k].pts){if(p[0]<x0)x0=p[0];if(p[0]>x1)x1=p[0];if(p[1]<y0)y0=p[1];if(p[1]>y1)y1=p[1];}
    const w=x1-x0,h=y1-y0,span=Math.max(w,h)||1,pad=span*0.04,W=1200;
    const scale=W/(span+2*pad),width=Math.max(200,Math.round((w+2*pad)*scale)),height=Math.max(200,Math.round((h+2*pad)*scale));
    const vw=width/scale,vh=height/scale,vx=(x0+x1)/2-vw/2,vy=-(y0+y1)/2-vh/2;
    const path=want=>{const d=[];for(const s of seg)if((s.type==='rapid')===want&&s.type!=='drill')d.push('M'+s.pts.map(p=>num(p[0])+' '+num(-p[1])).join('L'));return d.join('');};
    const holes=seg.filter(s=>s.type==='drill').map(s=>'<circle cx="'+num(s.pts[0][0])+'" cy="'+num(-s.pts[0][1])+'" r="'+num(span/250)+'"/>').join('');
    const stroke=num(1.4/scale),label=(units?'mm':'program units')+'  X '+num(x0)+' to '+num(x1)+'  Y '+num(y0)+' to '+num(y1);
    const svg='<svg xmlns="http://www.w3.org/2000/svg" width="'+width+'" height="'+height+'" viewBox="'+[vx,vy,vw,vh].map(num).join(' ')+'">'+
      '<rect x="'+num(vx)+'" y="'+num(vy)+'" width="'+num(vw)+'" height="'+num(vh)+'" fill="#fff"/>'+
      '<path d="'+path(true)+'" fill="none" stroke="#e08a2e" stroke-width="'+num(0.7/scale)+'" stroke-dasharray="'+num(6/scale)+' '+num(4/scale)+'"/>'+
      '<path d="'+path(false)+'" fill="none" stroke="#14365c" stroke-width="'+stroke+'" stroke-linecap="round" stroke-linejoin="round"/>'+
      '<g fill="#14365c">'+holes+'</g>'+
      '<text x="'+num(vx+8/scale)+'" y="'+num(vy+vh-8/scale)+'" font-family="sans-serif" font-size="'+num(13/scale)+'" fill="#555">'+label+'</text></svg>\n';
    return new Blob([svg],{type:'image/svg+xml'});
  };
})();
