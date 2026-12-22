(function(){
  'use strict';
  const pngWidth=1024,pngHeight=128,maxBytes=1024*1024,EPS=1e-10;
  const decimal=/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i;
  const blend=['linear','curved','sinusoidal','spherical-increasing','spherical-decreasing','step'];
  const endpoint=['fixed','foreground','foreground-transparent','background','background-transparent'];
  const coloring=['rgb','hsv-counterclockwise','hsv-clockwise'];
  const mix=(a,b,u)=>a+(b-a)*u;
  function parse(b){
    let text;try{text=new TextDecoder('utf-8',{fatal:true}).decode(b);}catch{throw Error('GIMP GGR must be valid UTF-8 gradient text.');}
    const rows=text.trimEnd().split(/\r\n|\n|\r/);
    if(rows.shift()!=='GIMP Gradient')throw Error('Expected a GIMP GGR gradient file.');
    const name=rows[0]?.startsWith('Name: ')?rows.shift().slice(6):null;
    const count=rows.shift()?.trim()||'';
    if(!/^\d{1,4}$/.test(count)||Number(count)<1||Number(count)>4096||Number(count)!==rows.length)throw Error('Invalid GGR segment count (limit 4,096).');
    const segments=[];
    for(const line of rows){
      const fields=line.trim().split(/\s+/),where='GGR segment '+(segments.length+1);
      if(![13,15].includes(fields.length)||fields.slice(0,11).some(x=>!decimal.test(x)))throw Error('Invalid field count or value in '+where+'.');
      const values=fields.slice(0,11).map(Number),[left,middle,right]=values;
      if(values.some(v=>!(v>=0&&v<=1))||left>middle||middle>right)throw Error('Invalid coordinates or color in '+where+'.');
      if(left!==(segments.at(-1)?.right??0))throw Error('GGR gradient segments must be consecutive and start at 0.');
      const ints=fields.slice(11);if(ints.some(x=>!/^\d$/.test(x)))throw Error('Invalid GGR mode in '+where+'.');
      const [mode,colors,sourceLeft=0,sourceRight=0]=ints.map(Number);
      if(!blend[mode]||!coloring[colors]||!endpoint[sourceLeft]||!endpoint[sourceRight])throw Error('Unsupported GGR mode in '+where+'.');
      segments.push({left,middle,right,leftRGBA:values.slice(3,7),rightRGBA:values.slice(7,11),blend:blend[mode],coloring:coloring[colors],leftType:endpoint[sourceLeft],rightType:endpoint[sourceRight]});
    }
    if(segments.at(-1).right!==1)throw Error('GGR gradient segments must end at 1.');
    return {format:'gimp-ggr',name,segments};
  }
  function weight(segment,x){
    const w=segment.right-segment.left,m=w<EPS?.5:(segment.middle-segment.left)/w,t=w<EPS?.5:(x-segment.left)/w;
    if(segment.blend==='step')return t>=m?1:0;
    if(segment.blend==='curved')return m<EPS?1:1-m<EPS?0:t**(Math.log(.5)/Math.log(m));
    const u=t<=m?(m<EPS?0:t/(2*m)):(1-m<EPS?1:.5+(t-m)/(2*(1-m)));
    if(segment.blend==='sinusoidal')return (1-Math.cos(Math.PI*u))/2;
    if(segment.blend==='spherical-increasing')return Math.sqrt(Math.max(0,u*(2-u)));
    if(segment.blend==='spherical-decreasing')return 1-Math.sqrt(Math.max(0,(1-u)*(1+u)));
    return u;
  }
  function hsv([r,g,b]){
    const max=Math.max(r,g,b),min=Math.min(r,g,b),d=max-min;
    if(!d)return [0,0,max];
    const hue=(r===max?(g-b)/d:g===max?2+(b-r)/d:4+(r-g)/d)/6;
    return [(hue+1)%1,d/max,max];
  }
  function rgb(h,s,v){
    const i=Math.floor(h*6),f=h*6-i,p=v*(1-s),q=v*(1-s*f),t=v*(1-s*(1-f));
    return [[v,t,p],[q,v,p],[p,v,t],[p,q,v],[t,p,v],[v,p,q]][i%6];
  }
  function paint({segments}){
    if(segments.some(s=>s.leftType!=='fixed'||s.rightType!=='fixed'))throw Error('PNG needs fixed endpoint colors. Use JSON to keep GIMP foreground or background references.');
    const canvas=document.createElement('canvas');canvas.width=pngWidth;canvas.height=pngHeight;
    const c=canvas.getContext('2d'),image=c.createImageData(pngWidth,pngHeight),data=image.data;
    let k=0,s=segments[k],lh=hsv(s.leftRGBA),rh=hsv(s.rightRGBA);
    for(let i=0;i<pngWidth;i++){
      const x=i/(pngWidth-1);
      while(k<segments.length-1&&x>=s.right){s=segments[++k];lh=hsv(s.leftRGBA);rh=hsv(s.rightRGBA);}
      const u=weight(s,x),a=s.leftRGBA,b=s.rightRGBA;
      const d=s.coloring==='hsv-clockwise'?-1:1;
      const turn=((d*(rh[0]-lh[0])+1)%1)||1;
      const color=s.coloring==='rgb'?a.slice(0,3).map((v,j)=>mix(v,b[j],u)):rgb((lh[0]+d*u*turn+1)%1,mix(lh[1],rh[1],u),mix(lh[2],rh[2],u));
      const alpha=mix(a[3],b[3],u), at=4*i;
      [data[at],data[at+1],data[at+2],data[at+3]]=[...color,alpha].map(v=>Math.round(255*Math.max(0,Math.min(1,v))));
    }
    for(let y=1;y<pngHeight;y++)data.copyWithin(y*pngWidth*4,0,pngWidth*4);
    c.putImageData(image,0,0);
    return new Promise((ok,no)=>canvas.toBlob(b=>b?ok(b):no(Error('Could not save the gradient preview.')),'image/png'));
  }
  window.ConvertGimpGradient=async function(file,ext,target){
    if(file.size>maxBytes)throw Error('GIMP GGR gradients are limited to 1 MB.');
    const gradient=parse(await file.arrayBuffer());
    if(target==='json')return new Blob([JSON.stringify(gradient,null,2)+'\n'],{type:'application/json'});
    return paint(gradient);
  };
})();
