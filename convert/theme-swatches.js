(function(){
  'use strict';
  const limit=4096,max=2*1024*1024,hex=rgba=>'#'+rgba.slice(0,3).map(x=>x.toString(16).padStart(2,'0')).join('');
  const rgba=(value,mode,label)=>{
    const s=value.trim(); if(!s||s==='invalid')return null;
    const bad=()=>Error('Unsupported color value in '+label+'.');
    if(mode==='ide'){
      if(!/^(?:#?[0-9a-f]{1,6}|#?[0-9a-f]{8})$/i.test(s))throw bad();
      const raw=s.replace(/^#/,''), v=raw.length<6?raw.padStart(6,'0'):raw;
      return [0,2,4,6].map(i=>i===6&&v.length===6?255:parseInt(v.slice(i,i+2),16));
    }
    if(/^#[\da-f]{6}$/i.test(s))return [1,3,5].map(i=>parseInt(s.slice(i,i+2),16)).concat(255);
    if(/^#[\da-f]{8}$/i.test(s))return [3,5,7,1].map(i=>parseInt(s.slice(i,i+2),16));
    const parts=s.split(',').map(x=>x.trim());
    if((parts.length!==3&&parts.length!==4)||parts.some(x=>!/^\d{1,3}$/.test(x)||Number(x)>255))throw bad();
    return parts.map(Number).concat(parts.length===3?[255]:[]);
  };
  function kcolors(s){
    const rows=s.split(/\r\n|\r|\n/),colors=[];
    const add=(name,group,el)=>{if(colors.length>=limit)throw Error('Theme palettes are limited to 4,096 colors.'); colors.push({name,group,rgba:el,hex:el?hex(el):null});};
    if(rows[0]==='KDE RGB Palette'){
      for(const row of rows.slice(1)){
        const s=row.trim();if(!s||s.startsWith('#'))continue;
        const m=/^(\d{1,3})\s+(\d{1,3})\s+(\d{1,3})(?:\s+(.*))?$/.exec(s);
        if(!m)throw Error('Invalid KDE RGB palette entry.');
        add(m[4]||null,'KDE RGB Palette',rgba(m.slice(1,4).join(','),'kde','KDE RGB palette'));
      }
      return {format:'koffice-rgb-palette',name:null,scheme:null,colors};
    }
    let group=null,name=null,scheme=null,foundColors=false;
    const seen=new Set();
    for(const line of rows){
      const s=line.trim();if(!s||s.startsWith('#')||s.startsWith(';'))continue;
      const sec=/^(\[[^\[\]\r\n]+\])+$/u.exec(s);
      if(sec){group=Array.from(s.matchAll(/\[([^\]]+)\]/g),m=>m[1]).join('/');if(group.startsWith('Colors:'))foundColors=true;continue;}
      const m=/^([^=]+)=(.*)$/u.exec(s);if(!m||!group)throw Error('Expected a KDE color scheme or KDE RGB Palette.');
      const key=m[1].trim(),v=m[2].trim();
      if(group==='General'&&key==='Name'){name=v;continue;}
      if(group==='General'&&key==='ColorScheme'){scheme=v;continue;}
      if(!(group.startsWith('Colors:')&&/^(Background|Foreground|Decoration)[A-Z][\w]*$/.test(key)||group.startsWith('ColorEffects:')&&key==='Color'||group==='WM'&&/^(?:in)?active(?:Background|Blend|Foreground)$/.test(key)||group==='General'&&key==='AccentColor'))continue;
      const id=group+'\u0000'+key;if(seen.has(id))throw Error('Duplicate KDE color role '+key+' in '+group+'.');seen.add(id);
      add(key,group,rgba(v,'kde',group+'/'+key));
    }
    if(!foundColors)throw Error('Expected a KDE .colors scheme with a Colors group or a KDE RGB Palette.');
    return {format:'kde-color-scheme',name,scheme,colors};
  }
  function idecolors(s){
    if(/<!DOCTYPE|<!ENTITY/i.test(s))throw Error('ICLS cannot contain a document or entity declaration.');
    const d=new DOMParser().parseFromString(s,'application/xml'),r=d.documentElement;
    const children=(node,tag)=>Array.from(node?.children||[]).filter(n=>n.localName===tag&&!n.namespaceURI);
    const a=(n,k)=>n.getAttribute(k)||null;
    if(!r||d.getElementsByTagNameNS('*','parsererror').length||r.localName!=='scheme'||r.namespaceURI||!a(r,'name'))throw Error('Expected a JetBrains ICLS editor color scheme.');
    const colors=[],attributes=[],roles=new Set(['FOREGROUND','BACKGROUND','EFFECT_COLOR','ERROR_STRIPE_COLOR']);
    function add(n,group,role){
      const v=n.getAttribute('value'),key=a(n,'name'),parent=a(n,'baseAttributes');
      if(!key)throw Error('Missing JetBrains color role name.');
      if(colors.length>=limit)throw Error('Theme palettes are limited to 4,096 colors.');
      const c=v==null?null:rgba(v,'ide',key);
      colors.push({name:group==null?key:group,group:group==null?'editor':'attributes',role,value:v,baseAttributes:parent,rgba:c,hex:c?hex(c):null});
    }
    for(const section of children(r,'colors'))for(const n of children(section,'option'))add(n,null,null);
    for(const section of children(r,'attributes'))for(const option of children(section,'option')){
      const key=a(option,'name');if(!key)throw Error('Missing JetBrains text attribute name.');
      const parent=a(option,'baseAttributes');if(parent){if(attributes.length>=limit)throw Error('Theme palettes are limited to 4,096 inherited roles.');attributes.push({name:key,baseAttributes:parent});}
      for(const value of children(option,'value'))for(const n of children(value,'option'))if(roles.has(a(n,'name')))add(n,key,a(n,'name'));
    }
    return {format:'jetbrains-icls',name:a(r,'name'),version:a(r,'version'),parentScheme:a(r,'parent_scheme'),inheritance:attributes,colors};
  }
  function plist(s,label){
    if(s.startsWith('bplist'))throw Error(label+' is a binary property list. Export it as XML first.');
    if(/<!ENTITY/i.test(s)||/<!DOCTYPE[^>]*\[/i.test(s))throw Error(label+' cannot contain entity declarations.');
    const d=new DOMParser().parseFromString(s,'application/xml'),r=d.documentElement;
    const bad=()=>Error('Expected an XML property list '+label+'.');
    if(!r||d.getElementsByTagName('parsererror').length||r.localName!=='plist'||r.children.length!==1)throw bad();
    let count=0;
    const value=(n,depth)=>{
      if(++count>40000||depth>6)throw Error(label+' is too large or deeply nested.');
      if(n.localName==='string')return n.textContent;
      if(n.localName==='real'||n.localName==='integer'){const t=n.textContent.trim(),x=Number(t);if(!t||!Number.isFinite(x))throw bad();return x;}
      if(n.localName==='true'||n.localName==='false')return n.localName==='true';
      if(n.localName==='data'||n.localName==='date')return null;
      if(n.localName==='array')return Array.from(n.children,c=>value(c,depth+1));
      if(n.localName!=='dict'||n.children.length%2)throw bad();
      const out=new Map();
      for(let i=0;i<n.children.length;i+=2){
        const k=n.children[i];if(k.localName!=='key'||out.has(k.textContent))throw bad();
        out.set(k.textContent,value(n.children[i+1],depth+1));
      }
      return out;
    };
    const root=value(r.children[0],0);if(!(root instanceof Map))throw bad();return root;
  }
  const byte=x=>Math.round(Math.min(1,Math.max(0,x))*255);
  function itermcolors(s){
    const colors=[];
    for(const [key,v] of plist(s,'.itermcolors')){
      if(!(v instanceof Map)||!v.has('Red Component'))continue;
      const parts=['Red Component','Green Component','Blue Component'].map(k=>v.get(k));
      parts.push(v.has('Alpha Component')?v.get('Alpha Component'):1);
      if(parts.some(x=>typeof x!=='number'))throw Error('Missing color component in '+key+'.');
      if(colors.length>=limit)throw Error('Theme palettes are limited to 4,096 colors.');
      const el=parts.map(byte);
      colors.push({name:key,colorSpace:v.get('Color Space')??null,components:parts,rgba:el,hex:hex(el)});
    }
    return {format:'iterm2-color-scheme',colors};
  }
  function xcodecolors(s){
    const colors=[],number=/^-?(\d+(\.\d*)?|\.\d+)(e-?\d+)?$/i;
    const walk=(map,group)=>{
      for(const [key,v] of map){
        if(v instanceof Map){walk(v,group?group+'/'+key:key);continue;}
        if(typeof v!=='string')continue;
        const t=v.trim().split(/\s+/);
        if((t.length!==3&&t.length!==4)||!t.every(x=>number.test(x)))continue;
        if(colors.length>=limit)throw Error('Theme palettes are limited to 4,096 colors.');
        const parts=t.map(Number);if(parts.length===3)parts.push(1);
        const el=parts.map(byte);
        colors.push({name:key,group:group||'editor',value:v,components:parts,rgba:el,hex:hex(el)});
      }
    };
    const root=plist(s,'.xccolortheme');
    if(!Array.from(root.keys()).some(k=>k.startsWith('DVT')))throw Error('Expected an Xcode color theme.');
    walk(root,'');
    return {format:'xcode-color-theme',colors};
  }
  function tmcolors(s){
    const root=plist(s,'.tmTheme'),rules=root.get('settings'),colors=[];
    if(!Array.isArray(rules)||!rules.length)throw Error('Expected a TextMate or Sublime Text .tmTheme.');
    for(const rule of rules){
      if(!(rule instanceof Map))throw Error('Expected a TextMate or Sublime Text .tmTheme.');
      const set=rule.get('settings');if(!(set instanceof Map))continue;
      for(const [key,v] of set){
        if(typeof v!=='string'||!v.trim().startsWith('#'))continue;
        const t=v.trim().slice(1);
        if(!/^([\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})$/i.test(t))throw Error('Unsupported color value in '+key+'.');
        const h=t.length<6?Array.from(t,x=>x+x).join(''):t;
        const el=[0,2,4,6].map(i=>i<h.length?parseInt(h.slice(i,i+2),16):255);
        if(colors.length>=limit)throw Error('Theme palettes are limited to 4,096 colors.');
        colors.push({name:key,group:rule.get('name')??'editor',scope:rule.get('scope')??null,value:v,rgba:el,hex:hex(el)});
      }
    }
    return {format:'textmate-theme',name:root.get('name')??null,colors};
  }
  function konsole(s){
    const colors=[],groups=new Set();let group=null,name=null,opacity=null;
    for(const line of s.split(/\r\n|\r|\n/)){
      const t=line.trim();if(!t||t.startsWith('#')||t.startsWith(';'))continue;
      const sec=/^\[([^\[\]]+)\]$/.exec(t);
      if(sec){group=sec[1];if(groups.has(group))throw Error('Duplicate Konsole color group '+group+'.');groups.add(group);continue;}
      const m=/^([^=]+)=(.*)$/.exec(t);if(!m||!group)throw Error('Expected a Konsole .colorscheme.');
      const key=m[1].trim(),v=m[2].trim();
      if(group==='General'){if(key==='Description')name=v;if(key==='Opacity')opacity=v;continue;}
      if(key!=='Color')continue;
      if(colors.some(c=>c.name===group))throw Error('Duplicate Konsole color in '+group+'.');
      const el=rgba(v,'kde',group);if(colors.length>=limit)throw Error('Theme palettes are limited to 4,096 colors.');
      colors.push({name:group,value:v,rgba:el,hex:el?hex(el):null});
    }
    if(!groups.has('Background')||!groups.has('Foreground'))throw Error('Expected a Konsole .colorscheme with Background and Foreground groups.');
    return {format:'konsole-color-scheme',name,opacity,colors};
  }
  window.ConvertThemeSwatches=async function(file,ext,target){
    if(file.size>max)throw Error('Theme color files are limited to 2 MB.');
    let s;try{s=new TextDecoder('utf-8',{fatal:true}).decode(await file.arrayBuffer());}catch{throw Error('Theme colors must use UTF-8 text.');}
    const result=({icls:idecolors,colors:kcolors,itermcolors,xccolortheme:xcodecolors,tmtheme:tmcolors,colorscheme:konsole})[ext](s), swatches=result.colors.filter(x=>x.rgba);
    if(!swatches.length&&!(target==='json'&&(result.colors.length||result.inheritance?.length)))throw Error('No saved color entries found in this theme.');
    if(target==='json')return new Blob([JSON.stringify(result,null,2)+'\n'],{type:'application/json'});
    const cells=Math.min(16,swatches.length), size=swatches.length>1024?16:38,c=document.createElement('canvas');
    c.width=cells*size;c.height=Math.ceil(swatches.length/cells)*size;
    const ctx=c.getContext('2d');
    swatches.forEach((p,i)=>{ctx.globalAlpha=p.rgba[3]/255;ctx.fillStyle=p.hex;ctx.fillRect(i%cells*size,Math.floor(i/cells)*size,size,size);});
    return new Promise((ok,no)=>c.toBlob(b=>b?ok(b):no(Error('Could not save the swatch sheet.')),'image/png'));
  };
})();
