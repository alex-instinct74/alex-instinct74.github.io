// BioLogic EC-Lab potentiostat data (.mpr binary, .mpt text) to CSV or JSON.
// The .mpr column table follows the galvani project's reverse-engineered description.
(function(){
  const bad=m=>{throw Error(m||'This is not a readable BioLogic EC-Lab file.');};
  const COLS={"4":["time/s","d"],"5":["control/V/mA","f"],"6":["Ewe/V","f"],"7":["dq/mA.h","d"],"8":["I/mA","f"],"9":["Ece/V","f"],"11":["<I>/mA","d"],"13":["(Q-Qo)/mA.h","d"],"16":["Analog IN 1/V","f"],"17":["Analog IN 2/V","f"],"19":["control/V","f"],"20":["control/mA","f"],"23":["dQ/mA.h","d"],"24":["cycle number","d"],"26":["Rapp/Ohm","f"],"27":["Ewe-Ece/V","f"],"32":["freq/Hz","f"],"33":["|Ewe|/V","f"],"34":["|I|/A","f"],"35":["Phase(Z)/deg","f"],"36":["|Z|/Ohm","f"],"37":["Re(Z)/Ohm","f"],"38":["-Im(Z)/Ohm","f"],"39":["I Range","H"],"69":["R/Ohm","f"],"70":["P/W","f"],"74":["|Energy|/W.h","d"],"75":["Analog OUT/V","f"],"76":["<I>/mA","f"],"77":["<Ewe>/V","f"],"78":["Cs-2/µF-2","f"],"96":["|Ece|/V","f"],"98":["Phase(Zce)/deg","f"],"99":["|Zce|/Ohm","f"],"100":["Re(Zce)/Ohm","f"],"101":["-Im(Zce)/Ohm","f"],"123":["Energy charge/W.h","d"],"124":["Energy discharge/W.h","d"],"125":["Capacitance charge/µF","d"],"126":["Capacitance discharge/µF","d"],"131":["Ns","H"],"163":["|Estack|/V","f"],"168":["Rcmp/Ohm","f"],"169":["Cs/µF","f"],"172":["Cp/µF","f"],"173":["Cp-2/µF-2","f"],"174":["<Ewe>/V","f"],"178":["(Q-Qo)/C","f"],"179":["dQ/C","f"],"211":["Q charge/discharge/mA.h","d"],"212":["half cycle","I"],"213":["z cycle","I"],"217":["THD Ewe/%","f"],"218":["THD I/%","f"],"220":["NSD Ewe/%","f"],"221":["NSD I/%","f"],"223":["NSR Ewe/%","f"],"224":["NSR I/%","f"],"230":["|Ewe h2|/V","f"],"231":["|Ewe h3|/V","f"],"232":["|Ewe h4|/V","f"],"233":["|Ewe h5|/V","f"],"234":["|Ewe h6|/V","f"],"235":["|Ewe h7|/V","f"],"236":["|I h2|/A","f"],"237":["|I h3|/A","f"],"238":["|I h4|/A","f"],"239":["|I h5|/A","f"],"240":["|I h6|/A","f"],"241":["|I h7|/A","f"],"242":["|E2|/V","f"],"271":["Phase(Z1) / deg","f"],"272":["Phase(Z2) / deg","f"],"301":["|Z1|/Ohm","f"],"302":["|Z2|/Ohm","f"],"331":["Re(Z1)/Ohm","f"],"332":["Re(Z2)/Ohm","f"],"361":["-Im(Z1)/Ohm","f"],"362":["-Im(Z2)/Ohm","f"],"391":["<E1>/V","f"],"392":["<E2>/V","f"],"422":["Phase(Zstack)/deg","f"],"423":["|Zstack|/Ohm","f"],"424":["Re(Zstack)/Ohm","f"],"425":["-Im(Zstack)/Ohm","f"],"426":["<Estack>/V","f"],"430":["Phase(Zwe-ce)/deg","f"],"431":["|Zwe-ce|/Ohm","f"],"432":["Re(Zwe-ce)/Ohm","f"],"433":["-Im(Zwe-ce)/Ohm","f"],"434":["(Q-Qo)/C","f"],"435":["dQ/C","f"],"438":["step time/s","d"],"441":["<Ecv>/V","f"],"462":["Temperature/°C","f"],"467":["Q charge/discharge/mA.h","d"],"468":["half cycle","I"],"469":["z cycle","I"],"471":["<Ece>/V","f"],"473":["THD Ewe/%","f"],"474":["THD I/%","f"],"476":["NSD Ewe/%","f"],"477":["NSD I/%","f"],"479":["NSR Ewe/%","f"],"480":["NSR I/%","f"],"486":["|Ewe h2|/V","f"],"487":["|Ewe h3|/V","f"],"488":["|Ewe h4|/V","f"],"489":["|Ewe h5|/V","f"],"490":["|Ewe h6|/V","f"],"491":["|Ewe h7|/V","f"],"492":["|I h2|/A","f"],"493":["|I h3|/A","f"],"494":["|I h4|/A","f"],"495":["|I h5|/A","f"],"496":["|I h6|/A","f"],"497":["|I h7|/A","f"],"498":["Q charge/mA.h","d"],"499":["Q discharge/mA.h","d"],"500":["step time/s","d"],"501":["Efficiency/%","d"],"502":["Capacity/mA.h","d"],"505":["Rdc/Ohm","f"],"509":["Acir/Dcir Control","B"]};
  const FLAGS={1:['mode',0x03],2:['ox/red',0x04],3:['error',0x08],21:['control changes',0x10],31:['Ns changes',0x20],65:['counter inc.',0x80]};
  const WIDTH={d:8,f:4,H:2,I:4,B:1};
  const q=s=>{if(typeof s!=='string')return String(s);if(/^[=+\-@\t\r]/.test(s)&&!/^[+-]?[\d.]+([eE][+-]?\d+)?$/.test(s))s="'"+s;return /[",\r\n]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s;};
  function mpr(u){
    const v=new DataView(u.buffer),latin=new TextDecoder('windows-1252');
    if(latin.decode(u.subarray(0,23))!=='BIO-LOGIC MODULAR FILE\x1a')bad();
    let p=52,data=null,date='';
    while(p+6<=u.length){
      if(latin.decode(u.subarray(p,p+6))!=='MODULE')bad('This .mpr file is cut off or damaged.');
      p+=6;const short=latin.decode(u.subarray(p,p+10)).trim(),long=v.getUint32(p+35,true)===0xffffffff;
      const length=v.getUint32(p+(long?39:35),true),version=v.getUint32(p+(long?43:39),true),start=p+(long?59:51);
      if(start+length>u.length)bad('This .mpr file is cut off or damaged.');
      if(short==='VMP data')data={start,length,version};
      if(short==='VMP Set')date=latin.decode(u.subarray(start-8,start));
      p=start+length;
    }
    if(!data)bad('This .mpr file has no measurement data.');
    const s=data.start,points=v.getUint32(s,true),n=u[s+4],ids=[];let at;
    if(data.version===0){
      if(u[s+5]){for(let i=0;i<n;i++)ids.push(u[s+5+i]);at=100;}
      else{for(let i=0;i<n;i++)ids.push(u[s+5+2*i+1]);at=1007;}
    }else if(data.version===2||data.version===3){for(let i=0;i<n;i++)ids.push(v.getUint16(s+5+2*i,true));at=data.version===3?406:405;}
    else bad('This .mpr data layout (version '+data.version+') is not supported yet. Export it as .mpt from EC-Lab.');
    const fields=[],columns=[],used=new Map();let size=0,flags=-1;
    for(const id of ids){
      if(FLAGS[id]){if(flags<0){flags=size;size+=1;}const [name,mask]=FLAGS[id];columns.push({name,flag:mask});}
      else if(COLS[id]){const [name,type]=COLS[id],k=(used.get(name)||0)+1;used.set(name,k);columns.push({name:k>1?name+' '+k:name,type,offset:size});size+=WIDTH[type];}
      else bad('This .mpr file has a column type ('+id+') that is not decoded yet. Export it as .mpt from EC-Lab.');
    }
    if(!columns.length||points*columns.length>12e6)bad('This measurement is too large or empty.');
    if(at+points*size!==data.length)bad('The data block size does not match its columns, so it was not decoded. Export it as .mpt from EC-Lab.');
    const short32=x=>{if(!Number.isFinite(x))return x;for(let d=6;d<9;d++){const t=+x.toPrecision(d);if(Math.fround(t)===x)return t;}return +x.toPrecision(9);};
    const rows=[];
    for(let i=0;i<points;i++){
      const r=s+at+i*size;
      rows.push(columns.map(c=>{
        if(c.flag){const b=u[r+flags]&c.flag;return c.flag===3?b:b?1:0;}
        const o=r+c.offset;return c.type==='d'?v.getFloat64(o,true):c.type==='f'?short32(v.getFloat32(o,true)):c.type==='H'?v.getUint16(o,true):c.type==='I'?v.getUint32(o,true):u[o];
      }));
    }
    return {info:{format:'mpr',data_version:data.version,date},columns:columns.map(c=>c.name),rows};
  }
  function mpt(u){
    let text;try{text=new TextDecoder('utf-8',{fatal:true}).decode(u);}catch(e){text=new TextDecoder('windows-1252').decode(u);}
    const lines=text.split(/\r?\n/);
    if(!/^(EC|BT)-Lab ASCII FILE/.test(lines[0]))bad('This is not an EC-Lab or BT-Lab text export (.mpt).');
    const m=/^Nb header lines\s*:\s*(\d+)/.exec(lines[1]||''),count=m?Number(m[1]):0;
    if(count<3||count>lines.length)bad('The header of this .mpt file is incomplete.');
    const columns=lines[count-1].replace(/\t+$/,'').split('\t'),rows=[];
    for(let i=count;i<lines.length;i++){
      if(!lines[i].trim())continue;const cells=lines[i].split('\t');
      while(cells.length>columns.length&&cells[cells.length-1]==='')cells.pop();
      if(cells.length!==columns.length)bad('Line '+(i+1)+' does not match the column headings.');
      // exports made with a comma decimal mark are normalised to a dot
      rows.push(cells.map(x=>{x=x.trim();if(/^-?\d+,\d+([eE][+-]?\d+)?$/.test(x))x=x.replace(',','.');const n=Number(x);return x!==''&&Number.isFinite(n)?n:x;}));
    }
    return {info:{format:'mpt',header:lines.slice(2,count-1).filter(l=>l.trim())},columns,rows};
  }
  window.ConvertBiologic=async function(file,ext,target){
    if(file.size>150*1024*1024)bad('This file is too large to convert here.');
    const u=new Uint8Array(await file.arrayBuffer());
    let d;try{d=ext==='mpr'?mpr(u):mpt(u);}catch(e){if(e instanceof RangeError)bad('This file is cut off or damaged.');throw e;}
    if(target==='json')return new Blob([JSON.stringify(d.info).slice(0,-1),',"columns":',JSON.stringify(d.columns),',"rows":[',d.rows.map(r=>JSON.stringify(r)).join(','),']}\n'],{type:'application/json'});
    const out=[d.columns.map(q).join(',')+'\r\n'];for(const r of d.rows)out.push(r.map(q).join(',')+'\r\n');
    return new Blob(out,{type:'text/csv'});
  };
})();
