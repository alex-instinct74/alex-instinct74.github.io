// EnergyPlus weather files (.epw) to a labelled CSV or JSON
(function(){
  const bad=m=>{throw Error(m||'This is not an EnergyPlus weather (.epw) file.');};
  const COLS='year,month,day,hour,minute,data_source_flags,dry_bulb_c,dew_point_c,relative_humidity_pct,pressure_pa,extraterrestrial_horizontal_wh_m2,extraterrestrial_direct_normal_wh_m2,horizontal_infrared_wh_m2,global_horizontal_wh_m2,direct_normal_wh_m2,diffuse_horizontal_wh_m2,global_horizontal_illuminance_lux,direct_normal_illuminance_lux,diffuse_horizontal_illuminance_lux,zenith_luminance_cd_m2,wind_direction_deg,wind_speed_m_s,total_sky_cover_tenths,opaque_sky_cover_tenths,visibility_km,ceiling_height_m,present_weather_observation,present_weather_codes,precipitable_water_mm,aerosol_optical_depth_thousandths,snow_depth_cm,days_since_last_snowfall,albedo,liquid_precipitation_depth_mm,liquid_precipitation_hours'.split(',');
  window.ConvertEpw=async function(file,target){
    if(file.size>60*1024*1024)bad('This file is too large to convert here.');
    const lines=(await file.text()).replace(/^\uFEFF/,'').split(/\r?\n/);
    if(!lines[0].startsWith('LOCATION,'))bad();
    const start=lines.findIndex(l=>l.startsWith('DATA PERIODS,'));if(start<0)bad('This weather file has no data section.');
    const rows=lines.slice(start+1).filter(l=>l.trim()).map((l,i)=>{const f=l.split(',').map(x=>x.trim());if(f.length<22||!/^\d{4}$/.test(f[0]))bad('Data row '+(i+1)+' of this weather file is damaged.');return f;});
    if(!rows.length)bad('This weather file has no data rows.');
    const width=Math.max(...rows.map(r=>r.length));
    const cols=Array.from({length:width},(_,i)=>COLS[i]||'field_'+(i+1));
    const cell=v=>/^[=+@\t]/.test(v)||/^-(?![\d.])/.test(v)?"'"+v:/["\r\n]/.test(v)?'"'+v.replace(/"/g,'""')+'"':v;
    // missing readings keep the format's own sentinel values (99.9, 999, 9999 and so on)
    if(target==='csv')return new Blob([cols.join(',')+'\r\n'+rows.map(r=>cols.map((_,i)=>cell(r[i]??'')).join(',')).join('\r\n')+'\r\n'],{type:'text/csv'});
    const h=lines[0].split(',').map(s=>s.replace(/^"(.*)"$/,'$1')),num=x=>x!==undefined&&x.trim()!==''&&isFinite(+x)?+x:x;
    const location={city:h[1],region:h[2],country:h[3],source:h[4],wmo:h[5],latitude:num(h[6]),longitude:num(h[7]),utc_offset_hours:num(h[8]),elevation_m:num(h[9])};
    return new Blob([JSON.stringify({location,header:lines.slice(1,start+1),columns:cols,rows:rows.map(r=>r.map((v,i)=>i===5||i===27?v:num(v)))})+'\n'],{type:'application/json'});
  };
})();
