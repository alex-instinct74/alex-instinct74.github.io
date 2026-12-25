// GeoGebra worksheets (.ggb) to the preview picture (PNG) or an object list (CSV or JSON), on device
(function(){
  const fail=m=>{throw Error(m);};
  const kids=(e,n)=>Array.from(e.children).filter(c=>c.localName===n);
  const n=v=>{const x=Number(v);return Number.isFinite(x)?String(Math.round(x*1e9)/1e9):v;};
  function value(el){
    const type=el.getAttribute('type'),c=kids(el,'coords')[0],val=kids(el,'value')[0];
    if(c){const x=Number(c.getAttribute('x')),y=Number(c.getAttribute('y')),z=Number(c.getAttribute('z')),w=c.getAttribute('w');
      if(type==='point'||type==='point3d'){
        if(w!==null){const d=Number(w);return d?'('+n(x/d)+', '+n(y/d)+', '+n(z/d)+')':'undefined';}
        return z?'('+n(x/z)+', '+n(y/z)+')':'undefined';}
      if(type==='vector'||type==='vector3d')return '('+n(x)+', '+n(y)+(type==='vector3d'?', '+n(z):'')+')';
      if(type==='line')if(w===null)return n(x)+'x + '+n(y)+'y + '+n(z)+' = 0';
    }
    if(val)return val.hasAttribute('val')?n(val.getAttribute('val')):'';
    return '';
  }
  function objects(xml){
    const d=new DOMParser().parseFromString(xml,'application/xml');
    if(d.getElementsByTagName('parsererror').length)fail('The construction inside this worksheet is damaged.');
    const cons=kids(d.documentElement,'construction')[0];if(!cons)fail('This worksheet has no construction.');
    const defs=new Map(),rows=[];
    const walk=e=>{for(const c of e.children){
      if(c.localName==='expression'){const l=c.getAttribute('label');if(l)defs.set(l,c.getAttribute('exp')||'');}
      else if(c.localName==='command'){
        const args=kids(c,'input')[0],out=kids(c,'output')[0];if(!out)continue;
        const text=c.getAttribute('name')+'('+(args?Array.from(args.attributes).map(a=>a.value).join(', '):'')+')';
        for(const a of out.attributes)if(a.value)defs.set(a.value,text);
      }else if(c.localName==='element'){
        const label=c.getAttribute('label')||'',show=kids(c,'show')[0],cap=kids(c,'caption')[0];
        rows.push({label,type:c.getAttribute('type')||'',definition:'',value:value(c),caption:cap?cap.getAttribute('val')||'':'',visible:show&&show.getAttribute('object')==='false'?'no':'yes'});
        if(rows.length>1e5)fail('This worksheet has too many objects to convert here.');
      }else if(c.localName==='group'||c.localName==='cascell')walk(c);
    }};
    walk(cons);
    for(const r of rows)r.definition=defs.get(r.label)||'';
    return {title:cons.getAttribute('title')||'',author:cons.getAttribute('author')||'',objects:rows};
  }
  window.ConvertGeoGebra=async function(file,target){
    if(file.size>64*1024*1024)fail('This file is too large to convert here.');
    let zip;try{zip=await window.JSZip.loadAsync(await file.arrayBuffer());}catch(e){fail('This worksheet is damaged or is not a GeoGebra file.');}
    const main=zip.file('geogebra.xml');if(!main)fail('No construction was found, so this is not a GeoGebra worksheet.');
    if(target==='png'){
      const t=zip.file('geogebra_thumbnail.png');if(!t)fail('This worksheet was saved without a preview picture. Choose CSV or JSON.');
      const bytes=await t.async('uint8array');if(bytes.length>16e6)fail('The preview picture is too large.');
      if(bytes[0]!==0x89||bytes[1]!==0x50)fail('The preview picture is damaged.');
      return new Blob([bytes],{type:'image/png'});
    }
    const xml=await main.async('string');if(xml.length>64e6)fail('This worksheet is too large to convert here.');
    const doc=objects(xml);
    if(!doc.objects.length)fail('This worksheet is empty.');
    if(target==='json')return new Blob([JSON.stringify(doc,null,2)+'\n'],{type:'application/json'});
    const cell=v=>{v=String(v);return /[",\r\n]/.test(v)?'"'+v.replace(/"/g,'""')+'"':v;};
    return new Blob(['label,type,definition,value,caption,visible\n'+doc.objects.map(r=>[r.label,r.type,r.definition,r.value,r.caption,r.visible].map(cell).join(',')+'\n').join('')],{type:'text/csv'});
  };
})();
