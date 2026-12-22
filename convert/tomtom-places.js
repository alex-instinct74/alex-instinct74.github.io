(function(){
  'use strict';
  const MAX_BYTES=8*1024*1024, MAX_PLACES=60000, cp1252=new TextDecoder('windows-1252');
  function checkCoordinates(x,y,label){
    if(Math.abs(x)>18000000||Math.abs(y)>9000000) throw Error(label+' has invalid longitude or latitude.');
  }
  function add(places,x,y,name,code,label){
    checkCoordinates(x,y,label);
    if(places.length>=MAX_PLACES) throw Error('This TomTom export is limited to 60,000 places.');
    if(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/.test(name)) throw Error(label+' has an invalid character in its name.');
    places.push({lon:x/100000,lat:y/100000,name,code});
  }
  function readOV2(buffer){
    const bytes=new Uint8Array(buffer), view=new DataView(buffer), places=[], ends=[bytes.length];
    let p=0;
    while(p<bytes.length){
      while(ends.length>1&&p===ends[ends.length-1]) ends.pop();
      const limit=ends[ends.length-1], label='OV2 record at byte '+p;
      if(limit-p<5) throw Error(label+' has a truncated header.');
      const type=bytes[p], length=view.getUint32(p+1,true);
      if(![0,1,2,3,100].includes(type)) throw Error(label+' uses unsupported record type '+type+'.');
      if(length<5||length>limit-p) throw Error(label+' has an invalid size.');
      const end=p+length;
      if(type===1){
        if(length<21||ends.length>=256) throw Error(label+' has an invalid spatial index.');
        ends.push(end); p+=21; continue;
      }
      if(type===2||type===3){
        if(length<14) throw Error(label+' is too short for a named point.');
        const text=bytes.subarray(p+13,end), nul=text.indexOf(0);
        if(nul<0||(type===2&&nul!==text.length-1)||(type===3&&text[text.length-1]!==0)) throw Error(label+' has an invalid name field.');
        add(places,view.getInt32(p+5,true),view.getInt32(p+9,true),cp1252.decode(text.subarray(0,nul)),null,label);
      }
      p=end;
    }
    return places;
  }
  function readITN(buffer){
    let text;
    try{text=new TextDecoder('utf-8',{fatal:true}).decode(buffer);}
    catch(_){text=cp1252.decode(buffer);}
    const places=[];
    let i=0;
    for(const line of text.split(/\r\n|\n|\r/)){
      i++;
      if(!line.trim()) continue;
      const m=/^([+-]?\d{1,9})\|([+-]?\d{1,9})\|([^|]*)\|(\d{1,9})\|?$/.exec(line);
      if(!m) throw Error('Invalid TomTom ITN stop on line '+i+'. Expected longitude|latitude|name|code.');
      add(places,Number(m[1]),Number(m[2]),m[3],Number(m[4]),'ITN stop on line '+i);
    }
    return places;
  }
  function csvName(name){
    if(/^[\s\u0000-\u001F]*[=+\-@]/u.test(name)||/^[\t\r\n]/.test(name)) name="'"+name;
    return '"'+name.replace(/"/g,'""')+'"';
  }
  function xml(s){return s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/\r/g,'&#13;');}
  window.ConvertTomTomPlaces=async function(file,ext,target){
    if(file.size>MAX_BYTES) throw Error('TomTom files are limited to 8 MB.');
    const route=ext==='itn', buffer=await file.arrayBuffer(), places=route?readITN(buffer):readOV2(buffer);
    if(!places.length) throw Error('No '+(route?'TomTom ITN stops':'TomTom OV2 points of interest')+' found.');
    if(target==='csv'){
      const header=route?'stop,longitude,latitude,name,itn_code':'point,longitude,latitude,name';
      const lines=places.map((p,i)=>[i+1,p.lon,p.lat,csvName(p.name)].join(',')+(route?','+p.code:''));
      return new Blob([header,'\r\n',lines.join('\r\n'),'\r\n'],{type:'text/csv;charset=utf-8'});
    }
    const tag=route?'rtept':'wpt';
    const locations=places.map(p=>'<'+tag+' lat="'+p.lat.toFixed(5)+'" lon="'+(p.lon===180?-180:p.lon).toFixed(5)+'">'+(p.name?'<name>'+xml(p.name)+'</name>':'')+'</'+tag+'>').join('\n');
    return new Blob(['<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="Convert" xmlns="http://www.topografix.com/GPX/1/1">\n',route?'<rte>\n':'',locations,route?'\n</rte>':'','\n</gpx>\n'],{type:'application/gpx+xml;charset=utf-8'});
  };
})();
