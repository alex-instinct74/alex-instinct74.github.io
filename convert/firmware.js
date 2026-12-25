// UF2 and ELF (.elf, .axf) firmware to a raw binary image or a segment map, on device
(function(){
  const fail=m=>{throw Error(m);};
  const MAX=64*1024*1024;
  const hex=n=>'0x'+n.toString(16).toUpperCase().padStart(8,'0');
  function uf2(b){
    if(!b.length||b.length%512)fail('This is not a UF2 file: it is not a whole number of 512 byte blocks.');
    const d=new DataView(b.buffer);let blocks=[];
    for(let o=0,i=1;o<b.length;o+=512,i++){
      if(d.getUint32(o,true)!==0x0A324655||d.getUint32(o+4,true)!==0x9E5D5157||d.getUint32(o+508,true)!==0x0AB16F30)fail('Block '+i+' is damaged, or this is not a UF2 file.');
      const flags=d.getUint32(o+8,true),at=d.getUint32(o+12,true),size=d.getUint32(o+16,true);
      if(flags&1)continue; // marked as not for main flash
      if(size>476)fail('Block '+i+' has an impossible size.');
      blocks.push({at,data:b.subarray(o+32,o+32+size),family:flags&0x2000?d.getUint32(o+28,true):null});
    }
    // RP2350 files open with a one-off "absolute" block that is a chip workaround, not firmware
    if(blocks.some(x=>x.family!==0xe48bff57))blocks=blocks.filter(x=>x.family!==0xe48bff57);
    const families=[...new Set(blocks.map(x=>x.family))];
    if(families.length>1)fail('This UF2 holds firmware for more than one chip, so one binary would be a guess.');
    return {info:{format:'UF2',family_id:families[0]===null||families[0]===undefined?null:hex(families[0])},pieces:blocks};
  }
  function elf(b){
    if(b.length<52||b[0]!==0x7f||b[1]!==0x45||b[2]!==0x4c||b[3]!==0x46)fail('This is not an ELF file.');
    const wide=b[4]===2,le=b[5]===1;if((b[4]!==1&&!wide)||(b[5]!==1&&b[5]!==2))fail('This ELF header is damaged.');
    const d=new DataView(b.buffer);
    const u16=o=>d.getUint16(o,le),u32=o=>d.getUint32(o,le),word=o=>{if(!wide)return u32(o);const v=Number(d.getBigUint64(o,le));return v;};
    const phoff=word(wide?32:28),shoff=word(wide?40:32),phsize=u16(wide?54:42),phnum=u16(wide?56:44),shsize=u16(wide?58:46),shnum=u16(wide?60:48);
    const inside=(o,n)=>{if(!(o>=0&&n>=0&&o+n<=b.length))fail('This ELF file is cut off or damaged.');};
    const loads=[];
    for(let i=0;i<phnum;i++){
      const o=phoff+i*phsize;inside(o,wide?56:32);if(u32(o)!==1)continue;
      loads.push({offset:word(o+(wide?8:4)),paddr:word(o+(wide?24:12)),size:word(o+(wide?32:16))});
    }
    let pieces=[];
    // the sections that occupy memory and carry bytes, placed at their load address (what objcopy does)
    for(let i=1;i<shnum;i++){
      const o=shoff+i*shsize;inside(o,wide?64:40);
      const type=u32(o+4),flags=word(o+8),addr=word(o+(wide?16:12)),offset=word(o+(wide?24:16)),size=word(o+(wide?32:20));
      if(!(flags&2)||type===8||!size)continue;
      inside(offset,size);
      const seg=loads.find(p=>offset>=p.offset&&offset+size<=p.offset+p.size);
      pieces.push({at:seg?seg.paddr+offset-seg.offset:addr,data:b.subarray(offset,offset+size)});
    }
    if(!shnum)pieces=loads.filter(p=>p.size).map(p=>{inside(p.offset,p.size);return {at:p.paddr,data:b.subarray(p.offset,p.offset+p.size)};});
    if(!loads.length)fail('This ELF file is not a linked program (it has nothing to load), so there is no memory image to make.');
    return {info:{format:'ELF'+(wide?64:32),machine:u16(18),entry:hex(word(24))},pieces};
  }
  window.ConvertFirmware=async function(file,ext,target){
    if(file.size>200*1024*1024)fail('This file is too large to convert here.');
    const b=new Uint8Array(await file.arrayBuffer()),{info,pieces}=ext==='uf2'?uf2(b):elf(b);
    if(!pieces.length)fail('This file holds no firmware data.');
    pieces.sort((a,c)=>a.at-c.at);
    const segments=[];
    for(const p of pieces){
      const last=segments[segments.length-1];
      if(last&&p.at<last.end)fail('Two pieces of this file write to the same address ('+hex(p.at)+'), so the result would be a guess.');
      if(last&&p.at===last.end){last.parts.push(p.data);last.end+=p.data.length;}
      else segments.push({at:p.at,end:p.at+p.data.length,parts:[p.data]});
    }
    const first=segments[0].at,end=segments[segments.length-1].end;
    if(target==='json')return new Blob([JSON.stringify({...info,lowest_address:hex(first),segments:segments.map(s=>({address:hex(s.at),length:s.end-s.at}))},null,2)+'\n'],{type:'application/json'});
    if(end-first>MAX)fail('The data is spread from '+hex(first)+' to '+hex(end)+', too far apart for one binary image. Choose JSON to see the segments.');
    const out=new Uint8Array(end-first).fill(ext==='uf2'?0xff:0);
    for(const s of segments){let at=s.at-first;for(const p of s.parts){out.set(p,at);at+=p.length;}}
    return new Blob([out],{type:'application/octet-stream'});
  };
})();
