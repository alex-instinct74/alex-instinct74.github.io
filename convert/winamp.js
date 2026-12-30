// Winamp classic skins (.wsz): a picture of the skinned main window, drawn on this device
// from the skin's own bitmaps. The other choice unpacks every file in the skin.
(function(){
  const bad=m=>{throw Error(m||'This is not a readable Winamp skin.');};
  window.ConvertWinamp=async function(file){
    if(file.size>20*1024*1024)bad('This skin is too large to read here.');
    let zip;try{zip=await window.JSZip.loadAsync(await file.arrayBuffer());}catch(e){bad('This skin is not a readable ZIP package.');}
    const files=Object.values(zip.files).filter(f=>!f.dir);
    // skins use any letter case and sometimes sit inside a folder
    const find=name=>files.filter(f=>new RegExp('(^|[/\\\\])'+name+'\\.(bmp|png)$','i').test(f.name)).sort((a,b)=>a.name.length-b.name.length)[0];
    async function picture(name){
      const f=find(name);if(!f)return null;
      const bytes=await f.async('uint8array');
      if(bytes.length>8*1024*1024)bad('A picture in this skin is too large.');
      try{return await createImageBitmap(new Blob([bytes],{type:bytes[0]===66?'image/bmp':'image/png'}));}catch(e){return null;}
    }
    const main=await picture('main');
    if(!main)bad('This skin has no readable main window picture. Try unpacking it instead.');
    const W=275,H=116,small=document.createElement('canvas');small.width=W;small.height=H;
    const g=small.getContext('2d');g.fillStyle='#000';g.fillRect(0,0,W,H);g.drawImage(main,0,0);
    // [bitmap, source x, y, width, height, window x, y], from the classic skin layout
    const parts=[['titlebar',27,0,275,14,0,0],['posbar',0,0,248,10,16,72],['volume',0,0,68,13,107,57],['balance',9,0,38,13,177,57],
      ['cbuttons',0,0,114,18,16,88],['cbuttons',114,0,22,16,136,89],['shufrep',28,0,47,15,164,89],['shufrep',0,0,28,15,210,89]];
    const loaded={};
    for(const [name,sx,sy,w,h,x,y] of parts){
      if(!(name in loaded))loaded[name]=await picture(name)||(name==='balance'?await picture('volume'):null);
      const img=loaded[name];
      if(img&&img.width>=sx+w&&img.height>=sy+h)g.drawImage(img,sx,sy,w,h,x,y,w,h);
    }
    const big=document.createElement('canvas');big.width=W*3;big.height=H*3;
    const b=big.getContext('2d');b.imageSmoothingEnabled=false;b.drawImage(small,0,0,W*3,H*3);
    return new Promise((ok,no)=>big.toBlob(v=>v?ok(v):no(Error('Could not draw this skin.')),'image/png'));
  };
})();
