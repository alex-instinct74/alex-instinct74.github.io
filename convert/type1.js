// PostScript Type 1 fonts (.pfb, .pfa) to OpenType (.otf)
(function(){
  const bad=m=>{throw Error(m||'This Type 1 font is damaged or uses something this converter cannot read.');};
  const latin=b=>new TextDecoder('latin1').decode(b);
  function decrypt(d,key,skip){
    const out=new Uint8Array(Math.max(0,d.length-skip));let r=key;
    for(let i=0;i<d.length;i++){const c=d[i];if(i>=skip)out[i-skip]=c^(r>>8);r=((c+r)*52845+22719)&0xffff;}
    return out;
  }
  // StandardEncoding, used by accented characters built from two glyphs and by fonts that name it
  const STD={};
  ('space exclam quotedbl numbersign dollar percent ampersand quoteright parenleft parenright asterisk plus comma hyphen period slash zero one two three four five six seven eight nine colon semicolon less equal greater question at A B C D E F G H I J K L M N O P Q R S T U V W X Y Z bracketleft backslash bracketright asciicircum underscore quoteleft a b c d e f g h i j k l m n o p q r s t u v w x y z braceleft bar braceright asciitilde').split(' ').forEach((n,i)=>STD[32+i]=n);
  '161 exclamdown 162 cent 163 sterling 164 fraction 165 yen 166 florin 167 section 168 currency 169 quotesingle 170 quotedblleft 171 guillemotleft 172 guilsinglleft 173 guilsinglright 174 fi 175 fl 177 endash 178 dagger 179 daggerdbl 180 periodcentered 182 paragraph 183 bullet 184 quotesinglbase 185 quotedblbase 186 quotedblright 187 guillemotright 188 ellipsis 189 perthousand 191 questiondown 193 grave 194 acute 195 circumflex 196 tilde 197 macron 198 breve 199 dotaccent 200 dieresis 202 ring 203 cedilla 205 hungarumlaut 206 ogonek 207 caron 208 emdash 225 AE 227 ordfeminine 232 Lslash 233 Oslash 234 OE 235 ordmasculine 241 ae 245 dotlessi 248 lslash 249 oslash 250 oe 251 germandbls'.replace(/(\d+) (\S+)/g,(m,c,n)=>{STD[c]=n;});
  // glyph name to Unicode
  const UNI={};
  Object.entries(STD).forEach(([c,n])=>{if(c<127)UNI[n]=+c;});
  UNI.quotesingle=39;UNI.grave=96;UNI.quoteright=0x2019;UNI.quoteleft=0x2018;
  'exclamdown cent sterling currency yen brokenbar section dieresis copyright ordfeminine guillemotleft logicalnot softhyphen registered macron degree plusminus twosuperior threesuperior acute mu paragraph periodcentered cedilla onesuperior ordmasculine guillemotright onequarter onehalf threequarters questiondown Agrave Aacute Acircumflex Atilde Adieresis Aring AE Ccedilla Egrave Eacute Ecircumflex Edieresis Igrave Iacute Icircumflex Idieresis Eth Ntilde Ograve Oacute Ocircumflex Otilde Odieresis multiply Oslash Ugrave Uacute Ucircumflex Udieresis Yacute Thorn germandbls agrave aacute acircumflex atilde adieresis aring ae ccedilla egrave eacute ecircumflex edieresis igrave iacute icircumflex idieresis eth ntilde ograve oacute ocircumflex otilde odieresis divide oslash ugrave uacute ucircumflex udieresis yacute thorn ydieresis'.split(' ').forEach((n,i)=>UNI[n]=161+i);
  Object.assign(UNI,{quotedblleft:0x201c,quotedblright:0x201d,quotesinglbase:0x201a,quotedblbase:0x201e,endash:0x2013,emdash:0x2014,bullet:0x2022,ellipsis:0x2026,dagger:0x2020,daggerdbl:0x2021,perthousand:0x2030,guilsinglleft:0x2039,guilsinglright:0x203a,fraction:0x2044,florin:0x192,fi:0xfb01,fl:0xfb02,OE:0x152,oe:0x153,Lslash:0x141,lslash:0x142,dotlessi:0x131,circumflex:0x2c6,tilde:0x2dc,breve:0x2d8,dotaccent:0x2d9,ring:0x2da,hungarumlaut:0x2dd,ogonek:0x2db,caron:0x2c7,Scaron:0x160,scaron:0x161,Zcaron:0x17d,zcaron:0x17e,Ydieresis:0x178,trademark:0x2122,Euro:0x20ac,minus:0x2212});
  function read(bytes){
    let clear,cipher;
    if(bytes[0]===0x80){
      const text=[],bin=[];let p=0;
      while(p+6<=bytes.length&&bytes[p]===0x80&&bytes[p+1]!==3){
        const type=bytes[p+1],n=(bytes[p+2]|bytes[p+3]<<8|bytes[p+4]<<16|bytes[p+5]<<24)>>>0,d=bytes.subarray(p+6,p+6+n);p+=6+n;
        if(type===2)bin.push(d);else if(!bin.length)text.push(d);
      }
      clear=latin(new Uint8Array(text.flatMap(d=>Array.from(d))));
      cipher=new Uint8Array(bin.reduce((a,d)=>a+d.length,0));let at=0;for(const d of bin){cipher.set(d,at);at+=d.length;}
    }else{
      const s=latin(bytes),i=s.indexOf('eexec');if(i<0)bad('This is not a PostScript Type 1 font.');
      clear=s.slice(0,i+5);let p=i+5;while(p<s.length&&/\s/.test(s[p]))p++;
      if(/^[0-9a-fA-F\s]{4}/.test(s.slice(p,p+4))){const hex=s.slice(p).replace(/\s+/g,'').match(/^[0-9a-fA-F]*/)[0];cipher=new Uint8Array(hex.length>>1);for(let k=0;k<cipher.length;k++)cipher[k]=parseInt(hex.substr(k*2,2),16);}
      else cipher=bytes.subarray(p);
    }
    if(!/FontType\s+1\b/.test(clear)&&!/%!(PS-AdobeFont|FontType1)/.test(clear))bad('This is not a PostScript Type 1 font.');
    if(!cipher||cipher.length<8)bad();
    const body=decrypt(cipher,55665,4),text=latin(body);
    const lenIV=+(/\/lenIV\s+(-?\d+)/.exec(text)?.[1]??4);
    const binary=(start,n)=>{const d=body.subarray(start,start+n);return lenIV<0?d:decrypt(d,4330,lenIV);};
    const subrs=[],glyphs=new Map();
    const ci=text.indexOf('/CharStrings');if(ci<0)bad();
    const si=text.indexOf('/Subrs');
    if(si>=0){
      const re=/\s*dup\s+(\d+)\s+(\d+)\s+(?:RD|-\|) /y;
      let at=text.indexOf('dup',si);
      while(at>=0&&at<ci){
        re.lastIndex=at;const m=re.exec(text);if(!m)break;
        const n=+m[2];subrs[+m[1]]=binary(re.lastIndex,n);
        const next=/\s*(?:NP|\||noaccess\s+put|put)?\s*/y;next.lastIndex=re.lastIndex+n;next.exec(text);at=next.lastIndex;
      }
    }
    const re=/\/([^\s\/{}()\[\]<>]+)\s+(\d+)\s+(?:RD|-\|) /g;re.lastIndex=ci+12;
    for(let m;(m=re.exec(text));){const n=+m[2];glyphs.set(m[1],binary(re.lastIndex,n));re.lastIndex+=n;if(glyphs.size>20000)bad();}
    if(!glyphs.size)bad('No glyphs were found in this font.');
    const enc={};
    if(/\/Encoding\s+StandardEncoding\s+def/.test(clear))Object.assign(enc,STD);
    else for(const m of clear.matchAll(/dup\s+(\d+)\s*\/(\S+)\s+put/g))enc[+m[1]]=m[2];
    const str=k=>{const m=new RegExp('/'+k+'\\s*\\(((?:\\\\.|[^\\\\)])*)\\)').exec(clear);return m?m[1].replace(/\\(.)/g,'$1').trim():'';};
    const matrix=(/\/FontMatrix\s*[\[{]([^\]}]*)[\]}]/.exec(clear)?.[1]||'0.001 0 0 0.001 0 0').trim().split(/\s+/).map(Number);
    const bbox=(/\/FontBBox\s*[\[{]([^\]}]*)[\]}]/.exec(clear)?.[1]||'0 -200 1000 800').trim().split(/\s+/).map(Number);
    return {subrs,glyphs,enc,matrix,bbox,name:str('FullName')||(/\/FontName\s*\/(\S+)/.exec(clear)?.[1])||'Converted font',family:str('FamilyName'),weight:str('Weight'),notice:str('Notice'),version:str('version')};
  }
  // run one charstring, giving the outline as a list of commands in glyph units
  function outline(font,name,depth){
    const code=font.glyphs.get(name);if(!code)bad();
    const path=[];let x=0,y=0,width=0,sbx=0,open=false,flex=null,done=false,steps=0;
    const stack=[],ps=[];
    const move=(dx,dy)=>{x+=dx;y+=dy;if(flex){return;}if(open)path.push(['Z']);open=false;};
    const begin=()=>{if(!open){path.push(['M',x,y]);open=true;}};
    const line=(dx,dy)=>{begin();x+=dx;y+=dy;path.push(['L',x,y]);};
    const curve=(a,b,c,d,e,f)=>{begin();const x1=x+a,y1=y+b,x2=x1+c,y2=y1+d;x=x2+e;y=y2+f;path.push(['C',x1,y1,x2,y2,x,y]);};
    const run=(d,level)=>{
      if(level>10)bad();
      for(let i=0;i<d.length&&!done;){
        if(++steps>200000)bad();
        const v=d[i++];
        if(v>=32){
          if(v<247)stack.push(v-139);else if(v<251)stack.push((v-247)*256+d[i++]+108);else if(v<255)stack.push(-(v-251)*256-d[i++]-108);
          else{stack.push(d[i]<<24|d[i+1]<<16|d[i+2]<<8|d[i+3]);i+=4;}
          continue;
        }
        const s=stack;
        switch(v){
          case 13:sbx=s[0];x=s[0];y=0;width=s[1];break;
          case 9:if(open)path.push(['Z']);open=false;break;
          case 21:move(s[0],s[1]);break;case 22:move(s[0],0);break;case 4:move(0,s[0]);break;
          case 5:line(s[0],s[1]);break;case 6:line(s[0],0);break;case 7:line(0,s[0]);break;
          case 8:curve(...s.slice(0,6));break;
          case 30:curve(0,s[0],s[1],s[2],s[3],0);break;
          case 31:curve(s[0],0,s[1],s[2],0,s[3]);break;
          case 1:case 3:break;
          case 10:{const sub=font.subrs[s.pop()];if(!sub)bad();run(sub,level+1);continue;}
          case 11:return;
          case 14:if(open)path.push(['Z']);open=false;done=true;break;
          case 12:{
            const w=d[i++];
            if(w===12){const b=s.pop(),a=s.pop();s.push(a/b);continue;}
            if(w===7){sbx=s[0];x=s[0];y=s[1];width=s[2];break;}
            if(w===17){s.push(ps.pop());continue;}
            if(w===33){x=s[0];y=s[1];break;}
            if(w===16){
              const which=s.pop(),n=s.pop(),args=s.splice(s.length-n,n);
              if(which===1){flex=[];begin();}
              else if(which===2){if(flex)flex.push([x,y]);}
              else if(which===0){
                if(!flex||flex.length<7)bad();
                const p=flex;flex=null;
                path.push(['C',...p[1],...p[2],...p[3]],['C',...p[4],...p[5],...p[6]]);
                [x,y]=p[6];ps.push(args[2],args[1]);
              }else for(let k=args.length-1;k>=0;k--)ps.push(args[k]);
              continue;
            }
            if(w===6){ // accented character: base glyph plus accent glyph
              const [asb,adx,ady,bchar,achar]=s;
              if(depth)bad();
              const base=outline(font,STD[bchar],1),accent=outline(font,STD[achar],1),ox=sbx-asb+adx;
              path.push(...base.path,...accent.path.map(c=>[c[0],...c.slice(1).map((n,k)=>n+(k%2?ady:ox))]));
              done=true;break;
            }
            break;
          }
          default:bad();
        }
        s.length=0;
      }
    };
    run(code,0);
    if(open)path.push(['Z']);
    return {path,width};
  }
  window.ConvertType1=async file=>{
    if(file.size>16<<20)bad('Fonts are limited to 16 MB.');
    const font=read(new Uint8Array(await file.arrayBuffer())),ot=window.opentype;
    const m=font.matrix,upm=m[0]>0?Math.round(1/m[0]):1000,unit=upm>=16&&upm<=16384?upm:1000;
    const scale=unit*(m[0]||0.001),slant=unit*(m[2]||0),sy=unit*(m[3]||0.001);
    const tx=(px,py)=>Math.round(px*scale+py*slant),ty=py=>Math.round(py*sy);
    const code={};for(const [c,n] of Object.entries(font.enc))if(!(n in code))code[n]=+c;
    const names=[...font.glyphs.keys()].filter(n=>n!=='.notdef');
    const used=new Set(),glyphs=[];let skipped=0;
    const make=(name,unicodes)=>{
      let o={path:[],width:unit/2};
      if(font.glyphs.has(name))try{o=outline(font,name,0);}catch(e){if(name!=='.notdef')skipped++;}
      const p=new ot.Path();
      for(const c of o.path){
        if(c[0]==='M')p.moveTo(tx(c[1],c[2]),ty(c[2]));else if(c[0]==='L')p.lineTo(tx(c[1],c[2]),ty(c[2]));
        else if(c[0]==='C')p.curveTo(tx(c[1],c[2]),ty(c[2]),tx(c[3],c[4]),ty(c[4]),tx(c[5],c[6]),ty(c[6]));else p.close();
      }
      const g=new ot.Glyph({name,advanceWidth:Math.max(0,Math.round(o.width*scale)),path:p,unicode:unicodes[0]});
      g.unicodes=unicodes;return g;
    };
    glyphs.push(make('.notdef',[]));
    for(const n of names){
      const u=[];const known=UNI[n]??(/^uni([0-9A-F]{4})$/.exec(n)?parseInt(n.slice(3),16):undefined);
      // names without a standard meaning (symbol and picture fonts) keep their typed position
      const c=known??(code[n]>=32?code[n]:undefined);
      if(c!==undefined&&!used.has(c)){u.push(c);used.add(c);}
      glyphs.push(make(n,u));
    }
    if(!used.has(32)){const sp=glyphs.find(g=>g.name==='space');if(sp){sp.unicode=32;sp.unicodes=[32];}}
    if(skipped>names.length/10)bad('Too many glyphs in this font could not be read.');
    const family=font.family||font.name,style=(font.name.startsWith(family)&&font.name.slice(family.length).replace(/^[\s-]+/,''))||font.weight||'Regular';
    const out=new ot.Font({familyName:family,styleName:style,unitsPerEm:unit,
      ascender:Math.max(1,Math.round(font.bbox[3]*sy)||Math.round(unit*.8)),descender:Math.min(-1,Math.round(font.bbox[1]*sy)||-Math.round(unit*.2)),
      copyright:font.notice||' ',glyphs});
    return new Blob([out.toArrayBuffer()],{type:'font/otf'});
  };
})();
