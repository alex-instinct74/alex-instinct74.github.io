// Chess positions (.fen, .epd) to board diagrams (SVG or PNG), drawn on this device.
// Piece art: Cburnett and others, Wikimedia Commons, CC BY-SA 3.0, from the cm-chessboard sprite.
(function(){
  const bad=m=>{throw new Error(m||'This file holds no chess position that can be read.');};
  const SPRITE='https://cdn.jsdelivr.net/npm/cm-chessboard@8.7.7/assets/pieces/standard.svg';
  let art;
  async function pieces(){
    art=art||fetch(SPRITE).then(r=>{if(!r.ok)throw 0;return r.text();}).then(t=>{
      const doc=new DOMParser().parseFromString(t,'image/svg+xml'),out={};
      for(const id of ['wk','wq','wr','wb','wn','wp','bk','bq','br','bb','bn','bp']){const n=doc.getElementById(id);if(!n)throw 0;out[id]=new XMLSerializer().serializeToString(n);}
      return out;
    });
    try{return await art;}catch(e){art=null;bad('The piece drawings could not be loaded. Check the connection and try again.');}
  }
  function position(line){
    const f=line.trim().split(/\s+/),ranks=f[0].split('/');
    if(ranks.length!==8)return null;
    const squares=[];
    for(let r=0;r<8;r++){let c=0;for(const ch of ranks[r]){if(/[1-8]/.test(ch))c+=+ch;else if(/[pnbrqk]/i.test(ch)){squares.push([c,r,(ch===ch.toUpperCase()?'w':'b')+ch.toLowerCase()]);c++;}else return null;}if(c!==8)return null;}
    const id=(line.match(/\bid\s+"([^"]*)"/)||[])[1]||'';
    return {squares,turn:f[1]==='b'?'Black':f[1]==='w'?'White':'',id};
  }
  const esc=s=>s.replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'})[c]);
  function diagram(p,art){
    const caption=[p.id,p.turn&&p.turn+' to move'].filter(Boolean).join(' \u00b7 '),h=caption?364:344;
    let s='<svg xmlns="http://www.w3.org/2000/svg" width="688" height="'+h*2+'" viewBox="0 0 344 '+h+'">\n<!-- chess pieces: Cburnett and others, Wikimedia Commons, CC BY-SA 3.0 -->\n<rect width="344" height="'+h+'" fill="#fff"/>';
    s+='<defs>'+[...new Set(p.squares.map(x=>x[2]))].map(k=>art[k]).join('')+'</defs>';
    for(let r=0;r<8;r++)for(let c=0;c<8;c++)s+='<rect x="'+(18+c*40)+'" y="'+(6+r*40)+'" width="40" height="40" fill="'+((r+c)%2?'#b58863':'#f0d9b5')+'"/>';
    for(const [c,r,k] of p.squares)s+='<use href="#'+k+'" x="'+(18+c*40)+'" y="'+(6+r*40)+'"/>';
    const t=(x,y,v)=>'<text x="'+x+'" y="'+y+'" font-family="Arial, sans-serif" font-size="11" text-anchor="middle" fill="#333">'+v+'</text>';
    for(let i=0;i<8;i++)s+=t(10,30+i*40,8-i)+t(38+i*40,338,'abcdefgh'[i]);
    if(caption)s+=t(178,356,esc(caption));
    return s+'</svg>\n';
  }
  async function png(svg){
    const url=URL.createObjectURL(new Blob([svg],{type:'image/svg+xml'}));
    try{
      const img=new Image();await new Promise((ok,no)=>{img.onload=ok;img.onerror=()=>no(new Error('The diagram could not be drawn.'));img.src=url;});
      const c=document.createElement('canvas');c.width=img.width;c.height=img.height;c.getContext('2d').drawImage(img,0,0);
      return await new Promise(ok=>c.toBlob(ok,'image/png'));
    }finally{URL.revokeObjectURL(url);}
  }
  window.ConvertFen=async function(file,target){
    if(file.size>1024*1024)bad('This file is too large to draw as board diagrams.');
    const lines=(await file.text()).replace(/^\ufeff/,'').split(/\r\n|\n|\r/).filter(l=>l.trim()&&!/^\s*[#%;\[]/.test(l));
    const list=lines.map(position);
    if(!list.length)bad();
    const wrong=list.indexOf(null);if(wrong>=0)bad('Position '+(wrong+1)+' in this file is not a valid FEN or EPD line.');
    if(list.length>100)bad('This file holds more than 100 positions, which is too many to draw here.');
    const p=await pieces(),base=file.name.replace(/\.[^.]+$/,''),out=[];
    for(const x of list){const svg=diagram(x,p);out.push(target==='svg'?new Blob([svg],{type:'image/svg+xml'}):await png(svg));}
    if(out.length===1)return out[0];
    return {multi:out.map((blob,i)=>({name:base+'-position-'+(i+1)+'.'+target,blob}))};
  };
})();
