// Intel HEX and Motorola S-record firmware files to a raw binary image or a segment list, on device
(function(){
  const fail=m=>{throw Error(m);};
  const MAX_SPAN=64*1024*1024;
  function read(text){
    const lines=text.split(/\r\n|\n|\r/),chunks=[];let base=0,start=null,done=false,kind='',total=0;
    for(let i=0;i<lines.length;i++){
      const line=lines[i].trim();if(!line)continue;
      const where='Line '+(i+1);
      if(done)fail(where+' comes after the end record, so the file looks damaged.');
      const intel=line[0]===':',srec=/^S[0-9]/.test(line);
      if(!intel&&!srec)fail(where+' is not an Intel HEX or S-record line.');
      if(!kind)kind=intel?'Intel HEX':'Motorola S-record';
      if((kind==='Intel HEX')!==intel)fail('This file mixes two record formats.');
      const hex=line.slice(intel?1:2);if(hex.length<6||hex.length%2||/[^0-9a-f]/i.test(hex))fail(where+' is damaged.');
      const b=new Uint8Array(hex.length/2);let sum=0;for(let k=0;k<b.length;k++){b[k]=parseInt(hex.substr(k*2,2),16);sum=(sum+b[k])&255;}
      const word=(at,n)=>{let v=0;for(let k=0;k<n;k++)v=v*256+b[at+k];return v;};
      if(intel){
        if(b.length!==b[0]+5)fail(where+' has the wrong length.');
        if(sum!==0)fail(where+' has a bad checksum.');
        const type=b[3],data=b.subarray(4,b.length-1);
        if(type===0){if(data.length){chunks.push({at:base+word(1,2),data});total+=data.length;}}
        else if(type===1)done=true;
        else if(type===2&&data.length===2)base=word(4,2)*16;
        else if(type===4&&data.length===2)base=word(4,2)*65536;
        else if((type===3||type===5)&&data.length===4)start=type===5?word(4,4):word(4,2)*16+word(6,2);
        else fail(where+' is an unknown record type.');
      }else{
        const type=+line[1];
        if(b.length!==b[0]+1)fail(where+' has the wrong length.');
        if(sum!==255)fail(where+' has a bad checksum.');
        const width={0:2,1:2,2:3,3:4,5:2,6:3,7:4,8:3,9:2}[type];if(!width||b.length<width+2)fail(where+' is an unknown record type.');
        if(type>=1&&type<=3){const data=b.subarray(1+width,b.length-1);if(data.length){chunks.push({at:word(1,width),data});total+=data.length;}}
        else if(type>=7){start=word(1,width);done=true;}
      }
      if(total>MAX_SPAN)fail('This firmware is too large to convert here.');
    }
    if(!kind)fail('This file is empty.');
    if(kind==='Intel HEX'&&!done)fail('The end record is missing, so this file is probably cut off.');
    if(!chunks.length)fail('This file holds no data.');
    chunks.sort((a,b)=>a.at-b.at);
    const segments=[];
    for(const c of chunks){
      const last=segments[segments.length-1];
      if(last&&c.at<last.end)fail('Two records write to the same address (0x'+c.at.toString(16)+'), so the result would be a guess.');
      if(last&&c.at===last.end){last.parts.push(c.data);last.end+=c.data.length;}
      else segments.push({at:c.at,end:c.at+c.data.length,parts:[c.data]});
    }
    return {kind,start,segments};
  }
  window.ConvertHexFile=async function(file,target){
    if(file.size>200*1024*1024)fail('This file is too large to convert here.');
    const doc=read(new TextDecoder().decode(await file.arrayBuffer()).replace(/^\ufeff/,''));
    const hex=n=>'0x'+n.toString(16).toUpperCase().padStart(8,'0');
    const first=doc.segments[0].at,end=doc.segments[doc.segments.length-1].end;
    if(target==='json')return new Blob([JSON.stringify({format:doc.kind,start_address:doc.start===null?null:hex(doc.start),lowest_address:hex(first),data_bytes:doc.segments.reduce((a,s)=>a+s.end-s.at,0),segments:doc.segments.map(s=>({address:hex(s.at),length:s.end-s.at}))},null,2)+'\n'],{type:'application/json'});
    if(end-first>MAX_SPAN)fail('The data is spread from '+hex(first)+' to '+hex(end)+', too far apart for one binary image. Choose JSON to see the segments.');
    const out=new Uint8Array(end-first).fill(0xff); // gaps read like erased flash
    for(const s of doc.segments){let at=s.at-first;for(const p of s.parts){out.set(p,at);at+=p.length;}}
    return new Blob([out],{type:'application/octet-stream'});
  };
})();
