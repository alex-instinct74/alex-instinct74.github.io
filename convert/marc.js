// MARC 21 library catalogue records (.marc, .mrc) to CSV or JSON, read on this device.
(function(){
  const bad=m=>{throw Error(m||'This is not a readable MARC file.');};
  // MARC-8 (ANSEL) keeps accents in front of their letter; Unicode puts them after
  const COMBINING={0xE0:'\u0309',0xE1:'\u0300',0xE2:'\u0301',0xE3:'\u0302',0xE4:'\u0303',0xE5:'\u0304',0xE6:'\u0306',0xE7:'\u0307',0xE8:'\u0308',0xE9:'\u030C',0xEA:'\u030A',0xEF:'\u0310',0xF0:'\u0327',0xF1:'\u0328',0xF2:'\u0323',0xF6:'\u0332',0xF7:'\u0326',0xFE:'\u0313'};
  const SPECIAL={0xA1:'Ł',0xA2:'Ø',0xA3:'Đ',0xA4:'Þ',0xA5:'Æ',0xA6:'Œ',0xA7:'ʹ',0xA8:'·',0xA9:'♭',0xAA:'®',0xAB:'±',0xAC:'Ơ',0xAD:'Ư',0xAE:'ʼ',0xB0:'ʻ',0xB1:'ł',0xB2:'ø',0xB3:'đ',0xB4:'þ',0xB5:'æ',0xB6:'œ',0xB7:'ʺ',0xB8:'ı',0xB9:'£',0xBA:'ð',0xBC:'ơ',0xBD:'ư',0xC0:'°',0xC1:'ℓ',0xC2:'℗',0xC3:'©',0xC4:'♯',0xC5:'¿',0xC6:'¡',0xC7:'ß',0xC8:'€'};
  const utf8=new TextDecoder();
  function marc8(bytes){
    let out='',marks='';
    for(const c of bytes){
      if(c===0x1B)bad('This file switches to a non-Latin MARC-8 character set, which is not supported.');
      if(COMBINING[c]){marks+=COMBINING[c];continue;}
      out+=(c<128?String.fromCharCode(c):SPECIAL[c]||'\uFFFD')+marks;marks='';
    }
    return (out+marks).normalize('NFC');
  }
  function records(b){
    const list=[],ascii=(o,n)=>String.fromCharCode(...b.subarray(o,o+n));
    let p=0;
    while(p<b.length){
      while(p<b.length&&(b[p]===10||b[p]===13||b[p]===26||b[p]===32))p++;
      if(p>=b.length)break;
      const len=Number(ascii(p,5)),base=Number(ascii(p+12,5));
      if(!(len>=26&&base>=25&&base<len)||p+len>b.length||b[p+len-1]!==0x1D)bad(list.length?'A record after number '+list.length+' is damaged or cut off.':undefined);
      const text=b[p+9]===97?x=>utf8.decode(x):marc8,fields=[];
      for(let d=p+24;d+12<=p+base-1&&b[d]!==0x1E;d+=12){
        const tag=ascii(d,3),n=Number(ascii(d+3,4)),at=p+base+Number(ascii(d+7,5));
        if(!(n>=1)||at+n>p+len)bad('A record directory in this file is damaged.');
        const raw=b.subarray(at,at+n-1);
        if(tag<'010')fields.push({tag,value:text(raw)});
        else{
          const parts=[];let start=-1;
          for(let i=2;i<=raw.length;i++)if(i===raw.length||raw[i]===0x1F){if(start>=0&&i>start)parts.push([String.fromCharCode(raw[start]),text(raw.subarray(start+1,i))]);start=i+1;}
          fields.push({tag,indicators:String.fromCharCode(raw[0]||32,raw[1]||32),subfields:parts});
        }
      }
      list.push({leader:ascii(p,24),fields});p+=len;
      if(list.length>100000)bad('This file has too many records to read here.');
    }
    if(!list.length)bad();
    return list;
  }
  const q=v=>{let s=String(v);if(/^[=+\-@\t\r]/.test(s))s="'"+s;return /[",\n\r]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s;};
  window.ConvertLibraryMarc=async function(file,target){
    if(file.size>30*1024*1024)bad('This file is too large to read here.');
    const list=records(new Uint8Array(await file.arrayBuffer()));
    if(target==='json')return new Blob([JSON.stringify(list,null,2)],{type:'application/json'});
    const get=(r,tags,codes)=>r.fields.filter(f=>tags.includes(f.tag)&&f.subfields).map(f=>f.subfields.filter(s=>codes.includes(s[0])).map(s=>s[1]).join(' ')).filter(Boolean);
    // trim the punctuation catalogue rules put between parts
    const clean=s=>s.replace(/\s*[\/:;,=]\s*$/,'').trim();
    const rows=[['control_number','isbn','issn','author','title','edition','publisher','year','extent','subjects','language','url']];
    for(const r of list){
      const c=t=>r.fields.find(f=>f.tag===t)?.value||'',first=(t,codes)=>clean(get(r,t,codes)[0]||''),all=(t,codes)=>get(r,t,codes).map(clean).join('; ');
      rows.push([c('001').trim(),all(['020'],'a'),all(['022'],'a'),first(['100','110','111'],'abcd'),first(['245'],'abnp'),first(['250'],'a'),first(['264','260'],'b'),first(['264','260'],'c')||c('008').slice(7,11).trim(),first(['300'],'abc'),all(['600','610','611','630','650','651'],'avxyz'),c('008').slice(35,38).trim(),all(['856'],'u')]);
    }
    return new Blob(['\uFEFF'+rows.map(r=>r.map(q).join(',')).join('\r\n')+'\r\n'],{type:'text/csv'});
  };
})();
