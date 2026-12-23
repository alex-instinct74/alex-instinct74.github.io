// Photo metadata sidecars and presets (.xmp) and old Lightroom presets (.lrtemplate), read on this device
(function(){
  const LIMIT=5*1024*1024;
  const bad=m=>{throw Error(m);};
  const cell=v=>{v=String(v??'');if(/^[=+\-@\t\r]/.test(v)&&!/^[+-]?\d+(\.\d+)?$/.test(v))v="'"+v;return /[",\r\n]/.test(v)?'"'+v.replace(/"/g,'""')+'"':v;};
  const RDF='http://www.w3.org/1999/02/22-rdf-syntax-ns#', XML='http://www.w3.org/XML/1998/namespace';
  const is=(e,n)=>e.namespaceURI===RDF&&e.localName===n;
  function struct(e){
    const out={};
    for(const a of e.attributes){
      if(a.namespaceURI===RDF||a.namespaceURI===XML||a.name==='xmlns'||a.prefix==='xmlns')continue;
      out[a.name]=a.value;
    }
    for(const c of e.children)out[c.tagName]=value(c);
    return out;
  }
  function value(e){
    const kids=[...e.children];
    if(e.hasAttributeNS(RDF,'resource'))return e.getAttributeNS(RDF,'resource');
    if(kids.length===1&&(is(kids[0],'Seq')||is(kids[0],'Bag')||is(kids[0],'Alt'))){
      const items=[...kids[0].children];
      // language alternatives become one value per language
      if(is(kids[0],'Alt')&&items.every(i=>i.hasAttributeNS(XML,'lang'))){
        if(items.length===1&&items[0].getAttributeNS(XML,'lang')==='x-default')return items[0].textContent;
        return Object.fromEntries(items.map(i=>[i.getAttributeNS(XML,'lang'),i.textContent]));
      }
      return items.map(value);
    }
    if(kids.length===1&&is(kids[0],'Description'))return struct(kids[0]);
    const own=struct(e);
    if(kids.length||Object.keys(own).length)return own;
    return e.textContent;
  }
  function xmp(text){
    const doc=new DOMParser().parseFromString(text,'application/xml');
    if(doc.getElementsByTagName('parsererror').length)bad('This XMP file is damaged.');
    const roots=doc.getElementsByTagNameNS(RDF,'RDF');
    if(!roots.length)bad('No XMP metadata was found in this file.');
    const out={};
    for(const r of roots)for(const d of r.children){
      for(const [k,v] of Object.entries(struct(d)))out[k]=v;
    }
    if(!Object.keys(out).length)bad('This XMP file holds no properties.');
    return out;
  }
  // .lrtemplate is a Lua table written as: s = { ... }
  function lua(s){
    let i=0,depth=0;
    const fail=()=>bad('This Lightroom preset is damaged or not a plain settings table.');
    const space=()=>{for(;;){while(/\s/.test(s[i]||''))i++;if(s.startsWith('--',i)){const e=s.indexOf('\n',i);i=e<0?s.length:e;continue;}return;}};
    const match=re=>{re.lastIndex=i;const m=re.exec(s);if(m)i=re.lastIndex;return m;};
    function string(){
      const q=s[i++];let out='';
      for(;;){
        const c=s[i++];
        if(c===undefined||c==='\n')fail();
        if(c===q)return out;
        if(c!=='\\'){out+=c;continue;}
        const d=match(/\d{1,3}/y);
        if(d){out+=String.fromCharCode(+d[0]);continue;}
        const e=s[i++];out+={n:'\n',t:'\t',r:'\r','\n':'\n'}[e]??e;
      }
    }
    function value(){
      space();
      const c=s[i];
      if(c==='"'||c==="'")return string();
      if(c==='{')return table();
      const n=match(/-?(0[xX][0-9a-fA-F]+|(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?)/y);if(n)return Number(n[0]);
      const w=match(/true\b|false\b|nil\b/y);if(w)return {true:true,false:false,nil:null}[w[0]];
      // translated titles are wrapped as ZSTR "..." or LOC "..."
      if(match(/(ZSTR|LOC)\b\s*/y)&&(s[i]==='"'||s[i]==="'"))return string();
      fail();
    }
    function table(){
      if(++depth>40)fail();
      i++;const list=[],map=[];
      for(;;){
        space();
        if(s[i]==='}'){i++;break;}
        let key=null;const at=i;
        if(s[i]==='['){i++;key=value();space();if(s[i++]!==']')fail();space();if(s[i++]!=='=')fail();}
        else{const m=match(/([A-Za-z_]\w*)\s*=/y);if(m)key=m[1];else i=at;}
        const v=value();
        if(key===null)list.push(v);else map.push([String(key),v]);
        space();if(s[i]===','||s[i]===';')i++;else if(s[i]!=='}')fail();
      }
      depth--;
      if(!map.length)return list;
      list.forEach((v,k)=>map.push([String(k+1),v]));
      return Object.fromEntries(map);
    }
    space();
    if(!match(/s\s*=\s*/y)||s[i]!=='{')bad('This is not a Lightroom .lrtemplate preset.');
    const out=table();space();if(i<s.length)fail();
    return out;
  }
  function flat(v,path,rows){
    if(v&&typeof v==='object'){
      // lists of plain values stay on one row
      if(Array.isArray(v)&&v.every(x=>x===null||typeof x!=='object'))rows.push([path,v.join('; ')]);
      else for(const [k,x] of Object.entries(v))flat(x,path?path+'.'+k:k,rows);
    }else rows.push([path,v??'']);
    return rows;
  }
  window.ConvertPreset=async function(file,ext,target){
    if(file.size>LIMIT)bad('This file is too large to read here.');
    const b=new Uint8Array(await file.arrayBuffer());
    let label='utf-8';if(b[0]===255&&b[1]===254)label='utf-16le';else if(b[0]===254&&b[1]===255)label='utf-16be';
    const text=new TextDecoder(label).decode(b).replace(/^\uFEFF/,'');
    const data=ext==='xmp'?xmp(text):lua(text);
    if(target==='json')return new Blob([JSON.stringify(data,null,1)],{type:'application/json'});
    return new Blob([[['setting','value'],...flat(data,'',[])].map(r=>r.map(cell).join(',')).join('\r\n')+'\r\n'],{type:'text/csv'});
  };
})();
