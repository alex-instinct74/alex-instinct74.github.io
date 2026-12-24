// Genome wiggle tracks (.wig) to bedGraph or CSV, and GenePattern .gct expression tables to CSV, on device
(function(){
  const fail=m=>{throw Error(m);};
  const cell=v=>/[",\r\n]/.test(v)?'"'+v.replace(/"/g,'""')+'"':v;
  function wig(text,target){
    const csv=target==='csv',sep=csv?',':'\t',out=[];let s=csv?'chrom,start,end,value\n':'',mode=null,rows=0;
    for(const raw of text.split(/\r?\n/)){
      const line=raw.trim();
      if(!line||line[0]==='#'||/^(track|browser)\b/.test(line))continue;
      if(/^(fixedStep|variableStep)\b/.test(line)){
        const o={};for(const part of line.split(/\s+/).slice(1)){const i=part.indexOf('=');if(i>0)o[part.slice(0,i)]=part.slice(i+1);}
        mode={fixed:line.startsWith('fixedStep'),chrom:o.chrom,next:Number(o.start),step:Number(o.step||1),span:Number(o.span||1)};
        if(!mode.chrom||!(mode.span>=1)||mode.fixed&&!(mode.next>=1&&mode.step>=1))fail('This wiggle file has a damaged step line.');
        continue;
      }
      const f=line.split(/\s+/);let chrom,start,end,value;
      if(mode){
        if(f.length!==(mode.fixed?1:2))fail('This wiggle file is damaged.');
        // wiggle positions count from 1, bedGraph counts from 0
        const pos=mode.fixed?mode.next:Number(f[0]);value=f[f.length-1];
        if(!(Number.isInteger(pos)&&pos>=1))fail('This wiggle file is damaged.');
        chrom=mode.chrom;start=pos-1;end=start+mode.span;if(mode.fixed)mode.next+=mode.step;
      }else{
        // bedGraph-style data lines are already counted from 0
        if(f.length!==4)fail('This is not a wiggle track.');
        chrom=f[0];start=Number(f[1]);end=Number(f[2]);value=f[3];
        if(!(Number.isInteger(start)&&Number.isInteger(end)&&start>=0&&end>start))fail('This is not a wiggle track.');
      }
      if(!Number.isFinite(Number(value)))fail('This wiggle file has a value that is not a number.');
      s+=(csv?cell(chrom):chrom)+sep+start+sep+end+sep+value+'\n';
      if(++rows>5e6)fail('This track has too many positions to convert here.');
      if(s.length>1<<20){out.push(new Blob([s]));s='';}
    }
    if(!rows)fail('This is not a wiggle track (no values found).');
    out.push(s);return new Blob(out,{type:csv?'text/csv':'text/plain'});
  }
  function gct(text){
    const lines=text.split(/\r?\n/);while(lines.length&&!lines[lines.length-1].trim())lines.pop();
    const version=(lines[0]||'').trim(),dims=(lines[1]||'').trim().split(/\s+/).map(Number);
    if(!/^#1\.[23]$/.test(version))fail('This is not a GCT expression table.');
    const [rows,cols,rowMeta,colMeta]=dims;
    if(!(Number.isInteger(rows)&&Number.isInteger(cols)))fail('This GCT file has no size line.');
    const table=lines.slice(2).map(l=>l.split('\t'));
    const lead=version==='#1.3'?1+(rowMeta||0):2,extra=version==='#1.3'?(colMeta||0):0;
    if(table.length!==1+extra+rows||table.some(r=>r.length!==lead+cols))fail('This GCT file is damaged: its rows or columns do not match the size line.');
    return new Blob([table.map(r=>r.map(cell).join(',')).join('\n')+'\n'],{type:'text/csv'});
  }
  window.ConvertLabTable=async function(file,ext,target){
    if(file.size>192*1024*1024)fail('This file is too large to convert here.');
    const text=await file.text();
    return ext==='wig'?wig(text,target):gct(text);
  };
})();
