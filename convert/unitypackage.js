// Unity packages (.unitypackage) to the project folders inside (ZIP) or a file list (CSV), on device
(function(){
  const fail=m=>{throw Error(m);};
  const LIMIT=600*1024*1024,dec=new TextDecoder();
  async function gunzip(file){
    const reader=file.stream().pipeThrough(new DecompressionStream('gzip')).getReader(),parts=[];let n=0;
    try{for(;;){const {done,value}=await reader.read();if(done)break;n+=value.length;if(n>LIMIT){reader.cancel();fail('This package is too large to unpack on this device.');}parts.push(value);}}
    catch(e){if(/too large/.test(e.message))throw e;fail('This file is damaged or is not a Unity package.');}
    const out=new Uint8Array(n);let at=0;for(const p of parts){out.set(p,at);at+=p.length;}return out;
  }
  function tar(b){
    const str=(o,l)=>{let e=o;while(e<o+l&&b[e])e++;return dec.decode(b.subarray(o,e));};
    const files=new Map();let p=0,long='',count=0;
    while(p+512<=b.length&&b[p]){
      let sum=0;for(let i=0;i<512;i++)sum+=i>=148&&i<156?32:b[p+i];
      if(sum!==parseInt(str(p+148,8).trim(),8))fail('This file is damaged or is not a Unity package.');
      const size=parseInt(str(p+124,12).trim()||'0',8),type=b[p+156];
      if(!Number.isInteger(size)||size<0||p+512+size>b.length)fail('This package is cut off before the end.');
      const body=b.subarray(p+512,p+512+size);
      let name=str(p,100);const prefix=str(p+257,5)==='ustar'?str(p+345,155):'';if(prefix)name=prefix+'/'+name;
      if(type===76)long=dec.decode(body).replace(/\0+$/,'');
      else if(type===0||type===48){files.set((long||name).replace(/^\.\//,''),body);long='';if(++count>100000)fail('This package has too many files to unpack here.');}
      else if(type!==120&&type!==103)long='';
      p+=512+Math.ceil(size/512)*512;
    }
    return files;
  }
  window.ConvertUnityPackage=async function(file,target){
    if(file.size>300*1024*1024)fail('This file is too large to convert here.');
    if(typeof DecompressionStream==='undefined')fail('This browser cannot unpack gzip data. Try a newer browser.');
    const files=tar(await gunzip(file)),assets=[],used=new Set();
    for(const [name,body] of files){
      const m=/^([0-9a-f]{32})\/pathname$/i.exec(name);if(!m)continue;
      let path=dec.decode(body).split(/\r?\n/)[0].replace(/\0/g,'').replace(/\\/g,'/').split('/').filter(s=>s&&s!=='.'&&s!=='..').join('/').replace(/^[A-Za-z]:/,'').replace(/^\//,'');
      if(!path)continue;
      while(used.has(path.toLowerCase()))path=path.replace(/(\.[^./]*)?$/,'_'+m[1].slice(0,6)+'$1');
      used.add(path.toLowerCase());
      assets.push({path,guid:m[1],asset:files.get(m[1]+'/asset'),meta:files.get(m[1]+'/asset.meta')});
    }
    if(!assets.length)fail('No Unity assets were found in this file.');
    assets.sort((a,b)=>a.path<b.path?-1:a.path>b.path?1:0);
    if(target==='csv'){
      const cell=v=>{v=String(v);return /[",\r\n]/.test(v)?'"'+v.replace(/"/g,'""')+'"':v;};
      return new Blob(['path,type,bytes,guid\n'+assets.map(a=>[a.path,a.asset?'file':'folder',a.asset?a.asset.length:0,a.guid].map(cell).join(',')+'\n').join('')],{type:'text/csv'});
    }
    const zip=new window.JSZip();
    for(const a of assets){
      if(a.asset)zip.file(a.path,a.asset,{createFolders:false});else zip.file(a.path+'/',null,{dir:true,createFolders:false});
      if(a.meta)zip.file(a.path+'.meta',a.meta,{createFolders:false});
    }
    return zip.generateAsync({type:'blob',compression:'DEFLATE',compressionOptions:{level:3}});
  };
})();
