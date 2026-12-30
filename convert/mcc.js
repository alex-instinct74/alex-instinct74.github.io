// MacCaption closed caption files (.mcc) to SRT, VTT, TXT or SCC. Reads the CEA-608 field 1 captions (CC1) carried in the file.
(function(){
  const bad=m=>{throw new Error(m||'This is not a readable MacCaption (.mcc) file.');};
  const SHORT={P:'FB8080',Q:'FC8080',R:'FD8080',S:'9669',T:'6101',U:'E1000000',Z:'00'};
  for(let i=0;i<9;i++)SHORT['GHIJKLMNO'[i]]='FA0000'.repeat(i+1);
  const RATES={'24':[24,24000/1001],'25':[25,25],'30':[30,30000/1001],'30DF':[30,30000/1001,2],'50':[50,50],'60':[60,60000/1001],'60DF':[60,60000/1001,4]};
  function toScc(text){
    const lines=text.replace(/^\uFEFF/,'').split(/\r\n|\r|\n/);
    if(!/^File Format=MacCaption_MCC V[12]\.0/.test(lines[0]||''))bad();
    let rate=null,packets=0;const out=[];
    for(const line of lines){
      const r=/^Time Code Rate=(\S+)/.exec(line);if(r){rate=RATES[r[1].toUpperCase()];if(!rate)bad('This .mcc file uses a frame rate that is not supported.');continue;}
      const m=/^(\d\d):(\d\d):(\d\d)[:;.,](\d\d)(?:\.[01])?\s+(\S+)/.exec(line);if(!m)continue;
      if(!rate)bad('This .mcc file does not state its frame rate.');
      const hex=m[5].replace(/[G-UZ]/g,c=>SHORT[c]||c);
      if(!/^(?:[0-9A-Fa-f]{2})+$/.test(hex))bad('This .mcc file has a damaged caption line.');
      const b=hex.match(/../g).map(x=>parseInt(x,16));
      if(b[0]!==0x61||b[1]!==0x01||b[3]!==0x96||b[4]!==0x69)continue; // not a caption distribution packet
      let i=10;if(b[i]===0x71)i+=5;if(b[i]!==0x72)continue;
      packets++;
      // the packet states its true frame rate; fall back to the file header's
      const stated=[0,24000/1001,24,25,30000/1001,30,50,60000/1001,60][b[6]>>4];
      const count=b[i+1]&31,words=[];
      for(let k=0,p=i+2;k<count&&p+2<b.length;k++,p+=3){
        if((b[p]&7)!==4)continue; // valid, field 1
        if(!(b[p+1]&127)&&!(b[p+2]&127))continue;
        words.push(b[p+1].toString(16).padStart(2,'0')+b[p+2].toString(16).padStart(2,'0'));
      }
      if(!words.length)continue;
      const [fps,real,drop]=rate,minutes=+m[1]*60+ +m[2];
      let n=(minutes*60+ +m[3])*fps+ +m[4];if(drop)n-=drop*(minutes-Math.floor(minutes/10));
      // SCC counts 29.97 frames per second
      const f=Math.round(n/(stated||real)*30000/1001),p2=v=>String(v).padStart(2,'0');
      out.push(p2(Math.floor(f/108000))+':'+p2(Math.floor(f/1800)%60)+':'+p2(Math.floor(f/30)%60)+':'+p2(f%30)+'\t'+words.join(' '));
    }
    if(!packets)bad('No caption data was found in this .mcc file.');
    if(!out.length)bad('This .mcc file holds no CC1 captions.');
    return 'Scenarist_SCC V1.0\n\n'+out.join('\n\n')+'\n';
  }
  window.ConvertMcc=async function(file,target,convert){
    if(file.size>20*1024*1024)bad('This file is too large to convert here.');
    const scc=toScc(await file.text());
    if(target==='scc')return new Blob([scc],{type:'text/plain'});
    return convert(new File([scc],file.name.replace(/\.[^.]+$/,'')+'.scc'),target);
  };
})();
