// Touchstone network parameter files (.s1p to .s8p) from RF simulators and network analyzers,
// converted on this device to CSV, JSON or a magnitude plot.
(function(){
  const bad=m=>{throw Error(m||'This is not a readable Touchstone file.');};
  const UNIT={HZ:1,KHZ:1e3,MHZ:1e6,GHZ:1e9};
  function read(text,ext){
    let unit=1e9,type='S',format='MA',ref=50,option=false,version=1,ports=0,order='21_12',matrix='full',refs=null,inData=false,wantRefs=false,skipping=false;
    const nums=[],comments=[];
    for(const raw of text.replace(/^\uFEFF/,'').split(/\r\n|\n|\r/)){
      const bang=raw.indexOf('!');
      if(bang>=0){const c=raw.slice(bang+1).trim();if(c&&!nums.length&&comments.length<200)comments.push(c);}
      let line=(bang>=0?raw.slice(0,bang):raw).trim();
      if(!line)continue;
      if(line[0]==='#'){
        if(option)continue;option=true;
        const w=line.slice(1).trim().toUpperCase().split(/\s+/);
        for(let i=0;i<w.length;i++){
          if(UNIT[w[i]])unit=UNIT[w[i]];else if(/^[SYZGH]$/.test(w[i]))type=w[i];else if(/^(MA|DB|RI)$/.test(w[i]))format=w[i];else if(w[i]==='R')ref=+w[++i]||50;
        }
        continue;
      }
      if(line[0]==='['){
        const m=/^\[([^\]]+)\]\s*(.*)$/.exec(line);if(!m)bad();
        const key=m[1].toLowerCase().replace(/\s+/g,' ').trim(),val=m[2].trim();
        wantRefs=false;
        if(key==='version')version=+val||2;
        else if(key==='number of ports')ports=+val|0;
        else if(key==='two-port data order'||key==='two-port order')order=val;
        else if(key==='matrix format')matrix=val.toLowerCase();
        else if(key==='reference'){refs=val?val.split(/\s+/).map(Number):[];wantRefs=true;}
        else if(key==='network data'){inData=true;skipping=false;}
        else if(key==='noise data'||key==='end')break;
        else if(key==='mixed-mode order')bad('Mixed-mode Touchstone files are not supported.');
        else if(key==='begin information')skipping=true;
        else if(key==='end information')skipping=false;
        continue;
      }
      if(skipping)continue;
      if(version>1&&!inData){if(wantRefs)refs.push(...line.split(/\s+/).map(Number));continue;}
      for(const w of line.split(/[\s,]+/)){
        const v=Number(w);if(!Number.isFinite(v))bad('Unexpected value "'+w.slice(0,20)+'" in the data.');
        nums.push(v);
      }
      if(nums.length>4e6)bad('This file holds too many values to convert here.');
    }
    if(!ports){const m=/^s([1-9]\d?)p$/.exec(ext);ports=m?+m[1]:0;}
    if(!(ports>0&&ports<=16))bad('The number of ports could not be determined.');
    const cells=[];
    for(let i=0;i<ports;i++)for(let j=0;j<ports;j++){
      if(matrix==='lower'&&j>i)continue;if(matrix==='upper'&&j<i)continue;cells.push([i,j]);
    }
    if(ports===2&&matrix==='full'&&order==='21_12'){cells.splice(0,4,[0,0],[1,0],[0,1],[1,1]);}
    const size=1+cells.length*2,points=[];
    let k=0;
    for(;k+size<=nums.length;k+=size){
      const f=nums[k]*unit;
      // two-port files may end with noise data, which starts where the frequency steps back
      if(version===1&&ports===2&&points.length&&f<=points[points.length-1].f)break;
      const m=Array.from({length:ports},()=>Array(ports).fill(null));
      cells.forEach(([i,j],c)=>{
        const a=nums[k+1+c*2],b=nums[k+2+c*2];
        let re,im;
        if(format==='RI'){re=a;im=b;}else{const r=format==='DB'?Math.pow(10,a/20):a,t=b*Math.PI/180;re=r*Math.cos(t);im=r*Math.sin(t);}
        // version 1 files store Z, Y, G and H values normalised to the reference resistance
        if(version===1&&type!=='S'){
          const s=type==='Z'?ref:type==='Y'?1/ref:type==='H'?(i===j?(i===0?ref:1/ref):1):(i===j?(i===0?1/ref:ref):1);
          re*=s;im*=s;
        }
        m[i][j]=[re,im];
        if(matrix!=='full')m[j][i]=[re,im];
      });
      points.push({f,m});
    }
    const noise=version===1&&ports===2&&k<nums.length&&points.length&&nums[k]*unit<=points[points.length-1].f;
    if(!points.length||(!noise&&k!==nums.length))bad('The data does not divide into complete frequency points for a '+ports+'-port network.');
    return {version,ports,type,format,reference:refs&&refs.length===ports?refs:ref,comments,points,noise:!!noise};
  }
  const name=(d,i,j)=>d.type+(i+1)+(d.ports>9?'_':'')+(j+1);
  const num=v=>Number.isFinite(v)?+v.toPrecision(10):'';
  const mag=c=>Math.hypot(c[0],c[1]),deg=c=>Math.atan2(c[1],c[0])*180/Math.PI,db=c=>20*Math.log10(mag(c));
  function pairs(d){const L=[];for(let i=0;i<d.ports;i++)for(let j=0;j<d.ports;j++)L.push([i,j]);return L;}
  function csv(d){
    const P=pairs(d),s=d.type==='S';
    const head=['frequency_hz'];for(const [i,j] of P){const n=name(d,i,j);head.push(n+(s?'_db':'_mag'),n+'_deg',n+'_real',n+'_imag');}
    const rows=d.points.map(p=>{const r=[num(p.f)];for(const [i,j] of P){const c=p.m[i][j];r.push(s?(mag(c)?num(db(c)):'-inf'):num(mag(c)),num(deg(c)),num(c[0]),num(c[1]));}return r.join(',');});
    return head.join(',')+'\n'+rows.join('\n')+'\n';
  }
  function plot(d){
    const P=pairs(d).slice(0,d.ports>4?d.ports:16),s=d.type==='S';
    const y=c=>s?Math.max(-200,db(c)):mag(c);
    const f0=d.points[0].f,f1=d.points[d.points.length-1].f;
    let lo=Infinity,hi=-Infinity;
    for(const p of d.points)for(const [i,j] of P){const v=y(p.m[i][j]);if(v<lo)lo=v;if(v>hi)hi=v;}
    if(!(hi>lo)){lo-=1;hi+=1;}
    const ticks=(a,b,n)=>{const raw=(b-a)/n,e=Math.pow(10,Math.floor(Math.log10(raw))),step=[1,2,5,10].map(m=>m*e).find(v=>v>=raw),out=[];for(let v=Math.ceil(a/step-1e-9)*step;v<=b+step*1e-9;v+=step)out.push(Math.abs(v)<step*1e-6?0:v);return {step,out};};
    const ty=ticks(lo,hi,8);lo=Math.min(lo,Math.floor(lo/ty.step)*ty.step);hi=Math.max(hi,Math.ceil(hi/ty.step)*ty.step);
    const u=f1>=1e9?['GHz',1e9]:f1>=1e6?['MHz',1e6]:f1>=1e3?['kHz',1e3]:['Hz',1];
    const W=1400,H=800,L=90,R=150,T=50,B=70,pw=W-L-R,ph=H-T-B;
    const c=document.createElement('canvas');c.width=W;c.height=H;const g=c.getContext('2d');
    g.fillStyle='#fff';g.fillRect(0,0,W,H);
    const X=f=>L+(f1>f0?(f-f0)/(f1-f0):0.5)*pw,Y=v=>T+(hi-v)/(hi-lo)*ph;
    g.font='15px sans-serif';g.strokeStyle='#ddd';g.fillStyle='#222';g.lineWidth=1;
    g.textAlign='right';g.textBaseline='middle';
    for(const v of ticks(lo,hi,8).out){g.beginPath();g.moveTo(L,Y(v));g.lineTo(L+pw,Y(v));g.stroke();g.fillText(String(+v.toPrecision(6)),L-8,Y(v));}
    g.textAlign='center';g.textBaseline='top';
    for(const v of (f1>f0?ticks(f0/u[1],f1/u[1],10).out:[f0/u[1]])){const x=X(v*u[1]);g.beginPath();g.moveTo(x,T);g.lineTo(x,T+ph);g.stroke();g.fillText(String(+v.toPrecision(6)),x,T+ph+8);}
    g.fillText('Frequency ('+u[0]+')',L+pw/2,T+ph+36);
    g.strokeStyle='#888';g.strokeRect(L,T,pw,ph);
    g.save();g.translate(22,T+ph/2);g.rotate(-Math.PI/2);g.textBaseline='middle';g.fillText(s?'Magnitude (dB)':d.type+' magnitude ('+(d.type==='Z'?'ohm':d.type==='Y'?'S':'mixed units')+')',0,0);g.restore();
    g.font='bold 18px sans-serif';g.textBaseline='middle';g.fillText(d.ports+'-port '+d.type+' parameters, '+d.points.length+' points'+(P.length<d.ports*d.ports?' (first row only)':''),L+pw/2,24);
    const COL=['#1f77b4','#d62728','#2ca02c','#ff7f0e','#9467bd','#8c564b','#e377c2','#17becf','#bcbd22','#444444','#000080','#006400','#8b0000','#ff1493','#808000','#008b8b'];
    g.font='15px sans-serif';g.textAlign='left';
    P.forEach(([i,j],k)=>{
      g.strokeStyle=g.fillStyle=COL[k%COL.length];g.lineWidth=2;g.setLineDash(k>=8?[8,4]:[]);
      g.save();g.beginPath();g.rect(L,T,pw,ph);g.clip();g.beginPath();
      d.points.forEach((p,n)=>{const x=X(p.f),v=Y(y(p.m[i][j]));n?g.lineTo(x,v):g.moveTo(x,v);});
      if(d.points.length===1)g.arc(X(f0),Y(y(d.points[0].m[i][j])),3,0,7);
      g.stroke();g.restore();
      const ly=T+14+k*24;g.beginPath();g.moveTo(L+pw+16,ly);g.lineTo(L+pw+46,ly);g.stroke();g.fillText(name(d,i,j),L+pw+54,ly);
    });
    return c;
  }
  window.ConvertTouchstone=async function(file,target){
    if(file.size>20*1024*1024)bad('This file is too large (20 MB limit).');
    const d=read(await file.text(),file.name.split('.').pop().toLowerCase());
    if(target==='csv')return new Blob([csv(d)],{type:'text/csv'});
    if(target==='json')return new Blob([JSON.stringify({touchstoneVersion:d.version===1?'1':String(d.version),ports:d.ports,parameter:d.type,sourceFormat:d.format,referenceOhms:d.reference,comments:d.comments,noiseDataSkipped:d.noise,values:'[real, imaginary] per matrix cell, row then column',points:d.points.map(p=>({frequencyHz:p.f,matrix:p.m}))})],{type:'application/json'});
    const c=plot(d);
    return await new Promise((res,rej)=>c.toBlob(b=>b?res(b):rej(Error('This picture could not be saved.')),'image/png'));
  };
})();
