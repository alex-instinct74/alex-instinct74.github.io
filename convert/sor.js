// OTDR fibre traces (.sor, Bellcore/Telcordia SR-4731 versions 1 and 2): trace CSV, events JSON or a plot
(function(){
  const bad=m=>{throw Error(m||'This is not a readable OTDR .sor trace.');};
  const C=299792.458/1e6; // km per microsecond
  function parse(buf){
    const v=new DataView(buf),u8=new Uint8Array(buf),dec=new TextDecoder();
    let p=0;
    const u16=()=>{const x=v.getUint16(p,true);p+=2;return x;},i16=()=>{const x=v.getInt16(p,true);p+=2;return x;};
    const u32=()=>{const x=v.getUint32(p,true);p+=4;return x;},i32=()=>{const x=v.getInt32(p,true);p+=4;return x;};
    const chars=n=>{if(p+n>u8.length)bad();const s=dec.decode(u8.subarray(p,p+n));p+=n;return s;};
    const str=()=>{const e=u8.indexOf(0,p);if(e<0)bad();const s=dec.decode(u8.subarray(p,e));p=e+1;return s.trim();};
    const format=dec.decode(u8.subarray(0,4))==='Map\0'?2:1;
    if(format===2)p=4;
    const version=u16()/100,mapSize=u32(),count=u16()-1;
    if(count<1||count>100)bad();
    const blocks={};let pos=mapSize;
    for(let i=0;i<count;i++){const name=str();u16();const size=u32();blocks[name]={pos,size};pos+=size;}
    const open=name=>{const b=blocks[name];if(!b)return false;p=b.pos;if(format===2&&str()!==name)bad();return true;};

    const general={};
    if(open('GenParams')){
      general.language=chars(2);general.cable_id=str();general.fiber_id=str();
      if(format===2)general.fiber_type=u16();
      general.wavelength_nm=u16();general.location_a=str();general.location_b=str();general.cable_code=str();
      general.build_condition=chars(2);general.user_offset=i32();if(format===2)general.user_offset_distance=i32();
      general.operator=str();general.comments=str();
    }
    const equipment={};
    if(open('SupParams'))for(const k of ['supplier','otdr','otdr_serial','module','module_serial','software','other'])equipment[k]=str();

    if(!open('FxdParams'))bad();
    const time=u32(),unit=chars(2),wavelength=u16()/10;i32();if(format===2)i32();
    if(u16()!==1)bad('Traces with more than one pulse width are not supported.');
    const pulse=u16(),spacing=u32()*1e-8,points=u32(),index=u32()*1e-5,backscatter=u16()*-0.1,averages=u32();
    if(!(index>1&&index<3)||!spacing)bad();
    const km=spacing*C/index,xscale=equipment.otdr==='OFL250'?0.1:1;
    // some instruments write the FxdParams wavelength ten times too small; GenParams holds the nominal value
    const acquisition={date:new Date(time*1000).toISOString(),units:unit,wavelength_nm:general.wavelength_nm||wavelength,pulse_width_ns:pulse,
      refractive_index:+index.toFixed(6),backscatter_db:+backscatter.toFixed(2),averages,points,resolution_m:km*1000*xscale};

    const events=[];let summary=null;
    if(open('KeyEvents')){
      const n=u16(),factor=1e-4*C/index,r=x=>+x.toFixed(3);
      for(let j=0;j<n;j++){
        const number=u16(),distance=r(u32()*factor),slope=r(i16()/1000),splice=r(i16()/1000),refl=r(i32()/1000),code=chars(8),m=/^(.)(.)9999/.exec(code);
        if(format===2)p+=20;
        events.push({number,distance_km:distance,type:m?({0:'loss/drop/gain',1:'reflection',2:'multiple'}[m[1]]||'unknown'):code,added_manually:!!m&&m[2]==='A',end_of_fiber:!!m&&m[2]==='E',code,
          slope_db_per_km:slope,splice_loss_db:splice,reflectance_db:refl,comment:str()});
      }
      const total=r(i32()/1000),start=r(i32()*factor),end=r(u32()*factor),orl=r(u16()/1000);
      summary={total_loss_db:total,loss_start_km:start,loss_end_km:end,optical_return_loss_db:orl};
    }

    if(!open('DataPts'))bad('This .sor file has no trace data.');
    const n=u32(),traces=i16();
    // event distances are measured from the user's zero point (e.g. after a launch lead), the trace from the instrument port
    const offset=+((general.user_offset||0)*1e-4*C/index).toFixed(3);if(offset)acquisition.user_offset_km=offset;
    if(traces!==1)bad('Files holding more than one trace are not supported.');
    u32();const scale=u16()/1000;
    if(!n||n>(u8.length-p)/2)bad('The trace data is cut off.');
    const raw=new Uint16Array(n);let max=0;
    for(let i=0;i<n;i++){raw[i]=u16();if(raw[i]>max)max=raw[i];}
    const trace=new Float64Array(n),step=km*xscale;
    for(let i=0;i<n;i++)trace[i]=(max-raw[i])*0.001*scale;
    return {format:'SR-4731 version '+version.toFixed(2),general,equipment,acquisition,events,summary,step,trace};
  }
  async function plot(d){
    const W=1600,H=900,L=90,R=30,T=50,B=70,c=document.createElement('canvas');c.width=W;c.height=H;
    const g=c.getContext('2d');g.fillStyle='#fff';g.fillRect(0,0,W,H);
    const n=d.trace.length,xmax=(n-1)*d.step||1;let ymax=0;for(const y of d.trace)if(y>ymax)ymax=y;ymax=Math.ceil(ymax/5)*5||5;
    const X=km=>L+km/xmax*(W-L-R),Y=db=>H-B-db/ymax*(H-T-B);
    g.font='18px sans-serif';g.strokeStyle='#ddd';g.fillStyle='#333';g.lineWidth=1;
    const nice=s=>{const m=10**Math.floor(Math.log10(s)),k=s/m;return (k>5?10:k>2?5:k>1?2:1)*m;};
    const xs=nice(xmax/10),ys=nice(ymax/8),label=(x,s)=>+x.toFixed(Math.max(0,-Math.floor(Math.log10(s))))+'';
    g.textAlign='center';for(let x=0;x<=xmax*1.0001;x+=xs){g.beginPath();g.moveTo(X(x),T);g.lineTo(X(x),H-B);g.stroke();g.fillText(label(x,xs),X(x),H-B+26);}
    g.textAlign='right';for(let y=0;y<=ymax*1.0001;y+=ys){g.beginPath();g.moveTo(L,Y(y));g.lineTo(W-R,Y(y));g.stroke();g.fillText(label(y,ys),L-10,Y(y)+6);}
    g.textAlign='center';g.fillText('Distance (km)',(L+W-R)/2,H-18);g.fillText('Level (dB) - '+d.acquisition.wavelength_nm+' nm, '+d.acquisition.pulse_width_ns+' ns pulse',W/2,30);
    // min and max per pixel column keeps narrow reflection spikes visible
    g.strokeStyle='#1463a5';g.lineWidth=1.2;g.beginPath();
    const cols=W-L-R;let i=0;
    for(let col=0;col<cols&&i<n;col++){const stop=Math.max(i+1,Math.round((col+1)/cols*n));let lo=Infinity,hi=-Infinity;for(;i<stop&&i<n;i++){const y=d.trace[i];if(y<lo)lo=y;if(y>hi)hi=y;}
      const x=X((stop-1)*d.step);if(col)g.lineTo(x,Y(hi));else g.moveTo(x,Y(hi));g.lineTo(x,Y(lo));}
    g.stroke();
    g.fillStyle=g.strokeStyle='#b5451b';
    for(const e of d.events){const at=e.distance_km+(d.acquisition.user_offset_km||0);if(!(at>=0&&at<=xmax))continue;const x=X(at);g.setLineDash([6,5]);g.beginPath();g.moveTo(x,T+18);g.lineTo(x,H-B);g.stroke();g.setLineDash([]);g.fillText(String(e.number),x,T+14);}
    return new Promise((ok,no)=>c.toBlob(b=>b?ok(b):no(Error('Could not draw the plot.')),'image/png'));
  }
  window.ConvertSor=async function(file,target){
    if(file.size>60*1024*1024)bad('This file is too large to convert here.');
    let d;try{d=parse(await file.arrayBuffer());}catch(e){if(e instanceof RangeError)bad('This .sor file is cut off or damaged.');throw e;}
    if(target==='png')return plot(d);
    const {trace,step,...info}=d;
    if(target==='json')return new Blob([JSON.stringify(info,null,2)+'\n'],{type:'application/json'});
    const rows=['distance_km,level_db'];for(let i=0;i<trace.length;i++)rows.push((step*i).toFixed(6)+','+trace[i].toFixed(6));
    return new Blob([rows.join('\r\n')+'\r\n'],{type:'text/csv'});
  };
})();
