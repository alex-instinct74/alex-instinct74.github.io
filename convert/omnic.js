// Thermo Nicolet OMNIC spectra (.spa single, .spg group) to CSV or JSON
(function(){
  const bad=m=>{throw Error(m||'This is not a readable OMNIC spectrum file.');};
  const X={1:'wavenumber_cm-1',2:'data_point',3:'wavelength_nm',4:'wavelength_um',32:'raman_shift_cm-1'};
  const Y={11:'reflectance_percent',12:'log_1_over_r',15:'single_beam',16:'transmittance_percent',17:'absorbance',20:'kubelka_munk',21:'reflectance',22:'volts',26:'photoacoustic',31:'raman_intensity'};
  function read(buf){
    const u=new Uint8Array(buf),v=new DataView(buf),latin=new TextDecoder('windows-1252');
    if(latin.decode(u.subarray(0,18))!=='Spectral Data File')bad();
    const u32=p=>v.getUint32(p,true),f32=p=>v.getFloat32(p,true);
    const text=(p,n)=>{const s=u.subarray(p,p+n),end=s.indexOf(0);return latin.decode(end<0?s:s.subarray(0,end)).trim();};
    // a table of 16-byte entries starts at byte 304: type, then offset and size of the block it points to
    const entries=[];for(let p=304;p+16<=u.length&&entries.length<20000;p+=16){const key=u[p];if(key===0||key===1)break;entries.push({key,at:u32(p+2),size:u32(p+6)});}
    const headers=entries.filter(e=>e.key===2),data=entries.filter(e=>e.key===3),names=entries.filter(e=>e.key===107);
    if(!headers.length||headers.length!==data.length)bad('No spectrum was found in this file.');
    if(data.length>5000)bad('This group holds too many spectra to convert here.');
    const date=p=>{const s=u32(p);return s?new Date(Date.UTC(1899,11,31)+s*1000).toISOString().replace('.000Z','Z'):'';};
    const spectra=headers.map((h,i)=>{
      const p=h.at,nx=u32(p+4),d=data[i],n=Math.floor(d.size/4);
      if(!nx||n!==nx||d.at+n*4>u.length)bad('The spectrum data in this file is cut off or damaged.');
      const values=new Float32Array(n);for(let j=0;j<n;j++)values[j]=f32(d.at+j*4);
      const name=names[i]?text(names[i].at,256):text(30,256),stamp=names[i]?date(names[i].at+256):date(296);
      return {name,acquired_utc:stamp,x_type:X[u[p+8]]||'x',y_type:Y[u[p+12]]||'intensity',first_x:f32(p+16),last_x:f32(p+20),points:n,scans:u32(p+36),background_scans:u32(p+52),laser_frequency_cm_1:f32(p+80),values};
    });
    return {title:text(30,256),spectra};
  }
  const num=x=>{if(!Number.isFinite(x))return '';for(let d=6;d<9;d++){const s=+x.toPrecision(d);if(Math.fround(s)===x)return String(s);}return String(+x.toPrecision(9));};
  window.ConvertOmnic=async function(file,target){
    if(file.size>100*1024*1024)bad('This file is too large to convert here.');
    let d;try{d=read(await file.arrayBuffer());}catch(e){if(e instanceof RangeError)bad('This spectrum file is cut off or damaged.');throw e;}
    const first=d.spectra[0];
    const x=(s,i)=>s.points>1?s.first_x+(s.last_x-s.first_x)*i/(s.points-1):s.first_x;
    if(target==='json')return new Blob([JSON.stringify({title:d.title,spectra:d.spectra.map(s=>{const {values,...info}=s;return {...info,x:Array.from(values,(_,i)=>+x(s,i).toFixed(6)),y:Array.from(values,v=>Number.isFinite(v)?+num(v):null)};})})+'\n'],{type:'application/json'});
    if(d.spectra.some(s=>s.points!==first.points||s.first_x!==first.first_x||s.last_x!==first.last_x||s.x_type!==first.x_type))bad('The spectra in this group use different x axes. Choose JSON to keep each one with its own axis.');
    const q=s=>/[",\r\n]/.test(s)||/^[=+\-@]/.test(s)?'"'+s.replace(/^[=+\-@]/,"'$&").replace(/"/g,'""')+'"':s;
    const lines=[[first.x_type,...d.spectra.map(s=>q(d.spectra.length>1?s.name||s.y_type:s.y_type))].join(',')];
    for(let i=0;i<first.points;i++)lines.push(+x(first,i).toFixed(6)+','+d.spectra.map(s=>num(s.values[i])).join(','));
    return new Blob([lines.join('\r\n')+'\r\n'],{type:'text/csv'});
  };
})();
