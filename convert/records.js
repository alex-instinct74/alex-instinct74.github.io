// Translation files, GEDCOM family trees, Apple Mail .emlx, vCalendar and Wallet passes, read on this device
(function(){
  const LIMIT=20*1024*1024;
  function decode(u8){
    if(u8[0]===0xff&&u8[1]===0xfe)return new TextDecoder('utf-16le').decode(u8);
    if(u8[0]===0xfe&&u8[1]===0xff)return new TextDecoder('utf-16be').decode(u8);
    if(u8.length>3&&u8[1]===0&&u8[0])return new TextDecoder('utf-16le').decode(u8);
    try{return new TextDecoder('utf-8',{fatal:true}).decode(u8);}catch{return new TextDecoder('windows-1252').decode(u8);}
  }
  const charsetOf=(u8,re)=>{const m=re.exec(new TextDecoder('latin1').decode(u8.subarray(0,4096)));return m&&m[1];};
  const decodeAs=(u8,cs)=>{if(cs&&!/^(utf-?8|charset)$/i.test(cs))try{return new TextDecoder(cs).decode(u8);}catch{}return decode(u8);};
  function po(u8){
    const s=decodeAs(u8,charsetOf(u8,/charset=([\w-]+)/i)),rows=[];
    const unq=(t,n)=>{const m=/^"([\s\S]*)"$/.exec(t.trim());if(!m)throw Error('Line '+n+' of this .po file cannot be read.');return m[1].replace(/\\([abfnrtv\\"]|[0-7]{1,3}|x[0-9a-fA-F]{2})/g,(_,c)=>({a:'\x07',b:'\b',f:'\f',n:'\n',r:'\r',t:'\t',v:'\v','\\':'\\','"':'"'})[c]??String.fromCharCode(c[0]==='x'?parseInt(c.slice(1),16):parseInt(c,8)));};
    let e=null,key=null;const flush=()=>{if(e&&e.id!==undefined&&(e.id!==''||e.context)){const forms=Object.keys(e.str).sort((a,b)=>a-b).map(k=>e.str[k]);rows.push({context:e.context||'',id:e.id,plural:e.plural||'',translation:forms.join('\n---\n'),comment:e.comment.join('\n'),fuzzy:e.fuzzy?'yes':''});}e=null;key=null;};
    const lines=s.split(/\r\n?|\n/);
    lines.forEach((raw,i)=>{
      const l=raw.trim(),n=i+1;
      if(!l){flush();return;}
      if(e&&e.hasStr&&(/^(#|msgctxt|msgid )/.test(l)))flush();
      e=e||{str:{},comment:[],hasStr:false};
      if(l.startsWith('#~'))return;
      if(l[0]==='#'){if(l.startsWith('#,')&&/\bfuzzy\b/.test(l))e.fuzzy=true;else if(!/^#[:|,]/.test(l))e.comment.push(l.replace(/^#\.?\s*/,''));return;}
      let m;
      if(m=/^(msgctxt|msgid_plural|msgid)\s+("[\s\S]*")$/.exec(l)){key={msgctxt:'context',msgid_plural:'plural',msgid:'id'}[m[1]];e[key]=unq(m[2],n);}
      else if(m=/^msgstr(?:\[(\d+)\])?\s+("[\s\S]*")$/.exec(l)){key='str'+(m[1]||0);e.str[m[1]||0]=unq(m[2],n);e.hasStr=true;}
      else if(l[0]==='"'&&key){if(key.startsWith('str'))e.str[key.slice(3)]+=unq(l,n);else e[key]+=unq(l,n);}
      else throw Error('Line '+n+' of this .po file cannot be read.');
    });
    flush();return rows;
  }
  function mo(u8){
    const v=new DataView(u8.buffer,u8.byteOffset,u8.byteLength),bad=()=>{throw Error('This is not a readable gettext .mo file.');};
    if(u8.length<28)bad();
    const le=v.getUint32(0,true)===0x950412de;if(!le&&v.getUint32(0,false)!==0x950412de)bad();
    const u=o=>{if(o+4>u8.length)bad();return v.getUint32(o,le);},n=u(8),orig=u(12),tran=u(16);if(n>200000)bad();
    const bytes=(t,i)=>{const len=u(t+i*8),off=u(t+i*8+4);if(off+len>u8.length)bad();return u8.subarray(off,off+len);};
    let cs='';for(let i=0;i<n;i++)if(!bytes(orig,i).length){cs=charsetOf(bytes(tran,i),/charset=([\w-]+)/i)||'';break;}
    const rows=[];
    for(let i=0;i<n;i++){
      let k=decodeAs(bytes(orig,i),cs);if(!k)continue;
      let context='';const c=k.indexOf('\x04');if(c>=0){context=k.slice(0,c);k=k.slice(c+1);}
      const [id,plural='']=k.split('\0');
      rows.push({context,id,plural,translation:decodeAs(bytes(tran,i),cs).split('\0').join('\n---\n')});
    }
    return rows;
  }
  const xml=u8=>{const d=new DOMParser().parseFromString(decode(u8),'application/xml');if(d.getElementsByTagName('parsererror').length)throw Error('This XML file is damaged.');return d;};
  const all=(n,name)=>[...n.getElementsByTagNameNS('*',name)];
  const child=(n,name)=>[...n.children].find(c=>c.localName===name);
  function xliff(u8){
    const d=xml(u8);if(d.documentElement.localName!=='xliff')throw Error('This is not an XLIFF file.');
    const rows=[];
    for(const u of [...all(d,'trans-unit'),...all(d,'unit')]){
      // XLIFF 2 splits a unit into segments
      const segs=u.localName==='unit'?all(u,'segment'):[u];
      let file='';for(let p=u.parentNode;p&&p.localName;p=p.parentNode)if(p.localName==='file'){file=p.getAttribute('original')||p.getAttribute('id')||'';break;}
      const notes=all(u,'note').map(x=>x.textContent.trim()).join('\n');
      for(const s of segs){const src=child(s,'source'),tgt=child(s,'target');rows.push({file,id:u.getAttribute('id')||'',source:src?src.textContent:'',target:tgt?tgt.textContent:'',note:notes});}
    }
    return rows;
  }
  function resx(u8){
    const d=xml(u8);if(d.documentElement.localName!=='root')throw Error('This is not a .resx resource file.');
    return [...d.documentElement.children].filter(n=>n.localName==='data').map(n=>({name:n.getAttribute('name')||'',value:child(n,'value')?child(n,'value').textContent:'',comment:child(n,'comment')?child(n,'comment').textContent:'',type:n.getAttribute('type')||n.getAttribute('mimetype')||''}));
  }
  function strings(u8){
    const s=decode(u8).replace(/^\ufeff/,'');
    if(/^\s*(<\?xml|<!DOCTYPE plist|<plist)/.test(s)){
      const dict=xml(new TextEncoder().encode(s.replace(/<!DOCTYPE[^>]*>/,''))).getElementsByTagName('dict')[0];
      if(!dict)throw Error('No strings found in this file.');
      const k=[...dict.children];return k.filter(n=>n.localName==='key').map(n=>({key:n.textContent,value:n.nextElementSibling?n.nextElementSibling.textContent:'',comment:''}));
    }
    if(s.startsWith('bplist'))throw Error('This is a compiled (binary) .strings file. Rename it to .plist to convert it.');
    let i=0,comment=[];const rows=[],bad=()=>{throw Error('Line '+s.slice(0,i).split('\n').length+' of this .strings file cannot be read.');};
    const skip=()=>{for(;;){const m=/^(\s+|\/\*([\s\S]*?)\*\/|\/\/([^\n]*))/.exec(s.slice(i,i+20000));if(!m)return;if(m[2]!==undefined||m[3]!==undefined)comment.push((m[2]??m[3]).trim());i+=m[0].length;}};
    const token=()=>{
      skip();
      if(s[i]!=='"'){const m=/^[A-Za-z0-9_.$\/:-]+/.exec(s.slice(i,i+2000));if(!m)bad();i+=m[0].length;return m[0];}
      let out='';for(i++;i<s.length;i++){const c=s[i];if(c==='"'){i++;return out;}
        if(c==='\\'){const x=s[++i];if(x==='U'||x==='u'){out+=String.fromCharCode(parseInt(s.substr(i+1,4),16));i+=4;}else out+=({n:'\n',t:'\t',r:'\r'})[x]??x;}else out+=c;}
      bad();
    };
    for(skip();i<s.length;skip()){
      const note=comment.join('\n'),key=token();skip();let value=key;
      if(s[i]==='='){i++;value=token();skip();}
      if(s[i]!==';')bad();i++;rows.push({key,value,comment:note});comment=[];
      if(rows.length>100000)bad();
    }
    return rows;
  }
  // ANSEL (old genealogy software): diacritics come before the letter they mark
  function ansel(u8){
    const marks={0xe0:'\u0309',0xe1:'\u0300',0xe2:'\u0301',0xe3:'\u0302',0xe4:'\u0303',0xe5:'\u0304',0xe6:'\u0306',0xe7:'\u0307',0xe8:'\u0308',0xe9:'\u030c',0xea:'\u030a',0xf0:'\u0327',0xf1:'\u0328',0xf2:'\u0323',0xee:'\u030b'};
    const chars={0xa1:'Ł',0xa2:'Ø',0xa3:'Đ',0xa4:'Þ',0xa5:'Æ',0xa6:'Œ',0xb1:'ł',0xb2:'ø',0xb3:'đ',0xb4:'þ',0xb5:'æ',0xb6:'œ',0xcf:'ß',0xc3:'©',0xc0:'°'};
    let out='',held='';for(const b of u8){if(marks[b])held+=marks[b];else{out+=(chars[b]||String.fromCharCode(b))+held;held='';}}
    return out.normalize('NFC');
  }
  function gedcom(u8){
    const cs=(charsetOf(u8,/\n\s*1 CHAR ([^\r\n]+)/)||'').trim().toUpperCase();
    const s=cs==='ANSEL'?ansel(u8):cs==='ANSI'?new TextDecoder('windows-1252').decode(u8):decode(u8);
    const records=[];const stack=[];
    for(const line of s.replace(/^\ufeff/,'').split(/\r\n?|\n/)){
      const m=/^\s*(\d+)\s+(?:(@[^@]+@)\s+)?(\S+)(?: ([\s\S]*))?$/.exec(line);if(!m)continue;
      const level=+m[1],node={tag:m[3],xref:m[2]||'',value:m[4]||'',kids:[]},parent=stack[level-1];
      if(level&&!parent)continue;
      if(level&&(node.tag==='CONC'||node.tag==='CONT')){parent.value+=(node.tag==='CONT'?'\n':'')+node.value;continue;}
      stack.length=level;stack[level]=node;if(level)parent.kids.push(node);else records.push(node);
      if(records.length>200000)throw Error('This family tree is too large.');
    }
    if(!records.length||records[0].tag!=='HEAD')throw Error('This is not a GEDCOM family tree file.');
    const kid=(n,t)=>n&&n.kids.find(k=>k.tag===t),val=(n,t)=>{const k=kid(n,t);return k?k.value.trim():'';};
    const people=new Map(),families=[];
    for(const r of records)if(r.tag==='INDI'){
      const name=val(r,'NAME'),birth=kid(r,'BIRT'),death=kid(r,'DEAT'),slash=/\/([^/]*)\//.exec(name);
      people.set(r.xref,{id:r.xref.replace(/@/g,''),name:name.replace(/\//g,'').replace(/\s+/g,' ').trim(),given:(slash?name.slice(0,slash.index):name).trim(),surname:slash?slash[1].trim():'',sex:val(r,'SEX'),birthDate:val(birth,'DATE'),birthPlace:val(birth,'PLAC'),deathDate:val(death,'DATE'),deathPlace:val(death,'PLAC'),father:'',mother:'',spouses:[]});
    }
    for(const r of records)if(r.tag==='FAM'){
      const h=people.get(val(r,'HUSB')),w=people.get(val(r,'WIFE')),kids=r.kids.filter(k=>k.tag==='CHIL').map(k=>people.get(k.value.trim())).filter(Boolean),m=kid(r,'MARR');
      if(h&&w){h.spouses.push(w.name);w.spouses.push(h.name);}
      for(const c of kids){if(h&&!c.father)c.father=h.name;if(w&&!c.mother)c.mother=w.name;}
      families.push({id:r.xref.replace(/@/g,''),husband:h?h.id:'',wife:w?w.id:'',children:kids.map(c=>c.id),marriageDate:val(m,'DATE'),marriagePlace:val(m,'PLAC')});
    }
    if(!people.size)throw Error('No people found in this family tree.');
    return {people:[...people.values()].map(p=>({...p,spouses:p.spouses.join('; ')})),families};
  }
  // Xcode String Catalogs: one row per key, language and plural or device variant
  function xcstrings(u8){
    let cat;try{cat=JSON.parse(decode(u8).replace(/^\uFEFF/,''));}catch{throw Error('This .xcstrings file is not readable JSON.');}
    if(!cat||typeof cat.strings!=='object'||!cat.strings)throw Error('This is not an Xcode String Catalog.');
    const rows=[];
    for(const [key,entry] of Object.entries(cat.strings)){
      const comment=entry.comment||'',before=rows.length;
      const walk=(node,language,path,depth)=>{
        if(!node||typeof node!=='object'||depth>8)return;
        if(node.stringUnit)rows.push({key,language,variation:path,state:node.stringUnit.state||'',value:node.stringUnit.value??'',comment});
        if(node.stringSet)(node.stringSet.values||[]).forEach((v,i)=>rows.push({key,language,variation:(path?path+' ':'')+'phrase.'+(i+1),state:node.stringSet.state||'',value:v,comment}));
        for(const [kind,group] of Object.entries(node.variations||{}))for(const [name,child] of Object.entries(group))walk(child,language,(path?path+' ':'')+kind+'.'+name,depth+1);
        for(const [name,child] of Object.entries(node.substitutions||{}))walk(child,language,(path?path+' ':'')+'substitution.'+name,depth+1);
      };
      for(const [language,node] of Object.entries(entry.localizations||{}))walk(node,language,'',0);
      if(rows.length===before)rows.push({key,language:cat.sourceLanguage||'',variation:'',state:'',value:'',comment});
    }
    return rows;
  }
  // Apple plural rule files
  function stringsdict(u8){
    if(decode(u8.subarray(0,6))==='bplist')throw Error('This is a compiled (binary) .stringsdict file. Rename it to .plist to convert it.');
    const top=xml(u8).documentElement;
    const dictOf=el=>{const out=[];const k=[...el.children];for(let i=0;i+1<k.length;i+=2){if(k[i].localName!=='key')throw Error('This .stringsdict file is damaged.');out.push([k[i].textContent,k[i+1]]);}return out;};
    const root=top.localName==='plist'?top.firstElementChild:null;
    if(!root||root.localName!=='dict')throw Error('This is not a .stringsdict file.');
    const rows=[];
    for(const [key,entry] of dictOf(root)){
      if(entry.localName!=='dict')continue;
      for(const [name,node] of dictOf(entry)){
        if(name==='NSStringLocalizedFormatKey')rows.push({key,variable:'',category:'format',value:node.textContent});
        else if(node.localName==='dict')for(const [category,v] of dictOf(node)){
          if(!/^NSString(FormatSpecType|FormatValueType)Key$/.test(category))rows.push({key,variable:name,category,value:v.textContent});
        }
      }
    }
    return rows;
  }
  // Trados Studio bilingual files: one row per segment, with its confirmation status
  function sdlxliff(u8){
    const d=xml(u8);if(d.documentElement.localName!=='xliff')throw Error('This is not an SDL XLIFF file.');
    const rows=[],units=all(d,'trans-unit'),locked=new Map();
    for(const u of units){const id=u.getAttribute('id')||'';locked.set(id,child(u,'source'));}
    // locked text is stored apart and referenced by <x xid>
    const text=(node,depth)=>{
      if(!node)return '';if(node.nodeType===3||node.nodeType===4)return node.nodeValue;if(node.nodeType!==1)return '';
      const ref=node.localName==='x'&&node.getAttribute('xid');
      if(ref)return depth<4&&locked.has(ref)?text(locked.get(ref),depth+1):'';
      return Array.from(node.childNodes).map(c=>text(c,depth)).join('');
    };
    const marks=n=>n?all(n,'mrk').filter(m=>m.getAttribute('mtype')==='seg'):[];
    for(const u of units){
      if(u.getAttribute('translate')==='no')continue;
      let file='';for(let p=u.parentNode;p&&p.localName;p=p.parentNode)if(p.localName==='file'){file=p.getAttribute('original')||'';break;}
      const source=child(u,'seg-source')||child(u,'source'),target=child(u,'target'),defs=new Map(all(u,'seg').map(x=>[x.getAttribute('id'),x]));
      const targets=new Map(marks(target).map(m=>[m.getAttribute('mid'),m])),segments=marks(source);
      const push=(mid,src,tgt)=>{
        if(!src.trim()&&!tgt.trim())return;
        const def=defs.get(mid);
        rows.push({file,unit:u.getAttribute('id')||'',segment:mid,source:src,target:tgt,status:def?def.getAttribute('conf')||'Not Translated':'',origin:def?def.getAttribute('origin')||'':'',match_percent:def?def.getAttribute('percent')||'':''});
      };
      if(segments.length)for(const m of segments){const mid=m.getAttribute('mid')||'';push(mid,text(m,0),text(targets.get(mid),0));}
      else push('',text(source,0),text(target,0));
    }
    return rows;
  }
  // Trados Studio and WorldServer packages: every bilingual file inside, in one table
  async function sdlpackage(u8){
    let zip;try{zip=await window.JSZip.loadAsync(u8);}catch{throw Error('This package is not a readable ZIP archive.');}
    const files=Object.values(zip.files).filter(f=>!f.dir&&/\.sdlxliff$/i.test(f.name)).sort((a,b)=>a.name<b.name?-1:1);
    if(!files.length)throw Error('This package holds no .sdlxliff files.');
    let total=0;for(const f of files){const n=f._data&&f._data.uncompressedSize;if(!Number.isSafeInteger(n))throw Error('This package cannot be measured safely.');total+=n;}
    if(files.length>500||total>96*1024*1024)throw Error('This package is too big to read in the browser.');
    const rows=[];
    for(const f of files){
      const bytes=await f.async('uint8array');
      // packages also carry untranslated source-language copies, which have no target language
      if(!/<file\b[^>]*\btarget-language=/.test(decode(bytes)))continue;
      const name=f.name.replace(/\\/g,'/');
      for(const r of sdlxliff(bytes)){rows.push({package_file:name,...r});if(rows.length>200000)throw Error('This package has more than 200,000 segments.');}
    }
    return rows;
  }
  // Wordfast Pro bilingual files
  function txml(u8){
    const d=xml(u8);if(d.documentElement.localName!=='txml')throw Error('This is not a Wordfast .txml file.');
    // <ut> holds formatting codes, not text
    const text=n=>!n?'':Array.from(n.childNodes).map(c=>c.nodeType===3||c.nodeType===4?c.nodeValue:c.nodeType===1&&c.localName!=='ut'?text(c):'').join('');
    const rows=[];
    for(const t of all(d,'translatable'))for(const s of all(t,'segment'))rows.push({block:t.getAttribute('blockId')||'',segment:s.getAttribute('segmentId')||'',source:text(child(s,'source')),target:text(child(s,'target')),confirmed:s.getAttribute('unconfirmed')==='true'||!child(s,'target')?'no':'yes'});
    return rows;
  }
  // Trados TagEditor bilingual files
  function ttx(u8){
    const d=xml(u8);if(d.documentElement.localName!=='TRADOStag')throw Error('This is not a TagEditor .ttx file.');
    const text=n=>!n?'':Array.from(n.childNodes).map(c=>c.nodeType===3||c.nodeType===4?c.nodeValue:c.nodeType===1&&c.localName!=='ut'?text(c):'').join('');
    const units=all(d,'Tu');
    if(!units.length)throw Error('This .ttx file has no translation segments yet. Pre-segment it in Trados first.');
    return units.map((u,i)=>{const v=all(u,'Tuv');return {segment:String(i+1),source:text(v[0]),target:text(v[1]),origin:u.getAttribute('Origin')||'',match_percent:u.getAttribute('MatchPercent')||''};});
  }
  // Inno Setup installer translations
  function isl(u8){
    const page=Number(charsetOf(u8,/^LanguageCodePage=(\d+)/m)||0);
    let s;try{s=new TextDecoder('utf-8',{fatal:true}).decode(u8);}catch{
      const cs={932:'shift_jis',936:'gbk',949:'euc-kr',950:'big5',874:'windows-874'}[page]||(page>=1250&&page<=1258?'windows-'+page:'windows-1252');
      s=new TextDecoder(cs).decode(u8);
    }
    const rows=[];let section='';
    for(const line of s.replace(/^\uFEFF/,'').split(/\r\n|\r|\n/)){
      const t=line.trim();if(!t||t.startsWith(';'))continue;
      const head=/^\[([A-Za-z]+)\]$/.exec(t);if(head){section=head[1];continue;}
      const eq=line.indexOf('=');if(eq<0||!section)continue;
      rows.push({section,key:line.slice(0,eq).trim(),value:line.slice(eq+1)});
    }
    if(!rows.some(r=>/^(LangOptions|Messages|CustomMessages)$/i.test(r.section)))throw Error('This is not an Inno Setup .isl language file.');
    return rows;
  }
  // Haiku translation catalogs: tab-separated source, context, comment, translation
  function catkeys(u8){
    const lines=decode(u8).replace(/^\uFEFF/,'').split(/\r\n|\n/);
    const head=(lines.shift()||'').split('\t');
    if(head[0]!=='1'||head.length<3)throw Error('This is not a Haiku .catkeys file.');
    const unescape=v=>v.replace(/\\(.)/g,(m,c)=>c==='n'?'\n':c==='t'?'\t':c);
    return lines.filter(Boolean).map((line,i)=>{
      const f=line.split('\t');if(f.length!==4)throw Error('Line '+(i+2)+' of this .catkeys file is damaged.');
      return {source:unescape(f[0]),context:unescape(f[1]),comment:unescape(f[2]),translation:unescape(f[3])};
    });
  }
  function csv(rows){
    const cols=Object.keys(rows[0]);
    const cell=v=>{v=String(v??'');if(/^[=+\-@\t\r]/.test(v))v="'"+v;return /[",\r\n]/.test(v)?'"'+v.replace(/"/g,'""')+'"':v;};
    return [cols,...rows.map(r=>cols.map(c=>r[c]))].map(r=>r.map(cell).join(',')).join('\r\n')+'\r\n';
  }
  function emlx(u8){
    const nl=u8.indexOf(10),n=Number(new TextDecoder().decode(u8.subarray(0,Math.max(nl,0))).trim());
    if(nl<1||!Number.isInteger(n)||n<1)throw Error('This is not an Apple Mail .emlx file.');
    if(nl+1+n>u8.length)throw Error('This .emlx file is cut off.');
    return u8.subarray(nl+1,nl+1+n);
  }
  // vCalendar 1.0 to iCalendar: undo quoted-printable so the calendar reader sees plain text
  function vcs(u8){
    const s=decode(u8);if(!/BEGIN:VCALENDAR/i.test(s))throw Error('This is not a vCalendar file.');
    return s.replace(/=\r?\n/g,'').split(/\r\n|\r|\n/).map(line=>{
      const m=/^([^:]*);ENCODING=QUOTED-PRINTABLE([^:]*):(.*)$/i.exec(line);if(!m)return line;
      const cs=/CHARSET=([\w-]+)/i.exec(m[1]+m[2]);
      const bytes=[];m[3].replace(/=([0-9A-F]{2})|([\s\S])/gi,(_,h,c)=>{if(h)bytes.push(parseInt(h,16));else bytes.push(...new TextEncoder().encode(c));});
      const text=decodeAs(Uint8Array.from(bytes),cs&&cs[1]).replace(/\\?;/g,'\\;').replace(/,/g,'\\,').replace(/\r\n?|\n/g,'\\n');
      return (m[1]+m[2]).replace(/;CHARSET=[\w-]+/i,'')+':'+text;
    }).join('\r\n').replace(/^VERSION:1\.0$/m,'VERSION:2.0');
  }
  async function pkpass(u8,target){
    let zip;try{zip=await window.JSZip.loadAsync(u8);}catch{throw Error('This is not a Wallet pass (.pkpass).');}
    const f=zip.file('pass.json');if(!f)throw Error('This is not a Wallet pass: pass.json is missing.');
    let p;try{p=JSON.parse(decode(await f.async('uint8array')).replace(/^\ufeff/,'').replace(/,(\s*[}\]])/g,'$1'));}catch{throw Error('The pass details in this file are damaged.');}
    if(target==='json'){const {authenticationToken,...safe}=p;return JSON.stringify(safe,null,2)+'\n';}
    const style=['boardingPass','coupon','eventTicket','storeCard','generic'].find(k=>p[k])||'',out=[];
    const add=(k,v)=>{if(v!==undefined&&v!=='')out.push(k+': '+v);};
    add('Organization',p.organizationName);add('Description',p.description);add('Date',p.relevantDate);add('Expires',p.expirationDate);
    for(const g of ['headerFields','primaryFields','secondaryFields','auxiliaryFields','backFields'])for(const x of (p[style]||{})[g]||[])add(x.label||x.key,x.value);
    for(const b of p.barcodes||(p.barcode?[p.barcode]:[])){add('Barcode ('+String(b.format||'').replace('PKBarcodeFormat','')+')',b.message);break;}
    if(!out.length)throw Error('This pass has no readable details.');
    return out.join('\n')+'\n';
  }
  window.ConvertRecords=async function(file,ext,target){
    if(file.size>LIMIT)throw Error('These files are limited to 20 MB.');
    const u8=new Uint8Array(await file.arrayBuffer()),out=(t,type)=>new Blob([t],{type});
    if(ext==='emlx'){const m=emlx(u8);return target==='eml'?out(m,'message/rfc822'):out(window.emlToText(decode(m)),'text/plain');}
    if(ext==='vcs')return out(vcs(u8),'text/calendar');
    if(ext==='pkpass')return out(await pkpass(u8,target),target==='json'?'application/json':'text/plain');
    let rows,json;
    if(ext==='ged'||ext==='gedcom'){const g=gedcom(u8);rows=g.people;json=g;}
    else if(ext==='sdlppx'||ext==='sdlrpx'||ext==='wsxz'){rows=await sdlpackage(u8);json=rows;}
    else{rows={po,mo,xlf:xliff,xliff,resx,resw:resx,xcstrings,stringsdict,sdlxliff,txml,ttx,isl,catkeys,strings}[ext](u8);json=rows;}
    if(!rows.length)throw Error('No entries found in this file.');
    return target==='json'?out(JSON.stringify(json,null,2)+'\n','application/json'):out(csv(rows),'text/csv');
  };
})();
