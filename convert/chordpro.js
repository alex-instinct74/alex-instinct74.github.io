// ChordPro song sheets (.cho, .chordpro, .chopro) to plain text with chords above the lyrics. Runs only on this device.
(function(){
  const bad=m=>{throw new Error(m||'This does not look like a ChordPro song.');};
  const len=s=>[...s].length;
  const SECTION={soc:'Chorus',start_of_chorus:'Chorus',sov:'Verse',start_of_verse:'Verse',sob:'Bridge',start_of_bridge:'Bridge',sot:'Tab',start_of_tab:'Tab',sog:'Grid',start_of_grid:'Grid'};
  const LABEL={artist:'Artist',composer:'Composer',lyricist:'Lyricist',album:'Album',year:'Year',key:'Key',time:'Time',tempo:'Tempo',capo:'Capo',duration:'Duration',copyright:'Copyright'};
  function place(line){
    const parts=line.split(/\[([^\]\[]*)\]/);
    if(parts.length===1)return [line];
    let top='',low=parts[0];top=' '.repeat(len(low));
    const onlyChords=parts.filter((_,i)=>i%2===0).every(p=>!p.trim());
    if(onlyChords)return [line.replace(/\[\*?([^\]\[]*)\]/g,'$1').trimEnd()];
    for(let i=1;i<parts.length;i+=2){
      const chord=parts[i].replace(/^\*/,''),text=parts[i+1];
      let shown=text;
      if(i+2<parts.length&&len(text)<len(chord)+1){
        const mid=text&&!/\s$/.test(text)&&parts[i+3]&&!/^\s/.test(parts[i+3]);
        shown=text+(mid?'-':' ').repeat(len(chord)+1-len(text));
      }
      top+=chord+' '.repeat(Math.max(0,len(shown)-len(chord)));low+=shown;
    }
    return [top.trimEnd(),low.trimEnd()];
  }
  function convert(text){
    const out=[];let verbatim=false,chorus=[],inChorus=false,known=0,songs=0;
    const push=(...l)=>{out.push(...l);if(inChorus)chorus.push(...l);};
    const gap=()=>{if(out.length&&out[out.length-1]!=='')out.push('');};
    for(const line of text.replace(/^\ufeff/,'').replace(/\\\r?\n\s*/g,'').split(/\r\n|\n|\r/)){
      const d=line.match(/^\s*\{\s*([A-Za-z_]+[\w-]*)\s*(?:[:\s]\s*(.*?))?\s*\}\s*$/);
      if(d){
        const name=d[1].toLowerCase();let v=d[2]||'';
        const label=(v.match(/label="([^"]*)"/)||[])[1];if(label!==undefined)v=label;
        if(/^(end_of_|eo[cvbtg]$)/.test(name)){verbatim=false;inChorus=false;gap();}
        else if(SECTION[name]||name.startsWith('start_of_')){
          const kind=SECTION[name]||name.slice(9).replace(/^./,c=>c.toUpperCase());known++;
          gap();if(kind==='Chorus'){chorus=[];inChorus=true;}
          if(['Tab','Grid','Abc','Ly','Svg','Textblock'].includes(kind))verbatim=true;
          push((v&&!/=/.test(v)?v:kind)+':');
        }else if(name==='title'||name==='t'){known++;gap();push(v.toUpperCase());}
        else if(name==='subtitle'||name==='st'){known++;push(v);}
        else if(['comment','c','comment_italic','ci','comment_box','cb','highlight'].includes(name)){known++;push('('+v.replace(/\[([^\]\[]*)\]/g,'$1')+')');}
        else if(name==='chorus'){known++;gap();out.push((v||'Chorus')+':',...chorus.filter((l,i)=>!(i===0&&/:$/.test(l))));gap();}
        else if(name==='new_song'||name==='ns'){songs++;chorus=[];gap();out.push('----------');gap();}
        else if(name==='meta'){const m=v.match(/^(\S+)\s+(.*)$/);if(m){known++;const k=m[1].toLowerCase();if(k==='title')push(m[2].toUpperCase());else push((LABEL[k]||m[1])+': '+m[2]);}}
        else if(LABEL[name]){known++;push(LABEL[name]+': '+v);}
        continue; // layout, font and chord-diagram directives carry no song text
      }
      if(verbatim){push(line);continue;}
      if(/^\s*#/.test(line))continue;
      if(!line.trim()){gap();if(inChorus&&chorus.length)chorus.push('');continue;}
      if(/\[[^\]\[]*\]/.test(line))known++;
      push(...place(line));
    }
    if(!known)bad();
    while(out.length&&out[out.length-1]==='')out.pop();
    return out.join('\n')+'\n';
  }
  window.ConvertChordPro=async function(file){
    if(file.size>5*1024*1024)bad('This file is too large for a song sheet.');
    const bytes=new Uint8Array(await file.arrayBuffer());
    let text;try{text=new TextDecoder('utf-8',{fatal:true}).decode(bytes);}catch(e){text=new TextDecoder('windows-1252').decode(bytes);}
    return new Blob([convert(text)],{type:'text/plain;charset=utf-8'});
  };
})();
