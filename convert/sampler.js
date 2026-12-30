// Sampler instrument maps (SFZ and Decent Sampler .dspreset): every region with its sample
// file and key and velocity range, as CSV or JSON. Only the map is read, not the audio.
(function(){
  const bad=m=>{throw Error(m||'This is not a readable sampler instrument.');};
  const NOTE={c:0,d:2,e:4,f:5,g:7,a:9,b:11};
  // c4 is middle C (60), as in the SFZ specification
  function key(v){
    if(v===undefined||v==='')return '';
    if(/^-?\d+$/.test(v))return Number(v);
    const m=/^([a-g])(#|b)?(-?\d)$/i.exec(v);
    return m?NOTE[m[1].toLowerCase()]+(m[2]==='#'?1:m[2]?-1:0)+12*(Number(m[3])+1):v;
  }
  function sfz(src){
    let text=src.replace(/\/\*[\s\S]*?\*\//g,' ').replace(/(^|\s)\/\/.*$/gm,'$1');
    const defines=[];
    text=text.replace(/^[ \t]*#define[ \t]+(\$\w+)[ \t]+(\S+).*$/gm,(m,k,v)=>{defines.push([k,v]);return '';});
    defines.sort((a,b)=>b[0].length-a[0].length);
    for(const [k,v] of defines)text=text.split(k).join(v);
    const included=[...text.matchAll(/#include[ \t]+"([^"]+)"/g)].map(m=>m[1]);
    text=text.replace(/#include[ \t]+"[^"]+"/g,' ');
    const levels={control:{},global:{},master:{},group:{}},regions=[];
    let into=null,region=null;
    const close=()=>{if(region){regions.push({...levels.global,...levels.master,...levels.group,...region});region=null;}};
    for(const line of text.split(/\r\n?|\n/)){
      const re=/<(\w+)>|([\w$]+)=/g;let m,open=null,from=0;
      const put=end=>{if(open&&into){const v=line.slice(from,end).trim();into[open]=v;}open=null;};
      while((m=re.exec(line))){
        put(m.index);
        if(m[1]){
          close();const h=m[1].toLowerCase();
          if(h==='region')into=region={};
          else if(h==='group'){into=levels.group={};}
          else if(h==='master'){into=levels.master={};levels.group={};}
          else if(h==='global'){into=levels.global={};levels.master={};levels.group={};}
          else if(h==='control')into=levels.control;
          else into=null;
          if(region&&into===region)region.default_path=levels.control.default_path||'';
        }else{open=m[2].toLowerCase();from=re.lastIndex;}
      }
      put(line.length);
      if(regions.length>50000)bad('This instrument has too many regions to list here.');
    }
    close();
    if(!regions.length)bad(included.length?'This file only pulls in other files ('+included.slice(0,4).join(', ')+'). Convert those files.':'This file has no regions.');
    return {included,regions:regions.map(r=>{
      const {default_path,...o}=r;
      if(o.sample&&o.sample[0]!=='*')o.sample=((default_path||'')+o.sample).replace(/\\/g,'/');
      const k=o.key;
      return {sample:o.sample||'',lokey:key(o.lokey??k),hikey:key(o.hikey??k),root:key(o.pitch_keycenter??k),lovel:o.lovel??'',hivel:o.hivel??'',opcodes:o};
    })};
  }
  function dspreset(src){
    const d=new DOMParser().parseFromString(src,'application/xml'),top=d.documentElement;
    if(d.getElementsByTagName('parsererror').length||top.localName!=='DecentSampler')bad();
    const attrs=e=>Object.fromEntries([...e.attributes].map(a=>[a.name,a.value]));
    const regions=[];
    for(const groups of [...top.children].filter(c=>c.localName==='groups')){
      for(const group of [...groups.children].filter(c=>c.localName==='group')){
        for(const s of [...group.children].filter(c=>c.localName==='sample')){
          const o={...attrs(groups),...attrs(group),...attrs(s)};
          regions.push({sample:o.path||'',lokey:key(o.loNote),hikey:key(o.hiNote),root:key(o.rootNote),lovel:o.loVel??'',hivel:o.hiVel??'',opcodes:o});
        }
      }
    }
    if(!regions.length)bad('This preset plays no samples (it has no sample entries).');
    return {included:[],regions};
  }
  window.ConvertSampler=async function(file,target){
    if(file.size>20*1024*1024)bad('This file is too large to read here.');
    const src=(await file.text()).replace(/^\uFEFF/,'');
    const doc=/\.dspreset$/i.test(file.name)?dspreset(src):sfz(src);
    if(target==='json')return new Blob([JSON.stringify({regions:doc.regions.map(r=>r.opcodes),not_read:doc.included.length?doc.included:undefined},null,2)],{type:'application/json'});
    const q=v=>{let s=String(v);if(/^[=+\-@\t\r]/.test(s)&&!/^-?\d+(\.\d+)?$/.test(s))s="'"+s;return /[",\n\r]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s;};
    const used=new Set(['sample','path','key','lokey','hikey','pitch_keycenter','loNote','hiNote','rootNote','lovel','hivel','loVel','hiVel']);
    const rows=doc.regions.map((r,i)=>[i+1,r.sample,r.lokey,r.hikey,r.root,r.lovel,r.hivel,Object.entries(r.opcodes).filter(([k])=>!used.has(k)).map(([k,v])=>k+'='+v).join('; ')].map(q).join(','));
    return new Blob(['\uFEFFregion,sample,low_key,high_key,root_key,low_velocity,high_velocity,other_settings\r\n'+rows.join('\r\n')+'\r\n'],{type:'text/csv'});
  };
})();
