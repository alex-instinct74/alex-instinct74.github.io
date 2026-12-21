/* Playlist-to-table readers. Locations are copied as text, never opened or resolved. */
(()=>{
  'use strict';
  const LIMIT=4*1024*1024, MAX=16000, ns='http://xspf.org/ns/0/';
  const columns=['playlist_title','position','title','creator','album','track_number','duration_ms','locations','identifiers'];
  const fresh=()=>({position:0,title:'',creator:'',album:'',track_number:null,duration_ms:null,locations:[],identifiers:[]});
  function add(rows,r){
    if(rows.length>=MAX)throw Error('Playlist tables are limited to 16,000 tracks.');
    r.position=rows.length+1;rows.push(r);
  }
  function intval(s){return /^\d{1,15}$/.test(s)&&Number.isSafeInteger(Number(s))?Number(s):null;}
  function ms(s){
    if(!/^\d{1,12}(?:\.\d{1,9})?$/.test(s))return null;
    const n=Math.round(Number(s)*1000);
    return Number.isSafeInteger(n)?n:null;
  }
  const cutinfo=s=>{let quote=false;for(let i=0;i<s.length;i++){if(s[i]==='"')quote=!quote;else if(s[i]===','&&!quote)return [s.slice(0,i),s.slice(i+1)];}return [s,''];};
  function m3u(s){
    const rows=[];let pending=null,header=false;
    for(const raw of s.split(/\r\n|\n|\r/)){
      const l=raw.trim();
      if(!l)continue;
      if(/^#EXT-X-/i.test(l))throw Error('This is an HLS manifest, not a standalone M3U playlist.');
      if(/^#EXTM3U(?:\s|$)/i.test(l)){header=true;continue;}
      if(/^#EXTINF:/i.test(l)){
        if(pending)throw Error('An M3U entry is missing its media location.');
        const [attr,title]=cutinfo(l.slice(8));
        pending=fresh();pending.title=title.trim();pending.duration_ms=ms(attr.trim().split(/\s/,1)[0]);
        continue;
      }
      if(l.startsWith('#'))continue;
      if(/[\u0000-\u001f\u007f]/.test(l)||(!header&&!pending&&!/^(?:[A-Za-z][A-Za-z\d+.-]*:)|[\\/]|\.[\p{L}\p{N}]{1,14}(?:\?|$)/u.test(l)))throw Error('An M3U entry does not look like a media location.');
      const r=pending||fresh();r.locations=[l];add(rows,r);pending=null;
    }
    if(pending)throw Error('An M3U entry is missing its media location.');
    if(!rows.length&&!header)throw Error('Not a readable M3U playlist.');
    return {format:'M3U',title:'',rows};
  }
  function pls(s){
    const rows=[],block=new Map();let active=false,seen=false,declared=null;
    for(const raw of s.split(/\r\n|\n|\r/)){
      const l=raw.trim();if(!l||/^[#;]/.test(l))continue;
      if(/^\[[^\]]+\]$/.test(l)){
        active=/^\[playlist\]$/i.test(l);
        if(active&&seen)throw Error('Duplicate PLS playlist section.');
        seen||=active;continue;
      }
      if(!active)continue;
      const m=/^([^=]+)=(.*)$/.exec(l);if(!m)continue;
      const k=m[1].trim().toLowerCase(), value=m[2].trim();
      if(k==='version'){const version=intval(value);if(version!==1&&version!==2)throw Error('Unsupported PLS version.');continue;}
      if(k==='numberofentries'){declared=intval(value);continue;}
      const pair=/^(file|title|length)(\d{1,7})$/.exec(k);if(!pair)continue;
      const i=Number(pair[2]);if(!i)throw Error('PLS track numbers start at 1.');
      if(!block.has(i)&&block.size>=MAX)throw Error('Playlist tables are limited to 16,000 tracks.');
      const row=block.get(i)||Object.create(null), field=pair[1];
      if(field in row&&row[field]!==value)throw Error('Conflicting PLS '+field+' values for entry '+i+'.');
      row[field]=value;block.set(i,row);
    }
    if(!seen)throw Error('Not a readable PLS playlist.');
    for(const key of [...block.keys()].sort((a,b)=>a-b)){
      const item=block.get(key);if(!item.file)continue;
      if(/[\u0000-\u001f\u007f]/.test(item.file))throw Error('Invalid PLS media location.');
      const r=fresh();r.title=item.title||'';r.locations=[item.file];r.duration_ms=ms(item.length||'');add(rows,r);
    }
    if(!rows.length&&declared!==0)throw Error('No media locations were found in this PLS playlist.');
    return {format:'PLS',title:'',rows};
  }
  function xspf(text){
    if(/<!DOCTYPE|<!ENTITY/i.test(text))throw Error('External and custom XML definitions are not supported.');
    const root=new DOMParser().parseFromString(text,'application/xml').documentElement;
    if(root?.localName!=='playlist'||root.namespaceURI!==ns||!/^[01]$/.test(root.getAttribute('version')||''))throw Error('Not a readable XSPF version 0 or 1 playlist.');
    const children=(n,k)=>Array.from(n?.children||[]).filter(x=>x.namespaceURI===ns&&x.localName===k);
    const first=(n,k)=>children(n,k)[0]?.textContent.trim()||'';
    const lists=children(root,'trackList');if(lists.length!==1)throw Error('XSPF must contain one track list.');
    const rows=[];
    for(const t of children(lists[0],'track')){
      const r=fresh();r.title=first(t,'title');r.creator=first(t,'creator');r.album=first(t,'album');
      r.track_number=intval(first(t,'trackNum'));r.duration_ms=intval(first(t,'duration'));
      for(const [f,k] of [['locations','location'],['identifiers','identifier']])r[f]=children(t,k).map(x=>x.textContent.trim()).filter(Boolean);
      add(rows,r);
    }
    return {format:'XSPF',title:first(root,'title'),rows};
  }
  function windowsPlaylist(text,ext){
    if(/<!DOCTYPE|<!ENTITY/i.test(text))throw Error('External and custom XML definitions are not supported.');
    const root=new DOMParser().parseFromString(text,'application/xml').documentElement;
    const is=(n,k)=>!!n&&!n.namespaceURI&&n.localName.toLowerCase()===k;
    const children=(n,k)=>Array.from(n?.children||[]).filter(x=>is(x,k));
    const first=(n,k)=>children(n,k)[0];
    const content=n=>n?.textContent.trim()||'';
    const attr=(n,key)=>Array.from(n?.attributes||[]).find(a=>!a.namespaceURI&&a.localName.toLowerCase()===key)?.value.trim()||'';
    const rows=[];
    if(ext==='asx'){
      if(!is(root,'asx')||!/^3(?:\.0)?$/.test(attr(root,'version')))throw Error('Not a readable XML ASX version 3 playlist.');
      for(const item of children(root,'entry')){
        const r=fresh();r.title=content(first(item,'title'));r.creator=content(first(item,'author'));
        r.locations=children(item,'ref').map(n=>attr(n,'href')).filter(Boolean);
        if(!r.locations.length)continue;
        const t=/^(\d{1,6}):([0-5]\d):([0-5]\d(?:\.\d{1,9})?)$/.exec(attr(first(item,'duration'),'value'));
        if(t)r.duration_ms=(Number(t[1])*3600+Number(t[2])*60)*1000+ms(t[3]);
        add(rows,r);
      }
      if(!rows.length&&root.children.length)throw Error('No direct media entries were found in this ASX playlist.');
      return {format:'ASX',title:content(first(root,'title')),rows};
    }
    const body=first(root,'body'), head=first(root,'head');
    if(!is(root,'smil')||!body||!first(body,'seq'))throw Error('Not a readable sequential WPL playlist.');
    function walk(n,depth){
      if(depth>64)throw Error('WPL is too deeply nested.');
      for(const item of n.children){
        if(is(item,'seq'))walk(item,depth+1);
        else if(is(item,'media')){
          const location=attr(item,'src');if(!location)throw Error('WPL media entry is missing its source.');
          const r=fresh();r.title=attr(item,'title');r.locations=[location];add(rows,r);
        }
      }
    }
    walk(body,0);
    return {format:'WPL',title:content(first(head,'title')),rows};
  }
  function csv(v){
    if(Array.isArray(v))v=v.length?JSON.stringify(v):'';
    let s=v==null?'':String(v);
    if(typeof v==='string'&&(/^[\t\n\r]/.test(s)||/^\s*[=+@-]/.test(s)))s="'"+s;
    return /[",\r\n]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s;
  }
  window.ConvertPlaylistTable=async function(file,ext,target){
    if(!file.size||file.size>LIMIT)throw Error('Playlist tables are limited to 4 MB.');
    const b=new Uint8Array(await file.arrayBuffer());
    const enc=b[0]===255&&b[1]===254?'utf-16le':b[0]===254&&b[1]===255?'utf-16be':'utf-8';
    let s;
    try{s=new TextDecoder(enc,{fatal:true}).decode(b);}catch(_){
      if((ext==='xspf'||ext==='wpl')||enc!=='utf-8'||(b[0]===239&&b[1]===187&&b[2]===191))throw Error('Playlist file has invalid UTF-8 or UTF-16.');
      s=new TextDecoder('windows-1252').decode(b);
    }
    const o=ext==='m3u'?m3u(s):ext==='pls'?pls(s):ext==='xspf'?xspf(s):windowsPlaylist(s,ext);
    if(target==='json')return new Blob([JSON.stringify(o,null,2)+'\n'],{type:'application/json'});
    return new Blob([columns.join(','),'\r\n',...o.rows.map(r=>columns.map(k=>csv(k==='playlist_title'?o.title:r[k])).join(',')+'\r\n')],{type:'text/csv'});
  };
})();
