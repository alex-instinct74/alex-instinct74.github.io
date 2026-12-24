// Genome tracks (.bw .bigwig .bb .bigbed), 2bit reference sequences (.2bit) and Matrix Market matrices (.mtx), on device
(function(){
  const fail=m=>{throw Error(m);};
  const damaged='This file is damaged or cut off.';
  const flush=(out,s)=>{if(s.length>1<<20){out.push(new Blob([s]));return '';}return s;};
  const blob=(out,t)=>new Blob(out,{type:t||'text/plain'});
  async function inflate(u){try{return new Uint8Array(await new Response(new Blob([u]).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer());}catch(e){fail(damaged);}}
  async function bbi(b,kind,target){
    const d=new DataView(b.buffer,b.byteOffset,b.byteLength),td=new TextDecoder();
    const magic=kind==='bigwig'?0x888ffc26:0x8789f2eb;
    if(b.length<64)fail(damaged);
    const le=d.getUint32(0,true)===magic;
    if(!le&&d.getUint32(0,false)!==magic)fail('This is not a '+(kind==='bigwig'?'bigWig':'bigBed')+' file.');
    const u32=(o,v=d)=>{if(o+4>v.byteLength)fail(damaged);return v.getUint32(o,le);};
    const u16=(o,v=d)=>{if(o+2>v.byteLength)fail(damaged);return v.getUint16(o,le);};
    const u64=o=>{if(o+8>b.length)fail(damaged);return Number(d.getBigUint64(o,le));};
    const treeAt=u64(8),indexAt=u64(24),compressed=u32(52)>0;
    const names=new Map();
    if(u32(treeAt)!==0x78ca8c91)fail(damaged);
    const keySize=u32(treeAt+8);
    (function chroms(o,depth){
      if(depth>30||o+4>b.length)fail(damaged);
      const leaf=b[o],n=u16(o+2);let p=o+4;
      for(let i=0;i<n;i++){
        if(p+keySize+8>b.length)fail(damaged);
        if(leaf){names.set(u32(p+keySize),td.decode(b.subarray(p,p+keySize)).replace(/\0+$/,''));}else chroms(u64(p+keySize),depth+1);
        p+=keySize+8;
      }
    })(treeAt+32,0);
    if(u32(indexAt)!==0x2468ace0)fail(damaged);
    const blocks=[];
    (function index(o,depth){
      if(depth>30||o+4>b.length)fail(damaged);
      const leaf=b[o],n=u16(o+2);let p=o+4;
      for(let i=0;i<n;i++){
        if(leaf){blocks.push([u64(p+16),u64(p+24)]);p+=32;}else{index(u64(p+16),depth+1);p+=24;}
        if(blocks.length>2e6)fail('This track is too large to convert here.');
      }
    })(indexAt+48,0);
    const csv=target==='csv',out=[];let s=csv?(kind==='bigwig'?'chrom,start,end,value\n':'chrom,start,end,rest\n'):'',rows=0;
    const cell=v=>/[",\r\n\t]/.test(v)?'"'+v.replace(/"/g,'""')+'"':v;
    const chrom=id=>{const n=names.get(id);if(n===undefined)fail(damaged);return n;};
    const emit=(line)=>{if(++rows>4e6)fail('This track has too many intervals to convert here.');s+=line+'\n';s=flush(out,s);};
    const sep=csv?',':'\t',val=v=>+v.toPrecision(7);
    for(const [at,size] of blocks){
      if(at+size>b.length)fail(damaged);
      let u=b.subarray(at,at+size);if(compressed)u=await inflate(u);
      const v=new DataView(u.buffer,u.byteOffset,u.byteLength);
      if(kind==='bigwig'){
        const c=chrom(u32(0,v)),name=csv?cell(c):c,first=u32(4,v),step=u32(12,v),span=u32(16,v),type=u[20],n=u16(22,v);
        const width=type===1?12:type===2?8:type===3?4:fail(damaged);
        if(24+n*width>u.length)fail(damaged);
        for(let i=0,p=24;i<n;i++,p+=width){
          const start=type===3?first+i*step:v.getUint32(p,le),end=type===1?v.getUint32(p+4,le):start+span;
          emit(name+sep+start+sep+end+sep+val(v.getFloat32(p+width-4,le)));
        }
      }else{
        let p=0;
        while(p+12<=u.length){
          const c=chrom(v.getUint32(p,le)),start=v.getUint32(p+4,le),end=v.getUint32(p+8,le);
          let z=u.indexOf(0,p+12);if(z<0)fail(damaged);
          const rest=td.decode(u.subarray(p+12,z));p=z+1;
          emit(csv?[cell(c),start,end,cell(rest)].join(','):[c,start,end].join('\t')+(rest?'\t'+rest:''));
        }
      }
    }
    if(!rows)fail('This track holds no intervals.');
    out.push(s);return blob(out,csv?'text/csv':'text/plain');
  }
  function twobit(b){
    const d=new DataView(b.buffer,b.byteOffset,b.byteLength),td=new TextDecoder();
    if(b.length<16)fail(damaged);
    const le=d.getUint32(0,true)===0x1a412743;
    if(!le&&d.getUint32(0,false)!==0x1a412743)fail('This is not a 2bit sequence file.');
    const u32=o=>{if(o+4>b.length)fail(damaged);return d.getUint32(o,le);};
    const version=u32(4),count=u32(8);if(version>1||count>1e6)fail(damaged);
    let p=16;const index=[];
    for(let i=0;i<count;i++){
      if(p+1>b.length)fail(damaged);const n=b[p];p++;
      const name=td.decode(b.subarray(p,p+n));p+=n;
      let at;if(version===1){if(p+8>b.length)fail(damaged);at=Number(d.getBigUint64(p,le));p+=8;}else{at=u32(p);p+=4;}
      index.push([name,at]);
    }
    const out=[];let total=0;
    const code=[84,67,65,71];
    for(const [name,at] of index){
      let q=at;const size=u32(q);q+=4;total+=size;
      if(total>200e6)fail('This genome is too large to write as FASTA here (200 million bases max).');
      const list=()=>{const n=u32(q);q+=4;if(q+n*8>b.length)fail(damaged);const a=[];for(let i=0;i<n;i++)a.push([u32(q+i*4),u32(q+n*4+i*4)]);q+=n*8;return a;};
      const ns=list(),masks=list();q+=4;
      if(q+Math.ceil(size/4)>b.length)fail(damaged);
      const seq=new Uint8Array(size);
      for(let i=0;i<size;i++)seq[i]=code[b[q+(i>>2)]>>(6-2*(i&3))&3];
      for(const [s,n] of ns)seq.fill(78,s,s+n);
      for(const [s,n] of masks)for(let i=s;i<s+n&&i<size;i++)seq[i]|=32;
      const lines=new Uint8Array(size+Math.ceil(size/60));
      for(let i=0,o=0;i<size;i+=60){const part=seq.subarray(i,i+60);lines.set(part,o);o+=part.length;lines[o++]=10;}
      out.push('>'+name+'\n',new Blob([lines]));
    }
    if(!index.length)fail('This file holds no sequences.');
    return blob(out);
  }
  function mtx(text,target){
    const lines=text.split(/\r?\n/),head=/^%%MatrixMarket\s+matrix\s+(coordinate|array)\s+(real|double|integer|complex|pattern)\s+(general|symmetric|skew-symmetric|hermitian)\s*$/i.exec(lines[0]||'');
    if(!head)fail('This is not a Matrix Market file.');
    const format=head[1].toLowerCase(),field=head[2].toLowerCase(),sym=head[3].toLowerCase();
    const data=lines.slice(1).filter(l=>l.trim()&&l[0]!=='%').map(l=>l.trim().split(/\s+/));
    const size=(data.shift()||[]).map(Number);
    const [rows,cols,nnz]=size;
    if(!(Number.isInteger(rows)&&Number.isInteger(cols)&&rows>=0&&cols>=0))fail(damaged);
    const parts=field==='complex'?2:field==='pattern'?0:1,entries=[];
    const value=(t)=>{if(t.length!==parts)fail(damaged);for(const x of t)if(!/^[-+]?(\d+\.?\d*([eEdD][-+]?\d+)?|\.\d+([eEdD][-+]?\d+)?|inf|infinity|nan)$/i.test(x))fail(damaged);return t;};
    const add=(r,c,v)=>{
      entries.push([r,c,...v]);
      if(sym!=='general'&&r!==c)entries.push([c,r,...(sym==='skew-symmetric'?v.map(x=>x.startsWith('-')?x.slice(1):'-'+x):sym==='hermitian'&&v.length===2?[v[0],v[1].startsWith('-')?v[1].slice(1):'-'+v[1]]:v)]);
      if(entries.length>3e6)fail('This matrix is too large to convert here.');
    };
    if(format==='coordinate'){
      if(data.length!==nnz)fail(damaged);
      for(const t of data){const r=Number(t[0]),c=Number(t[1]);if(!(Number.isInteger(r)&&Number.isInteger(c)&&r>=1&&r<=rows&&c>=1&&c<=cols))fail(damaged);add(r,c,value(t.slice(2)));}
    }else{
      if(rows*cols>3e6)fail('This matrix is too large to convert here.');
      let i=0;
      for(let c=1;c<=cols;c++)for(let r=sym==='general'?1:sym==='skew-symmetric'?c+1:c;r<=rows;r++){if(i>=data.length)fail(damaged);add(r,c,value(data[i++]));}
      if(i!==data.length)fail(damaged);
    }
    if(target==='json')return new Blob([JSON.stringify({rows,columns:cols,field,symmetry:sym,indexBase:1,entries:entries.map(e=>[e[0],e[1],...e.slice(2).map(x=>Number.isFinite(Number(x))?Number(x):x)])})],{type:'application/json'});
    const out=[];let s='row,column'+(parts===2?',real,imaginary':parts===1?',value':'')+'\n';
    for(const e of entries){s+=e.join(',')+'\n';s=flush(out,s);}
    out.push(s);return blob(out,'text/csv');
  }
  window.ConvertTracks=async function(file,ext,target){
    if(file.size>192*1024*1024)fail('This file is too large to convert here.');
    if(ext==='mtx')return mtx(await file.text(),target);
    const b=new Uint8Array(await file.arrayBuffer());
    if(ext==='2bit')return twobit(b);
    return bbi(b,ext==='bw'||ext==='bigwig'?'bigwig':'bigbed',target);
  };
})();
