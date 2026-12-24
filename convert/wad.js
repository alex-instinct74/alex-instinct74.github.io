// Doom-engine WAD files (IWAD/PWAD): every lump to a ZIP, or the lump list as CSV, read on this device
(function(){
  const LIMIT=200*1024*1024;
  const bad=m=>{throw Error(m||'This WAD is damaged or cut off.');};
  const MAP=/^(E\dM\d|MAP\d\d)$/,PARTS=new Set(['THINGS','LINEDEFS','SIDEDEFS','VERTEXES','SEGS','SSECTORS','NODES','SECTORS','REJECT','BLOCKMAP','BEHAVIOR','SCRIPTS','TEXTMAP','ZNODES','DIALOGUE','ENDMAP']);
  function parse(u8){
    const v=new DataView(u8.buffer,u8.byteOffset,u8.byteLength),magic=String.fromCharCode(...u8.subarray(0,4));
    if(u8.length<12||(magic!=='IWAD'&&magic!=='PWAD'))bad(magic==='WAD2'||magic==='WAD3'?'Quake and Half-Life texture WADs are a different format this page does not open.':'This is not a Doom WAD file.');
    const count=v.getUint32(4,true),dir=v.getUint32(8,true);
    if(count>65536||dir+count*16>u8.length)bad();
    let map='';
    return Array.from({length:count},(_,i)=>{
      const o=dir+i*16,at=v.getUint32(o,true),size=v.getUint32(o+4,true);
      if(size&&at+size>u8.length)bad();
      let name='';for(let k=o+8;k<o+16&&u8[k];k++)name+=String.fromCharCode(u8[k]);
      if(MAP.test(name))map=name;else if(!PARTS.has(name))map='';
      return {index:i,name,map,offset:at,size,data:size?u8.subarray(at,at+size):new Uint8Array(0)};
    });
  }
  // Doom's digital sounds: a small header, then unsigned 8-bit samples with 16 bytes of padding at each end
  function sound(name,d){
    if(!/^DS/.test(name)||d.length<40||d[0]!==3||d[1]!==0)return null;
    const v=new DataView(d.buffer,d.byteOffset,d.byteLength),rate=v.getUint16(2,true),n=v.getUint32(4,true);
    if(!rate||n<32||n+8>d.length)return null;
    const pcm=d.subarray(24,8+n-16),out=new Uint8Array(44+pcm.length+(pcm.length&1)),h=new DataView(out.buffer);
    const tag=(o,t)=>{for(let i=0;i<4;i++)out[o+i]=t.charCodeAt(i);};
    tag(0,'RIFF');h.setUint32(4,out.length-8,true);tag(8,'WAVE');tag(12,'fmt ');h.setUint32(16,16,true);h.setUint16(20,1,true);h.setUint16(22,1,true);h.setUint32(24,rate,true);h.setUint32(28,rate,true);h.setUint16(32,1,true);h.setUint16(34,8,true);tag(36,'data');h.setUint32(40,pcm.length,true);out.set(pcm,44);
    return out;
  }
  const kind=d=>{const s=String.fromCharCode(...d.subarray(0,4));return s==='MThd'?'.mid':s==='MUS\x1a'?'.mus':s==='OggS'?'.ogg':s==='\x89PNG'?'.png':'.lmp';};
  window.ConvertWad=async function(file,target){
    if(file.size>LIMIT)bad('This WAD is too large to read here.');
    const lumps=parse(new Uint8Array(await file.arrayBuffer()));
    if(!lumps.length)bad('This WAD has no lumps in it.');
    if(target==='csv'){
      const cell=s=>{s=String(s);if(/^[=+\-@\t\r]/.test(s))s="'"+s;return /[",\r\n]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s;};
      return new Blob(['index,name,map,offset,size\r\n',...lumps.map(l=>[l.index,l.name,l.map,l.offset,l.size].map(cell).join(',')+'\r\n')],{type:'text/csv'});
    }
    const zip=new window.JSZip(),used=new Set();let added=0;
    for(const l of lumps){
      // empty lumps are only markers (map names, F_START and so on)
      if(!l.size)continue;
      const wav=sound(l.name,l.data),stem=(l.map?l.map+'/':'')+(l.name.replace(/[^A-Za-z0-9_\-\[\]^]/g,'-')||'LUMP'),ext=wav?'.wav':kind(l.data);
      let name=stem+ext,i=2;while(used.has(name.toLowerCase()))name=stem+'-'+(i++)+ext;used.add(name.toLowerCase());
      zip.file(name,wav||l.data,{createFolders:false});added++;
    }
    if(!added)bad('This WAD has only empty marker lumps.');
    return zip.generateAsync({type:'blob',compression:'DEFLATE'});
  };
})();
