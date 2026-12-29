// X-ray diffraction measurements from Bruker (.brml) and Rigaku (.rasx) instruments to CSV or JSON
(function(){
  const bad=m=>{throw Error(m||'This is not a readable diffraction measurement.');};
  const MAX_CELLS=8e6,MAX_BYTES=250e6;
  const xml=s=>{const d=new DOMParser().parseFromString(s.replace(/^\uFEFF/,'').replace(/^<\?xml[^>]*\?>/,''),'application/xml');if(d.getElementsByTagName('parsererror').length)bad('A description inside this file is damaged.');return d;};
  const tags=(node,name)=>Array.from(node.getElementsByTagName(name));
  const number=s=>{const x=Number(s);return s!==''&&s!=null&&Number.isFinite(x)?x:null;};
  const byIndex=(names,re)=>names.map(n=>[re.exec(n),n]).filter(x=>x[0]).sort((a,b)=>a[0][1]-b[0][1]||(+a[0][2])-(+b[0][2])).map(x=>x[1]);
  function reader(zip){
    let used=0;
    return async name=>{const s=await zip.file(name).async('string');used+=s.length;if(used>MAX_BYTES)bad('This measurement is too large to convert here.');return s;};
  }
  // every frame: {fixed: {angle: value}, columns: [names], rows: [[values]]}
  async function brml(zip){
    const read=reader(zip),names=byIndex(Object.keys(zip.files),/^Experiment(\d+)\/RawData(\d+)\.xml$/);
    if(!names.length)bad('No measured data was found in this .brml file.');
    const frames=[];let cells=0;
    for(const name of names){
      const doc=xml(await read(name));
      for(const route of tags(doc,'DataRoute')){
        const data=Array.from(route.children).filter(c=>c.tagName==='Datum');
        if(!data.length)continue;
        const views=tags(route,'RawDataView').concat(tags(doc,'RawDataView').filter(v=>!route.contains(v))).filter((v,i,a)=>a.indexOf(v)===i);
        let axes=[],rec=0,counts=0,time=false,factor=false;
        for(const v of views){
          const logic=v.getAttribute('LogicName'),type=v.getAttribute('xsi:type')||'';
          if(logic==='MeasuredTime')time=true;
          else if(logic==='AbsorptionFactor')factor=true;
          else if(type==='RecordedRawDataView')counts+=Number(v.getAttribute('Length'));
          else if(type==='VaryingRawDataView'){
            const varying=v.getElementsByTagName('Varying')[0],fields=varying?Array.from(varying.children).filter(c=>c.tagName==='FieldDefinitions').map(c=>c.getAttribute('FieldName')):[];
            if(varying&&varying.getAttribute('LogicName')==='ScanAxes')axes=fields;else rec+=fields.length;
          }else bad('This .brml stores its values in a layout that is not supported yet.');
        }
        const lead=(time?1:0)+(factor?1:0),width=lead+axes.length+rec+counts;
        if(!counts||!axes.length)bad('This .brml has no scan positions or counts to convert.');
        const fixed={};
        for(const info of tags(doc,'InfoData')){
          const id=info.getAttribute('LogicName'),label={Theta:'Omega',Chi:'Chi',Phi:'Phi'}[id],pos=info.getElementsByTagName('Position')[0];
          if(label&&pos&&!axes.includes(id)&&!(label in fixed))fixed[label]=number(pos.getAttribute('Value'));
        }
        const rows=data.map(d=>{
          const f=d.textContent.split(',').map(number);
          if(f.length!==width)bad('A measured point in this .brml does not match its column description.');
          cells+=counts+axes.length+2;if(cells>MAX_CELLS)bad('This measurement holds too many values to convert here.');
          return [...f.slice(lead,lead+axes.length),time?f[0]:null,factor?f[time?1:0]:null,...f.slice(width-counts)];
        });
        // a strip detector records one 2Theta per channel, described beside the scan axes
        let channels=null;
        if(counts>1)for(const axis of tags(doc,'ScanAxisInfo')){
          if(axis.getAttribute('AxisName')!=='TwoTheta'||axis.parentNode.tagName!=='ScanAxes')continue;
          const get=t=>{const e=axis.getElementsByTagName(t)[0];return e?number(e.textContent.trim()):null;};
          const ref=get('Reference'),start=get('Start'),stop=get('Stop'),step=get('Increment');
          if([ref,start,stop,step].every(x=>x!==null)&&step&&Math.abs((stop-start)/step-counts)<1.5){channels=Array.from({length:counts},(_,i)=>+(ref+start+step*i).toFixed(6));break;}
        }
        frames.push({fixed,columns:[...axes.map(a=>(a==='Theta'?'Omega':a)+'_deg'),'time_s','absorption_factor',...(counts===1?['counts']:Array.from({length:counts},(_,i)=>channels?'counts_at_2theta_'+channels[i]:'counts_channel_'+(i+1)))],channel_two_theta_deg:channels||undefined,rows});
      }
    }
    if(!frames.length)bad('No measured points were found in this .brml file.');
    return frames;
  }
  async function rasx(zip){
    const read=reader(zip),names=byIndex(Object.keys(zip.files),/^Data(\d+)\/Profile(\d+)\.txt$/);
    if(!names.length)bad('No measured data was found in this .rasx file.');
    const frames=[];let cells=0;
    for(const name of names){
      const n=/^Data(\d+)\//.exec(name)[1],cond=Object.keys(zip.files).find(k=>k.startsWith('Data'+n+'/')&&/Condition.*\.xml$/i.test(k));
      let axis='position',unit='',positions={};
      if(cond){
        const doc=xml(await read(cond)),text=t=>{const e=doc.getElementsByTagName(t)[0];return e?e.textContent.trim():'';};
        axis=text('AxisName')||axis;unit=text('IntensityUnit');
        for(const a of tags(doc,'Axis'))if(['Omega','TwoTheta','Chi','Phi'].includes(a.getAttribute('Name')))positions[a.getAttribute('Name')]=number(a.getAttribute('Position'));
      }
      delete positions[axis];
      const rows=[];
      for(const line of (await read(name)).replace(/^\uFEFF/,'').split(/\r?\n/)){
        if(!line.trim())continue;
        const f=line.trim().split(/[\t ]+/).map(number);
        if(f.length<2||f[0]===null)bad('A measured point in this .rasx could not be read.');
        cells+=3;if(cells>MAX_CELLS)bad('This measurement holds too many values to convert here.');
        rows.push([f[0],f[1],f.length>2?f[2]:null]);
      }
      frames.push({fixed:positions,columns:[axis+(/^(Omega|TwoTheta|Chi|Phi|TwoThetaOmega|TwoThetaTheta)/.test(axis)?'_deg':''),'intensity'+(unit?'_'+unit.replace(/[^\w/]+/g,'_'):''),'attenuation_factor'],rows});
    }
    return frames;
  }
  const q=x=>{if(x===null||x===undefined)return '';if(typeof x==='number')return String(x);let s=String(x);if(/^[=+\-@\t\r]/.test(s))s="'"+s;return /[",\r\n]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s;};
  window.ConvertXrdZip=async function(file,target){
    if(file.size>80*1024*1024)bad('This file is too large to convert here.');
    let zip;try{zip=await window.JSZip.loadAsync(await file.arrayBuffer());}catch(e){bad('This file is not a readable measurement archive.');}
    const frames=await (/\.brml$/i.test(file.name)?brml(zip):rasx(zip));
    if(target==='json')return new Blob([JSON.stringify({frames})+'\n'],{type:'application/json'});
    const many=frames.length>1,union=k=>{const all=[];for(const f of frames)for(const x of k(f))if(!all.includes(x))all.push(x);return all;};
    const fixed=many?union(f=>Object.keys(f.fixed)):[],columns=union(f=>f.columns);
    const out=[[...(many?['frame']:[]),...fixed.map(a=>a+'_position_deg'),...columns].map(q).join(',')+'\r\n'];
    frames.forEach((f,i)=>{
      const at=columns.map(c=>f.columns.indexOf(c)),lead=many?[i+1,...fixed.map(a=>q(f.fixed[a]))]:[];
      for(const r of f.rows)out.push([...lead,...at.map(k=>k<0?'':q(r[k]))].join(',')+'\r\n');
    });
    return new Blob(out,{type:'text/csv'});
  };
})();
