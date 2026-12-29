// Andor camera and spectrometer files (.sif) to CSV or JSON
(function(){
  const bad=m=>{throw Error(m||'This is not a readable Andor .sif file.');};
  function parse(buf){
    const u=new Uint8Array(buf),v=new DataView(buf),latin=new TextDecoder('windows-1252');
    const head=latin.decode(u.subarray(0,Math.min(u.length,2000000)));
    if(!head.startsWith('Andor Technology Multi-Channel File\n'))bad();
    // the image layout line is followed by one line per region of interest
    const layout=/(?:6553\d|6554\d) (\d+) (\d+) (\d+) (\d+) (\d+) (\d+) (\d+) (\d+)\r?\n(?=65538 )/.exec(head);
    if(!layout)bad('The image layout of this .sif file could not be found.');
    const [frames,regions,total,length]=layout.slice(5,9).map(Number);
    if(!(frames>0&&regions>0&&length>0)||regions>256)bad('The image layout of this .sif file is damaged.');
    if(frames*length>6e6)bad('This recording holds too many values to convert here.');
    // header text is byte for byte (one character per byte), so positions match the file
    let at=layout.index+layout[0].length;
    const line=()=>{const end=u.indexOf(10,at);if(end<0||end-at>200)bad('This .sif file is cut off or damaged.');const s=latin.decode(u.subarray(at,end)).trim();at=end+1;return s;};
    let width=0,height=0;const areas=[];
    for(let i=0;i<regions;i++){
      const [,x0,y1,x1,y0,ybin,xbin]=line().split(/\s+/).map(Number);
      const w=Math.floor((1+x1-x0)/xbin),h=Math.floor((1+y1-y0)/ybin);
      if(!(w>0&&h>0)||(width&&w!==width))bad('The regions in this .sif file have a layout that is not supported.');
      width=w;height+=h;areas.push({x0,x1,y0,y1,xbin,ybin});
    }
    if(width*height!==length)bad('The image layout of this .sif file does not add up.');
    const version=Number((head.split('\n')[2]||'').split(' ')[0]);
    while(u[at]===32||u[at]===10)at++;
    const timestamps=[];for(let i=0;i<frames;i++)timestamps.push(Number(line()));
    const next=u.indexOf(10,at),flag=next>=0&&next-at<20?latin.decode(u.subarray(at,next)).trim():'';
    if(flag==='0')at=next+1;
    else if(flag==='1'&&version===65567){at=next+1;for(let i=0;i<frames;i++)line();}
    if(at+frames*length*4>u.length)bad('This .sif file is cut off or damaged.');
    const data=[];
    for(let f=0;f<frames;f++){const a=new Float32Array(length);for(let i=0;i<length;i++,at+=4)a[i]=v.getFloat32(at,true);data.push(a);}

    const before=head.slice(0,layout.index),third=head.split('\n').slice(2,4).join('\n');
    // version, flags, start time, temperature, ten filler bytes, then the timing values
    const set=/^\d+ \d+ \d+ \d+ (\d+) (-?[\d.]+) [\s\S]{10}\d+ ([\d.eE+-]+) ([\d.eE+-]+) ([\d.eE+-]+) (\d+) /.exec(third);
    const meta={sif_version:version};
    if(set)Object.assign(meta,{acquired_unix:+set[1],detector_temperature_C:+set[2],exposure_s:+set[3],cycle_s:+set[4],accumulate_cycle_s:+set[5],accumulations:+set[6]});
    const axes=['Wavelength','Raman shift','Pixel number','Wavenumber','Energy'];
    const axis=axes.find(a=>before.includes(a.length+'\n'+a));
    let calibration=null;
    const mechelle=before.includes('Mechelle');
    const perFrame=[...before.matchAll(/Calibration data for frame (\d+): *([-+\d.eE,]+)/g)];
    const cal=/\n([^\n]*)\n0 1 [^\n]*\n0 1 [^\n]*\n(-?[\d.eE+]+)\n/.exec(before);
    const coefficients=s=>{const c=s.trim().split(/[ ,]+/).map(Number);return c.length>=2&&c.length<=6&&c.every(Number.isFinite)&&!(c[0]===0&&c[1]===1&&c.slice(2).every(x=>x===0))?c:null;};
    if(!mechelle){
      if(perFrame.length===frames&&perFrame.every(m=>coefficients(m[2])))calibration=perFrame.map(m=>coefficients(m[2]));
      else if(!perFrame.length&&cal){const c=coefficients(cal[1]);if(c)calibration=[c];}
    }
    const raman=axis==='Raman shift'&&cal&&Number(cal[2])>0?Number(cal[2]):null;
    return {meta,width,height,frames,areas,timestamps,data,calibration,raman};
  }
  const num=x=>Number.isFinite(x)?String(+x.toPrecision(9)):'';
  const wavelengths=(c,w)=>Array.from({length:w},(_,i)=>c.reduceRight((s,k)=>s*(i+1)+k,0));
  window.ConvertSif=async function(file,target){
    if(file.size>100*1024*1024)bad('This file is too large to convert here.');
    let d;try{d=parse(await file.arrayBuffer());}catch(e){if(e instanceof RangeError)bad('This .sif file is cut off or damaged.');throw e;}
    const {width,height,frames,data}=d,waves=d.calibration&&d.calibration.map(c=>wavelengths(c,width));
    const shift=w=>1e7/d.raman-1e7/w;
    if(target==='json'){
      const parts=['{"info":'+JSON.stringify({...d.meta,width,height,frames,regions:d.areas,timestamps:d.timestamps,calibration_coefficients:d.calibration,raman_excitation_nm:d.raman}),
        ',"wavelength_nm":'+JSON.stringify(waves&&waves.map(w=>w.map(x=>+x.toPrecision(9))))+',"row_order":"as stored","frames":['];
      data.forEach((a,f)=>parts.push((f?',':'')+'['+Array.from(a,x=>num(x)||'null').join(',')+']'));
      parts.push(']}\n');
      return new Blob(parts,{type:'application/json'});
    }
    const out=[];
    if(height===1){
      const cols=['pixel'];
      if(waves){if(waves.length===1){cols.push('wavelength_nm');if(d.raman)cols.push('raman_shift_cm-1');}else waves.forEach((_,f)=>cols.push('wavelength_nm_frame_'+(f+1)));}
      for(let f=0;f<frames;f++)cols.push('counts_frame_'+(f+1));
      out.push(cols.join(',')+'\r\n');
      for(let i=0;i<width;i++){
        const row=[i+1];
        if(waves){if(waves.length===1){row.push(num(waves[0][i]));if(d.raman)row.push(num(shift(waves[0][i])));}else waves.forEach(w=>row.push(num(w[i])));}
        for(let f=0;f<frames;f++)row.push(num(data[f][i]));
        out.push(row.join(',')+'\r\n');
      }
    }else{
      // images: one line per detector row; calibrated files label each column with its wavelength
      const labels=Array.from({length:width},(_,i)=>waves&&waves.length===1?num(waves[0][i])+' nm':'pixel_'+(i+1));
      out.push(['frame','row',...labels].join(',')+'\r\n');
      for(let f=0;f<frames;f++)for(let y=0;y<height;y++)out.push(f+1+','+(y+1)+','+Array.from(data[f].subarray(y*width,(y+1)*width),num).join(',')+'\r\n');
    }
    return new Blob(out,{type:'text/csv'});
  };
})();
