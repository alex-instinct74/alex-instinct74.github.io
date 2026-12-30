// AxoGraph data files (.axgd, .axgx) to CSV, one column per data column. Format layout follows AxoGraph's public-domain reader.
(function(){
  const bad=m=>{throw new Error(m||'This is not a readable AxoGraph data file, or it is damaged.');};
  function read(buf){
    const v=new DataView(buf),u=new Uint8Array(buf),size=buf.byteLength;let o=0;
    const need=n=>{if(n<0||o+n>size)bad();const at=o;o+=n;return at;};
    const i16=()=>v.getInt16(need(2)),i32=()=>v.getInt32(need(4)),f32=()=>v.getFloat32(need(4)),f64=()=>v.getFloat64(need(8));
    const magic=String.fromCharCode(...u.subarray(need(4),4));
    let format,count;
    if(magic==='AxGr'){format=i16();if(format!==1&&format!==2)bad('This AxoGraph file version is not supported.');count=i16();}
    else if(magic==='axgx'){format=i32();if(format<3||format>6)bad('This AxoGraph file version is not supported.');format=6;count=i32();}
    else bad();
    if(!(count>0&&count<=4096))bad();
    const columns=[];let total=0;
    const series=(n,first,step)=>({n,get:i=>first+i*step});
    const array=(n,width,get)=>{const at=need(n*width);return {n,get:i=>get(at+i*width)};};
    const pascal=()=>{const at=need(80);return new TextDecoder('macintosh').decode(u.subarray(at+1,at+1+Math.min(u[at],79))).replace(/\0.*$/,'');};
    for(let c=0;c<count;c++){
      const n=i32();if(n<0)bad();total+=n;if(total>20000000)bad('This file holds too many values to convert in the browser.');
      let title,data;
      if(format===1){title=pascal();data=array(n,4,p=>v.getFloat32(p));}
      else if(format===2){
        title=pascal();
        if(c===0){const first=f32(),step=f32();data=series(n,first,step);}
        else{const scale=f32();data=array(n,2,p=>v.getInt16(p)*scale);}
      }else{
        const type=i32(),len=i32(),at=need(len);title=new TextDecoder('utf-16be').decode(u.subarray(at,at+len)).replace(/\0+$/,'');
        if(type===4)data=array(n,2,p=>v.getInt16(p));
        else if(type===5)data=array(n,4,p=>v.getInt32(p));
        else if(type===6)data=array(n,4,p=>v.getFloat32(p));
        else if(type===7)data=array(n,8,p=>v.getFloat64(p));
        else if(type===9){const first=f64(),step=f64();data=series(n,first,step);}
        else if(type===10){const scale=f64(),offset=f64();data=array(n,2,p=>v.getInt16(p)*scale+offset);}
        else bad('This file has a column type that is not supported.');
      }
      columns.push({title:title||'Column '+(c+1),...data});
    }
    return columns;
  }
  const quote=s=>{if(/^[=+\-@\t\r]/.test(s))s="'"+s;return /[",\r\n]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s;};
  window.ConvertAxograph=async function(file){
    if(file.size>100*1024*1024)bad('This file is too large to convert here.');
    const cols=read(await file.arrayBuffer());
    const rows=cols.reduce((m,c)=>Math.max(m,c.n),0);
    if(!rows)bad('This file holds no data.');
    if(rows*cols.length>20000000)bad('This file holds too many values to convert in the browser.');
    const parts=[cols.map(c=>quote(c.title)).join(',')+'\r\n'];let chunk=[];
    for(let r=0;r<rows;r++){chunk.push(cols.map(c=>r<c.n?c.get(r):'').join(','));if(chunk.length===20000){parts.push(chunk.join('\r\n')+'\r\n');chunk=[];}}
    if(chunk.length)parts.push(chunk.join('\r\n')+'\r\n');
    return new Blob(parts,{type:'text/csv'});
  };
})();
