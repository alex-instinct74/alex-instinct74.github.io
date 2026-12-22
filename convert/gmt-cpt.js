(function(){
  'use strict';
  const maxBytes=1024*1024,maxRows=4096,width=1024,height=128;
  const gmtExtra=Object.freeze({darkyellow:0x808000,lightbrown:0xebbe55,darkbrown:0x783c1e,lightorange:0xffc080,lightred:0xff8080,lightmagenta:0xff80ff});
  const real=/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i;
  function numeric(s){return real.test(s)&&Number.isFinite(Number(s));}
  function n(s,label){if(!numeric(s))throw Error('Invalid number in '+label+'.');return Number(s);}
  function color(parts,model,label){
    if(parts.length===1&&parts[0]==='-')return null;
    const source=parts.join(' ');let tokens=parts.slice(),alpha=1;
    const trans=tokens[tokens.length-1].match(/^(.*?)@([+-]?(?:\d+(?:\.\d*)?|\.\d+))$/);
    if(trans){const percent=n(trans[2],label);if(percent<0||percent>100)throw Error('Invalid transparency in '+label+'.');alpha=1-percent/100;tokens[tokens.length-1]=trans[1];}
    let values, space=model;
    const unit=(v,cap)=>v>=0&&v<=cap;
    if(tokens.length===1&&/^#[0-9a-fA-F]{6}$/.test(tokens[0])){
      if(model!=='RGB'&&model!=='GRAY')throw Error('Hexadecimal colors require RGB in '+label+'.');
      values=[1,3,5].map(i=>parseInt(tokens[0].slice(i,i+2),16));space='RGB';
    }else if(tokens.length===1&&[gmtExtra,window.X11Colors].some(table=>Object.hasOwn(table,tokens[0].toLowerCase()))){
      const name=tokens[0].toLowerCase(),rgb=Object.hasOwn(gmtExtra,name)?gmtExtra[name]:window.X11Colors[name];
      values=[rgb>>>16,(rgb>>>8)&255,rgb&255];space='RGB';
    }else if(tokens.length===1&&numeric(tokens[0])){
      if(model!=='RGB'&&model!=='GRAY')throw Error('A grayscale color requires RGB or GRAY in '+label+'.');
      values=[n(tokens[0],label)];space='GRAY';
    }else{
      if(tokens.length===1)tokens=tokens[0].includes('/')?tokens[0].split('/'):model==='HSV'?tokens[0].split('-'):tokens;
      const count=model==='CMYK'?4:model==='GRAY'?1:3;
      if(tokens.length!==count||tokens.some(x=>!numeric(x)))throw Error('Unsupported color in '+label+'. Use a GMT color name, numeric components, hex RGB or a grayscale value.');
      values=tokens.map(Number);
    }
    const limits=space==='HSV'?[360,1,1]:space==='CMYK'?[100,100,100,100]:values.map(()=>255);
    if(!values.every((v,i)=>unit(v,limits[i])))throw Error('Color component out of range in '+label+'.');
    const rgb=space==='RGB'?values.slice():space==='GRAY'?Array(3).fill(values[0]):null;
    return {space,values,alpha,source,rgb};
  }
  function parse(buffer){
    let text;try{text=new TextDecoder('utf-8',{fatal:true}).decode(buffer);}catch{throw Error('GMT CPT must be UTF-8 text.');}
    const segments=[],categories=[],special={background:null,foreground:null,noData:null}, seenSpecial=new Set(), seenKeys=new Set(),comments=[];
    const specialKeys={B:'background',F:'foreground',N:'noData'};
    let model='RGB',colorModelDeclaration=null,didData=false,categoryType=null,cyclic=false,hinge=null,range=null,i=0;
    for(const row of text.split(/\r\n|\n|\r/)){
      i++;
      const s=row.trim(),label='CPT line '+i;
      if(!s)continue;
      if(s.startsWith('#')){
        const m=/^#\s*COLOR[_ ]MODEL\s*(?:=\s*)?(\+?\w+)\s*$/i.exec(s);
        if(m){
          const selected=m[1].replace(/^\+/,'').toUpperCase();
          if(didData||!['RGB','GRAY','HSV','CMYK'].includes(selected)||colorModelDeclaration!==null&&selected!==model)throw Error('Unsupported or misplaced color model in '+label+'.');
          model=selected;colorModelDeclaration=m[1];
        }else if(/^#\s*COLOR[_ ]MODEL\b/i.test(s))throw Error('Invalid color model in '+label+'.');
        if(/^#\s*CYCLIC\s*$/i.test(s))cyclic=true;
        const mark=/^#\s*(HARD_HINGE|SOFT_HINGE|HINGE)(?:\s*=\s*(\S+))?$/i.exec(s);
        if(mark)hinge={type:mark[1].toUpperCase(),value:mark[2]==null?null:n(mark[2],label)};
        const lim=/^#\s*RANGE\s*=\s*(\S+)\s*\/\s*(\S+)\s*$/i.exec(s);
        if(lim)range=[n(lim[1],label),n(lim[2],label)];
        if(comments.length<250)comments.push(s.slice(1).trim());continue;
      }
      didData=true;
      const semi=s.indexOf(';'),annotation=semi<0?null:s.slice(semi+1).trim(), fields=(semi<0?s:s.slice(0,semi)).trim().split(/\s+/);
      if(Object.hasOwn(specialKeys,fields[0])){
        const kind=specialKeys[fields[0]];if(fields.length<2||seenSpecial.has(kind))throw Error('Duplicate or invalid special color in '+label+'.');
        special[kind]=color(fields.slice(1),model,label);seenSpecial.add(kind);continue;
      }
      if(segments.length+categories.length>=maxRows)throw Error('GMT CPT is limited to 4,096 data rows.');
      if(fields.length===2){
        if(segments.length)throw Error('Do not mix CPT intervals and categories.');
        const rawKey=fields[0].replace(/^\\/,''), key=numeric(rawKey)?Number(rawKey):rawKey,keyType=typeof key;
        if(!rawKey||categoryType&&keyType!==categoryType||seenKeys.has(key)||keyType==='number'&&categories.length&&key<=categories.at(-1).key)throw Error('Invalid or out-of-order category key in '+label+'.');
        const swatch=color(fields.slice(1),model,label);
        categories.push({key,label:annotation,color:swatch});seenKeys.add(key);categoryType=keyType;continue;
      }
      if(categories.length)throw Error('Do not mix CPT intervals and categories.');
      const mark=/^[LUB]$/.test(fields.at(-1))?fields.pop():null, half=fields.length/2;
      if(![4,8,10].includes(fields.length))throw Error('Unexpected field count in '+label+'.');
      const start=n(fields[0],label),end=n(fields[half],label);
      if(!(end>start)||!Number.isFinite(end-start))throw Error('Invalid interval in '+label+'.');
      if(segments.length){
        const last=segments.at(-1).end;
        if(last!==start)throw Error('CPT intervals must be consecutive in '+label+'.');
      }
      const low=color(fields.slice(1,half),model,label),high=color(fields.slice(half+1),model,label);
      if(Boolean(low)!==Boolean(high))throw Error('A skipped CPT interval must have two skipped colors in '+label+'.');
      segments.push({start,end,low,high,annotation:mark,label:annotation});
    }
    if(!segments.length&&!categories.length)throw Error('No GMT CPT color intervals or categories found.');
    if(segments.length&&!Number.isFinite(segments.at(-1).end-segments[0].start))throw Error('Invalid overall range in this GMT CPT.');
    return {format:'gmt-cpt',model,colorModelDeclaration,kind:categories.length?'categorical':'intervals',range,hinge,cyclic,special,definedSpecial:Array.from(seenSpecial),segments,categories,comments};
  }
  function png(parsed){
    if(parsed.model!=='RGB'&&parsed.model!=='GRAY')throw Error('PNG previews are available for RGB and grayscale CPT files. JSON keeps the saved HSV or CMYK values.');
    const {categories,segments}=parsed, categorical=categories.length>0, w=categorical?Math.max(width,categories.length):width;
    const c=document.createElement('canvas');c.width=w;c.height=height;
    const ctx=c.getContext('2d'),image=ctx.createImageData(w,height), data=image.data;
    const low=segments[0]?.start??0,high=segments.at(-1)?.end??1;
    let k=0;
    for(let i=0;i<w;i++){
      let color;
      if(categorical){const group=categories[Math.min(categories.length-1,Math.floor(i*categories.length/w))];if(group.color)color=[...group.color.rgb,255*group.color.alpha];}
      else{
        const z=i===w-1?high:low+(high-low)*i/(w-1);
        while(k<segments.length-1&&z>=segments[k].end)k++;
        const s=segments[k];if(s.low){const a=[...s.low.rgb,255*s.low.alpha],b=[...s.high.rgb,255*s.high.alpha],u=(z-s.start)/(s.end-s.start);color=a.map((v,j)=>v+(b[j]-v)*u);}
      }
      if(color)data.set(color.map(x=>Math.round(x)),4*i);
    }
    for(let y=1;y<height;y++)data.copyWithin(y*w*4,0,w*4);
    ctx.putImageData(image,0,0);
    return new Promise((ok,no)=>c.toBlob(blob=>blob?ok(blob):no(Error('Could not save the GMT palette preview.')),'image/png'));
  }
  window.ConvertGMTColorTable=async function(file,ext,target){
    if(file.size>maxBytes)throw Error('GMT CPT color tables are limited to 1 MB.');
    const result=parse(await file.arrayBuffer());
    return target==='json'?new Blob([JSON.stringify(result,null,2)+'\n'],{type:'application/json'}):png(result);
  };
})();
