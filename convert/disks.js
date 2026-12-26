// Vintage disk images (Commodore .d64/.d71/.d81, Amiga .adf/.adz, FAT floppies .ima/.st/.msa) to a ZIP of their files or a CSV listing
(function(){
  const bad=m=>{throw Error(m||'This disk image is damaged.');};
  const clean=s=>s.replace(/[\u0000-\u001f\u007f\/\\:*?"<>|]/g,'_').replace(/^\.+$/,'_').trim()||'unnamed';
  // Names in a Commodore directory are PETSCII
  const petscii=b=>Array.from(b,c=>c>=0xC1&&c<=0xDA?String.fromCharCode(c-128):c>=32&&c<=93?String.fromCharCode(c):'_').join('');
  function commodore(b,ext){
    const is81=ext==='d81';
    const per=t=>{if(is81)return 40;const s=ext==='d71'&&t>35?t-35:t;return s<18?21:s<25?19:s<31?18:17;};
    const sizes={d64:[174848,175531,196608,197376],d71:[349696,351062],d81:[819200,822400]};
    // some images carry a few stray bytes after the last sector
    if(!sizes[ext].some(n=>b.length>=n&&b.length<n+1024))bad('This is not a standard-size .'+ext+' disk image.');
    const tracks=is81?80:ext==='d71'?70:b.length>=196608?40:35,start=[0,0];
    for(let t=1;t<=tracks;t++)start[t+1]=start[t]+per(t);
    const sector=(t,s)=>{if(t<1||t>tracks||s>=per(t))bad();const o=(start[t]+s)*256;return b.subarray(o,o+256);};
    function chain(t,s){
      const parts=[],seen=new Set();
      while(t){
        const k=t*256+s;if(seen.has(k))bad('A file on this disk loops back on itself.');seen.add(k);
        const d=sector(t,s);
        parts.push(d[0]?d.subarray(2):d.subarray(2,Math.max(2,d[1]+1)));t=d[0];s=d[1];
      }
      return parts;
    }
    const files=[],seen=new Set();let t=is81?40:18,s=is81?3:1,skipped=0;
    while(t){
      const k=t*256+s;if(seen.has(k))break;seen.add(k);
      const d=sector(t,s);
      for(let e=0;e<8;e++){
        const x=d.subarray(e*32,e*32+32),type=x[2]&7;
        if(!x[2]||!x[3])continue;
        let name=x.subarray(5,21),end=name.indexOf(0xA0);if(end>=0)name=name.subarray(0,end);
        const kind=['del','seq','prg','usr','rel','cbm'][type]||'bin';
        if(kind==='del'){continue;}
        try{
          if(kind==='cbm')bad();
          const parts=chain(x[3],x[4]);
          files.push({path:clean(petscii(name))+'.'+kind,kind,data:join(parts)});
        }catch(_){skipped++;}
      }
      t=d[0];s=d[1];
    }
    if(!files.length)bad(skipped?'The files on this disk are damaged or use custom loaders.':'No files were found in this disk directory.');
    return {files,skipped};
  }
  function join(parts){
    const out=new Uint8Array(parts.reduce((n,p)=>n+p.length,0));let o=0;
    for(const p of parts){out.set(p,o);o+=p.length;}
    return out;
  }
  function amiga(b){
    if((b.length!==901120&&b.length!==1802240)||b[0]!==68||b[1]!==79||b[2]!==83||b[3]>7)
      bad('This is not an AmigaDOS floppy image. Games with custom disk formats cannot be listed.');
    const d=new DataView(b.buffer,b.byteOffset,b.byteLength),count=b.length/512,ffs=b[3]&1;
    const long=(blk,o)=>d.getInt32(blk*512+o),ref=(blk,o)=>{const n=d.getUint32(blk*512+o);if(n>=count)bad();return n;};
    const latin=new TextDecoder('latin1');
    const root=count/2;
    if(long(root,0)!==2||long(root,508)!==1)bad('The root directory of this Amiga disk is missing.');
    const files=[],seen=new Set();let skipped=0,total=0;
    function content(header){
      const size=d.getUint32(header*512+324);if(size>b.length)bad();
      const out=new Uint8Array(size),used=new Set();let o=0,blk=header;
      while(o<size){
        if(used.has(blk))bad();used.add(blk);
        for(let i=71;i>=0&&o<size;i--){
          const n=ref(blk,24+i*4);if(!n)bad();
          const at=n*512,len=Math.min(size-o,ffs?512:Math.min(488,d.getUint32(at+12)));
          if(!len)bad();
          out.set(b.subarray(at+(ffs?0:24),at+(ffs?0:24)+len),o);o+=len;
        }
        if(o<size){blk=ref(blk,504);if(!blk)bad();}
      }
      return out;
    }
    function walk(dir,path,depth){
      if(depth>32)bad('Folders on this disk are nested too deeply.');
      for(let h=0;h<72;h++){
        let blk=ref(dir,24+h*4);
        while(blk){
          if(seen.has(blk))break;seen.add(blk);
          if(long(blk,0)!==2){skipped++;break;}
          const type=long(blk,508),len=Math.min(30,b[blk*512+432]);
          const name=path+clean(latin.decode(b.subarray(blk*512+433,blk*512+433+len)));
          if(type===2)walk(blk,name+'/',depth+1);
          else if(type===-3){
            try{const data=content(blk);total+=data.length;if(total>b.length*2)bad();files.push({path:name,kind:'file',data});}catch(_){skipped++;}
          }else skipped++; // links
          blk=ref(blk,496);
        }
      }
    }
    walk(root,'',0);
    if(!files.length)bad('No files were found on this Amiga disk.');
    return {files,skipped};
  }
  // Atari ST .msa: track-by-track run-length compression of a sector image
  function msa(b){
    const d=new DataView(b.buffer,b.byteOffset,b.byteLength);
    if(b.length<10||d.getUint16(0)!==0x0E0F)bad('This is not an Atari ST .msa disk image.');
    const spt=d.getUint16(2),sides=d.getUint16(4)+1,first=d.getUint16(6),last=d.getUint16(8),size=spt*512;
    if(!spt||spt>40||sides>2||first||last>90)bad(first?'This .msa holds only part of a disk.':null);
    const out=new Uint8Array((last+1)*sides*size);let p=10;
    for(let t=0;t<(last+1)*sides;t++){
      if(p+2>b.length)bad('This .msa disk image is cut short.');
      const len=d.getUint16(p),end=p+2+len;p+=2;
      if(len>size||end>b.length)bad();
      if(len===size){out.set(b.subarray(p,end),t*size);p=end;continue;}
      let o=t*size;const stop=o+size;
      while(p<end){
        const c=b[p++];
        if(c!==0xE5){if(o>=stop)bad();out[o++]=c;continue;}
        if(p+3>end)bad();
        const v=b[p],n=d.getUint16(p+1);p+=3;
        if(o+n>stop)bad();out.fill(v,o,o+n);o+=n;
      }
      if(o!==stop)bad();
    }
    return out;
  }
  // FAT12/FAT16 floppies (PC .ima, Atari ST .st and .msa). Atari disks often have no PC boot signature.
  function fat(b){
    const not=()=>bad('No FAT file system was found on this disk. Self-booting game disks cannot be listed.');
    if(b.length<2048)not();
    const d=new DataView(b.buffer,b.byteOffset,b.byteLength),u16=o=>d.getUint16(o,true);
    const bps=u16(11),spc=b[13],reserved=u16(14),fats=b[16],entries=u16(17),total=u16(19)||d.getUint32(32,true),perFat=u16(22);
    if(![512,1024].includes(bps)||!spc||spc&(spc-1)||!reserved||fats<1||fats>2||!entries||entries>4096||!perFat||!total)not();
    const fatAt=reserved*bps,rootAt=fatAt+fats*perFat*bps,dataAt=rootAt+Math.ceil(entries*32/bps)*bps,csize=spc*bps;
    const clusters=Math.floor((total*bps-dataAt)/csize);
    if(dataAt>=b.length||clusters<1||clusters>65524)not();
    const wide=clusters>=4085;
    const next=c=>{
      if(wide)return u16(fatAt+c*2);
      const v=u16(fatAt+c+(c>>1));return c&1?v>>4:v&0xFFF;
    };
    const eof=wide?0xFFF8:0xFF8;
    function chain(c,size){
      const parts=[],seen=new Set();let got=0;
      while(c>=2&&c<eof&&got<size){
        if(seen.has(c)||c>=clusters+2)bad();seen.add(c);
        const at=dataAt+(c-2)*csize;if(at>=b.length)bad();
        parts.push(b.subarray(at,at+csize));got+=csize;c=next(c);
      }
      const all=join(parts);
      if(size!==Infinity&&all.length<size)bad();
      return size===Infinity?all:all.subarray(0,size);
    }
    const oem=new TextDecoder('ibm866'); // bytes below 128 match the DOS code page
    const accents='ÇüéâäàåçêëèïîìÄÅÉæÆôöòûùÿÖÜ¢£¥₧ƒáíóúñÑªº¿';
    const text=a=>Array.from(a,c=>c<128?oem.decode(Uint8Array.of(c)):accents[c-128]||'_').join('');
    const files=[],seenDirs=new Set();let skipped=0,sum=0;
    function walk(dir,path,depth){
      if(depth>32)bad('Folders on this disk are nested too deeply.');
      let long=[];
      for(let o=0;o+32<=dir.length;o+=32){
        const e=dir.subarray(o,o+32),attr=e[11];
        if(!e[0])break;
        if(e[0]===0xE5){long=[];continue;}
        if(attr===0x0F){ // Windows long file name piece
          if(e[0]&0x40)long=[];
          let part='';for(const i of [1,3,5,7,9,14,16,18,20,22,24,28,30]){const c=e[i]|e[i+1]<<8;if(!c||c===0xFFFF)break;part+=String.fromCharCode(c);}
          long.unshift(part);continue;
        }
        if(attr&8){long=[];continue;}
        let base=text(e.subarray(0,8)).replace(/ +$/,''),ext=text(e.subarray(8,11)).replace(/ +$/,'');
        if(e[0]===5)base='_'+base.slice(1);
        if(e[12]&8)base=base.toLowerCase();if(e[12]&16)ext=ext.toLowerCase();
        const name=clean(long.join('')||(ext?base+'.'+ext:base));long=[];
        if(base==='.'||base==='..')continue;
        const start=e[26]|e[27]<<8,size=(e[28]|e[29]<<8|e[30]<<16|e[31]<<24)>>>0;
        try{
          if(attr&16){
            if(seenDirs.has(start))continue;seenDirs.add(start);
            walk(chain(start,Infinity),path+name+'/',depth+1);
          }else{
            if(size>b.length)bad();
            const data=chain(start,size);sum+=data.length;if(sum>b.length*2)bad();
            files.push({path:path+name,kind:'file',data});
          }
        }catch(_){skipped++;}
      }
    }
    walk(b.subarray(rootAt,rootAt+entries*32),'',0);
    if(!files.length&&skipped)bad('The directory on this disk points outside the image, so its files cannot be read.');
    if(!files.length)not();
    return {files,skipped};
  }
  // Commodore 64 tape archive (.t64): each entry becomes a .prg with its load address
  function tape(b){
    if(b.length<96||String.fromCharCode(b[0],b[1],b[2])!=='C64')bad('This is not a .t64 tape archive.');
    const d=new DataView(b.buffer,b.byteOffset,b.byteLength),slots=d.getUint16(34,true)||1,list=[];
    // The slot count is often wrong: the directory really ends where the first file's data begins
    let first=b.length,skipped=0;
    for(let i=0;i<slots&&64+i*32+32<=Math.min(first,b.length);i++){
      const e=64+i*32;if(!b[e])continue;
      if(b[e]!==1){skipped++;continue;}
      const begin=d.getUint32(e+8,true);if(begin>=96&&begin<first)first=begin;
      const start=d.getUint16(e+2,true),stop=d.getUint16(e+4,true),at=d.getUint32(e+8,true);
      let name=b.subarray(e+16,e+32),n=name.length;while(n&&(name[n-1]===32||name[n-1]===0xA0||!name[n-1]))n--;
      list.push({start,size:stop-start,at,name:petscii(name.subarray(0,n))});
    }
    // Many archives record a wrong end address, so the next entry's position bounds each file
    const places=list.map(f=>f.at).sort((a,c)=>a-c),files=[];
    for(const f of list){
      const limit=places.find(p=>p>f.at)??b.length;
      let size=Math.min(f.size,limit-f.at,b.length-f.at);
      if(list.length===1)size=b.length-f.at;
      if(f.at<first||size<=0){skipped++;continue;}
      const data=new Uint8Array(size+2);data[0]=f.start&255;data[1]=f.start>>8;data.set(b.subarray(f.at,f.at+size),2);
      files.push({path:clean(f.name.replace(/\.prg$/i,''))+'.prg',kind:'prg',data});
    }
    if(!files.length)bad('No files were found in this tape archive.');
    return {files,skipped};
  }
  // Atari 8-bit disks (.atr, headerless .xfd) with an Atari DOS 2, DOS 2.5 or MyDOS directory
  function atari(b,ext){
    const not=()=>bad('No Atari DOS directory was found. Self-booting game disks cannot be listed.');
    let head=0,size;
    if(ext==='atr'){
      if(b.length<16||b[0]!==0x96||b[1]!==0x02)bad('This is not an .atr Atari disk image.');
      head=16;size=b[4]|b[5]<<8;
    }else size=b.length===183936?256:128;
    if(size!==128&&size!==256)bad('This Atari disk uses a sector size that is not supported.');
    // double density images normally store the three boot sectors at 128 bytes
    const short=size===256&&(b.length-head)%256===128;
    const at=n=>head+(size===128?(n-1)*128:short?(n<=3?(n-1)*128:384+(n-4)*256):(n-1)*256);
    const sector=n=>{const o=at(n),len=short&&n<=3?128:size;if(n<1||o+len>b.length)bad();return b.subarray(o,o+len);};
    const files=[],dirs=new Set();let skipped=0,total=0;
    function chain(start,count,number,wide){
      const parts=[],seen=new Set();let n=start;
      while(n){
        if(seen.has(n)||seen.size>=count)bad();seen.add(n);
        const s=sector(n),len=s.length;
        if(!wide&&s[len-3]>>2!==number)bad();
        const used=s[len-1];if(used>len-3)bad();
        parts.push(s.subarray(0,used));
        n=wide?s[len-3]<<8|s[len-2]:(s[len-3]&3)<<8|s[len-2];
      }
      return join(parts);
    }
    function walk(first,path,depth){
      if(depth>16||dirs.has(first))return;dirs.add(first);
      for(let i=0;i<64;i++){
        const e=sector(first+(i>>3)).subarray((i&7)*16,(i&7)*16+16),flag=e[0];
        if(!flag)break;
        if(flag&0x80)continue;
        const count=e[1]|e[2]<<8,start=e[3]|e[4]<<8;
        const word=a=>String.fromCharCode(...a.map(c=>c&127)).replace(/[^ -~]/g,'_').replace(/ +$/,''); // bit 7 is inverse video
        if(!start&&flag!==0x10)continue; // menu decoration with no data
        const base=word(e.subarray(5,13)),x=word(e.subarray(13,16)),name=clean(x?base+'.'+x:base);
        if(flag===0x10){try{walk(start,path+name+'/',depth+1);}catch(_){skipped++;}continue;}
        if(!(flag&0x43))continue;
        if(flag&1&&!(flag&0x40)){skipped++;continue;} // never closed
        try{
          const data=chain(start,count,i,!!(flag&4));total+=data.length;if(total>b.length*2)bad();
          files.push({path:path+name,kind:'file',data});
        }catch(_){skipped++;}
      }
    }
    try{walk(361,'',0);}catch(_){not();}
    if(!files.length)not();
    return {files,skipped};
  }
  // Apple II disks (.do, .dsk, .2mg) holding DOS 3.3 or ProDOS
  function apple(b,ext){
    const not=()=>bad('No Apple DOS 3.3 or ProDOS directory was found. Pascal, CP/M and self-booting game disks cannot be listed.');
    let proOrder=false;
    if(ext==='2mg'){
      if(b.length<64||String.fromCharCode(b[0],b[1],b[2],b[3])!=='2IMG')bad('This is not a .2mg disk image.');
      const d=new DataView(b.buffer,b.byteOffset),format=d.getUint32(12,true),at=d.getUint32(24,true);
      let len=d.getUint32(28,true)||d.getUint32(20,true)*512;
      if(format>1)bad('This .2mg holds raw nibble data, which is not supported.');
      if(at<64||at>=b.length)bad();
      b=b.subarray(at,len?Math.min(b.length,at+len):b.length);proOrder=format===1;
    }
    const floppy=b.length===143360;
    if(!floppy&&(b.length%512||b.length<2048||b.length>33554432))not();
    // The two common sector orders of a 5.25" image
    const skew=[0,14,13,12,11,10,9,8,7,6,5,4,3,2,1,15];
    const block=(n,po)=>{
      if(n*512+512>b.length)bad();
      if(po||!floppy)return b.subarray(n*512,n*512+512);
      const t=(n>>3)*4096,pair=[[0,14],[13,12],[11,10],[9,8],[7,6],[5,4],[3,2],[1,15]][n&7];
      return join(pair.map(x=>b.subarray(t+x*256,t+x*256+256)));
    };
    const files=[];let skipped=0,total=0;
    const add=(path,data)=>{total+=data.length;if(total>b.length*2+1048576)bad();files.push({path,kind:'file',data});};
    for(const po of floppy?[proOrder,!proOrder]:[true]){
      const root=block(2,po);
      if(root[0]|root[1]||root[4]>>4!==15||root[35]!==39||root[36]!==13)continue;
      const seenDirs=new Set();
      const pointers=(index,i)=>index[i]|index[i+256]<<8;
      function content(type,key,size){
        const out=new Uint8Array(size),blocks=Math.ceil(size/512);
        if(type===1){if(size>512)bad();out.set(block(key,po).subarray(0,size));return out;}
        const master=type===3?block(key,po):null;let index=type===2?block(key,po):null;
        for(let i=0;i<blocks;i++){
          if(type===3&&!(i&255)){const p=pointers(master,i>>8);index=p?block(p,po):null;}
          const p=index?pointers(index,i&255):0;
          if(p)out.set(block(p,po).subarray(0,Math.min(512,size-i*512)),i*512);
        }
        return out;
      }
      function walk(key,path,depth){
        if(depth>16||seenDirs.has(key))return;
        let n=key,first=true;
        while(n){
          if(seenDirs.has(n))break;seenDirs.add(n);
          const d=block(n,po);
          for(let i=first?1:0;i<13;i++){
            const e=d.subarray(4+i*39,43+i*39),type=e[0]>>4,len=e[0]&15;
            if(!type||!len)continue;
            const name=clean(String.fromCharCode(...e.subarray(1,1+len)));
            const ptr=e[17]|e[18]<<8,size=e[21]|e[22]<<8|e[23]<<16;
            try{
              if(type===13)walk(ptr,path+name+'/',depth+1);
              else if(type<=3){
                if(size>33554432)bad();
                const ext={4:'.txt',6:'.bin',252:'.bas',255:'.sys'}[e[16]]||'';
                add(path+name+(name.toLowerCase().endsWith(ext)?'':ext),content(type,ptr,size));
              }else skipped++; // forked GS/OS files
            }catch(_){skipped++;}
          }
          first=false;n=d[2]|d[3]<<8;
        }
      }
      walk(2,'',0);
      if(!files.length)bad('No files were found on this ProDOS disk.');
      return {files,skipped};
    }
    if(!floppy)not();
    for(const po of [proOrder,!proOrder]){
      const sector=(t,s)=>{if(t>=35||s>=16)bad();const o=t*4096+(po?skew[s]:s)*256;return b.subarray(o,o+256);};
      const vtoc=sector(17,0);
      if(vtoc[1]!==17||vtoc[2]>15||vtoc[0x27]!==122)continue;
      // only one order leads to a sensible catalog chain
      const second=sector(17,vtoc[2]);
      if(second[1]!==17||second[2]!==vtoc[2]-1)continue;
      let t=vtoc[1],s=vtoc[2];const seen=new Set();
      while(t&&!seen.has(t*16+s)){
        seen.add(t*16+s);const c=sector(t,s);
        for(let i=0;i<7;i++){
          const e=c.subarray(11+i*35,46+i*35);
          if(!e[0]||e[0]===255)continue;
          const name=clean(String.fromCharCode(...e.subarray(3,33).map(v=>v&127)).replace(/ +$/,''));
          const type=e[2]&127,kind={0:'.txt',1:'.int',2:'.bas',4:'.bin'}[type]||'.dat';
          try{
            const parts=[],lists=new Set();let lt=e[0],ls=e[1];
            while(lt&&!lists.has(lt*16+ls)){
              lists.add(lt*16+ls);const l=sector(lt,ls);
              for(let k=12;k<256;k+=2)parts.push(l[k]||l[k+1]?sector(l[k],l[k+1]):null);
              lt=l[1];ls=l[2];
            }
            while(parts.length&&!parts[parts.length-1])parts.pop();
            let data=join(parts.map(p=>p||new Uint8Array(256)));
            // Binary and BASIC files begin with their own length
            if(type===4){const n=data[2]|data[3]<<8;data=data.subarray(4,4+n);} // a stated length past the last sector keeps what is there
            else if(type===1||type===2){const n=data[0]|data[1]<<8;data=data.subarray(2,2+n);}
            else if(type===0){const z=data.indexOf(0);if(z>=0)data=data.subarray(0,z);data=data.map(v=>(v&127)===13?10:v&127);}
            add(name+kind,data);
          }catch(_){skipped++;}
        }
        t=c[1];s=c[2];
      }
      if(!files.length)bad('No files were found on this DOS 3.3 disk.');
      return {files,skipped};
    }
    not();
  }
  window.ConvertDisk=async function(file,ext,target){
    if(file.size>34*1048576)bad('This file is too large to be a floppy image.');
    let b=new Uint8Array(await file.arrayBuffer());
    if(ext==='adz'){
      if(b[0]!==0x1F||b[1]!==0x8B)bad('This is not a compressed .adz disk image.');
      const r=new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip')).getReader(),parts=[];let n=0;
      for(;;){const {done,value}=await r.read();if(done)break;n+=value.length;if(n>1802240)bad('This .adz expands past floppy size.');parts.push(value);}
      b=join(parts);
    }
    if(ext==='msa')b=msa(b);
    const {files,skipped}=ext==='do'||ext==='dsk'||ext==='2mg'?apple(b,ext):ext==='atr'||ext==='xfd'?atari(b,ext):ext==='t64'?tape(b):ext==='adf'||ext==='adz'?amiga(b):ext==='st'||ext==='msa'||ext==='ima'?fat(b):commodore(b,ext);
    const used=new Set();
    for(const f of files){
      let p=f.path,i=2;
      while(used.has(p.toLowerCase()))p=f.path.replace(/(\.[^./]*)?$/,m=>' ('+(i++)+')'+m);
      f.path=p;used.add(p.toLowerCase());
    }
    if(target==='csv'){
      const q=v=>/[",\r\n]|^[=+\-@]/.test(v)?'"'+(/^[=+\-@]/.test(v)?"'":'')+v.replace(/"/g,'""')+'"':v;
      return new Blob(['path,type,bytes\r\n',...files.map(f=>q(f.path)+','+f.kind+','+f.data.length+'\r\n')],{type:'text/csv'});
    }
    const zip=new window.JSZip();
    for(const f of files)zip.file(f.path,f.data,{createFolders:false});
    if(skipped)zip.file('_skipped.txt',skipped+' damaged or unsupported directory entries were left out.\n');
    return zip.generateAsync({type:'blob',compression:'DEFLATE'});
  };
})();
