// SPSS (.sav, .zsav) and Stata (.dta) datasets, read on this device
(function(){
  const LIMIT=100*1024*1024,CELLS=3000000;
  const bad=()=>{throw Error('This statistics file is damaged or cut off.');};
  const iso=ms=>{const d=new Date(ms);if(isNaN(d))return null;const s=d.toISOString();return s.endsWith('T00:00:00.000Z')?s.slice(0,10):s.slice(0,19).replace('T',' ')+(d.getUTCMilliseconds()?'.'+s.slice(20,23):'');};
  const clock=sec=>{const neg=sec<0;sec=Math.abs(sec);const h=Math.floor(sec/3600),m=Math.floor(sec%3600/60),s=Math.floor(sec%60);return (neg?'-':'')+[h,m,s].map(x=>String(x).padStart(2,'0')).join(':');};
  const decoder=label=>{try{return new TextDecoder(label);}catch{return new TextDecoder('windows-1252');}};
  function reader(u8){
    const v=new DataView(u8.buffer,u8.byteOffset,u8.byteLength);
    const r={o:0,le:true,u8,v,
      need(n){if(n<0||r.o+n>u8.length)bad();const at=r.o;r.o+=n;return at;},
      bytes(n){const at=r.need(n);return u8.subarray(at,at+n);},
      b(){return u8[r.need(1)];},
      u16(){return v.getUint16(r.need(2),r.le);},
      u32(){return v.getUint32(r.need(4),r.le);},
      i32(){return v.getInt32(r.need(4),r.le);},
      u64(){const x=Number(v.getBigUint64(r.need(8),r.le));if(!Number.isSafeInteger(x))bad();return x;},
      f64(){return v.getFloat64(r.need(8),r.le);}};
    return r;
  }
  /* ---------- SPSS ---------- */
  async function inflate(bytes){
    return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer());
  }
  async function sav(u8){
    const r=reader(u8),magic=String.fromCharCode(...u8.subarray(0,4));
    if(magic!=='$FL2'&&magic!=='$FL3')throw Error('This is not an SPSS .sav file.');
    r.o=64;const layout=r.v.getInt32(64,true);r.le=layout===2||layout===3;r.o+=4;
    r.i32();const compression=r.i32();r.i32();const ncases=r.i32(),bias=r.f64();r.need(9+8+64+3);
    const slots=[],vars=[],labelSets=[],longNames={},veryLong={};let encoding='';
    const pad=n=>r.need((4-n%4)%4);
    for(;;){
      const type=r.i32();
      if(type===2){
        const width=r.i32(),hasLabel=r.i32(),missing=r.i32(),print=r.i32();r.i32();const name=r.bytes(8);
        let label=null;if(hasLabel){const n=r.i32();label=r.bytes(n);pad(n);}
        const miss=[];for(let i=0;i<Math.abs(missing);i++)miss.push(r.bytes(8));
        if(width>=0){const x={name,label,width,format:(print>>16)&255,slot:slots.length,values:null};vars.push(x);slots.push(x);}else slots.push(null);
      }else if(type===3){
        const n=r.i32();if(n<0||n>200000)bad();const entries=[];
        for(let i=0;i<n;i++){const value=r.bytes(8),len=r.b(),text=r.bytes(len);r.need((8-(len+1)%8)%8);entries.push([value,text]);}
        if(r.i32()!==4)bad();const k=r.i32(),targets=[];for(let i=0;i<k;i++)targets.push(r.i32()-1);
        labelSets.push({entries,targets});
      }else if(type===6){const n=r.i32();r.need(n*80);}
      else if(type===7){
        const sub=r.i32(),size=r.i32(),count=r.i32(),data=r.bytes(size*count);
        if(sub===3&&data.length>=32){const code=new DataView(data.buffer,data.byteOffset).getInt32(28,r.le);if(!encoding)encoding={65001:'utf-8',1250:'windows-1250',1251:'windows-1251',1252:'windows-1252',1253:'windows-1253',1254:'windows-1254',1255:'windows-1255',1256:'windows-1256',932:'shift_jis',936:'gbk',949:'euc-kr',950:'big5'}[code]||'';}
        else if(sub===20)encoding=new TextDecoder().decode(data);
        else if(sub===13)longNames.raw=data;
        else if(sub===14)veryLong.raw=data;
      }else if(type===999){r.i32();break;}
      else bad();
    }
    const dec=decoder(encoding||'windows-1252'),text=b=>dec.decode(b).replace(/\ufffd+(?=[ \0]*$)/,'').replace(/[ \0]+$/,'');
    const long={},big={};
    if(longNames.raw)for(const p of dec.decode(longNames.raw).split('\t')){const i=p.indexOf('=');if(i>0)long[p.slice(0,i).replace(/\ufffd/g,'').toUpperCase()]=p.slice(i+1);}
    if(veryLong.raw)for(const p of dec.decode(veryLong.raw).split(/\0\t|\t/)){const i=p.indexOf('=');if(i>0)big[p.slice(0,i).replace(/\ufffd/g,'').toUpperCase()]=parseInt(p.slice(i+1),10);}
    for(const x of vars)x.short=text(x.name);
    // strings longer than 255 bytes are stored as several neighbouring variables
    const columns=[];
    for(let i=0;i<vars.length;i++){
      const x=vars[i],len=big[x.short.toUpperCase()],parts=len?Math.ceil(len/252):1;
      columns.push({...x,parts:vars.slice(i,i+parts),length:len||x.width,name:long[x.short.toUpperCase()]||x.short,label:x.label?text(x.label):''});
      i+=parts-1;
    }
    if(!columns.length)bad();
    let data=u8.subarray(r.o);
    if(compression===2){
      const zoff=r.u64(),trailer=r.u64();r.u64();if(trailer+24>u8.length||zoff>u8.length)bad();
      r.o=trailer+16;r.i32();const n=r.i32();if(n<0||n>100000)bad();
      const chunks=[];let total=0;
      for(let i=0;i<n;i++){r.u64();const at=r.u64();r.i32();const size=r.i32();if(at+size>u8.length)bad();const out=await inflate(u8.subarray(at,at+size));total+=out.length;if(total>4*LIMIT)throw Error('This dataset is too large to convert here.');chunks.push(out);}
      data=new Uint8Array(total);let o=0;for(const c of chunks){data.set(c,o);o+=c.length;}
    }else if(compression!==0&&compression!==1)throw Error('This SPSS compression type is not supported.');
    const d=reader(data);d.le=r.le;
    let codes=null,ci=8,ended=false;
    const spaces=new Uint8Array(8).fill(32);
    // returns the next 8-byte slot: a number, null for missing, or raw bytes
    const next=numeric=>{
      if(compression===0){if(d.o+8>data.length){ended=true;return null;}if(!numeric)return d.bytes(8);const x=d.f64();return x===-Number.MAX_VALUE?null:x;}
      for(;;){
        if(ci===8){if(d.o+8>data.length){ended=true;return null;}codes=d.bytes(8);ci=0;}
        const c=codes[ci++];
        if(c===0)continue;
        if(c===252){ended=true;return null;}
        if(c===253){if(!numeric)return d.bytes(8);const x=d.f64();return x===-Number.MAX_VALUE?null:x;}
        if(c===254)return spaces;
        if(c===255)return null;
        return c-bias;
      }
    };
    const EPOCH=Date.UTC(1582,9,14),DATE=[20,23,24,38,39],STAMP=[22,41],TIME=[21,25];
    const value=(x,format)=>x===null?null:DATE.includes(format)||STAMP.includes(format)?iso(EPOCH+x*1000):TIME.includes(format)?clock(x):x;
    const rows=[];
    while(ncases<0||rows.length<ncases){
      const row=[];let started=false;
      for(const col of columns){
        if(col.width===0){const x=next(true);if(ended)break;started=true;row.push(value(x,col.format));}
        else{
          const chunks=[];let left=col.length;
          for(const part of col.parts){const n=Math.ceil(part.width/8),bytes=new Uint8Array(n*8);for(let i=0;i<n;i++){const x=next(false);if(ended)break;started=true;bytes.set(x||spaces,i*8);}
            const take=Math.min(left,part.width,255);chunks.push(bytes.subarray(0,take));left-=take;}
          if(ended)break;
          const all=new Uint8Array(chunks.reduce((a,c)=>a+c.length,0));let o=0;for(const c of chunks){all.set(c,o);o+=c.length;}
          row.push(text(all));
        }
      }
      if(ended){if(ncases>=0||(started&&row.length))bad();break;}
      rows.push(row);if(rows.length*columns.length>CELLS)throw Error('This dataset has more than 3,000,000 values.');
    }
    for(const set of labelSets)for(const col of columns)if(set.targets.includes(col.slot)){
      col.values={};for(const [raw,label] of set.entries){const key=col.width===0?String(value(new DataView(raw.buffer,raw.byteOffset).getFloat64(0,r.le),col.format)):text(raw.subarray(0,col.width));col.values[key]=text(label);}
    }
    return {variables:columns.map(c=>({name:c.name,label:c.label,valueLabels:c.values||undefined})),rows};
  }
  /* ---------- Stata ---------- */
  function dta(u8){
    const r=reader(u8),tagged=u8[0]===60;
    let version,nvar,nobs,types,names,formats,labelNames,labels,dataAt,strlAt,valueAt;
    const latin=()=>decoder(version>=118?'utf-8':'windows-1252');
    let dec;const zstr=b=>{let n=b.indexOf(0);return dec.decode(n<0?b:b.subarray(0,n));};
    const fixed=(count,width)=>Array.from({length:count},()=>zstr(r.bytes(width)));
    const tag=name=>{const s=String.fromCharCode(...r.bytes(name.length));if(s!==name)bad();};
    if(tagged){
      tag('<stata_dta><header><release>');version=+String.fromCharCode(...r.bytes(3));
      if(![117,118,119].includes(version))throw Error('This Stata file version is not supported.');
      tag('</release><byteorder>');r.le=String.fromCharCode(...r.bytes(3))==='LSF';
      tag('</byteorder><K>');nvar=version===119?r.u32():r.u16();tag('</K><N>');nobs=version===117?r.u32():r.u64();
      tag('</N><label>');r.need(version===117?r.b():r.u16());tag('</label><timestamp>');r.need(r.b());tag('</timestamp></header><map>');
      // sections follow one another; some writers leave the offset map empty, so read in order
      r.need(14*8);tag('</map>');dec=latin();
      const w=version===117?[33,49,33,81]:[129,57,129,321];
      tag('<variable_types>');types=Array.from({length:nvar},()=>{const t=r.u16();return t>=1&&t<=2045?{str:t}:t===32768?{strl:true}:{65526:{n:'d'},65527:{n:'f'},65528:{n:'l'},65529:{n:'i'},65530:{n:'b'}}[t]||bad();});tag('</variable_types>');
      tag('<varnames>');names=fixed(nvar,w[0]);tag('</varnames><sortlist>');r.need((nvar+1)*(version===119?4:2));
      tag('</sortlist><formats>');formats=fixed(nvar,w[1]);tag('</formats><value_label_names>');labelNames=fixed(nvar,w[2]);tag('</value_label_names><variable_labels>');labels=fixed(nvar,w[3]);
      tag('</variable_labels><characteristics>');
      while(String.fromCharCode(...u8.subarray(r.o,r.o+4))==='<ch>'){r.o+=4;r.need(r.u32());tag('</ch>');}
      tag('</characteristics><data>');dataAt=r.o;
      r.need(nobs*types.reduce((a,t)=>a+(t.str?t.str:t.strl?8:{b:1,i:2,l:4,f:4,d:8}[t.n]),0));tag('</data>');strlAt=r.o;
    }else{
      version=u8[0];if(![113,114,115].includes(version))throw Error(u8[0]<113&&u8[0]>100?'This Stata file is from a version older than 8, which is not supported.':'This is not a Stata .dta file.');
      r.o=1;r.le=r.b()===2;r.need(2);nvar=r.u16();nobs=r.u32();dec=latin();r.need(81+18);
      types=Array.from({length:nvar},()=>{const t=r.b();return t<=244?{str:t}:{251:{n:'b'},252:{n:'i'},253:{n:'l'},254:{n:'f'},255:{n:'d'}}[t]||bad();});
      names=fixed(nvar,33);r.need(2*(nvar+1));formats=fixed(nvar,version===113?12:49);labelNames=fixed(nvar,33);labels=fixed(nvar,81);
      for(;;){const t=r.b(),n=r.u32();if(!t&&!n)break;r.need(n);}
      dataAt=r.o;
    }
    if(!nvar)bad();if(nobs*nvar>CELLS)throw Error('This dataset has more than 3,000,000 values.');
    const strls=new Map();
    if(tagged){
      r.o=strlAt;tag('<strls>');
      while(String.fromCharCode(...u8.subarray(r.o,r.o+3))==='GSO'){
        r.o+=3;const v=r.u32(),o=version===117?r.u32():r.u64(),t=r.b(),n=r.u32();let b=r.bytes(n);if(t===130&&b[n-1]===0)b=b.subarray(0,n-1);strls.set(v+':'+o,dec.decode(b));
      }
      valueAt=r.o;
    }
    const size={b:1,i:2,l:4,f:4,d:8},base=Date.UTC(1960,0,1);
    const stata=(x,fmt)=>{
      const m=/^%-?(t?)([cdwmqhy])/.exec(fmt);if(!m||(!m[1]&&m[2]!=='d'))return x;
      const k=m[2];
      if(k==='d')return iso(base+x*86400000);
      if(k==='c')return iso(base+x);
      const n=Math.floor(x),per={w:52,m:12,q:4,h:2}[k];
      if(k==='y')return n;
      const year=1960+Math.floor(n/per),p=((n%per)+per)%per+1;
      return year+(k==='m'?'-'+String(p).padStart(2,'0'):k+p);
    };
    r.o=dataAt;const rows=[];
    for(let i=0;i<nobs;i++){
      const row=[];
      for(let j=0;j<nvar;j++){
        const t=types[j];
        if(t.str){row.push(zstr(r.bytes(t.str)));continue;}
        if(t.strl){
          const at=r.need(8);let v,o;
          if(version===117){v=r.v.getUint32(at,r.le);o=r.v.getUint32(at+4,r.le);}
          else{const all=r.v.getBigUint64(at,r.le),vb=version===118?16n:24n;v=Number(r.le?all&((1n<<vb)-1n):all>>(64n-vb));o=Number(r.le?all>>vb:all&((1n<<(64n-vb))-1n));}
          row.push(v||o?strls.get(v+':'+o)??bad():'');continue;
        }
        const at=r.need(size[t.n]);let x,missing;
        if(t.n==='b'){x=r.v.getInt8(at);missing=x>100;}
        else if(t.n==='i'){x=r.v.getInt16(at,r.le);missing=x>32740;}
        else if(t.n==='l'){x=r.v.getInt32(at,r.le);missing=x>2147483620;}
        else if(t.n==='f'){x=r.v.getFloat32(at,r.le);missing=x>=2**127||x!==x;}
        else{x=r.v.getFloat64(at,r.le);missing=x>=2**1023||x!==x;}
        row.push(missing?null:stata(x,formats[j]));
      }
      rows.push(row);
    }
    const sets={};
    if(tagged){r.o=valueAt;tag('</strls><value_labels>');}
    while(tagged?String.fromCharCode(...u8.subarray(r.o,r.o+5))==='<lbl>':r.o+4<u8.length){
      if(tagged)r.o+=5;
      const len=r.u32(),name=zstr(r.bytes(version>=118?129:33));r.need(3);const end=r.o+len;
      const n=r.u32(),tl=r.u32();if(n>200000)bad();
      const offs=Array.from({length:n},()=>r.u32()),vals=Array.from({length:n},()=>r.i32()),txt=r.bytes(tl);
      sets[name]={};for(let i=0;i<n;i++)if(vals[i]<=2147483620)sets[name][vals[i]]=zstr(txt.subarray(offs[i]));
      r.o=end;if(tagged)tag('</lbl>');
    }
    return {variables:names.map((name,i)=>({name,label:labels[i],valueLabels:sets[labelNames[i]]})),rows};
  }
  const cell=v=>{if(v===null)return '';const n=typeof v==='number';v=String(v);if(!n&&/^[=+@\t\r]|^-(?![\d.])/.test(v))v="'"+v;return /[",\r\n]/.test(v)?'"'+v.replace(/"/g,'""')+'"':v;};
  window.ConvertStats=async function(file,ext,target){
    if(file.size>LIMIT)throw Error('Statistics files are limited to 100 MB.');
    const u8=new Uint8Array(await file.arrayBuffer()),d=ext==='dta'?dta(u8):await sav(u8);
    if(target==='json')return new Blob([JSON.stringify({variables:d.variables,rows:d.rows})+'\n'],{type:'application/json'});
    return new Blob([[d.variables.map(v=>v.name),...d.rows].map(row=>row.map(cell).join(',')).join('\r\n')+'\r\n'],{type:'text/csv'});
  };
})();
