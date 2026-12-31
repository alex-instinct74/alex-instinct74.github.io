// CAN bus databases (Vector .dbc, Kayak .kcd, PEAK .sym) to a signal list, read on this device.
// Start bits are reported the way DBC files number them.
(function(){
  const bad=m=>{throw Error(m||'This is not a readable CAN database.');};
  const hex=(id,ext)=>'0x'+id.toString(16).toUpperCase().padStart(ext?8:3,'0');
  const num=(v,d)=>{if(v===undefined||v===null||v==='')return d;const n=Number(v);if(!Number.isFinite(n))bad('This database holds a number that cannot be read.');return n;};
  // network bit numbering (KCD, SYM) to the DBC sawtooth numbering for big-endian signals
  const saw=o=>8*Math.floor(o/8)+7-o%8;
  const signal=(name,start,length,o)=>Object.assign({name,start_bit:start,length,byte_order:'intel',signed:false,factor:1,offset:0,min:'',max:'',unit:'',receivers:[],multiplex:'',values:{},comment:''},o);
  const message=(name,id,extended,o)=>Object.assign({name,id,id_hex:hex(id,extended),extended,length:8,sender:'',cycle_ms:'',comment:'',signals:[]},o);
  const unq=s=>s.replace(/\\(["\\])/g,'$1');

  function dbc(text){
    const list=[],byRaw=new Map();let current=null;
    // comments and value tables may run over several lines, so read statement by statement
    const Q='"((?:[^"\\\\]|\\\\.)*)"';
    for(const line of text.split(/\r?\n/)){
      let m;
      if((m=/^BO_\s+(\d+)\s+(\S+?)\s*:\s*(\d+)\s+(\S+)/.exec(line))){
        const raw=+m[1],ext=raw>=0x80000000,id=ext?raw-0x80000000:raw;
        current=message(m[2],id,ext,{length:+m[3],sender:m[4]==='Vector__XXX'?'':m[4]});
        if(raw!==0xC0000000){list.push(current);byRaw.set(raw,current);}
      }else if((m=/^\s+SG_\s+(\S+)(?:\s+(M|m\d+M?))?\s*:\s*(\d+)\|(\d+)@([01])([+-])\s*\(([^,]*),([^)]*)\)\s*\[([^|]*)\|([^\]]*)\]\s*"([^"]*)"\s*(.*)$/.exec(line))){
        if(!current)bad();
        current.signals.push(signal(m[1],+m[3],+m[4],{byte_order:m[5]==='1'?'intel':'motorola',signed:m[6]==='-',factor:num(m[7],1),offset:num(m[8],0),
          min:num(m[9],0)===0&&num(m[10],0)===0?'':num(m[9]),max:num(m[9],0)===0&&num(m[10],0)===0?'':num(m[10]),unit:m[11],
          multiplex:!m[2]?'':m[2]==='M'?'multiplexer':m[2].slice(1).replace('M',' (also multiplexer)'),
          receivers:m[12].split(/[\s,]+/).filter(r=>r&&r!=='Vector__XXX')}));
      }
    }
    const find=(raw,name)=>byRaw.get(+raw)?.signals.find(s=>s.name===name);
    let m;
    const cm=new RegExp('^CM_\\s+(?:(BO_)\\s+(\\d+)|(SG_)\\s+(\\d+)\\s+(\\S+))\\s+'+Q+'\\s*;','gm');
    while((m=cm.exec(text))){const t=m[1]?byRaw.get(+m[2]):find(m[4],m[5]);if(t)t.comment=unq(m[6]);}
    const val=/^VAL_\s+(\d+)\s+(\S+)\s+((?:-?\d+\s+"(?:[^"\\]|\\.)*"\s*)+);/gm;
    while((m=val.exec(text))){const s=find(m[1],m[2]);if(!s)continue;const pair=/(-?\d+)\s+"((?:[^"\\]|\\.)*)"/g;let p;while((p=pair.exec(m[3])))s.values[p[1]]=unq(p[2]);}
    const cyc=/^BA_\s+"GenMsgCycleTime"\s+BO_\s+(\d+)\s+(\d+)\s*;/gm;
    while((m=cyc.exec(text))){const t=byRaw.get(+m[1]);if(t)t.cycle_ms=+m[2];}
    return list;
  }

  function kcd(text){
    const d=new DOMParser().parseFromString(text.replace(/^\uFEFF/,''),'application/xml'),root=d.documentElement;
    if(d.getElementsByTagName('parsererror').length||root.localName!=='NetworkDefinition')bad();
    const kids=(e,n)=>[...e.children].filter(c=>c.localName===n),kid=(e,n)=>kids(e,n)[0];
    const nodes=new Map(kids(root,'Node').map(n=>[n.getAttribute('id'),n.getAttribute('name')]));
    const refs=e=>e?kids(e,'NodeRef').map(r=>nodes.get(r.getAttribute('id'))||r.getAttribute('id')):[];
    const list=[];
    const read=(el,mux)=>{
      const big=el.getAttribute('endianess')==='big',off=num(el.getAttribute('offset'),0),v=kid(el,'Value'),a=(n,dflt)=>v&&v.hasAttribute(n)?v.getAttribute(n):dflt;
      const values={};for(const l of kids(kid(el,'LabelSet')||el,'Label'))values[l.getAttribute('value')]=l.getAttribute('name');
      return signal(el.getAttribute('name'),big?saw(off):off,num(el.getAttribute('length'),1),{byte_order:big?'motorola':'intel',signed:a('type','')==='signed',
        factor:num(a('slope'),1),offset:num(a('intercept'),0),min:num(a('min'),''),max:num(a('max'),''),unit:a('unit',''),receivers:refs(kid(el,'Consumer')),
        multiplex:mux,values,comment:kid(el,'Notes')?.textContent.trim()||''});
    };
    for(const bus of kids(root,'Bus'))for(const el of kids(bus,'Message')){
      const ext=el.getAttribute('format')==='extended',id=Number(el.getAttribute('id'));if(!Number.isInteger(id))bad();
      const m=message(el.getAttribute('name'),id,ext,{sender:refs(kid(el,'Producer')).join(' '),cycle_ms:num(el.getAttribute('interval'),''),comment:kid(el,'Notes')?.textContent.trim()||''});
      if(el.getAttribute('length')!=='auto')m.length=num(el.getAttribute('length'),8);
      for(const c of el.children){
        if(c.localName==='Signal')m.signals.push(read(c,''));
        else if(c.localName==='Multiplex'){
          m.signals.push(read(c,'multiplexer'));
          for(const g of kids(c,'MuxGroup'))for(const s of kids(g,'Signal'))m.signals.push(read(s,g.getAttribute('count')));
        }
      }
      if(el.getAttribute('length')==='auto')m.length=Math.max(0,...m.signals.map(s=>Math.ceil((s.byte_order==='intel'?s.start_bit+s.length:saw(s.start_bit)+s.length)/8)));
      list.push(m);
    }
    return list;
  }

  function sym(text){
    if(!/^\uFEFF?FormatVersion\s*=/.test(text))bad('This is not a PEAK symbol file.');
    const enums={},defs={},list=[],byKey=new Map();
    // split a line into words, keeping quoted text whole and dropping the trailing comment
    const words=line=>{const out=[];let comment='';const re=/\/\/(.*)$|((?:[^\s"\/]|\/(?!\/)|"(?:[^"\\]|\\.)*")+)/g;let m;while((m=re.exec(line))){if(m[1]!==undefined){comment=m[1].trim();break;}out.push(m[2]);}return {out,comment};};
    const bare=s=>unq(s.replace(/^"|"$/g,''));
    // options like /u:"km/h" /f:0.1 and the -m (Motorola) flag
    const options=(w,s)=>{for(const x of w){const m=/^\/(\w+):(.*)$/.exec(x);
      if(x==='-m')s.byte_order='motorola';
      else if(!m)continue;
      else if(m[1]==='u')s.unit=bare(m[2]);else if(m[1]==='f')s.factor=num(m[2],1);else if(m[1]==='o')s.offset=num(m[2],0);
      else if(m[1]==='min')s.min=num(m[2],'');else if(m[1]==='max')s.max=num(m[2],'');else if(m[1]==='e')s.values=Object.assign({},enums[m[2]]);}};
    const SIZE={bit:1,char:8,float:32,double:64};
    // enum lists may wrap over several lines
    for(const m of text.matchAll(/^Enum\s*=\s*(\w+)\s*\(((?:"(?:[^"\\]|\\.)*"|\/\/.*|[^)"])*)\)/gmi)){
      const e={};for(const p of m[2].matchAll(/(-?\w+)\s*=\s*"((?:[^"\\]|\\.)*)"/g))e[Number(p[1])]=unq(p[2]);enums[m[1]]=e;}
    const define=(w,comment,at)=>{
      const name=bare(w[0]),type=w[1];let i=2,start=null,length=SIZE[type];
      if(at){const m=/^(\d+),(\d+)$/.exec(w[i]||'');if(!m)bad('A variable in this symbol file has no position.');start=+m[1];length=+m[2];i++;}
      else if(/^\d+$/.test(w[i]||'')){length=+w[i];i++;}
      const s=signal(name,0,length||1,{signed:type==='signed',comment});options(w.slice(i),s);return {s,start};
    };
    const place=(s,start)=>Object.assign({},s,{start_bit:s.byte_order==='motorola'?saw(start):start});
    let section='',current=null,mux=null,pending=null;
    const close=()=>{
      if(!pending)return;const p=pending;pending=null;
      if(p.id===null){
        // further blocks of a multiplexed message may repeat only the name
        const prev=[...byKey.values()].find(m=>m.name===p.name);if(!prev)return;p.id=prev.id;p.extended=prev.extended;
      }
      const key=(p.extended?'x':'s')+p.id;let m=byKey.get(key);
      if(!m){m=message(p.name,p.id,p.extended,{length:p.length,cycle_ms:p.cycle,comment:p.comment});byKey.set(key,m);list.push(m);}
      const add=s=>{if(!m.signals.some(o=>o.name===s.name&&o.start_bit===s.start_bit&&o.multiplex===s.multiplex))m.signals.push(s);};
      if(p.mux)add(p.mux.signal);
      for(const s of p.signals)add(Object.assign(s,{multiplex:p.mux?String(p.mux.value):''}));
    };
    for(const line of text.split(/\r?\n/)){
      const t=line.trim();let m;
      if((m=/^\{(\w+)\}/.exec(t))){close();section=m[1].toUpperCase();continue;}
      if((m=/^\["?(.*?)"?\]$/.exec(t))){close();pending={name:m[1],id:null,extended:false,length:8,cycle:'',comment:'',signals:[],mux:null};continue;}
      const {out:w,comment}=words(t);if(!w.length)continue;
      const eq=w[0].indexOf('=');if(eq<0)continue;
      const key=w[0].slice(0,eq).toLowerCase(),rest=[w[0].slice(eq+1),...w.slice(1)];
      if(section==='SIGNALS'&&key==='sig'){const d=define(rest,comment,false);defs[d.s.name]=d.s;continue;}
      if(!pending)continue;
      if(key==='id'){const h=/^([0-9A-F]+)h/i.exec(rest[0]);if(!h)bad();pending.id=parseInt(h[1],16);if(h[1].length>3)pending.extended=true;if(comment)pending.comment=comment;}
      else if(key==='type')pending.extended=rest[0].toLowerCase()==='extended';
      else if(key==='len'||key==='dlc')pending.length=num(rest[0],8);
      else if(key==='cycletime')pending.cycle=num(rest[0],'');
      else if(key==='var'){const d=define(rest,comment,true);pending.signals.push(place(d.s,d.start));}
      else if(key==='sig'){const def=defs[bare(rest[0])];if(!def)bad('This symbol file uses a signal it never defines.');pending.signals.push(place(def,num(rest[1],0)));}
      else if(key==='mux'){
        const at=/^(\d+),(\d+)$/.exec(rest[1]||''),v=/^(-?)([0-9A-F]+)(h?)$/i.exec(rest[2]||'');if(!at||!v)bad('A multiplexer in this symbol file cannot be read.');
        const s=signal(bare(rest[0]),0,+at[2],{multiplex:'multiplexer',byte_order:rest.includes('-m')?'motorola':'intel'});
        pending.mux={signal:place(s,+at[1]),value:(v[1]?-1:1)*parseInt(v[2],v[3]?16:10)};
      }
    }
    close();return list;
  }

  // AUTOSAR system descriptions (.arxml): the CAN frames and the signals carried in them
  function arxml(text){
    const d=new DOMParser().parseFromString(text.replace(/^\uFEFF/,''),'application/xml'),root=d.documentElement;
    if(d.getElementsByTagName('parsererror').length||root.localName!=='AUTOSAR')bad('This is not an AUTOSAR XML file.');
    const byPath=new Map(),triggerings=[];
    const kid=(e,n)=>{for(const c of e.children)if(c.localName===n)return c;},val=(e,n)=>kid(e,n)?.textContent.trim()||'';
    const stack=[[root,'',0]];
    while(stack.length){
      const [e,path,depth]=stack.pop();if(depth>200)bad();
      const short=val(e,'SHORT-NAME'),here=short?path+'/'+short:path;
      if(short&&!byPath.has(here))byPath.set(here,e);
      if(e.localName==='CAN-FRAME-TRIGGERING')triggerings.push(e);
      for(const c of e.children)stack.push([c,here,depth+1]);
    }
    triggerings.reverse();
    const ref=(e,n)=>{const r=val(e,n);return r?byPath.get(r):undefined;};
    // first element with one of these names anywhere below, nearest first
    const deep=(e,names)=>{const queue=[e];for(let i=0;i<queue.length&&i<5000;i++){const x=queue[i];if(i&&names.includes(x.localName))return x;queue.push(...x.children);}};
    const many=(e,names)=>{const out=[],walk=(x,n)=>{if(n>12)return;for(const c of x.children){if(names.includes(c.localName))out.push(c);else walk(c,n+1);}};walk(e,0);return out;};
    const described=e=>{const desc=e&&kid(e,'DESC');if(!desc)return '';const all=[...desc.children],en=all.find(c=>c.getAttribute('L')==='EN')||all[0];return en?en.textContent.trim():'';};
    // AUTOSAR integers may be written in hex, binary or (with a leading zero) octal
    const integer=(v,dflt)=>{if(v==='')return dflt;const t=v.replace(/^\+/,''),n=/^0[0-7]+$/.test(t)?parseInt(t,8):Number(t);if(!Number.isInteger(n))bad('This file holds a number that cannot be read.');return n;};
    function describe(sig,system,out){
      const sources=[sig,system,system&&ref(system,'DATA-TYPE-REF')].filter(Boolean);
      const refOf=name=>{for(const x of sources){const r=deep(x,[name]);const t=r&&byPath.get(r.textContent.trim());if(t)return t;}};
      const base=refOf('BASE-TYPE-REF');
      if(base){const enc=deep(base,['BASE-TYPE-ENCODING'])?.textContent.trim();out.signed=enc==='2C'||enc==='1C'||enc==='SM';if(enc==='IEEE754')out.float=true;}
      const unit=refOf('UNIT-REF');if(unit)out.unit=val(unit,'DISPLAY-NAME')||val(unit,'SHORT-NAME');
      const method=refOf('COMPU-METHOD-REF');
      if(method){
        const own=val(method,'UNIT-REF');if(!out.unit&&own&&byPath.get(own))out.unit=val(byPath.get(own),'DISPLAY-NAME');
        const phys=kid(method,'COMPU-INTERNAL-TO-PHYS');
        for(const scale of phys?many(phys,['COMPU-SCALE']):[]){
          const low=val(scale,'LOWER-LIMIT'),high=val(scale,'UPPER-LIMIT'),vt=deep(scale,['VT']),coeffs=deep(scale,['COMPU-RATIONAL-COEFFS']);
          if(vt){if(low!=='')out.values[Number(low)]=vt.textContent.trim();}
          else if(coeffs){
            const n=many(kid(coeffs,'COMPU-NUMERATOR')||coeffs,['V']).map(x=>Number(x.textContent)),den=kid(coeffs,'COMPU-DENOMINATOR');
            const d0=den?Number(many(den,['V'])[0]?.textContent||1):1;
            if(n.length>=2&&d0){out.offset=n[0]/d0;out.factor=n[1]/d0;
              const phy=x=>Number((x*out.factor+out.offset).toPrecision(12));
              if(low!=='')out.min=phy(Number(low));if(high!=='')out.max=phy(Number(high));}
          }
        }
      }
      if(out.unit==='NoUnit')out.unit='';
      out.comment=described(sig)||described(system);
      if(out.float){delete out.float;out.comment=('floating point. '+out.comment).trim();}
    }
    function fromPdu(pdu,offset,mux,out,seen,depth){
      if(!pdu||depth>6)return;
      const type=pdu.localName;
      if(type==='SECURED-I-PDU'){const t=ref(pdu,'PAYLOAD-REF');fromPdu(t&&ref(t,'I-PDU-REF'),offset,mux,out,seen,depth+1);return;}
      if(type==='CONTAINER-I-PDU'){
        for(const r of many(pdu,['CONTAINED-PDU-TRIGGERING-REF'])){
          const t=byPath.get(r.textContent.trim()),inner=t&&ref(t,'I-PDU-REF');
          // where a contained PDU sits is decided at run time, so its positions count from its own start
          if(inner)fromPdu(inner,0,'in container: '+val(inner,'SHORT-NAME'),out,new Set(),depth+1);
        }
        return;
      }
      if(type==='MULTIPLEXED-I-PDU'){
        const length=integer(val(pdu,'SELECTOR-FIELD-LENGTH'),0),start=integer(val(pdu,'SELECTOR-FIELD-START-POSITION'),0),big=val(pdu,'SELECTOR-FIELD-BYTE-ORDER')==='MOST-SIGNIFICANT-BYTE-FIRST';
        const selector=signal(val(pdu,'SHORT-NAME')+'_selector',offset+start,length,{byte_order:big?'motorola':'intel',multiplex:'multiplexer'});
        out.push(selector);
        for(const part of many(pdu,['DYNAMIC-PART-ALTERNATIVE'])){
          const code=val(part,'SELECTOR-FIELD-CODE'),inner=ref(part,'I-PDU-REF');
          if(inner)selector.values[code]=val(inner,'SHORT-NAME');
          fromPdu(inner,offset,code,out,seen,depth+1);
        }
        for(const part of many(pdu,['STATIC-PART']))fromPdu(ref(part,'I-PDU-REF'),offset,'',out,seen,depth+1);
        for(let i=out.length-1;i>=0;i--){const x=out[i];if(x!==selector&&x.multiplex===''&&x.start_bit===selector.start_bit&&x.length===selector.length)out.splice(i,1);}
        return;
      }
      for(const map of many(pdu,['I-SIGNAL-TO-I-PDU-MAPPING','I-SIGNAL-TO-PDU-MAPPING','SIGNAL-TO-PDU-MAPPING'])){
        const sig=ref(map,'I-SIGNAL-REF')||ref(map,'SIGNAL-REF');if(!sig)continue;
        const system=ref(sig,'SYSTEM-SIGNAL-REF'),big=val(map,'PACKING-BYTE-ORDER')==='MOST-SIGNIFICANT-BYTE-FIRST';
        const length=integer(val(sig,'LENGTH')||(system?val(system,'LENGTH'):''),0);
        if(!length)continue;
        const item=signal(val(sig,'SHORT-NAME'),offset+integer(val(map,'START-POSITION'),0),length,{byte_order:big?'motorola':'intel',multiplex:mux});
        describe(sig,system,item);
        const key=item.name+' '+item.start_bit+' '+mux;
        // the selector is often listed again inside the parts it switches
        const selector=mux!==''&&out.find(x=>x.multiplex==='multiplexer'&&x.start_bit===item.start_bit&&x.length===item.length);
        if(selector){if(Object.keys(item.values).length)selector.values=item.values;continue;}
        if(!seen.has(key)){seen.add(key);out.push(item);}
      }
    }
    const list=[];
    for(const t of triggerings){
      const frame=ref(t,'FRAME-REF'),idText=val(t,'IDENTIFIER');if(!frame||idText==='')continue;
      const id=Number(idText);if(!Number.isInteger(id))bad('A frame identifier cannot be read.');
      const m=message(val(frame,'SHORT-NAME'),id,val(t,'CAN-ADDRESSING-MODE')==='EXTENDED',{length:integer(val(frame,'FRAME-LENGTH'),8),comment:described(frame)});
      const seen=new Set();
      for(const map of many(frame,['PDU-TO-FRAME-MAPPING'])){
        const pdu=ref(map,'PDU-REF');
        fromPdu(pdu,integer(val(map,'START-POSITION'),0),'',m.signals,seen,0);
        const timing=pdu&&(deep(pdu,['TRANSMISSION-MODE-TRUE-TIMING'])||pdu),period=timing&&deep(timing,['TIME-PERIOD','REPEATING-TIME']);
        if(period&&m.cycle_ms===''){const seconds=Number(val(period,'VALUE'));if(seconds>0)m.cycle_ms=Number((seconds*1000).toPrecision(9));}
      }
      list.push(m);
    }
    if(!list.length)bad('This AUTOSAR file describes no CAN frames (ECU configuration extracts, software components and Ethernet descriptions are not supported).');
    return list;
  }

  const q=v=>{let s=String(v);if(/^[=+\-@\t\r]/.test(s)&&!/^-?\d+(\.\d+)?(e-?\d+)?$/i.test(s))s="'"+s;return /[",\n\r]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s;};
  window.ConvertCanDb=async function(file,target){
    if(file.size>10*1024*1024)bad('This file is too large to read here.');
    const bytes=new Uint8Array(await file.arrayBuffer());
    let text;try{text=new TextDecoder('utf-8',{fatal:true}).decode(bytes);}catch(e){text=new TextDecoder('windows-1252').decode(bytes);}
    const ext=file.name.split('.').pop().toLowerCase();
    if(ext==='dbc'&&target!=='csv')bad('This is a CAN database, not a DATASUS table. Choose CSV.');
    const list=(ext==='kcd'?kcd:ext==='sym'?sym:ext==='arxml'?arxml:dbc)(text);
    if(!list.length)bad('This database has no messages.');
    if(target==='json')return new Blob([JSON.stringify(list,null,2)],{type:'application/json'});
    const rows=[['message','id','extended','length','sender','cycle_ms','signal','start_bit','bits','byte_order','signed','factor','offset','min','max','unit','receivers','multiplex','values','comment']];
    for(const m of list){
      const head=[m.name,m.id_hex,m.extended?'yes':'no',m.length,m.sender,m.cycle_ms];
      if(!m.signals.length)rows.push([...head,...Array(14).fill('')]);
      for(const s of m.signals)rows.push([...head,s.name,s.start_bit,s.length,s.byte_order,s.signed?'yes':'no',s.factor,s.offset,s.min,s.max,s.unit,s.receivers.join(' '),s.multiplex,Object.entries(s.values).map(([k,v])=>k+'='+v).join('; '),s.comment]);
    }
    return new Blob(['\uFEFF'+rows.map(r=>r.map(q).join(',')).join('\r\n')+'\r\n'],{type:'text/csv'});
  };
})();
