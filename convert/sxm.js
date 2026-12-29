// Nanonis SPM scans (.sxm) to PNG, CSV or JSON
(function(){
  const bad=m=>{throw Error(m||'This is not a readable Nanonis .sxm scan.');};
  function read(buf){
    const u=new Uint8Array(buf),v=new DataView(buf);
    const head=new TextDecoder('windows-1252').decode(u.subarray(0,Math.min(u.length,1000000)));
    if(!head.startsWith(':NANONIS_VERSION:'))bad();
    const end=head.indexOf(':SCANIT_END:'),mark=head.indexOf('\x1a\x04',end);
    if(end<0||mark<0)bad('The header of this scan is incomplete.');
    const keys=Object.create(null);let key;
    for(const line of head.slice(0,end).split(/\r?\n/)){
      const m=/^:(.+):$/.exec(line);
      if(m){key=m[1];keys[key]=[];}else if(key)keys[key].push(line);
    }
    const words=k=>(keys[k]||[]).join(' ').trim().split(/\s+/);
    if(!/FLOAT\s+MSBFIRST/.test((keys.SCANIT_TYPE||[]).join(' ')))bad('This scan stores samples in a way that is not supported here.');
    const [width,height]=words('SCAN_PIXELS').map(Number),[xs,ys]=words('SCAN_RANGE').map(Number);
    if(!(width>0&&height>0&&Number.isInteger(width)&&Number.isInteger(height)))bad('This scan does not say how large its image is.');
    const dir=words('SCAN_DIR')[0];if(dir!=='up'&&dir!=='down')bad('This scan does not say which way it was recorded.');
    const table=(keys.DATA_INFO||[]).map(l=>l.trim().split('\t').map(s=>s.trim())).filter(r=>r.length>=4&&r[0]!=='Channel'&&r[0]!=='');
    if(!table.length)bad('No image channels were found in this scan.');
    const frames=[];for(const r of table){if(r[3]==='both')frames.push([r[1],r[2],'forward'],[r[1],r[2],'backward']);else frames.push([r[1],r[2],'forward']);}
    const n=width*height;
    if(n*frames.length>17e6)bad('This scan holds too many points to convert here.');
    if(mark+2+n*frames.length*4>u.length)bad('This scan is cut off or damaged.');
    let at=mark+2;
    // stored as acquired: backward lines run right to left, and an "up" scan starts at the bottom
    const channels=frames.map(([name,unit,direction])=>{
      const values=new Float32Array(n);
      for(let line=0;line<height;line++){
        const row=dir==='up'?line:height-1-line;
        for(let x=0;x<width;x++,at+=4)values[row*width+(direction==='backward'?width-1-x:x)]=v.getFloat32(at);
      }
      return {name,direction,unit,width,height,x_size:xs,y_size:ys,size_unit:'m',values};
    });
    const scan={date:words('REC_DATE')[0]||null,time:words('REC_TIME')[0]||null,bias_V:Number(words('BIAS')[0]),angle_deg:Number(words('SCAN_ANGLE')[0]),offset_m:words('SCAN_OFFSET').map(Number),scan_direction:dir};
    return {scan,channels};
  }
  // height channels are tilted by the sample mounting, so the preview removes a fitted plane
  function level(c){
    const {width:w,height:h,values:z}=c;
    let n=0,sx=0,sy=0,sz=0;for(let i=0;i<z.length;i++)if(Number.isFinite(z[i])){n++;sx+=i%w;sy+=Math.floor(i/w);sz+=z[i];}
    if(!n)return z;
    const mx=sx/n,my=sy/n,mz=sz/n;let xx=0,xy=0,yy=0,xz=0,yz=0;
    for(let i=0;i<z.length;i++)if(Number.isFinite(z[i])){const x=i%w-mx,y=Math.floor(i/w)-my,d=z[i]-mz;xx+=x*x;xy+=x*y;yy+=y*y;xz+=x*d;yz+=y*d;}
    const det=xx*yy-xy*xy,a=det?(xz*yy-yz*xy)/det:0,b=det?(yz*xx-xz*xy)/det:0;
    return Float64Array.from(z,(d,i)=>d-mz-a*(i%w-mx)-b*(Math.floor(i/w)-my));
  }
  // grey scale from the lowest to the highest value; points never scanned stay transparent
  function png(c){
    const z=c.name==='Z'?level(c):c.values;
    let lo=Infinity,hi=-Infinity;for(const x of z)if(Number.isFinite(x)){if(x<lo)lo=x;if(x>hi)hi=x;}
    const canvas=document.createElement('canvas');canvas.width=c.width;canvas.height=c.height;const g=canvas.getContext('2d'),img=g.createImageData(c.width,c.height);
    for(let y=0;y<c.height;y++)for(let x=0;x<c.width;x++){const d=z[(c.height-1-y)*c.width+x],at=(y*c.width+x)*4;if(!Number.isFinite(d))continue;const s=hi>lo?Math.round((d-lo)/(hi-lo)*255):0;img.data[at]=img.data[at+1]=img.data[at+2]=s;img.data[at+3]=255;}
    g.putImageData(img,0,0);
    return new Promise((ok,no)=>canvas.toBlob(b=>b?ok(b):no(Error('This image is too large to draw here.')),'image/png'));
  }
  const num=x=>Number.isFinite(x)?String(+x.toPrecision(9)):'';
  const q=s=>{if(/^[=+\-@\t\r]/.test(s))s="'"+s;return /[",\r\n]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s;};
  window.ConvertSxm=async function(file,target){
    if(file.size>100*1024*1024)bad('This file is too large to convert here.');
    let d;try{d=read(await file.arrayBuffer());}catch(e){if(e instanceof RangeError)bad('This scan is cut off or damaged.');throw e;}
    const {scan,channels}=d,first=channels[0];
    if(target==='json'){
      const parts=['{"scan":',JSON.stringify(scan),',"channels":['];
      channels.forEach((c,i)=>{const {values,...info}=c;parts.push((i?',':'')+JSON.stringify(info).slice(0,-1)+',"row_order":"bottom to top","values":[',Array.from(values,x=>num(x)||'null').join(','),']}');});
      parts.push(']}\n');
      return new Blob(parts,{type:'application/json'});
    }
    if(target==='csv'){
      const out=[['x [m]','y [m]',...channels.map(c=>q(c.name+' '+c.direction+(c.unit?' ['+c.unit+']':'')))].join(',')+'\r\n'];
      const dx=first.x_size/first.width,dy=first.y_size/first.height;
      for(let y=0;y<first.height;y++)for(let x=0;x<first.width;x++){const i=y*first.width+x;out.push(num((x+0.5)*dx)+','+num((y+0.5)*dy)+','+channels.map(c=>num(c.values[i])).join(',')+'\r\n');}
      return new Blob(out,{type:'text/csv'});
    }
    const out=[],base=file.name.replace(/\.[^.]+$/,'');
    for(const c of channels)out.push({name:base+'-'+c.name.replace(/[^\w.-]+/g,'_')+'-'+c.direction+'.png',blob:await png(c)});
    return out.length===1?out[0].blob:{multi:out};
  };
})();
