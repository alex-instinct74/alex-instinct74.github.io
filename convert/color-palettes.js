(()=>{
  'use strict';
  const LIMIT=4096;
  const invalid=()=>Error('This file does not contain a supported color palette.');
  const byte=n=>Number.isInteger(n)&&n>=0&&n<=255;
  const hex=v=>'#'+v.map(x=>x.toString(16).padStart(2,'0')).join('');
  const color=(rgb,name)=>({name:name||null,model:'RGB',channels:rgb,rgb,hex:hex(rgb)});
  function text(b){try{return new TextDecoder('utf-8',{fatal:true}).decode(b);}catch{throw Error('Only UTF-8 palette text is supported.');}}
  function triplet(line){
    const m=line.match(/^\s*(\d{1,3})[ \t]+(\d{1,3})[ \t]+(\d{1,3})(?:[ \t]+(.*))?$/);
    if(!m)throw Error('The palette contains an invalid RGB row.');
    const rgb=m.slice(1,4).map(Number);if(!rgb.every(byte))throw Error('Palette channel values must be between 0 and 255.');return [rgb,m[4]?.trim()];
  }
  function gimp(b){
    const lines=text(b).split(/\r\n?|\n/);if(lines.shift()?.trim()!=='GIMP Palette')throw invalid();
    let name=null;const colors=[];
    for(const line of lines){
      const s=line.trim();if(!s)continue;
      if(s.startsWith('#')){if(name===null)name=s.match(/^#\s*Palette Name:\s*(.+)$/i)?.[1]||null;continue;}
      const k=s.match(/^(Name|Columns):\s*(.*)$/);if(k){if(k[1]==='Name')name=k[2]||null;continue;}
      colors.push(color(...triplet(s)));if(colors.length>LIMIT)throw Error('Palettes are limited to 4,096 colors.');
    }
    return {format:'gimp-gpl',name,colors};
  }
  function pal(b){
    const magic=String.fromCharCode(...b.subarray(0,4));
    if(magic==='RIFF'){
      if(b.length<24||String.fromCharCode(...b.subarray(8,12))!=='PAL ')throw invalid();
      const d=new DataView(b.buffer,b.byteOffset,b.byteLength), end=d.getUint32(4,true)+8;
      if(end!==b.length)throw invalid();
      let colors=null;
      for(let p=12;p<end;){
        if(p+8>end)throw invalid();const tag=d.getUint32(p),size=d.getUint32(p+4,true),start=p+8;
        if(start+size+(size&1)>end)throw invalid();
        if(tag===0x64617461){
          if(colors||size<4||d.getUint16(start,true)!==0x300)throw invalid();
          const n=d.getUint16(start+2,true);if(!n||n>LIMIT||size!==4+4*n)throw invalid();
          colors=Array.from({length:n},(_,i)=>color(Array.from(b.subarray(start+4+4*i,start+7+4*i))));
        }
        p=start+size+(size&1);
      }
      if(!colors)throw invalid();return {format:'riff-pal',name:null,colors};
    }
    const lines=text(b).split(/\r\n?|\n/).map(s=>s.trim()).filter(Boolean);
    if(lines.shift()!=='JASC-PAL'||lines.shift()!=='0100')throw invalid();
    const count=lines.shift(),n=Number(count);
    if(!/^\d{1,4}$/.test(count)||n<1||n>LIMIT||lines.length!==n)throw invalid();
    const colors=lines.map(s=>{const [rgb,extra]=triplet(s);if(extra)throw invalid();return color(rgb);});
    return {format:'jasc-pal',name:null,colors};
  }
  function ase(b){
    const d=new DataView(b.buffer,b.byteOffset,b.byteLength);
    if(b.length<12||d.getUint32(0)!==0x41534546||d.getUint16(4)!==1||d.getUint16(6)!==0)throw invalid();
    const n=d.getUint32(8);if(!n||n>8000)throw invalid();
    const colors=[],groups=[], counts={RGB:3,GRAY:1,CMYK:4,LAB:3};let cursor=12;
    function name(at,end){
      if(at+2>end)throw invalid();const len=d.getUint16(at),next=at+2+2*len;
      if(!len||len>1024||next>end||d.getUint16(next-2)!==0)throw invalid();
      let text;try{text=new TextDecoder('utf-16be',{fatal:true}).decode(b.subarray(at+2,next-2));}catch{throw invalid();}
      return [text,next];
    }
    for(let j=0;j<n;j++){
      if(cursor+6>b.length)throw invalid();const type=d.getUint16(cursor),size=d.getUint32(cursor+2),start=cursor+6,end=start+size;
      if(end>b.length)throw invalid();cursor=end;
      if(type===0xc001){const [s,p]=name(start,end);if(p!==end||groups.length>=20)throw invalid();groups.push(s);continue;}
      if(type===0xc002){if(!groups.length||start!==end)throw invalid();groups.pop();continue;}
      if(type!==1)continue;
      const [s,p]=name(start,end);if(p+4>end)throw invalid();
      const model=String.fromCharCode(...b.subarray(p,p+4)).trim().toUpperCase(),k=counts[model];
      if(!Number.isInteger(k)||p+4+k*4+2!==end)throw Error('This ASE file uses an unsupported color model.');
      const channels=Array.from({length:k},(_,i)=>d.getFloat32(p+4+i*4)),kind=d.getUint16(end-2);
      if(channels.some(x=>!Number.isFinite(x))||kind>2)throw invalid();
      const representable=(model==='RGB'||model==='GRAY')&&channels.every(x=>x>=0&&x<=1);
      const rgb=representable?(model==='RGB'?channels:[channels[0],channels[0],channels[0]]).map(x=>Math.round(255*x)):null;
      colors.push({name:s,group:groups.slice(),model,channels,kind:['global','spot','normal'][kind],rgb,hex:rgb?hex(rgb):null});
      if(colors.length>LIMIT)throw Error('Palettes are limited to 4,096 colors.');
    }
    if(cursor!==b.length||groups.length)throw invalid();
    return {format:'adobe-ase',name:null,colors};
  }
  window.ConvertColorPalette=async function(file,ext,target){
    if(file.size>2*1024*1024)throw Error('Palette files are limited to 2 MB.');
    const b=new Uint8Array(await file.arrayBuffer()), p=ext==='gpl'?gimp(b):ext==='pal'?pal(b):ase(b);
    const {colors}=p;if(!colors.length)throw Error('This palette has no color swatches.');
    if(target==='json')return new Blob([JSON.stringify(p,null,2)+'\n'],{type:'application/json'});
    if(colors.some(c=>!c.rgb))throw Error('PNG previews are only available for RGB and grayscale swatches. JSON preserves the saved colors.');
    const cols=Math.min(16,colors.length),step=colors.length>1024?16:40,c=document.createElement('canvas');
    c.width=cols*step;c.height=Math.ceil(colors.length/cols)*step;
    const g=c.getContext('2d');for(const [i,v] of colors.entries()){g.fillStyle=v.hex;g.fillRect((i%cols)*step,Math.floor(i/cols)*step,step,step);}
    return new Promise((ok,no)=>c.toBlob(b=>b?ok(b):no(Error('Could not save the palette preview.')),'image/png'));
  };
})();
