(function(){
  'use strict';
  const MAX_FILE=8*1024*1024;
  window.ConvertGuitarPro=async function(file,ext){
    if(file.size>MAX_FILE)throw Error('Tab and score files are limited to 8 MB.');
    const bytes=new Uint8Array(await file.arrayBuffer()),at=window.alphaTab;
    const head=String.fromCharCode(...bytes.subarray(0,32));
    const known=ext==='gp'||ext==='capx'?head.startsWith('PK'):head.slice(1,19)==='FICHIER GUITAR PRO';
    if(!known)throw Error(ext==='capx'?'This is not a Capella .capx file.':'This is not a Guitar Pro .'+ext+' file.');
    let midi,score;
    try{
      const settings=new at.Settings();settings.core.logLevel=at.LogLevel.None;
      score=at.importer.ScoreLoader.loadScoreFromBytes(bytes,settings);
      midi=new at.midi.MidiFile();
      // second argument: standard MIDI 1.0 output (channel pitch bends, no private events)
      new at.midi.MidiFileGenerator(score,settings,new at.midi.AlphaSynthMidiFileHandler(midi,true)).generate();
    }catch(e){throw Error('This file is damaged or uses something the reader does not support.');}
    const out=new Blob([midi.toBinary()],{type:'audio/midi'});
    return out;
  };
})();
