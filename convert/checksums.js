// Checksum lists (.sfv .md5 .sha1 .sha256 .sha512) to CSV or JSON
(function(){
  const bad=m=>{throw Error(m);};
  const BY_LENGTH={32:'md5',40:'sha1',56:'sha224',64:'sha256',96:'sha384',128:'sha512'};
  const EXPECT={md5:32,sha1:40,sha256:64,sha512:128};
  function parse(text,ext){
    const out=[],lines=text.split(/\r\n?|\n/);
    for(let n=0;n<lines.length;n++){
      const s=lines[n].replace(/\s+$/,'');if(!s.trim()||/^\s*[;#]/.test(s))continue;
      if(/^-----BEGIN PGP SIGNATURE-----/.test(s))break;
      if(/^-----BEGIN PGP SIGNED MESSAGE-----/.test(s)){while(n+1<lines.length&&lines[n+1].trim())n++;continue;}
      let m;
      if(ext==='sfv'){
        m=/^(.*\S)\s+([0-9A-Fa-f]{8})$/.exec(s);if(!m)bad('Line '+(n+1)+' is not a file name followed by a CRC32.');
        out.push({file:m[1],algorithm:'crc32',checksum:m[2].toLowerCase(),mode:'binary'});
      }else if((m=/^\s*(MD5|SHA1|SHA224|SHA256|SHA384|SHA512)\s*\((.*)\)\s*=\s*([0-9A-Fa-f]+)$/i.exec(s))){
        const a=m[1].toLowerCase();if(BY_LENGTH[m[3].length]!==a)bad('Line '+(n+1)+' has a checksum of the wrong length for '+m[1]+'.');
        out.push({file:m[2],algorithm:a,checksum:m[3].toLowerCase(),mode:''});
      }else{
        m=/^(\\?)\s*([0-9A-Fa-f]+)(?:[ \t]+(\*?)(.*))?$/.exec(s);
        if(!m||!BY_LENGTH[m[2].length])bad('Line '+(n+1)+' is not a checksum line.');
        let file=(m[4]||'').replace(/^ /,'');
        // a leading backslash means the name has escaped characters
        if(m[1])file=file.replace(/\\(\\|n|r)/g,(x,c)=>c==='n'?'\n':c==='r'?'\r':'\\');
        out.push({file,algorithm:BY_LENGTH[m[2].length],checksum:m[2].toLowerCase(),mode:file?(m[3]?'binary':'text'):''});
      }
      if(out.length>500000)bad('This list is too large to convert here.');
    }
    if(!out.length)bad('No checksums were found.');
    return out;
  }
  window.ConvertChecksums=async function(file,target){
    if(file.size>30*1024*1024)bad('This list is too large (30 MB limit).');
    const bytes=new Uint8Array(await file.arrayBuffer());
    if(bytes.subarray(0,4096).includes(0)&&!(bytes[0]===255&&bytes[1]===254))bad('This is not a text checksum list.');
    const text=new TextDecoder(bytes[0]===255&&bytes[1]===254?'utf-16le':'utf-8').decode(bytes).replace(/^\uFEFF/,'');
    const rows=parse(text,file.name.split('.').pop().toLowerCase());
    if(target==='json')return new Blob([JSON.stringify(rows,null,2)],{type:'application/json'});
    const cell=v=>{let c=String(v);if(/^[=+\-@\t\r]/.test(c))c="'"+c;return /[",\r\n]/.test(c)?'"'+c.replace(/"/g,'""')+'"':c;};
    return new Blob([[['file','algorithm','checksum','mode'],...rows.map(r=>[r.file,r.algorithm,r.checksum,r.mode])].map(r=>r.map(cell).join(',')).join('\r\n')+'\r\n'],{type:'text/csv'});
  };
})();
