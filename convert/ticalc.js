// TI-82/83/84 program files (.8xp .83p .82p) to readable TI-BASIC text, on device
// Token names come from the TI-Toolkit token sheet (MIT, see ti-tokens.LICENSE.txt)
(function(){
  const fail=m=>{throw Error(m);};
  window.ConvertTiProgram=async function(file){
    if(file.size>1024*1024)fail('This file is too large to be a calculator program.');
    const b=new Uint8Array(await file.arrayBuffer());
    const magic=String.fromCharCode(...b.subarray(0,8));
    if(b.length<57||!['**TI83F*','**TI83**','**TI82**'].includes(magic))fail('This is not a TI-82, TI-83 or TI-84 calculator file.');
    const u16=i=>b[i]|(b[i+1]<<8);
    const length=u16(53),end=55+length;
    if(end+2>b.length)fail('This calculator file is cut off.');
    let sum=0;for(let i=55;i<end;i++)sum=(sum+b[i])&0xFFFF;
    if(sum!==u16(end))fail('This calculator file is damaged (checksum does not match).');
    const table=window.TI_TOKENS,programs=[];let others=0;
    for(let i=55;i+4<=end;){
      const head=u16(i),size=u16(i+2);
      if(head!==11&&head!==13)fail('This calculator file has an unexpected layout.');
      const type=b[i+4]&0x3F,data=i+2+head+2;
      if(data+size>end)fail('This calculator file is cut off.');
      let name='';for(let k=i+5;k<i+13&&b[k];k++)name+=b[k]===0x5B?'θ':String.fromCharCode(b[k]);
      if(type===5||type===6){
        const n=u16(data);if(n+2>size)fail('This calculator program is damaged.');
        const t=b.subarray(data+2,data+2+n);
        const compiled=(t[0]===0xBB&&t[1]===0x6D)||(t[0]===0xEF&&t[1]===0x69);
        let text='',unknown=0;
        for(let k=0;k<t.length;k++){
          let key=t[k].toString(16).toUpperCase().padStart(2,'0');
          if(table[key]===undefined&&k+1<t.length){const two=key+t[k+1].toString(16).toUpperCase().padStart(2,'0');if(table[two]!==undefined){key=two;k++;}}
          if(table[key]===undefined){unknown++;
            // two-byte token families: keep both bytes together so the second is not misread
            if(['5C','5D','5E','60','61','62','63','7E','AA','BB','EF'].includes(key)&&k+1<t.length){text+='\\u'+key.toLowerCase()+t[k+1].toString(16).padStart(2,'0');k++;}else text+='\\x'+key.toLowerCase();
          }else text+=table[key];
        }
        programs.push({name,text,compiled,unknown});
      }else others++;
      i=data+size;
    }
    if(!programs.length)fail(others?'This file holds calculator variables but no program.':'This file holds no program.');
    if(programs.every(p=>p.compiled))fail('This is a compiled assembly program. It has no readable TI-BASIC source.');
    const readable=programs.filter(p=>!p.compiled);
    return new Blob([readable.map(p=>(programs.length>1?'=== prgm'+p.name+' ===\n':'')+p.text+'\n').join('\n')],{type:'text/plain'});
  };
})();
