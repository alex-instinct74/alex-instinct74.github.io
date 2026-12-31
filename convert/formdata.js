// PDF form data (.fdf and .xfdf): the field names and filled-in values, read on this device.
(function(){
  const bad=m=>{throw Error(m||'This is not a readable form data file.');};
  function xfdf(text){
    const d=new DOMParser().parseFromString(text,'application/xml'),root=d.documentElement;
    if(d.getElementsByTagName('parsererror').length||root.localName!=='xfdf')bad('This is not an XFDF form data file.');
    const kids=(e,n)=>[...e.children].filter(c=>c.localName===n),out=[];
    const walk=(f,prefix,depth)=>{
      if(depth>40)bad();
      const name=(prefix?prefix+'.':'')+(f.getAttribute('name')||''),sub=kids(f,'field');
      let values=kids(f,'value').map(v=>v.textContent);
      if(!values.length)values=kids(f,'value-richtext').map(v=>v.textContent.trim());
      if(values.length||!sub.length)out.push([name,values]);
      sub.forEach(c=>walk(c,name,depth+1));
    };
    for(const fs of kids(root,'fields'))for(const f of kids(fs,'field'))walk(f,'',0);
    return out;
  }
  // FDF uses PDF object syntax
  function fdf(s){
    if(!s.startsWith('%FDF'))bad('This is not an FDF form data file.');
    let i=0;const objects=new Map();
    const space=()=>{for(;;){while(i<s.length&&' \t\r\n\f\0'.includes(s[i]))i++;if(s[i]==='%'){while(i<s.length&&s[i]!=='\n'&&s[i]!=='\r')i++;}else return;}};
    const word=()=>{const at=i;while(i<s.length&&!' \t\r\n\f\0()<>[]{}/%'.includes(s[i]))i++;return s.slice(at,i);};
    const decode=raw=>{
      if(raw.charCodeAt(0)===0xfe&&raw.charCodeAt(1)===0xff){let t='';for(let k=2;k+1<raw.length;k+=2)t+=String.fromCharCode(raw.charCodeAt(k)<<8|raw.charCodeAt(k+1));return t;}
      if(raw.startsWith('\xef\xbb\xbf'))return new TextDecoder().decode(Uint8Array.from(raw.slice(3),c=>c.charCodeAt(0)));
      return new TextDecoder('windows-1252').decode(Uint8Array.from(raw,c=>c.charCodeAt(0)));
    };
    const value=depth=>{
      if(depth>60)bad();space();
      const c=s[i];
      if(c==='('){
        let out='',level=1;i++;
        const esc={n:'\n',r:'\r',t:'\t',b:'\b',f:'\f'};
        while(i<s.length){
          let ch=s[i++];
          if(ch==='\\'){
            const n=s[i++];
            if(/[0-7]/.test(n)){let o=n;while(o.length<3&&/[0-7]/.test(s[i]))o+=s[i++];out+=String.fromCharCode(parseInt(o,8)&255);}
            else if(n==='\r'){if(s[i]==='\n')i++;}else if(n!=='\n')out+=esc[n]??n;
            continue;
          }
          if(ch==='(')level++;else if(ch===')'&&--level===0)return {str:decode(out)};
          out+=ch;
        }
        bad('This form data file is cut off.');
      }
      if(c==='<'&&s[i+1]==='<'){
        i+=2;const dict={};
        for(;;){space();if(s[i]==='>'&&s[i+1]==='>'){i+=2;return {dict};}if(s[i]!=='/')bad();i++;const k=word();dict[k]=value(depth+1);}
      }
      if(c==='<'){
        const end=s.indexOf('>',i);if(end<0)bad();let h=s.slice(i+1,end).replace(/\s+/g,'');if(h.length%2)h+='0';i=end+1;
        return {str:decode((h.match(/../g)||[]).map(x=>String.fromCharCode(parseInt(x,16))).join(''))};
      }
      if(c==='['){i++;const list=[];for(;;){space();if(s[i]===']'){i++;return {list};}if(i>=s.length)bad();list.push(value(depth+1));}}
      if(c==='/'){i++;return {name:word().replace(/#([0-9a-fA-F]{2})/g,(m,h)=>String.fromCharCode(parseInt(h,16)))};}
      const w=word();if(!w)bad();
      if(/^\d+$/.test(w)){const at=i;space();const g=word();space();if(/^\d+$/.test(g)&&word()==='R')return {ref:w+' '+g};i=at;}
      return {word:w};
    };
    const head=/(\d+)\s+(\d+)\s+obj\b/g;let m;
    while((m=head.exec(s))){i=head.lastIndex;objects.set(m[1]+' '+m[2],value(0));head.lastIndex=i;}
    const get=v=>{for(let n=0;v&&v.ref&&n<10;n++)v=objects.get(v.ref);return v;};
    let root=null;for(const o of objects.values())if(o.dict&&o.dict.FDF){root=get(o.dict.FDF);break;}
    if(!root||!root.dict)bad('This FDF file has no form section.');
    const out=[],seen=new Set();
    const text=v=>{v=get(v);if(!v)return null;if(v.str!==undefined)return v.str;if(v.name!==undefined)return v.name;if(v.word!==undefined)return v.word;return null;};
    const walk=(f,prefix,depth)=>{
      f=get(f);if(!f||!f.dict||depth>40||seen.has(f))return;seen.add(f);
      const t=text(f.dict.T),name=t===null?prefix:(prefix?prefix+'.':'')+t,kids=get(f.dict.Kids),v=get(f.dict.V);
      if(v||!kids)out.push([name,!v?[]:v.list?v.list.map(text).filter(x=>x!==null):[text(v)??'']]);
      (kids?.list||[]).forEach(k=>walk(k,name,depth+1));
    };
    (get(root.dict.Fields)?.list||[]).forEach(f=>walk(f,'',0));
    return out;
  }
  const q=v=>{let s=String(v);if(/^[=+\-@\t\r]/.test(s)&&!/^-?\d+(\.\d+)?$/.test(s))s="'"+s;return /[",\n\r]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s;};
  window.ConvertFormData=async function(file,target){
    if(file.size>10*1024*1024)bad('This file is too large to read here.');
    const bytes=new Uint8Array(await file.arrayBuffer());
    const fields=file.name.toLowerCase().endsWith('.xfdf')?xfdf(await file.text()):fdf(Array.from(bytes,c=>String.fromCharCode(c)).join(''));
    if(!fields.length)bad('This file holds no form fields (it may carry only comments).');
    for(const f of fields)f[1]=f[1].map(v=>v.replace(/\r\n?/g,'\n'));
    if(target==='json')return new Blob([JSON.stringify(Object.fromEntries(fields.map(([n,v])=>[n,v.length>1?v:v[0]??''])),null,2)],{type:'application/json'});
    return new Blob(['\uFEFFfield,value\r\n'+fields.map(([n,v])=>q(n)+','+q(v.join('; '))).join('\r\n')+'\r\n'],{type:'text/csv'});
  };
})();
