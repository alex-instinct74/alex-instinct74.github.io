// Crystallography reflection files (.mtz) to a reflection CSV or a JSON summary
(function(){
  const bad=m=>{throw Error(m||'This is not a readable MTZ reflection file.');};
  function read(buf){
    const u=new Uint8Array(buf),v=new DataView(buf);
    if(u.length<80||String.fromCharCode(...u.subarray(0,4))!=='MTZ ')bad();
    // machine stamp: 0x44 little-endian, 0x11 big-endian
    const little=(u[8]>>4)===4;if(!little&&(u[8]>>4)!==1)bad('This MTZ file uses a number format this converter does not read.');
    let word=v.getInt32(4,little);
    if(word===-1)word=Number(v.getBigInt64(12,little));
    const head=(word-1)*4;if(!(head>=80&&head<u.length))bad('This MTZ file is cut off: its header is missing.');
    const info={title:'',cell:null,space_group:'',space_group_number:null,resolution_angstrom:null,columns:[],datasets:{}};
    let ncol=0,nref=0,missing=null;
    for(let p=head;p+80<=u.length;p+=80){
      const line=new TextDecoder('latin1').decode(u.subarray(p,p+80)).trimEnd(),f=line.split(/\s+/),key=f[0].slice(0,4).toUpperCase();
      if(key==='END')break;
      if(key==='TITL')info.title=line.slice(5).trim();
      else if(key==='NCOL'){ncol=+f[1];nref=+f[2];}
      else if(key==='CELL'){const c=f.slice(1,7).map(Number);info.cell={a:c[0],b:c[1],c:c[2],alpha:c[3],beta:c[4],gamma:c[5]};}
      else if(key==='SYMI'){info.space_group_number=+f[4];info.space_group=(/'([^']*)'/.exec(line)||[])[1]||'';}
      else if(key==='RESO'){const a=Math.sqrt(+f[1]),b=Math.sqrt(+f[2]);if(a>0&&b>0)info.resolution_angstrom={low:+(1/a).toFixed(3),high:+(1/b).toFixed(3)};}
      else if(key==='VALM'){const x=Number(f[1]);if(!Number.isNaN(x))missing=Math.fround(x);}
      else if(key==='COLU')info.columns.push({label:f[1],type:f[2],min:+f[3],max:+f[4],dataset:+f[5]});
      else if(key==='DATA')info.datasets[+f[1]]={...info.datasets[+f[1]],name:line.slice(line.indexOf(f[1],f[0].length)+f[1].length).trim()};
      else if(key==='DWAV')info.datasets[+f[1]]={...info.datasets[+f[1]],wavelength:+f[2]};
    }
    if(!(ncol>0&&ncol<=5000)||info.columns.length!==ncol)bad('This MTZ header is damaged.');
    if(!(nref>0))bad('This MTZ file has no reflections.');
    if(80+ncol*nref*4>head)bad('This MTZ file is cut off.');
    if(ncol*nref>30e6)bad('This reflection file is too large to convert here.');
    const value=(r,c)=>{const x=v.getFloat32(80+(r*ncol+c)*4,little);return Number.isNaN(x)||x===missing?null:x;};
    return {info:{...info,reflections:nref},ncol,nref,value};
  }
  // shortest text that reads back as the same 32-bit float
  const num=x=>{if(x===null)return '';if(Number.isInteger(x))return String(x);for(let d=6;d<9;d++){const s=+x.toPrecision(d);if(Math.fround(s)===x)return String(s);}return String(+x.toPrecision(9));};
  window.ConvertMtz=async function(file,target){
    if(file.size>200*1024*1024)bad('This file is too large to convert here.');
    let d;try{d=read(await file.arrayBuffer());}catch(e){if(e instanceof RangeError)bad('This MTZ file is cut off or damaged.');throw e;}
    if(target==='json')return new Blob([JSON.stringify(d.info,null,2)+'\n'],{type:'application/json'});
    const q=s=>/[",\r\n]/.test(s)||/^[=+\-@]/.test(s)?'"'+s.replace(/^[=+\-@]/,"'$&").replace(/"/g,'""')+'"':s;
    const parts=[d.info.columns.map(c=>q(c.label)).join(',')+'\r\n'];let chunk=[];
    for(let r=0;r<d.nref;r++){const row=[];for(let c=0;c<d.ncol;c++)row.push(num(d.value(r,c)));chunk.push(row.join(','));if(chunk.length===5000){parts.push(chunk.join('\r\n')+'\r\n');chunk=[];}}
    if(chunk.length)parts.push(chunk.join('\r\n')+'\r\n');
    return new Blob(parts,{type:'text/csv'});
  };
})();
