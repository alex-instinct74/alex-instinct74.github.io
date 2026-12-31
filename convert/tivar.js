// TI-83/84 variable files: numbers (.8xn .8xc), lists (.8xl), matrices (.8xm), strings (.8xs)
// and equations (.8xy), read on this device.
(function(){
  const fail=m=>{throw Error(m);};
  function number(b,at){
    if(at+9>b.length)fail('This calculator file is cut off.');
    const flags=b[at],kind=flags&0x3F;
    // newer calculators can also store exact fractions, roots and multiples of pi
    if(kind!==0&&kind!==0x0C)fail('This value is stored in exact form (fraction, root or pi), which is not supported yet.');
    let digits='';for(let i=2;i<9;i++){const hi=b[at+i]>>4,lo=b[at+i]&15;if(hi>9||lo>9)fail('This calculator file holds a damaged number.');digits+=''+hi+lo;}
    digits=digits.replace(/0+$/,'');if(!digits)return '0';
    const exp=b[at+1]-0x80,sign=flags&0x80?'-':'';
    if(exp<-7||exp>=21)return sign+digits[0]+(digits.length>1?'.'+digits.slice(1):'')+'e'+exp;
    if(exp<0)return sign+'0.'+'0'.repeat(-exp-1)+digits;
    if(digits.length<=exp+1)return sign+digits+'0'.repeat(exp+1-digits.length);
    return sign+digits.slice(0,exp+1)+'.'+digits.slice(exp+1);
  }
  function complex(b,at){
    const re=number(b,at),im=number(b,at+9);
    if(im==='0')return re;
    const i=im==='1'?'i':im==='-1'?'-i':im+'i';
    return re==='0'?i:re+(i[0]==='-'?'':'+')+i;
  }
  function tokens(t){
    const table=window.TI_TOKENS;let text='';
    const hex=v=>v.toString(16).toUpperCase().padStart(2,'0');
    for(let k=0;k<t.length;k++){
      let key=hex(t[k]);
      if(table[key]===undefined&&k+1<t.length&&table[key+hex(t[k+1])]!==undefined){key+=hex(t[k+1]);k++;}
      text+=table[key]===undefined?'\\x'+key.toLowerCase():table[key];
    }
    return text;
  }
  window.ConvertTiVar=async function(file,target){
    if(file.size>1024*1024)fail('This file is too large to be a calculator variable.');
    const b=new Uint8Array(await file.arrayBuffer());
    if(b.length<76||!['**TI83F*','**TI83**'].includes(String.fromCharCode(...b.subarray(0,8))))fail('This is not a TI-83 or TI-84 calculator file.');
    const u16=i=>b[i]|(b[i+1]<<8);
    const end=55+u16(53);if(end+2>b.length)fail('This calculator file is cut off.');
    let sum=0;for(let i=55;i<end;i++)sum=(sum+b[i])&0xFFFF;
    if(sum!==u16(end))fail('This calculator file is damaged (checksum does not match).');
    const head=u16(55),size=u16(57);if(head!==11&&head!==13)fail('This calculator file has an unexpected layout.');
    const type=b[59]&0x3F,at=57+head+2;if(at+size>end)fail('This calculator file is cut off.');
    const data=b.subarray(at,at+size);
    const want={'8xn':[0],'8xc':[0x0C],'8xl':[1,0x0D],'8xm':[2],'8xs':[4],'8xy':[3]}[file.name.split('.').pop().toLowerCase()];
    if(!want.includes(type))fail('The variable inside does not match the file extension.');
    let out;
    if(type===0)out=number(data,0)+'\n';
    else if(type===0x0C)out=complex(data,0)+'\n';
    else if(type===1||type===0x0D){
      if(data.length<2)fail('This calculator file is cut off.');
      const n=data[0]|(data[1]<<8),step=type===1?9:18;
      if(!n)fail('This list is empty.');if(2+n*step>data.length)fail('This calculator file is cut off.');
      out=Array.from({length:n},(u,i)=>(type===1?number:complex)(data,2+i*step)).join('\r\n')+'\r\n';
    }else if(type===2){
      const cols=data[0],rows=data[1];if(!cols||!rows)fail('This matrix is empty.');
      if(2+cols*rows*9>data.length)fail('This calculator file is cut off.');
      out=Array.from({length:rows},(u,r)=>Array.from({length:cols},(w,c)=>number(data,2+(r*cols+c)*9)).join(',')).join('\r\n')+'\r\n';
    }else{
      const n=data[0]|(data[1]<<8);if(2+n>data.length)fail('This calculator file is cut off.');
      out=tokens(data.subarray(2,2+n))+'\n';
    }
    return new Blob([out],{type:target==='csv'?'text/csv':'text/plain'});
  };
})();
