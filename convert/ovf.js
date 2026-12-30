// Virtual machine packages: the settings inside an .ova or .ovf as readable JSON. Runs only on this device.
// Only the descriptor is read; virtual disks are listed, not opened.
(function(){
  const bad=m=>{throw new Error(m||'This is not a readable virtual machine descriptor.');};
  const attr=(e,n)=>{for(const a of e.attributes)if(a.localName===n)return a.value;return undefined;};
  const kids=(e,n)=>[...e.children].filter(c=>c.localName===n);
  const one=(e,n)=>e&&kids(e,n)[0];
  const txt=(e,n)=>{const c=one(e,n);return c?c.textContent.trim():undefined;};
  const num=v=>v!==undefined&&v!==''&&Number.isFinite(Number(v))?Number(v):v;
  const TYPES={3:'processor',4:'memory',5:'IDE controller',6:'SCSI controller',7:'Fibre Channel adapter',10:'network adapter',14:'floppy drive',15:'CD drive',16:'DVD drive',17:'disk drive',20:'storage controller',21:'serial port',23:'USB controller',24:'graphics card',35:'sound card'};
  // "byte * 2^30" style units, plus the older spelled-out ones
  function bytes(quantity,units){
    const q=Number(quantity);if(!Number.isFinite(q))return undefined;
    if(!units)return q;
    let m=/^byte\s*\*\s*(\d+)\s*\^\s*(\d+)$/i.exec(units.trim());
    if(m)return q*Math.pow(+m[1],+m[2]);
    if(/^bytes?$/i.test(units.trim()))return q;
    m=/^(kilo|mega|giga|tera)?bytes?$|^([KMGT])i?B$/i.exec(units.trim());
    if(m){const p=(m[1]||m[2]||'')[0].toLowerCase();return q*Math.pow(1024,'kmgt'.indexOf(p)+1);}
    return undefined;
  }
  async function fromTar(file){
    const files=[];let at=0,descriptor=null,long='';
    const str=(h,o,n)=>{let e=o;while(e<o+n&&h[e])e++;return new TextDecoder().decode(h.subarray(o,e));};
    while(at+512<=file.size){
      const h=new Uint8Array(await file.slice(at,at+512).arrayBuffer());
      if(!h[0])break;
      let sum=0;for(let i=0;i<512;i++)sum+=i>=148&&i<156?32:h[i];
      if(sum!==parseInt(str(h,148,8),8))bad(at?'This .ova is damaged.':'This is not an .ova package.');
      let size;
      if(h[124]&128){size=0;for(let i=125;i<136;i++)size=size*256+h[i];}else size=parseInt(str(h,124,12).trim()||'0',8);
      const type=String.fromCharCode(h[156]||48),prefix=str(h,257,5)==='ustar'?str(h,345,155):'';
      let name=long||(prefix?prefix+'/':'')+str(h,0,100);
      const data=at+512;at=data+Math.ceil(size/512)*512;
      if(type==='L'){if(size>4096)bad();long=(await file.slice(data,data+size).text()).replace(/\0+$/,'');continue;}
      if(type==='x'){if(size>65536)bad();const p=/\d+ path=([^\n]*)\n/.exec(await file.slice(data,data+size).text());if(p)long=p[1];continue;}
      long='';
      if(type!=='0'&&type!=='7')continue;
      if(data+size>file.size){files.push({name,size,incomplete:true});break;}
      files.push({name,size});
      if(!descriptor&&/\.ovf$/i.test(name)){if(size>8*1024*1024)bad('The descriptor inside this package is too large.');descriptor=await file.slice(data,data+size).text();}
      if(files.length>10000)bad();
    }
    if(descriptor===null)bad('There is no .ovf descriptor inside this package.');
    return {files,descriptor};
  }
  function hardware(section){
    return kids(section,'Item').concat(kids(section,'StorageItem'),kids(section,'EthernetPortItem')).map(i=>{
      const t=Number(txt(i,'ResourceType'));
      const r={type:TYPES[t]||'resource type '+t,name:txt(i,'ElementName')};
      const sub=txt(i,'ResourceSubType');if(sub)r.model=sub;
      if(t===3)r.count=num(txt(i,'VirtualQuantity'));
      if(t===4){const b=bytes(txt(i,'VirtualQuantity'),txt(i,'AllocationUnits'));if(b!==undefined)r.size_mib=+(b/1048576).toFixed(2);}
      const net=txt(i,'Connection');if(net)r.network=net;
      const host=txt(i,'HostResource');if(host)r.backing=host;
      return r;
    });
  }
  function system(v){
    const o={id:attr(v,'id'),name:txt(v,'Name')};
    const os=one(v,'OperatingSystemSection');
    if(os){o.operating_system={description:txt(os,'Description'),ovf_id:num(attr(os,'id')),vmware_type:attr(os,'osType')};}
    for(const h of kids(v,'VirtualHardwareSection')){
      const type=txt(one(h,'System'),'VirtualSystemType');if(type)o.hardware_family=type;
      o.hardware=(o.hardware||[]).concat(hardware(h));
    }
    const note=txt(one(v,'AnnotationSection'),'Annotation');if(note)o.annotation=note;
    const products=kids(v,'ProductSection').map(p=>{
      const props=kids(p,'Property').map(q=>{
        const secret=/^(true|1)$/i.test(attr(q,'password')||'');
        return {key:attr(q,'key'),type:attr(q,'type'),label:txt(q,'Label'),default:secret?'(password, not shown)':attr(q,'value')};
      });
      return {product:txt(p,'Product'),vendor:txt(p,'Vendor'),version:txt(p,'FullVersion')||txt(p,'Version'),properties:props.length?props:undefined};
    });
    if(products.length)o.products=products;
    return o;
  }
  function read(xml){
    const doc=new DOMParser().parseFromString(xml.replace(/^\uFEFF/,''),'application/xml'),root=doc.documentElement;
    if(doc.getElementsByTagName('parsererror').length||root.localName!=='Envelope')bad();
    const systems=[];
    const walk=(e,d)=>{if(d>20)bad();for(const c of e.children){if(c.localName==='VirtualSystem')systems.push(system(c));else if(c.localName==='VirtualSystemCollection')walk(c,d+1);}};
    walk(root,0);
    if(!systems.length)bad('This descriptor does not describe any virtual machine.');
    const refs=new Map(kids(one(root,'References')||root,'File').map(f=>[attr(f,'id'),{file:attr(f,'href'),bytes:num(attr(f,'size'))}]));
    const disks=kids(one(root,'DiskSection')||root,'Disk').map(d=>{
      const cap=bytes(attr(d,'capacity'),attr(d,'capacityAllocationUnits')),ref=refs.get(attr(d,'fileRef'));
      return {id:attr(d,'diskId'),capacity_bytes:cap!==undefined?cap:attr(d,'capacity'),used_bytes:num(attr(d,'populatedSize')),file:ref&&ref.file,format:attr(d,'format')};
    });
    const networks=kids(one(root,'NetworkSection')||root,'Network').map(n=>attr(n,'name'));
    return {virtual_machines:systems,disks,networks,referenced_files:[...refs.values()]};
  }
  window.ConvertOvf=async function(file,target){
    let result;
    if(/\.ova$/i.test(file.name)){
      const t=await fromTar(file);result=read(t.descriptor);result.package_files=t.files;
    }else{
      if(file.size>8*1024*1024)bad('This descriptor is too large.');
      result=read(await file.text());
    }
    return new Blob([JSON.stringify(result,null,2)],{type:'application/json'});
  };
})();
