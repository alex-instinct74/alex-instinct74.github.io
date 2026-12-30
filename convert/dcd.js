// DCD molecular dynamics trajectories (CHARMM, NAMD, LAMMPS) to XYZ or CSV. DCD stores no atom names.
(function(){
  const bad=m=>{throw new Error(m);};
  const short=v=>{if(!Number.isFinite(v))return v;for(let p=1;p<10;p++){const s=Number(v.toPrecision(p));if(Math.fround(s)===v)return s;}return v;};
  function read(buf){
    const v=new DataView(buf);let le=true,mark=4;
    if(buf.byteLength<100)bad('This is not a DCD trajectory.');
    const tag=at=>String.fromCharCode(...new Uint8Array(buf,at,4));
    if(tag(4)==='CORD'){le=v.getInt32(0,true)===84;if(!le&&v.getInt32(0,false)!==84)bad('This is not a DCD trajectory.');}
    else if(tag(8)==='CORD'){mark=8;le=v.getBigInt64(0,true)===84n;if(!le&&v.getBigInt64(0,false)!==84n)bad('This is not a DCD trajectory.');}
    else bad('This is not a DCD trajectory.');
    let at=0;
    const marker=()=>{if(at+mark>buf.byteLength)bad('This trajectory is cut off.');const n=mark===4?v.getInt32(at,le):Number(v.getBigInt64(at,le));at+=mark;return n;};
    const record=()=>{const n=marker();if(n<0||at+n+mark>buf.byteLength)bad('This trajectory is cut off or damaged.');const start=at;at+=n;if(marker()!==n)bad('This trajectory is damaged.');return [start,n];};
    const [h]=record();const c=Array.from({length:20},(_,i)=>v.getInt32(h+4+4*i,le));
    const charmm=c[19]!==0,fixed=c[8];
    const delta=charmm?v.getFloat32(h+4+36,le):v.getFloat64(h+4+36,le);
    // Some writers give the title block a length that does not cover all its lines, so fall back to the line count.
    let ts,tn;{const n=marker(),lines=at+4<=buf.byteLength?v.getInt32(at,le):-1,real=4+80*lines;const ok=m=>m>=0&&at+m+mark<=buf.byteLength&&(mark===4?v.getInt32(at+m,le):Number(v.getBigInt64(at+m,le)))===n;
      if(ok(n))tn=n;else if(lines>=0&&lines<1000&&ok(real))tn=real;else bad('This trajectory is cut off or damaged.');ts=at;at+=tn+mark;}
    const titles=[];for(let p=ts+4;p+80<=ts+tn;p+=80)titles.push(new TextDecoder('latin1').decode(new Uint8Array(buf,p,80)).replace(/[\0\s]+$/,''));
    const [ns,nn]=record();if(nn!==4)bad('This trajectory is damaged.');const atoms=v.getInt32(ns,le);
    if(!(atoms>0&&atoms<=10000000)||fixed<0||fixed>=atoms)bad('This trajectory is damaged.');
    let free=null;if(fixed){const [fs,fn]=record();if(fn!==4*(atoms-fixed))bad('This trajectory is damaged.');free=Array.from({length:atoms-fixed},(_,i)=>v.getInt32(fs+4*i,le)-1);if(free.some(i=>i<0||i>=atoms))bad('This trajectory is damaged.');}
    const frames=[];let first=null;
    while(at<buf.byteLength){
      let cell=null;
      if(charmm&&c[10]===1){const [s,n]=record();if(n!==48)bad('This trajectory is damaged.');cell=Array.from({length:6},(_,i)=>v.getFloat64(s+8*i,le));}
      const count=frames.length&&free?atoms-fixed:atoms,xyz=[];
      for(let axis=0;axis<3;axis++){
        const [s,n]=record();if(n!==4*count)bad('This trajectory is damaged.');
        const a=frames.length&&free?Float32Array.from(first[axis]):new Float32Array(atoms);
        for(let i=0;i<count;i++)a[frames.length&&free?free[i]:i]=v.getFloat32(s+4*i,le);
        xyz.push(a);
      }
      if(charmm&&c[11]===1)record();
      if(!first)first=xyz;
      frames.push({cell,xyz});
      if(frames.length*atoms>3000000)bad('This trajectory is too large to convert here (limit is 3 million atom positions).');
    }
    if(!frames.length)bad('This trajectory holds no frames.');
    return {atoms,frames,titles,start:c[1],step:c[2],delta};
  }
  // Unit cell is stored as A, gamma, B, beta, alpha, C. NAMD and CHARMM often store angle cosines,
  // and newer CHARMM stores the symmetric box matrix instead.
  function box(cell){
    if(!cell)return null;const [a,g,b,be,al,c]=cell;let ang=[al,be,g];
    if(ang.every(x=>Math.abs(x)<=1))return [a,b,c,...ang.map(x=>90-Math.asin(x)*180/Math.PI)];
    if([a,b,c,...ang].some(x=>x<0)||ang.some(x=>x>180)){
      const [h0,h1,h2,h3,h4,h5]=cell,e=[[h0,h1,h3],[h1,h2,h4],[h3,h4,h5]],len=e.map(x=>Math.hypot(...x));
      const angle=(i,j)=>Math.acos((e[i][0]*e[j][0]+e[i][1]*e[j][1]+e[i][2]*e[j][2])/(len[i]*len[j]))*180/Math.PI;
      return [...len,angle(1,2),angle(0,2),angle(0,1)];
    }
    return [a,b,c,...ang];
  }
  window.ConvertDcd=async function(file,target){
    if(file.size>200*1024*1024)bad('This file is too large to convert here.');
    const d=read(await file.arrayBuffer()),out=[];
    const step=i=>d.start+i*d.step;
    if(target==='csv'){
      const boxed=d.frames.some(f=>f.cell);
      out.push('frame,step,atom,x,y,z'+(boxed?',box_a,box_b,box_c,alpha,beta,gamma':'')+'\r\n');
      d.frames.forEach((f,n)=>{const bx=boxed?','+(box(f.cell)||['','','','','','']).join(','):'';let s='';for(let i=0;i<d.atoms;i++){s+=(n+1)+','+step(n)+','+(i+1)+','+short(f.xyz[0][i])+','+short(f.xyz[1][i])+','+short(f.xyz[2][i])+bx+'\r\n';if(s.length>65536){out.push(s);s='';}}out.push(s);});
      return new Blob(out,{type:'text/csv'});
    }
    d.frames.forEach((f,n)=>{const bx=box(f.cell);let s=d.atoms+'\n'+'frame '+(n+1)+' step '+step(n)+(bx?' box '+bx.join(' '):'')+'\n';for(let i=0;i<d.atoms;i++){s+='X '+short(f.xyz[0][i])+' '+short(f.xyz[1][i])+' '+short(f.xyz[2][i])+'\n';if(s.length>65536){out.push(s);s='';}}out.push(s);});
    return new Blob(out,{type:'chemical/x-xyz'});
  };
})();
