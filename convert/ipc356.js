// IPC-D-356(A) PCB netlist test files (.ipc .d356 .356) to CSV or JSON
(function(){
  const bad=m=>{throw Error(m);};
  const TYPES={'317':'through-hole','327':'smd','367':'non-plated'};
  function parse(text){
    const params={},alias=new Map(),records=[];let units=null,scale=0,radians=false;
    const lines=text.split(/\r\n?|\n/);
    for(let n=0;n<lines.length;n++){
      const line=lines[n];
      if(line[0]==='C'){const m=/^C\s+NNAME(\S+)\s+(.*\S)/.exec(line);if(m)alias.set('NNAME'+m[1],m[2]);continue;}
      if(line[0]==='P'){
        const m=/^P\s+(\S+)\s*(.*?)\s*$/.exec(line);if(!m)continue;
        if(m[1]==='UNITS'){
          const u=m[2].replace(/\s+/g,' ').toUpperCase();
          if(u==='CUST'||u==='CUST 0'){units='inch';scale=1e-4;radians=false;}
          else if(u==='CUST 1'||u==='SI'){units='mm';scale=1e-3;radians=false;}
          else if(u==='CUST 2'){units='inch';scale=1e-4;radians=true;}
          else bad('This file uses a unit setting that is not supported ('+m[2]+').');
        }else if(m[1].startsWith('NNAME'))alias.set(m[1],m[2]);
        else params[m[1]]=m[2];
        continue;
      }
      if(line.startsWith('999'))break;
      const type=TYPES[line.slice(0,3)];if(!type)continue;
      if(!units)bad('No UNITS setting appears before the first test record.');
      const s=line.padEnd(80,' ');
      const number=(a,b)=>{const t=s.slice(a,b).replace(/\s+/g,'');if(!t)return null;if(!/^[+-]?\d+$/.test(t))bad('Line '+(n+1)+' is not laid out as an IPC-D-356 record.');return Number(t);};
      const length=(at,letter,width)=>{if(s[at]!==letter)return null;const v=number(at+1,at+1+width);return v===null?null:Number((v*scale).toFixed(units==='mm'?3:4));};
      const code=s.slice(3,17).trim(),ref=s.slice(20,26).trim();
      const net=code==='N/C'?'':(alias.get(code)??alias.get('NNAME'+code)??code);
      records.push({type,net,connected:code!=='N/C'&&code!=='',reference:ref==='VIA'?'':ref,via:ref==='VIA',pin:s.slice(27,31).trim(),midpoint:s[31]==='M',
        hole_diameter:length(32,'D',4),plated:s[37]==='P'?true:s[37]==='U'?false:null,access:s[38]==='A'?number(39,41):null,
        x:length(41,'X',7),y:length(49,'Y',7),width:length(57,'X',4),height:length(62,'Y',4),
        rotation_degrees:(()=>{if(s[67]!=='R')return null;const r=number(68,71);return r===null?null:radians?Number((r*180/Math.PI).toFixed(3)):r;})(),
        soldermask:s[72]==='S'?number(73,74):null});
      if(records.length>500000)bad('This netlist is too large to convert here.');
    }
    if(!records.length)bad('No IPC-D-356 test records were found in this file.');
    return {units,parameters:params,records};
  }
  window.ConvertIpc356=async function(file,target){
    if(file.size>50*1024*1024)bad('This netlist is too large (50 MB limit).');
    const bytes=new Uint8Array(await file.arrayBuffer());
    if(bytes.subarray(0,4096).includes(0))bad('This is not a text IPC-D-356 netlist.');
    const data=parse(new TextDecoder().decode(bytes));
    if(target==='json')return new Blob([JSON.stringify(data,null,2)],{type:'application/json'});
    const keys=['type','net','connected','reference','via','pin','midpoint','hole_diameter','plated','access','x','y','width','height','rotation_degrees','soldermask'];
    const cell=v=>{let c=v===null?'':v===true?'yes':v===false?'no':String(v);if(typeof v==='string'&&/^[=+\-@\t\r]/.test(c))c="'"+c;return /[",\r\n]/.test(c)?'"'+c.replace(/"/g,'""')+'"':c;};
    const rows=[[...keys,'units'].join(',')];
    for(const r of data.records)rows.push([...keys.map(k=>cell(r[k])),data.units].join(','));
    return new Blob([rows.join('\r\n')+'\r\n'],{type:'text/csv'});
  };
})();
