// Game records in Smart Game Format (.sgf), read on this device
(function(){
  const LIMIT=10*1024*1024;
  const bad=m=>{throw Error(m||'This is not a readable SGF game record.');};
  const cell=v=>{v=String(v??'');if(/^[=+\-@\t\r]/.test(v)&&!/^-?\d+(\.\d+)?$/.test(v))v="'"+v;return /[",\r\n]/.test(v)?'"'+v.replace(/"/g,'""')+'"':v;};
  // returns a list of game trees; each node is a Map and only the first variation is followed
  function parse(s){
    const games=[];let i=s.indexOf('('),count=0;
    if(i<0)bad();
    while(i>=0&&i<s.length){
      const nodes=[];let depth=0,skip=0,variations=0,node=null,main=[true];
      for(;i<s.length;){
        const c=s[i];
        if(c==='('){if(depth){const first=main[depth];main[depth]=false;if(!first||skip){if(!skip){skip=depth+1;variations++;}}}depth++;main[depth]=true;i++;node=null;}
        else if(c===')'){if(skip===depth)skip=0;depth--;i++;if(!depth)break;node=null;}
        else if(c===';'){node=new Map();if(!skip)nodes.push(node);if(++count>100000)bad('This record is too large to read here.');i++;}
        else if(/[A-Za-z]/.test(c)){
          const m=/[A-Za-z]+/y;m.lastIndex=i;const name=m.exec(s)[0].replace(/[a-z]/g,'');i=m.lastIndex;
          const values=[];
          for(;;){
            while(/\s/.test(s[i]||''))i++;
            if(s[i]!=='[')break;
            let v='';for(i++;;i++){
              if(i>=s.length)bad('This SGF file is cut off.');
              if(s[i]===']')break;
              if(s[i]==='\\'){i++;if(s[i]==='\r'||s[i]==='\n'){if(s[i]==='\r'&&s[i+1]==='\n')i++;continue;}}
              v+=s[i]||'';
            }
            i++;values.push(v);
          }
          if(!node||!name||!values.length)bad();
          node.set(name,(node.get(name)||[]).concat(values));
        }else if(/\s/.test(c))i++;
        else bad();
      }
      if(depth)bad('This SGF file is cut off.');
      if(!nodes.length)bad();
      games.push({nodes,variations});
      i=s.indexOf('(',i);
    }
    return games;
  }
  async function decode(file){
    if(file.size>LIMIT)bad('This file is too large to read here.');
    const b=new Uint8Array(await file.arrayBuffer());
    if(b.includes(0))bad();
    const name=new TextDecoder('latin1').decode(b.subarray(0,2000)).match(/CA\[\s*([\w.:-]+)\s*\]/)?.[1];
    if(name){try{return new TextDecoder(name).decode(b);}catch(e){}}
    try{return new TextDecoder('utf-8',{fatal:true}).decode(b);}catch(e){return new TextDecoder('windows-1252').decode(b);}
  }
  const LETTERS='ABCDEFGHJKLMNOPQRSTUVWXYZ';
  window.ConvertSgf=async function(file,target){
    const games=parse((await decode(file)).replace(/^\uFEFF/,'')).map(g=>{
      const root=g.nodes[0],go=(root.get('GM')?.[0]??'1').trim()==='1';
      const [w,h=w]=(root.get('SZ')?.[0]??(go?'19':'')).split(':').map(Number);
      const point=v=>{
        if(!go)return '';
        if(v===''||(v==='tt'&&w<=19&&h<=19))return 'pass';
        const x=v.charCodeAt(0)-97,y=v.charCodeAt(1)-97;
        return v.length===2&&x>=0&&y>=0&&x<w&&y<h&&w<=25?LETTERS[x]+(h-y):'';
      };
      const moves=[];
      for(const n of g.nodes){
        for(const color of ['B','W'])if(n.has(color))moves.push({number:moves.length+1,color,move:n.get(color)[0],point:point(n.get(color)[0]),comment:n.get('C')?.[0]??''});
      }
      const properties=Object.fromEntries([...root].filter(([k])=>k!=='B'&&k!=='W').map(([k,v])=>[k,v.length>1?v:v[0]]));
      return {properties,moves,sideVariationsLeftOut:g.variations};
    });
    if(target==='json')return new Blob([JSON.stringify({games},null,1)],{type:'application/json'});
    if(!games.some(g=>g.moves.length))bad('This record has no moves to list. Choose JSON to keep its setup details.');
    const cols=['game','black','white','result','date','number','color','move','point','comment'];
    const rows=games.flatMap((g,i)=>g.moves.map(m=>[i+1,g.properties.PB,g.properties.PW,g.properties.RE,g.properties.DT,m.number,m.color,m.move,m.point,m.comment]));
    return new Blob([[cols,...rows].map(r=>r.map(cell).join(',')).join('\r\n')+'\r\n'],{type:'text/csv'});
  };
})();
