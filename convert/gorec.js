// Go game records from Tygem (.gib) and wBaduk (.ngf) to standard SGF. Runs only on this device.
(function(){
  const bad=m=>{throw new Error(m||'This game record is damaged.');};
  function decode(bytes){
    try{return new TextDecoder('utf-8',{fatal:true}).decode(bytes);}catch(e){}
    const head=new TextDecoder('windows-1252').decode(bytes.subarray(0,200));
    const kind=(head.match(/GIBOKIND=(\w+)/)||[])[1];
    const as=c=>new TextDecoder(c).decode(bytes);
    if(kind==='Korea')return as('euc-kr');
    if(kind==='China')return as('gb18030');
    if(kind==='Japan')return as('shift_jis');
    // Chinese records use these everyday characters; the same bytes read as Korean do not produce them
    const zh=as('gb18030');
    return (zh.slice(0,600).match(/[战胜负段黑白棋赛国级业让贴目]/g)||[]).length>=2?zh:as('euc-kr');
  }
  const L='abcdefghijklmnopqrs';
  const at=(x,y,n)=>x>=0&&y>=0&&x<n&&y<n?L[x]+L[y]:null;
  function handicap(h,n){
    const a=n>=13?3:2,b=n-1-a,m=(n-1)/2,p=[[a,b],[b,a],[a,a],[b,b]];
    if(h<=4)return p.slice(0,h);
    if(h>=6)p.push([a,m],[b,m]);
    if(h>=8)p.push([m,a],[m,b]);
    if(h%2)p.push([m,m]);
    return p;
  }
  const esc=s=>String(s).replace(/[\\\]]/g,'\\$&');
  function sgf(props,setup,moves){
    let s='(;GM[1]FF[4]CA[UTF-8]';
    for(const [k,v] of Object.entries(props))if(v!==''&&v!==undefined)s+=k+'['+esc(v)+']';
    if(setup.length)s+='AB'+setup.map(([x,y])=>'['+L[x]+L[y]+']').join('');
    return s+moves.map(([c,v],i)=>(i%10===0?'\n':'')+';'+c+'['+v+']').join('')+')\n';
  }
  const player=raw=>{const m=raw.trim().match(/^([^()]+)\(([^()]*)\)$/);return m?[m[1].trim(),m[2]]:[raw.trim(),''];};
  function gib(text){
    const lines=text.split('\n').map(l=>l.trim());
    if(!lines.some(l=>l==='\\HS'||l==='\\GS'))bad('This is not a Tygem .gib game record.');
    const p={SZ:'19'},moves=[];let setup=[];
    const result=(l,t,z)=>{const g=(l.match(t)||[])[1],s=(l.match(z)||[])[1];if(g===undefined||s===undefined)return '';
      return {0:'B+'+s/10,1:'W+'+s/10,3:'B+R',4:'W+R',7:'B+T',8:'W+T'}[+g]||'';};
    for(const l of lines){
      let m;
      if((m=l.match(/^\\\[GAME(BLACK|WHITE)NAME=(.*)\\\]$/))){const [n,r]=player(m[2]),c=m[1][0];p['P'+c]=n;p[c+'R']=r;}
      else if(l.startsWith('\\[GAMEINFOMAIN=')){p.RE=p.RE||result(l,/GRLT:(\d+),/,/ZIPSU:(\d+),/);const k=l.match(/GONGJE:(\d+),/);if(k&&p.KM===undefined)p.KM=String(k[1]/10);}
      else if(l.startsWith('\\[GAMETAG=')){
        const d=l.match(/C(\d{4}):(\d\d):(\d\d)/);if(d&&!p.DT)p.DT=d.slice(1,4).join('-');
        p.RE=p.RE||result(l,/,W(\d+),/,/,Z(\d+),/);const k=l.match(/,G(\d+),/);if(k&&p.KM===undefined)p.KM=String(k[1]/10);
      }else if(l.startsWith('INI ')){const h=parseInt(l.split(/\s+/)[3],10);if(h>=2&&h<=9){p.HA=String(h);setup=handicap(h,19);}}
      else if(l.startsWith('STO ')){const f=l.split(/\s+/),v=at(+f[4],+f[5],19);if(f.length<6||v===null)bad('This game record has a move outside the board.');moves.push([f[3]==='1'?'B':'W',v]);}
      else if(l.startsWith('SKI ')){const c=l.split(/\s+/)[3];if(c==='1'||c==='2')moves.push([c==='1'?'B':'W','']);}
    }
    if(!moves.length)bad('This game record holds no moves.');
    return sgf(p,setup,moves);
  }
  function ngf(text){
    const lines=text.split('\n').map(l=>l.trim());
    const moves=[];
    for(const l of lines){
      if(!/^PM..[BW]/.test(l)||l.length<7)continue;
      const x=l.charCodeAt(5)-66,y=l.charCodeAt(6)-66;
      moves.push([l[4],at(x,y,19)||'']);
    }
    if(!moves.length)bad('This is not a wBaduk .ngf game record, or it holds no moves.');
    if(lines[0].startsWith('GI')){
      // an older header layout that does not say which player took which colour
      const gi=lines.filter(l=>l.startsWith('GI')).map(l=>l.slice(2).trim());
      if(moves[0][0]==='W')bad('This older .ngf layout with handicap stones is not supported.');
      const d=gi.map(v=>v.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/)).find(Boolean);
      return sgf({SZ:'19',GN:gi[0]||'',DT:d?d[1]+'-'+d[2].padStart(2,'0')+'-'+d[3].padStart(2,'0'):'',GC:'Players as listed in the file (colours not stated): '+[gi[1],gi[2]].filter(Boolean).join(', ')},[],moves);
    }
    if(lines.length<11)bad();
    const size=parseInt(lines[1],10)||19;if(size!==19)bad('Only 19x19 .ngf records are supported.');
    const ha=parseInt(lines[5],10)||0;let komi=parseInt(lines[7],10)||0;if(ha===0)komi+=0.5;
    const who=l=>{const f=l.split(/\s+/);return [f[0]||'',f.length>1?f[f.length-1].replace(/\*$/,'').replace('DP','p').replace('K','k').replace('D','d'):''];};
    const [PW,WR]=who(lines[2]),[PB,BR]=who(lines[3]);
    const r=lines[10],w=/hite win|lack lose/.test(r)?'W':/lack win|hite lose/.test(r)?'B':'';
    let margin=r.includes('resign')?'R':r.includes('time')?'T':(r.match(/\d+(\.\d+)?/g)||[]).pop()||'';
    const d=lines[8].match(/^(\d{4})(\d\d)(\d\d)/);
    return sgf({SZ:'19',PB,BR,PW,WR,KM:komi?String(komi):'',HA:ha>=2?String(ha):'',RE:w?w+'+'+margin:'',DT:d?d.slice(1,4).join('-'):''},ha>=2&&ha<=9?handicap(ha,19):[],moves);
  }
  window.ConvertGoRec=async function(file){
    if(file.size>5*1024*1024)bad('This file is too large for a game record.');
    const text=decode(new Uint8Array(await file.arrayBuffer()));
    return new Blob([(/\.gib$/i.test(file.name)?gib:ngf)(text)],{type:'application/x-go-sgf'});
  };
})();
