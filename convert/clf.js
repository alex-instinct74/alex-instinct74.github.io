// ACES Common LUT Format (.clf) and Autodesk color transforms (.ctf): the steps are applied
// in order on this device and written as a .cube table or a before/after preview.
(function(){
  const bad=m=>{throw Error(m||'This is not a readable color transform file.');};
  const DEPTH={'8i':255,'10i':1023,'12i':4095,'16i':65535,'16f':1,'32f':1};
  const TINY=1.1754943508e-38;
  const kids=(e,n)=>[...e.children].filter(c=>c.localName===n),kid=(e,n)=>kids(e,n)[0];
  const list=t=>String(t||'').trim().split(/[\s,]+/).filter(Boolean).map(v=>{const x=Number(v);if(Number.isFinite(x))return x;if(/^[+-]?inf(inity)?$/i.test(v))return v[0]==='-'?-Infinity:Infinity;if(/^nan$/i.test(v))return NaN;bad('A number in this file cannot be read.');});
  const attr=(e,n,d)=>{if(!e||!e.hasAttribute(n))return d;const x=Number(e.getAttribute(n));if(!Number.isFinite(x))bad('A setting in this file is not a number.');return x;};
  const half=h=>{const s=h&0x8000?-1:1,e=(h>>10)&31,m=h&1023;return e===0?s*m*Math.pow(2,-24):e===31?(m?NaN:s*Infinity):s*(1+m/1024)*Math.pow(2,e-15);};
  const scratch=new Float32Array(1),bits=new Uint32Array(scratch.buffer);
  // the 16-bit float just at or below the size of v
  function halfBelow(v){
    const sign=v<0?0x8000:0,a=Math.min(Math.abs(v),65504);
    scratch[0]=a;const b=bits[0],e=(b>>>23)-127;
    if(a===0)return sign;
    if(e<-14)return sign|Math.floor(a*16777216);
    return sign|((e+15)<<10)|((b>>>13)&1023);
  }
  function array(e){
    const a=kid(e,'Array');if(!a)bad('A table in this file is missing.');
    if(kid(e,'IndexMap'))bad('This file uses an index map, which is not supported.');
    const dim=String(a.getAttribute('dim')||'').trim().split(/\s+/).map(Number),values=list(a.textContent);
    if(!dim.length||dim.some(v=>!Number.isInteger(v)||v<1||v>65536))bad('A table in this file has a bad size.');
    return {dim,values};
  }
  const each=f=>v=>[f(v[0],0),f(v[1],1),f(v[2],2)];
  // every step returns {apply(rgb), mixes} where mixes means one channel affects another
  function step(e){
    const name=e.localName,inS=DEPTH[e.getAttribute('inBitDepth')],outS=DEPTH[e.getAttribute('outBitDepth')];
    if(!inS||!outS)bad('A step in this file has no usable bit depth.');
    const style=e.getAttribute('style')||'';
    if(name==='Matrix'){
      const {dim,values}=array(e),[rows,cols]=dim;
      if(rows<3||rows>4||cols<rows||cols>rows+1||values.length!==rows*cols)bad('A matrix in this file has a bad size.');
      const m=[0,1,2].map(r=>[0,1,2].map(c=>values[r*cols+c]*inS/outS)),offsets=cols>rows||(rows===4&&cols===4&&dim[2]===3),off=[0,1,2].map(r=>offsets?values[r*cols+cols-1]/outS:0);
      if(dim[2]===4&&[0,1,2].some(r=>values[r*cols+3]))bad('This matrix mixes the transparency channel into color, which a color table cannot hold.');
      const mixes=m.some((row,r)=>row.some((v,c)=>r!==c&&v!==0));
      return {mixes,apply:v=>[0,1,2].map(r=>m[r][0]*v[0]+m[r][1]*v[1]+m[r][2]*v[2]+off[r])};
    }
    if(name==='LUT1D'){
      if(e.getAttribute('hueAdjust'))bad('This file uses a hue-preserving table, which is not supported.');
      const {dim,values}=array(e),[n,ch]=dim,halfIn=e.getAttribute('halfDomain')==='true',raw=e.getAttribute('rawHalfs')==='true';
      if(dim.length!==2||(ch!==1&&ch!==3)||n<2||values.length!==n*ch||(halfIn&&n!==65536))bad('A 1D table in this file has a bad size.');
      // infinities and blanks in a table are pinned to the largest 16-bit float
      const data=(raw?values.map(half):values).map(v=>(Number.isNaN(v)?0:Math.max(-65504,Math.min(65504,v)))/outS);
      const at=(i,c)=>data[i*ch+(ch===3?c:0)];
      const mix=(a,b,t)=>t<=0?a:t>=1?b:a+(b-a)*t;
      return {mixes:false,native:halfIn?0:n,apply:each((x,c)=>{
        if(Number.isNaN(x))x=0;
        if(halfIn){const h=halfBelow(x),lo=half(h),up=half(h+1);return mix(at(h,c),at(h+1,c),Number.isFinite(up)&&up!==lo?(x-lo)/(up-lo):0);}
        const p=Math.max(0,Math.min(1,x))*(n-1),i=Math.min(n-2,Math.floor(p));return mix(at(i,c),at(i+1,c),p-i);
      })};
    }
    if(name==='LUT3D'){
      const {dim,values}=array(e),n=dim[0];
      if(dim.length!==4||dim[1]!==n||dim[2]!==n||dim[3]!==3||n<2||n>129||values.length!==n*n*n*3)bad('A 3D table in this file has a bad size.');
      const data=values.map(v=>v/outS),tetra=e.getAttribute('interpolation')==='tetrahedral';
      // blue changes fastest in this format
      const at=(r,g,b,c)=>data[((r*n+g)*n+b)*3+c];
      return {mixes:true,native:n,apply:v=>{
        const p=v.map(x=>Math.max(0,Math.min(1,x||0))*(n-1)),i=p.map(x=>Math.min(n-2,Math.floor(x))),f=p.map((x,k)=>x-i[k]);
        const out=[0,0,0];
        const add=(dr,dg,db,w)=>{if(!w)return;for(let c=0;c<3;c++)out[c]+=w*at(i[0]+dr,i[1]+dg,i[2]+db,c);};
        if(tetra){
          const order=[0,1,2].sort((a,b)=>f[b]-f[a]),corner=[0,0,0];let prev=1;
          for(const axis of order){add(...corner,prev-f[axis]);prev=f[axis];corner[axis]=1;}
          add(1,1,1,prev);
        }else for(let k=0;k<8;k++){const x=k&1,y=k>>1&1,z=k>>2&1;add(x,y,z,(x?f[0]:1-f[0])*(y?f[1]:1-f[1])*(z?f[2]:1-f[2]));}
        return out;
      }};
    }
    if(name==='Range'){
      const read=(n,s)=>{const c=kid(e,n);return c?list(c.textContent)[0]/s:null;};
      const a=read('minInValue',inS),b=read('maxInValue',inS),c=read('minOutValue',outS),d=read('maxOutValue',outS);
      if((a===null)!==(c===null)||(b===null)!==(d===null)||(a===null&&b===null))bad('A range step in this file is incomplete.');
      const scale=a!==null&&b!==null?(d-c)/(b-a):1,off=a!==null?c-a*scale:d-b*scale,clamp=style!=='noClamp';
      return {mixes:false,apply:each(x=>{let y=x*scale+off;if(clamp){if(c!==null&&!(y>=c))y=c;if(d!==null&&y>d)y=d;}return y;})};
    }
    if(name==='ASC_CDL'){
      const sop=kid(e,'SOPNode'),sat=kid(e,'SatNode')||kid(e,'SATNode');
      const three=(n,d)=>{const c=sop&&kid(sop,n);if(!c)return [d,d,d];const v=list(c.textContent);if(v.length!==3)bad('A color correction in this file is incomplete.');return v;};
      const slope=three('Slope',1),offset=three('Offset',0),power=three('Power',1),s=sat&&kid(sat,'Saturation')?list(kid(sat,'Saturation').textContent)[0]:1;
      const kind={'':'F','Fwd':'F','v1.2_Fwd':'F','Rev':'R','v1.2_Rev':'R','FwdNoClamp':'f','noClampFwd':'f','RevNoClamp':'r','noClampRev':'r'}[style];
      if(!kind)bad('This file uses an unknown color correction style.');
      const clamp=kind==='F'||kind==='R',limit=v=>clamp?v.map(x=>x>0?Math.min(1,x):0):v;
      const saturate=(v,k)=>{const l=0.2126*v[0]+0.7152*v[1]+0.0722*v[2];return v.map(x=>l+k*(x-l));};
      const raise=(x,p)=>clamp||x>0?Math.pow(x,p):x;
      return {mixes:s!==1,apply:kind==='F'||kind==='f'
        ?v=>limit(saturate(limit(v.map((x,c)=>x*slope[c]+offset[c])).map((x,c)=>raise(x,power[c])),s))
        :v=>limit(limit(saturate(limit(v),s?1/s:0)).map((x,c)=>(raise(x,power[c]?1/power[c]:0)-offset[c])*(slope[c]?1/slope[c]:0)))};
    }
    if(name==='Exponent'||name==='Gamma'){
      const tag=name==='Exponent'?'ExponentParams':'GammaParams',key=name==='Exponent'?'exponent':'gamma';
      const all=kids(e,tag),m=/^(basic|basicMirror|basicPassThru|moncurve|moncurveMirror)(Fwd|Rev)$/i.exec(style);
      if(!m||!all.length)bad('This file uses a power curve style that is not supported.');
      const kind=m[1].toLowerCase(),rev=m[2].toLowerCase()==='rev';
      const params=['R','G','B'].map(ch=>{const p=all.find(x=>x.getAttribute('channel')===ch)||all.find(x=>!x.hasAttribute('channel'));return p?{g:attr(p,key,1),k:attr(p,'offset',0)}:{g:1,k:0};});
      const curves=params.map(({g,k})=>{
        if(kind.startsWith('basic')){
          const q=rev?1/g:g;
          return kind==='basic'?x=>Math.pow(Math.max(0,x),q):kind==='basicmirror'?x=>Math.sign(x)*Math.pow(Math.abs(x),q):x=>x>0?Math.pow(x,q):x;
        }
        // a power curve with a straight segment near black
        const G=Math.max(1.000001,g),K=Math.max(1e-6,k),xb=K/(G-1),slope=((G-1)/K)*Math.pow(K*G/((G-1)*(K+1)),G),yb=xb*slope;
        const f=rev?y=>y>yb?(1+K)*Math.pow(y,1/G)-K:y/slope:x=>x>xb?Math.pow((x+K)/(1+K),G):x*slope;
        return kind==='moncurvemirror'?x=>Math.sign(x)*f(Math.abs(x)):f;
      });
      return {mixes:false,apply:each((x,c)=>curves[c](x))};
    }
    if(name==='Log'){
      const all=kids(e,'LogParams');
      if(all.some(p=>p.hasAttribute('refWhite')||p.hasAttribute('gamma')))bad('This file uses older film-scan log settings, which are not supported.');
      const simple={log10:x=>Math.log10(Math.max(x,TINY)),log2:x=>Math.log2(Math.max(x,TINY)),antiLog10:x=>Math.pow(10,x),antiLog2:x=>Math.pow(2,x)}[style];
      if(simple)return {mixes:false,apply:each(simple)};
      if(!['linToLog','logToLin','cameraLinToLog','cameraLogToLin'].includes(style))bad('This file uses a log style that is not supported.');
      const curves=['R','G','B'].map(ch=>{
        const p=all.find(x=>x.getAttribute('channel')===ch)||all.find(x=>!x.hasAttribute('channel'));
        const base=attr(p,'base',2),ls=attr(p,'logSideSlope',1),lo=attr(p,'logSideOffset',0),is=attr(p,'linSideSlope',1),io=attr(p,'linSideOffset',0);
        const fwd=x=>ls*Math.log(Math.max(is*x+io,TINY))/Math.log(base)+lo,inv=y=>(Math.pow(base,(y-lo)/ls)-io)/is;
        if(style==='linToLog')return fwd;if(style==='logToLin')return inv;
        const br=attr(p,'linSideBreak',null);if(br===null)bad('A camera log step has no break point.');
        const s=attr(p,'linearSlope',ls*is/((is*br+io)*Math.log(base))),o=fwd(br)-s*br,yb=fwd(br);
        return style==='cameraLinToLog'?x=>x<=br?s*x+o:fwd(x):y=>y<=yb?(y-o)/s:inv(y);
      });
      return {mixes:false,apply:each((x,c)=>curves[c](x))};
    }
    bad('This file uses a "'+name.replace(/[^\w]/g,'').slice(0,30)+'" step, which is not supported.');
  }
  function read(src){
    const doc=new DOMParser().parseFromString(src,'application/xml');
    if(doc.getElementsByTagName('parsererror').length)bad('This file is not well-formed XML.');
    const root=doc.documentElement;if(!root||root.localName!=='ProcessList')bad();
    const nodes=[...root.children].filter(c=>!['Description','Info','InputDescriptor','OutputDescriptor','Id'].includes(c.localName));
    if(!nodes.length)bad('This transform has no steps.');
    if(nodes.length>200)bad('This transform has too many steps.');
    const steps=nodes.map(step);
    const info=(kid(root,'Description')?.textContent||root.getAttribute('name')||root.getAttribute('id')||'').trim().replace(/\s+/g,' ');
    return {steps,title:info.slice(0,120)};
  }
  function cube(t){
    const mixes=t.steps.some(s=>s.mixes),only=t.steps.length===1?t.steps[0].native:0;
    const n=only||(mixes?65:4096),run=v=>{for(const s of t.steps)v=s.apply(v);return v;};
    const fix=v=>Number.isFinite(v)?+v.toFixed(8):Number.isNaN(v)?0:v>0?65504:-65504;
    const out=[];if(t.title)out.push('TITLE "'+t.title.replace(/["\r\n]/g,"'")+'"');
    out.push('LUT_'+(mixes?3:1)+'D_SIZE '+n);
    const line=(r,g,b)=>out.push(run([r,g,b]).map(fix).join(' '));
    if(mixes){for(let b=0;b<n;b++)for(let g=0;g<n;g++)for(let r=0;r<n;r++)line(r/(n-1),g/(n-1),b/(n-1));}
    else for(let i=0;i<n;i++)line(i/(n-1),i/(n-1),i/(n-1));
    return out.join('\n')+'\n';
  }
  window.ConvertClf=async function(file,target){
    if(file.size>60*1024*1024)bad('This file is too large to read here.');
    const text=cube(read((await file.text()).replace(/^\uFEFF/,'')));
    if(target==='cube')return new Blob([text],{type:'text/plain'});
    return window.ConvertLut(new File([text],'table.cube'),'cube','png');
  };
})();
