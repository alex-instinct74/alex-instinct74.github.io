// FL Studio projects (.flp): tempo, channels, plugins and pattern notes, read on this device
(function(){
  const LIMIT=50*1024*1024;
  const bad=m=>{throw Error(m||'This FL Studio project is damaged or cut off.');};
  const cell=v=>{v=String(v??'');if(/^[=+\-@\t\r]/.test(v)&&!/^-?\d+(\.\d+)?$/.test(v))v="'"+v;return /[",\r\n]/.test(v)?'"'+v.replace(/"/g,'""')+'"':v;};
  const NAMES=['C','C#','D','D#','E','F','F#','G','G#','A','A#','B'];
  const TYPES={0:'sampler',2:'native plugin',3:'layer',4:'instrument',5:'automation'};
  function parse(b){
    const v=new DataView(b.buffer,b.byteOffset,b.byteLength),tag=o=>String.fromCharCode(...b.subarray(o,o+4));
    if(b.length<22||tag(0)!=='FLhd'||v.getUint32(4,true)!==6||tag(14)!=='FLdt')bad('This is not an FL Studio project.');
    const ppq=v.getUint16(12,true),end=22+v.getUint32(18,true);
    if(!ppq||end>b.length)bad();
    const out={flVersion:'',tempo:null,ppq,title:'',artists:'',genre:'',comments:'',url:'',channels:[],patterns:[],mixerEffects:[]};
    const channels=new Map(),patterns=new Map();
    let unicode=true,channel=null,pattern=null,mixer=false,insert=0,effect=null,coarse=null,fine=0,count=0;
    const text=d=>new TextDecoder(unicode?'utf-16le':'windows-1252').decode(d).replace(/\0+$/,'');
    const pat=id=>{if(!patterns.has(id))patterns.set(id,{id,name:'',notes:[]});return patterns.get(id);};
    for(let p=22;p<end;){
      if(++count>2000000)bad('This project is too large to read here.');
      const id=b[p++];let value=0,data=null;
      if(id<64){value=b[p];p+=1;}else if(id<128){if(p+2>end)bad();value=v.getUint16(p,true);p+=2;}else if(id<192){if(p+4>end)bad();value=v.getUint32(p,true);p+=4;}
      else{let n=0,shift=0,c;do{if(p>=end||shift>28)bad();c=b[p++];n+=(c&127)*2**shift;shift+=7;}while(c&128);if(n>end-p)bad();data=b.subarray(p,p+n);p+=n;}
      if(p>end)bad();
      if(id===199){out.flVersion=new TextDecoder('windows-1252').decode(data).replace(/\0+$/,'');const [major,minor]=out.flVersion.split('.').map(Number);unicode=major>11||(major===11&&minor>=5);}
      else if(id===156)out.tempo=value/1000;else if(id===66)coarse=value;else if(id===93)fine=value;
      else if(id===194)out.title=text(data);else if(id===207)out.artists=text(data);else if(id===206)out.genre=text(data);else if(id===195)out.comments=text(data);else if(id===197)out.url=text(data);
      else if(id===64){channel=channels.get(value);if(!channel){channel={index:value,name:'',plugin:'',type:'sampler',sample:''};channels.set(value,channel);}pattern=null;}
      else if(id===21&&channel&&!mixer)channel.type=TYPES[value]||'type '+value;
      else if(id===196&&channel&&!mixer)channel.sample=text(data);
      else if(id===65){pattern=pat(value);}
      else if(id===193&&pattern)pattern.name=text(data);
      else if(id===224){
        if(!pattern||data.length%24)bad();
        const d=new DataView(data.buffer,data.byteOffset,data.byteLength);
        for(let o=0;o<data.length;o+=24)pattern.notes.push({position:d.getUint32(o,true),channel:d.getUint16(o+6,true),length:d.getUint32(o+8,true),key:d.getUint16(o+12,true),velocity:data[o+21]});
        if(pattern.notes.length>500000)bad('This project has too many notes to read here.');
      }
      else if(id===236){mixer=true;effect=null;channel=null;}
      else if(id===147){insert++;effect=null;}
      else if(id===201){const name=text(data);if(mixer){effect={insert,plugin:name,name:''};if(name)out.mixerEffects.push(effect);}else if(channel)channel.plugin=name;}
      else if(id===203){const name=text(data);if(mixer){if(effect)effect.name=name;}else if(channel)channel.name=name;}
    }
    if(out.tempo===null&&coarse!==null)out.tempo=coarse+fine/1000;
    out.channels=[...channels.values()].sort((a,b)=>a.index-b.index);
    const label=i=>{const c=channels.get(i);return c?c.name||c.plugin||c.sample.split(/[\\/]/).pop()||'channel '+i:'channel '+i;};
    out.patterns=[...patterns.values()].sort((a,b)=>a.id-b.id).map(x=>({id:x.id,name:x.name||'Pattern '+x.id,notes:x.notes.map(n=>({channel:n.channel,channelName:label(n.channel),startBeat:n.position/ppq,lengthBeats:n.length/ppq,key:n.key,note:NAMES[n.key%12]+Math.floor(n.key/12),velocity:n.velocity}))}));
    return out;
  }
  window.ConvertFlp=async function(file,target){
    if(file.size>LIMIT)bad('This project is too large to read here.');
    const d=parse(new Uint8Array(await file.arrayBuffer()));
    if(target==='json')return new Blob([JSON.stringify(d,null,1)],{type:'application/json'});
    const cols=['pattern','patternName','channel','channelName','startBeat','lengthBeats','key','note','velocity'];
    const rows=d.patterns.flatMap(p=>p.notes.map(n=>[p.id,p.name,n.channel,n.channelName,n.startBeat,n.lengthBeats,n.key,n.note,n.velocity]));
    if(!rows.length)bad('This project has no pattern notes to list. Choose JSON for its channels and settings.');
    return new Blob([[cols,...rows].map(r=>r.map(cell).join(',')).join('\r\n')+'\r\n'],{type:'text/csv'});
  };
})();
