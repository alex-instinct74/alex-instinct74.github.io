// Neware battery cycler data (legacy .nda, format versions 29 and 130) to CSV or JSON.
// The record layout follows the NewareNDA project (BSD-3-Clause, (c) 2022-2024 SES AI Corporation).
(function(){
  const bad=m=>{throw Error(m||'This is not a readable Neware .nda file.');};
  const STATUS={1:'CC_Chg',2:'CC_DChg',3:'CV_Chg',4:'Rest',5:'Cycle',7:'CCCV_Chg',8:'CP_DChg',9:'CP_Chg',10:'CR_DChg',13:'Pause',16:'Pulse',17:'SIM',19:'CV_DChg',20:'CCCV_DChg',21:'Control',22:'OCV',26:'CPCV_DChg',27:'CPCV_Chg'};
  // current range code -> factor to mA
  const RANGE=new Map();
  for(const [f,list] of [[10,[-100000000]],[0.01,[-200000,-100000,-60000,-50000,-40000,-30000,-20000,-12000,-10000,-6000,-5000,-3000,-2000,-1000,100,200,250,500]],[0.001,[-500,-100,10,20,25,50]],[0.0001,[-50,-25,-20,-10,1,2,5]],[0.00001,[-5,-2,-1]],[0,[0]],[0.1,[1000,6000,10000,12000,20000,30000,40000,50000,60000,100000,200000]]])for(const k of list)RANGE.set(k,f);
  const MAX=1.5e6;
  const same=(b,p,q,n)=>{for(let i=0;i<n;i++)if(b[p+i]!==q[i])return false;return true;};
  const find=(b,q,from)=>{for(let p=b.indexOf(q[0],from);p>=0;p=b.indexOf(q[0],p+1))if(same(b,p,q,q.length))return p;return -1;};
  const status=s=>STATUS[s]||'status_'+s;
  function parse(b){
    const v=new DataView(b.buffer,b.byteOffset,b.byteLength),u8=p=>v.getUint8(p),u32=p=>v.getUint32(p,true),f=p=>v.getFloat32(p,true),i32=p=>v.getInt32(p,true),u64=p=>Number(v.getBigUint64(p,true)),i64=p=>Number(v.getBigInt64(p,true));
    const rows=[],aux=[];
    const push=r=>{if(rows.length>=MAX)bad('This measurement is too long to convert here.');rows.push(r);};
    const readAux=p=>aux.push({Index:u32(p+2),n:u8(p+1),T:v.getInt16(p+34,true)/10,V:i32(p+22)/10000});
    const version=b[14];
    if(version===29){
      const id=[0,0,0,0,0x55,0],len=86;
      let h=find(b,id,0);
      while(h>=0&&h+4+len<b.length&&(b[h+4+len]!==0x55||b[h+4+12]===0))h=find(b,id,h+4);
      if(h<0)bad('No measured points were found in this file.');
      for(let p=h+4;p+len<=b.length;p+=len){
        if(u32(p+82)!==0)continue;
        if(b[p]===0x65){readAux(p);continue;}
        if(b[p]!==0x55||b[p+1]!==0)continue;
        const index=u32(p+2),st=u8(p+12);if(!index||!st)continue;
        const m=RANGE.get(i32(p+78));if(m===undefined)bad('This file uses a current range this converter does not know.');
        const two=x=>String(x).padStart(2,'0');
        push({Index:index,Cycle:u32(p+6)+1,key:u32(p+10),Step_Index:v.getUint16(p+10,true),Status:status(st),Time:u64(p+14)/1000,Voltage:i32(p+22)/10000,Current:i32(p+26)*m,
          qc:i64(p+38)*m/3600,qd:i64(p+46)*m/3600,ec:i64(p+54)*m/3600,ed:i64(p+62)*m/3600,
          when:v.getUint16(p+70,true)+'-'+two(u8(p+72))+'-'+two(u8(p+73))+'T'+two(u8(p+74))+':'+two(u8(p+75))+':'+two(u8(p+76))});
      }
      return {rows,aux,clock:'Timestamp_Local'};
    }
    if(version===130){
      if(b.length<1030)bad();
      const id=b.slice(1024,1030);let len=88;
      if(b[1024]===0x55){const next=find(b,[b[1024],b[1025]],1026);len=next-1024;if(next<0||len<52||len>256)bad();}
      const stamp=ms=>Number.isFinite(ms)&&Math.abs(ms)<8.6e15?new Date(ms).toISOString():null;
      for(let p=1024;p+len<=b.length;p+=len){
        if(b[p]===0x55){
          const st=u8(p+3),cap=f(p+28),energy=f(p+32);
          push({Index:u32(p+8),Cycle:u32(p+36)+1,key:u8(p+2),Step_Index:u8(p+2),Status:status(st),Time:u32(p+12)+1e-9*u32(p+16),Voltage:f(p+24),Current:f(p+20),
            qc:(cap<0?0:cap)/3600,qd:(cap>0?0:Math.abs(cap))/3600,ec:(energy<0?0:energy)/3600,ed:(energy>0?0:Math.abs(energy))/3600,
            when:stamp(u32(p+44)*1000+u32(p+48)/1e6)});
          if(len===56)aux.push({Index:u32(p+8),n:1,T:f(p+52),V:null});
        }else if(same(b,p,id,6)){
          const q=p+4;
          push({Index:u32(q+12),key:u8(q+5),Step_Index:u8(q+5),Status:status(u8(q+6)),Time:u64(q+24)/1e6,Voltage:f(q+32),Current:f(q+36),
            qc:f(q+48)/3600,ec:f(q+52)/3600,qd:f(q+56)/3600,ed:f(q+60)/3600,when:stamp(u64(q+64)/1000)});
        }else if(u32(p)===0&&b[p+4]===0x65){readAux(p+4);}
        else if(b[p]===0x81)break;
      }
      return {rows,aux,clock:'Timestamp_UTC'};
    }
    bad('This .nda uses format version '+version+', which is not supported yet (versions 29 and 130 are).');
  }
  // number cycles the way NewareNDA does by default: a new one starts with the first charge after a discharge
  function countCycles(rows){
    let cycle=1,discharged=false,wasCharging=false;
    rows.forEach((r,i)=>{
      const status=r.Status||'',charging=/^(CCCV|CC|CP)_Chg$/.test(status),starts=i===0||(charging&&!wasCharging),at=status.indexOf('_');
      wasCharging=charging;
      if(at<0){if(status==='SIM')discharged=true;}
      else if(starts&&discharged){cycle++;discharged=false;}
      else if(status.slice(at+1)==='DChg')discharged=true;
      r.Cycle=cycle;
    });
  }
  const short=x=>Number.isFinite(x)?+x.toPrecision(7):null;
  window.ConvertNda=async function(file,target){
    if(file.size>80*1024*1024)bad('This file is too large to convert here.');
    const b=new Uint8Array(await file.arrayBuffer());
    if(b.length<16||String.fromCharCode(...b.subarray(0,6))!=='NEWARE')bad('This is not a Neware .nda file.');
    let d;try{d=parse(b);}catch(e){if(e instanceof RangeError)bad('This .nda file is cut off or damaged.');throw e;}
    // one row per record number, in order
    const seen=new Set(),rows=d.rows.filter(r=>!seen.has(r.Index)&&seen.add(r.Index)).sort((a,b)=>a.Index-b.Index);
    if(!rows.length)bad('No measured points were found in this file.');
    let step=0,key;for(const r of rows){if(r.key!==key){step++;key=r.key;}r.Step=step;}
    countCycles(rows);
    const columns=new Map();
    for(const a of d.aux)for(const k of ['V','T']){
      if(a[k]===null)continue;
      let c=columns.get(k+a.n);if(!c){c={kind:k,n:a.n,map:new Map()};columns.set(k+a.n,c);}
      if(!c.map.has(a.Index))c.map.set(a.Index,a[k]);
    }
    const extra=[...columns].sort((a,b)=>(a[1].kind<b[1].kind?1:a[1].kind>b[1].kind?-1:a[1].n-b[1].n));
    const header=['Index','Cycle','Step','Step_Index','Status','Time_s','Voltage_V','Current_mA','Charge_Capacity_mAh','Discharge_Capacity_mAh','Charge_Energy_mWh','Discharge_Energy_mWh',d.clock,...extra.map(c=>c[0])];
    const row=r=>[r.Index,r.Cycle,r.Step,r.Step_Index,r.Status,short(r.Time),short(r.Voltage),short(r.Current),short(r.qc),short(r.qd),short(r.ec),short(r.ed),r.when,
      ...extra.map(c=>{const x=c[1].map.get(r.Index);return x===undefined?null:short(x);})];
    if(target==='json')return new Blob(['{"columns":'+JSON.stringify(header)+',"rows":[',rows.map(r=>JSON.stringify(row(r))).join(','),']}\n'],{type:'application/json'});
    const out=[header.join(',')+'\r\n'];for(const r of rows)out.push(row(r).join(',')+'\r\n');
    return new Blob(out,{type:'text/csv'});
  };
})();
