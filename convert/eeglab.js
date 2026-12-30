// EEGLAB datasets (.set, MATLAB v5 to v7) with their samples inside, to CSV or JSON, with channel names and events.
(function(){
  const bad=m=>{throw new Error(m||'This EEGLAB dataset is damaged.');};
  const LIMIT=3e7;
  async function inflate(data){
    const stream=new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate'));
    const out=new Uint8Array(await new Response(stream).arrayBuffer());if(out.length>4e8)bad('This dataset is too large to convert here.');return out;
  }
  async function readMat(u8){
    const head=new TextDecoder('latin1').decode(u8.subarray(0,128));
    if(head.startsWith('MATLAB 7.3'))bad('This dataset was saved in MATLAB 7.3 (HDF5) format, which is not supported. In EEGLAB, turn off "save as v7.3" and save it again.');
    const mark=head.slice(126,128);if(u8.length<128||(mark!=='IM'&&mark!=='MI'))bad('This is not an EEGLAB dataset (.set files are MATLAB files; other programs use the same suffix for something else).');
    const le=mark==='IM';
    const view=b=>new DataView(b.buffer,b.byteOffset,b.byteLength);
    function element(b,o){
      if(o+8>b.length)bad('This dataset is cut off or damaged.');const v=view(b);let type=v.getUint32(o,le),size=v.getUint32(o+4,le),start=o+8,next;
      if(type>>>16){size=type>>>16;type&=0xffff;start=o+4;next=o+8;}else next=type===15?start+size:start+size+((8-size%8)%8);
      if(start+size>b.length)bad('This dataset is cut off or damaged.');
      return {type,data:b.subarray(start,start+size),next};
    }
    const WIDTH={1:1,2:1,3:2,4:2,5:4,6:4,7:4,9:8,12:8,13:8};
    function numbers(e){
      const w=WIDTH[e.type];if(!w)bad();const n=e.data.length/w;if(n>LIMIT)bad('This dataset is too large to convert here (limit is 30 million values).');
      const v=view(e.data),out=new Float64Array(n),t=e.type;
      const get=t===1?o=>v.getInt8(o):t===2?o=>v.getUint8(o):t===3?o=>v.getInt16(o,le):t===4?o=>v.getUint16(o,le):t===5?o=>v.getInt32(o,le):t===6?o=>v.getUint32(o,le):t===7?o=>v.getFloat32(o,le):t===9?o=>v.getFloat64(o,le):t===12?o=>Number(v.getBigInt64(o,le)):o=>Number(v.getBigUint64(o,le));
      for(let i=0;i<n;i++)out[i]=get(i*w);return out;
    }
    let cells=0;
    function matrix(b,depth){
      if(depth>12||++cells>2e6)bad('This dataset is too deeply nested or too large to convert here.');
      if(!b.length)return {name:'',value:null};
      let e=element(b,0);const flags=view(e.data).getUint32(0,le),kind=flags&255;
      const read=()=>{e=element(b,e.next);return e;};
      if(kind===17||kind===16)return {name:'',value:null};
      const dims=numbers(read()),name=new TextDecoder().decode(read().data),count=dims.reduce((a,x)=>a*x,1);
      if(kind===1){if(count>1e6)bad();return {name,value:Array.from({length:count},()=>matrix(read().data,depth+1).value)};}
      if(kind===2||kind===3){
        if(kind===3)read();
        const len=numbers(read())[0],raw=read().data,fields=[];
        for(let i=0;len&&i<raw.length;i+=len)fields.push(new TextDecoder().decode(raw.subarray(i,i+len)).replace(/\0.*$/s,''));
        if(count*fields.length>2e6)bad('This dataset is too large to convert here.');
        const items=Array.from({length:count},()=>Object.fromEntries(fields.map(f=>[f,matrix(read().data,depth+1).value])));
        return {name,value:{struct:items}};
      }
      if(kind===4){
        const d=read(),chars=d.type===16?new TextDecoder().decode(d.data):d.type===17?new TextDecoder(le?'utf-16le':'utf-16be').decode(d.data):String.fromCharCode(...numbers(d));
        return {name,value:chars};
      }
      if(kind<6||kind>15)return {name,value:null};
      const values=numbers(read());if(values.length!==count)bad();
      return {name,value:{dims:Array.from(dims),values}};
    }
    const vars={};
    for(let o=128;o+8<=u8.length;){
      const e=element(u8,o);o=e.next;let body=e;
      if(e.type===15)body=element(await inflate(e.data),0);
      if(body.type!==14)continue;
      const m=matrix(body.data,0);if(m.name)vars[m.name]=m.value;
    }
    return vars;
  }
  const scalar=x=>x&&x.values&&x.values.length?x.values[0]:undefined;
  const plain=x=>typeof x==='string'?x:x&&x.values?(x.values.length===1?x.values[0]:x.values.length?Array.from(x.values):null):null;
  async function read(u8){
    const vars=await readMat(u8);
    const eeg=vars.EEG&&vars.EEG.struct?vars.EEG.struct[0]:vars;
    if(!eeg||eeg.data===undefined||!scalar(eeg.srate))bad('This MATLAB file is not an EEGLAB dataset (no data and sampling rate inside).');
    if(typeof eeg.data==='string')bad('The samples of this dataset are in a separate file ('+eeg.data+'), so the .set alone cannot be converted. In EEGLAB, save it as a single file and try again.');
    const data=eeg.data;if(!data||!data.values)bad();
    const nch=data.dims[0],trials=scalar(eeg.trials)||1,pnts=scalar(eeg.pnts)||data.values.length/nch/trials;
    if(!(nch>0&&pnts>0&&nch*pnts*trials===data.values.length))bad('The size of the samples does not match the description in this dataset.');
    const srate=scalar(eeg.srate),xmin=scalar(eeg.xmin)||0;
    const locs=eeg.chanlocs&&eeg.chanlocs.struct||[];
    const labels=Array.from({length:nch},(_,i)=>locs[i]&&typeof locs[i].labels==='string'&&locs[i].labels?locs[i].labels:'channel_'+(i+1));
    const events=(eeg.event&&eeg.event.struct||[]).map(ev=>{
      const o={};for(const k of Object.keys(ev))o[k]=plain(ev[k]);
      if(typeof o.latency==='number'){let s=o.latency-1;if(trials>1){o.epoch=o.epoch||Math.floor(s/pnts)+1;s-=(o.epoch-1)*pnts;}o.time_s=Number((xmin+s/srate).toPrecision(12));}
      return o;});
    return {nch,pnts,trials,srate,xmin,labels,values:data.values,events};
  }
  const q=x=>{if(x===null||x===undefined)return '';if(typeof x==='number')return String(x);let s=Array.isArray(x)?x.join(' '):String(x);if(/^[=+\-@\t\r]/.test(s)&&Number.isNaN(Number(s)))s="'"+s;return /[",\r\n]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s;};
  const tidy=x=>Number.isFinite(x)?String(Number(x.toPrecision(9))):'';
  window.ConvertEeglab=async function(file,target){
    if(file.size>150*1024*1024)bad('This file is too large to convert here.');
    const d=await read(new Uint8Array(await file.arrayBuffer())),base=file.name.replace(/\.[^.]+$/,'');
    if(target==='json'){
      const parts=['{"sampling_rate_hz":'+d.srate+',"unit":"uV","epochs":'+d.trials+',"samples_per_epoch":'+d.pnts+',"first_time_s":'+d.xmin+',"channels":['];
      for(let c=0;c<d.nch;c++){const out=new Array(d.pnts*d.trials);for(let i=0;i<out.length;i++){const x=d.values[c+d.nch*i];out[i]=Number.isFinite(x)?Number(x.toPrecision(9)):null;}parts.push((c?',\n':'\n')+JSON.stringify({label:d.labels[c],values:out}));}
      parts.push('\n],"events":'+JSON.stringify(d.events)+'}\n');return new Blob(parts,{type:'application/json'});
    }
    const used=new Set(['time_s','epoch']),head=d.labels.map(l=>{let n=l+' [uV]',m=n,k=2;while(used.has(m))m=n+'_'+k++;used.add(m);return m;});
    const epoched=d.trials>1,out=[[...(epoched?['epoch']:[]),'time_s',...head].map(q).join(',')+'\r\n'];let s='';
    for(let t=0;t<d.trials;t++)for(let i=0;i<d.pnts;i++){
      s+=(epoched?(t+1)+',':'')+tidy(d.xmin+i/d.srate);const at=d.nch*(t*d.pnts+i);for(let c=0;c<d.nch;c++)s+=','+tidy(d.values[at+c]);s+='\r\n';if(s.length>65536){out.push(s);s='';}}
    out.push(s);
    const data={name:base+'.csv',blob:new Blob(out,{type:'text/csv'})};
    if(!d.events.length)return data.blob;
    const keys=[...new Set(d.events.flatMap(Object.keys))];
    return {multi:[data,{name:base+'-events.csv',blob:new Blob([keys.map(q).join(',')+'\r\n'+d.events.map(e=>keys.map(k=>q(e[k])).join(',')).join('\r\n')+'\r\n'],{type:'text/csv'})}]};
  };
})();
