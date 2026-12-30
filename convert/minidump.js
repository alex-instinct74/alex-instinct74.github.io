// Windows-style crash dumps (.dmp, .mdmp) to a JSON summary or a CSV module list. Runs only on this device.
// Reads the dump's index, system, crash, thread and module records; memory contents are never read out.
(function(){
  const bad=m=>{throw Error(m||'This is not a readable minidump.');};
  const CODES={0x80000003:'breakpoint',0x80000004:'single step',0xc0000005:'access violation',0xc0000006:'in-page error',0xc000001d:'illegal instruction',0xc0000025:'non-continuable exception',0xc000008c:'array bounds exceeded',0xc0000094:'integer divide by zero',0xc0000096:'privileged instruction',0xc00000fd:'stack overflow',0xc0000135:'DLL not found',0xc0000142:'DLL failed to start',0xc0000374:'heap corruption',0xc0000409:'stack buffer overrun or fail-fast',0xc0000417:'invalid argument to a C runtime function',0xe06d7363:'unhandled C++ exception',0xe0434352:'unhandled .NET exception'};
  const ARCH={0:'x86',5:'ARM',6:'Itanium',9:'x64',12:'ARM64',0x8001:'SPARC',0x8002:'PowerPC 64',0x8003:'ARM64'};
  const OS={0:'Windows 3.1',1:'Windows 9x',2:'Windows NT',0x8101:'macOS',0x8102:'iOS',0x8201:'Linux',0x8202:'Solaris',0x8203:'Android',0x8204:'PS3',0x8205:'Native Client'};
  const hex=v=>'0x'+v.toString(16);
  const date=s=>s?new Date(s*1000).toISOString().replace('.000Z','Z'):undefined;
  async function view(file,at,n){
    if(at<0||n<0||at+n>file.size)bad('This dump is cut off or damaged.');
    const u=new Uint8Array(await file.slice(at,at+n).arrayBuffer());
    return new DataView(u.buffer);
  }
  async function text(file,at){
    if(!at)return '';
    const n=(await view(file,at,4)).getUint32(0,true);if(n>65536)bad('This dump is damaged.');
    return new TextDecoder('utf-16le').decode(await file.slice(at+4,at+4+n).arrayBuffer());
  }
  async function read(file){
    if(file.size<32)bad();
    const h=await view(file,0,32);
    const magic=String.fromCharCode(h.getUint8(0),h.getUint8(1),h.getUint8(2),h.getUint8(3));
    if(magic==='PAGE')bad('This is a Windows kernel (blue screen) dump. Only application minidumps (MDMP) can be read here.');
    if(magic!=='MDMP')bad('This is not a minidump. Some .dmp files are database or other program exports.');
    const count=h.getUint32(8,true),dirAt=h.getUint32(12,true);
    if(count>10000)bad('This dump is damaged.');
    const dir=await view(file,dirAt,count*12),streams=new Map();
    for(let i=0;i<count;i++){const type=dir.getUint32(i*12,true);if(type&&!streams.has(type))streams.set(type,{size:dir.getUint32(i*12+4,true),at:dir.getUint32(i*12+8,true)});}
    const stream=async type=>{const s=streams.get(type);return s&&s.size?view(file,s.at,s.size):null;};
    const out={created_utc:date(h.getUint32(20,true))};
    let d=await stream(7);
    if(d&&d.byteLength>=28){
      const platform=d.getUint32(20,true),arch=d.getUint16(0,true);
      out.system={os:OS[platform]||'platform '+hex(platform),version:d.getUint32(8,true)+'.'+d.getUint32(12,true)+'.'+d.getUint32(16,true),service_pack:await text(file,d.getUint32(24,true))||undefined,architecture:ARCH[arch]||'architecture '+arch,processors:d.getUint8(6)};
      // Linux and similar dumps leave the number empty and put the version text where Windows has the service pack
      if(out.system.version==='0.0.0'&&out.system.service_pack){out.system.version=out.system.service_pack;delete out.system.service_pack;}
    }
    d=await stream(15);
    if(d&&d.byteLength>=24){
      const flags=d.getUint32(4,true),p={};
      if(flags&1)p.id=d.getUint32(8,true);
      if(flags&2){p.started_utc=date(d.getUint32(12,true));p.user_seconds=d.getUint32(16,true);p.kernel_seconds=d.getUint32(20,true);}
      if(flags&3)out.process=p;
    }
    const modules=[];
    d=await stream(4);
    if(d){
      const n=d.getUint32(0,true);if(n>20000||4+n*108>d.byteLength)bad('This dump is damaged.');
      for(let i=0;i<n;i++){
        const o=4+i*108;
        const m={name:await text(file,d.getUint32(o+20,true)),base:hex(d.getBigUint64(o,true)),size:d.getUint32(o+8,true),built_utc:undefined,version:undefined};
        const stamp=d.getUint32(o+16,true);if(stamp)m.built_utc=date(stamp);
        if(d.getUint32(o+24,true)===0xfeef04bd){const ms=d.getUint32(o+32,true),ls=d.getUint32(o+36,true);if(ms||ls)m.version=(ms>>>16)+'.'+(ms&65535)+'.'+(ls>>>16)+'.'+(ls&65535);}
        modules.push(m);
      }
    }
    d=await stream(6);
    if(d&&d.byteLength>=168){
      const code=d.getUint32(8,true),address=d.getBigUint64(24,true),np=Math.min(15,d.getUint32(32,true)),params=[];
      for(let i=0;i<np;i++)params.push(d.getBigUint64(40+i*8,true));
      const linux=out.system&&(out.system.os==='Linux'||out.system.os==='Android'),apple=out.system&&(out.system.os==='macOS'||out.system.os==='iOS');
      const c={thread_id:d.getUint32(0,true),code:hex(code),meaning:linux||apple?undefined:CODES[code],address:hex(address)};
      if(linux)c.meaning={4:'SIGILL',5:'SIGTRAP',6:'SIGABRT',7:'SIGBUS',8:'SIGFPE',11:'SIGSEGV'}[code];
      if(!linux&&!apple&&(code===0xc0000005||code===0xc0000006)&&params.length>=2)c.access={operation:{0:'read',1:'write',8:'execute'}[Number(params[0])]||'unknown',target:hex(params[1])};
      if(params.length)c.parameters=params.map(hex);
      const m=modules.find(m=>{const b=BigInt(m.base);return address>=b&&address<b+BigInt(m.size);});
      if(m)c.in_module=m.name.split(/[\\\/]/).pop()+'+'+hex(address-BigInt(m.base));
      out.crash=c;
    }
    d=await stream(3);
    if(d){
      const n=d.getUint32(0,true);if(n>100000||4+n*48>d.byteLength)bad('This dump is damaged.');
      out.threads=[];
      for(let i=0;i<n;i++){const o=4+i*48;out.threads.push({id:d.getUint32(o,true),suspend_count:d.getUint32(o+4,true),priority:d.getInt32(o+12,true),stack_start:hex(d.getBigUint64(o+24,true)),stack_bytes:d.getUint32(o+32,true)});}
    }
    out.modules=modules;
    if(!out.system&&!out.threads&&!modules.length&&!out.crash)bad('This dump holds none of the records that can be listed here.');
    return out;
  }
  window.ConvertMinidump=async function(file,target){
    const d=await read(file);
    if(target==='csv'){
      if(!d.modules.length)bad('This dump lists no modules. Try JSON.');
      const cell=v=>{let s=String(v===undefined?'':v);if(/^[=+\-@\t\r]/.test(s)&&typeof v!=='number')s="'"+s;return /[",\r\n]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s;};
      const cols=['name','base','size','version','built_utc'];
      return new Blob([cols.join(',')+'\r\n'+d.modules.map(m=>cols.map(c=>cell(m[c])).join(',')).join('\r\n')+'\r\n'],{type:'text/csv'});
    }
    return new Blob([JSON.stringify(d,null,2)+'\n'],{type:'application/json'});
  };
})();
