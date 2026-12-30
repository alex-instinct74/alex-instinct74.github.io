// BIOPAC AcqKnowledge recordings (.acq) to a CSV of the waveforms. Event markers and the journal are not included.
(function(){
  const bad=m=>{throw new Error(m||'This is not a readable AcqKnowledge recording, or it is damaged.');};
  async function inflate(bytes){return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer());}
  async function read(buf){
    const v=new DataView(buf),u=new Uint8Array(buf),size=buf.byteLength;
    if(size<200)bad();
    const a=v.getInt32(2,false),b=v.getInt32(2,true),le=b>0&&(a<=0||b<a),rev=le?b:a;
    if(rev<30||rev>200)bad();
    const i16=o=>v.getInt16(o,le),i32=o=>v.getInt32(o,le),f64=o=>v.getFloat64(o,le),late=rev>=61;
    const text=(o,n)=>{let s=u.subarray(o,o+n);const z=s.indexOf(0);if(z>=0)s=s.subarray(0,z);return new TextDecoder(late?'utf-8':'windows-1252').decode(s);};
    const count=i16(10),dt=f64(16);
    if(!(count>0&&count<=256)||!(dt>0&&isFinite(dt)))bad();
    const compressed=late?i32(972)!==0:rev>=41&&i32(PRE)!==0;
    let o=i32(6);
    if(rev>=124)for(let p=i16(2398);p>0;p--){const n=i32(o);if(n<=0)bad();o+=n;}
    const ch=[];
    for(let i=0;i<count;i++){
      const len=i32(o);if(len<112||o+len>size)bad();
      const at=late?152:250,div=rev>=38&&len>=at+2?i16(o+at)||1:1;
      ch.push({name:text(o+6,40).trim(),units:text(o+68,20).trim(),n:i32(o+88),scale:f64(o+92),offset:f64(o+100),div});
      o+=len;
    }
    const foreign=late?i32(o):i16(o);if(foreign<0)bad();o+=foreign;
    let start=-1;
    for(let s=0;s<4096&&o+s+count*4<=size;s++){
      let ok=true;for(let i=0;i<count&&ok;i++){const z=i16(o+s+i*4),t=i16(o+s+i*4+2);ok=(z===8&&(t===0||t===1))||(z===2&&t===2);}
      if(ok){start=o+s;break;}
    }
    if(start<0)bad();
    let total=0;
    ch.forEach((c,i)=>{c.size=i16(start+i*4);if(c.n<0||c.div<1||c.div>100000)bad();total+=c.n;});
    if(total>6000000)bad('This recording has too many samples to convert in the browser.');
    let data=start+count*4;
    if(compressed){
      // the per-channel compressed blocks sit after the markers and journal; find the run that matches every channel
      const chain=p=>{const out=[];for(const c of ch){if(p+60>size)return null;const l1=i32(p+44),l2=i32(p+48),un=i32(p+52),co=i32(p+56);if(l1<0||l1>1000||l2<0||l2>1000||un!==c.n*c.size||co<=0)return null;const d=p+60+l1+l2;if(d+co>size||u[d]!==0x78)return null;out.push([d,co]);p=d+co;}return out;};
      const want=ch[0].n*ch[0].size;let found=null;
      for(let p=data;p+60<=size&&!found;p++)if(i32(p+52)===want)found=chain(p);
      if(!found)bad('The compressed data in this recording could not be found.');
      for(let i=0;i<ch.length;i++){
        const c=ch[i],[d,co]=found[i],raw=await inflate(u.subarray(d,d+co));if(raw.length!==c.n*c.size)bad();
        const r=new DataView(raw.buffer);c.values=new Float64Array(c.n);
        for(let k=0;k<c.n;k++)c.values[k]=c.size===2?r.getInt16(k*2,true)*c.scale+c.offset:r.getFloat64(k*8,true);
      }
    }else{
      // samples are interleaved; a channel with divider d appears on every d-th tick
      for(const c of ch){c.values=new Float64Array(c.n);c.got=0;}
      let left=total,cut=false;
      for(let t=0;left>0&&!cut;t++){
        let any=false;
        for(const c of ch){
          if(c.got>=c.n)continue;any=true;
          if(t%c.div)continue;
          if(data+c.size>size){cut=true;break;}
          c.values[c.got++]=c.size===2?i16(data)*c.scale+c.offset:f64(data);data+=c.size;left--;
        }
        if(!any)break;
      }
      if(cut)bad('This recording is cut off before the end of its data.');
    }
    return {ch,dt};
  }
  const PRE=1936;
  const quote=s=>{if(/^[=+\-@\t\r]/.test(s))s="'"+s;return /[",\r\n]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s;};
  window.ConvertAcq=async function(file){
    if(file.size>100*1024*1024)bad('This file is too large to convert here.');
    const {ch,dt}=await read(await file.arrayBuffer());
    const ticks=ch.reduce((m,c)=>Math.max(m,c.n?(c.n-1)*c.div+1:0),0);
    if(!ticks)bad('This recording holds no samples.');
    // only ticks where at least one channel has a sample become rows
    const step=ch.reduce((g,c)=>{let x=g,y=c.div;while(y)[x,y]=[y,x%y];return x;},0);
    const parts=[['Time (s)',...ch.map((c,i)=>quote((c.name||'Channel '+(i+1))+(c.units?' ('+c.units+')':'')))].join(',')+'\r\n'];
    let rows=[];
    for(let t=0;t<ticks;t+=step){
      if(!ch.some(c=>t%c.div===0&&t/c.div<c.n))continue;
      rows.push(+(t*dt/1000).toFixed(9)+','+ch.map(c=>t%c.div===0&&t/c.div<c.n?c.values[t/c.div]:'').join(','));
      if(rows.length===20000){parts.push(rows.join('\r\n')+'\r\n');rows=[];}
    }
    if(rows.length)parts.push(rows.join('\r\n')+'\r\n');
    return new Blob(parts,{type:'text/csv'});
  };
})();
