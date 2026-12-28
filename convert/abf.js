// Axon Binary Format recordings (.abf, versions 1 and 2) to CSV or a sweep plot
(function(){
  const bad=m=>{throw Error(m||'This is not a readable Axon .abf recording.');};
  function parse(buf){
    const v=new DataView(buf),u8=new Uint8Array(buf);
    const i16=p=>v.getInt16(p,true),u16=p=>v.getUint16(p,true),i32=p=>v.getInt32(p,true),u32=p=>v.getUint32(p,true),f32=p=>v.getFloat32(p,true);
    const text=(p,n)=>String.fromCharCode(...u8.subarray(p,p+n)).replace(/\0/g,'').replace(/\xb5/g,'u').trim();
    const sig=text(0,4);
    let fmt,start,total,channels,interval,episodes,mode,lengths=[],names=[],units=[],gain=[],offset=[];
    const scale=(instr,signal,prog,telegraphOn,telegraph,range,resolution,iOff,sOff)=>{
      let g=1/instr/signal/prog;if(telegraphOn===1)g/=telegraph;g*=range/resolution;gain.push(g);offset.push(iOff-sOff);};
    const synch=(ptr,count)=>{for(let i=0;i<count&&ptr+i*8+8<=u8.length;i++)lengths.push(i32(ptr+i*8+4));};
    if(sig==='ABF2'){
      const section=p=>({at:u32(p)*512,size:u32(p+4),count:i32(p+8)});
      const protocol=section(76),adc=section(92),strings=section(220),data=section(236),sync=section(316);
      episodes=u32(12);fmt=u16(30);mode=i16(protocol.at);interval=f32(protocol.at+2);
      const range=f32(protocol.at+110),resolution=i32(protocol.at+118);
      start=data.at;total=data.count;channels=adc.count;
      if(channels<1||channels>64||strings.size>1<<22)bad();
      // names and units are indexed substrings of the first string block
      const block=u8.subarray(strings.at,strings.at+strings.size);let cut=-1;
      for(let i=block.length-2;i>=0;i--)if(!block[i]&&!block[i+1]){cut=i;break;}
      const list=String.fromCharCode(...block.subarray(Math.max(0,cut))).split('\0').slice(1).map(s=>s.replace(/\xb5/g,'u').trim());
      for(let i=0;i<channels;i++){
        const p=adc.at+i*adc.size;
        scale(f32(p+40),f32(p+48),f32(p+28),i16(p+2),f32(p+6),range,resolution,f32(p+44),f32(p+52));
        names.push(list[i32(p+74)]||'ch'+i);units.push(list[i32(p+78)]||'?');
      }
      if(sync.count>0&&sync.count<1e6){synch(sync.at,sync.count);const sum=lengths.reduce((a,b)=>a+b,0);if(sum>0)total=sum;}
    }else if(sig==='ABF'){
      mode=i16(8);total=i32(10);episodes=i32(16);fmt=i16(100);channels=i16(120);interval=f32(122);
      start=i32(40)*512+i16(14);
      if(channels<1||channels>16)bad();
      interval*=channels;
      const extended=u8.length>=4640&&i32(40)*512>=4640;
      for(let i=0;i<channels;i++){
        const c=i16(410+i*2);if(c<0||c>15)bad();
        scale(f32(922+c*4),f32(1050+c*4),f32(730+c*4),extended?i16(4512+c*2):0,extended?f32(4576+c*4):1,f32(244),i32(252),f32(986+c*4),f32(1114+c*4));
        names.push(text(442+c*10,10)||'ch'+c);units.push(text(602+c*8,8)||'?');
      }
      const n=i32(96);if(n>0&&n<1e6)synch(i32(92)*512,n);
    }else bad();
    if(fmt!==0&&fmt!==1)bad('This recording uses an unknown sample format.');
    const rate=1e6/interval;if(!(rate>0))bad();
    const width=fmt?4:2;
    if(total<channels||start<=0)bad('This recording has no sample data.');
    if(start+total*width>u8.length)bad('This recording is cut off.');
    if(total>40e6)bad('This recording is too large to convert here.');
    const perChannel=Math.floor(total/channels);
    // gap-free is one continuous trace; variable-length event sweeps keep their own lengths
    let sweeps=[];
    const sum=lengths.reduce((a,b)=>a+b,0);
    if(mode===3||episodes<=1)sweeps=[perChannel];
    else if(lengths.length===episodes&&sum===total&&lengths.some(l=>l!==lengths[0]))sweeps=lengths.map(l=>Math.floor(l/channels));
    else{const n=Math.floor(perChannel/episodes);sweeps=Array(episodes).fill(n);}
    const value=(point,c)=>{const p=start+(point*channels+c)*width;return fmt?f32(p):i16(p)*gain[c]+offset[c];};
    return {rate,channels,names,units,sweeps,value};
  }
  const num=x=>String(+x.toPrecision(7));
  async function plot(d){
    const W=1600,L=110,R=30,H=360*Math.min(d.channels,8),c=document.createElement('canvas');c.width=W;c.height=H;
    const g=c.getContext('2d');g.fillStyle='#fff';g.fillRect(0,0,W,H);g.font='18px sans-serif';
    const starts=[];let acc=0;for(const n of d.sweeps){starts.push(acc);acc+=n;}
    const longest=d.sweeps.reduce((a,b)=>Math.max(a,b),1),tmax=longest/d.rate,cols=W-L-R;
    const nice=s=>{const m=10**Math.floor(Math.log10(s)),k=s/m;return (k>5?10:k>2?5:k>1?2:1)*m;};
    const label=(x,s)=>x.toFixed(Math.min(9,Math.max(0,-Math.floor(Math.log10(s)))));
    // overlay every sweep, one panel per channel
    for(let ch=0;ch<Math.min(d.channels,8);ch++){
      let lo=Infinity,hi=-Infinity;const total=acc;for(let i=0;i<total;i++){const y=d.value(i,ch);if(y<lo)lo=y;if(y>hi)hi=y;}
      if(!isFinite(lo)||!isFinite(hi))bad('This recording contains values that cannot be plotted.');
      if(hi===lo){hi+=1;lo-=1;}const pad=(hi-lo)*0.05;lo-=pad;hi+=pad;
      const top=ch*360+40,bottom=ch*360+300,X=t=>L+t/tmax*cols,Y=y=>bottom-(y-lo)/(hi-lo)*(bottom-top);
      g.strokeStyle='#ddd';g.lineWidth=1;g.fillStyle='#333';
      const xs=nice(tmax/10),ys=nice((hi-lo)/5);
      g.textAlign='center';for(let t=0;t<=tmax*1.0001;t+=xs){g.beginPath();g.moveTo(X(t),top);g.lineTo(X(t),bottom);g.stroke();g.fillText(label(t,xs),X(t),bottom+24);}
      g.textAlign='right';for(let y=Math.ceil(lo/ys)*ys;y<=hi;y+=ys){g.beginPath();g.moveTo(L,Y(y));g.lineTo(W-R,Y(y));g.stroke();g.fillText(label(y,ys),L-10,Y(y)+6);}
      g.textAlign='left';g.fillText(d.names[ch]+' ('+d.units[ch]+')',L,top-12);
      g.textAlign='right';g.fillText('time (s)'+(d.sweeps.length>1?', '+d.sweeps.length+' sweeps overlaid':''),W-R,bottom+50);
      g.strokeStyle=d.sweeps.length>1?'rgba(20,99,165,0.55)':'#1463a5';
      const shown=Math.min(d.sweeps.length,200),every=d.sweeps.length/shown;
      for(let k=0;k<shown;k++){
        const s=Math.floor(k*every),n=d.sweeps[s],first=starts[s],w=Math.max(1,Math.round(n/longest*cols));
        g.beginPath();let i=0;
        for(let col=0;col<w&&i<n;col++){const stop=Math.max(i+1,Math.round((col+1)/w*n));let a=Infinity,b=-Infinity;for(;i<stop&&i<n;i++){const y=d.value(first+i,ch);if(y<a)a=y;if(y>b)b=y;}
          const x=X((stop-1)/d.rate);if(col)g.lineTo(x,Y(b));else g.moveTo(x,Y(b));if(a!==b)g.lineTo(x,Y(a));}
        g.stroke();
      }
    }
    return new Promise((ok,no)=>c.toBlob(b=>b?ok(b):no(Error('Could not draw the plot.')),'image/png'));
  }
  window.ConvertAbf=async function(file,target){
    if(file.size>300*1024*1024)bad('This file is too large to convert here.');
    let d;try{d=parse(await file.arrayBuffer());}catch(e){if(e instanceof RangeError)bad('This recording is cut off or damaged.');throw e;}
    if(target==='png')return plot(d);
    const rows=d.sweeps.reduce((a,b)=>a+b,0);
    if(rows>5e6)bad('This recording has too many samples for a CSV ('+rows.toLocaleString('en-US')+' rows). Choose PNG to see it.');
    const q=s=>/[",\r\n]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s;
    const parts=['sweep,time_s,'+d.names.map((n,i)=>q(n+' ('+d.units[i]+')')).join(',')+'\r\n'];
    let point=0,chunk=[];
    d.sweeps.forEach((n,s)=>{for(let i=0;i<n;i++,point++){let line=(s+1)+','+num(i/d.rate);for(let c=0;c<d.channels;c++)line+=','+num(d.value(point,c));chunk.push(line);if(chunk.length===20000){parts.push(chunk.join('\r\n')+'\r\n');chunk=[];}}});
    if(chunk.length)parts.push(chunk.join('\r\n')+'\r\n');
    return new Blob(parts,{type:'text/csv'});
  };
})();
