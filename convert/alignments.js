// BAM alignments (.bam) to SAM or FASTQ and EDF/EDF+ signal recordings (.edf) to CSV or JSON, on device
(function(){
  const fail=m=>{throw Error(m);};
  const damagedBam='This BAM file is damaged or cut off.';
  const CAP=640*1024*1024;
  async function bgzf(b){
    // BGZF is a chain of small gzip members, each carrying its own size
    const parts=[];let p=0,n=0;
    while(p<b.length){
      if(p+18>b.length||b[p]!==31||b[p+1]!==139||b[p+2]!==8||!(b[p+3]&4))fail(parts.length?damagedBam:'This is not a BAM file.');
      const xlen=b[p+10]|b[p+11]<<8;let size=0;
      for(let e=p+12;e+4<=p+12+xlen;e+=4+(b[e+2]|b[e+3]<<8))if(b[e]===66&&b[e+1]===67)size=(b[e+4]|b[e+5]<<8)+1;
      if(!size||p+size>b.length)fail(damagedBam);
      const want=new DataView(b.buffer,b.byteOffset+p+size-4,4).getUint32(0,true);
      if(want){
        let u;try{u=new Uint8Array(await new Response(new Blob([b.subarray(p+12+xlen,p+size-8)]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());}catch(e){fail(damagedBam);}
        if(u.length!==want)fail(damagedBam);
        parts.push(u);n+=want;if(n>CAP)fail('This BAM file is too large to convert here.');
      }
      p+=size;
    }
    const out=new Uint8Array(n);let o=0;for(const u of parts){out.set(u,o);o+=u.length;}return out;
  }
  const BASES='=ACMGRSVTWYHKDBN',OPS='MIDNSHP=X';
  const COMP={A:'T',C:'G',G:'C',T:'A',M:'K',K:'M',R:'Y',Y:'R',W:'W',S:'S',V:'B',B:'V',H:'D',D:'H',N:'N','=':'='};
  const flt=v=>{if(!Number.isFinite(v))return Number.isNaN(v)?'nan':v>0?'inf':'-inf';let s=v.toPrecision(6);const e=s.indexOf('e');let m=e<0?s:s.slice(0,e),x=e<0?'':s.slice(e);if(m.includes('.'))m=m.replace(/\.?0+$/,'');if(x)x=x.replace(/e([+-])(\d)$/,'e$10$2');return m+x;};
  async function bam(file,target){
    const u=await bgzf(new Uint8Array(await file.arrayBuffer()));
    const d=new DataView(u.buffer),td=new TextDecoder();
    if(u.length<12||td.decode(u.subarray(0,4))!=='BAM\u0001')fail('This is not a BAM file.');
    let p=4;
    const need=n=>{if(n<0||p+n>u.length)fail(damagedBam);};
    const i32=()=>{need(4);const v=d.getInt32(p,true);p+=4;return v;};
    const str=n=>{need(n);let e=p+n;const z=u.indexOf(0,p);if(z>=0&&z<e)e=z;const s=td.decode(u.subarray(p,e));p+=n;return s;};
    let header=str(i32());const nref=i32(),refs=[];
    for(let i=0;i<nref;i++){const name=str(i32());refs.push([name,i32()]);}
    if(header&&!header.endsWith('\n'))header+='\n';
    if(!/^@SQ\t/m.test(header))header+=refs.map(r=>'@SQ\tSN:'+r[0]+'\tLN:'+r[1]+'\n').join('');
    const ref=i=>i<0?'*':i<refs.length?refs[i][0]:fail(damagedBam);
    const out=[];let buf=target==='sam'?header:'',count=0;
    while(p<u.length){
      const size=i32();need(size);const end=p+size;if(size<32)fail(damagedBam);
      const rid=i32(),pos=i32(),lname=u[p],mapq=u[p+1];p+=4;
      const ncig=d.getUint16(p,true),flag=d.getUint16(p+2,true);p+=4;
      const len=i32(),mrid=i32(),mpos=i32(),tlen=i32();
      const name=str(lname);need(ncig*4);
      let cig='';const ops=[];for(let i=0;i<ncig;i++,p+=4){const v=d.getUint32(p,true);ops.push(v);cig+=(v>>>4)+(OPS[v&15]||'?');}
      if(len<0)fail(damagedBam);need((len+1>>1)+len);
      let seq='';for(let i=0;i<len;i++)seq+=BASES[u[p+(i>>1)]>>(i&1?0:4)&15];p+=len+1>>1;
      let qual='';const noq=!len||u[p]===255;if(!noq)for(let i=0;i<len;i++)qual+=String.fromCharCode(33+Math.min(93,u[p+i]));p+=len;
      if(p>end)fail(damagedBam);
      if(target==='sam'){
        const tags=[];let longCigar=null;
        const num=(t)=>{let v;need({c:1,C:1,s:2,S:2,i:4,I:4,f:4}[t]||fail(damagedBam));
          if(t==='c'){v=d.getInt8(p);p+=1;}else if(t==='C'){v=u[p];p+=1;}else if(t==='s'){v=d.getInt16(p,true);p+=2;}else if(t==='S'){v=d.getUint16(p,true);p+=2;}
          else if(t==='i'){v=d.getInt32(p,true);p+=4;}else if(t==='I'){v=d.getUint32(p,true);p+=4;}else{v=flt(d.getFloat32(p,true));p+=4;}return v;};
        while(p+3<=end){
          const tag=String.fromCharCode(u[p],u[p+1]),t=String.fromCharCode(u[p+2]);p+=3;
          if(t==='A'){tags.push(tag+':A:'+String.fromCharCode(u[p]));p++;}
          else if(t==='Z'||t==='H'){const z=u.indexOf(0,p);if(z<0||z>=end)fail(damagedBam);tags.push(tag+':'+t+':'+td.decode(u.subarray(p,z)));p=z+1;}
          else if(t==='B'){const s=String.fromCharCode(u[p]);p++;const n=i32();if(n<0||n>end-p)fail(damagedBam);const a=[];for(let i=0;i<n;i++)a.push(num(s));
            if(tag==='CG'&&s==='I')longCigar=a;tags.push(tag+':B:'+s+(n?',':'')+a.join(','));}
          else{const v=num(t);tags.push(tag+':'+(t==='f'?'f':'i')+':'+v);}
        }
        // very long CIGARs are parked in the CG tag
        if(longCigar&&ops.length===2&&(ops[0]&15)===4&&(ops[0]>>>4)===len&&(ops[1]&15)===3){cig=longCigar.map(v=>(v>>>4)+OPS[v&15]).join('');tags.splice(tags.findIndex(x=>x.startsWith('CG:B:')),1);}
        buf+=[name,flag,ref(rid),pos+1,mapq,cig||'*',mrid<0?'*':mrid===rid?'=':ref(mrid),mpos+1,tlen,seq||'*',noq?'*':qual,...tags].join('\t')+'\n';
        count++;
      }else if(!(flag&0x900)){
        let s=seq,q=noq?'!'.repeat(len):qual;
        if(flag&16){s=Array.from(s,c=>COMP[c]||'N').reverse().join('');q=Array.from(q).reverse().join('');}
        const end12=(flag&0xc0)===0x40?'/1':(flag&0xc0)===0x80?'/2':'';
        buf+='@'+name+end12+'\n'+s+'\n+\n'+q+'\n';count++;
      }
      p=end;
      if(buf.length>1<<20){out.push(new Blob([buf]));buf='';}
    }
    if(target==='fastq'&&!count)fail('This BAM file has no reads to write.');
    out.push(buf);
    return new Blob(out,{type:'text/plain'});
  }

  const damagedEdf='This EDF recording is damaged or cut off.';
  async function edf(file,target){
    if(file.size>192*1024*1024)fail('This recording is too large to convert here.');
    const b=new Uint8Array(await file.arrayBuffer()),td=new TextDecoder();
    const txt=(a,n)=>td.decode(b.subarray(a,a+n)).trim();
    if(b.length<256||txt(0,8)!=='0')fail('This is not an EDF recording (BDF and other variants are not supported).');
    const hb=Number(txt(184,8)),kind=txt(192,44),dur=Number(txt(244,8)),ns=Number(txt(252,4));let nrec=Number(txt(236,8));
    if(!(ns>0&&ns<=1024&&hb===256*(ns+1)&&hb<=b.length&&dur>=0))fail(damagedEdf);
    let o=256;const field=w=>{const a=[];for(let i=0;i<ns;i++)a.push(txt(o+i*w,w));o+=ns*w;return a;};
    const label=field(16),transducer=field(80),unit=field(8),pmin=field(8).map(Number),pmax=field(8).map(Number),dmin=field(8).map(Number),dmax=field(8).map(Number),prefilter=field(80),spr=field(8).map(Number);
    if(spr.some(n=>!(Number.isInteger(n)&&n>0)))fail(damagedEdf);
    const rec=spr.reduce((a,c)=>a+c,0)*2;
    if(nrec===-1)nrec=Math.floor((b.length-hb)/rec);
    if(!(Number.isInteger(nrec)&&nrec>=0&&hb+rec*nrec<=b.length))fail(damagedEdf);
    const at=[];let a=0;for(let i=0;i<ns;i++){at.push(a);a+=spr[i]*2;}
    const sig=[],notes=[];for(let i=0;i<ns;i++)(label[i]==='EDF Annotations'?notes:sig).push(i);
    const onsets=[],events=[];
    for(let r=0;r<nrec;r++){
      notes.forEach((s,k)=>{
        const from=hb+r*rec+at[s],tals=td.decode(b.subarray(from,from+spr[s]*2)).split('\u0000');
        tals.forEach((tal,j)=>{
          if(!tal)return;const bits=tal.split('\u0014'),[onset,length]=bits[0].split('\u0015'),t=Number(onset);
          if(!Number.isFinite(t))return;
          if(k===0&&j===0)onsets[r]=t;
          for(const s of bits.slice(1))if(s)events.push(Object.assign({onset:t},length?{duration:Number(length)}:{},{text:s}));
        });
      });
    }
    // EDF+ counts from the header start time; the first record carries the sub-second remainder
    const start=onsets[0]||0;
    for(const e of events)e.onset=+(e.onset-start).toFixed(7);
    const info={format:kind.startsWith('EDF+')?kind.slice(0,5):'EDF',patient:txt(8,80),recording:txt(88,80),startDate:txt(168,8),startTime:txt(176,8),startFraction:start,records:nrec,recordSeconds:dur,
      signals:sig.map(i=>({label:label[i],unit:unit[i],sampleRate:dur?spr[i]/dur:null,samples:spr[i]*nrec,physicalMin:pmin[i],physicalMax:pmax[i],digitalMin:dmin[i],digitalMax:dmax[i],transducer:transducer[i],prefilter:prefilter[i]})),annotations:events};
    if(target==='json')return new Blob([JSON.stringify(info,null,2)],{type:'application/json'});
    if(!sig.length)fail('This file only holds annotations. Use JSON to read them.');
    if(!(dur>0))fail('This recording has no sample timing. Use JSON to read its header.');
    const d=new DataView(b.buffer);
    const gain=sig.map(i=>{if(!(dmax[i]>dmin[i])||!Number.isFinite(pmax[i]-pmin[i]))fail(damagedEdf);return (pmax[i]-pmin[i])/(dmax[i]-dmin[i]);});
    const value=(k,r,j)=>{const i=sig[k];return +((d.getInt16(hb+r*rec+at[i]+j*2,true)-dmin[i])*gain[k]+pmin[i]).toPrecision(8);};
    const cell=s=>/[",\r\n]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s;
    const names=sig.map(i=>cell(label[i]+(unit[i]?' ('+unit[i]+')':'')));
    const max=Math.max(...sig.map(i=>spr[i]));
    const aligned=sig.every(i=>max%spr[i]===0);
    const total=sig.reduce((a,i)=>a+spr[i],0)*nrec;
    if(total>12e6)fail('This recording has too many samples to write as CSV here. JSON still works for the header.');
    const out=[];let buf=(aligned?'time (s),'+names.join(','):'time (s),signal,value')+'\n';
    const time=(r,j,n)=>+((onsets[r]!==undefined?onsets[r]-start:r*dur)+j*dur/n).toFixed(7);
    for(let r=0;r<nrec;r++){
      if(aligned){
        for(let j=0;j<max;j++)buf+=time(r,j,max)+','+sig.map((i,k)=>{const step=max/spr[i];return j%step?'':value(k,r,j/step);}).join(',')+'\n';
      }else{
        sig.forEach((i,k)=>{for(let j=0;j<spr[i];j++)buf+=time(r,j,spr[i])+','+names[k]+','+value(k,r,j)+'\n';});
      }
      if(buf.length>1<<20){out.push(new Blob([buf]));buf='';}
    }
    out.push(buf);
    return new Blob(out,{type:'text/csv'});
  }
  window.ConvertAlignments=async function(file,ext,target){
    if(ext==='edf')return edf(file,target);
    if(file.size>160*1024*1024)fail('This BAM file is too large to convert here.');
    return bam(file,target);
  };
})();
