// Laser-scan text point clouds (.pts, .ptx) to PLY, CSV or XYZ, on device
(function(){
  const fail=m=>{throw Error(m);};
  window.ConvertPointScan=async function(file,ext,target){
    if(file.size>128*1024*1024)fail('This file is too large to convert here.');
    const text=await file.text();
    if(text.indexOf('\u0000')>=0)fail('This is not a text point cloud (a camera raw file can share this extension).');
    const lines=text.replace(/^\uFEFF/,'').split(/\r?\n/);
    while(lines.length&&!lines[lines.length-1].trim())lines.pop();
    const fields=l=>l.trim().split(/[\s,;]+/);
    const nums=(f,at)=>{const v=f.map(Number);if(v.some(x=>!Number.isFinite(x))||f[0]==='')fail('Line '+(at+1)+' is not a row of numbers.');return v;};
    const pts=[];let width=0,i=0;
    const check=(f,at)=>{if(!width){if(![3,4,6,7].includes(f.length))fail('Line '+(at+1)+' has the wrong number of values ('+f.length+'); a point needs 3, 4, 6 or 7.');width=f.length;}else if(f.length!==width)fail('Line '+(at+1)+' has a different number of values than the first point. The file may be damaged or cut off.');};
    const add=p=>{pts.push(p);if(pts.length>4e6)fail('This scan has too many points to convert here.');};
    if(ext==='ptx'){
      while(i<lines.length){
        const take=n=>{if(i>=lines.length)fail('This PTX file is cut off.');const f=fields(lines[i]);const v=nums(f,i);if(v.length!==n)fail('Line '+(i+1)+' does not look like a PTX scan header.');i++;return v;};
        const [cols]=take(1),[rows]=take(1);
        if(!Number.isInteger(cols)||!Number.isInteger(rows)||cols<0||rows<0)fail('This PTX file has a bad scan size.');
        take(3);take(3);take(3);take(3);
        const m=[take(4),take(4),take(4),take(4)];
        const count=cols*rows;
        if(count>lines.length-i)fail('This PTX file is cut off: a scan has fewer points than its header says.');
        for(let n=0;n<count;n++,i++){
          const f=fields(lines[i]);check(f,i);
          if(width!==4&&width!==7)fail('PTX points need x, y, z, intensity and optionally red, green, blue.');
          const v=nums(f,i);
          if(v[0]===0&&v[1]===0&&v[2]===0)continue; // no return for this grid cell
          const xyz=[0,1,2].map(c=>v[0]*m[0][c]+v[1]*m[1][c]+v[2]*m[2][c]+m[3][c]);
          add({x:xyz[0],y:xyz[1],z:xyz[2],s:xyz.map(String),i:f[3],c:width===7?f.slice(4,7):null});
        }
      }
    }else{
      for(;i<lines.length;i++){
        const f=fields(lines[i]);
        if(f.length===1&&/^\d+$/.test(f[0])){
          const count=Number(f[0]);
          let n=0;
          while(n<count){i++;if(i>=lines.length)fail('This PTS file is cut off: it has fewer points than its header says.');const g=fields(lines[i]);check(g,i);const v=nums(g,i);add({x:v[0],y:v[1],z:v[2],s:g.slice(0,3),i:width===4||width===7?g[3]:null,c:width>=6?g.slice(width-3):null});n++;}
          continue;
        }
        if(f.length===1&&f[0]==='')continue;
        if(i===0&&/^\/\//.test(f[0]))continue;
        check(f,i);const v=nums(f,i);add({x:v[0],y:v[1],z:v[2],s:f.slice(0,3),i:width===4||width===7?f[3]:null,c:width>=6?f.slice(width-3):null});
      }
    }
    if(!pts.length)fail('No points were found in this file.');
    const hasI=width===4||width===7,hasC=width===6||width===7;
    if(hasC&&pts.some(p=>p.c.some(v=>!(Number(v)>=0&&Number(v)<=255&&Number.isInteger(Number(v))))))fail('The color values in this file are not whole numbers from 0 to 255.');
    if(target==='ply'){
      const size=24+(hasI?4:0)+(hasC?3:0),view=new DataView(new ArrayBuffer(size*pts.length));let o=0;
      for(const p of pts){view.setFloat64(o,p.x,true);view.setFloat64(o+8,p.y,true);view.setFloat64(o+16,p.z,true);o+=24;if(hasI){view.setFloat32(o,Number(p.i),true);o+=4;}if(hasC)for(const v of p.c)view.setUint8(o++,Number(v));}
      const header='ply\nformat binary_little_endian 1.0\nelement vertex '+pts.length+'\nproperty double x\nproperty double y\nproperty double z\n'+(hasI?'property float intensity\n':'')+(hasC?'property uchar red\nproperty uchar green\nproperty uchar blue\n':'')+'end_header\n';
      return new Blob([header,view.buffer],{type:'application/octet-stream'});
    }
    const sep=target==='csv'?',':' ';
    const parts=target==='csv'?[['x','y','z',...(hasI?['intensity']:[]),...(hasC?['red','green','blue']:[])].join(',')+'\n']:[];
    for(const p of pts)parts.push(p.s.join(sep)+(target==='csv'?(hasI?sep+p.i:'')+(hasC?sep+p.c.join(sep):''):'')+'\n');
    return new Blob(parts,{type:target==='csv'?'text/csv':'text/plain'});
  };
})();
