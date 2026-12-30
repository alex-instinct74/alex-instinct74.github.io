// Neuroscan continuous EEG (.cnt) to CSV or JSON, in microvolts, with the event table.
(function(){
  const bad=m=>{throw new Error(m);};
  function read(buf){
    const u=new Uint8Array(buf),v=new DataView(buf);
    const text=(p,n)=>{const s=u.subarray(p,p+n),e=s.indexOf(0);return new TextDecoder('windows-1252').decode(e<0?s:s.subarray(0,e)).trim();};
    if(u.length>12&&text(0,4)==='RIFF')bad('This is an ANT Neuro (eego) .cnt recording. Only Neuroscan .cnt files are supported.');
    if(u.length<900||text(0,8)!=='Version')bad('This is not a Neuroscan continuous .cnt recording.');
    const nch=v.getUint16(370,true),rate=v.getUint16(376,true),declared=v.getInt32(864,true),table=v.getUint32(886,true),block=v.getInt32(894,true);
    const start=900+75*nch;
    if(!nch||nch>1024||!rate||start>u.length)bad('This recording has a damaged header.');
    if(table<=start||table>u.length)bad('This recording is cut off, or its event table position is wrong.');
    const dataBytes=table-start;let per=declared>0?dataBytes/(nch*declared):0,samples=declared;
    // Neuroscan does not record whether samples are 16 or 32 bit. A correct sample count settles it; when the
    // count was left at zero, the high half of each 32-bit word (almost always 0 or -1) does.
    if(declared===0&&dataBytes%(nch*2)===0){
      const n=Math.floor(dataBytes/4);let flat=0;for(let i=0;i<n;i++){const h=v.getInt16(start+4*i+2,true);if(h===0||h===-1)flat++;}
      per=n&&flat/n<0.5?2:n&&flat/n>0.98&&dataBytes%(nch*4)===0?4:0;samples=per?dataBytes/(nch*per):0;
    }
    if(per!==2&&per!==4)bad('The header of this recording does not match its data size, so it cannot be told whether samples are 16 or 32 bit. It may have been cut or edited.');
    const chunk=block>1?Math.max(1,Math.floor(block/per)):1;
    if(samples*nch>2e7)bad('This recording is too large to convert here.');
    if(samples%chunk)bad('This recording has a block layout this converter cannot read.');
    const channels=[];
    for(let i=0;i<nch;i++){
      const at=900+75*i,base=v.getInt16(at+47,true),scale=v.getFloat32(at+59,true)*v.getFloat32(at+71,true)/204.8;
      channels.push({label:text(at,10)||'channel_'+(i+1),base,scale,values:new Float64Array(samples)});
    }
    let p=start;
    for(let s=0;s<samples;s+=chunk)for(const c of channels)for(let k=0;k<chunk;k++,p+=per)c.values[s+k]=((per===4?v.getInt32(p,true):v.getInt16(p,true))-c.base)*c.scale;
    const events=[];
    if(table+9<=u.length){
      const type=u[table],length=v.getInt32(table+1,true),size=type===1?8:19;
      if(type>=1&&type<=3&&length>0){
        if(table+9+length>u.length||length%size)bad('The event table of this recording is cut off or damaged.');
        for(let q=table+9;q<table+9+length;q+=size){
          let offset=v.getInt32(q+4,true);if(type===3)offset*=per*nch;
          const sample=Math.max(0,Math.floor((offset-start)/(nch*per))-1);
          events.push({sample,onset_s:sample/rate,stim_type:v.getUint16(q,true),keyboard:u[q+2]&15,keypad:u[q+3]&15});
        }
      }
    }
    return {rate,bits:per*8,channels,events};
  }
  const q=x=>{let s=String(x);if(/^[=+\-@\t\r]/.test(s)&&Number.isNaN(Number(s)))s="'"+s;return /[",\r\n]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s;};
  const tidy=x=>Number.isFinite(x)?String(Number(x.toPrecision(9))):'';
  window.ConvertNeuroCnt=async function(file,target){
    if(file.size>150*1024*1024)bad('This file is too large to convert here.');
    const d=read(await file.arrayBuffer()),base=file.name.replace(/\.[^.]+$/,'');
    if(target==='json'){
      const parts=['{"sampling_rate_hz":'+d.rate+',"sample_bits":'+d.bits+',"unit":"uV","channels":['];
      d.channels.forEach((c,i)=>{parts.push((i?',\n':'\n')+JSON.stringify({label:c.label,values:Array.from(c.values,x=>Number.isFinite(x)?Number(x.toPrecision(9)):null)}));});
      parts.push('\n],"events":'+JSON.stringify(d.events)+'}\n');return new Blob(parts,{type:'application/json'});
    }
    const used=new Set(['time_s']),head=d.channels.map(c=>{let n=c.label+' [uV]',m=n,k=2;while(used.has(m))m=n+'_'+k++;used.add(m);return m;});
    const out=[['time_s',...head].map(q).join(',')+'\r\n'];let s='';
    for(let r=0;r<d.channels[0].values.length;r++){s+=tidy(r/d.rate);for(const c of d.channels)s+=','+tidy(c.values[r]);s+='\r\n';if(s.length>65536){out.push(s);s='';}}
    out.push(s);
    const data={name:base+'.csv',blob:new Blob(out,{type:'text/csv'})};
    if(!d.events.length)return data.blob;
    return {multi:[data,{name:base+'-events.csv',blob:new Blob(['onset_s,sample,stim_type,keyboard,keypad\r\n'+d.events.map(e=>[tidy(e.onset_s),e.sample,e.stim_type,e.keyboard,e.keypad].join(',')).join('\r\n')+'\r\n'],{type:'text/csv'})}]};
  };
})();
