// SPSS portable files (.por) to CSV or JSON, read on this device
(function(){
  const LIMIT=50*1024*1024,CELLS=3e6;
  const bad=m=>{throw Error(m||'This SPSS portable file is damaged or cut off.');};
  const cell=v=>{v=String(v??'');if(/^[=+\-@\t\r]/.test(v)&&!/^-?(\d+(\.\d+)?([eE][+-]?\d+)?|Infinity)$/.test(v))v="'"+v;return /[",\r\n]/.test(v)?'"'+v.replace(/"/g,'""')+'"':v;};
  const DIGITS='0123456789ABCDEFGHIJKLMNOPQRST';
  const DATE=new Set([20,23,24,28,29,30,38,39]),DATETIME=new Set([22]);
  const FORMATS={1:'A',5:'F',3:'COMMA',4:'DOLLAR',17:'E',31:'PCT',20:'DATE',21:'TIME',22:'DATETIME',23:'ADATE',24:'JDATE',25:'DTIME',26:'WKDAY',27:'MONTH',28:'MOYR',29:'QYR',30:'WKYR',32:'DOT',38:'EDATE',39:'SDATE'};
  function parse(u8){
    // the file is a stream of 80-column lines; writers may drop trailing blanks
    const lines=[];for(let i=0,s=0;i<=u8.length;i++)if(i===u8.length||u8[i]===10){let e=i;if(e>s&&u8[e-1]===13)e--;if(i<u8.length||e>s)lines.push([s,e]);s=i+1;}
    const data=new Uint8Array(lines.reduce((n,[s,e])=>n+Math.max(80,e-s),0));let at=0;
    for(const [s,e] of lines){data.set(u8.subarray(s,e),at);data.fill(32,at+e-s,at+Math.max(80,e-s));at+=Math.max(80,e-s);}
    const ascii=(o,n)=>String.fromCharCode(...data.subarray(o,o+n));
    if(data.length<470||ascii(456,8)!=='SPSSPORT')bad('This is not an SPSS portable (.por) file.');
    if(ascii(200+64,36)!==DIGITS.slice(0,10)+'ABCDEFGHIJKLMNOPQRSTUVWXYZ')bad('This portable file uses a character set this page does not read.');
    let p=464;
    const utf=new TextDecoder('utf-8',{fatal:true}),latin=new TextDecoder('windows-1252');
    const next=()=>{if(p>=data.length)bad();return String.fromCharCode(data[p++]);};
    // numbers are written in base 30 and end with a slash; "*." marks system-missing
    function number(){
      let c=next();while(c===' ')c=next();
      if(c==='*'){next();return null;}
      let sign=1;if(c==='-'){sign=-1;c=next();}
      let value=0,scale=0,seen=false,point=false;
      for(;DIGITS.includes(c)||(c==='.'&&!point);c=next()){if(c==='.'){point=true;continue;}value=value*30+DIGITS.indexOf(c);seen=true;if(point)scale--;}
      if(!seen)bad();
      if(c==='+'||c==='-'){const s=c==='-'?-1:1;let e=0;for(c=next();DIGITS.includes(c);c=next())e=e*30+DIGITS.indexOf(c);scale+=s*e;}
      if(c!=='/')bad();
      return sign*(scale<0?value/Math.pow(30,-scale):value*Math.pow(30,scale));
    }
    const int=()=>{const n=number();if(!Number.isInteger(n)||n<0||n>1e7)bad();return n;};
    const string=()=>{const n=int();if(p+n>data.length)bad();const b=data.subarray(p,p+n);p+=n;try{return utf.decode(b);}catch{return latin.decode(b);}};
    next();const created=string()+string();
    const vars=[],byName=new Map();let product='',author='',weight='',documents=[],declared=null,rows=null;
    while(rows===null){
      const tag=next();
      if(tag==='1')product=string();
      else if(tag==='2')author=string();
      else if(tag==='3')string();
      else if(tag==='4')declared=int();
      else if(tag==='5')int();
      else if(tag==='6')weight=string();
      else if(tag==='7'){const width=int(),name=string(),f=[int(),int(),int()];int();int();int();const v={name,width,format:f,label:'',missing:[],valueLabels:[]};vars.push(v);byName.set(name,v);}
      else if(tag==='8'||tag==='9'||tag==='A'||tag==='B'){const v=vars[vars.length-1];if(!v)bad();const one=()=>v.width?string():number();
        v.missing.push(tag==='8'?{value:one()}:tag==='9'?{to:one()}:tag==='A'?{from:one()}:{from:one(),to:one()});}
      else if(tag==='C'){const v=vars[vars.length-1];if(!v)bad();v.label=string();}
      else if(tag==='D'){const n=int(),targets=[];for(let i=0;i<n;i++){const v=byName.get(string());if(!v)bad();targets.push(v);}
        const m=int(),text=!!targets[0]?.width,pairs=[];for(let i=0;i<m;i++){const value=text?string():number();pairs.push({value,label:string()});}
        for(const v of targets)v.valueLabels=pairs;}
      else if(tag==='E'){const n=int();for(let i=0;i<n;i++)documents.push(string());}
      else if(tag==='F'){
        if(!vars.length||(declared!==null&&declared!==vars.length))bad();
        rows=[];
        for(;;){
          while(data[p]===32&&p<data.length)p++;
          // "Z" pads out the last line and marks the end of the cases
          if(p>=data.length)bad();if(data[p]===90)break;
          if((rows.length+1)*vars.length>CELLS)bad('This file is too large to convert here.');
          rows.push(vars.map(v=>v.width?string():number()));
        }
      }else bad();
    }
    return {created,product,author,weight,documents,vars,rows};
  }
  // SPSS counts seconds from the start of the Gregorian calendar, 14 October 1582
  const EPOCH=Date.UTC(1582,9,14);
  // portable files write the date and time format codes 82 higher than system files do
  const code=t=>t>=102&&t<=121?t-82:t;
  function shown(v,x){
    if(typeof x!=='number'||v.width)return x;
    const type=code(v.format[0]),ms=EPOCH+x*1000;
    if((DATE.has(type)||DATETIME.has(type))&&ms>=-12219292800000&&ms<=253402300799999){const s=new Date(Math.round(ms)).toISOString();return DATE.has(type)?s.slice(0,10):s.slice(0,19).replace('T',' ');}
    return x;
  }
  window.ConvertPor=async function(file,target){
    if(file.size>LIMIT)bad('This file is too large to read here.');
    const d=parse(new Uint8Array(await file.arrayBuffer()));
    const values=d.rows.map(r=>r.map((x,i)=>shown(d.vars[i],x)));
    if(target==='csv')return new Blob([d.vars.map(v=>cell(v.name)).join(',')+'\r\n',...values.map(r=>r.map(cell).join(',')+'\r\n')],{type:'text/csv'});
    return new Blob([JSON.stringify({product:d.product,author:d.author,weightVariable:d.weight,documents:d.documents,
      variables:d.vars.map(v=>({name:v.name,label:v.label,type:v.width?'text':'number',format:(FORMATS[code(v.format[0])]||'type'+v.format[0])+v.format[1]+(v.format[2]?'.'+v.format[2]:''),missingValues:v.missing,valueLabels:v.valueLabels})),
      rows:values})],{type:'application/json'});
  };
})();
