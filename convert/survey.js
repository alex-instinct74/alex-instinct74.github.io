// Survey data read on this device: seismic traces (SEG-Y .sgy/.segy, Seismic Unix .su) and
// DTED elevation tiles (.dt0 .dt1 .dt2), to a picture or a CSV table.
(function(){
  const bad=m=>{throw Error(m||'This is not a readable survey file.');};
  const csv=rows=>new Blob([rows.join('\r\n')+'\r\n'],{type:'text/csv'});
  function picture(w,h,px,minWidth,square){
    const c=document.createElement('canvas');c.width=w;c.height=h;const g=c.getContext('2d'),d=g.createImageData(w,h);
    for(let y=0;y<h;y++)for(let x=0;x<w;x++){const o=(y*w+x)*4,v=px(x,y);if(v<0)continue;d.data[o]=d.data[o+1]=d.data[o+2]=v;d.data[o+3]=255;}
    g.putImageData(d,0,0);
    const k=Math.max(1,Math.ceil(minWidth/w)),out=document.createElement('canvas');const ky=square?k:1;out.width=w*k;out.height=h*ky;
    const o=out.getContext('2d');o.imageSmoothingEnabled=false;o.drawImage(c,0,0,w*k,h*ky);
    return new Promise((ok,no)=>out.toBlob(b=>b?ok(b):no(Error('Could not make the PNG.')),'image/png'));
  }
  // --- seismic
  function ibm(u){const frac=(u&0xffffff)/16777216;return (u>>>31?-1:1)*frac*Math.pow(16,((u>>>24)&127)-64);}
  function traces(b,ext){
    const v=new DataView(b.buffer,b.byteOffset,b.length);
    let le=false,format=5,at=0,ns0=0,dt0=0;
    if(ext==='su'){
      // no file header: pick the byte order whose trace length divides the file exactly
      if(b.length<244)bad('This Seismic Unix file is too short.');
      const fits=e=>{const n=v.getUint16(114,e);return n>0&&b.length%(240+n*4)===0;};
      if(fits(true))le=true;else if(!fits(false))bad('The traces in this file do not have one fixed length, or it is not a Seismic Unix file.');
    }else{
      if(b.length<3600)bad('This file is too short to be SEG-Y.');
      const known=f=>[1,2,3,5,8].includes(f);
      format=v.getInt16(3224);
      if(!known(format)){format=v.getInt16(3224,true);le=true;if(!known(format))bad('This SEG-Y file uses a sample format that is not supported.');}
      dt0=v.getUint16(3216,le);ns0=v.getUint16(3220,le);
      const extra=v.getInt16(3504,le);if(extra<0)bad('This SEG-Y file has a variable number of text headers, which is not supported.');
      at=3600+extra*3200;
    }
    const size={1:4,2:4,3:2,5:4,8:1}[format],list=[];
    while(at+240<=b.length){
      const ns=v.getUint16(at+114,le)||ns0;if(!ns)bad('A trace in this file has no samples.');
      if(at+240+ns*size>b.length)bad('This file ends in the middle of a trace.');
      list.push({at,ns});at+=240+ns*size;
      if(list.length>200000)bad('This file has too many traces to read here.');
    }
    if(!list.length)bad('This file has no traces.');
    const sample=(t,i)=>{const o=t.at+240+i*size;return format===1?ibm(v.getUint32(o,le)):format===2?v.getInt32(o,le):format===3?v.getInt16(o,le):format===8?v.getInt8(o):v.getFloat32(o,le);};
    return {v,le,list,sample,dt0};
  }
  function seismic(b,ext,target){
    const {v,le,list,sample,dt0}=traces(b,ext);
    if(target==='csv'){
      const rows=['trace,line_sequence,field_record,trace_in_record,cdp,offset,source_x,source_y,group_x,group_y,inline,crossline,samples,interval_us,min,max'];
      list.forEach((t,n)=>{
        const i32=o=>v.getInt32(t.at+o,le),sc=v.getInt16(t.at+70,le),xy=o=>sc<0?i32(o)/-sc:i32(o)*(sc||1);
        let lo=Infinity,hi=-Infinity;for(let i=0;i<t.ns;i++){const s=sample(t,i);if(s<lo)lo=s;if(s>hi)hi=s;}
        const f=x=>Number.isFinite(x)?Number(x.toPrecision(7)):'';
        rows.push([n+1,i32(0),i32(8),i32(12),i32(20),i32(36),xy(72),xy(76),xy(80),xy(84),i32(188),i32(192),t.ns,v.getUint16(t.at+116,le)||dt0,f(lo),f(hi)].join(','));
      });
      return csv(rows);
    }
    const ns=list.reduce((m,t)=>Math.max(m,t.ns),0),w=Math.min(list.length,3000),h=Math.min(ns,3000);
    const tx=x=>list[Math.floor(x*list.length/w)],sy=y=>Math.floor(y*ns/h);
    // clip at the 99th percentile so one spike does not wash the section out
    const probe=[],step=Math.max(1,Math.floor(w*h/200000));
    for(let i=0;i<w*h;i+=step){const t=tx(i%w),s=sy(Math.floor(i/w));if(s<t.ns){const a=Math.abs(sample(t,s));if(Number.isFinite(a))probe.push(a);}}
    probe.sort((a,c)=>a-c);
    const clip=probe[Math.floor(probe.length*0.99)]||probe[probe.length-1]||1;
    return picture(w,h,(x,y)=>{const t=tx(x),s=sy(y);if(s>=t.ns)return 255;const a=sample(t,s)/clip;return Math.round(127.5-127.5*Math.max(-1,Math.min(1,Number.isFinite(a)?a:0)));},600);
  }
  // --- DTED elevation
  function dted(b,target){
    const text=(o,n)=>new TextDecoder('latin1').decode(b.subarray(o,o+n));
    if(b.length<3428||text(0,4)!=='UHL1')bad('This is not a DTED elevation tile.');
    const angle=o=>{const m=/^(\d{3})(\d\d)(\d\d)([NSEW])$/.exec(text(o,8));if(!m)bad();return (+m[1]+m[2]/60+m[3]/3600)*(/[SW]/.test(m[4])?-1:1);};
    const lon0=angle(4),lat0=angle(12),dlon=+text(20,4)/36000,dlat=+text(24,4)/36000,cols=+text(47,4),rows=+text(51,4);
    if(!(cols>1&&rows>1&&dlon>0&&dlat>0)||cols>3601||rows>3601)bad('The DTED header cannot be read.');
    const rec=12+rows*2,v=new DataView(b.buffer,b.byteOffset,b.length),z=new Float64Array(cols*rows).fill(NaN);
    if(b.length<3428+cols*rec)bad('This tile ends early.');
    for(let c=0;c<cols;c++){
      const o=3428+c*rec;if(b[o]!==0xAA)bad('A data record in this tile is damaged.');
      for(let r=0;r<rows;r++){
        // elevations are sign and magnitude, listed south to north; -32767 means no data
        const u=v.getUint16(o+8+r*2),n=u&0x8000?-(u&0x7fff):u;if(n!==-32767)z[(rows-1-r)*cols+c]=n;
      }
    }
    if(target==='csv'){
      if(cols*rows>2e6)bad('This tile has too many points for a CSV table here. Choose PNG.');
      const out=['longitude,latitude,elevation_m'],f=x=>Number(x.toFixed(7));
      for(let y=0;y<rows;y++)for(let x=0;x<cols;x++){const e=z[y*cols+x];if(e===e)out.push(f(lon0+x*dlon)+','+f(lat0+(rows-1-y)*dlat)+','+e);}
      return csv(out);
    }
    let lo=Infinity,hi=-Infinity;for(const e of z)if(e===e){if(e<lo)lo=e;if(e>hi)hi=e;}
    if(lo>hi)bad('This tile holds no elevation values.');
    return picture(cols,rows,(x,y)=>{const e=z[y*cols+x];return e===e?Math.round((e-lo)*255/(hi-lo||1)):-1;},0);
  }
  // --- Surfer grids: ASCII (DSAA), Surfer 6 binary (DSBB) and Surfer 7 (DSRB); rows run south to north
  function surfer(b,target){
    const magic=String.fromCharCode(b[0],b[1],b[2],b[3]),v=new DataView(b.buffer,b.byteOffset,b.length);
    let nx,ny,x0,y0,dx,dy,z,blank=1.70141e38;
    const check=()=>{if(!(nx>1&&ny>1)||nx*ny>25e6)bad('This grid is empty or too large to read here.');};
    if(magic==='DSAA'){
      const t=new TextDecoder('latin1').decode(b).split(/\s+/).filter(Boolean);
      nx=+t[1];ny=+t[2];check();x0=+t[3];y0=+t[5];dx=(+t[4]-x0)/(nx-1);dy=(+t[6]-y0)/(ny-1);
      if(t.length<9+nx*ny)bad('This grid ends early.');
      z=Float64Array.from({length:nx*ny},(u,i)=>Number(t[9+i]));
    }else if(magic==='DSBB'){
      nx=v.getInt16(4,true);ny=v.getInt16(6,true);check();x0=v.getFloat64(8,true);y0=v.getFloat64(24,true);dx=(v.getFloat64(16,true)-x0)/(nx-1);dy=(v.getFloat64(32,true)-y0)/(ny-1);
      if(b.length<56+nx*ny*4)bad('This grid ends early.');
      z=Float64Array.from({length:nx*ny},(u,i)=>v.getFloat32(56+i*4,true));
    }else if(magic==='DSRB'){
      let at=0,data=null;
      while(at+8<=b.length){
        const tag=String.fromCharCode(b[at],b[at+1],b[at+2],b[at+3]),size=v.getUint32(at+4,true),p=at+8;
        if(p+size>b.length)bad('This grid ends early.');
        if(tag==='GRID'&&size>=72){ny=v.getInt32(p,true);nx=v.getInt32(p+4,true);x0=v.getFloat64(p+8,true);y0=v.getFloat64(p+16,true);dx=v.getFloat64(p+24,true);dy=v.getFloat64(p+32,true);
          if(v.getFloat64(p+56,true)!==0)bad('Rotated Surfer grids are not supported.');blank=v.getFloat64(p+64,true);}
        if(tag==='DATA'){data=p;break;}
        at=p+size;
      }
      if(data===null||!nx)bad('This Surfer 7 file holds no grid.');check();
      if(b.length<data+nx*ny*8)bad('This grid ends early.');
      z=Float64Array.from({length:nx*ny},(u,i)=>v.getFloat64(data+i*8,true));
    }else bad(magic.slice(0,3)==='CDF'||magic==='\x89HDF'?'This is a GMT/netCDF .grd file, not a Surfer grid.':'This is not a Surfer grid.');
    const has=e=>Number.isFinite(e)&&!(blank>0?e>=blank*0.999999:e===blank);
    if(target==='csv'){
      if(nx*ny>2e6)bad('This grid has too many points for a CSV table here. Choose PNG.');
      const out=['x,y,z'],f=n=>Number(n.toPrecision(10));
      for(let r=ny-1;r>=0;r--)for(let c=0;c<nx;c++){const e=z[r*nx+c];if(has(e))out.push(f(x0+c*dx)+','+f(y0+r*dy)+','+Number(e.toPrecision(7)));}
      return csv(out);
    }
    let lo=Infinity,hi=-Infinity;for(const e of z)if(has(e)){if(e<lo)lo=e;if(e>hi)hi=e;}
    if(lo>hi)bad('This grid holds only blank values.');
    return picture(nx,ny,(x,y)=>{const e=z[(ny-1-y)*nx+x];return has(e)?Math.round((e-lo)*255/(hi-lo||1)):-1;},400,true);
  }
  window.ConvertSurvey=async function(file,target){
    if(file.size>80*1024*1024)bad('This file is too large to read here.');
    const b=new Uint8Array(await file.arrayBuffer()),ext=file.name.split('.').pop().toLowerCase();
    if(ext==='grd')return surfer(b,target);
    return /^dt[012]$/.test(ext)?dted(b,target):seismic(b,ext,target);
  };
})();
