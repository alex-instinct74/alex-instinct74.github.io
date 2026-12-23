// DOS-era text art and info files (.nfo, .diz, .ans), read on this device
(function(){
  const LIMIT=2*1024*1024, MAXROWS=2000;
  const bad=m=>{throw Error(m);};
  const HIGH='ÇüéâäàåçêëèïîìÄÅÉæÆôöòûùÿÖÜ¢£¥₧ƒáíóúñÑªº¿⌐¬½¼¡«»░▒▓│┤╡╢╖╕╣║╗╝╜╛┐└┴┬├─┼╞╟╚╔╩╦╠═╬╧╨╤╥╙╘╒╓╫╪┘┌█▄▌▐▀αßΓπΣσµτΦΘΩδ∞φε∩≡±≥≤⌠⌡÷≈°∙·√ⁿ²■\u00a0';
  const LOW=' ☺☻♥♦♣♠•◘○◙♂♀♪♫☼►◄↕‼¶§▬↨↑↓→←∟↔▲▼';
  const cp437=b=>{let s='';for(const c of b)s+=c>127?HIGH[c-128]:c===127?'⌂':c<32&&c&&![9,10,13,26,27].includes(c)?LOW[c]:String.fromCharCode(c);return s;};
  const PAL=['#000000','#aa0000','#00aa00','#aa5500','#0000aa','#aa00aa','#00aaaa','#aaaaaa','#555555','#ff5555','#55ff55','#ffff55','#5555ff','#ff55ff','#55ffff','#ffffff'];
  function color(n){
    if(n<16)return PAL[n];
    if(n>231){const v=8+(n-232)*10;return 'rgb('+v+','+v+','+v+')';}
    const c=n-16,v=x=>x?55+x*40:0;return 'rgb('+v(c/36|0)+','+v((c/6|0)%6)+','+v(c%6)+')';
  }
  async function read(file){
    if(file.size>LIMIT)bad('This file is too large to read here.');
    let b=new Uint8Array(await file.arrayBuffer()),width=0;
    // a SAUCE record at the end names the art width
    const s=b.length-128;
    if(s>=0&&String.fromCharCode(...b.subarray(s,s+5))==='SAUCE'){
      if(b[s+94]===1)width=b[s+96]|b[s+97]<<8;
      const comments=b[s+104];let end=s-(comments?5+64*comments:0);
      if(b[end-1]===26)end--;
      b=b.subarray(0,Math.max(0,end));
    }
    let text;
    if((b[0]===255&&b[1]===254)||(b[0]===254&&b[1]===255))text=new TextDecoder(b[0]===255?'utf-16le':'utf-16be').decode(b);
    else{
      if(b.filter(c=>!c).length>b.length/50)bad('This is not a text file.');
      if(b.some(c=>c>127)){try{text=new TextDecoder('utf-8',{fatal:true}).decode(b);}catch(e){}}
      if(text===undefined){const eof=b.indexOf(26);text=cp437(eof<0?b:b.subarray(0,eof));}
    }
    text=text.replace(/^\uFEFF/,'');
    if(!text.trim())bad('This file is empty.');
    return {text,width:width>0&&width<=320?width:0};
  }
  // plays the text onto a grid of cells, following ANSI cursor and color codes
  function screen(text,width,wrap){
    const rows=[];let x=0,y=0,fg=7,bg=0,bold=false,reverse=false,saved=[0,0],drawn=false;
    const line=()=>{if(y>=MAXROWS)bad('This art is too tall to draw.');while(rows.length<=y)rows.push([]);return rows[y];};
    const re=/\x1b\[([0-?]*)[ -\/]*([@-~])|\x1b.|\r\n|[\s\S]/g;
    for(const m of text.matchAll(re)){
      const t=m[0];
      if(m[2]){
        const p=m[1].replace(/^[?<=>]/,'').split(';').map(v=>Number(v)||0),n=p[0]||1,c=m[2];
        if(c==='m'){
          for(let i=0;i<p.length;i++){
            const k=p[i];
            if(k===0){fg=7;bg=0;bold=false;reverse=false;}else if(k===1)bold=true;else if(k===22)bold=false;else if(k===7)reverse=true;else if(k===27)reverse=false;
            else if(k>=30&&k<=37)fg=k-30;else if(k===39)fg=7;else if(k>=40&&k<=47)bg=k-40;else if(k===49)bg=0;else if(k>=90&&k<=97)fg=k-82;else if(k>=100&&k<=107)bg=k-92;
            else if(k===38||k===48){let v=null;if(p[i+1]===5){v=color(p[i+2]&255);i+=2;}else if(p[i+1]===2){v='rgb('+(p[i+2]&255)+','+(p[i+3]&255)+','+(p[i+4]&255)+')';i+=4;}if(v){if(k===38)fg=v;else bg=v;}}
          }
        }else if(c==='A')y=Math.max(0,y-n);else if(c==='B')y+=n;else if(c==='C')x=Math.min(width-1,x+n);else if(c==='D')x=Math.max(0,Math.min(x,width-1)-n);
        else if(c==='H'||c==='f'){y=Math.max(0,(p[0]||1)-1);x=Math.min(width-1,Math.max(0,(p[1]||1)-1));}
        else if(c==='s')saved=[x,y];else if(c==='u')[x,y]=saved;
        else if(c==='J'&&p[0]===2){rows.length=0;x=0;y=0;}
        else if(c==='K'){const r=line();if(p[0]===0)r.length=Math.min(r.length,x);}
        if(y>=MAXROWS)bad('This art is too tall to draw.');
      }else if(t==='\r\n'||t==='\n'){x=0;y++;drawn=true;}
      else if(t==='\r')x=0;
      else if(t==='\t'){x=Math.min(width-1,(x/8+1|0)*8);}
      else if(t[0]!=='\x1b'&&t>=' '){
        if(x>=width){if(!wrap)continue;x=0;y++;}
        const front=typeof fg==='number'?PAL[bold&&fg<8?fg+8:fg]:fg,back=typeof bg==='number'?PAL[bg]:bg;
        line()[x++]={c:t,f:reverse?back:front,b:reverse?front:back};drawn=true;
      }
    }
    while(rows.length&&!(rows[rows.length-1]||[]).some(c=>c&&(c.c!==' '||c.b!==PAL[0])))rows.pop();
    if(!drawn||!rows.length)bad('There is nothing to draw in this file.');
    return rows;
  }
  // box drawing characters as arm weights: up, down, left, right (1 single, 2 double)
  const BOX={'─':'0011','│':'1100','┌':'0101','┐':'0110','└':'1001','┘':'1010','├':'1101','┤':'1110','┬':'0111','┴':'1011','┼':'1111','═':'0022','║':'2200','╒':'0102','╓':'0201','╔':'0202','╕':'0120','╖':'0210','╗':'0220','╘':'1002','╙':'2001','╚':'2002','╛':'1020','╜':'2010','╝':'2020','╞':'1102','╟':'2201','╠':'2202','╡':'1120','╢':'2210','╣':'2220','╤':'0122','╥':'0211','╦':'0222','╧':'1022','╨':'2011','╩':'2022','╪':'1122','╫':'2211','╬':'2222'};
  function glyph(g,c,x,y){
    const rect=(a,b,w,h)=>g.fillRect(x+a,y+b,w,h);
    if(c==='█')return rect(0,0,8,16);if(c==='▀')return rect(0,0,8,8);if(c==='▄')return rect(0,8,8,8);if(c==='▌')return rect(0,0,4,16);if(c==='▐')return rect(4,0,4,16);
    if(c==='░'||c==='▒'||c==='▓'){for(let j=0;j<16;j++)for(let i=0;i<8;i++){const on=c==='░'?(i+2*j)%4===0:c==='▒'?(i+j)%2===0:(i+2*j)%4!==0;if(on)rect(i,j,1,1);}return;}
    const k=BOX[c];
    if(k){
      const [u,d,l,r]=[...k].map(Number);
      const at=w=>w===2?[-2,2]:[0];
      for(const o of at(u))rect(3+o,0,1,u?9:0);for(const o of at(d))rect(3+o,7,1,d?9:0);
      for(const o of at(l))rect(0,7+o,l?4:0,1);for(const o of at(r))rect(3,7+o,r?5:0,1);
      return;
    }
    g.fillText(c,x+4,y+8,8);
  }
  window.ConvertTextArt=async function(file,ext,target){
    const {text,width}=await read(file);
    // Kodi and similar tools also use .nfo for XML, which is text rather than art
    const longest=text.split(/\r\n|\r|\n/).reduce((m,l)=>Math.max(m,[...l].length),0);
    const cols=ext==='ans'?width||80:Math.min(320,Math.max(width,longest,1));
    if(target==='txt'){
      const out=ext==='ans'?screen(text,cols,true).map(r=>Array.from(r||[],c=>c?c.c:' ').join('').replace(/ +$/,'')).join('\n')+'\n':text.replace(/\r\n?/g,'\n');
      return new Blob([out],{type:'text/plain;charset=utf-8'});
    }
    if(ext!=='ans'&&longest>320)bad('Lines in this file are too long to draw. Choose TXT instead.');
    const rows=screen(text,cols,ext==='ans');
    const canvas=document.createElement('canvas');canvas.width=cols*8+16;canvas.height=rows.length*16+16;
    const g=canvas.getContext('2d');
    if(!g)bad('This art is too large to draw.');
    g.fillStyle=PAL[0];g.fillRect(0,0,canvas.width,canvas.height);
    g.font='13px "Cascadia Mono",Consolas,Menlo,"DejaVu Sans Mono",monospace';g.textAlign='center';g.textBaseline='middle';
    rows.forEach((r,y)=>(r||[]).forEach((c,x)=>{
      if(!c)return;
      if(c.b!==PAL[0]){g.fillStyle=c.b;g.fillRect(8+x*8,8+y*16,8,16);}
      if(c.c!==' '&&c.c!=='\u00a0'){g.fillStyle=c.f;glyph(g,c.c,8+x*8,8+y*16);}
    }));
    return new Promise((ok,no)=>canvas.toBlob(v=>v?ok(v):no(Error('This art is too large to draw.')),'image/png'));
  };
})();
