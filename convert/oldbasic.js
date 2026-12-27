// GW-BASIC / BASICA tokenized .bas and Commodore 64 BASIC .prg to readable listings; PC64 .p00 back to .prg
(function(){
  const bad=m=>{throw Error(m||'This program file is damaged or cut off.');};
  const G={},put=(start,words,pre=0)=>words.split(' ').forEach((w,i)=>{if(w!=='_')G[pre*256+start+i]=w;});
  put(0x81,'END FOR NEXT DATA INPUT DIM READ LET GOTO RUN IF RESTORE GOSUB RETURN REM STOP PRINT CLEAR LIST NEW ON WAIT DEF POKE CONT _ _ OUT LPRINT LLIST _ WIDTH ELSE TRON TROFF SWAP ERASE EDIT ERROR RESUME DELETE AUTO RENUM DEFSTR DEFINT DEFSNG DEFDBL LINE WHILE WEND CALL _ _ _ WRITE OPTION RANDOMIZE OPEN CLOSE LOAD MERGE SAVE COLOR CLS MOTOR BSAVE BLOAD SOUND BEEP PSET PRESET SCREEN KEY LOCATE _ TO THEN TAB( STEP USR FN SPC( NOT ERL ERR STRING$ USING INSTR \' VARPTR CSRLIN POINT OFF INKEY$');
  put(0xe6,'> = < + - * / ^ AND OR XOR EQV IMP MOD \\');
  put(0x81,'CVI CVS CVD MKI$ MKS$ MKD$ _ _ _ _ EXTERR',0xfd);
  put(0x81,'FILES FIELD SYSTEM NAME LSET RSET KILL PUT GET RESET COMMON CHAIN DATE$ TIME$ PAINT COM CIRCLE DRAW PLAY TIMER ERDEV IOCTL CHDIR MKDIR RMDIR SHELL ENVIRON VIEW WINDOW PMAP PALETTE LCOPY CALLS _ _ NOISE PCOPY TERM LOCK UNLOCK',0xfe);
  put(0x81,'LEFT$ RIGHT$ MID$ SGN INT ABS SQR RND SIN LOG EXP COS TAN ATN FRE INP POS LEN STR$ VAL ASC CHR$ PEEK SPACE$ OCT$ HEX$ LPOS CINT CSNG CDBL FIX PEN STICK STRIG EOF LOC LOF',0xff);
  const CP437='ÇüéâäàåçêëèïîìÄÅÉæÆôöòûùÿÖÜ¢£¥₧ƒáíóúñÑªº¿⌐¬½¼¡«»░▒▓│┤╡╢╖╕╣║╗╝╜╛┐└┴┬├─┼╞╟╚╔╩╦╠═╬╧╨╤╥╙╘╒╓╫╪┘┌█▄▌▐▀αßΓπΣσµτΦΘΩδ∞φε∩≡±≥≤⌠⌡÷≈°∙·√ⁿ²■\u00a0';
  const chr=c=>c>=128?CP437[c-128]:String.fromCharCode(c);
  // Microsoft Binary Format floating point
  function mbf(b,p,n){
    const e=b[p+n-1];if(!e)return 0;
    let m=b[p+n-2]|0x80;for(let i=n-3;i>=0;i--)m=m*256+b[p+i];
    return (b[p+n-2]&0x80?-1:1)*m*2**(e-128-8*(n-1));
  }
  function num(v,digits,mark,letter){
    if(!v)return '0'+mark;
    const [mant,ex]=Math.abs(v).toExponential(digits-1).split('e');
    let d=mant.replace('.','').replace(/0+$/,''),e=+ex,s=v<0?'-':'';
    if(e>=digits||(e<0&&d.length-e-1>digits))return s+d[0]+(d.length>1?'.'+d.slice(1):'')+letter+(e<0?'-':'+')+String(Math.abs(e)).padStart(2,'0');
    if(e<0)return s+'.'+'0'.repeat(-e-1)+d+(mark==='#'?'#':'');
    const whole=d.length<=e+1;
    return s+(whole?d+'0'.repeat(e+1-d.length):d.slice(0,e+1)+'.'+d.slice(e+1))+(mark==='#'?'#':whole?mark:'');
  }
  function unprotect(b){
    const K1=[0xa9,0x84,0x8d,0xcd,0x75,0x83,0x43,0x63,0x24,0x83,0x19,0xf7,0x9a],K2=[0x1e,0x1d,0xc4,0x77,0x26,0x97,0xe0,0x74,0x59,0x88,0x7c];
    const out=new Uint8Array(b.length);out[0]=0xff;
    for(let i=1;i<b.length;i++){const k=(i-1)%143;out[i]=(((b[i]-(11-k%11))&255)^K1[k%13]^K2[k%11])+(13-k%13)&255;}
    return out;
  }
  function gwbas(b){
    if(b[0]===0xfe)b=unprotect(b);
    else if(b[0]!==0xff){
      const head=b.subarray(0,400);
      if(/^\s*\d+[ \t]/.test(String.fromCharCode(...head)))bad('This .bas file is already plain text. Open it in any text editor.');
      bad('This is not a GW-BASIC or BASICA program (other BASIC dialects save .bas differently).');
    }
    const u16=p=>b[p]|b[p+1]<<8,lines=[];let p=1;
    while(p+4<=b.length&&u16(p)){
      let s=u16(p+2)+' ',quote=false,rem=false,data=false;p+=4;
      const need=n=>{if(p+n>b.length)bad();};
      for(;;){
        need(1);const c=b[p++];
        if(!c)break;
        if(c===0x22){quote=!quote;s+='"';continue;}
        if(quote||rem){s+=chr(c);continue;}
        if(c===0x3a){
          data=false;
          if(b[p]===0xa1)continue;                       // the hidden ':' before ELSE
          if(b[p]===0x8f&&b[p+1]===0xd9){s+="'";p+=2;rem=true;continue;}
          s+=':';continue;
        }
        if(c>=0x20&&c<0x80){s+=String.fromCharCode(c);continue;}
        if(c===0x0b||c===0x0c){need(2);s+=(c===0x0b?'&O':'&H')+u16(p).toString(c===0x0b?8:16).toUpperCase();p+=2;continue;}
        if(c===0x0e||c===0x0d){need(2);s+=u16(p);p+=2;continue;}
        if(c===0x0f){need(1);s+=b[p++];continue;}
        if(c>=0x11&&c<=0x1b){s+=c-0x11;continue;}
        if(c===0x1c){need(2);s+=(u16(p)<<16>>16);p+=2;continue;}
        if(c===0x1d){need(4);s+=num(mbf(b,p,4),7,'!','E');p+=4;continue;}
        if(c===0x1f){need(8);s+=num(mbf(b,p,8),16,'#','D');p+=8;continue;}
        if(c>=0xfd){need(1);const w=G[c*256+b[p++]];if(!w)bad();s+=w;continue;}
        const w=G[c];
        if(!w){if(data){s+=chr(c);continue;}bad('This program has a token that GW-BASIC does not define.');}
        s+=w;
        if(c===0x8f)rem=true;
        if(c===0x84)data=true;
        if(c===0xb1&&b[p]===0xe9)p++;                    // WHILE carries a hidden '+'
      }
      lines.push(s);if(lines.length>65536)bad();
    }
    if(!lines.length)bad('No program lines were found.');
    return lines.join('\r\n')+'\r\n';
  }
  const C64=('END FOR NEXT DATA INPUT# INPUT DIM READ LET GOTO RUN IF RESTORE GOSUB RETURN REM STOP ON WAIT LOAD SAVE VERIFY DEF POKE PRINT# PRINT CONT LIST CLR CMD SYS OPEN CLOSE GET NEW TAB( TO FN SPC( THEN NOT STEP + - * / ^ AND OR > = < SGN INT ABS USR FRE POS SQR RND LOG EXP COS SIN TAN ATN PEEK LEN STR$ VAL ASC CHR$ LEFT$ RIGHT$ MID$ GO').split(' ');
  const CTRL={5:'white',17:'down',18:'rvs on',19:'home',20:'del',28:'red',29:'right',30:'green',31:'blue',129:'orange',144:'black',145:'up',146:'rvs off',147:'clr',149:'brown',150:'pink',151:'dark gray',152:'gray',153:'light green',154:'light blue',155:'light gray',156:'purple',157:'left',158:'yellow',159:'cyan'};
  // PETSCII as shown in the default upper-case screen mode; control codes are named in braces
  const pet=c=>{
    if(c>=32&&c<=90||c===91||c===93)return String.fromCharCode(c);
    if(c===92)return '£';if(c===94)return '↑';if(c===95)return '←';if(c===255)return 'π';
    return '{'+(CTRL[c]||'$'+c.toString(16).padStart(2,'0'))+'}';
  };
  function prg(b){
    if(b.length<6)bad();
    const load=b[0]|b[1]<<8,lines=[];let p=2,last=-1;
    if(![0x0801,0x1c01,0x1001,0x0401,0x1201,0x4001].includes(load))bad('This .prg is machine code, not a Commodore BASIC program.');
    while(p+4<=b.length&&(b[p]|b[p+1]<<8)){
      const n=b[p+2]|b[p+3]<<8;p+=4;let s=n+' ',quote=false,rem=false;
      for(;;){
        if(p>=b.length)bad();const c=b[p++];if(!c)break;
        if(c===34){quote=!quote;s+='"';continue;}
        if(!quote&&!rem&&c>=128&&c<=203){s+=C64[c-128];if(c===143)rem=true;continue;}
        s+=pet(c);
      }
      lines.push(s);
      if(n<=last||lines.length>20000)break;  // machine code usually follows the BASIC stub
      last=n;
      const next=b[p]|b[p+1]<<8;if(next&&next<load)break;
    }
    if(!lines.length)bad('No BASIC lines were found in this program.');
    return lines.join('\n')+'\n';
  }
  window.ConvertOldBasic=async(file,ext)=>{
    if(file.size>2<<20)bad('Program files are limited to 2 MB.');
    const b=new Uint8Array(await file.arrayBuffer());
    if(ext==='p00'){
      if(b.length<28||String.fromCharCode(...b.subarray(0,7))!=='C64File')bad('This is not a PC64 .p00 file.');
      return new Blob([b.subarray(26)],{type:'application/octet-stream'});
    }
    return new Blob([(ext==='bas'?gwbas:prg)(b)],{type:'text/plain;charset=utf-8'});
  };
})();
