// Traktor collections, playlists and history (.nml): track list as CSV or JSON, playlists as M3U8
(function(){
  const bad=m=>{throw Error(m||'This is not a Traktor .nml file.');};
  const kids=(el,n)=>el?[...el.children].filter(c=>c.localName===n):[];
  const kid=(el,n)=>kids(el,n)[0];
  const at=(el,n)=>el?.getAttribute(n)??'';
  // Traktor writes folders as "/:Music/:House/:" after the volume name
  function path(volume,dir,file){
    const p=dir.split('/:').join('/')+file;
    return /^[A-Za-z]:$/.test(volume)?volume+p:volume?'/Volumes/'+volume+p:p;
  }
  function read(text){
    const d=new DOMParser().parseFromString(text.replace(/^\uFEFF/,''),'application/xml'),root=d.documentElement;
    if(d.getElementsByTagName('parsererror').length||root.localName!=='NML')bad();
    const byKey=new Map();
    const tracks=kids(kid(root,'COLLECTION'),'ENTRY').map(e=>{
      const l=kid(e,'LOCATION'),i=kid(e,'INFO'),cues=kids(e,'CUE_V2');
      const t={artist:at(e,'ARTIST'),title:at(e,'TITLE'),album:at(kid(e,'ALBUM'),'TITLE'),genre:at(i,'GENRE'),label:at(i,'LABEL'),
        bpm:at(kid(e,'TEMPO'),'BPM')?String(+(+at(kid(e,'TEMPO'),'BPM')).toFixed(2)):'',key:at(i,'KEY'),comment:at(i,'COMMENT'),
        seconds:at(i,'PLAYTIME')?+at(i,'PLAYTIME'):null,play_count:+at(i,'PLAYCOUNT')||0,imported:at(i,'IMPORT_DATE'),last_played:at(i,'LAST_PLAYED'),
        path:l?path(at(l,'VOLUME'),at(l,'DIR'),at(l,'FILE')):'',
        cues:cues.map(c=>({name:at(c,'NAME'),start_seconds:+(+at(c,'START')/1000).toFixed(3),length_seconds:+(+at(c,'LEN')/1000).toFixed(3),type:['cue','fade-in','fade-out','load','grid','loop'][+at(c,'TYPE')]||at(c,'TYPE'),hotcue:+at(c,'HOTCUE')}))};
      if(l)byKey.set(at(l,'VOLUME')+at(l,'DIR')+at(l,'FILE'),t);
      return t;});
    const playlists=[];
    (function walk(node,trail,depth){
      if(depth>40)bad('The playlist folders are nested too deeply.');
      const name=at(node,'NAME'),here=name==='$ROOT'?trail:[...trail,name];
      const list=kid(node,'PLAYLIST');
      if(list&&!/^_(LOOPS|RECORDINGS)$/.test(name)){
        const items=kids(list,'ENTRY').map(e=>{const key=at(kid(e,'PRIMARYKEY'),'KEY'),known=byKey.get(key);
          if(known)return known;const m=/^([^/]*)(\/:.*\/:|\/:)([^]*)$/.exec(key);return key?{artist:'',title:'',seconds:null,path:m?path(m[1],m[2],m[3]):key}:null;}).filter(Boolean);
        if(items.length)playlists.push({name:here.join('/'),tracks:items});
      }
      for(const c of kids(kid(node,'SUBNODES'),'NODE'))walk(c,here,depth+1);
    })(kid(kid(root,'PLAYLISTS'),'NODE')||d.createElement('NODE'),[],0);
    if(!tracks.length&&!playlists.length)bad('This Traktor file has no tracks or playlists.');
    return {tracks,playlists};
  }
  const COLS=['artist','title','album','genre','label','bpm','key','comment','seconds','play_count','imported','last_played','path'];
  // a leading = + - @ would run as a formula when a spreadsheet opens the file
  const cell=v=>{let s=String(v??'');if(typeof v==='string'&&/^[=+\-@\t\r]/.test(s))s="'"+s;return /[",\r\n]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s;};
  window.ConvertNml=async function(file,target){
    if(file.size>150*1024*1024)bad('This file is too large to convert here.');
    const {tracks,playlists}=read(await file.text());
    if(target==='csv'){
      const rows=tracks.length?tracks:playlists.flatMap(p=>p.tracks);
      return new Blob(['\uFEFF'+[COLS.join(','),...rows.map(t=>COLS.map(c=>cell(t[c])).join(','))].join('\r\n')+'\r\n'],{type:'text/csv'});
    }
    if(target==='json')return new Blob([JSON.stringify({tracks,playlists:playlists.map(p=>({name:p.name,tracks:p.tracks.map(t=>t.path)}))},null,2)],{type:'application/json'});
    if(!playlists.length)bad('This Traktor file has no playlists. Choose CSV or JSON for its tracks.');
    const used=new Set(),enc=new TextEncoder();
    return playlists.map(p=>{
      let base=p.name.replace(/[\\/:*?"<>|\x00-\x1f]+/g,' - ').replace(/^[. ]+|[. ]+$/g,'').slice(0,120)||'playlist',name=base,n=1;
      while(used.has(name.toLowerCase()))name=base+' ('+(++n)+')';used.add(name.toLowerCase());
      const one=s=>String(s).replace(/[\r\n]+/g,' ');
      const m3u='#EXTM3U\n'+p.tracks.map(t=>'#EXTINF:'+(t.seconds?Math.round(t.seconds):-1)+','+one([t.artist,t.title].filter(Boolean).join(' - ')||t.path.split('/').pop())+'\n'+one(t.path)).join('\n')+'\n';
      return {name:name+'.m3u8',data:enc.encode(m3u)};
    });
  };
})();
