// ASAM MDF 4 measurement files (.mf4) to CSV per channel group or JSON
(function(){
  const bad=m=>{throw Error(m||'This is not a readable MDF 4 measurement.');};
  const MAX_DATA=500e6,MAX_CELLS=12e6;
  const utf8=new TextDecoder(),latin=new TextDecoder('windows-1252');
  async function inflate(bytes){
    try{return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer());}
    catch(e){bad('A compressed block in this measurement is damaged.');}
  }
  function join(parts){
    if(parts.length===1)return parts[0];
    const out=new Uint8Array(parts.reduce((n,p)=>n+p.length,0));let o=0;for(const p of parts){out.set(p,o);o+=p.length;}return out;
  }
  function opener(u){
    const v=new DataView(u.buffer,u.byteOffset,u.byteLength);
    const u64=p=>Number(v.getBigUint64(p,true));
    function block(at,want){
      if(!at)return null;
      if(at+24>u.length||u[at]!==35||u[at+1]!==35)bad('This measurement is cut off or damaged.');
      const id=String.fromCharCode(u[at+2],u[at+3]),length=u64(at+8),n=u64(at+16),data=at+24+n*8;
      if(n>100000||data>u.length||(length&&length<24+n*8))bad('This measurement is cut off or damaged.');
      if(want&&!want.includes(id))bad('This measurement has an unexpected block layout.');
      return {id,at,length,links:Array.from({length:n},(_,i)=>u64(at+24+i*8)),data,end:Math.min(u.length,at+(length||u.length-at))};
    }
    const text=at=>{const b=block(at);if(!b)return '';let e=b.data;while(e<b.end&&u[e])e++;const s=utf8.decode(u.subarray(b.data,e));if(b.id==='MD'){const m=/<TX[^>]*>([\s\S]*?)<\/TX>/.exec(s);return m?m[1].trim():'';}return s;};
    return {u,v,u64,block,text};
  }
  let used;
  // the bytes behind a data link: plain, compressed, or a list of either
  async function payload(m,at,open){
    const parts=[];const seen=new Set();
    async function visit(at){
      if(!at)return;
      if(seen.has(at))bad('This measurement has a looping block list.');seen.add(at);
      const b=m.block(at,['DT','SD','RD','DZ','DL','HL']);
      if(b.id==='DT'||b.id==='SD'||b.id==='RD'){
        // loggers that lose power leave the last block's length unset; it then runs to the end of the file
        const after=at+Math.ceil(b.length/8)*8,followed=b.length>24&&m.u[after]===35&&m.u[after+1]===35;
        const end=(open&&!followed)||!b.length?m.u.length:b.end;
        parts.push(m.u.subarray(b.data,end));used+=end-b.data;
      }else if(b.id==='DZ'){
        const p=b.data,type=m.u[p+2],columns=m.v.getUint32(p+4,true),size=m.u64(p+8),packed=m.u64(p+16);
        used+=size;if(used>MAX_DATA)bad('This measurement is too large to convert here.');
        if(type>1)bad('This measurement uses a compression method that is not supported here.');
        let out=await inflate(m.u.subarray(p+24,p+24+packed));
        if(out.length!==size)bad('A compressed block has the wrong size.');
        if(type===1&&columns>1){
          const rows=Math.floor(size/columns),flat=new Uint8Array(size);
          for(let c=0;c<columns;c++)for(let r=0;r<rows;r++)flat[r*columns+c]=out[c*rows+r];
          flat.set(out.subarray(rows*columns),rows*columns);out=flat;
        }
        parts.push(out);
      }else if(b.id==='HL')await visit(b.links[0]);
      else{for(const d of b.links.slice(1))await visit(d);await visit(b.links[0]);}
      if(used>MAX_DATA)bad('This measurement is too large to convert here.');
    }
    await visit(at);
    return join(parts.length?parts:[new Uint8Array(0)]);
  }
  function conversion(m,at,depth){
    const b=m.block(at,['CC']);if(!b||depth>4)return null;
    const p=b.data,type=m.u[p],refs=m.v.getUint16(p+4,true),n=m.v.getUint16(p+6,true);
    const val=Array.from({length:n},(_,i)=>m.v.getFloat64(p+24+i*8,true)),links=b.links.slice(4,4+refs);
    // a reference is either a fixed label or a further conversion of the same raw value
    const ref=at=>{if(!at)return x=>x;const r=m.block(at);if(r.id==='TX'||r.id==='MD'){const s=m.text(at);return ()=>s;}const f=conversion(m,at,depth+1);return f||(x=>x);};
    const num=f=>x=>typeof x==='number'?f(x):x;
    if(type===0)return null;
    if(type===1)return num(x=>val[0]+val[1]*x);
    if(type===2)return num(x=>(val[0]*x*x+val[1]*x+val[2])/(val[3]*x*x+val[4]*x+val[5]));
    if(type===4||type===5){
      const keys=val.filter((_,i)=>i%2===0),out=val.filter((_,i)=>i%2===1),last=keys.length-1;
      return num(x=>{if(x<=keys[0])return out[0];if(x>=keys[last])return out[last];let i=0;while(keys[i+1]<=x)i++;if(keys[i]===x)return out[i];
        return type===4?out[i]+(out[i+1]-out[i])*(x-keys[i])/(keys[i+1]-keys[i]):(x-keys[i]<=keys[i+1]-x?out[i]:out[i+1]);});
    }
    if(type===6){const fallback=val[val.length-1],integer=val.length;return (x,isInt)=>{if(typeof x!=='number')return x;for(let i=0;i+2<integer;i+=3)if(x>=val[i]&&(isInt?x<=val[i+1]:x<val[i+1]))return val[i+2];return fallback;};}
    if(type===7){const items=links.map(ref),other=links.length>val.length?items[val.length]:x=>x;return num(x=>{const i=val.indexOf(x);return (i<0?other:items[i])(x);});}
    if(type===8){const items=links.map(ref),pairs=val.length/2,other=links.length>pairs?items[pairs]:x=>x;return (x,isInt)=>{if(typeof x!=='number')return x;for(let i=0;i<pairs;i++)if(x>=val[2*i]&&(isInt?x<=val[2*i+1]:x<val[2*i+1]))return items[i](x);return other(x);};}
    return 'raw';
  }
  async function channels(m,at,list,prefix,seen){
    while(at){
      if(seen.has(at)||seen.size>20000)bad('This measurement has a looping or oversized channel list.');seen.add(at);
      const b=m.block(at,['CN']),p=b.data,v=m.v;
      const c={name:m.text(b.links[2]),type:m.u[p],dataType:m.u[p+2],bit:m.u[p+3],byte:v.getUint32(p+4,true),bits:v.getUint32(p+8,true),flags:v.getUint32(p+12,true),invalid:v.getUint32(p+16,true),data:b.links[5],unit:m.text(b.links[6]),convert:null,note:''};
      if(b.links[4]){
        const f=conversion(m,b.links[4],0);
        if(f==='raw')c.note='raw';else c.convert=f;
        if(!c.unit){const cc=m.block(b.links[4],['CC']);c.unit=m.text(cc.links[1]);}
      }
      const inner=b.links[1]?m.block(b.links[1]):null;
      // a structure is listed through its members; arrays are not expanded
      if(inner&&inner.id==='CN')await channels(m,b.links[1],list,c.name,seen);
      else{if(inner&&inner.id==='CA')c.note='first element of array';list.push(c);}
      at=b.links[0];
    }
  }
  function decoder(c){
    const {byte,bit,bits,dataType:t}=c,size=Math.ceil((bit+bits)/8);
    if(t<=3){
      if(!(bits>0&&bits<=64))bad('A channel has an unsupported bit length.');
      const big=t===1||t===3,signed=t>=2;
      if(bit+bits<=48)return (u,v,r)=>{
        let x=0;const at=r+byte;
        if(big)for(let i=0;i<size;i++)x=x*256+u[at+i];else for(let i=size-1;i>=0;i--)x=x*256+u[at+i];
        x=Math.floor(x/2**bit)%2**bits;
        return signed&&x>=2**(bits-1)?x-2**bits:x;
      };
      return (u,v,r)=>{
        let x=0n;const at=r+byte;
        if(big)for(let i=0;i<size;i++)x=x<<8n|BigInt(u[at+i]);else for(let i=size-1;i>=0;i--)x=x<<8n|BigInt(u[at+i]);
        x>>=BigInt(bit);x=signed?BigInt.asIntN(bits,x):BigInt.asUintN(bits,x);
        return x<=9007199254740991n&&x>=-9007199254740991n?Number(x):x.toString();
      };
    }
    if(t===4||t===5){
      const le=t===4;
      if(bit||(bits!==32&&bits!==64))bad('A channel stores numbers in a floating-point size that is not supported here.');
      return bits===32?(u,v,r)=>+v.getFloat32(r+byte,le).toPrecision(9):(u,v,r)=>v.getFloat64(r+byte,le);
    }
    if(t>=6&&t<=12)return (u,v,r)=>bytesAs(t,u.subarray(r+byte,r+byte+bits/8));
    return ()=>null;
  }
  function bytesAs(t,b){
    if(t>=10)return Array.from(b,x=>x.toString(16).padStart(2,'0')).join('').toUpperCase();
    const s=t===6?latin.decode(b):t===7?utf8.decode(b):new TextDecoder(t===8?'utf-16le':'utf-16be').decode(b);
    const end=s.indexOf('\0');return end<0?s:s.slice(0,end);
  }
  async function read(u){
    const id=latin.decode(u.subarray(0,8));
    if(u.length<200||(id!=='MDF     '&&id!=='UnFinMF '))bad();
    const m=opener(u),version=m.v.getUint16(28,true),open=id==='UnFinMF ';
    if(version<400)bad('This is an MDF '+(version/100).toFixed(2)+' file. Only MDF 4 (.mf4) is converted here.');
    used=0;
    const hd=m.block(64,['HD']),start=Number(m.v.getBigUint64(hd.data,true)/1000000n),groups=[];let cells=0;
    const seenData=new Set();
    for(let dgAt=hd.links[0];dgAt;){
      if(seenData.has(dgAt)||seenData.size>10000)bad('This measurement has a looping group list.');seenData.add(dgAt);
      const dg=m.block(dgAt,['DG']),idSize=m.u[dg.data],cgs=new Map();
      for(let at=dg.links[1];at;){
        const cg=m.block(at,['CG']),p=cg.data;
        const g={at,name:m.text(cg.links[2]),id:m.u64(p),cycles:m.u64(p+8),flags:m.v.getUint16(p+16,true),bytes:m.v.getUint32(p+24,true),inval:m.v.getUint32(p+28,true),first:cg.links[1],starts:[],vlsd:[]};
        if(cgs.has(g.id)||cgs.size>5000)bad('This measurement has a damaged group list.');cgs.set(g.id,g);at=cg.links[0];
      }
      const data=await payload(m,dg.links[2],open),dv=new DataView(data.buffer,data.byteOffset,data.byteLength);
      // records: sorted data holds one group; unsorted data tags each record with its group number
      const only=cgs.size===1?cgs.values().next().value:null;
      if(!idSize&&cgs.size>1)bad('This measurement mixes groups without saying which record is which.');
      if(![0,1,2,4,8].includes(idSize))bad('This measurement has an unexpected record layout.');
      let p=0,total=0;
      while(p+idSize<data.length){
        let g=only;
        if(idSize){const rid=idSize===1?data[p]:idSize===2?dv.getUint16(p,true):idSize===4?dv.getUint32(p,true):Number(dv.getBigUint64(p,true));g=cgs.get(rid);if(!g)break;p+=idSize;}
        if(g.flags&1){
          if(p+4>data.length)break;const n=dv.getUint32(p,true);if(p+4+n>data.length)break;
          g.vlsd.push(data.subarray(p,p+4+n));p+=4+n;
        }else{
          const n=g.bytes+g.inval;if(!n||p+n>data.length)break;
          if(!open&&g.starts.length>=g.cycles&&!idSize)break;
          g.starts.push(p);p+=n;
        }
        if(++total>5e6)bad('This measurement holds too many records to convert here.');
      }
      for(const g of cgs.values()){
        if(g.flags&1)continue;
        if(!open&&g.starts.length<g.cycles)bad('This measurement is cut off: some samples are missing.');
        const list=[];await channels(m,g.first,list,'',new Set());
        if(!g.starts.length||!list.length)continue;
        list.sort((a,b)=>(b.type===2||b.type===3)-(a.type===2||a.type===3));
        cells+=g.starts.length*list.length;if(cells>MAX_CELLS)bad('This measurement is too large to write out here.');
        const columns=[],names=new Set();
        for(const c of list){
          let values;
          const isInt=c.dataType<=3;
          if(c.type===3||c.type===6)values=g.starts.map((_,i)=>i);
          else if(c.type===1){
            // variable-length values live elsewhere; each record stores where
            const at=decoder({...c,dataType:0});
            const source=c.data&&m.block(c.data);
            let pool;
            if(!source)pool=new Uint8Array(0);
            else if(source.id==='CG'){const other=[...cgs.values()].find(x=>x.at===c.data);pool=join(other&&other.vlsd.length?other.vlsd:[new Uint8Array(0)]);}
            else pool=await payload(m,c.data,open);
            const pv=new DataView(pool.buffer,pool.byteOffset,pool.byteLength);
            values=g.starts.map(r=>{const o=at(data,dv,r);if(typeof o!=='number'||o+4>pool.length)return null;const n=pv.getUint32(o,true);return o+4+n>pool.length?null:bytesAs(c.dataType,pool.subarray(o+4,o+4+n));});
          }else{
            const need=c.byte+Math.ceil((c.bit+c.bits)/8);
            if(need>g.bytes)bad('A channel reaches past the end of its record.');
            const get=decoder(c);values=g.starts.map(r=>get(data,dv,r));
          }
          if(c.convert)values=values.map(x=>c.convert(x,isInt));
          if(c.flags&1)values=values.fill(null);
          else if(c.flags&2&&g.inval){const at=g.bytes+(c.invalid>>3),mask=1<<(c.invalid&7);values=values.map((x,i)=>data[g.starts[i]+at]&mask?null:x);}
          let name=c.name||'channel';for(let k=2;names.has(name);k++)name=c.name+'_'+k;names.add(name);
          columns.push({name,unit:c.unit,master:c.type===2||c.type===3,note:c.note,values});
        }
        // bus logs pad every payload to the longest frame; keep the bytes the frame actually had
        for(const c of columns){
          if(!c.name.endsWith('.DataBytes'))continue;
          const length=columns.find(x=>x.name===c.name.slice(0,-9)+'DataLength');
          if(length)c.values=c.values.map((x,i)=>typeof x==='string'?x.slice(0,2*length.values[i]):x);
        }
        groups.push({name:g.name,samples:g.starts.length,columns});
      }
      dgAt=dg.links[0];
    }
    if(!groups.length)bad('This measurement holds no samples.');
    return {version:(version/100).toFixed(2),start_time_utc:start>0&&start<8.6e15?new Date(start).toISOString():null,unfinalized:open,groups};
  }
  const q=x=>{if(x===null||x===undefined||(typeof x==='number'&&!Number.isFinite(x)))return '';if(typeof x==='number')return String(x);let s=String(x);if(/^[=+\-@\t\r]/.test(s)&&Number.isNaN(Number(s)))s="'"+s;return /[",\r\n]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s;};
  window.ConvertMf4=async function(file,target){
    if(file.size>250*1024*1024)bad('This file is too large to convert here.');
    let d;try{d=await read(new Uint8Array(await file.arrayBuffer()));}catch(e){if(e instanceof RangeError)bad('This measurement is cut off or damaged.');throw e;}
    if(target==='json'){
      const {groups,...info}=d,parts=[JSON.stringify(info).slice(0,-1)+',"groups":['];
      groups.forEach((g,i)=>{parts.push((i?',\n':'\n')+JSON.stringify({name:g.name,samples:g.samples,channels:g.columns.map(c=>({name:c.name,unit:c.unit,master:c.master||undefined,note:c.note||undefined,values:c.values}))}));});
      parts.push('\n]}\n');return new Blob(parts,{type:'application/json'});
    }
    const base=file.name.replace(/\.[^.]+$/,''),used=new Set(),files=[];
    d.groups.forEach((g,i)=>{
      let label=(g.name||'group'+(i+1)).replace(/[^\w.-]+/g,'_');while(used.has(label))label+='_'+(i+1);used.add(label);
      const out=[g.columns.map(c=>q(c.name+(c.unit?' ['+c.unit+']':'')+(c.note==='raw'?' (raw)':''))).join(',')+'\r\n'];
      for(let r=0;r<g.samples;r++)out.push(g.columns.map(c=>q(c.values[r])).join(',')+'\r\n');
      files.push({name:base+(d.groups.length>1?'-'+label:'')+'.csv',blob:new Blob(out,{type:'text/csv'})});
    });
    return files.length===1?files[0].blob:{multi:files};
  };
})();
