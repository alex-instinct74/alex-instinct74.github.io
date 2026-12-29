// VAMAS (ISO 14976) surface analysis spectra, .vms / .vamas, to CSV or JSON
(function(){
  const bad=m=>{throw Error(m||'This is not a readable VAMAS file.');};
  const MAGIC='VAMAS Surface Chemical Analysis Standard Data Transfer Format 1988 May 4';
  function parse(text){
    const lines=text.split(/\r\n|\n|\r/);let at=0;
    const str=()=>{if(at>=lines.length)bad('This VAMAS file is cut off or damaged.');return lines[at++].trim();};
    const num=()=>{const s=str(),x=Number(s);if(s===''||Number.isNaN(x))bad('This VAMAS file has an unexpected entry on line '+at+'.');return x;};
    const count=(max=100000)=>{const n=num();if(!Number.isInteger(n)||n<0||n>max)bad('This VAMAS file has an unexpected entry on line '+at+'.');return n;};
    const val=()=>{const x=num();return Math.abs(x)>=1e37?null:x;};
    const many=(n,f)=>Array.from({length:n},f);
    if(str()!==MAGIC)bad();
    const head={institution:str(),instrument:str(),operator:str(),experiment:str()};
    head.comment=many(count(),str).join('\n');
    const mode=str(),scan=str();head.experiment_mode=mode;head.scan_mode=scan;
    if(!['MAP','MAPDP','MAPSV','MAPSVDP','NORM','SDP','SDPSV','SEM'].includes(mode)||!['REGULAR','IRREGULAR','MAPPING'].includes(scan))bad('This VAMAS file uses an experiment or scan mode this converter does not know.');
    const is=(...m)=>m.includes(mode);
    if(is('MAP','MAPDP','NORM','SDP'))count();
    if(is('MAP','MAPDP')){count(1e7);count(1e7);count(1e7);}
    const variables=many(count(100),()=>({label:str(),unit:str()}));
    if(num()!==0)bad('This VAMAS file leaves some settings out of later blocks in a way that is not supported yet.');
    many(count(1000),str);
    if(count()!==0||count()!==0)bad('This VAMAS file uses extension fields that are not supported yet.');
    const total=count(20000);if(!total)bad('This VAMAS file has no data blocks.');
    const blocks=[];let points=0;
    for(let i=0;i<total;i++){
      const b={block:str(),sample:str()};
      const d=many(6,num),gmt=val();
      b.date=d[0]>0&&d[1]>0&&d[2]>0?d.slice(0,3).map((x,k)=>String(x).padStart(k?2:4,'0')).join('-')+(d[3]>=0?'T'+d.slice(3).map(x=>String(Math.max(0,x)).padStart(2,'0')).join(':'):''):null;
      b.hours_ahead_of_gmt=gmt;
      b.comment=many(count(),str).join('\n');
      const technique=b.technique=str();
      if(is('MAP','MAPDP'))b.map_position=[num(),num()];
      b.experiment_variables=variables.map(v=>({...v,value:str()}));
      b.source=str();
      if(is('MAPDP','MAPSVDP','SDP','SDPSV')||['FABMS','FABMS energy spec','ISS','SIMS','SIMS energy spec','SNMS','SNMS energy spec'].includes(technique))b.sputter_species=[val(),val(),val()];
      b.source_energy_eV=val();b.source_strength=val();b.source_beam_width=[val(),val()];
      if(is('MAP','MAPDP','MAPSV','MAPSVDP','SEM'))b.field_of_view=[val(),val()];
      if(is('MAPSV','MAPSVDP','SEM'))b.linescan=many(6,val);
      b.source_polar_angle=val();b.source_azimuth=val();b.analyser_mode=str();b.pass_energy_or_retard_ratio=val();
      if(technique==='AES diff')b.differential_width=val();
      b.lens_magnification=val();b.work_function_or_acceptance_energy=val();b.target_bias=val();
      b.analysis_width=[val(),val()];b.take_off_angles=[val(),val()];
      b.species=str();b.transition=str();b.particle_charge=val();
      const x=scan==='REGULAR'?{label:str(),unit:str(),start:num(),step:num()}:null;
      const vars=many(count(100),()=>({label:str(),unit:str()}));
      if(!vars.length)bad('A block in this VAMAS file has no measured values.');
      b.signal_mode=str();b.collection_time_s=val();b.scans=val();b.time_correction_s=val();
      if(is('MAPDP','MAPSVDP','SDP','SDPSV')&&['AES diff','AES dir','EDX','ELS','UPS','XPS','XRF'].includes(technique))b.sputtering_source={energy:val(),beam_current:val(),width_x:val(),width_y:val(),polar_angle:val(),azimuth:val(),mode:str()};
      b.sample_tilt=[val(),val()];b.sample_rotation=val();
      b.additional_parameters=many(count(1000),()=>({label:str(),unit:str(),value:val()}));
      const n=count(5e6);points+=n;
      if(points>3e6)bad('This file holds too many values to convert here.');
      if(n%vars.length)bad('A block in this VAMAS file has an uneven number of values.');
      for(const v of vars){v.min=val();v.max=val();v.values=[];}
      for(let k=0;k<n;k++)vars[k%vars.length].values.push(val());
      if(x){b.abscissa=x;}
      b.variables=vars;blocks.push(b);
    }
    if(str()!=='end of experiment')bad('This VAMAS file does not end where its block count says it should.');
    return {header:head,blocks};
  }
  const q=x=>{if(x===null||x===undefined)return '';if(typeof x==='number')return String(x);let s=String(x);if(/^[=+\-@\t\r]/.test(s))s="'"+s;return /[",\r\n]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s;};
  window.ConvertVamas=async function(file,target){
    if(file.size>60*1024*1024)bad('This file is too large to convert here.');
    const buf=await file.arrayBuffer();let text;
    try{text=new TextDecoder('utf-8',{fatal:true}).decode(buf);}catch(e){text=new TextDecoder('windows-1252').decode(buf);}
    const d=parse(text);
    if(target==='json')return new Blob([JSON.stringify(d)+'\n'],{type:'application/json'});
    // one row per point; measured variables get a column per distinct name
    const names=[],index=new Map();
    const key=v=>v.label+(v.unit&&v.unit!=='d'?' ['+v.unit+']':'');
    const keys=d.blocks.map(b=>{const seen=new Map();return b.variables.map(v=>{let k=key(v);const n=(seen.get(k)||0)+1;seen.set(k,n);if(n>1)k+=' '+n;if(!index.has(k)){index.set(k,names.length);names.push(k);}return index.get(k);});});
    const regular=d.blocks.some(b=>b.abscissa);
    const out=[['block','block_name','sample','technique','species','transition','source_energy_eV','point',...(regular?['abscissa','abscissa_unit','x']:[]),...names].map(q).join(',')+'\r\n'];
    d.blocks.forEach((b,i)=>{
      const lead=[i+1,b.block,b.sample,b.technique,b.species,b.transition,b.source_energy_eV].map(q).join(','),n=b.variables[0].values.length,a=b.abscissa;
      for(let p=0;p<n;p++){
        const cells=new Array(names.length).fill('');
        b.variables.forEach((v,k)=>{cells[keys[i][k]]=q(v.values[p]);});
        const xs=!regular?[]:a?[q(a.label),q(a.unit),q(+(a.start+a.step*p).toPrecision(12))]:['','',''];
        out.push([lead,p+1,...xs,...cells].join(',')+'\r\n');
      }
    });
    return new Blob(out,{type:'text/csv'});
  };
})();
