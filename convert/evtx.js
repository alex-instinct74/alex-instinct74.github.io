// Windows event logs (.evtx) to CSV, JSON or XML: binary XML decoded on this device
(function(){
  const LIMIT=200*1024*1024;
  const bad=m=>{throw Error(m||'This event log is damaged or cut off.');};
  const cell=v=>{v=String(v??'');if(/^[=+\-@\t\r]/.test(v)&&!/^-?\d+(\.\d+)?$/.test(v))v="'"+v;return /[",\r\n]/.test(v)?'"'+v.replace(/"/g,'""')+'"':v;};
  const U16=new TextDecoder('utf-16le'),ANSI=new TextDecoder('windows-1252');
  const hex=(b,sep='')=>Array.from(b,x=>x.toString(16).padStart(2,'0')).join(sep).toUpperCase();
  const filetime=t=>{if(!t)return '';const ms=Number(t/10000n-11644473600000n);if(ms<-6e13||ms>2.5e14)return '';return new Date(ms).toISOString().slice(0,19)+'.'+String(t%10000000n).padStart(7,'0')+'Z';};
  const guid=(v,o)=>{const h=(n,w)=>n.toString(16).padStart(w,'0');const b=new Uint8Array(v.buffer,v.byteOffset+o,16);return '{'+h(v.getUint32(o,true),8)+'-'+h(v.getUint16(o+4,true),4)+'-'+h(v.getUint16(o+6,true),4)+'-'+hex(b.subarray(8,10))+'-'+hex(b.subarray(10))+'}';};
  const trim=s=>s.replace(/\u0000+$/,'');
  // one 64 KB chunk; every offset inside binary XML is relative to its start
  function reader(u8){
    const v=new DataView(u8.buffer,u8.byteOffset,u8.byteLength),names=new Map(),templates=new Map();let steps=0;
    const chars=(o,n)=>{if(o+n*2>u8.length)bad();return U16.decode(u8.subarray(o,o+n*2));};
    function nameAt(o){let n=names.get(o);if(n===undefined){const len=v.getUint16(o+6,true);n={text:chars(o+8,len),size:10+len*2};names.set(o,n);}return n;}
    function value(type,o,size,depth){
      if(type&0x80){
        const t=type&0x7f;if(t===1)return trim(U16.decode(u8.subarray(o,o+size))).split('\u0000').join('\n');
        const w={4:1,6:2,8:4,10:8,20:4,21:8,17:8,15:16}[t];if(!w)return hex(u8.subarray(o,o+size));
        return Array.from({length:size/w|0},(_,i)=>value(t,o+i*w,w,depth)).join('\n');
      }
      if(type===0||(!size&&type!==1&&type!==2))return null;
      switch(type){
        case 1:return trim(U16.decode(u8.subarray(o,o+size)));
        case 2:return trim(ANSI.decode(u8.subarray(o,o+size)));
        case 3:return String(v.getInt8(o));case 4:return String(v.getUint8(o));
        case 5:return String(v.getInt16(o,true));case 6:return String(v.getUint16(o,true));
        case 7:return String(v.getInt32(o,true));case 8:return String(v.getUint32(o,true));
        case 9:return String(v.getBigInt64(o,true));case 10:return String(v.getBigUint64(o,true));
        case 11:return String(v.getFloat32(o,true));case 12:return String(v.getFloat64(o,true));
        case 13:return v.getUint32(o,true)?'true':'false';
        case 14:return hex(u8.subarray(o,o+size));
        case 15:return guid(v,o);
        case 16:return '0x'+(size===8?v.getBigUint64(o,true):BigInt(v.getUint32(o,true))).toString(16);
        case 17:return filetime(v.getBigUint64(o,true));
        case 18:{const w=i=>v.getUint16(o+i*2,true),p=(n,l=2)=>String(n).padStart(l,'0');return p(w(0),4)+'-'+p(w(1))+'-'+p(w(3))+'T'+p(w(4))+':'+p(w(5))+':'+p(w(6))+'.'+p(w(7),3)+'Z';}
        case 19:{let auth=0n;for(let i=2;i<8;i++)auth=(auth<<8n)|BigInt(u8[o+i]);let s='S-'+u8[o]+'-'+auth;for(let i=0;i<u8[o+1]&&8+i*4+4<=size;i++)s+='-'+v.getUint32(o+8+i*4,true);return s;}
        case 20:return '0x'+v.getUint32(o,true).toString(16);
        case 21:return '0x'+v.getBigUint64(o,true).toString(16);
        case 33:{const holder={children:[],attrs:{}};parse({p:o},o+size,null,holder,depth+1);return holder.children.length?{nodes:holder.children}:null;}
        default:return hex(u8.subarray(o,o+size));
      }
    }
    const add=(list,x)=>{if(x===null||x===undefined||x==='')return;if(typeof x==='object'&&x.nodes)list.push(...x.nodes);else if(typeof x==='string'&&typeof list[list.length-1]==='string')list[list.length-1]+=x;else list.push(x);};
    // parses tokens into `parent` until the end of this fragment or element
    function parse(cur,end,subs,parent,depth){
      if(depth>40)bad();
      while(cur.p<end){
        if(++steps>4e6)bad();
        const token=u8[cur.p],kind=token&0x0f;
        if(token===0x00){cur.p++;return;}
        if(token===0x0f){cur.p+=4;continue;}
        if(token===0x0c){
          const at=v.getUint32(cur.p+6,true);cur.p+=10;
          let t=templates.get(at);if(!t){t={size:v.getUint32(at+20,true),body:at+24};templates.set(at,t);}
          if(at===cur.p)cur.p=t.body+t.size;
          const count=v.getUint32(cur.p,true);cur.p+=4;if(count>2000||cur.p+count*4>u8.length)bad();
          const spec=Array.from({length:count},(_,i)=>[v.getUint16(cur.p+i*4,true),u8[cur.p+i*4+2]]);cur.p+=count*4;
          const values=spec.map(([size,type])=>{const o=cur.p;cur.p+=size;if(cur.p>u8.length)bad();return {o,size,type};});
          parse({p:t.body},t.body+t.size,values,parent,depth+1);
          continue;
        }
        if(kind===0x01){
          cur.p+=1;
          // templates carry a dependency id before the size; decide by where a sensible name offset sits
          let q=cur.p+2;if(!subs)q=cur.p;
          const size=v.getUint32(q,true),nameOffset=v.getUint32(q+4,true);q+=8;
          const name=nameAt(nameOffset);if(nameOffset===q)q+=name.size;
          const el={name:name.text,attrs:{},children:[]};cur.p=q;
          if(token&0x40)cur.p+=4;
          while((u8[cur.p]&0x0f)===0x06){
            const off=v.getUint32(cur.p+1,true);cur.p+=5;const an=nameAt(off);if(off===cur.p)cur.p+=an.size;
            const parts=[];content(cur,subs,parts,depth);
            if(parts.length)el.attrs[an.text]=parts.map(x=>typeof x==='string'?x:'').join('');
          }
          const close=u8[cur.p++];
          if(close===0x02)parse(cur,end,subs,el,depth+1);else if(close!==0x03)bad();
          parent.children.push(el);continue;
        }
        if(token===0x04){cur.p++;return;}
        if(kind===0x0a){const off=v.getUint32(cur.p+1,true);cur.p+=5;const n=nameAt(off);if(off===cur.p)cur.p+=n.size;continue;}
        if(kind===0x0b){cur.p+=3+v.getUint16(cur.p+1,true)*2;continue;}
        const before=cur.p;content(cur,subs,parent.children,depth);if(cur.p===before)bad();
      }
    }
    function content(cur,subs,list,depth){
      for(;;){
        const token=u8[cur.p],kind=token&0x0f;
        if(kind===0x05&&token!==0x0f){const type=u8[cur.p+1];if(type!==1)bad();const n=v.getUint16(cur.p+2,true);add(list,chars(cur.p+4,n));cur.p+=4+n*2;}
        else if(kind===0x07){const n=v.getUint16(cur.p+1,true);add(list,chars(cur.p+3,n));cur.p+=3+n*2;}
        else if(kind===0x08){add(list,String.fromCharCode(v.getUint16(cur.p+1,true)));cur.p+=3;}
        else if(kind===0x09){const off=v.getUint32(cur.p+1,true);cur.p+=5;const n=nameAt(off);if(off===cur.p)cur.p+=n.size;add(list,{amp:'&',lt:'<',gt:'>',quot:'"',apos:"'"}[n.text]||'&'+n.text+';');}
        else if(token===0x0d||token===0x0e){const i=v.getUint16(cur.p+1,true);cur.p+=4;const s=subs&&subs[i];if(s&&s.type)add(list,value(s.type,s.o,s.size,depth));}
        else return;
      }
    }
    return {v,record(from,to){const root={children:[],attrs:{}};parse({p:from},to,null,root,0);return root.children.find(c=>c.name==='Event')||root.children[0];}};
  }
  const kid=(el,name)=>el&&el.children.find(c=>c.name===name);
  const text=el=>el?el.children.filter(c=>typeof c==='string').join(''):'';
  // EventData / UserData as ordered name-value pairs, keeping repeated and unnamed values
  function pairs(el,prefix,out){
    let n=0;
    for(const c of el.children){
      if(typeof c==='string'){out.push([prefix||el.name,c]);continue;}
      n++;const key=c.name==='Data'?(c.attrs.Name||'Data'+n):c.name,full=prefix?prefix+'.'+key:key;
      if(c.children.some(x=>typeof x!=='string'))pairs(c,full,out);else out.push([full,text(c)]);
    }
    return out;
  }
  function flat(ev){
    const s=kid(ev,'System')||{children:[]},a=(n,k)=>kid(s,n)?.attrs[k]||'',t=n=>text(kid(s,n));
    const data=ev.children.filter(c=>typeof c!=='string'&&c.name!=='System').flatMap(c=>pairs(c,'',[]));
    return {recordId:t('EventRecordID'),timeCreated:a('TimeCreated','SystemTime'),eventId:t('EventID'),level:t('Level'),provider:a('Provider','Name')||a('Provider','EventSourceName'),channel:t('Channel'),computer:t('Computer'),userSid:a('Security','UserID'),processId:a('Execution','ProcessID'),data};
  }
  const esc=s=>String(s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g,'\ufffd').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
  const xml=el=>typeof el==='string'?esc(el):'<'+el.name+Object.entries(el.attrs).map(([k,x])=>' '+k+'="'+esc(x)+'"').join('')+(el.children.length?'>'+el.children.map(xml).join('')+'</'+el.name+'>':'/>');
  window.ConvertEvtx=async function(file,target){
    if(file.size>LIMIT)bad('This event log is too large to read here.');
    const u8=new Uint8Array(await file.arrayBuffer());
    if(u8.length<4096||ANSI.decode(u8.subarray(0,7))!=='ElfFile')bad('This is not a Windows .evtx event log. Old .evt logs are a different format.');
    const events=[];let skipped=0;
    for(let base=4096;base+512<=u8.length;base+=65536){
      const chunk=u8.subarray(base,Math.min(base+65536,u8.length));
      if(ANSI.decode(chunk.subarray(0,7))!=='ElfChnk')continue;
      const r=reader(chunk),free=Math.min(r.v.getUint32(48,true),chunk.length);
      for(let o=512;o+28<=free;){
        if(r.v.getUint32(o,true)!==0x2a2a)break;
        const size=r.v.getUint32(o+4,true);if(size<28||o+size>chunk.length)break;
        try{const ev=r.record(o+24,o+size-4);if(!ev)throw Error('empty');events.push(ev);}catch{skipped++;}
        o+=size;
      }
      if(events.length>200000)bad('This log has too many events to convert here.');
    }
    if(!events.length)bad(skipped||(u8.length-4096)%65536?undefined:'This event log has no events in it.');
    if(target==='xml')return new Blob(['<?xml version="1.0" encoding="UTF-8"?>\n'+(skipped?'<!-- '+skipped+' damaged record(s) skipped -->\n':'')+'<Events>\n',...events.map(e=>xml(e)+'\n'),'</Events>\n'],{type:'application/xml'});
    const rows=events.map(flat);
    if(target==='json')return new Blob([JSON.stringify({skippedRecords:skipped,events:rows.map(r=>{const d={};for(const [k,x] of r.data){let key=k,i=2;while(Object.hasOwn(d,key))key=k+'#'+(i++);Object.defineProperty(d,key,{value:x,enumerable:true});}return {...r,data:d};})},null,1)],{type:'application/json'});
    const cols=['recordId','timeCreated','eventId','level','provider','channel','computer','userSid','processId'];
    return new Blob([[...cols,'data'].join(',')+'\r\n',...rows.map(r=>[...cols.map(c=>r[c]),r.data.map(([k,x])=>k+'='+x).join('; ')].map(cell).join(',')+'\r\n')],{type:'text/csv'});
  };
})();
