// Universal Subtitle Format (.usf) to SRT, WebVTT or JSON, read on this device
(function(){
  function fail(m){throw new Error(m);}
  function decode(u){
    var enc="utf-8";
    if(u[0]===0xff&&u[1]===0xfe)enc="utf-16le"; else if(u[0]===0xfe&&u[1]===0xff)enc="utf-16be";
    else{var m=/^(?:\xEF\xBB\xBF)?<\?xml[^>]*encoding=["']([A-Za-z0-9._-]+)["']/.exec(String.fromCharCode.apply(null,u.subarray(0,120)));if(m)enc=m[1];}
    try{return new TextDecoder(enc,{fatal:true}).decode(u);}catch(e){fail("The text encoding of this file could not be read. Save it as UTF-8.");}
  }
  function ms(s){
    var m=/^\s*(?:(?:(\d+):)?(\d{1,2}):)?(\d+)(?:[.,](\d{1,3}))?\s*$/.exec(s||"");
    if(!m)fail("A subtitle has a missing or unreadable time.");
    return ((+(m[1]||0))*3600+(+(m[2]||0))*60+(+m[3]))*1000+(m[4]?+(m[4]+"00").slice(0,3):0);
  }
  function stamp(t,sep){
    function p(x,n){return String(x).padStart(n||2,"0");}
    return p(Math.floor(t/3600000))+":"+p(Math.floor(t/60000)%60)+":"+p(Math.floor(t/1000)%60)+sep+p(t%1000,3);
  }
  function words(node){
    var s="";
    node.childNodes.forEach(function(c){
      if(c.nodeType===3||c.nodeType===4)s+=c.nodeValue.replace(/\s+/g," ");
      else if(c.nodeType===1)s+=c.localName==="br"?"\n":words(c);
    });
    return s;
  }
  window.ConvertUsf=async function(file,target){
    var text=decode(new Uint8Array(await file.arrayBuffer()));
    if(/<!DOCTYPE/i.test(text))fail("Subtitle files with a DTD are not supported.");
    var d=new DOMParser().parseFromString(text.replace(/^\s*<\?xml[^>]*\?>/,""),"application/xml");
    if(d.getElementsByTagName("parsererror").length)fail("This .usf file is not well-formed XML.");
    var root=d.documentElement;
    if(root.localName!=="USFSubtitles")fail("Not a Universal Subtitle Format file.");
    function kids(e,n){return Array.from(e.children).filter(function(c){return c.localName===n;});}
    var skipped=0;
    var tracks=kids(root,"subtitles").map(function(set){
      var lang=kids(set,"language")[0];
      var cues=[];
      kids(set,"subtitle").forEach(function(s){
        var start=ms(s.getAttribute("start")), stop=s.getAttribute("stop");
        var end=stop!==null?ms(stop):start+ms(s.getAttribute("duration"));
        if(end<start)fail("A subtitle ends before it starts.");
        var lines=kids(s,"text").concat(kids(s,"karaoke")).map(function(t){return words(t).split("\n").map(function(l){return l.trim();}).filter(Boolean).join("\n");}).filter(Boolean);
        if(!lines.length){skipped++;return;}
        cues.push({start_ms:start,end_ms:end,text:lines.join("\n")});
      });
      cues.sort(function(a,b){return a.start_ms-b.start_ms;});
      return {language:lang?lang.getAttribute("code")||lang.textContent.trim():"",cues:cues};
    }).filter(function(t){return t.cues.length;});
    if(!tracks.length)fail("This file has no text subtitles. Picture-only subtitles cannot become SRT or VTT.");
    if(target==="json")return new Blob([JSON.stringify({format:"USF",picture_or_empty_entries_skipped:skipped,tracks:tracks},null,2)],{type:"application/json"});
    if(tracks.length>1)fail("This file holds "+tracks.length+" language tracks, which SRT and VTT cannot keep apart. Choose JSON instead.");
    var vtt=target==="vtt";
    var out=tracks[0].cues.map(function(c,i){
      var body=vtt?c.text.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;"):c.text;
      return (vtt?"":(i+1)+"\n")+stamp(c.start_ms,vtt?".":",")+" --> "+stamp(c.end_ms,vtt?".":",")+"\n"+body+"\n";
    }).join("\n");
    return new Blob([(vtt?"WEBVTT\n\n":"")+out],{type:vtt?"text/vtt":"application/x-subrip"});
  };
})();
