// PANalytical XRDML X-ray diffraction scans to CSV or JSON
(function(){
  const bad=m=>{throw Error(m||'This is not a readable XRDML diffraction file.');};
  const all=(el,name)=>Array.from(el.getElementsByTagNameNS('*',name));
  const one=(el,name)=>Array.from(el.children).find(c=>c.localName===name);
  const list=el=>el?el.textContent.trim().split(/\s+/).filter(Boolean).map(Number):null;
  function axis(p,n){
    const listed=list(one(p,'listPositions')),common=one(p,'commonPosition'),a=one(p,'startPosition'),b=one(p,'endPosition');
    if(listed){if(listed.length!==n)bad('A position list does not match the number of measured points.');return listed;}
    if(common)return Array(n).fill(Number(common.textContent));
    // evenly stepped axes are stored as their first and last position only
    if(a&&b){const s=Number(a.textContent),e=Number(b.textContent);return Array.from({length:n},(_,i)=>n>1?+(s+(e-s)*i/(n-1)).toFixed(8):s);}
    return null;
  }
  function read(text){
    const doc=new DOMParser().parseFromString(text,'application/xml');
    if(doc.getElementsByTagName('parsererror').length||!/^xrdMeasurements?$/.test(doc.documentElement.localName))bad();
    const scans=all(doc,'scan');
    if(!scans.length)bad('No scans were found in this XRDML file.');
    let total=0;
    return scans.map((scan,k)=>{
      const dp=one(scan,'dataPoints');if(!dp)bad('A scan in this file has no data points.');
      const values=one(dp,'intensities')||one(dp,'counts');
      const y=list(values);if(!y||!y.length||y.some(v=>!Number.isFinite(v)))bad('A scan in this file has no readable intensities.');
      const n=y.length;total+=n;if(total>2000000)bad('This measurement is too large to convert here.');
      const positions={};
      for(const p of Array.from(dp.children).filter(c=>c.localName==='positions')){const v=axis(p,n);if(v)positions[p.getAttribute('axis')]={unit:p.getAttribute('unit')||'',values:v};}
      const factors=list(one(dp,'beamAttenuationFactors')),times=list(one(dp,'countingTimes')),common=one(dp,'commonCountingTime');
      return {scan:k+1,status:scan.getAttribute('status')||'',scan_axis:scan.getAttribute('scanAxis')||'',
        intensity_type:values.localName,intensity_unit:values.getAttribute('unit')||'counts',positions,intensity:y,
        attenuation_factor:factors&&factors.length===n?factors:null,
        counting_time_s:times&&times.length===n?times:common?Array(n).fill(Number(common.textContent)):null};
    });
  }
  window.ConvertXrdml=async function(file,target){
    if(file.size>60*1024*1024)bad('This file is too large to convert here.');
    const scans=read(await file.text());
    if(target==='json')return new Blob([JSON.stringify({scans})+'\n'],{type:'application/json'});
    const first=scans[0];
    const names=[...new Set(scans.flatMap(s=>Object.keys(s.positions)))];
    // 2Theta first, then whatever else actually moves during the measurement
    const moving=names.filter(a=>a==='2Theta'||new Set(scans.flatMap(s=>s.positions[a]?[Math.min(...s.positions[a].values.slice(0,50000)),Math.max(...s.positions[a].values.slice(0,50000))]:[])).size>1);
    moving.sort((a,b)=>(b==='2Theta')-(a==='2Theta'));
    const factors=scans.some(s=>s.attenuation_factor&&s.attenuation_factor.some(v=>v!==1));
    const unit=a=>{const s=scans.find(s=>s.positions[a]);const u=s.positions[a].unit;return u?'_'+u:'';};
    const safe=s=>s.replace(/[^A-Za-z0-9%/_-]/g,'_');
    const header=[...(scans.length>1?['scan']:[]),...moving.map(a=>safe(a+unit(a))),safe('intensity_'+first.intensity_unit),...(factors?['attenuation_factor']:[])];
    const out=[header.join(',')+'\r\n'];
    for(const s of scans)for(let i=0;i<s.intensity.length;i++)out.push([...(scans.length>1?[s.scan]:[]),...moving.map(a=>s.positions[a]?s.positions[a].values[i]:''),s.intensity[i],...(factors?[s.attenuation_factor?s.attenuation_factor[i]:1]:[])].join(',')+'\r\n');
    return new Blob(out,{type:'text/csv'});
  };
})();
