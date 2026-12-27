// Legacy PowerPoint text and extra spreadsheet formats, read on this device
(function(){
  const LIMIT=50*1024*1024,CDN='https://cdn.sheetjs.com/xlsx-0.20.3/package/';
  async function sheetjs(){
    const [X,cp]=await Promise.all([import(CDN+'xlsx.mjs'),import(CDN+'dist/cpexcel.full.mjs')]);
    X.set_cptable(cp);return X;
  }
  // Lotus 1-2-3 release 3 and later stores many numbers in two packed forms that the
  // spreadsheet reader decodes without their sign or decimal scale: rewrite them as plain doubles
  function unpackLotus(u8){
    if(!(u8.length>6&&u8[0]===0&&u8[1]===0&&u8[2]===26&&u8[3]===0&&u8[5]>=16))return u8;
    const src=new DataView(u8.buffer,u8.byteOffset,u8.byteLength),SCALE=[5000,500,1/20,1/200,1/2000,1/20000,1/16,1/64];
    const out=new Uint8Array(u8.length*2),dst=new DataView(out.buffer);let i=0,n=0;
    while(i+4<=u8.length){
      const type=src.getUint16(i,true),len=src.getUint16(i+2,true);
      const whole=i+4+len<=u8.length,wide=whole&&((type===0x17&&len===14)||(type===0x19&&len>=14))&&src.getUint16(i+16,true)!==0xFFFF;
      if(whole&&(wide||(type===0x18&&len===6)||(type===0x25&&len===8))){
        let v;
        if(wide){const e=src.getUint16(i+16,true),x=(e&0x7FFF)-16446;v=(src.getUint32(i+12,true)*Math.pow(2,x+32)+src.getUint32(i+8,true)*Math.pow(2,x))*(e&0x8000?-1:1);}
        else if(type===0x18){const raw=src.getInt16(i+8,true);v=raw&1?(raw>>4)*SCALE[(raw>>1)&7]:raw>>1;}
        else{const raw=src.getUint32(i+8,true),p=Math.pow(10,raw&15);v=raw>>>6;v=raw&16?v/p:v*p;if(raw&32)v=-v;}
        dst.setUint16(n,0x27,true);dst.setUint16(n+2,12,true);out.set(u8.subarray(i+4,i+8),n+4);dst.setFloat64(n+8,v,true);n+=16;
      }else{const part=u8.subarray(i,i+4+len);out.set(part,n);n+=part.length;}
      i+=4+len;
    }
    return out.subarray(0,n);
  }
  // Quattro Pro 9 and later (.qpw): a record stream with a shared string table and
  // cells stored as runs down each column
  function readQpw(u8,X){
    let d=u8;
    if(u8[0]===0xd0&&u8[1]===0xcf){const box=X.CFB.read(u8,{type:'array'}),entry=X.CFB.find(box,'NativeContent_MAIN')||X.CFB.find(box,'PerfectOffice_MAIN');
      if(!entry)throw Error('This file has no Quattro Pro notebook inside.');d=new Uint8Array(entry.content);}
    if(!(d[4]===0x51&&d[5]===0x50&&d[6]===0x57))throw Error('This is not a Quattro Pro .qpw notebook.');
    const text=new TextDecoder('windows-1252'),DATES={5:'dd-mmm-yy',6:'dd-mmm',7:'mmm-yy',8:'mm/dd/yy',10:'hh:mm:ss AM/PM',11:'hh:mm AM/PM',14:'dd-mmm-yyyy',15:'mmm-yyyy',
      0x22:'0.00',0x32:'0.00;[Red]0.00',0x42:'0.00;(0.00)',0x52:'0.00;[Red](0.00)',0xa2:'"$"#,##0.00;("$"#,##0.00)',0x120:'0%',0x130:'0E+00',0x140:'# ?/?'};
    const strings=[],formats=[],names=[],sheets={};let cells=null,sheetName='',col=0,lastRow=0,lastCol=0,count=0,at=0;
    function put(c,r,cell){if(!cells||c>16383||r>1048575)return;if(++count>2000000)throw Error('This notebook is too large to convert here.');
      cells[X.utils.encode_cell({c,r})]=cell;lastRow=Math.max(lastRow,r);lastCol=Math.max(lastCol,c);}
    while(at+4<=d.length){
      const type=d[at]|(d[at+1]<<8),len=d[at+2]|(d[at+3]<<8),p=d.subarray(at+4,at+4+len),v=new DataView(p.buffer,p.byteOffset,p.byteLength);at+=4+len;
      if(type===2)break;
      if(type===0x0a&&len>4){const n=v.getUint32(0,true),step=n?Math.floor((len-4)/n):0;for(let k=0;k<n&&step>=4;k++)formats.push(DATES[v.getUint16(4+k*step+2,true)]);}
      else if(type===0x407&&len>=12){const total=v.getUint32(0,true);let j=12;
        while(j+3<=len&&strings.length<total){const n=v.getUint16(j,true),flags=p[j+2];strings.push(text.decode(p.subarray(j+3,j+3+n)));j+=3+n;
          if(j<len&&p[j]===0)j++;if(flags&2&&j+2<=len)j+=Math.max(2,v.getUint16(j,true));}}
      else if(type===0x601&&len>=14){cells={};lastRow=lastCol=0;sheetName='';
        if(len>21){const n=v.getUint16(18,true);sheetName=text.decode(p.subarray(21,21+n));}
        if(!sheetName)sheetName=X.utils.encode_col(v.getUint16(0,true));}
      else if(type===0x602&&cells){
        let name=sheetName.replace(/[\[\]:*?\/\\]/g,'_').slice(0,31)||'Sheet';
        for(let k=2;names.some(x=>x.toLowerCase()===name.toLowerCase());k++)name=name.slice(0,27)+' '+k;
        cells['!ref']=X.utils.encode_range({s:{c:0,r:0},e:{c:lastCol,r:lastRow}});names.push(name);sheets[name]=cells;cells=null;}
      else if(type===0xa01&&len>=2)col=v.getUint16(0,true);
      else if(type===0xc01&&len>=8){
        let row=v.getUint32(0,true),j=8;
        const value=kind=>{let x;
          if(kind<2)return null;
          if(kind===2){x=v.getUint16(j,true);j+=2;}
          else if(kind===3){x=v.getInt16(j,true);j+=2;}
          else if(kind===4){const raw=v.getInt32(j,true);j+=4;if(raw&2)x=raw>>2;else{const f=new DataView(new ArrayBuffer(8));f.setInt32(4,raw&~3,true);x=f.getFloat64(0,true);}if(raw&1)x/=100;}
          else if(kind===5){x=v.getFloat64(j,true);j+=8;}
          else if(kind===7){x=v.getUint32(j,true);j+=4;}
          else if(kind===8){x=v.getFloat64(j,true);j+=14;}
          else throw Error('This notebook uses a cell type that is not supported yet.');
          return x;};
        const emit=(kind,x,z)=>{
          if(kind===7){const s=strings[x-1];if(s!==undefined)put(col,row,{t:'s',v:s});}
          else if(kind>=2){const cell=Number.isFinite(x)?{t:'n',v:x}:{t:'e',v:0x0f};if(z&&cell.t==='n')cell.z=z;put(col,row,cell);}
          row++;};
        while(j<len){
          const flags=p[j++],kind=flags&0x1f;let z,run=1;
          if(flags&0x80){z=formats[v.getUint16(j,true)-1];j+=2;}
          if(flags&0x40){run=v.getUint16(j,true);j+=2;}
          if(flags&0x20){
            // a counted series: first value, then the step between neighbours
            if(kind!==2&&kind!==3&&kind!==7)throw Error('This notebook uses a number series that is not supported yet.');
            const first=value(kind),step=kind===2?v.getUint16(j,true):kind===3?v.getInt16(j,true):v.getInt32(j,true);j+=kind===7?4:2;
            for(let k=0;k<run;k++)emit(kind,first+step*k,z);
          }else if(kind<2)row+=run;
          else for(let k=0;k<run;k++)emit(kind,value(kind),z);
        }
      }
      else if(type===0xc02&&len>=9){const n=v.getUint16(6,true);put(v.getUint16(0,true),v.getUint32(2,true),{t:'s',v:text.decode(p.subarray(9,9+n))});}
    }
    return {SheetNames:names,Sheets:sheets};
  }
  async function sheet(u8,ext,target){
    const X=await sheetjs();let wb;
    if(ext==='dif'&&new TextDecoder().decode(u8.subarray(0,5))!=='TABLE')throw Error('This .dif file is not a spreadsheet Data Interchange Format file.');
    if(ext==='qpw'){try{wb=readQpw(u8,X);}catch(e){throw e instanceof RangeError?Error('This notebook is cut off or damaged.'):e;}}
    else{
    const ole=u8[0]===0xd0&&u8[1]===0xcf,zip=u8[0]===0x50&&u8[1]===0x4b,bof=u8[0]===0,biff=u8[0]===9;
    const fits=ext==='xlsb'?zip:ext==='xlt'?ole||biff:ext==='dif'?true:ext==='slk'?u8[0]===73&&u8[1]===68&&u8[2]===59:bof||ole;
    if(!fits)throw Error('This file does not look like a .'+ext+' spreadsheet.');
    try{wb=X.read(unpackLotus(u8),{type:'array',cellDates:true});}catch(e){throw Error(/password|encrypt/i.test(e.message)?'This spreadsheet is password protected.':'This spreadsheet could not be read.');}
    }
    if(!wb.SheetNames.length)throw Error('That workbook has no sheets.');
    const ws=wb.Sheets[wb.SheetNames[0]];
    if(target==='csv')return new Blob([X.utils.sheet_to_csv(ws)],{type:'text/csv'});
    if(target==='tsv')return new Blob([X.utils.sheet_to_csv(ws,{FS:'\t'})],{type:'text/tab-separated-values'});
    if(target==='json')return new Blob([JSON.stringify(X.utils.sheet_to_json(ws),null,2)+'\n'],{type:'application/json'});
    // old files can carry long sheet names, broken formats or dates that newer workbooks reject
    const names=[],sheets={};
    for(const n of wb.SheetNames){
      const s=wb.Sheets[n];let name=n.replace(/[\[\]:*?\/\\]/g,'_').slice(0,31)||'Sheet';
      for(let k=2;names.some(x=>x.toLowerCase()===name.toLowerCase());k++)name=name.slice(0,27)+' '+k;
      for(const key in s){if(key[0]==='!')continue;const c=s[key];
        if(c.z!==undefined&&typeof c.z!=='string')delete c.z;
        if(c.t==='d'&&isNaN(new Date(c.v))){c.t='s';c.v=c.w||'';delete c.z;}}
      names.push(name);sheets[name]=s;
    }
    wb={SheetNames:names,Sheets:sheets};
    return new Blob([X.write(wb,{type:'array',bookType:target})],{type:target==='ods'?'application/vnd.oasis.opendocument.spreadsheet':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});
  }
  function powerpoint(u8){
    if(!(u8[0]===0xd0&&u8[1]===0xcf&&u8[2]===0x11&&u8[3]===0xe0))throw Error('This is not a PowerPoint 97-2003 file.');
    const cfb=window.XLSX.CFB.read(u8,{type:'array'});
    if(window.XLSX.CFB.find(cfb,'/EncryptedSummary'))throw Error('This presentation is password protected.');
    const entry=window.XLSX.CFB.find(cfb,'/PowerPoint Document');
    if(!entry)throw Error('This is not a PowerPoint 97-2003 presentation.');
    const b=Uint8Array.from(entry.content),v=new DataView(b.buffer);
    const at=o=>{const vi=v.getUint16(o,true),len=v.getUint32(o+4,true);return {o,ver:vi&15,inst:vi>>4,type:v.getUint16(o+2,true),start:o+8,end:Math.min(o+8+len,b.length)};};
    let count=0;
    function walk(start,end,visit,depth){
      for(let o=start;o+8<=end;){
        const r=at(o);if(++count>2000000||depth>40)throw Error('This presentation is too complex.');
        if(visit(r)!==false&&r.ver===15)walk(r.start,r.end,visit,depth+1);
        o=r.end>o+7?r.end:end;
      }
    }
    const text=r=>{
      let s='';
      if(r.type===4000)s=new TextDecoder('utf-16le').decode(b.subarray(r.start,r.end));
      else for(let i=r.start;i<r.end;i++)s+=String.fromCharCode(b[i]);
      return s.replace(/[\r\u000b]/g,'\n').replace(/[\u0000-\u0008\u000c-\u001f]/g,'').trim();
    };
    const persist=new Map(),lists={0:[],2:[]},seen=new Set();
    walk(0,b.length,r=>{
      if(r.type===6002){for(let o=r.start;o+4<=r.end;){const n=v.getUint32(o,true),id=n&0xfffff,c=n>>>20;o+=4;for(let i=0;i<c&&o+4<=r.end;i++,o+=4)persist.set(id+i,v.getUint32(o,true));}return false;}
      if(r.type===4080){
        if(r.inst!==0&&r.inst!==2)return false;
        const out=[];let cur=null;
        walk(r.start,r.end,c=>{
          if(c.type===1011){cur={ref:v.getUint32(c.start,true),id:v.getUint32(c.start+12,true),texts:[]};out.push(cur);}
          else if(cur&&(c.type===4000||c.type===4008))cur.texts.push(text(c));
        },0);
        lists[r.inst]=out; // later edits replace earlier slide lists
        return false;
      }
      return r.type===1000;
    },0);
    const boxes=ref=>{
      const o=persist.get(ref);if(o===undefined||o+8>b.length)return {texts:[],slide:0};
      const r=at(o),texts=[];let slide=0;
      walk(r.start,r.end,c=>{
        if(c.type===4000||c.type===4008)texts.push(text(c));
        else if(c.type===1009)slide=v.getUint32(c.start,true);
        // drawing containers (PPDrawing, Escher groups and text boxes) all nest
      },0);
      return {texts,slide};
    };
    const notes=new Map();
    for(const n of lists[2]){const x=boxes(n.ref),t=[...n.texts,...x.texts].filter(s=>s&&s!=='*');if(t.length)notes.set(x.slide,t.join('\n'));}
    const out=lists[0].map((s,i)=>{
      const lines=[...s.texts,...boxes(s.ref).texts].filter(t=>t&&t!=='*');
      const note=notes.get(s.id);if(note)lines.push('Notes: '+note);
      return {n:i+1,lines};
    });
    if(!out.some(s=>s.lines.length))throw Error('No slide text found in this presentation.');
    return out.map(s=>'Slide '+s.n+'\n'+s.lines.join('\n')).join('\n\n')+'\n';
  }
  window.ConvertOfficeVariant=async function(file,ext,target){
    if(file.size>LIMIT)throw Error('These files are limited to 50 MB.');
    const u8=new Uint8Array(await file.arrayBuffer());
    if(ext==='ppt'||ext==='pps'||ext==='pot')return new Blob([powerpoint(u8)],{type:'text/plain'});
    return sheet(u8,ext,target);
  };
})();
