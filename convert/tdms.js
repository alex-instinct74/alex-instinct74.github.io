// NI LabVIEW / DIAdem TDMS measurement files to CSV or JSON
(function(){
  const bad=m=>{throw Error(m||'This is not a readable TDMS file.');};
  const SIZE={1:1,2:2,3:4,4:8,5:1,6:2,7:4,8:8,9:4,10:8,0x19:4,0x1a:8,0x21:1,0x44:16,0x08000c:8,0x10000d:16};
  const DAQ_TYPE=[5,1,6,2,7,3];// DAQmx scaler codes mapped to TDMS type codes
  const LIMIT=4000000;
  const float32=x=>{if(!Number.isFinite(x))return x;for(let d=6;d<9;d++){const s=+x.toPrecision(d);if(Math.fround(s)===x)return s;}return +x.toPrecision(9);};
  function read(buf){
    const u=new Uint8Array(buf),v=new DataView(buf),utf=new TextDecoder();
    let le=true;
    const u32=p=>v.getUint32(p,le),u64=p=>Number(v.getBigUint64(p,le));
    function value(type,p){
      switch(type){
        case 1:return v.getInt8(p);case 2:return v.getInt16(p,le);case 3:return v.getInt32(p,le);
        case 4:{const n=v.getBigInt64(p,le);return Number.isSafeInteger(Number(n))?Number(n):String(n);}
        case 5:return v.getUint8(p);case 6:return v.getUint16(p,le);case 7:return v.getUint32(p,le);
        case 8:{const n=v.getBigUint64(p,le);return Number.isSafeInteger(Number(n))?Number(n):String(n);}
        case 9:case 0x19:return float32(v.getFloat32(p,le));case 10:case 0x1a:return v.getFloat64(p,le);
        case 0x21:return v.getUint8(p)!==0;
        case 0x44:{// seconds since 1904 plus a binary fraction of a second
          const frac=v.getBigUint64(le?p:p+8,le),sec=v.getBigInt64(le?p+8:p,le);
          const micro=Number((frac*1000000n)>>64n),ms=(Number(sec)-2082844800)*1000+Math.floor(micro/1000),d=new Date(ms);
          if(isNaN(d))return '';return d.toISOString().slice(0,-1)+String(micro%1000).padStart(3,'0')+'Z';}
        case 0x08000c:return complex(float32(v.getFloat32(p,le)),float32(v.getFloat32(p+4,le)));
        case 0x10000d:return complex(v.getFloat64(p,le),v.getFloat64(p+8,le));
      }
      bad('This file uses a data type that is not supported here.');
    }
    const complex=(r,i)=>r+(i<0||Object.is(i,-0)?'':'+')+i+'i';
    const objects=new Map();let order=[],p=0,total=0,segments=0;
    const object=path=>{let o=objects.get(path);if(!o){o={path,properties:{},data:[],index:null};objects.set(path,o);}return o;};
    while(p+28<=u.length){
      const tag=utf.decode(u.subarray(p,p+4));
      if(tag!=='TDSm'){if(!segments)bad();break;}
      const toc=v.getUint32(p+4,true);le=!(toc&64);
      const nextRaw=v.getBigUint64(p+12,le),rawOff=u64(p+20),start=p+28;
      const end=nextRaw===0xffffffffffffffffn?u.length:Math.min(u.length,start+Number(nextRaw));
      segments++;
      if(toc&4)order=[];
      if(toc&2){
        let q=start;
        const str=()=>{const n=u32(q);q+=4;if(q+n>u.length)bad('This TDMS file is cut off or damaged.');const s=utf.decode(u.subarray(q,q+n));q+=n;return s;};
        const count=u32(q);q+=4;
        for(let i=0;i<count;i++){
          const o=object(str()),head=u32(q);q+=4;let has=true;
          if(head===0xffffffff)has=false;
          else if(head===0){if(!o.index)bad('This TDMS file is missing a data description.');}
          else if(head===0x1269||head===0x1369){
            const digital=head===0x1369;q+=8;const n=u64(q);q+=8;
            const scalers=[];const ns=u32(q);q+=4;
            for(let s=0;s<ns;s++){const code=u32(q),buffer=u32(q+4),offset=u32(q+8);q+=digital?17:20;scalers.push({code,buffer,offset});}
            const widths=[];const nw=u32(q);q+=4;for(let w=0;w<nw;w++,q+=4)widths.push(u32(q));
            if(scalers.length!==1)bad('This DAQmx recording combines several raw scalers per channel, which is not supported here.');
            o.index={daqmx:true,digital,n,widths,...scalers[0]};
          }else{
            const type=u32(q),n=u64(q+8);q+=16;let bytes;
            if(type===0x20){bytes=u64(q);q+=8;}
            else{if(!(type in SIZE))bad('This file uses a data type that is not supported here.');bytes=n*SIZE[type];}
            o.index={type,n,bytes};
          }
          const np=u32(q);q+=4;
          for(let k=0;k<np;k++){const name=str(),type=u32(q);q+=4;if(type===0x20)o.properties[name]=str();else if(type===0){o.properties[name]=null;}else{o.properties[name]=value(type,q);q+=SIZE[type];}}
          const at=order.findIndex(e=>e.o===o);
          if(at<0)order.push({o,has,index:o.index});else order[at]={o,has,index:o.index};
        }
      }
      if(toc&8){
        const list=order.filter(e=>e.has&&e.index&&e.index.n);
        let q=start+rawOff;
        const push=(o,x)=>{if(++total>LIMIT)bad('This recording holds too many samples to convert here.');o.data.push(x);};
        if(list.length&&list[0].index.daqmx){
          const widths=list[0].index.widths,rows=[];
          for(const e of list){if(!e.index.daqmx)bad('This file mixes DAQmx and ordinary data, which is not supported here.');rows[e.index.buffer]=Math.max(rows[e.index.buffer]||0,e.index.n);}
          const chunk=widths.reduce((a,w,i)=>a+w*(rows[i]||0),0);
          for(;chunk&&q<end;q+=chunk){
            let base=q;
            widths.forEach((w,b)=>{
              for(const e of list.filter(e=>e.index.buffer===b)){
                const x=e.index;e.o.raw=true;
                for(let r=0;r<x.n;r++){
                  if(x.digital){const at=base+r*w+Math.floor(x.offset/8);if(at<end)push(e.o,(u[at]>>(x.offset%8))&1);}
                  else{const type=DAQ_TYPE[x.code];if(!type)bad('This DAQmx sample type is not supported here.');const at=base+r*w+x.offset;if(at+SIZE[type]<=end)push(e.o,value(type,at));}
                }
              }
              base+=w*(rows[b]||0);
            });
          }
        }else if(toc&32){
          const row=list.reduce((a,e)=>{if(e.index.type===0x20)bad('Interleaved text data is not supported here.');return a+SIZE[e.index.type];},0);
          for(;row&&q+row<=end;)for(const e of list){push(e.o,value(e.index.type,q));q+=SIZE[e.index.type];e.o.type=e.index.type;}
        }else{
          const chunk=list.reduce((a,e)=>a+e.index.bytes,0);
          while(chunk&&q<end){
            for(const e of list){
              const {type,n,bytes}=e.index;e.o.type=type;
              if(type===0x20){
                const text=q+n*4;let from=0;
                for(let i=0;i<n&&q+i*4+4<=end;i++){const to=u32(q+i*4);if(text+to>end)break;push(e.o,utf.decode(u.subarray(text+from,text+to)));from=to;}
              }else for(let i=0;i<n&&q+(i+1)*SIZE[type]<=end;i++)push(e.o,value(type,q+i*SIZE[type]));
              q+=bytes;
            }
          }
        }
      }
      if(end<=p)break;p=end;
    }
    if(!segments)bad();
    return objects;
  }
  const parts=path=>(path.match(/'(?:[^']|'')*'/g)||[]).map(s=>s.slice(1,-1).replace(/''/g,"'"));
  // apply the NI scaling stored with raw acquisition channels
  function scale(channel,group,root){
    const props=[channel,group,root].map(o=>o&&o.properties).find(p=>p&&p.NI_Number_Of_Scales&&p.NI_Scaling_Status!=='scaled');
    if(!props)return channel.data;
    const count=props.NI_Number_Of_Scales;
    function apply(i){
      const k='NI_Scale['+i+']_',kind=props[k+'Scale_Type'];
      if(kind===undefined)return channel.data;
      const source=props[k+(kind==='Linear'?'Linear':'Polynomial')+'_Input_Source'];
      const input=source===undefined||source===0xffffffff?channel.data:apply(source);
      if(kind==='Linear'){const m=props[k+'Linear_Slope'],b=props[k+'Linear_Y_Intercept'];return input.map(x=>x*m+b);}
      if(kind==='Polynomial'){const c=[];for(let j=0;j<(props[k+'Polynomial_Coefficients_Size']??4);j++)c.push(props[k+'Polynomial_Coefficients['+j+']']??0);return input.map(x=>c.reduceRight((a,cj)=>a*x+cj,0));}
      bad('This recording uses '+kind+' sensor scaling, which is not supported here yet.');
    }
    return apply(count-1);
  }
  function collect(objects){
    const root=objects.get('/'),groups=new Map();
    const group=name=>{if(!groups.has(name))groups.set(name,{name,properties:{},channels:[]});return groups.get(name);};
    for(const o of objects.values()){
      const path=parts(o.path);
      if(path.length===1)group(path[0]).properties=o.properties;
      else if(path.length===2)group(path[0]).channels.push({name:path[1],properties:o.properties,data:scale(o,objects.get("/'"+path[0].replace(/'/g,"''")+"'"),root)});
    }
    return {properties:root?root.properties:{},groups:[...groups.values()]};
  }
  window.ConvertTdms=async function(file,target){
    if(file.size>100*1024*1024)bad('This file is too large to convert here.');
    let d;try{d=collect(read(await file.arrayBuffer()));}catch(e){if(e instanceof RangeError)bad('This TDMS file is cut off or damaged.');throw e;}
    if(target==='json'){
      const clean=(k,x)=>typeof x==='number'&&!Number.isFinite(x)?String(x):x;
      return new Blob([JSON.stringify(d,clean)+'\n'],{type:'application/json'});
    }
    const channels=d.groups.flatMap(g=>g.channels.map(c=>({...c,title:g.name+'/'+c.name+(c.properties.unit_string?' ['+c.properties.unit_string+']':'')}))).filter(c=>c.data.length);
    if(!channels.length)bad('This TDMS file has no channel data. Choose JSON to see its properties.');
    if(channels.length>16384)bad('This file has too many channels for one table. Choose JSON instead.');
    const rows=channels.reduce((m,c)=>Math.max(m,c.data.length),0);
    if(rows*channels.length>12000000)bad('The channel lengths differ too much for one table. Choose JSON instead.');
    // waveforms sharing one timebase get a time column
    const step=channels[0].properties.wf_increment,offset=channels[0].properties.wf_start_offset||0,began=channels[0].properties.wf_start_time;
    const timed=typeof step==='number'&&step>0&&channels.every(c=>c.properties.wf_increment===step&&(c.properties.wf_start_offset||0)===offset&&c.properties.wf_start_time===began);
    const q=x=>{if(x===undefined)return '';if(typeof x!=='string')return String(x);let s=x;if(/^[=+\-@\t\r]/.test(s)&&!/^[+-]?[\d.eE+\-]+i?$/.test(s))s="'"+s;return /[",\r\n]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s;};
    const out=[[...(timed?['time_s']:[]),...channels.map(c=>q(c.title))].join(',')+'\r\n'];
    for(let i=0;i<rows;i++)out.push([...(timed?[+(offset+i*step).toPrecision(12)]:[]),...channels.map(c=>q(c.data[i]))].join(',')+'\r\n');
    return new Blob(out,{type:'text/csv'});
  };
})();
