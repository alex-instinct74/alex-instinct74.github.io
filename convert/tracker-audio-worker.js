import decode,{info} from './tracker-openmpt.js?v=1';

const RATE=44100, SECONDS=120, MAX=8*1024*1024;
function ascii(b,p,n){return String.fromCharCode(...b.subarray(p,p+n));}
// older and rarer trackers: the engine identifies these from their contents
const BY_ENGINE=['669','okt','far','ult','stm','dbm','digi','dmf','dsm','gdm','imf','plm','psm','ptm',
  'mtm','med','mt2','ams','dsym','dtm','symmod','umx','gt2','gtk','xmf','cba','667','c67','fmt','mus','rtm','stp','puma','mms','sfx','sfx2','ice'];
// extensions whose content the engine reports under another name
const ALSO={mms:['sfx2'],sfx:['stk'],ice:['stk']};
function matches(b,ext){
  if(BY_ENGINE.includes(ext))return b.length>=64;
  if(ext==='xm')return b.length>=80&&ascii(b,0,17)==='Extended Module: '&&b[37]===26;
  if(ext==='it')return b.length>=192&&ascii(b,0,4)==='IMPM';
  if(ext==='s3m')return b.length>=96&&b[28]===26&&ascii(b,44,4)==='SCRM';
  if(ext==='mod')return b.length>=1084&&/^(?:M\.K\.|M!K!|M&K!|N\.T\.|FLT[48]|[1-9]CHN|[1-9]\dC[HN]|CD81|OCTA|OKTA|8CHN)$/.test(ascii(b,1080,4));
  return false;
}
function wav(left,right){
  const n=left.length;
  if(!n||n!==right.length||n>RATE*SECONDS)throw Error('No complete audio frames were produced.');
  const a=new ArrayBuffer(44+n*4),d=new DataView(a);
  d.setUint32(0,0x52494646); d.setUint32(4,a.byteLength-8,true); d.setUint32(8,0x57415645);
  d.setUint32(12,0x666d7420);d.setUint32(16,16,true);d.setUint16(20,1,true);d.setUint16(22,2,true);
  d.setUint32(24,RATE,true);d.setUint32(28,RATE*4,true);d.setUint16(32,4,true);d.setUint16(34,16,true);
  d.setUint32(36,0x64617461);d.setUint32(40,n*4,true);
  function pcm(v){
    if(!Number.isFinite(v))throw Error('Invalid tracker PCM data.');
    return Math.round(Math.max(-1,Math.min(1,v))*(v<0?32768:32767));
  }
  for(let i=0,k=44;i<n;i++,k+=4){d.setInt16(k,pcm(left[i]),true);d.setInt16(k+2,pcm(right[i]),true);}
  return a;
}
self.onmessage=async ev=>{
  try{
    const b=new Uint8Array(ev.data.buffer), ext=ev.data.ext;
    if(b.byteLength>MAX||!matches(b,ext))throw Error('The file does not match the supported '+ext.toUpperCase()+' tracker format.');
    const meta=await info(b);
    if(ext!=='umx'&&meta.type!==ext&&!(ALSO[ext]||[]).includes(meta.type))throw Error('The decoded tracker format does not match the file extension.');
    const decoded=await decode(b,{sampleRate:RATE,channels:2,duration:SECONDS});
    const [left,right]=decoded.channelData;
    if(decoded.sampleRate!==RATE||!left||!right)throw Error('No audio was rendered from this tracker module.');
    const buffer=wav(left,right);
    self.postMessage({buffer},[buffer]);
  }catch(e){
    self.postMessage({error:e instanceof Error?String(e.message).slice(0,300):'Could not render the tracker module.'});
  }
};
