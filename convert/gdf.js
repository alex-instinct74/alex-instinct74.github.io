// GDF biosignal recordings (EEG, ECG and others), GDF 1.x and 2.x, to CSV or JSON in physical units.
(function(){
  const bad=m=>{throw new Error(m);};
  const SIZE={1:1,2:1,3:2,4:2,5:4,6:4,7:8,8:8,16:4,17:8,279:3,535:3};
  const PREFIX={0:'',1:'da',2:'h',3:'k',4:'M',5:'G',16:'d',17:'c',18:'m',19:'u',20:'n',21:'p'};
  const UNITS={512:'',544:'%',736:'deg',2496:'Hz',3872:'mmHg',4256:'V',4288:'Ohm',4384:'K',6048:'degC'};
  function read(buf){
    const u=new Uint8Array(buf),v=new DataView(buf);
    const text=(p,n)=>{const s=u.subarray(p,p+n),e=s.indexOf(0);return new TextDecoder('windows-1252').decode(e<0?s:s.subarray(0,e)).trim();};
    if(u.length<256||text(0,4)!=='GDF')bad('This is not a GDF recording.');
    const version=Number(text(4,4));if(!(version>=1&&version<3))bad('This GDF version is not supported.');
    const old=version<1.9;
    const hl=old?Number(v.getBigInt64(184,true)):v.getUint16(184,true)*256;
    let records=Number(v.getBigInt64(236,true));
    const num=v.getUint32(244,true),den=v.getUint32(248,true),ns=old?v.getUint32(252,true):v.getUint16(252,true);
    if(!(ns>0&&ns<=2048)||!num||!den||hl<256*(ns+1)||hl>u.length)bad('This recording has a damaged header.');
    const at=(off,i,size)=>256+off*ns+i*size;
    const channels=[];let recordBytes=0;
    for(let i=0;i<ns;i++){
      const spr=v.getUint32(at(216,i,4),true),type=v.getUint32(at(220,i,4),true);
      if(!SIZE[type])bad('This recording uses a sample type that is not supported.');
      let unit=old?text(at(96,i,8),8):text(96*ns+256+6*i,6);
      if(!unit&&!old){const code=v.getUint16(256+102*ns+2*i,true),base=code&~31;if(UNITS[base]!==undefined&&PREFIX[code&31]!==undefined)unit=UNITS[base]?PREFIX[code&31]+UNITS[base]:'';}
      const pmin=v.getFloat64(at(104,i,8),true),pmax=v.getFloat64(at(112,i,8),true);
      const dmin=old?Number(v.getBigInt64(at(120,i,8),true)):v.getFloat64(at(120,i,8),true),dmax=old?Number(v.getBigInt64(at(128,i,8),true)):v.getFloat64(at(128,i,8),true);
      let scale=(pmax-pmin)/(dmax-dmin),shift=pmin-dmin*scale;if(!Number.isFinite(scale)||!Number.isFinite(shift)||scale===0){scale=1;shift=0;}
      channels.push({label:text(at(0,i,16),16)||'channel_'+(i+1),unit,spr,type,rate:spr*den/num,scale,shift,offset:recordBytes});
      recordBytes+=spr*SIZE[type];
    }
    if(!recordBytes)bad('This recording holds no samples.');
    const known=records>=0;if(!known)records=Math.floor((u.length-hl)/recordBytes);
    if(hl+records*recordBytes>u.length)bad('This recording is cut off or damaged.');
    if(records*channels.reduce((a,c)=>a+c.spr,0)>2e7)bad('This recording is too large to convert here.');
    for(const c of channels){
      const n=c.spr*records,out=new Float64Array(n),size=SIZE[c.type],t=c.type;
      const get=t===1?p=>v.getInt8(p):t===2?p=>u[p]:t===3?p=>v.getInt16(p,true):t===4?p=>v.getUint16(p,true):t===5?p=>v.getInt32(p,true):t===6?p=>v.getUint32(p,true):t===7?p=>Number(v.getBigInt64(p,true)):t===8?p=>Number(v.getBigUint64(p,true)):t===16?p=>v.getFloat32(p,true):t===17?p=>v.getFloat64(p,true):t===279?p=>((u[p]|u[p+1]<<8|u[p+2]<<16)<<8)>>8:p=>u[p]|u[p+1]<<8|u[p+2]<<16;
      let k=0;for(let r=0;r<records;r++){let p=hl+r*recordBytes+c.offset;for(let s=0;s<c.spr;s++,p+=size)out[k++]=get(p)*c.scale+c.shift;}
      c.values=out;
    }
    const events=[];let p=hl+records*recordBytes;
    if(known&&p+8<=u.length){
      const mode=u[p],tri=q=>u[q]|u[q+1]<<8|u[q+2]<<16;
      let count,rate;if(version<1.94){rate=tri(p+1);count=v.getUint32(p+4,true);}else{count=tri(p+1);rate=v.getFloat32(p+4,true);}
      if(!(rate>0))rate=Math.max(...channels.map(c=>c.rate));
      p+=8;
      if((mode===1||mode===3)&&count){
        if(count>1e6||p+count*(mode===3?12:6)>u.length)bad('The event table of this recording is cut off or damaged.');
        for(let i=0;i<count;i++){
          const e={onset_s:(v.getUint32(p+4*i,true)-1)/rate,type:v.getUint16(p+4*count+2*i,true)};
          if(mode===3){e.channel=v.getUint16(p+6*count+2*i,true);e.duration_s=v.getUint32(p+8*count+4*i,true)/rate;}
          events.push(e);
        }
      }
    }
    return {version:text(4,4),channels,events};
  }
  const q=x=>{let s=String(x);if(/^[=+\-@\t\r]/.test(s)&&Number.isNaN(Number(s)))s="'"+s;return /[",\r\n]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s;};
  const tidy=x=>Number.isFinite(x)?String(Number(x.toPrecision(12))):'';
  window.ConvertGdf=async function(file,target){
    if(file.size>150*1024*1024)bad('This file is too large to convert here.');
    const d=read(await file.arrayBuffer()),base=file.name.replace(/\.[^.]+$/,'');
    const hex=t=>'0x'+t.toString(16).padStart(4,'0');
    if(target==='json'){
      const parts=['{"gdf_version":'+JSON.stringify(d.version)+',"channels":['];
      d.channels.forEach((c,i)=>{parts.push((i?',\n':'\n')+JSON.stringify({label:c.label,unit:c.unit,sampling_rate_hz:c.rate,values:Array.from(c.values,x=>Number.isFinite(x)?Number(x.toPrecision(12)):null)}));});
      parts.push('\n],"events":'+JSON.stringify(d.events)+'}\n');return new Blob(parts,{type:'application/json'});
    }
    const groups=new Map();for(const c of d.channels){if(!c.spr)continue;if(!groups.has(c.rate))groups.set(c.rate,[]);groups.get(c.rate).push(c);}
    const files=[];
    for(const [rate,list] of groups){
      const used=new Set(['time_s']),head=list.map(c=>{let n=c.label+(c.unit?' ['+c.unit+']':''),m=n,k=2;while(used.has(m))m=n+'_'+k++;used.add(m);return m;});
      const out=[['time_s',...head].map(q).join(',')+'\r\n'];let s='';
      for(let r=0;r<list[0].values.length;r++){s+=tidy(r/rate);for(const c of list)s+=','+tidy(c.values[r]);s+='\r\n';if(s.length>65536){out.push(s);s='';}}
      out.push(s);files.push({name:base+(groups.size>1?'-'+String(Number(rate.toPrecision(6))).replace('.','p')+'Hz':'')+'.csv',blob:new Blob(out,{type:'text/csv'})});
    }
    if(d.events.length){
      const durations=d.events.some(e=>'duration_s' in e);
      files.push({name:base+'-events.csv',blob:new Blob(['onset_s,type_hex,type'+(durations?',channel,duration_s':'')+'\r\n'+d.events.map(e=>tidy(e.onset_s)+','+hex(e.type)+','+e.type+(durations?','+e.channel+','+tidy(e.duration_s):'')).join('\r\n')+'\r\n'],{type:'text/csv'})});
    }
    return files.length===1?files[0].blob:{multi:files};
  };
})();
