// Roblox models and places (.rbxm .rbxl binary, .rbxmx .rbxlx XML) to a ZIP of scripts or an instance list, on device
(function(){
  const fail=m=>{throw Error(m);};
  const MAX=4e5,LIMIT=256*1024*1024;
  const utf8=new TextDecoder();
  function lz4(src,size){
    const out=new Uint8Array(size);let i=0,o=0;
    const bad=()=>fail('This file has a damaged compressed section.');
    const len=n=>{if(n===15){let b;do{if(i>=src.length)bad();b=src[i++];n+=b;}while(b===255);}return n;};
    while(i<src.length){
      const t=src[i++];let n=len(t>>4);
      if(i+n>src.length||o+n>size)bad();out.set(src.subarray(i,i+n),o);i+=n;o+=n;
      if(i>=src.length)break;
      const off=src[i]|(src[i+1]<<8);i+=2;n=len(t&15)+4;
      if(!off||off>o||o+n>size)bad();for(let k=0;k<n;k++,o++)out[o]=out[o-off];
    }
    if(o!==size)bad();return out;
  }
  function reader(b){
    const v=new DataView(b.buffer,b.byteOffset,b.byteLength);let p=0;
    const need=n=>{if(n<0||p+n>b.length)fail('This file is cut off or damaged.');};
    return {
      left:()=>b.length-p,
      u8(){need(1);return b[p++];},
      u32(){need(4);const x=v.getUint32(p,true);p+=4;return x;},
      bytes(n){need(n);const s=b.subarray(p,p+n);p+=n;return s;},
      str(){return utf8.decode(this.bytes(this.u32()));},
      // big-endian, byte-interleaved 32-bit values
      words(n){need(n*4);const a=new Uint32Array(n);for(let i=0;i<n;i++)a[i]=((b[p+i]<<24)|(b[p+n+i]<<16)|(b[p+2*n+i]<<8)|b[p+3*n+i])>>>0;p+=n*4;return a;},
      refs(n){const a=this.words(n);const out=new Array(n);let sum=0;for(let i=0;i<n;i++){sum=(sum+((a[i]>>>1)^-(a[i]&1)))|0;out[i]=sum;}return out;}
    };
  }
  async function binary(data,libs){
    const r=reader(data);r.bytes(14);r.bytes(2);r.u32();r.u32();r.bytes(8);
    const classes=new Map(),items=new Map(),shared=[];let unzstd=null,total=0,ended=false;
    while(!ended&&r.left()){
      const name=String.fromCharCode(...r.bytes(4)),packed=r.u32(),size=r.u32();r.u32();
      if((total+=size)>LIMIT)fail('This file is too large to convert here.');
      let body;
      if(!packed)body=r.bytes(size);
      else{const src=r.bytes(packed);
        if(src[0]===0x28&&src[1]===0xB5&&src[2]===0x2F&&src[3]===0xFD){unzstd=unzstd||await libs.zstd();try{body=unzstd(src);}catch(e){fail('This file has a damaged compressed section.');}}
        else body=lz4(src,size);}
      const c=reader(body);
      if(name==='END\0'){ended=true;}
      else if(name==='INST'){
        const id=c.u32(),cls=c.str();c.u8();const n=c.u32();
        if(n>MAX||items.size+n>MAX)fail('This file has too many objects to convert here.');
        const list=c.refs(n).map(ref=>{const it={cls,name:cls,source:null,parent:-1};items.set(ref,it);return it;});classes.set(id,list);
      }else if(name==='SSTR'){c.u32();const n=c.u32();for(let i=0;i<n;i++){c.bytes(16);shared.push(c.str());}}
      else if(name==='PROP'){
        const list=classes.get(c.u32()),prop=c.str();
        if(!list||(prop!=='Name'&&prop!=='Source'))continue;
        const type=c.u8(),key=prop==='Name'?'name':'source';
        if(type===0x01)for(const it of list)it[key]=c.str();
        else if(type===0x1C)c.words(list.length).forEach((x,i)=>{list[i][key]=shared[x]??null;});
      }else if(name==='PRNT'){
        c.u8();const n=c.u32();if(n>MAX)fail('This file has too many objects to convert here.');
        const kids=c.refs(n),parents=c.refs(n);
        kids.forEach((k,i)=>{const it=items.get(k);if(it){it.parent=parents[i];it.order=i;}});
      }
    }
    if(!ended)fail('This file is cut off or damaged.');
    const roots=[];for(const it of items.values()){it.kids=[];}
    for(const it of [...items.values()].sort((a,b)=>a.order-b.order)){const p=items.get(it.parent);(p?p.kids:roots).push(it);}
    return roots;
  }
  function xml(text){
    const d=new DOMParser().parseFromString(text,'application/xml');
    if(d.getElementsByTagName('parsererror').length)fail('This file is not valid XML. It may be damaged or cut off.');
    const root=d.documentElement;if(root.localName!=='roblox')fail('This is not a Roblox file.');
    const shared=new Map();
    for(const g of root.children)if(g.localName==='SharedStrings')for(const s of g.children)shared.set(s.getAttribute('md5'),utf8.decode(Uint8Array.from(atob(s.textContent.replace(/\s+/g,'')),c=>c.charCodeAt(0))));
    const roots=[];let count=0;const stack=[[root,roots,0]];
    while(stack.length){
      const [el,into,depth]=stack.pop();
      for(const e of el.children){
        if(e.localName!=='Item')continue;
        if(++count>MAX||depth>500)fail('This file has too many objects to convert here.');
        const it={cls:e.getAttribute('class')||'Instance',name:'',source:null,kids:[]};it.name=it.cls;
        for(const props of e.children)if(props.localName==='Properties')for(const p of props.children){
          const n=p.getAttribute('name');
          if(n==='Name')it.name=p.textContent;
          else if(n==='Source')it.source=p.localName==='SharedString'?shared.get(p.textContent.trim())??null:p.textContent;
        }
        into.push(it);stack.push([e,it.kids,depth+1]);
      }
    }
    return roots;
  }
  const safe=s=>String(s).replace(/[\\/:*?"<>|\x00-\x1f]/g,'_').replace(/^[. ]+|[. ]+$/g,'_').slice(0,80)||'_';
  const SUFFIX={Script:'.server.lua',LocalScript:'.client.lua',ModuleScript:'.lua'};
  window.ConvertRoblox=async function(file,target,libs){
    if(file.size>64*1024*1024)fail('This file is too large to convert here.');
    const data=new Uint8Array(await file.arrayBuffer());
    const head=String.fromCharCode(...data.subarray(0,8));
    let roots;
    if(head==='<roblox!')roots=await binary(data,libs);
    else if(head.startsWith('<roblox')||head.startsWith('<?xml'))roots=xml(utf8.decode(data).replace(/^\uFEFF/,''));
    else fail('This is not a Roblox model or place file.');
    if(!roots.length)fail('This file holds no objects.');
    const rows=[];const used=new Set();const scripts=[];let chars=0;
    const stack=roots.slice().reverse().map(it=>[it,'','',0]);
    while(stack.length){
      const [it,path,dir,depth]=stack.pop();
      if(depth>500)fail('This file is nested too deeply.');
      const full=path?path+'.'+it.name:it.name;
      if((chars+=full.length)>5e7)fail('This file is too large to convert here.');
      const lines=it.source===null?'':it.source===''?0:it.source.replace(/\n$/,'').split('\n').length;
      rows.push([full,it.cls,it.name,lines]);
      let folder=dir+safe(it.name);for(let i=2;used.has(folder.toLowerCase());i++)folder=dir+safe(it.name)+' '+i;used.add(folder.toLowerCase());
      if(it.source!==null&&SUFFIX[it.cls])scripts.push([folder+SUFFIX[it.cls],it.source]);
      for(let i=it.kids.length-1;i>=0;i--)stack.push([it.kids[i],full,folder+'/',depth+1]);
    }
    if(target==='csv'){const cell=v=>{v=String(v);return /[",\r\n]/.test(v)?'"'+v.replace(/"/g,'""')+'"':v;};return new Blob(['path,class,name,script_lines\n'+rows.map(r=>r.map(cell).join(',')+'\n').join('')],{type:'text/csv'});}
    if(!scripts.length)fail('This file has no scripts. Choose CSV to list what is inside.');
    const zip=new window.JSZip();for(const [n,s] of scripts)zip.file(n,s,{createFolders:false});
    return zip.generateAsync({type:'blob',compression:'DEFLATE'});
  };
})();
