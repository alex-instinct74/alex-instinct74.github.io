// Windows bitmap fonts (.fon, .fnt) to BDF and a PNG preview sheet
(function(){
  const bad=m=>{throw Error(m||'This Windows font is damaged or cut off.');};
  const CP={0:'windows-1252',128:'shift_jis',161:'windows-1253',162:'windows-1254',163:'windows-1258',177:'windows-1255',178:'windows-1256',186:'windows-1257',204:'windows-1251',222:'windows-874',238:'windows-1250'};
  function fnt(b){
    if(b.length<118)bad();
    const v=new DataView(b.buffer,b.byteOffset,b.byteLength),u16=o=>v.getUint16(o,true),u32=o=>v.getUint32(o,true);
    const version=u16(0);
    if(version!==0x200&&version!==0x300)bad('This is not a Windows 2 or 3 bitmap font. Other .fnt files are different formats.');
    if(u16(66)&1)bad('This is a Windows vector (stroke) font, which is not supported.');
    const h=u16(88),first=b[95],last=b[96],v3=version===0x300,table=v3?148:118,entry=v3?6:4;
    if(!h||h>512||last<first||table+(last-first+1)*entry>b.length)bad();
    const text=o=>{let e=o;while(e<b.length&&b[e]&&e-o<128)e++;return new TextDecoder('windows-1252').decode(b.subarray(o,e));};
    const charset=b[85],decoder=CP[charset]?new TextDecoder(CP[charset]):null;
    const glyphs=[];
    for(let c=first;c<=last;c++){
      const at=table+(c-first)*entry,w=u16(at),off=v3?u32(at+2):u16(at+2),cols=Math.ceil(w/8);
      if(w>512||off+cols*h>b.length)bad();
      const bits=new Uint8Array(w*h);
      for(let col=0;col<cols;col++)for(let y=0;y<h;y++){const byte=b[off+col*h+y];for(let k=0;k<8&&col*8+k<w;k++)bits[y*w+col*8+k]=byte>>(7-k)&1;}
      let code=c;
      if(decoder&&c>=128){const s=decoder.decode(new Uint8Array([c]));code=s.length===1&&s!=='\ufffd'?s.charCodeAt(0):-1;}
      glyphs.push({byte:c,code,w,bits});
    }
    return {face:(u32(105)&&u32(105)<b.length?text(u32(105)):'')||'Windows font',copyright:text(6).slice(0,60),points:u16(68),resX:u16(72),resY:u16(70),ascent:u16(74),height:h,italic:!!b[80],weight:u16(83),charset,unicode:!!decoder,glyphs};
  }
  function fonts(b){
    if(!(b[0]===77&&b[1]===90))return [fnt(b)];
    const v=new DataView(b.buffer,b.byteOffset,b.byteLength);
    if(b.length<64)bad();const ne=v.getUint32(60,true);
    if(ne+40>b.length||b[ne]!==78||b[ne+1]!==69)bad('This .fon is not a 16-bit Windows font library, which is the only kind supported.');
    let p=ne+v.getUint16(ne+36,true);const shift=v.getUint16(p,true);p+=2;
    if(shift>16)bad();
    const out=[];let vector=0;
    while(p+8<=b.length){
      const type=v.getUint16(p,true),n=v.getUint16(p+2,true);if(!type)break;p+=8;
      for(let i=0;i<n;i++,p+=12){
        if(type!==0x8008)continue;
        if(p+4>b.length)bad();
        const at=v.getUint16(p,true)*2**shift,len=v.getUint16(p+2,true)*2**shift,data=b.subarray(at,at+len);
        if(data.length>68&&data[66]&1){vector++;continue;}
        out.push(fnt(data));if(out.length>64)bad();
      }
    }
    if(!out.length)bad(vector?'This .fon holds only vector (stroke) fonts, which are not supported.':'No fonts were found in this .fon file.');
    return out;
  }
  function bdf(f){
    const descent=f.height-f.ascent,list=f.glyphs.filter(g=>g.code>=0),max=Math.max(1,...list.map(g=>g.w));
    const clean=s=>s.replace(/["\r\n-]+/g,' ').trim();
    const name='-misc-'+clean(f.face)+'-'+(f.weight>=600?'bold':'medium')+'-'+(f.italic?'i':'r')+'-normal--'+f.height+'-'+f.points*10+'-'+(f.resX||96)+'-'+(f.resY||96)+'-p-0-'+(f.unicode?'iso10646-1':'microsoft-cp'+f.charset);
    let s='STARTFONT 2.1\nFONT '+name+'\nSIZE '+(f.points||f.height)+' '+(f.resX||96)+' '+(f.resY||96)+'\nFONTBOUNDINGBOX '+max+' '+f.height+' 0 '+(-descent)+'\nSTARTPROPERTIES 3\nFONT_ASCENT '+f.ascent+'\nFONT_DESCENT '+descent+'\nCOPYRIGHT "'+f.copyright.replace(/"/g,"'")+'"\nENDPROPERTIES\nCHARS '+list.length+'\n';
    for(const g of list){
      s+='STARTCHAR char'+g.byte+'\nENCODING '+g.code+'\nSWIDTH '+Math.round(g.w*72000/((f.points||f.height)*(f.resX||96)))+' 0\nDWIDTH '+g.w+' 0\nBBX '+g.w+' '+f.height+' 0 '+(-descent)+'\nBITMAP\n';
      const cols=Math.max(1,Math.ceil(g.w/8));
      for(let y=0;y<f.height;y++){for(let c=0;c<cols;c++){let n=0;for(let k=0;k<8;k++){const x=c*8+k;if(x<g.w&&g.bits[y*g.w+x])n|=128>>k;}s+=(n<16?'0':'')+n.toString(16).toUpperCase();}s+='\n';}
      s+='ENDCHAR\n';
    }
    return s+'ENDFONT\n';
  }
  function sheet(list){
    const blocks=list.map(f=>{const scale=f.height<=20?2:1,cell=Math.max(f.height,...f.glyphs.map(g=>g.w))+2;return {f,scale,cell,w:16*cell*scale,h:Math.ceil(f.glyphs.length/16)*(f.height+2)*scale+26};});
    const W=Math.max(360,...blocks.map(x=>x.w))+24,H=blocks.reduce((a,x)=>a+x.h+12,12);
    if(W*H>4e7)bad('This font is too large to preview.');
    const c=document.createElement('canvas');c.width=W;c.height=H;const x=c.getContext('2d');
    x.fillStyle='#fff';x.fillRect(0,0,W,H);x.fillStyle='#000';
    let top=12;
    for(const {f,scale,cell,h} of blocks){
      x.font='14px sans-serif';x.fillText(f.face+' · '+f.points+' pt · '+f.height+' px',12,top+14);
      f.glyphs.forEach((g,i)=>{const gx=12+(i%16)*cell*scale,gy=top+26+Math.floor(i/16)*(f.height+2)*scale;for(let yy=0;yy<f.height;yy++)for(let xx=0;xx<g.w;xx++)if(g.bits[yy*g.w+xx])x.fillRect(gx+xx*scale,gy+yy*scale,scale,scale);});
      top+=h+12;
    }
    return new Promise((ok,no)=>c.toBlob(b=>b?ok(b):no(Error('The picture could not be saved.')),'image/png'));
  }
  window.ConvertWinFont=async(file,target)=>{
    if(file.size>16<<20)bad('Fonts are limited to 16 MB.');
    const list=fonts(new Uint8Array(await file.arrayBuffer()));
    if(target==='png')return sheet(list);
    if(target==='bdf')return new Blob([bdf(list[0])],{type:'application/x-font-bdf'});
    if(target!=='zip')bad('Unsupported output.');
    const zip=new window.JSZip();
    list.forEach((f,i)=>zip.file(String(i+1).padStart(2,'0')+' '+f.face.replace(/[^\w .-]+/g,'_')+' '+f.points+'pt '+f.height+'px.bdf',bdf(f)));
    return zip.generateAsync({type:'blob',compression:'DEFLATE'});
  };
})();
