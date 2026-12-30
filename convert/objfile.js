// Compiled libraries and object files (.so, .o ELF; .dylib Mach-O) to a JSON summary or a CSV symbol list.
// Runs only on this device. The code is read as data and never run.
(function(){
  const bad=m=>{throw Error(m||'This is not a readable library or object file.');};
  const hex=v=>'0x'+v.toString(16);
  const EM={3:'x86',8:'MIPS',20:'PowerPC',21:'PowerPC 64',22:'IBM S/390',40:'ARM',42:'SuperH',50:'Itanium',62:'x86-64',183:'AArch64',243:'RISC-V',247:'BPF',258:'LoongArch'};
  const ET={1:'relocatable object',2:'executable',3:'shared object',4:'core dump'};
  const CPU={7:'x86',0x01000007:'x86-64',12:'ARM',0x0100000c:'arm64',0x0200000c:'arm64_32',18:'PowerPC',0x01000012:'PowerPC 64'};
  const MT={1:'object',2:'executable',6:'dynamic library',8:'bundle',10:'debug symbols'};
  let total=0;
  function reader(u,le){
    const d=new DataView(u.buffer,u.byteOffset,u.byteLength);
    const need=(o,n)=>{if(o<0||o+n>u.length)bad('This file is cut off or damaged.');return o;};
    return {u8:o=>d.getUint8(need(o,1)),u16:o=>d.getUint16(need(o,2),le),u32:o=>d.getUint32(need(o,4),le),u64:o=>d.getBigUint64(need(o,8),le),
      str:(o,end)=>{if(o<0||o>=u.length)return '';let e=o;const max=Math.min(end===undefined?u.length:end,u.length,o+4096);while(e<max&&u[e])e++;return new TextDecoder().decode(u.subarray(o,e));}};
  }
  const count=()=>{if(++total>400000)bad('This file has too many symbols to list here.');};
  function elf(u){
    const wide=u[4]===2,le=u[5]===1;
    if((u[4]!==1&&u[4]!==2)||(u[5]!==1&&u[5]!==2))bad();
    const r=reader(u,le),word=o=>wide?Number(r.u64(o)):r.u32(o);
    const type=r.u16(16),shoff=word(wide?40:32),entsize=r.u16(wide?58:46);
    let num=r.u16(wide?60:48),strx=r.u16(wide?62:50);
    const header=i=>{const o=shoff+i*entsize;return {name:r.u32(o),type:r.u32(o+4),flags:word(o+8),addr:wide?r.u64(o+16):BigInt(r.u32(o+12)),offset:word(wide?o+24:o+16),size:word(wide?o+32:o+20),link:r.u32(wide?o+40:o+24),entsize:word(wide?o+56:o+36)};};
    const sections=[];
    if(shoff){
      if(!num)num=header(0).size;
      if(strx===0xffff)strx=header(0).link;
      if(num>100000||entsize<(wide?64:40))bad('This file is damaged.');
      for(let i=0;i<num;i++)sections.push(header(i));
      const names=sections[strx];
      for(const s of sections)s.label=names?r.str(names.offset+s.name,names.offset+names.size):'';
    }
    const needed=[],info={},symbols=[];
    for(const s of sections){
      const strings=sections[s.link];
      const text=n=>strings?r.str(strings.offset+n,strings.offset+strings.size):'';
      if(s.type===6){
        const step=wide?16:8;
        for(let o=s.offset;o+step<=s.offset+s.size;o+=step){
          const tag=word(o),v=word(o+step/2);
          if(!tag)break;
          if(tag===1)needed.push(text(v));else if(tag===14)info.soname=text(v);else if(tag===15||tag===29)info.runpath=text(v);
        }
      }else if(s.type===2||s.type===11){
        const step=wide?24:16;
        for(let o=s.offset+step;o+step<=s.offset+s.size;o+=step){
          const inf=r.u8(o+(wide?4:12)),shndx=r.u16(o+(wide?6:14)),kind=inf&15,name=text(r.u32(o));
          if(kind===3||kind===4||!name)continue;
          count();
          symbols.push({table:s.label,name,type:['no type','object','function','section','file','common','thread-local'][kind]||(kind===10?'indirect function':'type '+kind),binding:['local','global','weak'][inf>>4]||(inf>>4===10?'unique':'binding '+(inf>>4)),section:shndx===0?'undefined':shndx===0xfff1?'absolute':shndx===0xfff2?'common':sections[shndx]?sections[shndx].label:String(shndx),value:hex(wide?r.u64(o+8):BigInt(r.u32(o+4))),size:wide?Number(r.u64(o+16)):r.u32(o+8)});
        }
      }
    }
    return Object.assign({format:'ELF',bits:wide?64:32,byte_order:le?'little-endian':'big-endian',architecture:EM[r.u16(18)]||'machine '+r.u16(18),type:ET[type]||'type '+type,entry_point:hex(wide?r.u64(24):BigInt(r.u32(24)))},info,
      {needed_libraries:needed,sections:sections.slice(1).map(s=>({name:s.label,address:hex(s.addr),size:s.size})),symbols});
  }
  function macho(u){
    if(u.length<28)bad();
    const m=new DataView(u.buffer,u.byteOffset,4).getUint32(0,false);
    const le=m===0xcefaedfe||m===0xcffaedfe,wide=m===0xfeedfacf||m===0xcffaedfe;
    if(!le&&m!==0xfeedface&&m!==0xfeedfacf)bad('This is not a Mach-O file.');
    const r=reader(u,le),cpu=r.u32(4),type=r.u32(12),ncmds=r.u32(16);
    const out={format:'Mach-O',bits:wide?64:32,byte_order:le?'little-endian':'big-endian',architecture:CPU[cpu]||'cpu '+cpu,type:MT[type]||'type '+type};
    const needed=[],rpaths=[],sections=[],symbols=[];let table=null;
    const version=v=>(v>>>16)+'.'+((v>>>8)&255)+((v&255)?'.'+(v&255):'');
    if(ncmds>10000)bad('This file is damaged.');
    for(let i=0,o=wide?32:28;i<ncmds;i++){
      const cmd=r.u32(o),size=r.u32(o+4);
      if(size<8)bad('This file is damaged.');
      const named=()=>r.str(o+r.u32(o+8),o+size);
      if(cmd===0xc||cmd===0x80000018||cmd===0x8000001f||cmd===0x20||cmd===0x80000023)needed.push(named());
      else if(cmd===0xd){out.install_name=named();out.version=version(r.u32(o+16));}
      else if(cmd===0x8000001c)rpaths.push(named());
      else if(cmd===0x1b)out.uuid=Array.from(u.subarray(o+8,o+24),b=>b.toString(16).padStart(2,'0')).join('').toUpperCase().replace(/^(.{8})(.{4})(.{4})(.{4})/,'$1-$2-$3-$4-');
      else if(cmd===0x32){out.platform={1:'macOS',2:'iOS',3:'tvOS',4:'watchOS',6:'Mac Catalyst',7:'iOS simulator',11:'visionOS'}[r.u32(o+8)]||'platform '+r.u32(o+8);out.minimum_os=version(r.u32(o+12));}
      else if(cmd===0x24||cmd===0x25){out.platform=cmd===0x24?'macOS':'iOS';out.minimum_os=version(r.u32(o+8));}
      else if(cmd===2)table={symoff:r.u32(o+8),nsyms:r.u32(o+12),stroff:r.u32(o+16),strsize:r.u32(o+20)};
      else if(cmd===1||cmd===0x19){
        const w=cmd===0x19,n=r.u32(o+(w?64:48));
        for(let k=0,q=o+(w?72:56);k<n;k++,q+=w?80:68){if(sections.length>10000)bad();
          sections.push({name:r.str(q+16,q+32)+','+r.str(q,q+16),address:hex(w?r.u64(q+32):BigInt(r.u32(q+32))),size:w?Number(r.u64(q+40)):r.u32(q+36)});}
      }
      o+=size;
    }
    if(table){
      const step=wide?16:12;
      for(let i=0;i<table.nsyms;i++){
        const o=table.symoff+i*step,t=r.u8(o+4);
        if(t&0xe0)continue; // debugger entries
        const name=r.str(table.stroff+r.u32(o),table.stroff+table.strsize),sect=r.u8(o+5),kind=t&0x0e;
        if(!name)continue;
        count();
        symbols.push({table:'symtab',name,type:'',binding:t&1?(r.u16(o+6)&0xc0?'weak':'global'):'local',section:kind===0?(t&1&&(wide?r.u64(o+8):BigInt(r.u32(o+8)))?'common':'undefined'):kind===2?'absolute':sections[sect-1]?sections[sect-1].name:String(sect),value:hex(wide?r.u64(o+8):BigInt(r.u32(o+8))),size:''});
      }
    }
    return Object.assign(out,{needed_libraries:needed,rpaths,sections,symbols});
  }
  function read(u){
    total=0;
    if(u.length>=52&&u[0]===0x7f&&u[1]===0x45&&u[2]===0x4c&&u[3]===0x46)return [elf(u)];
    if(u.length>=8){
      const d=new DataView(u.buffer,u.byteOffset,u.byteLength),m=d.getUint32(0),n=d.getUint32(4);
      // universal files hold one copy per processor (Java class files share the magic but have large counts)
      if((m===0xcafebabe||m===0xcafebabf)&&n>0&&n<20){
        const wide=m===0xcafebabf,out=[];
        for(let i=0;i<n;i++){const o=8+i*(wide?32:20),at=wide?Number(d.getBigUint64(o+8)):d.getUint32(o+8),size=wide?Number(d.getBigUint64(o+16)):d.getUint32(o+12);
          if(at+size>u.length)bad('This file is cut off.');out.push(macho(u.subarray(at,at+size)));}
        return out;
      }
    }
    return [macho(u)];
  }
  window.ConvertObjectFile=async function(file,target){
    if(file.size>64*1024*1024)bad('This file is too large to inspect in a browser (64 MB limit).');
    const parts=read(new Uint8Array(await file.arrayBuffer()));
    if(target==='json')return new Blob([JSON.stringify(parts.length===1?parts[0]:{format:'Mach-O universal',architectures:parts},null,2)+'\n'],{type:'application/json'});
    const cell=v=>{let s=String(v);if(/^[=+\-@\t\r]/.test(s)&&typeof v!=='number')s="'"+s;return /[",\r\n]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s;};
    const cols=['architecture','table','name','type','binding','section','value','size'],rows=[];
    for(const p of parts)for(const s of p.symbols)rows.push(cols.map(c=>cell(c==='architecture'?p.architecture:s[c])).join(','));
    if(!rows.length)bad('This file has no symbol names (it may be stripped). Try JSON.');
    return new Blob([cols.join(',')+'\r\n'+rows.join('\r\n')+'\r\n'],{type:'text/csv'});
  };
})();
