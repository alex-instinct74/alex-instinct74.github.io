// Minecraft NBT and schematic files (.nbt .schem .schematic .litematic .mcstructure), read on this device
(function(){
  const LIMIT=50*1024*1024,VALUES=5000000,BLOCKS=30000000;
  const bad=()=>{throw Error('This is not a readable Minecraft NBT file.');};
  const safe=b=>b>9007199254740991n||b<-9007199254740991n?b.toString():Number(b);
  // Java writes "modified UTF-8": nulls as C0 80 and astral characters as two 3-byte surrogates
  const text=b=>{if(!b.some(x=>x===0xc0||x===0xed))return new TextDecoder().decode(b);let s='';
    for(let i=0;i<b.length;){const x=b[i++];if(x<128)s+=String.fromCharCode(x);else if(x<224)s+=String.fromCharCode((x&31)<<6|b[i++]&63);else if(x<240)s+=String.fromCharCode((x&15)<<12|(b[i++]&63)<<6|b[i++]&63);else{s+=new TextDecoder().decode(b.subarray(i-1,i+3));i+=3;}}return s;};
  function parse(b,le){
    const v=new DataView(b.buffer,b.byteOffset,b.byteLength);let p=0,left=VALUES;
    const need=n=>{if(n<0||p+n>b.length)bad();const at=p;p+=n;return at;};
    const string=()=>{const n=v.getUint16(need(2),le);const at=need(n);return text(b.subarray(at,at+n));};
    const read={1:()=>v.getInt8(need(1)),2:()=>v.getInt16(need(2),le),3:()=>v.getInt32(need(4),le),4:()=>safe(v.getBigInt64(need(8),le)),5:()=>v.getFloat32(need(4),le),6:()=>v.getFloat64(need(8),le),8:string};
    function value(type,depth){
      if(depth>128)bad();if(--left<0)throw Error('This file holds too many values to convert here.');
      if(read[type])return read[type]();
      if(type===7||type===11||type===12){const n=v.getInt32(need(4),le),item={7:1,11:3,12:4}[type],w={7:1,11:4,12:8}[type];if(n<0||p+n*w>b.length)bad();if((left-=n)<0)throw Error('This file holds too many values to convert here.');return Array.from({length:n},read[item]);}
      if(type===9){const item=v.getUint8(need(1)),n=v.getInt32(need(4),le);if(n>b.length||(n>0&&!(item>=1&&item<=12)))bad();return Array.from({length:Math.max(n,0)},()=>value(item,depth+1));}
      if(type===10){const o=Object.create(null);for(;;){const t=v.getUint8(need(1));if(!t)return o;if(t>12)bad();const k=string();o[k]=value(t,depth+1);}}
      bad();
    }
    const type=v.getUint8(need(1));if(type!==10&&type!==9)bad();
    const name=string(),root=value(type,0);if(p!==b.length)bad();
    return {name,root};
  }
  async function open(file,ext){
    if(file.size>LIMIT)throw Error('These files are limited to 50 MB.');
    let u8=new Uint8Array(await file.arrayBuffer());
    const packed=u8[0]===31&&u8[1]===139?'gzip':u8[0]===120&&[1,94,156,218].includes(u8[1])?'deflate':null;
    if(packed){
      const parts=[];let size=0;
      try{const r=new Blob([u8]).stream().pipeThrough(new DecompressionStream(packed)).getReader();
        for(;;){const {done,value}=await r.read();if(done)break;if((size+=value.length)>4*LIMIT){r.cancel();break;}parts.push(value);}}
      catch{throw Error('This file is damaged or cut off.');}
      if(size>4*LIMIT)throw Error('This file is too large to convert here.');
      u8=new Uint8Array(await new Blob(parts).arrayBuffer());
    }
    // Java Edition is big-endian, Bedrock Edition little-endian (sometimes after an 8-byte header)
    const tries=ext==='mcstructure'?[[u8,true]]:ext==='nbt'?[[u8,false],[u8,true]]:[[u8,false]];
    if(ext==='nbt'&&u8.length>8&&new DataView(u8.buffer,u8.byteOffset).getUint32(4,true)===u8.length-8)tries.push([u8.subarray(8),true]);
    let error;for(const [bytes,le] of tries){try{return parse(bytes,le);}catch(e){error=e;}}
    throw error instanceof RangeError?Error('This is not a readable Minecraft NBT file.'):error;
  }
  const state=(name,props)=>{const k=props?Object.keys(props).sort():[];return k.length?name+'['+k.map(x=>x+'='+props[x]).join(',')+']':name;};
  function count(root,ext){
    const totals=new Map(),add=(k,n=1)=>totals.set(k,(totals.get(k)||0)+n);
    const volume=(...d)=>{const n=d.reduce((a,x)=>a*Math.abs(x),1);if(!Number.isInteger(n))bad();if(n>BLOCKS)throw Error('This structure has more than 30 million blocks.');return n;};
    const damaged=()=>{throw Error('The block data in this file is incomplete.');};
    if(ext==='litematic'){
      for(const r of Object.values(root.Regions||bad())){
        const n=volume(r.Size.x,r.Size.y,r.Size.z),pal=r.BlockStatePalette,data=r.BlockStates;
        const bits=Math.max(2,32-Math.clz32(pal.length-1)),mask=(1<<bits)-1;
        if(data.length<Math.ceil(n*bits/64))damaged();
        // longs that passed 2^53 arrive as strings, so split every one into 32-bit halves
        const words=new Uint32Array(data.length*2);data.forEach((x,i)=>{const u=BigInt.asUintN(64,BigInt(x));words[2*i]=Number(u&0xffffffffn);words[2*i+1]=Number(u>>32n);});
        const seen=new Array(pal.length).fill(0);
        for(let i=0;i<n;i++){const at=i*bits,w=Math.floor(at/32),s=at%32;let x=words[w]>>>s;if(s+bits>32)x|=words[w+1]<<(32-s);x&=mask;if(x>=pal.length)damaged();seen[x]++;}
        pal.forEach((e,i)=>{if(seen[i])add(state(e.Name,e.Properties),seen[i]);});
      }
      return totals;
    }
    if(ext==='mcstructure'){
      const pal=root.structure?.palette?.default?.block_palette,layers=root.structure?.block_indices;if(!pal||!layers)bad();
      for(const layer of layers)for(const i of layer)if(i>=0){const e=pal[i];if(!e)damaged();add(state(e.name,e.states));}
      return totals;
    }
    let s=root.Schematic||root;
    if(s.Width!==undefined){
      const n=volume(s.Width&65535,s.Height&65535,s.Length&65535);
      const palette=s.Blocks&&s.Blocks.Palette||s.Palette,data=s.Blocks&&s.Blocks.Data||s.BlockData;
      if(palette&&data){ // Sponge .schem: palette ids stored as varints
        const names=[];for(const [k,i] of Object.entries(palette))names[i]=k;
        let p=0;for(let b=0;b<n;b++){let x=0,shift=0,byte;do{if(p>=data.length||shift>28)damaged();byte=data[p++]&255;x|=(byte&127)<<shift;shift+=7;}while(byte&128);if(names[x]===undefined)damaged();add(names[x]);}
        if(p!==data.length)damaged();
        return totals;
      }
      if(Array.isArray(s.Blocks)&&Array.isArray(s.Data)){ // old MCEdit .schematic: numeric block ids
        if(s.Blocks.length!==n||s.Data.length!==n)damaged();
        const extra=s.AddBlocks;
        for(let i=0;i<n;i++){const hi=extra?((extra[i>>1]&255)>>(i&1?4:0))&15:0;add('id '+((s.Blocks[i]&255)+hi*256)+':'+(s.Data[i]&15));}
        return totals;
      }
      bad();
    }
    const pal=root.palette||root.palettes?.[0];
    if(pal&&Array.isArray(root.blocks)){for(const x of root.blocks){const e=pal[x.state];if(!e)damaged();add(state(e.Name,e.Properties));}return totals;}
    throw Error('This NBT file has no block list. Choose JSON to see everything in it.');
  }
  window.ConvertMinecraft=async function(file,ext,target){
    const {root}=await open(file,ext);
    if(target==='json')return new Blob([JSON.stringify(root,(k,v)=>typeof v==='number'&&!isFinite(v)?String(v):v)+'\n'],{type:'application/json'});
    let totals;try{totals=count(root,ext);}catch(e){if(e instanceof TypeError)bad();throw e;}
    const q=v=>/[",\r\n]/.test(v)?'"'+v.replace(/"/g,'""')+'"':/^[=+\-@\t]/.test(v)?"'"+v:v;
    const rows=[...totals].sort((a,b)=>b[1]-a[1]||(a[0]<b[0]?-1:1));
    return new Blob(['block,count\r\n'+rows.map(([k,n])=>q(k)+','+n).join('\r\n')+'\r\n'],{type:'text/csv'});
  };
})();
