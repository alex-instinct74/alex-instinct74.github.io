// Across Lite .puz crosswords, Windows Write .wri, Cardfile .crd and Psion .tcr books
(function(){
  const bad=m=>{throw Error(m||'This file is damaged or cut off.');};
  const le16=(b,o)=>b[o]|b[o+1]<<8,le32=(b,o)=>(b[o]|b[o+1]<<8|b[o+2]<<16|b[o+3]<<24)>>>0;
  const win=new TextDecoder('windows-1252');
  const esc=s=>s.replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
  function puz(b){
    if(b.length<0x34||win.decode(b.subarray(2,13))!=='ACROSS&DOWN')bad('This is not an Across Lite .puz crossword.');
    const w=b[0x2c],h=b[0x2d],n=le16(b,0x2e),locked=le16(b,0x32)!==0,size=w*h;
    if(!w||!h||0x34+size*2>b.length)bad();
    const dec=b[0x18]>='2'.charCodeAt(0)?new TextDecoder():win;
    const sol=b.subarray(0x34,0x34+size);let p=0x34+size*2;
    const str=()=>{let e=b.indexOf(0,p);if(e<0)e=b.length;const s=dec.decode(b.subarray(p,e));p=e+1;return s;};
    const title=str(),author=str(),copyright=str(),clues=[];for(let i=0;i<n;i++){if(p>=b.length)bad();clues.push(str());}
    const notes=p<b.length?str():'';
    const block=(x,y)=>x<0||y<0||x>=w||y>=h||sol[y*w+x]===46||sol[y*w+x]===58;
    const across=[],down=[],numbers=Array(size).fill(0);let num=0,c=0;
    const word=(x,y,dx,dy)=>{let s='';while(!block(x,y)){s+=String.fromCharCode(sol[y*w+x]);x+=dx;y+=dy;}return locked?null:s;};
    for(let y=0;y<h;y++)for(let x=0;x<w;x++){
      if(block(x,y))continue;
      const a=block(x-1,y)&&!block(x+1,y),d=block(x,y-1)&&!block(x,y+1);
      if(!a&&!d)continue;
      numbers[y*w+x]=++num;
      if(a)across.push({number:num,clue:clues[c++]??'',answer:word(x,y,1,0)});
      if(d)down.push({number:num,clue:clues[c++]??'',answer:word(x,y,0,1)});
    }
    if(c!==n)bad('The clue list in this crossword does not match its grid.');
    const grid=Array.from({length:h},(_,y)=>win.decode(sol.subarray(y*w,y*w+w)).replace(/:/g,'.'));
    return {title,author,copyright,notes,width:w,height:h,answersLocked:locked,grid,numbers,across,down};
  }
  function puzHtml(d){
    const table=answers=>'<table>'+d.grid.map((row,y)=>'<tr>'+[...row].map((ch,x)=>ch==='.'?'<td class="b"></td>':'<td>'+(d.numbers[y*d.width+x]?'<i>'+d.numbers[y*d.width+x]+'</i>':'')+(answers?'<b>'+esc(ch)+'</b>':'')+'</td>').join('')+'</tr>').join('')+'</table>';
    const list=(name,l)=>'<div><h2>'+name+'</h2>'+l.map(c=>'<p><strong>'+c.number+'.</strong> '+esc(c.clue)+'</p>').join('')+'</div>';
    return '<!doctype html><html><head><meta charset="utf-8"><title>'+esc(d.title||'Crossword')+'</title><style>body{font:14px sans-serif;margin:24px;color:#000}h1{font-size:20px;margin:0 0 4px}table{border-collapse:collapse;margin:14px 0}td{width:28px;height:28px;border:1px solid #000;position:relative;text-align:center;padding:0;-webkit-print-color-adjust:exact;print-color-adjust:exact}td.b{background:#000}td i{position:absolute;top:0;left:2px;font:9px sans-serif}td b{font:16px sans-serif}.c{display:flex;gap:32px}.c p{margin:3px 0}.key{break-before:page;margin-top:48px}</style></head><body><h1>'+esc(d.title||'Crossword')+'</h1><div>'+esc([d.author,d.copyright].filter(Boolean).join(' · '))+'</div>'+table(false)+(d.notes?'<p>'+esc(d.notes)+'</p>':'')+'<div class="c">'+list('Across',d.across)+list('Down',d.down)+'</div><div class="key"><h2>Answers</h2>'+(d.answersLocked?'<p>The answers in this puzzle are locked by its author, so no answer key can be shown.</p>':table(true))+'</div></body></html>';
  }
  function tcr(b){
    if(win.decode(b.subarray(0,9))!=='!!8-Bit!!')bad('This is not a Psion .tcr book.');
    let p=9;const dict=[];
    for(let i=0;i<256;i++){if(p>=b.length)bad();const n=b[p++];if(p+n>b.length)bad();dict.push(b.subarray(p,p+n));p+=n;}
    let len=0;for(let i=p;i<b.length;i++)len+=dict[b[i]].length;
    if(len>64<<20)bad('This book is too large.');
    const out=new Uint8Array(len);let at=0;for(let i=p;i<b.length;i++){out.set(dict[b[i]],at);at+=dict[b[i]].length;}
    // the format does not record a character set: UTF-8, else Cyrillic when most letters are high bytes, else Western
    try{return new TextDecoder('utf-8',{fatal:true}).decode(out);}catch(e){}
    let high=0,low=0;for(const c of out){if(c>=0xc0)high++;else if((c|32)>=97&&(c|32)<=122)low++;}
    return new TextDecoder(high>low?'windows-1251':'windows-1252').decode(out);
  }
  function wri(b){
    if(b.length<128||(b[0]!==0x31&&b[0]!==0x32)||b[1]!==0xbe||b[2]||le16(b,4)!==0xab00||!le16(b,96))bad('This is not a Windows Write .wri document.');
    const fcMac=le32(b,14),pnPara=le16(b,18),pnEnd=le16(b,20);
    if(fcMac<128||fcMac>b.length)bad();
    const parts=[];let from=128;
    for(let pn=pnPara;pn<pnEnd&&from<fcMac;pn++){
      const at=pn*128;if(at+128>b.length)bad();const count=b[at+127];
      for(let i=0;i<count;i++){
        const e=at+4+i*6,lim=Math.min(le32(b,e),fcMac),prop=le16(b,e+4);
        const q=at+4+prop;
        // pictures and embedded objects, and running headers or footers, are not body text
        const skip=prop!==0xffff&&q+18<=at+128&&b[q]>=17&&(b[q+17]&0x16)!==0;
        if(!skip&&lim>from)parts.push(b.subarray(from,lim));
        from=Math.max(from,lim);
      }
    }
    if(from<fcMac)parts.push(b.subarray(from,fcMac));
    return parts.map(x=>win.decode(x)).join('').replace(/[\x00-\x08\x0b\x0e-\x1f]/g,'').replace(/\r\n?/g,'\n').replace(/\x0c/g,'\n\n');
  }
  function crd(b){
    const sig=win.decode(b.subarray(0,3));
    if(sig==='RRG')bad('This card file was saved with embedded objects (RRG variant), which is not supported.');
    if(sig!=='MGC')bad('This is not a Windows Cardfile .crd file.');
    const n=le16(b,3),cards=[];if(5+n*52>b.length)bad();
    const text=x=>{const z=x.indexOf(0);return win.decode(z<0?x:x.subarray(0,z)).replace(/\r\n?/g,'\n');};
    for(let i=0;i<n;i++){
      const e=5+i*52;let p=le32(b,e+6);const title=text(b.subarray(e+11,e+51));
      if(p+4>b.length)bad();
      const pic=le16(b,p);p+=2;if(pic)p+=8+pic;
      if(p+2>b.length)bad();const len=le16(b,p);p+=2;if(p+len>b.length)bad();
      cards.push({title,text:text(b.subarray(p,p+len)),picture:!!pic});
    }
    return cards;
  }
  const blob=(s,type)=>new Blob([s],{type:type+';charset=utf-8'});
  window.ConvertOldDocument=async(file,ext,target)=>{
    if(file.size>32<<20)bad('These documents are limited to 32 MB.');
    const b=new Uint8Array(await file.arrayBuffer());
    if(ext==='puz'){const d=puz(b);if(target==='json'){delete d.numbers;return blob(JSON.stringify(d,null,1),'application/json');}return blob(puzHtml(d),'text/html');}
    if(ext==='tcr')return blob(tcr(b),'text/plain');
    if(ext==='wri')return blob(wri(b),'text/plain');
    const cards=crd(b);
    if(target==='csv'){const cell=s=>'"'+(/^[=+\-@\t]/.test(s)?"'":'')+s.replace(/"/g,'""')+'"';return blob('\ufeff'+['title,text',...cards.map(c=>cell(c.title)+','+cell(c.text))].join('\r\n')+'\r\n','text/csv');}
    return blob(cards.map(c=>c.title+'\n'+'-'.repeat(Math.max(3,c.title.length))+'\n'+c.text+(c.picture?'\n[picture not included]':'')).join('\n\n')+'\n','text/plain');
  };
})();
