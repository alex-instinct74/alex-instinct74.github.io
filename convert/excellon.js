// Excellon PCB drill files (.drl .xln) to CSV or SVG, on device
(function(){
  const fail=m=>{throw Error(m);};
  function parse(text){
    if(text.indexOf('\u0000')>=0)fail('This is not a text drill file (binary files can share this extension).');
    if(/%(FSLA|MOMM|MOIN|ADD)/.test(text))fail('This is a Gerber layer, not an Excellon drill file.');
    let unit='',zeros='',fmt=null,x=0,y=0,tool=null,routing=false,down=false,done=false;
    const tools=new Map(),out=[],pending=[];
    const lines=text.split(/\r\n?|\n/);
    for(let n=0;n<lines.length&&!done;n++){
      let l=lines[n].trim();const at=()=>'Line '+(n+1)+': ';
      const f=/^;\s*FILE_FORMAT\s*=\s*(\d):(\d)/i.exec(l);if(f){fmt=[Number(f[1]),Number(f[2])];continue;}
      l=l.replace(/;.*$/,'').replace(/\s+/g,'').toUpperCase();
      if(!l||l==='%'||/^(M48|M95|FMAT,\d|ICI,.*|ATC,.*|VER,\d+|DETECT,.*|M47.*|G90|G05|G81|M16|M17)$/.test(l)){if(l==='M16'||l==='M17')down=false;if(l==='G05'||l==='G81'){routing=false;down=false;}continue;}
      if(/^(M30|M00)/.test(l)){done=true;continue;}
      const u=/^(METRIC|INCH|M71|M72)(?=,|$)(.*)$/.exec(l);
      if(u){unit=u[1]==='METRIC'||u[1]==='M71'?'mm':'in';for(const p of u[2].split(',')){if(p==='LZ'||p==='TZ')zeros=p;else{const q=/^(0+)\.(0+)$/.exec(p);if(q)fmt=[q[1].length,q[2].length];}}continue;}
      if(l==='G91'||l==='ICI')fail('This drill file uses incremental coordinates, which are not supported.');
      const t=/^T(\d+)((?:[CFSBHZ][+-]?[\d.]+)*)$/.exec(l);
      if(t){const id=Number(t[1]),c=/C([\d.]+)/.exec(t[2]);if(c){const d=Number(c[1]);if(!(d>0))fail(at()+'a tool has a bad diameter.');tools.set(id,d);}tool=id||null;continue;}
      if(l==='M15'){down=true;continue;}
      const m=/^(G00|G01|G02|G03)?((?:R\d+)?)((?:[XY][+-]?[\d.]+)*)(?:G85((?:[XY][+-]?[\d.]+)*))?$/.exec(l);
      if(!m||(!m[1]&&!m[2]&&!m[3]&&!m[4]))fail(at()+'this command is not supported ('+l.slice(0,20)+').');
      if(!unit)fail('This drill file does not say whether it uses millimeters or inches, so positions cannot be read safely.');
      const value=s=>{
        const neg=s[0]==='-';const d=s.replace(/^[+-]/,'');
        if(d.includes('.')){const v=Number(d);if(!Number.isFinite(v))fail(at()+'bad number.');return neg?-v:v;}
        const [a,b]=fmt||(unit==='mm'?[3,3]:[2,4]);
        let digits=d;
        if(d.length>a+b)fail(at()+'a coordinate is longer than the number format of this file.');
        if(zeros==='LZ')digits=d.padEnd(a+b,'0');
        else if(zeros!=='TZ'&&d.length!==a+b&&Number(d)!==0)fail('This drill file has numbers without decimal points and does not say which zeros were left off, so positions cannot be read safely. Export it again with decimal coordinates.');
        const v=Number(digits)/10**b;return neg?-v:v;
      };
      const coords=(s,from)=>{const p={x:from.x,y:from.y};for(const c of s.matchAll(/([XY])([+-]?[\d.]+)/g))p[c[1].toLowerCase()]=value(c[2]);return p;};
      const emit=(a,b)=>{if(tool===null||!tools.has(tool))fail(at()+'no tool size is defined for this hole.');if(out.length>=5e5)fail('This drill file has too many holes to convert here.');out.push({tool,d:tools.get(tool),x:a.x,y:a.y,x2:b?b.x:null,y2:b?b.y:null});};
      if(m[1]==='G02'||m[1]==='G03')fail('This drill file has curved routed slots, which are not supported.');
      if(m[2]){ // repeat: R<count> then the step between holes
        const count=Number(m[2].slice(1));let dx=0,dy=0;for(const c of m[3].matchAll(/([XY])([+-]?[\d.]+)/g))c[1]==='X'?dx=value(c[2]):dy=value(c[2]);
        if(!out.length||count>1e5)fail(at()+'bad repeat command.');
        for(let k=0;k<count;k++){x+=dx;y+=dy;emit({x,y});}
        continue;
      }
      const p=coords(m[3],{x,y});
      if(m[4]!==undefined){const q=coords(m[4],p);emit(p,q);x=q.x;y=q.y;continue;}
      if(m[1]==='G00'){routing=true;down=false;x=p.x;y=p.y;continue;}
      if(m[1]==='G01'){if(!routing)fail(at()+'a routed move appears outside routing mode.');if(down)emit({x,y},p);x=p.x;y=p.y;continue;}
      if(routing)fail(at()+'a drill position appears inside a routed path.');
      x=p.x;y=p.y;emit(p);
    }
    if(!out.length)fail('No holes were found. This may not be an Excellon drill file.');
    return {unit,holes:out};
  }
  const num=v=>String(Math.round(v*1e6)/1e6);
  function svg(doc){
    const k=doc.unit==='in'?25.4:1;
    const h=doc.holes.map(o=>({d:o.d*k,x:o.x*k,y:o.y*k,x2:o.x2===null?null:o.x2*k,y2:o.y2===null?null:o.y2*k}));
    let a=Infinity,b=Infinity,c=-Infinity,d=-Infinity;
    for(const o of h)for(const [x,y] of o.x2===null?[[o.x,o.y]]:[[o.x,o.y],[o.x2,o.y2]]){a=Math.min(a,x-o.d/2);b=Math.min(b,y-o.d/2);c=Math.max(c,x+o.d/2);d=Math.max(d,y+o.d/2);}
    const pad=2,w=c-a+2*pad,ht=d-b+2*pad,X=x=>num(x-a+pad),Y=y=>num(d-y+pad);
    const parts=['<svg xmlns="http://www.w3.org/2000/svg" width="'+num(w)+'mm" height="'+num(ht)+'mm" viewBox="0 0 '+num(w)+' '+num(ht)+'">\n<rect width="100%" height="100%" fill="#fff"/>\n<g fill="#111" stroke="#111" stroke-linecap="round">\n'];
    for(const o of h)parts.push(o.x2===null?'<circle stroke="none" cx="'+X(o.x)+'" cy="'+Y(o.y)+'" r="'+num(o.d/2)+'"/>\n':'<line x1="'+X(o.x)+'" y1="'+Y(o.y)+'" x2="'+X(o.x2)+'" y2="'+Y(o.y2)+'" stroke-width="'+num(o.d)+'"/>\n');
    parts.push('</g>\n</svg>\n');
    return new Blob(parts,{type:'image/svg+xml'});
  }
  window.ConvertExcellon=async function(file,target){
    if(file.size>20*1024*1024)fail('This file is too large to convert here.');
    const doc=parse(await file.text());
    if(target==='svg')return svg(doc);
    return new Blob(['type,tool,diameter,x,y,end_x,end_y,units\n'+doc.holes.map(o=>[o.x2===null?'hole':'slot',o.tool,num(o.d),num(o.x),num(o.y),o.x2===null?'':num(o.x2),o.x2===null?'':num(o.y2),doc.unit].join(',')+'\n').join('')],{type:'text/csv'});
  };
})();
