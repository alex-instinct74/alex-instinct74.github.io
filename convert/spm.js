// Bruker NanoScope AFM scans (.spm) to PNG, CSV or JSON
(function(){
  const bad=m=>{throw Error(m||'This is not a readable Bruker NanoScope (.spm) file.');};
  function read(buf){
    const latin=new TextDecoder('windows-1252'),u=new Uint8Array(buf),v=new DataView(buf);
    const start=latin.decode(u.subarray(0,Math.min(u.length,400)));
    if(!start.startsWith('\\*File list'))bad();
    const head=latin.decode(u.subarray(0,Math.min(u.length,2000000))),end=head.indexOf('\\*File list end');
    if(end<0)bad('The header of this scan is incomplete.');
    const sections=[];
    for(const line of head.slice(0,end).split(/\r?\n/)){
      if(line.startsWith('\\*'))sections.push({type:line.slice(2),keys:Object.create(null)});
      else if(line.startsWith('\\')&&sections.length){const at=line.indexOf(': ');if(at>0){const keys=sections[sections.length-1].keys,k=line.slice(1,at);if(!(k in keys))keys[k]=line.slice(at+2).trim();}}
    }
    const sens=name=>{for(const s of sections){const x=s.keys['@'+name];if(x!==undefined)return x;}return null;};
    const channels=[];let total=0;
    for(const s of sections){
      if(!/image list$/i.test(s.type))continue;
      const k=s.keys,image=k['@2:Image Data']||k['@3:Image Data'];if(!image)continue;
      const width=parseInt(k['Samps/line'],10),height=parseInt(k['Number of lines'],10),offset=parseInt(k['Data offset'],10),length=parseInt(k['Data length'],10),bpp=parseInt(k['Bytes/pixel'],10);
      if(!(width>0&&height>0&&offset>=0&&length>0&&bpp>0))bad('A channel in this scan has an incomplete description.');
      // newer software stores 32-bit samples even where Bytes/pixel, which sets the scale, says 2
      const stored=Math.floor(length/(width*height));
      if(stored!==2&&stored!==4)bad('This scan stores samples in a way that is not supported here.');
      if(offset+width*height*stored>u.length)bad('This scan is cut off or damaged.');
      total+=width*height;if(total>17e6)bad('This scan holds too many points to convert here.');
      const z=k['@2:Z scale']||k['@3:Z scale']||'';
      const m=/^[A-Z]+\s*(?:\[([^\]]+)\])?\s*(?:\(.*?\/LSB\))?\s*(-?[\d.eE+-]+)\s*(\S*)/.exec(z);
      if(!m)bad('This scan has no height scale for one of its channels.');
      let scale=Number(m[2])/256**bpp,unit=m[3]||'';
      if(m[1]){
        const soft=sens(m[1]),sm=soft&&/^[A-Z]+\s+(-?[\d.eE+-]+)\s*(\S*)/.exec(soft);
        if(sm){scale*=Number(sm[1]);const su=sm[2];unit=su.endsWith('/'+unit)?su.slice(0,-unit.length-1):su||unit;}
      }
      const name=(/"([^"]*)"/.exec(image)||[])[1]||(/\[([^\]]+)\]/.exec(image)||[])[1]||'channel '+(channels.length+1);
      const size=/^(-?[\d.]+)\s+(-?[\d.]+)\s+(\S+)/.exec(k['Scan Size']||k['Scan size']||'');
      const values=new Float64Array(width*height);
      for(let i=0;i<values.length;i++)values[i]=(stored===2?v.getInt16(offset+i*2,true):v.getInt32(offset+i*4,true))*scale;
      channels.push({name,direction:k['Line Direction']||'',width,height,unit:unit.replace('~m','um'),
        x_size:size?Number(size[1]):width,y_size:size?Number(size[2]):height,size_unit:size?size[3].replace('~m','um'):'px',values});
    }
    if(!channels.length)bad('No image channels were found in this scan.');
    const seen=new Set();for(const c of channels){let n=c.name;if(seen.has(n))n+=' '+c.direction;while(seen.has(n))n+='_2';c.name=n;seen.add(n);}
    return channels;
  }
  // scan lines are stored from the bottom of the image upwards
  function png(c){
    let lo=Infinity,hi=-Infinity;for(const x of c.values){if(x<lo)lo=x;if(x>hi)hi=x;}
    const canvas=document.createElement('canvas');canvas.width=c.width;canvas.height=c.height;const g=canvas.getContext('2d'),img=g.createImageData(c.width,c.height);
    for(let y=0;y<c.height;y++)for(let x=0;x<c.width;x++){const s=hi>lo?Math.round((c.values[(c.height-1-y)*c.width+x]-lo)/(hi-lo)*255):0,at=(y*c.width+x)*4;img.data[at]=img.data[at+1]=img.data[at+2]=s;img.data[at+3]=255;}
    g.putImageData(img,0,0);
    return new Promise((ok,no)=>canvas.toBlob(b=>b?ok(b):no(Error('This image is too large to draw here.')),'image/png'));
  }
  const num=x=>String(+x.toPrecision(10));
  const q=s=>{if(/^[=+\-@\t\r]/.test(s))s="'"+s;return /[",\r\n]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s;};
  window.ConvertSpm=async function(file,target){
    if(file.size>150*1024*1024)bad('This file is too large to convert here.');
    let channels;try{channels=read(await file.arrayBuffer());}catch(e){if(e instanceof RangeError)bad('This scan is cut off or damaged.');throw e;}
    const first=channels[0];
    if(target==='json'){
      const parts=['{"channels":['];
      channels.forEach((c,i)=>{const {values,...info}=c;parts.push((i?',':'')+JSON.stringify(info).slice(0,-1)+',"row_order":"bottom to top","values":[',Array.from(values,num).join(','),']}');});
      parts.push(']}\n');
      return new Blob(parts,{type:'application/json'});
    }
    if(target==='csv'){
      if(channels.some(c=>c.width!==first.width||c.height!==first.height||c.x_size!==first.x_size||c.y_size!==first.y_size))bad('The channels in this scan have different grids. Choose JSON to keep each one.');
      const out=[['x ['+first.size_unit+']','y ['+first.size_unit+']',...channels.map(c=>q(c.name+(c.unit?' ['+c.unit+']':'')))].join(',')+'\r\n'];
      const dx=first.x_size/first.width,dy=first.y_size/first.height;
      for(let y=0;y<first.height;y++)for(let x=0;x<first.width;x++){const i=y*first.width+x;out.push(num((x+0.5)*dx)+','+num((y+0.5)*dy)+','+channels.map(c=>num(c.values[i])).join(',')+'\r\n');}
      return new Blob(out,{type:'text/csv'});
    }
    if(channels.length===1)return png(first);
    const out=[],base=file.name.replace(/\.[^.]+$/,'');
    for(let i=0;i<channels.length;i++)out.push({name:base+'-'+channels[i].name.replace(/[^\w.-]+/g,'_')+'-'+(i+1)+'.png',blob:await png(channels[i])});
    return {multi:out};
  };
})();
