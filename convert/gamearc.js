// Game and mod archives unpacked to a ZIP, on this device: Ren'Py .rpa, RPG Maker .rgssad/.rgss2a/.rgss3a,
// Godot .pck, Electron .asar, Arma .pbo, Build .grp, Descent .hog, .pod, LucasArts .gob/.lab, EA .big/.viv, CP/M .lbr,
// Bethesda .bsa, Volition .vpp, Blood .rff
(function(){
  const bad=m=>{throw Error(m||'This archive is damaged or cut off.');};
  const MAX=900*1024*1024, MAXN=50000;
  const dec=(b,enc)=>new TextDecoder(enc||'utf-8').decode(b);
  const cstr=(b,o,n)=>{let e=o;const end=n===undefined?b.length:Math.min(b.length,o+n);while(e<end&&b[e])e++;return dec(b.subarray(o,e),'windows-1252');};
  const read=async(f,at,len)=>{if(at<0||len<0||at+len>f.size)bad();return new Uint8Array(await f.slice(at,at+len).arrayBuffer());};
  const u32=(b,o)=>(b[o]|b[o+1]<<8|b[o+2]<<16|b[o+3]<<24)>>>0;
  const be32=(b,o)=>(b[o]<<24|b[o+1]<<16|b[o+2]<<8|b[o+3])>>>0;
  const u64=(b,o)=>u32(b,o)+u32(b,o+4)*4294967296;
  const tag=b=>dec(b,'latin1');
  const count=n=>{if(!n||n>MAXN)bad();return n;};
  // each parser returns [{name, at, size, xor?, head?}]
  async function grp(f){
    const h=await read(f,0,16);if(tag(h.subarray(0,12))!=='KenSilverman')bad('This is not a Build engine .grp archive.');
    const n=count(u32(h,12)),t=await read(f,16,n*16),out=[];let at=16+n*16;
    for(let i=0;i<n;i++){const size=u32(t,i*16+12);out.push({name:cstr(t,i*16,12),at,size});at+=size;}
    return out;
  }
  async function hog(f){
    if(tag(await read(f,0,3))!=='DHF')bad('This is not a Descent .hog archive.');
    const out=[];let at=3;
    while(at+17<=f.size){const h=await read(f,at,17),size=u32(h,13);out.push({name:cstr(h,0,13),at:at+17,size});at+=17+size;if(out.length>MAXN)bad();}
    return out;
  }
  async function pod(f){
    const h=await read(f,0,96);
    if(tag(h.subarray(0,4))==='POD2'){
      const n=count(u32(h,88)),audit=u32(h,92),t=await read(f,96,n*20),base=96+n*20,out=[];
      let end=f.size-audit*312;if(end<=base)end=f.size;
      let first=end;for(let i=0;i<n;i++)first=Math.min(first,u32(t,i*20+8));
      if(first<=base)bad();
      const names=await read(f,base,Math.min(first-base,n*300));
      for(let i=0;i<n;i++)out.push({name:cstr(names,u32(t,i*20)),at:u32(t,i*20+8),size:u32(t,i*20+4)});
      return out;
    }
    if(/^(POD[3-6]|dtxe)/.test(tag(h.subarray(0,4))))bad('This newer .pod version is not supported.');
    const n=count(u32(h,0)),t=await read(f,84,n*40),out=[];
    for(let i=0;i<n;i++)out.push({name:cstr(t,i*40,32),size:u32(t,i*40+32),at:u32(t,i*40+36)});
    return out;
  }
  async function gob(f){
    const h=await read(f,0,8);if(tag(h.subarray(0,4))!=='GOB\n')bad('Only Dark Forces .gob archives are supported.');
    const p=u32(h,4),n=count(u32(await read(f,p,4),0)),t=await read(f,p+4,n*21),out=[];
    for(let i=0;i<n;i++)out.push({at:u32(t,i*21),size:u32(t,i*21+4),name:cstr(t,i*21+8,13)});
    return out;
  }
  async function lab(f){
    const h=await read(f,0,16);if(tag(h.subarray(0,4))!=='LABN')bad('This is not a LucasArts .lab archive.');
    const n=count(u32(h,8)),len=u32(h,12),t=await read(f,16,n*16),s=await read(f,16+n*16,len),out=[];
    for(let i=0;i<n;i++)out.push({name:cstr(s,u32(t,i*16)),at:u32(t,i*16+4),size:u32(t,i*16+8)});
    return out;
  }
  async function big(f){
    const h=await read(f,0,16),sig=tag(h.subarray(0,4));if(sig!=='BIGF'&&sig!=='BIG4')bad('This is not an EA BIGF archive (other .big and .viv layouts are not supported).');
    const n=count(be32(h,8)),t=await read(f,16,Math.min(f.size-16,n*268)),out=[];let p=0;
    for(let i=0;i<n;i++){
      if(p+9>t.length)bad();const at=be32(t,p),size=be32(t,p+4);let e=p+8;while(e<t.length&&t[e])e++;
      out.push({name:dec(t.subarray(p+8,e),'windows-1252'),at,size});p=e+1;
    }
    return out;
  }
  async function lbr(f){
    const h=await read(f,0,32),len=h[14]|h[15]<<8;
    if(h[0]!==0||tag(h.subarray(1,12))!=='           '||h[12]||h[13]||!len)bad('This is not a CP/M .lbr library.');
    const t=await read(f,0,len*128),out=[];
    for(let p=32;p+32<=t.length;p+=32){
      if(t[p]!==0)continue;
      const name=dec(t.subarray(p+1,p+9),'latin1').trim(),ext=dec(t.subarray(p+9,p+12),'latin1').trim();
      const at=(t[p+12]|t[p+13]<<8)*128,pad=t[p+26]<128?t[p+26]:0,size=(t[p+14]|t[p+15]<<8)*128-pad;
      out.push({name:ext?name+'.'+ext:name,at,size:Math.max(0,Math.min(size,f.size-at))});
    }
    return out;
  }
  async function pbo(f){
    const head=await read(f,0,Math.min(f.size,4<<20)),items=[];let p=0,first=true;
    const str=()=>{let e=p;while(e<head.length&&head[e])e++;if(e>=head.length)bad();const s=dec(head.subarray(p,e));p=e+1;return s;};
    for(;;){
      const name=str();if(p+20>head.length)bad();
      const method=u32(head,p),size=u32(head,p+16);p+=20;
      if(first&&!name&&method===0x56657273){while(str())str();first=false;continue;}
      first=false;
      if(!name)break;
      if(method===0x43707273)bad('This .pbo uses compressed entries, which are not supported.');
      if(method)bad('This .pbo uses an encrypted or unknown entry type.');
      items.push({name,size});if(items.length>MAXN)bad();
    }
    let at=p;return items.map(x=>{const r={name:x.name,at,size:x.size};at+=x.size;return r;});
  }
  async function asar(f){
    const h=await read(f,0,16);if(u32(h,0)!==4)bad('This is not an Electron .asar archive.');
    const base=8+u32(h,4),len=u32(h,12);if(len>64<<20)bad();
    let json;try{json=JSON.parse(dec(await read(f,16,len)));}catch(e){bad();}
    const out=[];let skipped=0;
    (function walk(node,path,depth){
      if(depth>60||!node||typeof node.files!=='object')bad();
      for(const [k,v] of Object.entries(node.files)){
        if(v.files)walk(v,path+k+'/',depth+1);
        else if(v.offset!==undefined&&!v.unpacked)out.push({name:path+k,at:base+Number(v.offset),size:v.size});
        else skipped++; // links and files kept outside the archive
        if(out.length>MAXN)bad();
      }
    })(json,'',0);
    return out;
  }
  async function pck(f){
    const h=await read(f,0,112);if(tag(h.subarray(0,4))!=='GDPC')bad('This is not a standalone Godot .pck file (packs embedded in an .exe are not supported).');
    const version=u32(h,4);if(version>3)bad('This Godot pack version is not supported yet.');
    let p=20,flags=0,fileBase=0;
    if(version>=2){flags=u32(h,p);fileBase=u64(h,p+4);p+=12;}
    if(flags&1)bad('This Godot pack is encrypted.');
    if(version===3){p=u64(h,p);}else p+=64;
    const n=count(u32(await read(f,p,4),0)),out=[];p+=4;
    let table=await read(f,p,Math.min(f.size-p,8<<20)),q=0;
    for(let i=0;i<n;i++){
      if(q+4>table.length)bad();const len=u32(table,q);q+=4;const rec=len+32+(version>=2?4:0);
      if(len>4096||q+rec>table.length)bad();
      const name=cstr(table,q,len).replace(/^(res|user):\/\//,'');q+=len;
      const at=u64(table,q)+(version>=2?fileBase:0),size=u64(table,q+8);
      if(version>=2&&u32(table,q+32)&1)bad('This Godot pack has encrypted files.');
      q+=32+(version>=2?4:0);out.push({name,at,size});
    }
    return out;
  }
  async function rgss(f){
    const h=await read(f,0,12);if(tag(h.subarray(0,7))!=='RGSSAD\0')bad('This is not an RPG Maker archive.');
    const out=[];
    if(h[7]===1){
      let key=0xDEADCAFE,at=8;const step=()=>{key=(Math.imul(key,7)+3)>>>0;};
      while(at+4<=f.size){
        const a=await read(f,at,4),n=(u32(a,0)^key)>>>0;step();at+=4;
        if(!n||n>1024)bad();
        const nb=(await read(f,at,n+4)).slice();at+=n;
        for(let i=0;i<n;i++){nb[i]^=key&255;step();}
        const size=(u32(nb,n)^key)>>>0;step();at+=4;
        out.push({name:dec(nb.subarray(0,n)),at,size,xor:key});at+=size;if(out.length>MAXN)bad();
      }
    }else if(h[7]===3){
      const key=(Math.imul(u32(h,8),9)+3)>>>0,kb=[key&255,key>>>8&255,key>>>16&255,key>>>24];let at=12;
      for(;;){
        const e=await read(f,at,4),off=(u32(e,0)^key)>>>0;if(!off)break;
        const r=await read(f,at+4,12),n=(u32(r,8)^key)>>>0;if(!n||n>1024)bad();
        const nb=(await read(f,at+16,n)).slice();for(let i=0;i<n;i++)nb[i]^=kb[i%4];
        out.push({name:dec(nb),at:off,size:(u32(r,0)^key)>>>0,xor:(u32(r,4)^key)>>>0});at+=16+n;if(out.length>MAXN)bad();
      }
    }else bad('This RPG Maker archive version is not supported.');
    return out;
  }
  function decrypt(b,key){
    let k=key>>>0;
    for(let i=0;i<b.length;i++){b[i]^=k>>>((i&3)*8)&255;if((i&3)===3)k=(Math.imul(k,7)+3)>>>0;}
    return b;
  }
  // Just enough of Python's pickle to read a Ren'Py index; nothing in it is ever executed
  function unpickle(b){
    let p=0;const stack=[],marks=[],memo=new Map();let memoN=0;
    const take=n=>{if(p+n>b.length)bad();const s=b.subarray(p,p+n);p+=n;return s;};
    const byte=()=>take(1)[0],int4=()=>u32(take(4),0),line=()=>{let e=b.indexOf(10,p);if(e<0)bad();const s=dec(b.subarray(p,e));p=e+1;return s;};
    const pop=()=>stack.splice(marks.pop());
    const long=n=>{const s=take(n);let v=0;for(let i=n-1;i>=0;i--)v=v*256+s[i];if(n&&s[n-1]&128)v-=256**n;return v;};
    for(;;){
      const op=byte();
      switch(op){
        case 0x80:byte();break; case 0x95:take(8);break;
        case 0x7d:stack.push(new Map());break; case 0x5d:stack.push([]);break; case 0x29:stack.push([]);break; case 0x28:marks.push(stack.length);break;
        case 0x71:memo.set(byte(),stack[stack.length-1]);break; case 0x72:memo.set(int4(),stack[stack.length-1]);break; case 0x94:memo.set(memoN++,stack[stack.length-1]);break;
        case 0x68:stack.push(memo.get(byte()));break; case 0x6a:stack.push(memo.get(int4()));break;
        case 0x58:stack.push(dec(take(int4())));break; case 0x8c:stack.push(dec(take(byte())));break;
        case 0x54:case 0x42:stack.push(take(int4()).slice());break; case 0x55:case 0x43:stack.push(take(byte()).slice());break;
        case 0x4a:stack.push(int4()|0);break; case 0x4b:stack.push(byte());break; case 0x4d:{const s=take(2);stack.push(s[0]|s[1]<<8);break;}
        case 0x8a:stack.push(long(byte()));break;
        case 0x4e:stack.push(null);break;
        case 0x85:stack.push(stack.splice(-1));break; case 0x86:stack.push(stack.splice(-2));break; case 0x87:stack.push(stack.splice(-3));break;
        case 0x74:stack.push(pop());break;
        case 0x61:{const v=stack.pop();stack[stack.length-1].push(v);break;}
        case 0x65:{const v=pop();stack[stack.length-1].push(...v);break;}
        case 0x73:{const v=stack.pop(),k=stack.pop();stack[stack.length-1].set(k,v);break;}
        case 0x75:{const v=pop(),m=stack[stack.length-1];for(let i=0;i<v.length;i+=2)m.set(v[i],v[i+1]);break;}
        case 0x63:{const mod=line(),name=line();if(mod!=='_codecs'||name!=='encode')bad('This Ren\'Py index holds unexpected data, so it was not opened.');stack.push('encode');break;}
        case 0x52:{const args=stack.pop(),fn=stack.pop();if(fn!=='encode')bad();stack.push(Uint8Array.from(args[0],c=>c.charCodeAt(0)));break;}
        case 0x2e:return stack.pop();
        default:bad('This Ren\'Py index uses a layout that is not supported.');
      }
    }
  }
  async function rpa(f){
    const line=dec(await read(f,0,Math.min(f.size,64)),'latin1').split('\n')[0],m=/^RPA-(3\.0|2\.0) ([0-9a-f]{16})(?: ([0-9a-f]{8}))?/.exec(line);
    if(!m)bad('Only Ren\'Py RPA 2.0 and 3.0 archives are supported.');
    const off=parseInt(m[2],16),key=m[1]==='3.0'?parseInt(m[3],16):0;
    let index;try{index=new Uint8Array(await new Response(f.slice(off).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer());}catch(e){bad();}
    const map=unpickle(index),out=[];if(!(map instanceof Map))bad();
    // XOR on values that can exceed 32 bits
    const x=v=>{if(!key)return v;const hi=Math.floor(v/4294967296);return hi*4294967296+((v>>>0^key)>>>0);};
    for(const [name,chunks] of map){
      if(chunks.length!==1)bad('This archive splits files into several pieces, which is not supported.');
      const [o,len,pre]=chunks[0];
      const head=typeof pre==='string'?Uint8Array.from(pre,c=>c.charCodeAt(0)):pre||new Uint8Array(0);
      out.push({name:typeof name==='string'?name:dec(name),at:x(o),size:x(len)-head.length,head});if(out.length>MAXN)bad();
    }
    return out;
  }
  async function bsa(f){
    const h=await read(f,0,36);
    if(u32(h,0)===0x100){ // Morrowind
      const hashAt=u32(h,4),n=count(u32(h,8)),t=await read(f,12,hashAt),data=12+hashAt+n*8,out=[];
      for(let i=0;i<n;i++)out.push({size:u32(t,i*8),at:data+u32(t,i*8+4),name:cstr(t,n*12+u32(t,n*8+i*4))});
      return out;
    }
    if(tag(h.subarray(0,4))!=='BSA\0')bad('This is not a Bethesda .bsa archive.');
    const version=u32(h,4),flags=u32(h,12),folders=count(u32(h,16)),files=count(u32(h,20)),namesLen=u32(h,28);
    if(version<103||version>105)bad('This .bsa version is not supported.');
    if((flags&3)!==3)bad('This .bsa was packed without file names, so its contents cannot be rebuilt.');
    if(flags&0x40)bad('Xbox 360 .bsa archives are not supported.');
    const rec=version===105?24:16,ft=await read(f,36,folders*rec);
    const blockLen=Math.min(f.size-36-folders*rec,folders*256+files*16+namesLen+folders);
    const t=await read(f,36+folders*rec,blockLen),out=[];let p=0;
    for(let i=0;i<folders;i++){
      const n=u32(ft,i*rec+8);if(p>=t.length)bad();
      const len=t[p];const dir=cstr(t,p+1,len);p+=1+len;
      for(let k=0;k<n;k++,p+=16){
        if(p+16>t.length||out.length>=files)bad();
        const raw=u32(t,p+8),packed=Boolean(flags&4)!==Boolean(raw&0x40000000);
        out.push({dir,at:u32(t,p+12),size:raw&0x3fffffff,packed,version,named:version>103&&Boolean(flags&0x100)});
      }
    }
    for(const e of out){
      if(p>=t.length)bad();let q=p;while(q<t.length&&t[q])q++;
      e.name=e.dir+'\\'+dec(t.subarray(p,q),'windows-1252');p=q+1;
    }
    return out;
  }
  async function vpp(f){
    const h=await read(f,0,16);if(u32(h,0)!==0x51890ACE||u32(h,4)!==1)bad('Only Red Faction style (version 1) .vpp archives are supported.');
    const n=count(u32(h,8)),t=await read(f,2048,n*64),out=[];let at=2048+Math.ceil(n*64/2048)*2048;
    for(let i=0;i<n;i++){const size=u32(t,i*64+60);out.push({name:cstr(t,i*64,60),at,size});at+=Math.ceil(size/2048)*2048;}
    return out;
  }
  async function rff(f){
    const h=await read(f,0,16);if(tag(h.subarray(0,4))!=='RFF\x1a')bad('This is not a Blood .rff archive.');
    if(h[5]!==2)bad('This .rff version is encrypted in a way that is not supported yet (only version 2.0 opens here).');
    const dir=u32(h,8),n=count(u32(h,12)),t=await read(f,dir,n*48),out=[];
    for(let i=0;i<n;i++){
      const o=i*48,flags=t[o+32],ext=cstr(t,o+33,3),name=cstr(t,o+36,8);
      if(flags&0x10)bad('This .rff has encrypted files, which are not supported.');
      out.push({name:ext?name+'.'+ext:name,at:u32(t,o+16),size:u32(t,o+20)});
    }
    return out;
  }
  // LZ4 frame, decoded into one buffer so linked blocks can reach back
  function lz4Frame(src,size){
    if(u32(src,0)!==0x184D2204)bad();
    const flg=src[4];let p=7+(flg&8?8:0)+(flg&1?4:0),o=0;const out=new Uint8Array(size);
    for(;;){
      if(p+4>src.length)bad();const v=u32(src,p);p+=4;if(!v)break;
      const n=v&0x7fffffff;if(p+n>src.length)bad();
      if(v>>>31){if(o+n>size)bad();out.set(src.subarray(p,p+n),o);o+=n;p+=n;}
      else{
        const end=p+n,more=x=>{if(x===15){let b;do{b=src[p++];x+=b;}while(b===255);}return x;};
        while(p<end){
          const t=src[p++],lit=more(t>>4);if(p+lit>end||o+lit>size)bad();
          out.set(src.subarray(p,p+lit),o);p+=lit;o+=lit;if(p>=end)break;
          const off=src[p]|src[p+1]<<8;p+=2;const len=more(t&15)+4;
          if(!off||off>o||o+len>size)bad();
          for(let k=0;k<len;k++,o++)out[o]=out[o-off];
        }
      }
      if(flg&16)p+=4;
    }
    if(o!==size)bad();return out;
  }
  async function bsaData(blob,e){
    let b=new Uint8Array(await blob.arrayBuffer());
    if(e.named)b=b.subarray(1+b[0]);
    if(!e.packed)return b;
    if(b.length<4)bad();const size=u32(b,0);if(size>512<<20)bad();
    if(e.version===105)return lz4Frame(b.subarray(4),size);
    let out;try{out=new Uint8Array(await new Response(new Blob([b.subarray(4)]).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer());}catch(x){bad();}
    if(out.length!==size)bad();return out;
  }
  async function sin(f){
    const h=await read(f,0,12);if(tag(h.subarray(0,4))!=='SPAK')bad('This is not a SiN .sin archive.');
    const len=u32(h,8),n=count(len/128|0),t=await read(f,u32(h,4),n*128),out=[];
    for(let i=0;i<n;i++)out.push({name:cstr(t,i*128,120),at:u32(t,i*128+120),size:u32(t,i*128+124)});
    return out;
  }
  const KIND={sin,bsa,vpp,rff,grp,hog,pod,gob,lab,big,viv:big,lbr,pbo,asar,pck,rgssad:rgss,rgss2a:rgss,rgss3a:rgss,rpa};
  window.ConvertGameArc=async(file,ext,progress)=>{
    const list=await KIND[ext](file);
    if(!list.length)bad('No files were found in this archive.');
    let total=0;
    for(const e of list){
      if(!(e.size>=0)||!(e.at>=0)||e.at+e.size>file.size)bad();
      total+=e.size;if(total>MAX)bad('The unpacked files are larger than 900 MB, too big to zip in a browser tab.');
    }
    const zip=new window.JSZip(),used=new Set();
    for(let i=0;i<list.length;i++){
      const e=list[i];
      let name=String(e.name).replace(/\\/g,'/').split('/').filter(s=>s&&s!=='.'&&s!=='..').join('/').replace(/[\u0000-\u001f:*?"<>|]/g,'_')||'file_'+(i+1);
      for(let k=2,base=name;used.has(name.toLowerCase());k++)name=base.replace(/(\.[^./]*)?$/,m=>'_'+k+m);
      used.add(name.toLowerCase());
      let data=file.slice(e.at,e.at+e.size);
      if(e.version){data=await bsaData(data,e);total+=data.length-e.size;if(total>MAX)bad('The unpacked files are larger than 900 MB, too big to zip in a browser tab.');}
      else if(e.xor!==undefined)data=decrypt(new Uint8Array(await data.arrayBuffer()),e.xor);
      else if(e.head&&e.head.length)data=new Blob([e.head,data]);
      zip.file(name,data);
      if(progress&&!(i%500))progress('Reading files '+Math.round(i/list.length*100)+'%');
    }
    return zip.generateAsync({type:'blob',compression:'DEFLATE',compressionOptions:{level:4}});
  };
})();
