(function(){
  'use strict';
  const MAX=256*1024;
  window.ConvertABC=async function(file){
    if(file.size>MAX)throw Error('ABC files are limited to 256 KB.');
    let text;try{text=new TextDecoder('utf-8',{fatal:true}).decode(await file.arrayBuffer());}catch{throw Error('ABC notation must use UTF-8 text.');}
    const start=text.search(/^X:/m),key=text.search(/^K:/m);
    if(key<0)throw Error('Expected ABC notation with a K: (key) line.');
    let tune=text.slice(start<0?0:start);
    const next=tune.slice(2).search(/\r?\n[ \t]*\r?\n\s*X:|\n(?=X:)/);
    if(next>=0)tune=tune.slice(0,next+2);
    if(tune.length>20000)throw Error('One ABC tune is limited to 20,000 characters.');
    let midi;
    try{midi=window.ABCJS.synth.getMidiFile(tune,{midiOutputType:'binary',chordsOff:true});}catch(e){throw Error('This ABC tune could not be read.');}
    const bytes=Array.isArray(midi)?midi[0]:midi;
    if(!bytes||!bytes.length)throw Error('This ABC tune could not be read.');
    return new Blob([bytes],{type:'audio/midi'});
  };
})();
