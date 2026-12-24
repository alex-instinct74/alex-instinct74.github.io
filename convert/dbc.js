// DATASUS .dbc (DBF with PKWARE DCL compression) to DBF bytes, on device
(function(){
  const fail=m=>{throw Error(m);};
  const damaged='This .dbc file is damaged or cut off.';
  const CAP=512*1024*1024;
  function table(rep){
    const length=[];for(const b of rep)for(let k=(b>>4)+1;k;k--)length.push(b&15);
    const count=new Array(14).fill(0),offs=new Array(14).fill(0),symbol=[];
    for(const l of length)count[l]++;
    for(let l=1;l<13;l++)offs[l+1]=offs[l]+count[l];
    length.forEach((l,s)=>{if(l)symbol[offs[l]++]=s;});
    return {count,symbol};
  }
  const LIT=table([11,124,8,7,28,7,188,13,76,4,10,8,12,10,12,10,8,23,8,9,7,6,7,8,7,6,55,8,23,24,12,11,7,9,11,12,6,7,22,5,7,24,6,11,9,6,7,22,7,11,38,7,9,8,25,11,8,11,9,12,8,12,5,38,5,38,5,11,7,5,6,21,6,10,53,8,7,24,10,27,44,253,253,253,252,252,252,13,12,45,12,45,12,61,12,45,44,173]);
  const LEN=table([2,35,36,53,38,23]),DIST=table([2,20,53,230,247,151,248]);
  const BASE=[3,2,4,5,6,7,8,9,10,12,16,24,40,72,136,264],EXTRA=[0,0,0,0,0,0,0,0,1,2,3,4,5,6,7,8];
  function explode(u,head){
    let p=0,buf=0,left=0,size=Math.max(1<<16,u.length*8),out=new Uint8Array(head.length+size),o=head.length;
    out.set(head);
    const bit=()=>{if(!left){if(p>=u.length)fail(damaged);buf=u[p++];left=8;}const b=buf&1;buf>>=1;left--;return b;};
    const bits=n=>{let v=0;for(let i=0;i<n;i++)v|=bit()<<i;return v;};
    const decode=h=>{let code=0,first=0,index=0;for(let l=1;l<=13;l++){code|=bit()^1;const c=h.count[l];if(code<first+c)return h.symbol[index+code-first];index+=c;first=(first+c)<<1;code<<=1;}fail(damaged);};
    const room=n=>{if(o+n<=out.length)return;if(o+n>CAP)fail('This table is too large to convert here.');const bigger=new Uint8Array(Math.min(CAP,Math.max(out.length*2,o+n)));bigger.set(out.subarray(0,o));out=bigger;};
    const coded=bits(8),dict=bits(8);
    if(coded>1||dict<4||dict>6)fail(damaged);
    const start=o;
    for(;;){
      if(bit()){
        const s=decode(LEN),len=BASE[s]+bits(EXTRA[s]);
        if(len===519)break;
        const extra=len===2?2:dict,dist=(decode(DIST)<<extra)+bits(extra)+1;
        if(dist>o-start)fail(damaged);
        room(len);for(let i=0;i<len;i++,o++)out[o]=out[o-dist];
      }else{room(1);out[o++]=coded?decode(LIT):bits(8);}
    }
    return out.subarray(0,o);
  }
  window.ExplodeDbc=function(bytes){
    if(bytes.length<40)fail('This is not a .dbc table.');
    const d=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength),records=d.getUint32(4,true),head=d.getUint16(8,true),width=d.getUint16(10,true);
    if(head<33||!width||head+4>=bytes.length||(bytes[head+4]>1)||bytes[head+5]<4||bytes[head+5]>6)fail('This is not a DATASUS .dbc table (other programs also use this extension).');
    const out=explode(bytes.subarray(head+4),bytes.subarray(0,head));
    if(out.length<head+records*width)fail(damaged);
    out[head-1]=13; // the compressed container clears the header terminator
    return out;
  };
})();
