// Windows programs and libraries (.exe, .dll, .sys): header details, imports and version text, read on this device. Nothing is run.
(function(){
  const LIMIT=100*1024*1024;
  const bad=m=>{throw Error(m||'This Windows program file is damaged or cut off.');};
  const cell=v=>{v=String(v??'');if(/^[=+\-@\t\r]/.test(v))v="'"+v;return /[",\r\n]/.test(v)?'"'+v.replace(/"/g,'""')+'"':v;};
  const MACHINES={0x14c:'x86 (32-bit)',0x8664:'x64 (64-bit)',0xaa64:'ARM64',0x1c4:'ARM (32-bit)',0x200:'Itanium',0xebc:'EFI byte code',0x5064:'RISC-V 64'};
  const SUBSYSTEMS={1:'native / driver',2:'Windows window program',3:'console program',7:'POSIX console',9:'Windows CE',10:'EFI application',11:'EFI boot driver',12:'EFI runtime driver',14:'Xbox'};
  function parse(b){
    const v=new DataView(b.buffer,b.byteOffset,b.byteLength);
    const has=(o,n)=>o>=0&&o+n<=b.length;
    const u16=o=>has(o,2)?v.getUint16(o,true):bad(),u32=o=>has(o,4)?v.getUint32(o,true):bad(),u64=o=>has(o,8)?v.getBigUint64(o,true):bad();
    if(u16(0)!==0x5a4d)bad('This is not a Windows program file.');
    const pe=u32(0x3c);
    if(!has(pe,24)||u32(pe)!==0x4550)bad('This is an old DOS program or not a Windows program file.');
    const coff=pe+4,count=u16(coff+2),optSize=u16(coff+16),flags=u16(coff+18),opt=coff+20,magic=u16(opt);
    if(magic!==0x10b&&magic!==0x20b)bad();
    const wide=magic===0x20b;
    const dirAt=opt+(wide?112:96),dirs=Math.min(16,u32(dirAt-4));
    const dir=i=>i<dirs?{rva:u32(dirAt+i*8),size:u32(dirAt+i*8+4)}:{rva:0,size:0};
    const sections=[];
    for(let i=0;i<Math.min(count,96);i++){
      const o=opt+optSize+i*40;if(!has(o,40))bad();
      sections.push({name:String.fromCharCode(...b.subarray(o,o+8)).replace(/\0+$/,''),virtualSize:u32(o+8),virtualAddress:u32(o+12),rawSize:u32(o+16),rawOffset:u32(o+20),flags:u32(o+36)});
    }
    const offset=rva=>{
      for(const s of sections)if(rva>=s.virtualAddress&&rva<s.virtualAddress+Math.max(s.virtualSize,s.rawSize))return rva-s.virtualAddress+s.rawOffset;
      return rva<u32(opt+60)?rva:-1;
    };
    const ascii=at=>{let out='';for(let i=at;i>=0&&i<b.length&&b[i]&&out.length<512;i++)out+=String.fromCharCode(b[i]);return out;};
    let budget=50000;
    const imports=[];
    function thunks(rva){
      const names=[];
      for(let at=offset(rva);at>=0&&has(at,wide?8:4)&&budget-->0;at+=wide?8:4){
        const x=wide?u64(at):BigInt(u32(at));if(!x)break;
        if(x&(wide?1n<<63n:1n<<31n))names.push('#'+(x&0xffffn));
        else{const h=offset(Number(x&0x7fffffffn));names.push(h<0?'?':ascii(h+2));}
      }
      return names;
    }
    const imp=dir(1);
    if(imp.rva)for(let at=offset(imp.rva);at>=0&&has(at,20)&&imports.length<2000;at+=20){
      const name=u32(at+12),first=u32(at+16);if(!name||!first)break;
      imports.push({library:ascii(offset(name)),functions:thunks(u32(at)||first)});
    }
    const exports=[];
    const exp=dir(0);
    if(exp.rva){
      const at=offset(exp.rva);
      if(at>=0&&has(at,40)){const n=Math.min(u32(at+24),50000),names=offset(u32(at+32));
        for(let i=0;i<n&&names>=0&&has(names+4*i,4);i++)exports.push(ascii(offset(u32(names+4*i))));}
    }
    // version text lives in the resource tree: type 16, then the first name and language
    const version={};let fileVersion=null,productVersion=null,manifest=null;
    const res=dir(2),root=res.rva?offset(res.rva):-1;
    function leaf(type){
      if(root<0)return null;
      let at=root;
      for(let level=0;level<3;level++){
        if(!has(at,16))return null;
        const n=u16(at+12)+u16(at+14);let next=null;
        for(let i=0;i<n&&i<4096&&has(at+16+i*8,8);i++){const id=u32(at+16+i*8),to=u32(at+20+i*8);if(level||id===type){next=to;break;}}
        if(next===null)return null;
        if(level<2){if(!(next&0x80000000))return null;at=root+(next&0x7fffffff);}
        else{if(next&0x80000000||!has(root+next,16))return null;const start=offset(u32(root+next)),size=u32(root+next+4);return start>=0&&has(start,size)?b.subarray(start,start+size):null;}
      }
    }
    const info=leaf(16);
    if(info){
      const d=new DataView(info.buffer,info.byteOffset,info.byteLength),td=new TextDecoder('utf-16le');
      const align=n=>n+3&~3;
      // each block is length, value length, type, a UTF-16 key, then a value and child blocks
      const walk=(at,end,depth)=>{
        while(at+6<=end){
          const len=d.getUint16(at,true),vlen=d.getUint16(at+2,true),text=d.getUint16(at+4,true)===1;
          if(len<6||at+len>end)return;
          let k=at+6;while(k+2<=at+len&&d.getUint16(k,true))k+=2;
          const key=td.decode(info.subarray(at+6,k)),val=align(k+2),bytes=text?vlen*2:vlen;
          if(key==='VS_VERSION_INFO'&&vlen>=52&&d.getUint32(val,true)===0xfeef04bd){
            const quad=o=>[d.getUint16(val+o+2,true),d.getUint16(val+o,true),d.getUint16(val+o+6,true),d.getUint16(val+o+4,true)].join('.');
            fileVersion=quad(8);productVersion=quad(16);
          }
          if(depth===3)version[key]=td.decode(info.subarray(val,Math.min(at+len,val+bytes))).replace(/\0[\s\S]*$/,'');
          else if(key!=='VarFileInfo')walk(align(val+bytes),at+len,depth+1);
          at=align(at+len);
        }
      };
      walk(0,info.length,0);
    }
    const xml=leaf(24);if(xml)manifest=new TextDecoder().decode(xml.subarray(0,65536)).replace(/^\uFEFF/,'');
    const stamp=u32(coff+4);
    return {
      kind:flags&0x2000?'library (DLL)':'program',machine:MACHINES[u16(coff)]||'machine 0x'+u16(coff).toString(16),format:wide?'PE32+':'PE32',
      subsystem:SUBSYSTEMS[u16(opt+68)]||'subsystem '+u16(opt+68),
      // reproducible builds put a hash here, so this is not always a real date
      linkerTimestamp:stamp,linkerTimestampAsDate:stamp?new Date(stamp*1000).toISOString():null,
      linkerVersion:b[opt+2]+'.'+b[opt+3],minimumOS:u16(opt+40)+'.'+u16(opt+42),
      entryPoint:'0x'+u32(opt+16).toString(16),imageBase:'0x'+(wide?u64(opt+24):BigInt(u32(opt+28))).toString(16),
      dotNet:dir(14).rva!==0,hasSignatureBlock:dir(4).size>0,
      fileVersion,productVersion,versionStrings:version,
      sections:sections.map(s=>({name:s.name,virtualAddress:'0x'+s.virtualAddress.toString(16),virtualSize:s.virtualSize,rawSize:s.rawSize,flags:['x','r','w'].filter((f,i)=>s.flags&[0x20000000,0x40000000,0x80000000][i]).join('')})),
      imports,exports,manifest
    };
  }
  window.ConvertPe=async function(file,target){
    if(file.size>LIMIT)bad('This file is too large to read here.');
    const d=parse(new Uint8Array(await file.arrayBuffer()));
    if(target==='json')return new Blob([JSON.stringify(d,null,1)],{type:'application/json'});
    const rows=[['direction','library','function'],...d.imports.flatMap(i=>i.functions.map(f=>['import',i.library,f])),...d.exports.map(f=>['export','',f])];
    if(rows.length<2)bad('This file lists no imported or exported functions. Choose JSON for its details.');
    return new Blob([rows.map(r=>r.map(cell).join(',')).join('\r\n')+'\r\n'],{type:'text/csv'});
  };
})();
