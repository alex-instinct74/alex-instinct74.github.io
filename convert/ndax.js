// Neware battery cycler data (.ndax) to CSV or JSON.
// The record layout follows the NewareNDA project (BSD-3-Clause, (c) 2022-2024 SES AI Corporation).
(function(){
  const bad=m=>{throw Error(m||'This is not a readable Neware .ndax file.');};
  const STATUS={1:'CC_Chg',2:'CC_DChg',3:'CV_Chg',4:'Rest',5:'Cycle',7:'CCCV_Chg',8:'CP_DChg',9:'CP_Chg',10:'CR_DChg',13:'Pause',16:'Pulse',17:'SIM',19:'CV_DChg',20:'CCCV_DChg',21:'Control',22:'OCV',26:'CPCV_DChg',27:'CPCV_Chg'};
  const AUX={'103':'T','335':'t','345':'H'};
  const version=(b,kind)=>{const ft=b[0],v=b[2];if(![14,16,17].includes(v))bad('This .ndax uses data layout version '+v+', which is not supported yet (versions 14, 16 and 17 are).');if(ft!==kind)bad();return v;};
  // records sit in 4096-byte pages after a header page, with a fixed lead-in and tail on each page
  function records(b,tail,size,visit){
    const v=new DataView(b.buffer,b.byteOffset,b.byteLength);
    for(let page=4096;page+4096<=b.length;page+=4096){
      const n=Math.floor((4096-132-tail)/size);
      for(let i=0;i<n;i++)visit(v,page+132+i*size);
    }
  }
  const f=(v,p)=>v.getFloat32(p,true),i32=(v,p)=>v.getInt32(p,true);
  function main(b){
    const ver=version(b,1),rows=[];let index=0;
    records(b,4,8,(v,p)=>{index++;const volts=f(v,p);if(volts!==0)rows.push({Index:index,Voltage:ver===16?1e-4*volts:volts,Current:ver===16?f(v,p+4):1000*f(v,p+4)});});
    return rows;
  }
  function runInfo(b){
    const ver=version(b,18),map=new Map(),scale=ver===16?1/3600:1000;let last,step=0;
    records(b,ver===14?4:64,ver===14?55:100,(v,p)=>{
      const index=i32(v,p+41);if(index===0)return;
      const raw=i32(v,p+37);if(raw!==last){step++;last=raw;}
      if(!map.has(index))map.set(index,{Time:i32(v,p)/1000,dt:i32(v,p+29)/1000,qc:f(v,p+5)*scale,qd:f(v,p+9)*scale,ec:f(v,p+13)*scale,ed:f(v,p+17)*scale,stamp:i32(v,p+33)*1000+v.getInt16(p+45,true),Step:step});
    });
    return map;
  }
  function steps(b){
    const ver=version(b,7),list=[];
    records(b,ver===14?5:64,ver===14?37:100,(v,p)=>{
      if(ver===14?i32(v,p+4)===0:i32(v,p+33)===0)return;
      const s=v.getInt8(p+24);list.push({Cycle:i32(v,p)+1,Step_Index:i32(v,p+4),Status:STATUS[s]||'status_'+s});
    });
    return list;
  }
  function aux(b){
    const ver=version(b,5),map=new Map();let index=0,names;
    if(ver===16){names=['V','T'];records(b,2,7,(v,p)=>map.set(++index,[1e-4*f(v,p+1),v.getInt16(p+5,true)/10]));}
    else{names=['?'];records(b,4,4,(v,p)=>map.set(++index,[f(v,p)]));}
    return {names,map};
  }
  // rows without their own timing record are filled in from the last one, as NewareNDA does
  function interpolate(rows){
    let dt=NaN,sumT=0,sumQ=0,sumE=0;const last={};
    for(const r of rows){
      const own=r.Time!==undefined;
      if(r.dt!==undefined)dt=r.dt;
      for(const k of ['Time','stamp','qc','qd','ec','ed'])if(r[k]!==undefined)last[k]=r[k];
      const dq=dt*r.Current/3600;
      if(own){sumT=sumQ=sumE=0;}else{sumT+=dt;sumQ+=dq;sumE+=dq*r.Voltage;r.filled=1;}
      if(last.Time===undefined)continue;
      r.Time=last.Time+sumT;r.stamp=last.stamp+sumT*1000;
      r.qc=Math.abs(last.qc)+Math.abs(Math.max(0,sumQ));r.qd=Math.abs(last.qd)+Math.abs(Math.min(0,sumQ));
      r.ec=Math.abs(last.ec)+Math.abs(Math.max(0,sumE));r.ed=Math.abs(last.ed)+Math.abs(Math.min(0,sumE));
    }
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
  async function read(file){
    let zip;try{zip=await window.JSZip.loadAsync(await file.arrayBuffer());}catch(e){bad('This .ndax file is not a readable archive.');}
    const names=Object.keys(zip.files);
    let unpacked=0;const bytes=async n=>{const u=await zip.file(n).async('uint8array');unpacked+=u.length;if(unpacked>200e6)bad('This measurement is too large to convert here.');return u;};
    if(!names.includes('data.ndc'))bad('This archive has no data.ndc measurement inside.');
    const rows=main(await bytes('data.ndc'));
    if(!rows.length)bad('No measured points were found in this file.');
    if(rows.length>1.5e6)bad('This measurement is too long to convert here.');
    if(names.includes('data_runInfo.ndc')&&names.includes('data_step.ndc')){
      const info=runInfo(await bytes('data_runInfo.ndc')),list=steps(await bytes('data_step.ndc'));let step,gap=false;
      for(const r of rows){const x=info.get(r.Index);if(x){Object.assign(r,x);step=x.Step;}else{gap=true;r.Step=step;}Object.assign(r,list[r.Step-1]);}
      if(gap)interpolate(rows);
      countCycles(rows);
    }else bad('This .ndax has no run information, so its timing cannot be decoded.');
    // auxiliary channels (temperature, voltage probes), named from TestInfo.xml where it matches
    const extra=[];
    for(const n of names){const a=/data_AUX_(\d+)_(\d+)_(\d+)\.ndc$/.exec(n),s=a||/.*_(\d+)\.ndc$/.exec(n);if(s)extra.push({n,key:[+s[1],a?+a[2]:0,a?+a[3]:0]});}
    extra.sort((a,b)=>a.key[0]-b.key[0]||a.key[1]-b.key[1]||a.key[2]-b.key[2]);
    let described=[];
    if(extra.length&&zip.file('TestInfo.xml')){
      const doc=new DOMParser().parseFromString(new TextDecoder('gb18030').decode(await bytes('TestInfo.xml')).replace(/^<\?xml[^>]*\?>/,''),'application/xml');
      const info=doc.querySelector('config > TestInfo');
      if(info)described=Array.from(info.children).filter(c=>c.tagName.includes('Aux'));
      if(described.length!==extra.length)described=[];
    }
    const columns=[];
    for(let i=0;i<extra.length;i++){
      const {names:labels,map}=aux(await bytes(extra[i].n)),d=described[i];
      const id=d&&d.getAttribute('AuxID')||String(-i-1),type=d&&d.getAttribute('ChlType');
      labels.forEach((label,k)=>{let name=(label==='?'?AUX[type]||'aux':label)+id;while(columns.some(c=>c.name===name))name+='_'+(i+1);columns.push({name,map,k});});
    }
    return {rows,columns};
  }
  const short=x=>Number.isFinite(x)?+x.toPrecision(7):null;
  window.ConvertNdax=async function(file,target){
    if(file.size>60*1024*1024)bad('This file is too large to convert here.');
    let d;try{d=await read(file);}catch(e){if(e instanceof RangeError)bad('This .ndax file is cut off or damaged.');throw e;}
    const header=['Index','Cycle','Step','Step_Index','Status','Time_s','Voltage_V','Current_mA','Charge_Capacity_mAh','Discharge_Capacity_mAh','Charge_Energy_mWh','Discharge_Energy_mWh','Timestamp_UTC',...d.columns.map(c=>c.name),'Interpolated'];
    const row=r=>[r.Index,r.Cycle??null,r.Step??null,r.Step_Index??null,r.Status??null,short(r.Time),short(r.Voltage),short(r.Current),short(r.qc),short(r.qd),short(r.ec),short(r.ed),Number.isFinite(r.stamp)?new Date(r.stamp).toISOString():null,
      ...d.columns.map(c=>{const a=c.map.get(r.Index);return a?short(a[c.k]):null;}),r.filled?1:0];
    if(target==='json')return new Blob(['{"columns":'+JSON.stringify(header)+',"rows":[',d.rows.map(r=>JSON.stringify(row(r))).join(','),']}\n'],{type:'application/json'});
    const q=x=>x===null?'':/[",\r\n]/.test(x)||/^[=+@\t\r]/.test(x)?'"'+String(x).replace(/^([=+@\t\r])/,"'$1").replace(/"/g,'""')+'"':String(x);
    const out=[header.map(q).join(',')+'\r\n'];for(const r of d.rows)out.push(row(r).map(q).join(',')+'\r\n');
    return new Blob(out,{type:'text/csv'});
  };
})();
