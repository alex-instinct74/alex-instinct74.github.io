// GDSII chip layouts (.gds) to an SVG drawing or a JSON summary. Runs only on this device.
(function(){
  const bad=m=>{throw new Error(m||'This is not a readable GDSII layout.');};
  const esc=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c])).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g,'');
  const COLORS=['#3b6fd4','#d4513b','#2f9e62','#c08a1e','#8a4fc4','#1b9aa8','#c4458a','#6b7a2a','#5b5bd6','#b0602c','#3d8f3d','#a23b5a'];
  function parse(u){
    const d=new DataView(u.buffer,u.byteOffset,u.byteLength);
    if(u.length<8||d.getUint16(0)!==6||d.getUint16(2)!==2)bad();
    const str=(o,n)=>{let e=o+n;while(e>o&&u[e-1]===0)e--;return new TextDecoder('latin1').decode(u.subarray(o,e));};
    // GDSII reals: sign bit, base-16 exponent in excess 64, 56-bit fraction
    const real=o=>{let m=0;for(let i=1;i<8;i++)m=m*256+u[o+i];const v=m/Math.pow(2,56)*Math.pow(16,(u[o]&127)-64);return u[o]&128?-v:v;};
    const ints=(o,n)=>{const a=[];for(let i=0;i<n;i+=4)a.push(d.getInt32(o+i));return a;};
    const lib={name:'',userUnit:0.001,meters:1e-9,cells:new Map()};
    let p=0,cell=null,el=null,points=0,ended=false;
    while(p+4<=u.length){
      const len=d.getUint16(p),t=u[p+2],o=p+4,n=len-4;
      if(len<4||p+len>u.length)bad('This GDSII file is cut off or damaged.');
      p+=len;
      if(t===0x04){ended=true;break;}
      else if(t===0x02)lib.name=str(o,n);
      else if(t===0x03&&n>=16){lib.userUnit=real(o);lib.meters=real(o+8);}
      else if(t===0x05){cell={name:'',els:[]};}
      else if(t===0x06&&cell){cell.name=str(o,n);lib.cells.set(cell.name,cell);}
      else if(t===0x07)cell=null;
      else if([0x08,0x09,0x0A,0x0B,0x0C,0x15,0x2D].includes(t))el={type:t,layer:0,dt:0,width:0,path:0,b:0,e:0,mag:1,angle:0,flip:false,xy:[],cols:1,rows:1,ref:'',text:''};
      else if(el){
        if(t===0x0D)el.layer=d.getInt16(o);
        else if(t===0x0E||t===0x16||t===0x2E)el.dt=d.getInt16(o);
        else if(t===0x0F)el.width=Math.abs(d.getInt32(o));
        else if(t===0x10){el.xy=el.xy.concat(ints(o,n));points+=n/8;if(points>1500000)bad('This layout is too large to draw in a browser.');}
        else if(t===0x12)el.ref=str(o,n);
        else if(t===0x13){el.cols=d.getInt16(o);el.rows=d.getInt16(o+2);}
        else if(t===0x19)el.text=str(o,n);
        else if(t===0x1A)el.flip=!!(u[o]&128);
        else if(t===0x1B)el.mag=real(o);
        else if(t===0x1C)el.angle=real(o);
        else if(t===0x21)el.path=d.getInt16(o);
        else if(t===0x30)el.b=d.getInt32(o);
        else if(t===0x31)el.e=d.getInt32(o);
        else if(t===0x11){if(cell)cell.els.push(el);el=null;}
      }
    }
    if(!ended)bad('This GDSII file is cut off or damaged.');
    if(!lib.cells.size)bad('This GDSII file has no cells.');
    return lib;
  }
  // every placement of a reference as [x,y]
  function places(el){
    const x=el.xy;
    if(el.type===0x0A)return [[x[0],x[1]]];
    if(x.length<6||el.cols<1||el.rows<1)return [];
    const a=[];
    for(let i=0;i<el.cols;i++)for(let j=0;j<el.rows;j++)a.push([x[0]+i*(x[2]-x[0])/el.cols+j*(x[4]-x[0])/el.rows,x[1]+i*(x[3]-x[1])/el.cols+j*(x[5]-x[1])/el.rows]);
    return a;
  }
  const isRef=e=>e.type===0x0A||e.type===0x0B;
  function tops(lib){
    const used=new Set();for(const c of lib.cells.values())for(const e of c.els)if(isRef(e))used.add(e.ref);
    const t=[...lib.cells.values()].filter(c=>!used.has(c.name));
    return t.length?t:[...lib.cells.values()].slice(-1);
  }
  function ends(el){
    const a=[];for(let i=0;i+1<el.xy.length;i+=2)a.push([el.xy[i],el.xy[i+1]]);
    if(el.path===4&&a.length>1){
      const push=(i,j,by)=>{const dx=a[i][0]-a[j][0],dy=a[i][1]-a[j][1],l=Math.hypot(dx,dy);if(l)a[i]=[a[i][0]+dx/l*by,a[i][1]+dy/l*by];};
      push(0,1,el.b);push(a.length-1,a.length-2,el.e);
    }
    return a;
  }
  function boxer(lib){
    const memo=new Map(),busy=new Set();
    const add=(b,x,y)=>{if(x<b[0])b[0]=x;if(y<b[1])b[1]=y;if(x>b[2])b[2]=x;if(y>b[3])b[3]=y;};
    return function box(c){
      if(memo.has(c.name))return memo.get(c.name);
      if(busy.has(c.name)||busy.size>60)bad('This layout has cells that contain themselves or nest too deeply.');
      busy.add(c.name);
      const b=[Infinity,Infinity,-Infinity,-Infinity];
      for(const e of c.els){
        if(isRef(e)){
          const k=lib.cells.get(e.ref);if(!k)continue;const kb=box(k);if(kb[0]>kb[2])continue;
          const r=e.angle*Math.PI/180,cs=Math.cos(r),sn=Math.sin(r);
          const pl=places(e);if(!pl.length)continue;
          const corner=e.type===0x0B?[0,e.rows-1,(e.cols-1)*e.rows,e.cols*e.rows-1].map(i=>pl[i]):pl;
          for(const q of [[kb[0],kb[1]],[kb[2],kb[1]],[kb[0],kb[3]],[kb[2],kb[3]]]){
            const x=q[0]*e.mag,y=q[1]*e.mag*(e.flip?-1:1);
            for(const o of corner)add(b,o[0]+x*cs-y*sn,o[1]+x*sn+y*cs);
          }
        }else{
          const pts=e.type===0x09?ends(e):null,h=e.type===0x09?e.width/2*(e.path===2?Math.SQRT2:1):0;
          if(pts)for(const q of pts){add(b,q[0]-h,q[1]-h);add(b,q[0]+h,q[1]+h);}
          else for(let i=0;i+1<e.xy.length;i+=2)add(b,e.xy[i],e.xy[i+1]);
        }
      }
      busy.delete(c.name);memo.set(c.name,b);return b;
    };
  }
  function svg(lib){
    const box=boxer(lib),top=tops(lib),boxes=top.map(box).map(b=>b[0]>b[2]?null:b);
    const real=boxes.filter(Boolean);if(!real.length)bad('This layout has no shapes to draw.');
    const layers=[...new Set([...lib.cells.values()].flatMap(c=>c.els.filter(e=>!isRef(e)).map(e=>e.layer)))].sort((a,b)=>a-b);
    const color=l=>COLORS[layers.indexOf(l)%COLORS.length];
    const ids=new Map([...lib.cells.keys()].map((n,i)=>[n,'c'+i]));
    const size=Math.max(...real.map(b=>Math.max(b[2]-b[0],b[3]-b[1])))||1;
    // Browsers clamp very large SVG numbers, so draw in the file's user unit (usually microns) or rescale to fit
    const spread=size*(top.length+1),f=lib.userUnit>0&&size*lib.userUnit>=10&&spread*lib.userUnit<=1e6?lib.userUnit:10000/size;
    const q=v=>+(v*f).toFixed(6),gap=size*0.05,fs=q(size/90);
    let drawn=0;const defs=[];
    for(const c of lib.cells.values()){
      const out=[];
      for(const e of c.els){
        if(isRef(e)){
          if(!ids.has(e.ref))continue;
          for(const o of places(e)){
            if(++drawn>300000)bad('This layout is too large to draw in a browser.');
            const t=['translate('+q(o[0])+' '+q(o[1])+')'];
            if(e.angle)t.push('rotate('+e.angle+')');
            if(e.mag!==1||e.flip)t.push('scale('+e.mag+' '+(e.flip?-e.mag:e.mag)+')');
            out.push('<use href="#'+ids.get(e.ref)+'" transform="'+t.join(' ')+'"/>');
          }
        }else if(e.type===0x08||e.type===0x2D){
          out.push('<polygon points="'+e.xy.map(q).join(' ')+'" fill="'+color(e.layer)+'" fill-opacity="0.55"/>');
        }else if(e.type===0x09){
          const pts=ends(e).map(v=>q(v[0])+','+q(v[1])).join(' ');
          const cap=e.path===1?'round':e.path===2?'square':'butt';
          out.push('<polyline points="'+pts+'" fill="none" stroke="'+color(e.layer)+'" stroke-opacity="0.55" stroke-linecap="'+cap+'" stroke-linejoin="'+(e.path===1?'round':'miter')+'" '+(e.width?'stroke-width="'+q(e.width)+'"':'stroke-width="1" vector-effect="non-scaling-stroke"')+'/>');
        }else if(e.type===0x0C&&e.text){
          out.push('<text transform="translate('+q(e.xy[0])+' '+q(e.xy[1])+') scale(1 -1)" font-size="'+fs+'" font-family="sans-serif" text-anchor="middle" dominant-baseline="central" fill="#222">'+esc(e.text)+'</text>');
        }
      }
      defs.push('<g id="'+ids.get(c.name)+'">'+out.join('')+'</g>');
    }
    // several top cells sit side by side
    let x=0,h=0;const uses=[];
    top.forEach((c,i)=>{const b=boxes[i];if(!b)return;h=Math.max(h,b[3]-b[1]);uses.push({c,b,x});x+=b[2]-b[0]+gap;});
    const pad=q(size*0.02),vw=q(x-gap)+2*pad||1,vh=q(h)+2*pad||1,k=1600/Math.max(vw,vh);
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="'+[-pad,-pad,vw,vh].join(' ')+'" width="'+Math.max(1,Math.round(vw*k))+'" height="'+Math.max(1,Math.round(vh*k))+'">\n<title>'+esc(lib.name)+'</title>\n<defs>\n'+defs.join('\n')+'\n</defs>\n<rect x="'+-pad+'" y="'+-pad+'" width="'+vw+'" height="'+vh+'" fill="#fff"/>\n'+
      uses.map(t=>'<g transform="translate('+q(t.x-t.b[0])+' '+q(h+t.b[1])+') scale(1 -1)"><use href="#'+ids.get(t.c.name)+'"/></g>').join('\n')+'\n</svg>\n';
  }
  function summary(lib){
    const names={8:'polygons',9:'paths',10:'references',11:'arrays',12:'labels',21:'nodes',45:'boxes'};
    const layers=new Map(),box=boxer(lib),um=lib.meters*1e6;
    const cells=[...lib.cells.values()].map(c=>{
      const n={},refs={},labels=[];
      for(const e of c.els){
        n[names[e.type]]=(n[names[e.type]]||0)+1;
        if(isRef(e))refs[e.ref]=(refs[e.ref]||0)+(e.type===0x0B?e.cols*e.rows:1);
        else{const k=e.layer+'/'+e.dt;layers.set(k,(layers.get(k)||0)+1);}
        if(e.type===0x0C&&labels.length<200)labels.push(e.text);
      }
      const b=box(c),r={name:c.name,...n};
      if(b[0]<=b[2])r.size_um=[+((b[2]-b[0])*um).toFixed(6),+((b[3]-b[1])*um).toFixed(6)];
      if(Object.keys(refs).length)r.places=refs;
      if(labels.length)r.label_text=labels;
      return r;
    });
    return JSON.stringify({library:lib.name,database_unit_meters:+lib.meters.toPrecision(12),user_units_per_database_unit:+lib.userUnit.toPrecision(12),top_cells:tops(lib).map(c=>c.name),layers:[...layers].map(([k,v])=>({'layer/datatype':k,shapes:v})).sort((a,b)=>a['layer/datatype'].localeCompare(b['layer/datatype'],undefined,{numeric:true})),cells},null,2);
  }
  window.ConvertGds=async function(file,target){
    if(file.size>40*1024*1024)bad('This layout is too large to open in a browser (40 MB limit).');
    const lib=parse(new Uint8Array(await file.arrayBuffer()));
    return target==='json'?new Blob([summary(lib)],{type:'application/json'}):new Blob([svg(lib)],{type:'image/svg+xml'});
  };
})();
