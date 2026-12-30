// GROMACS .trr trajectories to XYZ (positions) or CSV (positions, velocities, forces). Units: angstrom, ps.
(function(){
  const bad=m=>{throw new Error(m);};
  function read(buf){
    const v=new DataView(buf);let at=0,total=0;const frames=[];
    const need=n=>{if(n<0||at+n>buf.byteLength)bad('This trajectory is cut off.');};
    const int=()=>{need(4);const x=v.getInt32(at);at+=4;return x;};
    while(at<buf.byteLength){
      if(int()!==1993)bad(frames.length?'This trajectory is damaged.':'This is not a GROMACS TRR trajectory.');
      int();const len=int();need(len);if(len!==12||String.fromCharCode(...new Uint8Array(buf,at,12))!=='GMX_trn_file')bad('This is not a GROMACS TRR trajectory.');at+=12;
      const [ir,e,boxSize,vir,pres,top,sym,xs,vs,fs,atoms,step,nre]=Array.from({length:13},int);
      if(!(atoms>0)||ir||e||top||sym)bad('This trajectory uses a layout this converter cannot read.');
      const real=boxSize?boxSize/9:(xs||vs||fs)/(atoms*3);
      if(real!==4&&real!==8)bad('This trajectory is damaged.');
      const get=()=>{need(real);const x=real===8?v.getFloat64(at):v.getFloat32(at);at+=real;return x;};
      const time=get();get();
      const block=(size,count)=>{if(!size)return null;if(size!==count*real)bad('This trajectory is damaged.');need(size);const a=new Float64Array(count);for(let i=0;i<count;i++)a[i]=get();return a;};
      const box=block(boxSize,9);need(vir+pres);at+=vir+pres;
      total+=atoms;if(total>2000000)bad('This trajectory is too large to convert here (limit is 2 million atom records).');
      // nm to angstrom for positions, nm/ps to angstrom/ps for velocities, kJ/mol/nm to kJ/mol/angstrom for forces
      const scale=(a,k)=>a&&a.map(x=>x*k);
      frames.push({atoms,step,time,real,box:scale(box,10),x:scale(block(xs,atoms*3),10),v:scale(block(vs,atoms*3),10),f:scale(block(fs,atoms*3),0.1)});
    }
    if(!frames.length)bad('This trajectory holds no frames.');
    return frames;
  }
  const single=v=>{for(let p=1;p<10;p++){const s=Number(v.toPrecision(p));if(Math.fround(s)===Math.fround(v))return s;}return Math.fround(v);};
  function cell(m,num){
    if(!m)return null;const e=[0,3,6].map(i=>Array.from(m.slice(i,i+3))),len=e.map(x=>Math.hypot(...x));
    if(len.some(l=>!l))return null;
    const angle=(i,j)=>num(Math.acos((e[i][0]*e[j][0]+e[i][1]*e[j][1]+e[i][2]*e[j][2])/(len[i]*len[j]))*180/Math.PI);
    return [...len.map(num),angle(1,2),angle(0,2),angle(0,1)];
  }
  window.ConvertTrr=async function(file,target){
    if(file.size>100*1024*1024)bad('This file is too large to convert here.');
    const frames=read(await file.arrayBuffer()),out=[],csv=target==='csv';
    const hasV=frames.some(f=>f.v),hasF=frames.some(f=>f.f);
    if(!csv&&!frames.some(f=>f.x))bad('This trajectory holds no positions. Choose CSV to get what it does hold.');
    if(csv)out.push('frame,step,time_ps,atom,x,y,z'+(hasV?',vx,vy,vz':'')+(hasF?',fx,fy,fz':'')+',box_a,box_b,box_c,alpha,beta,gamma\r\n');
    frames.forEach((f,n)=>{
      const num=f.real===4?single:x=>x,bx=cell(f.box,num),t=num(f.time);
      if(!csv&&!f.x)return;
      let s=csv?'':f.atoms+'\nframe '+(n+1)+' step '+f.step+' time_ps '+t+(bx?' box '+bx.join(' '):'')+'\n';
      const three=(a,i)=>a?[num(a[3*i]),num(a[3*i+1]),num(a[3*i+2])]:['','',''];
      for(let i=0;i<f.atoms;i++){
        s+=csv?[n+1,f.step,t,i+1,...three(f.x,i),...(hasV?three(f.v,i):[]),...(hasF?three(f.f,i):[]),...(bx||['','','','','',''])].join(',')+'\r\n':'X '+three(f.x,i).join(' ')+'\n';
        if(s.length>65536){out.push(s);s='';}
      }
      out.push(s);
    });
    return new Blob(out,{type:csv?'text/csv':'chemical/x-xyz'});
  };
})();
