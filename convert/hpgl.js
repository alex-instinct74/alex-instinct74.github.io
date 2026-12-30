// HP-GL and HP-GL/2 plotter files (.hpgl, .hpg, .hgl) to SVG or PNG, drawn on this device.
(function(){
  const bad=m=>{throw new Error(m||'This file holds no plotter drawing that can be read.');};
  const PENS=['#ffffff','#000000','#ff0000','#00a000','#d0a000','#0000ff','#c000c0','#00a0a0'];
  function draw(src){
    // drop printer (PCL) escape wrappers around the plot
    src=src.replace(/\x1b%-?\d*[AB]|\x1bE|\x1b%-12345X[^\n]*\n?|\x1b\.[^:;]*:?/g,' ');
    const out=[],pens=PENS.slice();
    let x0=Infinity,y0=Infinity,x1=-Infinity,y1=-Infinity,count=0;
    const see=(x,y)=>{if(!isFinite(x)||!isFinite(y))return;x0=Math.min(x0,x);y0=Math.min(y0,y);x1=Math.max(x1,x);y1=Math.max(y1,y);};
    let X,Y,down,rel,pen,width,dash,P,SC,term,size,dir,lo,poly,inPoly,fill,start;
    function reset(){X=0;Y=0;down=false;rel=false;width=14;dash='';P=[0,0,10870,7600];SC=null;term='\x03';size=[0.285*400,0.375*400];dir=[1,0];lo=1;inPoly=false;poly=[];fill=1;}
    reset();pen=1;start=[0,0];
    // user units to plotter units
    function map(){
      if(!SC)return [1,1,0,0];
      const [a,b,c,d,type]=SC;
      if(type===2)return [b,d,P[0]-a*b,P[1]-c*d];
      let sx=(P[2]-P[0])/(b-a),sy=(P[3]-P[1])/(d-c),ox=P[0],oy=P[1];
      if(type===1){const s=Math.min(Math.abs(sx),Math.abs(sy));ox+=((P[2]-P[0])-Math.abs(s*(b-a)))/2*Math.sign(sx);oy+=((P[3]-P[1])-Math.abs(s*(d-c)))/2*Math.sign(sy);sx=s*Math.sign(sx);sy=s*Math.sign(sy);}
      return [sx,sy,ox-a*sx,oy-c*sy];
    }
    const tx=u=>{const m=map();return u*m[0]+m[2];},ty=v=>{const m=map();return v*m[1]+m[3];};
    const n=v=>Math.round(v*10)/10;
    let line=null;
    const flush=()=>{if(line&&line.d.length>1&&line.pen>0)out.push('<path d="M'+line.d.join('L')+'" stroke="'+(pens[line.pen]||'#000000')+'" stroke-width="'+line.w+'"'+(line.dash?' stroke-dasharray="'+line.dash+'"':'')+'/>');line=null;};
    function add(el){flush();out.push(el);if(++count>400000)bad('This drawing is too complex to convert here.');}
    function to(x,y,pendown){
      if(inPoly){if(!pendown){poly.push({pts:[[x,y]]});}else{if(!poly.length)poly.push({pts:[[X,Y]]});poly[poly.length-1].pts.push([x,y]);}}
      else if(pendown&&pen>0){
        if(!line||line.pen!==pen||line.w!==width||line.dash!==dash){flush();line={pen,w:width,dash,d:[n(X)+' '+n(-Y)]};see(X,Y);}
        line.d.push(n(x)+' '+n(-y));see(x,y);if(++count>400000)bad('This drawing is too complex to convert here.');
      }else flush();
      X=x;Y=y;
    }
    function move(v){
      for(let i=0;i+1<v.length;i+=2){
        const m=map(),x=rel?X+v[i]*m[0]:tx(v[i]),y=rel?Y+v[i+1]*m[1]:ty(v[i+1]);to(x,y,down);
      }
    }
    function arc(cx,cy,r,a0,sweep,chord){
      const steps=Math.max(2,Math.ceil(Math.abs(sweep)/Math.min(Math.abs(chord)||5,30)));
      const pts=[];for(let i=0;i<=steps;i++){const a=(a0+sweep*i/steps)*Math.PI/180;pts.push([cx+r*Math.cos(a),cy+r*Math.sin(a)]);}return pts;
    }
    const shape=(paths,filled)=>{const d=paths.filter(p=>p.length>1).map(p=>'M'+p.map(([a,b])=>{see(a,b);return n(a)+' '+n(-b);}).join('L')+(filled?'Z':'')).join('');
      if(d&&pen>0)add('<path d="'+d+'" '+(filled?'fill="'+pens[pen]+'" fill-rule="evenodd"'+(fill>1?' fill-opacity="0.45"':'')+' stroke="none"':'stroke="'+pens[pen]+'" stroke-width="'+width+'"')+'/>');};
    const sector=(r,a0,sweep,chord)=>[[X,Y],...arc(X,Y,r,a0,sweep,chord),[X,Y]];
    function label(text){
      const [w,h]=size,len=Math.hypot(...dir)||1,ux=dir[0]/len,uy=dir[1]/len,adv=1.5*w,lead=2*h;
      const lines=text.split('\n');
      const widest=Math.max(...lines.map(l=>l.replace(/[\x00-\x1f]/g,'').length));
      const col=Math.floor(((lo%10)-1)/3),row=((lo%10)-1)%3;
      const along=-col*widest*adv/2,up=-row*h/2;
      const angle=n(-Math.atan2(uy,ux)*180/Math.PI);
      lines.forEach((l,i)=>{
        const s=l.replace(/[\x00-\x1f]/g,'');if(!s.trim()||pen<=0)return;
        const bx=X+ux*along-uy*(up-i*lead),by=Y+uy*along+ux*(up-i*lead),wide=s.length*adv-w/2;
        see(bx,by);see(bx+ux*wide,by+uy*wide);see(bx-uy*h,by+ux*h);see(bx+ux*wide-uy*h,by+uy*wide+ux*h);
        add('<text transform="translate('+n(bx)+' '+n(-by)+') rotate('+angle+')" font-family="monospace" font-size="'+n(h/0.7)+'" textLength="'+n(wide)+'" lengthAdjust="spacingAndGlyphs" fill="'+pens[pen]+'" xml:space="preserve">'+s.replace(/[&<>]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;'})[c])+'</text>');
      });
      const last=lines[lines.length-1].replace(/[\x00-\x1f]/g,'').length*adv,drop=(lines.length-1)*lead;
      X+=ux*(last+along)+uy*drop;Y+=uy*(last+along)-ux*drop;
    }
    function encoded(s){
      let i=0,abs=false,up=false,frac=0,base=64;
      const value=()=>{let v=0,mul=1;for(;i<s.length;i++){let c=s.charCodeAt(i);if(base===32)c&=127;if(c<63)continue;const term=base===64?c>=191:c>=95;v+=(c-(term?(base===64?191:95):63))*mul;mul*=base;if(term){i++;const neg=v&1;v=Math.floor(v/2);return (neg?-v:v)/Math.pow(2,frac);}}return null;};
      while(i<s.length){
        const c=s[i];
        if(c===':'){i++;const p=value();if(p===null)break;flush();pen=Math.abs(p*Math.pow(2,frac));continue;}
        if(c==='<'){up=true;i++;continue;}
        if(c==='='){abs=true;i++;continue;}
        if(c==='>'){i++;const f=value();if(f===null)break;frac=f*Math.pow(2,frac);continue;}
        if(c==='7'){base=32;i++;continue;}
        if(c.charCodeAt(0)<63){i++;continue;}
        const a=value(),b=value();if(a===null||b===null)break;
        const m=map();to(abs?tx(a):X+a*m[0],abs?ty(b):Y+b*m[1],!up);abs=false;up=false;down=true;
      }
    }
    let i=0,known=0;const L=src.length;
    while(i<L){
      const m=/[A-Za-z]{2}/y;m.lastIndex=i;const hit=m.exec(src);
      if(!hit){i++;continue;}
      const op=hit[0].toUpperCase();i+=2;
      if(op==='LB'){let e=src.indexOf(term,i);if(e<0)e=L;label(src.slice(i,e).replace(/\r\n?/g,'\n'));i=e+1;known++;continue;}
      if(op==='DT'){const c=src[i];if(c===undefined||c===';')term='\x03';else{term=c;i++;}while(i<L&&src[i]!==';'&&!/[A-Za-z]/.test(src[i]))i++;continue;}
      if(op==='SM'){if(src[i]&&src[i]!==';')i++;continue;}
      if(op==='PE'){let e=src.indexOf(';',i);if(e<0)e=L;encoded(src.slice(i,e));i=e+1;known++;continue;}
      const a=/[^A-Za-z;\x1b]*/y;a.lastIndex=i;const raw=a.exec(src)[0];i+=raw.length;
      const v=(raw.match(/[+-]?(\d+\.?\d*|\.\d+)/g)||[]).map(Number);
      known++;
      switch(op){
        case 'IN':case 'DF':flush();reset();break;
        case 'SP':flush();pen=v.length?v[0]:0;break;
        case 'PU':down=false;flush();move(v);break;
        case 'PD':down=true;if(!v.length&&!inPoly&&pen>0){to(X,Y,true);}move(v);break;
        case 'PA':rel=false;move(v);break;
        case 'PR':rel=true;move(v);break;
        case 'BZ':case 'BR':for(let j=0;j+5<v.length;j+=6){
          const mp=map(),f=k=>op==='BZ'?[tx(v[k]),ty(v[k+1])]:[X+v[k]*mp[0],Y+v[k+1]*mp[1]],A=[X,Y],B=f(j),C=f(j+2),D=f(j+4);
          for(let t=1;t<=24;t++){const u=t/24,q=1-u;to(...[0,1].map(d=>q*q*q*A[d]+3*q*q*u*B[d]+3*q*u*u*C[d]+u*u*u*D[d]),down);}}break;
        case 'CI':{const r=Math.abs(v[0]*map()[0]);if(!r)break;const pts=arc(X,Y,r,0,360,v[1]);
          if(inPoly){poly.push({pts});poly.push({pts:[[X,Y]]});}else shape([pts],false);break;}
        case 'AA':case 'AR':{if(v.length<3)break;const mp=map(),cx=op==='AA'?tx(v[0]):X+v[0]*mp[0],cy=op==='AA'?ty(v[1]):Y+v[1]*mp[1];
          const r=Math.hypot(X-cx,Y-cy),a0=Math.atan2(Y-cy,X-cx)*180/Math.PI;for(const [px,py] of arc(cx,cy,r,a0,v[2],v[3]).slice(1))to(px,py,down);break;}
        case 'AT':case 'RT':{if(v.length<4)break;const mp=map(),f=(u,w)=>op==='AT'?[tx(u),ty(w)]:[X+u*mp[0],Y+w*mp[1]],B=f(v[0],v[1]),C=f(v[2],v[3]),A=[X,Y];
          const d=2*(A[0]*(B[1]-C[1])+B[0]*(C[1]-A[1])+C[0]*(A[1]-B[1]));if(Math.abs(d)<1e-9){to(...B,down);to(...C,down);break;}
          const q=p=>p[0]*p[0]+p[1]*p[1],cx=(q(A)*(B[1]-C[1])+q(B)*(C[1]-A[1])+q(C)*(A[1]-B[1]))/d,cy=(q(A)*(C[0]-B[0])+q(B)*(A[0]-C[0])+q(C)*(B[0]-A[0]))/d;
          const ang=p=>Math.atan2(p[1]-cy,p[0]-cx)*180/Math.PI,a0=ang(A),ccw=(ang(C)-a0+360)%360,mid=(ang(B)-a0+360)%360;
          for(const [px,py] of arc(cx,cy,Math.hypot(A[0]-cx,A[1]-cy),a0,mid<=ccw?ccw:ccw-360,v[4]).slice(1))to(px,py,down);break;}
        case 'EA':case 'RA':case 'ER':case 'RR':{if(v.length<2)break;const mp=map(),abs=op[0]==='E'?op==='EA':op==='RA',px=abs?tx(v[0]):X+v[0]*mp[0],py=abs?ty(v[1]):Y+v[1]*mp[1];
          const box=[[X,Y],[px,Y],[px,py],[X,py],[X,Y]];if(inPoly)poly.push({pts:box});else shape([box],op[0]==='R');break;}
        case 'EW':case 'WG':{if(v.length<3)break;const s=sector(Math.abs(v[0]*map()[0]),v[1]+(v[0]<0?180:0),v[2],v[3]);shape([s],op==='WG');break;}
        case 'PM':{const k=v[0]||0;if(k===0){flush();inPoly=true;poly=[{pts:[[X,Y]]}];start=[X,Y];}else if(k===2){inPoly=false;[X,Y]=start;}else poly.push({pts:[]});break;}
        case 'EP':shape(poly.map(p=>p.pts),false);break;
        case 'FP':shape(poly.map(p=>p.pts),true);break;
        case 'FT':fill=v[0]===undefined||v[0]<=2?1:v[0];break;
        case 'IP':flush();if(v.length>=4)P=v.slice(0,4);else if(v.length>=2)P=[v[0],v[1],v[0]+P[2]-P[0],v[1]+P[3]-P[1]];else P=[0,0,10870,7600];break;
        case 'SC':SC=v.length>=4&&v[0]!==v[1]?[v[0],v[1],v[2],v[3],v[4]||0]:null;break;
        case 'PW':width=v.length?Math.max(2,v[0]*40):14;break;
        case 'PC':if(v.length>=4&&v[0]>=0&&v[0]<256)pens[v[0]]='#'+v.slice(1,4).map(c=>Math.max(0,Math.min(255,Math.round(c))).toString(16).padStart(2,'0')).join('');break;
        case 'LT':{const k=Math.abs(v[0]),u=(v[1]===undefined?4:v[1])/100*Math.hypot(P[2]-P[0],P[3]-P[1]);
          const pat={0:[0.02,0.98],1:[0.02,0.98],2:[0.5,0.5],3:[0.7,0.3],4:[0.8,0.1,0.02,0.08],5:[0.7,0.1,0.1,0.1],6:[0.5,0.1,0.1,0.1,0.1,0.1]}[k];
          dash=v.length&&pat?pat.map(f=>n(Math.max(5,f*u))).join(' '):'';break;}
        case 'SI':size=v.length>=2?[v[0]*400,v[1]*400]:[114,150];break;
        case 'SR':size=[(v.length>=2?v[0]:0.75)/100*(P[2]-P[0]),(v.length>=2?v[1]:1.5)/100*(P[3]-P[1])];break;
        case 'DI':dir=v.length>=2&&(v[0]||v[1])?[v[0],v[1]]:[1,0];break;
        case 'DR':dir=v.length>=2&&(v[0]||v[1])?[v[0]*(P[2]-P[0]),v[1]*(P[3]-P[1])]:[1,0];break;
        case 'LO':lo=v[0]||1;break;
        case 'CP':{if(v.length>=2){const len=Math.hypot(...dir)||1,ux=dir[0]/len,uy=dir[1]/len,a1=v[0]*1.5*size[0],b1=v[1]*2*size[1];X+=ux*a1-uy*b1;Y+=uy*a1+ux*b1;}break;}
        default:break;
      }
    }
    flush();
    if(!out.length||!isFinite(x0)||known<2)bad();
    const pad=Math.max(40,Math.max(x1-x0,y1-y0)*0.02),w=x1-x0+2*pad,h=y1-y0+2*pad,k=1600/Math.max(w,h),W=Math.max(1,Math.round(w*k)),H=Math.max(1,Math.round(h*k));
    return '<svg xmlns="http://www.w3.org/2000/svg" width="'+W+'" height="'+H+'" viewBox="'+[n(x0-pad),n(-y1-pad),n(w),n(h)].join(' ')+'">\n<rect x="'+n(x0-pad)+'" y="'+n(-y1-pad)+'" width="'+n(w)+'" height="'+n(h)+'" fill="#fff"/>\n<g fill="none" stroke-linecap="round" stroke-linejoin="round">\n'+out.join('\n')+'\n</g>\n</svg>\n';
  }
  async function png(svg){
    const url=URL.createObjectURL(new Blob([svg],{type:'image/svg+xml'}));
    try{
      const img=new Image();await new Promise((ok,no)=>{img.onload=ok;img.onerror=()=>no(new Error('The drawing could not be rendered.'));img.src=url;});
      const c=document.createElement('canvas');c.width=img.width;c.height=img.height;c.getContext('2d').drawImage(img,0,0);
      return await new Promise(ok=>c.toBlob(ok,'image/png'));
    }finally{URL.revokeObjectURL(url);}
  }
  window.ConvertHpgl=async function(file,target){
    if(file.size>20*1024*1024)bad('This file is too large to convert here.');
    const svg=draw(new TextDecoder('windows-1252').decode(await file.arrayBuffer()));
    return target==='svg'?new Blob([svg],{type:'image/svg+xml'}):png(svg);
  };
})();
