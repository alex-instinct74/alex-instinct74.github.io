// ICC colour profiles (.icc, .icm): header, names, colorants and tone curves as JSON or a CSV of the curves
(function(){
  const bad=m=>{throw Error(m||'This is not a readable ICC colour profile.');};
  const str=(b,o,n)=>String.fromCharCode.apply(null,b.subarray(o,o+n)).replace(/\0[\s\S]*$/,'');
  const utf16=(b,o,n)=>new TextDecoder('utf-16be').decode(b.subarray(o,o+n)).replace(/\0+$/,'');
  const round=v=>Math.round(v*100000)/100000;
  function parse(b){
    const d=new DataView(b.buffer);
    if(b.length<132||str(b,36,4)!=='acsp'||d.getUint32(0)>b.length)bad();
    const fixed=o=>round(d.getInt32(o)/65536),xyz=o=>[fixed(o),fixed(o+4),fixed(o+8)];
    const count=d.getUint32(128);
    if(count>1000||132+count*12>b.length)bad();
    const header={size:d.getUint32(0),version:b[8]+'.'+(b[9]>>4)+'.'+(b[9]&15),deviceClass:str(b,12,4).trim(),colorSpace:str(b,16,4).trim(),connectionSpace:str(b,20,4).trim(),
      created:[d.getUint16(24),d.getUint16(26),d.getUint16(28)].map((v,i)=>String(v).padStart(i?2:4,'0')).join('-')+'T'+[d.getUint16(30),d.getUint16(32),d.getUint16(34)].map(v=>String(v).padStart(2,'0')).join(':'),
      platform:str(b,40,4).trim(),manufacturer:str(b,48,4).trim(),model:str(b,52,4).trim(),renderingIntent:['perceptual','relative colorimetric','saturation','absolute colorimetric'][d.getUint32(64)]||d.getUint32(64),illuminant:xyz(68),creator:str(b,80,4).trim()};
    const tags={},curves={};
    for(let i=0;i<count;i++){
      const sig=str(b,132+i*12,4),o=d.getUint32(136+i*12),n=d.getUint32(140+i*12);
      if(o+n>b.length||n<8)bad('This ICC profile is damaged or cut off.');
      const type=str(b,o,4).trim();let value;
      if(type==='desc'&&n>=12){const len=d.getUint32(o+8);if(12+len>n)bad();value=str(b,o+12,len);}
      else if(type==='text')value=str(b,o+8,n-8);
      else if(type==='mluc'&&n>=16){
        const recs=d.getUint32(o+8),size=d.getUint32(o+12),all={};
        if(recs>500||size<12||16+recs*size>n)bad();
        for(let r=0;r<recs;r++){const p=o+16+r*size,len=d.getUint32(p+4),at=d.getUint32(p+8);if(at+len>n)bad();all[str(b,p,2)+'-'+str(b,p+2,2)]=utf16(b,o+at,len);}
        value=recs===1?Object.values(all)[0]:all;
      }
      else if(type==='XYZ'){value=[];for(let p=o+8;p+12<=o+n;p+=12)value.push(xyz(p));if(value.length===1)value=value[0];}
      else if(type==='curv'&&n>=12){
        const len=d.getUint32(o+8);if(12+len*2>n)bad();
        if(len===0)value={gamma:1};else if(len===1)value={gamma:round(d.getUint16(o+12)/256)};
        else{const t=Array.from({length:len},(_,k)=>d.getUint16(o+12+k*2));value={points:len};curves[sig]=t.map((v,k)=>[round(k/(len-1)),round(v/65535)]);}
      }
      else if(type==='para'&&n>=16){
        const fn=d.getUint16(o+8),num=[1,3,4,5,7][fn];if(num===undefined||12+num*4>n)bad();
        value={function:fn,parameters:Array.from({length:num},(_,k)=>fixed(o+12+k*4))};
      }
      else if(type==='sig'&&n>=12)value=str(b,o+8,4).trim();
      else value={type,bytes:n};
      tags[sig.trim()]=value;
    }
    return {header,tags,curves};
  }
  window.ConvertIcc=async function(file,target){
    if(file.size>16*1024*1024)bad('This profile is too large to read here.');
    const {header,tags,curves}=parse(new Uint8Array(await file.arrayBuffer()));
    if(target==='json'){
      for(const [k,v] of Object.entries(curves))tags[k.trim()].values=v.map(p=>p[1]);
      return new Blob([JSON.stringify({header,tags},null,2)+'\n'],{type:'application/json'});
    }
    const names=Object.keys(curves);
    if(!names.length)bad('This profile has no sampled tone curves (they are a gamma number or formula). Convert it to JSON instead.');
    const rows=['curve,input,output'];
    for(const k of names)for(const [x,y] of curves[k])rows.push([k.trim(),x,y].join(','));
    return new Blob([rows.join('\r\n')+'\r\n'],{type:'text/csv'});
  };
})();
