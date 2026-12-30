// USGS ASCII elevation models (.dem) to a grayscale PNG (north up) or x,y,elevation CSV.
(function(){
  const bad=m=>{throw new Error(m||'This is not a readable USGS elevation model. Game demo .dem files are a different format.');};
  const num=s=>Number(s.replace(/[Dd]/,'E').trim());
  function read(text){
    if(text.length>=1024&&text.length<1100)bad('This elevation model holds only its header, with no heights.');
    if(text.length<1100||/^(HL2DEMO|HLDEMO|PBDEMS2)/.test(text))bad();
    const field=(a,z)=>num(text.slice(a-1,z));
    const system=field(157,162),xyUnit=field(529,534),zUnit=field(535,540);
    const xres=field(817,828),yres=field(829,840),zres=field(841,852),profiles=field(859,864);
    if(!(xres>0&&yres>0&&zres>0&&profiles>0&&profiles<=20000&&[0,1,2].includes(system)))bad();
    const re=/-?(?:\d+\.?\d*|\.\d+)(?:[DdEe][+-]?\d+)?/g;
    // the first profile header (row 1, column 0 or 1) follows record A, which some files cut short of 1024 bytes
    const head=/\s1\s+[01]\s+\d+\s+1\s+-?\d*\.\d/g;head.lastIndex=864;const h=head.exec(text);if(!h)bad('This elevation model is cut off before its first column of heights.');re.lastIndex=h.index;
    const next=()=>{const m=re.exec(text);return m?num(m[0]):NaN;};
    const list=[];let total=0;
    let first=0;
    for(let p=1;p<=profiles;p++){
      // find the next profile header (row 1, column p); some files carry stray values between profiles
      let a=next(),b=next(),tries=0;
      while(!((a===1&&(list.length?b===first+p-1:b===0||b===1))||(list.length&&a===p&&b===1))){a=b;b=next();if(Number.isNaN(b)||++tries>2000){a=NaN;break;}}
      if(Number.isNaN(a))break;
      if(!list.length)first=b;
      const m=next();next();const x=next(),y=next(),datum=next();next();next();
      if(!(m>0&&m<=100000))bad();total+=m;if(total>30000000)bad('This elevation model is too large to convert in the browser.');
      const z=new Float64Array(m);let got=0;for(;got<m;got++){const v=next();if(Number.isNaN(v))break;z[got]=v===-32767?NaN:datum+v*zres;}
      for(let i=got;i<m;i++)z[i]=NaN;
      // a repeated or backwards easting would stack two columns; keep the file's column spacing instead
      const prev=list[list.length-1];list.push({x:prev&&!(x>prev.x)?prev.x+xres:x,y,z});
    }
    if(!list.length)bad('This elevation model is cut off before its first column of heights.');
    const y0=list.reduce((v,c)=>Math.min(v,c.y),Infinity),y1=list.reduce((v,c)=>Math.max(v,c.y+(c.z.length-1)*yres),-Infinity);
    const height=Math.round((y1-y0)/yres)+1,width=list.length;
    if(!(height>0&&height*width<=40000000))bad('This elevation model is too large to convert in the browser.');
    return {list,xres,yres,zres,y0,y1,width,height,system,xyUnit,zUnit,profiles};
  }
  window.ConvertUsgsDem=async function(file,target){
    if(file.size>100*1024*1024)bad('This file is too large to convert here.');
    const d=read(new TextDecoder('windows-1252').decode(await file.arrayBuffer()));
    let lo=Infinity,hi=-Infinity;for(const c of d.list)for(const v of c.z)if(v===v){if(v<lo)lo=v;if(v>hi)hi=v;}
    if(lo>hi)bad('This elevation model holds only empty (no data) heights.');
    const tidy=v=>+v.toFixed(d.zres<1?4:2);
    if(target==='csv'){
      const degrees=d.xyUnit===3,scale=degrees?3600:1,unit=d.zUnit===1?'ft':'m';
      const names=degrees?['longitude','latitude']:['x','y'];
      const parts=[names.join(',')+',elevation ('+unit+')\r\n'];let rows=[];
      for(const c of d.list)for(let i=0;i<c.z.length;i++){
        if(c.z[i]!==c.z[i])continue;
        rows.push(+(c.x/scale).toFixed(degrees?8:3)+','+(+((c.y+i*d.yres)/scale).toFixed(degrees?8:3))+','+tidy(c.z[i]));
        if(rows.length===20000){parts.push(rows.join('\r\n')+'\r\n');rows=[];}
      }
      if(rows.length)parts.push(rows.join('\r\n')+'\r\n');
      return new Blob(parts,{type:'text/csv'});
    }
    if(d.width<2)bad('This file holds a single column of heights, too narrow for a picture. Choose CSV instead.');
    if(d.width>8192||d.height>8192)bad('This elevation model is too large for a picture. Choose CSV instead.');
    const canvas=document.createElement('canvas');canvas.width=d.width;canvas.height=d.height;
    const g=canvas.getContext('2d'),img=g.createImageData(d.width,d.height),span=hi-lo||1;
    d.list.forEach((c,x)=>{
      const base=Math.round((c.y-d.y0)/d.yres);
      for(let i=0;i<c.z.length;i++){
        const v=c.z[i];if(v!==v)continue;
        const at=((d.height-1-base-i)*d.width+x)*4,s=Math.round((v-lo)/span*255);
        if(at<0)continue;img.data[at]=img.data[at+1]=img.data[at+2]=s;img.data[at+3]=255;
      }
    });
    g.putImageData(img,0,0);
    return new Promise(ok=>canvas.toBlob(ok,'image/png'));
  };
})();
