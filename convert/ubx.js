// u-blox receiver logs (.ubx) to GPX, KML or CSV of the recorded positions
(function(){
  const bad=m=>{throw Error(m||'No u-blox position messages were found in this file.');};
  function read(buf){
    const u=new Uint8Array(buf),v=new DataView(buf),found={pvt:[],posllh:[]};let frames=0,damaged=0;
    for(let i=0;i+8<=u.length;){
      if(u[i]!==0xb5||u[i+1]!==0x62){i++;continue;}
      const len=v.getUint16(i+4,true),end=i+8+len;
      if(end>u.length){i+=2;continue;}
      let a=0,b=0;for(let j=i+2;j<end-2;j++){a=(a+u[j])&255;b=(b+a)&255;}
      if(a!==u[end-2]||b!==u[end-1]){damaged++;i+=2;continue;}
      frames++;
      const cls=u[i+2],id=u[i+3],p=i+6;
      const i32=o=>v.getInt32(p+o,true),u32=o=>v.getUint32(p+o,true);
      if(cls===1&&id===7&&len>=84){
        const valid=u[p+11],type=u[p+20],ok=!!(u[p+21]&1)&&type>=2&&type<=4;
        let time='';
        if((valid&3)===3){const t=Date.UTC(v.getUint16(p+4,true),u[p+6]-1,u[p+7],u[p+8],u[p+9],u[p+10])+Math.round(i32(16)/1e6);time=new Date(t).toISOString();}
        found.pvt.push({time,itow_ms:u32(0),fix_type:['none','dead reckoning','2D','3D','GNSS + dead reckoning','time only'][type]||type,fix_ok:ok,satellites:u[p+23],
          latitude:i32(28)/1e7,longitude:i32(24)/1e7,height_ellipsoid_m:i32(32)/1000,height_msl_m:i32(36)/1000,horizontal_accuracy_m:u32(40)/1000,vertical_accuracy_m:u32(44)/1000,
          ground_speed_m_s:i32(60)/1000,heading_deg:i32(64)/1e5});
      }else if(cls===1&&id===2&&len===28){
        const lat=i32(8)/1e7,lon=i32(4)/1e7,h=u32(20)/1000;
        // this older message carries no date or fix flag; a zero or huge accuracy figure marks no position
        found.posllh.push({time:'',itow_ms:u32(0),fix_ok:(lat!==0||lon!==0)&&h<10000,latitude:lat,longitude:lon,height_ellipsoid_m:i32(12)/1000,height_msl_m:i32(16)/1000,horizontal_accuracy_m:h,vertical_accuracy_m:u32(24)/1000});
      }
      i=end;
    }
    if(!frames)bad('This is not a u-blox .ubx log (no valid UBX messages).');
    const points=found.pvt.length?found.pvt:found.posllh;
    if(!points.length)bad();
    return points;
  }
  window.ConvertUbx=async function(file,target){
    if(file.size>200*1024*1024)bad('This file is too large to convert here.');
    const points=read(await file.arrayBuffer());
    if(target==='csv'){const cols=Object.keys(points[0]);return new Blob([cols.join(',')+'\r\n'+points.map(p=>cols.map(c=>p[c]).join(',')).join('\r\n')+'\r\n'],{type:'text/csv'});}
    const fixed=points.filter(p=>p.fix_ok&&Math.abs(p.latitude)<=90&&Math.abs(p.longitude)<=180);
    if(!fixed.length)bad('The receiver never had a position fix in this log. Choose CSV to see the raw messages.');
    if(target==='gpx')return new Blob(['<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="Convert" xmlns="http://www.topografix.com/GPX/1/1">\n <trk><trkseg>\n'+fixed.map(p=>'  <trkpt lat="'+p.latitude.toFixed(7)+'" lon="'+p.longitude.toFixed(7)+'"><ele>'+p.height_msl_m+'</ele>'+(p.time?'<time>'+p.time+'</time>':'')+'</trkpt>').join('\n')+'\n </trkseg></trk>\n</gpx>\n'],{type:'application/gpx+xml'});
    const coords=fixed.map(p=>p.longitude.toFixed(7)+','+p.latitude.toFixed(7)+','+p.height_msl_m);
    return new Blob(['<?xml version="1.0" encoding="UTF-8"?>\n<kml xmlns="http://www.opengis.net/kml/2.2"><Document><Placemark><name>Track</name>'+(coords.length>1?'<LineString><altitudeMode>clampToGround</altitudeMode><coordinates>\n'+coords.join('\n')+'\n</coordinates></LineString>':'<Point><coordinates>'+coords[0]+'</coordinates></Point>')+'</Placemark></Document></kml>\n'],{type:'application/vnd.google-earth.kml+xml'});
  };
})();
