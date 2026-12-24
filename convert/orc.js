// Apache ORC (.orc) tables to CSV or JSON, on device
(function(){
  const fail=m=>{throw Error(m);};
  const damaged='This ORC file is damaged or cut off.';
  function proto(b){
    let p=0;const out=new Map();
    const varint=()=>{let v=0n,s=0n;for(;;){if(p>=b.length||s>70n)fail(damaged);const c=b[p++];v|=BigInt(c&127)<<s;if(c<128)return v;s+=7n;}};
    while(p<b.length){
      const tag=Number(varint()),field=tag>>>3,wire=tag&7;let v;
      if(wire===0)v=Number(varint());else if(wire===2){const n=Number(varint());if(p+n>b.length)fail(damaged);v=b.subarray(p,p+n);p+=n;}else if(wire===5){p+=4;continue;}else if(wire===1){p+=8;continue;}else fail(damaged);
      if(!out.has(field))out.set(field,[]);out.get(field).push(v);
    }
    return {one:(f,d)=>out.has(f)?out.get(f)[0]:d,all:f=>out.get(f)||[],packed:f=>{const r=[];for(const v of out.get(f)||[]){if(typeof v==='number')r.push(v);else{let x=0,s=1;for(const c of v){x+=(c&127)*s;if(c<128){r.push(x);x=0;s=1;}else s*=128;}}}return r;}};
  }
  function snappy(u){
    let p=0,len=0,s=1;for(;;){const c=u[p++];len+=(c&127)*s;s*=128;if(!(c&128))break;if(p>5)fail(damaged);}
    if(len>64e6)fail(damaged);const out=new Uint8Array(len);let o=0;
    while(p<u.length){
      const t=u[p++];let n,off=0;
      if((t&3)===0){n=(t>>2)+1;if(n>60){const k=n-60;n=0;for(let i=0;i<k;i++)n+=u[p++]*2**(8*i);n++;}if(o+n>len||p+n>u.length)fail(damaged);out.set(u.subarray(p,p+n),o);p+=n;o+=n;continue;}
      if((t&3)===1){n=((t>>2)&7)+4;off=(t>>5)<<8|u[p++];}else if((t&3)===2){n=(t>>2)+1;off=u[p]|u[p+1]<<8;p+=2;}else{n=(t>>2)+1;off=(u[p]|u[p+1]<<8|u[p+2]<<16)+u[p+3]*16777216;p+=4;}
      if(!off||off>o||o+n>len)fail(damaged);for(let i=0;i<n;i++,o++)out[o]=out[o-off];
    }
    if(o!==len)fail(damaged);return out;
  }
  function lz4(u,max){
    const out=new Uint8Array(max);let p=0,o=0;
    const ext=n=>{if(n===15){let c;do{c=u[p++];if(c===undefined)fail(damaged);n+=c;}while(c===255);}return n;};
    while(p<u.length){
      const t=u[p++],lit=ext(t>>4);if(p+lit>u.length||o+lit>max)fail(damaged);out.set(u.subarray(p,p+lit),o);p+=lit;o+=lit;
      if(p>=u.length)break;
      const off=u[p]|u[p+1]<<8;p+=2;const n=ext(t&15)+4;if(!off||off>o||o+n>max)fail(damaged);for(let i=0;i<n;i++,o++)out[o]=out[o-off];
    }
    return out.slice(0,o);
  }
  let budget=0;
  async function decompress(b,kind,blockSize,zstd){
    if(!kind)return b;
    const parts=[];let p=0,n=0;
    while(p<b.length){
      if(p+3>b.length)fail(damaged);const h=b[p]|b[p+1]<<8|b[p+2]<<16,len=h>>>1;p+=3;if(p+len>b.length)fail(damaged);
      const chunk=b.subarray(p,p+len);p+=len;let u=chunk;
      if(!(h&1)){
        try{
          if(kind===1)u=new Uint8Array(await new Response(new Blob([chunk]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
          else if(kind===2)u=snappy(chunk);else if(kind===4)u=lz4(chunk,blockSize);else if(kind===5)u=zstd(chunk);
          else fail('This ORC file uses LZO compression, which is not supported.');
        }catch(e){if(/LZO/.test(e.message))throw e;fail(damaged);}
      }
      parts.push(u);n+=u.length;budget+=u.length;if(budget>600e6)fail('This table is too large to convert here.');
    }
    const out=new Uint8Array(n);let o=0;for(const u of parts){out.set(u,o);o+=u.length;}return out;
  }
  // byte and bit readers over one decompressed stream
  function reader(u){
    let p=0;
    const byte=()=>{if(p>=u.length)fail(damaged);return u[p++];};
    const uv=()=>{let v=0n,s=0n;for(;;){const c=byte();v|=BigInt(c&127)<<s;if(c<128)return v;s+=7n;if(s>130n)fail(damaged);}};
    const be=n=>{let v=0n;for(let i=0;i<n;i++)v=v<<8n|BigInt(byte());return v;};
    const bits=(count,width)=>{const out=[];let cur=0,left=0;for(let i=0;i<count;i++){let v=0n,need=width;while(need){if(!left){cur=byte();left=8;}const take=Math.min(need,left);v=v<<BigInt(take)|BigInt((cur>>(left-take))&((1<<take)-1));left-=take;need-=take;}out.push(v);}return out;};
    return {byte,uv,sv:()=>{const v=uv();return v&1n?-(v>>1n)-1n:v>>1n;},be,bits,more:()=>p<u.length,take:n=>{if(n<0||p+n>u.length)fail(damaged);const r=u.subarray(p,p+n);p+=n;return r;}};
  }
  function byteRle(u,n){
    const r=reader(u),out=new Uint8Array(n);let i=0;
    while(i<n){const h=r.byte();if(h<128){const v=r.byte();for(let k=0;k<h+3&&i<n;k++)out[i++]=v;}else for(let k=0;k<256-h&&i<n;k++)out[i++]=r.byte();}
    return out;
  }
  const bools=(u,n)=>{const b=byteRle(u,Math.ceil(n/8)),out=new Array(n);for(let i=0;i<n;i++)out[i]=!!(b[i>>3]&(128>>(i&7)));return out;};
  const width=c=>c<=23?c+1:[26,28,30,32,40,48,56,64][c-24];
  const closest=n=>n<=1?1:n<=24?n:n<=26?26:n<=28?28:n<=30?30:n<=32?32:n<=40?40:n<=48?48:n<=56?56:64;
  const zig=v=>v&1n?-(v>>1n)-1n:v>>1n;
  function intRle(u,n,signed,v2){
    const r=reader(u),out=[];
    while(out.length<n){
      const h=r.byte();
      if(!v2){
        if(h<128){const delta=BigInt(r.byte()<<24>>24),base=signed?r.sv():r.uv();for(let k=0;k<h+3;k++)out.push(base+delta*BigInt(k));}
        else for(let k=0;k<256-h;k++)out.push(signed?r.sv():r.uv());
        continue;
      }
      const mode=h>>6;
      if(mode===0){let v=r.be(((h>>3)&7)+1);if(signed)v=zig(v);for(let k=0;k<(h&7)+3;k++)out.push(v);continue;}
      const len=((h&1)<<8|r.byte())+1,code=(h>>1)&31;
      if(mode===1){for(const v of r.bits(len,width(code)))out.push(signed?zig(v):v);}
      else if(mode===2){
        const w=width(code),third=r.byte(),fourth=r.byte(),baseBytes=(third>>5)+1,patchWidth=width(third&31),gapWidth=(fourth>>5)+1,patches=fourth&31;
        let base=r.be(baseBytes);const sign=1n<<BigInt(baseBytes*8-1);if(base&sign)base=-(base^sign);
        const data=r.bits(len,w),list=r.bits(patches,closest(gapWidth+patchWidth));let at=0;
        for(const entry of list){at+=Number(entry>>BigInt(patchWidth));const patch=entry&((1n<<BigInt(patchWidth))-1n);if(patch){if(at>=len)fail(damaged);data[at]|=patch<<BigInt(w);}}
        for(const v of data)out.push(base+v);
      }else{
        const w=code?width(code):0,base=signed?r.sv():r.uv(),first=r.sv();
        out.push(base);let cur=base;
        if(len>1){cur+=first;out.push(cur);}
        if(!w){for(let k=2;k<len;k++){cur+=first;out.push(cur);}}
        else for(const d of r.bits(len-2,w)){cur+=first<0n?-d:d;out.push(cur);}
      }
    }
    out.length=n;return out;
  }
  const pad=(n,w)=>String(n).padStart(w,'0');
  function day(days){const d=new Date(Number(days)*86400000);return Number.isNaN(d.getTime())?String(days):d.toISOString().split('T')[0];}
  const EPOCH=1420070400n;
  function stamp(sec,nano){
    // some writers store negative nanoseconds (as two's complement) for times before 1970
    const raw=BigInt.asIntN(64,nano),z=Number(raw&7n);let ns=raw>>3n;if(z)ns*=10n**BigInt(z+1);
    let s=sec+EPOCH;if(s<0n&&ns>999999n)s-=1n;
    const total=s*1000000000n+ns;let frac=total%1000000000n;if(frac<0n)frac+=1000000000n;s=(total-frac)/1000000000n;
    const d=new Date(Number(s)*1000);if(Number.isNaN(d.getTime()))return String(s);
    return d.toISOString().replace(/\.\d+Z$/,'').replace('T',' ')+(frac?'.'+String(frac).padStart(9,'0').replace(/0+$/,''):'');
  }
  function decimal(v,scale){let s=(v<0n?-v:v).toString();if(scale>0){s=s.padStart(scale+1,'0');s=s.slice(0,-scale)+'.'+s.slice(-scale);}else s+='0'.repeat(-scale);return (v<0n?'-':'')+s;}
  const b64=u=>{let s='';for(let i=0;i<u.length;i+=32768)s+=String.fromCharCode.apply(null,u.subarray(i,i+32768));return btoa(s);};
  const num=v=>v>=-9007199254740991n&&v<=9007199254740991n?Number(v):String(v);
  window.ConvertOrc=async function(file,target,loadZstd){
    if(file.size>192*1024*1024)fail('This file is too large to convert here.');
    const b=new Uint8Array(await file.arrayBuffer()),td=new TextDecoder();
    if(b.length<16||td.decode(b.subarray(0,3))!=='ORC')fail('This is not an ORC file.');
    budget=0;
    const psLen=b[b.length-1];if(psLen+1>b.length)fail(damaged);
    const ps=proto(b.subarray(b.length-1-psLen,b.length-1));
    if(td.decode(ps.one(8000,new Uint8Array()))!=='ORC')fail(damaged);
    const footerLen=ps.one(1,0),kind=ps.one(2,0),blockSize=ps.one(3,262144);
    let zstd=null;if(kind===5)zstd=await loadZstd();
    const end=b.length-1-psLen;if(footerLen>end)fail(damaged);
    const footer=proto(await decompress(b.subarray(end-footerLen,end),kind,blockSize,zstd));
    const types=footer.all(4).map(x=>{const t=proto(x);return {kind:t.one(1,0),sub:t.packed(2),names:t.all(3).map(n=>td.decode(n)),scale:t.one(6,0)};});
    const rows=footer.one(6,0);
    if(!types.length)fail(damaged);
    if(rows*Math.max(1,types.length-1)>4e6)fail('This table is too large to convert here.');
    const columns=types[0].kind===12?types[0].names:['value'];
    const all=[];
    for(const raw of footer.all(3)){
      const s=proto(raw),offset=s.one(1,0),indexLength=s.one(2,0),dataLength=s.one(3,0),sfLength=s.one(4,0),count=s.one(5,0);
      const sfAt=offset+indexLength+dataLength;if(sfAt+sfLength>b.length)fail(damaged);
      const sf=proto(await decompress(b.subarray(sfAt,sfAt+sfLength),kind,blockSize,zstd));
      const streams=new Map();let at=offset;
      for(const x of sf.all(1)){const t=proto(x),k=t.one(1,0),c=t.one(2,0),len=t.one(3,0);if(at+len>b.length)fail(damaged);streams.set(c+':'+k,[at,len]);at+=len;}
      const encodings=sf.all(2).map(x=>{const t=proto(x);return {kind:t.one(1,0),dictionary:t.one(2,0)};});
      const get=async(c,k)=>{const x=streams.get(c+':'+k);return x?decompress(b.subarray(x[0],x[0]+x[1]),kind,blockSize,zstd):new Uint8Array();};
      async function column(c,n,depth){
        const t=types[c];if(!t||depth>40||n>4e6)fail(damaged);
        const present=streams.has(c+':0')?bools(await get(c,0),n):null;
        const m=present?present.filter(Boolean).length:n,enc=encodings[c]||{kind:0,dictionary:0},v2=enc.kind>=2,dict=enc.kind===1||enc.kind===3;
        let v;
        const ints=async(k,count,signed)=>intRle(await get(c,k),count,signed,v2);
        const lengths=async count=>(await ints(2,count,false)).map(Number);
        const cut=(data,ls,map)=>{let p=0;return ls.map(l=>{if(p+l>data.length)fail(damaged);const r=map(data.subarray(p,p+l));p+=l;return r;});};
        switch(t.kind){
          case 0:v=bools(await get(c,1),m);break;
          case 1:v=Array.from(byteRle(await get(c,1),m),x=>x<<24>>24);break;
          case 2:case 3:case 4:v=(await ints(1,m,true)).map(num);break;
          case 15:v=(await ints(1,m,true)).map(day);break;
          case 5:case 6:{const u=await get(c,1),w=t.kind===5?4:8;if(u.length<m*w)fail(damaged);const d=new DataView(u.buffer,u.byteOffset,u.byteLength);v=new Array(m);for(let i=0;i<m;i++){const x=w===4?d.getFloat32(i*4,true):d.getFloat64(i*8,true);v[i]=Number.isFinite(x)?(w===4?+x.toPrecision(7):x):String(x);}break;}
          case 7:case 8:case 16:case 17:{
            const text=t.kind===8?x=>({base64:b64(x)}):x=>td.decode(x);
            if(dict){const words=cut(await get(c,3),await lengths(enc.dictionary),text);v=(await ints(1,m,false)).map(i=>{const w=words[Number(i)];if(w===undefined)fail(damaged);return w;});}
            else v=cut(await get(c,1),await lengths(m),text);
            break;}
          case 9:case 18:{const sec=await ints(1,m,true),nano=intRle(await get(c,5),m,false,v2);v=sec.map((s,i)=>stamp(s,nano[i])+(t.kind===18?' UTC':''));break;}
          case 14:{const r=reader(await get(c,1)),values=[];for(let i=0;i<m;i++)values.push(r.sv());const scales=intRle(await get(c,5),m,true,v2);v=values.map((x,i)=>decimal(x,Number(scales[i])));break;}
          case 10:{const ls=await lengths(m),total=ls.reduce((a,x)=>a+x,0),items=await column(t.sub[0],total,depth+1);let p=0;v=ls.map(l=>items.slice(p,p+=l));break;}
          case 11:{const ls=await lengths(m),total=ls.reduce((a,x)=>a+x,0),keys=await column(t.sub[0],total,depth+1),vals=await column(t.sub[1],total,depth+1);let p=0;v=ls.map(l=>{const o=[];for(let i=0;i<l;i++,p++)o.push({key:keys[p],value:vals[p]});return o;});break;}
          case 12:{const kids=[];for(const s of t.sub)kids.push(await column(s,m,depth+1));v=Array.from({length:m},(_,i)=>Object.fromEntries(t.names.map((name,k)=>[name,kids[k][i]])));break;}
          case 13:{const tags=byteRle(await get(c,1),m),kids=[];for(let k=0;k<t.sub.length;k++)kids.push(await column(t.sub[k],tags.reduce((a,x)=>a+(x===k),0),depth+1));const next=kids.map(()=>0);v=Array.from(tags,k=>{if(!kids[k])fail(damaged);return kids[k][next[k]++];});break;}
          default:fail('This ORC file uses a column type that is not supported.');
        }
        if(!present)return v;
        let j=0;return present.map(x=>x?v[j++]:null);
      }
      if(types[0].kind===12){
        const present=streams.has('0:0')?bools(await get(0,0),count):null,m=present?present.filter(Boolean).length:count,kids=[];
        for(const c of types[0].sub)kids.push(await column(c,m,1));
        let j=0;for(let i=0;i<count;i++){if(present&&!present[i]){all.push(kids.map(()=>null));continue;}all.push(kids.map(k=>k[j]));j++;}
      }else for(const x of await column(0,count,0))all.push([x]);
    }
    if(all.length!==rows)fail(damaged);
    if(target==='json'){
      const out=['['];all.forEach((r,i)=>out.push((i?',\n':'\n')+JSON.stringify(Object.fromEntries(columns.map((c,k)=>[c,r[k]])))));out.push('\n]\n');
      return new Blob(out,{type:'application/json'});
    }
    const cell=v=>{if(v===null)return '';let s=typeof v==='object'?JSON.stringify(v):String(v);return /[",\r\n]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s;};
    const out=[columns.map(cell).join(',')+'\n'];let s='';
    for(const r of all){s+=r.map(cell).join(',')+'\n';if(s.length>1<<20){out.push(new Blob([s]));s='';}}
    out.push(s);return new Blob(out,{type:'text/csv'});
  };
})();
