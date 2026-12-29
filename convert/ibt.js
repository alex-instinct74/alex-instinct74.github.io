// iRacing telemetry recordings (.ibt) to CSV, JSON or a GPX track
(function(){
  const bad=m=>{throw Error(m||'This is not a readable iRacing .ibt recording.');};
  const SIZE=[1,1,4,4,4,8],LIMIT=25e6;
  function read(buf){
    const u=new Uint8Array(buf),v=new DataView(buf),latin=new TextDecoder('windows-1252');
    if(u.length<144)bad();
    const h=Array.from({length:10},(_,i)=>v.getInt32(i*4,true));
    const [version,,tickRate,,infoLen,infoAt,numVars,varAt,numBuf,bufLen]=h,dataAt=v.getInt32(52,true);
    if(version!==2||!(numVars>0&&numVars<=4000)||!(bufLen>0)||!(varAt>=144)||varAt+numVars*144>u.length)bad();
    if(numBuf!==1)bad('This is a snapshot of live telemetry memory, not a saved recording. Saved .ibt files from the telemetry folder work.');
    if(!(dataAt>0&&dataAt<=u.length))bad('This recording is cut off or damaged.');
    const text=(p,n)=>{let e=p;while(e<p+n&&e<u.length&&u[e])e++;return latin.decode(u.subarray(p,e));};
    const vars=[];
    for(let i=0;i<numVars;i++){
      const p=varAt+144*i,type=v.getInt32(p,true),offset=v.getInt32(p+4,true),count=v.getInt32(p+8,true);
      if(!(type>=0&&type<=5)||!(count>0)||offset<0||offset+count*SIZE[type]>bufLen)bad('A channel description in this recording is damaged.');
      vars.push({type,offset,count,name:text(p+16,32),description:text(p+48,64),unit:text(p+112,32)});
    }
    const records=Math.floor((u.length-dataAt)/bufLen);
    if(!records)bad('This recording holds no samples.');
    const started=Number(v.getBigInt64(112,true));
    return {u,v,vars,records,dataAt,bufLen,tickRate,started,startTime:v.getFloat64(120,true),endTime:v.getFloat64(128,true),laps:v.getInt32(136,true),
      session:infoAt>0&&infoLen>0&&infoAt+infoLen<=u.length?text(infoAt,infoLen):''};
  }
  function value(d,x,row,i){
    const p=d.dataAt+row*d.bufLen+x.offset+i*SIZE[x.type],v=d.v;
    switch(x.type){
      case 0:return String.fromCharCode(d.u[p]);
      case 1:return d.u[p]?1:0;
      case 2:return v.getInt32(p,true);
      case 3:return v.getUint32(p,true);
      case 4:{const f=v.getFloat32(p,true);return Number.isFinite(f)?+f.toPrecision(9):null;}
      default:{const f=v.getFloat64(p,true);return Number.isFinite(f)?f:null;}
    }
  }
  // text channels are one string; other arrays become one column per element
  const columns=d=>d.vars.flatMap(x=>x.type===0?[{name:x.name,x,i:-1}]:Array.from({length:x.count},(_,i)=>({name:x.count>1?x.name+'_'+(i+1):x.name,x,i})));
  const cell=(d,c,row)=>{if(c.i>=0)return value(d,c.x,row,c.i);let s='';for(let i=0;i<c.x.count;i++){const ch=value(d,c.x,row,i);if(ch==='\0')break;s+=ch;}return s;};
  const q=x=>{if(x===null)return '';if(typeof x==='number')return String(x);let s=String(x);if(/^[=+\-@\t\r]/.test(s))s="'"+s;return /[",\r\n]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s;};
  function chunked(d,head,line,tail){
    const parts=[head];let chunk='';
    for(let r=0;r<d.records;r++){chunk+=line(r);if(chunk.length>1e6){parts.push(new Blob([chunk]));chunk='';}}
    parts.push(chunk,tail);return parts;
  }
  function gpx(d){
    const get=n=>d.vars.find(x=>x.name===n),lat=get('Lat'),lon=get('Lon'),alt=get('Alt'),time=get('SessionTime'),lap=get('Lap');
    if(!lat||!lon)bad('This recording has no position channels, so there is no track to draw.');
    let current=null,open=false,points=0;
    const body=chunked(d,'<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="Convert" xmlns="http://www.topografix.com/GPX/1/1">\n<trk><name>iRacing</name>\n',r=>{
      const y=value(d,lat,r,0),x=value(d,lon,r,0);
      if(y===null||x===null||(!y&&!x)||Math.abs(y)>90||Math.abs(x)>180)return '';
      let out='';const n=lap?value(d,lap,r,0):0;
      if(!open||n!==current){out+=(open?'</trkseg>\n':'')+'<trkseg>\n';open=true;current=n;}
      const ele=alt?value(d,alt,r,0):null,t=time&&d.started>0?value(d,time,r,0):null;
      points++;
      return out+'<trkpt lat="'+y.toFixed(8)+'" lon="'+x.toFixed(8)+'">'+(ele===null?'':'<ele>'+ele.toFixed(3)+'</ele>')+(t===null?'':'<time>'+new Date(Math.round((d.started+t-d.startTime)*1000)).toISOString()+'</time>')+'</trkpt>\n';
    },'');
    if(!points)bad('This recording has no position fixes, so there is no track to draw.');
    body.push('</trkseg>\n</trk>\n</gpx>\n');return body;
  }
  window.ConvertIbt=async function(file,target){
    if(file.size>250*1024*1024)bad('This file is too large to convert here.');
    let d;try{d=read(await file.arrayBuffer());}catch(e){if(e instanceof RangeError)bad('This recording is cut off or damaged.');throw e;}
    if(target==='gpx')return new Blob(gpx(d),{type:'application/gpx+xml'});
    const cols=columns(d);
    if(cols.length*d.records>LIMIT)bad('This recording is too long to write out as a table here. The GPX track still works.');
    if(target==='json'){
      const head=JSON.stringify({tick_rate_hz:d.tickRate,started_unix:d.started,session_time_start_s:d.startTime,session_time_end_s:d.endTime,laps:d.laps,session_info_yaml:d.session,
        channels:d.vars.map(x=>({name:x.name,unit:x.unit,description:x.description,count:x.count})),columns:cols.map(c=>c.name)}).slice(0,-1)+',"rows":[';
      return new Blob(chunked(d,head,r=>(r?',\n':'\n')+JSON.stringify(cols.map(c=>cell(d,c,r))),'\n]}\n'),{type:'application/json'});
    }
    const head=cols.map(c=>q(c.name+(c.x.unit?' ['+c.x.unit+']':''))).join(',')+'\r\n';
    return new Blob(chunked(d,head,r=>cols.map(c=>q(cell(d,c,r))).join(',')+'\r\n',''),{type:'text/csv'});
  };
})();
