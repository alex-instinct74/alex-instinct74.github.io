// Mass spectrometry peak files (.mzml, .mzxml, .mgf) to CSV, MGF or JSON, on device
(function(){
  const fail=m=>{throw Error(m);};
  const damaged='This spectrum file is damaged or cut off.';
  async function inflate(u){
    try{return new Uint8Array(await new Response(new Blob([u]).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer());}catch(e){fail(damaged);}
  }
  async function numbers(text,bits,integer,little,zlib){
    let s;try{s=atob(text.replace(/\s+/g,''));}catch(e){fail(damaged);}
    let u=new Uint8Array(s.length);for(let i=0;i<s.length;i++)u[i]=s.charCodeAt(i);
    if(zlib&&u.length)u=await inflate(u);
    const w=bits/8;if(u.length%w)fail(damaged);
    const d=new DataView(u.buffer,u.byteOffset,u.byteLength),out=new Array(u.length/w);
    for(let i=0;i<out.length;i++)out[i]=integer?(bits===64?Number(d.getBigInt64(i*8,little)):d.getInt32(i*4,little)):bits===64?d.getFloat64(i*8,little):+d.getFloat32(i*4,little).toPrecision(9);
    return out;
  }
  const kids=(el,name)=>Array.from(el.children).filter(c=>c.localName===name);
  const all=(el,name)=>Array.from(el.getElementsByTagNameNS('*',name));
  function xml(text){
    const doc=new DOMParser().parseFromString(text,'application/xml');
    if(doc.getElementsByTagName('parsererror').length)fail(damaged);
    return doc;
  }
  async function mzml(text,add){
    const doc=xml(text);
    if(!all(doc,'mzML').length&&doc.documentElement.localName!=='mzML')fail('This is not an mzML file.');
    const groups=new Map(all(doc,'referenceableParamGroup').map(g=>[g.getAttribute('id'),kids(g,'cvParam')]));
    const params=el=>{const m=new Map();for(const r of kids(el,'referenceableParamGroupRef'))for(const c of groups.get(r.getAttribute('ref'))||[])m.set(c.getAttribute('accession'),c);for(const c of kids(el,'cvParam'))m.set(c.getAttribute('accession'),c);return m;};
    const val=(m,a)=>m.has(a)?m.get(a).getAttribute('value'):null;
    for(const sp of all(doc,'spectrum')){
      const p=params(sp),s={id:sp.getAttribute('id'),level:Number(val(p,'MS:1000511')||0)||null,rt:null,pmz:null,charge:null,pint:null,mz:[],intensity:[]};
      for(const scan of all(sp,'scan')){
        const q=params(scan).get('MS:1000016');
        if(q){const v=Number(q.getAttribute('value'));s.rt=/minute/i.test(q.getAttribute('unitName')||'')||q.getAttribute('unitAccession')==='UO:0000031'?+(v*60).toFixed(6):v;break;}
      }
      const ion=all(sp,'selectedIon')[0];
      if(ion){const q=params(ion);s.pmz=Number(val(q,'MS:1000744')??val(q,'MS:1000040'))||null;s.charge=Number(val(q,'MS:1000041'))||null;s.pint=val(q,'MS:1000042')===null?null:Number(val(q,'MS:1000042'));}
      for(const arr of all(sp,'binaryDataArray')){
        const q=params(arr),which=q.has('MS:1000514')?'mz':q.has('MS:1000515')?'intensity':null;
        if(!which)continue;
        for(const a of ['MS:1002312','MS:1002313','MS:1002314','MS:1002746','MS:1002747','MS:1002748'])if(q.has(a))fail('This mzML uses Numpress compression, which is not supported.');
        const bits=q.has('MS:1000523')||q.has('MS:1000522')?64:32,integer=q.has('MS:1000519')||q.has('MS:1000522');
        const bin=kids(arr,'binary')[0];
        s[which]=await numbers(bin?bin.textContent:'',bits,integer,true,q.has('MS:1000574'));
      }
      if(s.mz.length!==s.intensity.length)fail(damaged);
      add(s);
    }
  }
  async function mzxml(text,add){
    const doc=xml(text);
    if(doc.documentElement.localName!=='mzXML'&&doc.documentElement.localName!=='msRun')fail('This is not an mzXML file.');
    for(const scan of all(doc,'scan')){
      const t=/^P(?:T(?:([\d.]+)H)?(?:([\d.]+)M)?(?:([\d.]+)S)?)$/.exec(scan.getAttribute('retentionTime')||'');
      const pre=kids(scan,'precursorMz')[0];
      const s={id:scan.getAttribute('num'),level:Number(scan.getAttribute('msLevel'))||null,rt:t?+((+t[1]||0)*3600+(+t[2]||0)*60+(+t[3]||0)).toFixed(6):null,
        pmz:pre?Number(pre.textContent.trim())||null:null,charge:pre?Number(pre.getAttribute('precursorCharge'))||null:null,pint:pre&&pre.hasAttribute('precursorIntensity')?Number(pre.getAttribute('precursorIntensity')):null,mz:[],intensity:[]};
      const pk=kids(scan,'peaks')[0];
      if(pk){
        const bits=Number(pk.getAttribute('precision')||32),comp=pk.getAttribute('compressionType');
        if(comp&&comp!=='none'&&comp!=='zlib')fail('This mzXML compression is not supported.');
        const pairs=await numbers(pk.textContent,bits,false,pk.getAttribute('byteOrder')==='little',comp==='zlib');
        for(let i=0;i+1<pairs.length;i+=2){s.mz.push(pairs[i]);s.intensity.push(pairs[i+1]);}
      }
      add(s);
    }
  }
  function mgf(text,add){
    let s=null,n=0;
    for(const raw of text.split(/\r?\n/)){
      const line=raw.trim();
      if(!line||/^[#;!\/]/.test(line))continue;
      if(line==='BEGIN IONS'){if(s)fail(damaged);s={id:'',level:2,rt:null,pmz:null,charge:null,pint:null,mz:[],intensity:[]};continue;}
      if(!s)continue;
      if(line==='END IONS'){n++;if(!s.id)s.id=String(n);add(s);s=null;continue;}
      const eq=line.indexOf('=');
      if(eq>0&&!/^[\d.+-]/.test(line)){
        const k=line.slice(0,eq).toUpperCase(),v=line.slice(eq+1).trim();
        if(k==='TITLE')s.id=v;
        else if(k==='PEPMASS'){const a=v.split(/\s+/);s.pmz=Number(a[0])||null;if(a[1]!==undefined)s.pint=Number(a[1]);const c=/^(\d+)([+-])$/.exec(a[2]||'');if(c&&s.charge===null)s.charge=(c[2]==='-'?-1:1)*+c[1];}
        else if(k==='CHARGE'){const m=/^(\d+)([+-]?)$/.exec(v);s.charge=m?(m[2]==='-'?-1:1)*+m[1]:v;}
        else if(k==='RTINSECONDS')s.rt=Number(v.split('-')[0]);
        continue;
      }
      const a=line.split(/\s+/);const m=Number(a[0]),i=a[1]===undefined?0:Number(a[1]);
      if(!Number.isFinite(m)||!Number.isFinite(i))fail(damaged);
      s.mz.push(m);s.intensity.push(i);
    }
    if(s)fail(damaged);
  }
  window.ConvertSpectra=async function(file,ext,target){
    if(file.size>160*1024*1024)fail('This spectrum file is too large to convert here.');
    const text=await file.text(),spectra=[];let total=0;
    const add=s=>{total+=s.mz.length;if(total>5e6&&target!=='json')fail('This run has too many peaks to convert here. JSON still works for the scan list.');
      if(target==='json')spectra.push({id:s.id,msLevel:s.level,retentionSeconds:s.rt,precursorMz:s.pmz,charge:s.charge,peaks:s.mz.length});else spectra.push(s);};
    if(ext==='mzml')await mzml(text,add);else if(ext==='mzxml')await mzxml(text,add);else mgf(text,add);
    if(!spectra.length)fail('No spectra were found in this file.');
    if(target==='json')return new Blob([JSON.stringify({spectra:spectra.length,peaks:total,list:spectra},null,2)],{type:'application/json'});
    const out=[];let buf='';
    const flush=()=>{if(buf.length>1<<20){out.push(new Blob([buf]));buf='';}};
    const blank=v=>v===null?'':v;
    if(target==='csv'){
      const cell=v=>{v=String(blank(v));return /[",\r\n]/.test(v)?'"'+v.replace(/"/g,'""')+'"':v;};
      buf='spectrum,ms_level,retention_seconds,precursor_mz,charge,mz,intensity\n';
      for(const s of spectra){const head=[s.id,s.level,s.rt,s.pmz,s.charge].map(cell).join(',')+',';for(let i=0;i<s.mz.length;i++){buf+=head+s.mz[i]+','+s.intensity[i]+'\n';flush();}}
    }else{
      let n=0;
      for(const s of spectra){
        if(!(s.level>=2)||!s.mz.length)continue;n++;
        buf+='BEGIN IONS\nTITLE='+s.id+'\n'+(s.pmz!==null?'PEPMASS='+s.pmz+(s.pint!==null?' '+s.pint:'')+'\n':'')+(s.charge!==null?'CHARGE='+Math.abs(s.charge)+(s.charge<0?'-':'+')+'\n':'')+(s.rt!==null?'RTINSECONDS='+s.rt+'\n':'');
        for(let i=0;i<s.mz.length;i++)buf+=s.mz[i]+' '+s.intensity[i]+'\n';
        buf+='END IONS\n\n';flush();
      }
      if(!n)fail('This run has no MS2 spectra to write as MGF. Try CSV.');
    }
    out.push(buf);
    return new Blob(out,{type:target==='csv'?'text/csv':'text/plain'});
  };
})();
