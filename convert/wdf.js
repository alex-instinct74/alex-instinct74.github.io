// Renishaw WiRE Raman files (.wdf) to CSV or JSON
(function(){
  const bad=m=>{throw Error(m||'This is not a readable Renishaw WiRE (.wdf) file.');};
  const UNIT={1:'cm-1',2:'wavenumber',3:'nm',4:'eV',5:'um',6:'counts',7:'electrons',8:'mm',9:'m',10:'K',11:'Pa',12:'s',13:'ms',14:'h',15:'d',16:'px',19:'deg',20:'rad',21:'C',22:'F',23:'K_per_min',25:'us'};
  function read(buf){
    const u=new Uint8Array(buf),v=new DataView(buf),utf=new TextDecoder();
    const i32=p=>v.getInt32(p,true),u32=p=>v.getUint32(p,true),u64=p=>Number(v.getBigUint64(p,true));
    const text=(p,n)=>utf.decode(u.subarray(p,p+n)).split('\0')[0].trim();
    if(u.length<512||text(0,4)!=='WDF1')bad();
    const blocks={};for(let p=0;p+16<=u.length;){const name=utf.decode(u.subarray(p,p+4)),size=u64(p+8);if(size<16)break;if(!blocks[name])blocks[name]={at:p,size};p+=size;}
    const points=u32(0x3c),capacity=u64(0x40),count=u64(0x48),xn=u32(0x58),origins=u32(0x5c);
    const d=blocks.DATA,xl=blocks.XLST;
    if(!d||!xl||!points||xn!==points)bad('No spectra were found in this WiRE file.');
    if(!count)bad('This WiRE measurement has no completed spectra yet.');
    if(points*count>12e6)bad('This map holds too much data to convert here.');
    if(d.at+16+points*count*4>u.length||xl.at+24+points*4>u.length)bad('This WiRE file is cut off or damaged.');
    const floats=(p,n)=>{const a=new Float32Array(n);for(let i=0;i<n;i++)a[i]=v.getFloat32(p+i*4,true);return a;};
    const xtype=i32(xl.at+16),xunit=i32(xl.at+20);
    const x=floats(xl.at+24,points);
    const spectra=[];for(let s=0;s<count;s++)spectra.push(floats(d.at+16+s*points*4,points));
    const positions=[];
    const o=blocks.ORGN;
    if(o){let p=o.at+20;const stride=24+8*capacity;
      for(let k=0;k<origins&&p+24+8*count<=u.length;k++,p+=stride){
        const type=u32(p)&0x7fffffff,unit=i32(p+4),name=text(p+8,16);let values;
        // time is stored as a Windows FILETIME in 100 ns ticks; report seconds from the first spectrum
        if(type===11){const t0=v.getBigInt64(p+24,true);values=Array.from({length:count},(_,i)=>Number(v.getBigInt64(p+24+i*8,true)-t0)/1e7);}
        else values=Array.from({length:count},(_,i)=>v.getFloat64(p+24+i*8,true));
        const kind={3:'x',4:'y',5:'z',11:'time'}[type];
        if(kind)positions.push({kind,name,unit:type===11?'s':UNIT[unit]||'',values});
      }
    }
    const xname={1:'raman_shift_cm-1',3:'wavelength_nm',4:'energy_eV'}[xunit]||('x'+(UNIT[xunit]?'_'+UNIT[xunit]:''));
    const laser=v.getFloat32(0x9c,true);
    return {title:text(0xf0,0x200-0xf0),user:text(0xd0,0x20),laser_nm:laser>0?+(1e7/laser).toFixed(3):null,intensity_unit:UNIT[i32(0x98)]||'',xname,x,spectra,positions,points,count,accumulations:u32(0x50)};
  }
  const num=n=>{if(!Number.isFinite(n))return '';for(let k=6;k<9;k++){const s=+n.toPrecision(k);if(Math.fround(s)===n)return String(s);}return String(+n.toPrecision(9));};
  window.ConvertWdf=async function(file,target){
    if(file.size>120*1024*1024)bad('This file is too large to convert here.');
    let d;try{d=read(await file.arrayBuffer());}catch(e){if(e instanceof RangeError)bad('This WiRE file is cut off or damaged.');throw e;}
    const parts=[];
    if(target==='json'){
      const head={title:d.title,user:d.user,laser_nm:d.laser_nm,intensity_unit:d.intensity_unit,x_type:d.xname,accumulations:d.accumulations,spectrum_count:d.count,points:d.points,positions:d.positions,x:Array.from(d.x,n=>Number.isFinite(n)?+num(n):null)};
      parts.push(JSON.stringify(head).slice(0,-1)+',"spectra":[');
      d.spectra.forEach((s,i)=>parts.push((i?',':'')+'['+Array.from(s,n=>num(n)||'null').join(',')+']'));
      parts.push(']}\n');
      return new Blob(parts,{type:'application/json'});
    }
    // one column per spectrum, with its stage position or time in the heading
    const names=d.spectra.map((_,i)=>{const at=d.positions.map(p=>p.kind+'='+(+p.values[i].toFixed(3))+p.unit).join(' ');return d.count===1?'intensity':'spectrum_'+(i+1)+(at?' '+at:'');});
    parts.push([d.xname,...names].join(',')+'\r\n');
    for(let j=0;j<d.points;j++){let line=num(d.x[j]);for(const s of d.spectra)line+=','+num(s[j]);parts.push(line+'\r\n');}
    return new Blob(parts,{type:'text/csv'});
  };
})();
