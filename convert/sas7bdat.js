// SAS datasets (.sas7bdat) to CSV or JSON, read on this device. Layout follows the readers in pandas/ReadStat.
(function(){
  const LIMIT=100*1024*1024,CELLS=4e6;
  const bad=m=>{throw Error(m||'This SAS dataset is damaged or cut off.');};
  const MAGIC='000000000000000000000000c2ea8160b31411cfbd92080009c7318c181f1011';
  const DATE=new Set(["B8601DA", "DATE", "DAY", "DDMMYY", "DDMMYYB", "DDMMYYC", "DDMMYYD", "DDMMYYN", "DDMMYYP", "DDMMYYS", "DOWNAME", "E8601DA", "JULDAY", "JULIAN", "MINGUO", "MMDDYY", "MMDDYYC", "MMDDYYD", "MMDDYYN", "MMDDYYP", "MMDDYYS", "MMYY", "MMYYC", "MMYYD", "MMYYN", "MMYYP", "MMYYS", "MONNAME", "MONTH", "MONYY", "NENGO", "QTR", "QTRR", "WEEKDATE", "WEEKDATX", "WEEKDAY", "WEEKV", "WORDDATE", "WORDDATX", "YEAR", "YYMM", "YYMMC", "YYMMD", "YYMMDD", "YYMMDDB", "YYMMDDC", "YYMMDDD", "YYMMDDN", "YYMMDDP", "YYMMDDS", "YYMMN", "YYMMP", "YYMMS", "YYMON", "YYQ", "YYQC", "YYQD", "YYQN", "YYQP", "YYQR", "YYQRC", "YYQRD", "YYQRN", "YYQRP", "YYQRS", "YYQS"]),DATETIME=new Set(["B8601DN", "B8601DT", "B8601DX", "B8601DZ", "B8601LX", "DATEAMPM", "DATETIME", "DTDATE", "DTMONYY", "DTWKDATX", "DTYEAR", "E8601DN", "E8601DT", "E8601DX", "E8601DZ", "E8601LX", "MDYAMPM", "TOD"]);
  const ENC={20:'utf-8',28:'windows-1252',29:'windows-1252',30:'iso-8859-2',31:'iso-8859-3',32:'iso-8859-4',33:'iso-8859-5',34:'iso-8859-6',35:'iso-8859-7',36:'iso-8859-8',37:'windows-1254',38:'iso-8859-10',39:'windows-874',40:'iso-8859-15',49:'ibm866',60:'windows-1250',61:'windows-1251',62:'windows-1252',63:'windows-1253',64:'windows-1254',65:'windows-1255',66:'windows-1256',67:'windows-1257',68:'windows-1258',118:'big5',123:'big5',125:'gbk',126:'gbk',134:'euc-jp',136:'shift_jis',138:'shift_jis',140:'euc-kr',141:'euc-kr',227:'iso-8859-14'};
  const cell=v=>{v=String(v??'');if(/^[=+\-@\t\r]/.test(v)&&!/^-?(\d+(\.\d+)?([eE][+-]?\d+)?|Infinity)$/.test(v))v="'"+v;return /[",\r\n]/.test(v)?'"'+v.replace(/"/g,'""')+'"':v;};
  function rle(src,len){
    const out=new Uint8Array(len);let i=0,o=0;
    const copy=n=>{if(i+n>src.length||o+n>len)bad();out.set(src.subarray(i,i+n),o);i+=n;o+=n;};
    const fill=(b,n)=>{if(o+n>len||b===undefined)bad();out.fill(b,o,o+n);o+=n;};
    while(i<src.length){
      const c=src[i]&0xf0,e=src[i]&0x0f;i++;
      if(c===0x00)copy(src[i++]+64+e*256);
      else if(c===0x40){const n=src[i++]+18+e*256;fill(src[i++],n);}
      else if(c===0x60)fill(0x20,e*256+src[i++]+17);
      else if(c===0x70)fill(0x00,e*256+src[i++]+17);
      else if(c>=0x80&&c<=0xb0)copy(e+1+(c-0x80));
      else if(c===0xc0)fill(src[i++],e+3);
      else if(c===0xd0)fill(0x40,e+2);
      else if(c===0xe0)fill(0x20,e+2);
      else if(c===0xf0)fill(0x00,e+2);
      else bad();
    }
    if(o!==len)bad();return out;
  }
  function rdc(src,len){
    const out=new Uint8Array(len);let i=0,o=0,bits=0,mask=0;
    const fill=(b,n)=>{if(o+n>len||b===undefined)bad();out.fill(b,o,o+n);o+=n;};
    const back=(off,n)=>{if(off>o||o+n>len)bad();for(let k=0;k<n;k++,o++)out[o]=out[o-off];};
    while(i<src.length&&o<len){
      mask>>=1;if(!mask){bits=(src[i]<<8)|src[i+1];i+=2;mask=0x8000;}
      if(!(bits&mask)){out[o++]=src[i++];continue;}
      const cmd=src[i]>>4;let n=src[i]&0x0f;i++;
      if(cmd===0)fill(src[i++],n+3);
      else if(cmd===1){n+=(src[i++]<<4)+19;fill(src[i++],n);}
      else if(cmd===2){const off=n+3+(src[i++]<<4);back(off,src[i++]+16);}
      else{const off=n+3+(src[i++]<<4);back(off,cmd);}
    }
    if(o!==len)bad();return out;
  }
  function parse(u8){
    const hex=(o,n)=>Array.from(u8.subarray(o,o+n),x=>x.toString(16).padStart(2,'0')).join('');
    if(u8.length<1024||hex(0,32)!==MAGIC)bad('This is not a SAS .sas7bdat dataset.');
    const u64=u8[32]===0x33,pad=u8[35]===0x33?4:0,little=u8[37]===1,W=u64?8:4,BIT=u64?32:16,PTR=u64?24:12;
    const view=new DataView(u8.buffer,u8.byteOffset,u8.byteLength);
    const uint=(o,n)=>{if(o<0||o+n>u8.length)bad();if(n===1)return u8[o];if(n===2)return view.getUint16(o,little);if(n===4)return view.getUint32(o,little);const x=view.getBigUint64(o,little);if(x>BigInt(Number.MAX_SAFE_INTEGER))bad();return Number(x);};
    const header=uint(196+pad,4),pageSize=uint(200+pad,4),pages=uint(204+pad,W);
    if(header<1024||pageSize<1024||header+pageSize*pages>u8.length)bad();
    const encoding=ENC[u8[70]]||'windows-1252',decoder=new TextDecoder(encoding);
    const text=b=>{let e=b.length;while(e&&(b[e-1]===0||b[e-1]===32))e--;return decoder.decode(b.subarray(0,e));};
    const texts=[],names=[],cols=[],formats=[];let rowLength=0,rowCount=null,mixRows=0,lcs=0,lcp=0,compression='';
    const range=(o,n)=>{if(o<0||o+n>u8.length)bad();return u8.subarray(o,o+n);};
    const part=(idx,start,len)=>{const t=texts[Math.min(idx,texts.length-1)];if(!t)bad();return text(t.subarray(start,start+len));};
    function subheader(kind,o,len){
      if(kind===0){rowLength=uint(o+5*W,W);rowCount=uint(o+6*W,W);mixRows=uint(o+15*W,W);lcs=uint(o+(u64?682:354),2);lcp=uint(o+(u64?706:378),2);}
      else if(kind===3){
        const block=range(o+W,uint(o+W,2));texts.push(block);
        if(texts.length===1){const s=String.fromCharCode(...block);compression=s.includes('SASYZCRL')?'rle':s.includes('SASYZCR2')?'rdc':'';}
      }else if(kind===4){
        const n=Math.floor((len-2*W-12)/8);
        for(let i=0;i<n;i++){const p=o+W+8*(i+1);const t=texts[uint(p,2)];if(!t)bad();const at=uint(p+2,2);names.push(text(t.subarray(at,at+uint(p+4,2))));}
      }else if(kind===5){
        const n=Math.floor((len-2*W-12)/(W+8));
        for(let i=0;i<n;i++){const s=i*(W+8);cols.push({offset:uint(o+W+8+s,W),width:uint(o+2*W+8+s,4),number:uint(o+2*W+14+s,1)===1});}
      }else if(kind===6){
        const b=o+3*W;
        formats.push({format:part(uint(b+22,2),uint(b+24,2),uint(b+26,2)),label:part(uint(b+28,2),uint(b+30,2),uint(b+32,2))});
      }
    }
    const kindOf=o=>{
      const s=hex(o,W),a=s.slice(0,8),b=s.slice(8);
      const has=x=>a===x&&(!u64||b==='00000000'||b==='fffffbfe'||b==='ffffffff')||u64&&b===x&&(a==='00000000'||a==='ffffffff');
      if(has('f7f7f7f7'))return 0;if(has('f6f6f6f6'))return 1;
      const map={'00fcffff':2,'fffffc00':2,'fdffffff':3,'fffffffd':3,'ffffffff':4,'fcffffff':5,'fffffffc':5,'fefbffff':6,'fffffbfe':6,'feffffff':7,'fffffffe':7};
      if(!u64)return map[a]??-1;
      const full={'00fcffffffffffff':2,'fffffffffffffc00':2,'fdffffffffffffff':3,'fffffffffffffffd':3,'ffffffffffffffff':4,'fcffffffffffffff':5,'fffffffffffffffc':5,'fefbffffffffffff':6,'fffffffffffffbfe':6,'feffffffffffffff':7,'fffffffffffffffe':7};
      return full[s]??-1;
    };
    const rows=[];let done=0;
    for(let pg=0;pg<pages;pg++){
      const base=header+pg*pageSize,flags=uint(base+BIT,2),type=flags&0xff00,deletions=!!(flags&0x80),blocks=uint(base+BIT+2,2),subs=uint(base+BIT+4,2),data=[];
      if(type===0||type===0x4000||type===0x200||type===0x400){
        for(let i=0;i<subs;i++){
          const p=base+BIT+8+i*PTR,o=uint(p,W),len=uint(p+W,W),comp=uint(p+2*W,1),kind2=uint(p+2*W+1,1);
          if(!len||comp===1)continue;
          if(o+len>pageSize)bad();
          const kind=kindOf(base+o);
          if(kind>=0)subheader(kind,base+o,len);
          else if(compression&&(comp===4||comp===0)&&kind2===1)data.push([base+o,len]);
          else bad('This SAS dataset has a section this page does not recognise.');
        }
      }else if(type!==0x100)continue;
      if(rowCount===null||!rowLength)continue;
      // rows deleted in SAS stay in the file and are only marked in a per-page bitmap
      let map=-1;
      const push=(r,i)=>{if(done<rowCount){done++;if(!(map>=0&&u8[map+(i>>3)]&(0x80>>(i&7))))rows.push(r);}};
      const marks=after=>{const at=base+BIT+8+uint(base+(u64?24:12),4)+after;if(at>=base+pageSize)bad();return at;};
      if(deletions&&data.length)bad('This compressed dataset has deleted rows that this page cannot apply.');
      if(done+ (data.length||0) > CELLS||rowCount*Math.max(1,cols.length)>CELLS)bad('This dataset is too large to convert here.');
      if(data.length){for(const [o,len] of data){const src=u8.subarray(o,o+len);push(len<rowLength?(compression==='rle'?rle(src,rowLength):rdc(src,rowLength)):src);}}
      if(type===0x200){
        const at=BIT+8+subs*PTR,start=base+at+at%8,n=Math.min(rowCount,mixRows);
        if(deletions)map=marks(at%8+subs*PTR+mixRows*rowLength);
        for(let i=0;i<n;i++){if(start+(i+1)*rowLength>base+pageSize)bad();push(u8.subarray(start+i*rowLength,start+(i+1)*rowLength),i);}
      }else if(type===0x100){
        const start=base+BIT+8;
        if(deletions)map=marks(blocks*rowLength);
        for(let i=0;i<blocks;i++){if(start+(i+1)*rowLength>base+pageSize)bad();push(u8.subarray(start+i*rowLength,start+(i+1)*rowLength),i);}
      }
    }
    if(!cols.length||names.length!==cols.length)bad('No columns could be read from this SAS dataset.');
    if(rowCount===null||done!==rowCount)bad();
    for(const c of cols)if(c.offset+c.width>rowLength||(c.number&&c.width>8))bad();
    const columns=cols.map((c,i)=>({name:names[i],label:formats[i]?.label||'',format:formats[i]?.format||'',type:c.number?'number':'text',width:c.width}));
    const num=new DataView(new ArrayBuffer(8)),bytes=new Uint8Array(num.buffer),EPOCH=Date.UTC(1960,0,1);
    const stamp=(seconds,date)=>{const ms=EPOCH+seconds*1000;if(!(ms>=-62135596800000&&ms<=253402300799999))return seconds;const s=new Date(Math.round(ms)).toISOString();return date?s.slice(0,10):s.slice(0,19).replace('T',' ')+(s.slice(20,23)==='000'?'':'.'+s.slice(20,23));};
    const values=rows.map(r=>cols.map((c,i)=>{
      const raw=r.subarray(c.offset,c.offset+c.width);
      if(!c.number)return text(raw);
      // short numbers keep only the most significant bytes of a double
      bytes.fill(0);bytes.set(raw,little?8-c.width:0);const x=num.getFloat64(0,little);
      if(Number.isNaN(x))return null;
      const f=columns[i].format;return DATE.has(f)?stamp(x*86400,true):DATETIME.has(f)?stamp(x,false):x;
    }));
    return {encoding,compression:compression||'none',columns,values};
  }
  window.ConvertSas7bdat=async function(file,target){
    if(file.size>LIMIT)bad('This dataset is too large to read here.');
    const d=parse(new Uint8Array(await file.arrayBuffer()));
    if(target==='csv')return new Blob([d.columns.map(c=>cell(c.name)).join(',')+'\r\n',...d.values.map(r=>r.map(cell).join(',')+'\r\n')],{type:'text/csv'});
    // rows are arrays in column order, so repeated column names cannot overwrite each other
    return new Blob([JSON.stringify({encoding:d.encoding,compression:d.compression,columns:d.columns,rows:d.values.map(r=>r.map(x=>typeof x==='number'&&!Number.isFinite(x)?String(x):x))})],{type:'application/json'});
  };
})();
