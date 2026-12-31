// XML Schema (.xsd) and WSDL 1.1 (.wsdl) to a CSV listing or JSON
(function(){
  const bad=m=>{throw Error(m||'This file is damaged or cut off.');};
  const XS='http://www.w3.org/2001/XMLSchema',WSDL='http://schemas.xmlsoap.org/wsdl/';
  const SOAP={'http://schemas.xmlsoap.org/wsdl/soap/':'SOAP 1.1','http://schemas.xmlsoap.org/wsdl/soap12/':'SOAP 1.2','http://schemas.xmlsoap.org/wsdl/http/':'HTTP'};
  const kids=(el,ns,name)=>[...(el?.children||[])].filter(c=>c.namespaceURI===ns&&(!name||c.localName===name));
  const attr=(el,n)=>el?.getAttribute(n)??'';
  const clean=s=>String(s||'').replace(/\s+/g,' ').trim();
  async function read(file){
    if(file.size>20*1024*1024)bad('This file is too large (20 MB limit).');
    const bytes=new Uint8Array(await file.arrayBuffer());
    const enc=bytes[0]===255&&bytes[1]===254?'utf-16le':bytes[0]===254&&bytes[1]===255?'utf-16be':(/^[^>]*encoding=["']([A-Za-z0-9._\-]+)["']/.exec(String.fromCharCode(...bytes.subarray(0,200)))||[])[1]||'utf-8';
    let dec;try{dec=new TextDecoder(enc);}catch(e){dec=new TextDecoder();}
    const doc=new DOMParser().parseFromString(dec.decode(bytes).replace(/^\uFEFF/,''),'application/xml');
    if(doc.getElementsByTagName('parsererror').length)bad('This XML is not well formed.');
    return doc.documentElement;
  }
  // ---------- XML Schema ----------
  const documentation=el=>clean(kids(el,XS,'annotation').flatMap(a=>kids(a,XS,'documentation')).map(d=>d.textContent).join(' '));
  function xsd(schema,rows,depthLimit=60){
    let count=0;
    const row=r=>{if(++count>100000)bad('This schema is too large to list here.');rows.push(r);};
    function detail(el){ // base type and allowed values of a simple or derived definition
      const out={base:'',values:[]};
      const simple=el.localName==='simpleType'?el:kids(el,XS,'simpleType')[0];
      const content=kids(el,XS,'complexContent')[0]||kids(el,XS,'simpleContent')[0];
      if(simple){
        const r=kids(simple,XS,'restriction')[0],l=kids(simple,XS,'list')[0],u=kids(simple,XS,'union')[0];
        if(r){out.base=attr(r,'base');out.values=kids(r,XS,'enumeration').map(e=>attr(e,'value'));}
        else if(l)out.base='list of '+(attr(l,'itemType')||'(inline type)');
        else if(u)out.base='union of '+(attr(u,'memberTypes')||'(inline types)');
      }else if(content){const d=kids(content,XS,'extension')[0]||kids(content,XS,'restriction')[0];out.base=attr(d,'base');}
      return out;
    }
    function walk(el,parent,depth){ // particles and attributes inside a definition
      if(depth>depthLimit)bad('This schema is nested too deeply.');
      for(const c of kids(el,XS)){
        const n=c.localName;
        if(n==='element'||n==='attribute'){declare(c,n,parent,depth+1);}
        else if(n==='group'||n==='attributeGroup'){if(c.hasAttribute('ref'))row({component:n+' reference',parent,name:attr(c,'ref'),type:'',min:attr(c,'minOccurs'),max:attr(c,'maxOccurs'),use:'',base:'',values:[],doc:documentation(c)});}
        else if(n==='any'||n==='anyAttribute')row({component:n,parent,name:'*',type:attr(c,'namespace'),min:attr(c,'minOccurs'),max:attr(c,'maxOccurs'),use:'',base:'',values:[],doc:documentation(c)});
        else if(['complexType','sequence','choice','all','complexContent','simpleContent','extension','restriction'].includes(n))walk(c,parent,depth+1);
      }
    }
    function declare(el,kind,parent,depth){
      const name=attr(el,'name')||attr(el,'ref'),d=detail(kids(el,XS,'complexType')[0]||el);
      const inline=kids(el,XS,'complexType')[0]||kids(el,XS,'simpleType')[0];
      row({component:kind+(el.hasAttribute('ref')?' reference':''),parent,name,type:attr(el,'type')||(inline?'(inline)':''),min:attr(el,'minOccurs'),max:attr(el,'maxOccurs'),use:attr(el,'use'),base:d.base,values:d.values,doc:documentation(el)});
      const complex=kids(el,XS,'complexType')[0];
      if(complex)walk(complex,parent?parent+'/'+name:name,depth+1);
    }
    const top=(el,prefix)=>{
      for(const c of kids(el,XS)){
        const n=c.localName,name=attr(c,'name');
        if(n==='element'||n==='attribute')declare(c,n,prefix,1);
        else if(['complexType','simpleType','group','attributeGroup'].includes(n)){
          const d=detail(c);
          row({component:n,parent:prefix,name,type:'',min:'',max:'',use:'',base:d.base,values:d.values,doc:documentation(c)});
          if(n!=='simpleType')walk(c,prefix?prefix+'/'+name:name,1);
        }else if(n==='redefine'||n==='override')top(c,prefix);
      }
    };
    top(schema,'');
    return {targetNamespace:attr(schema,'targetNamespace'),imports:kids(schema,XS).filter(c=>['import','include','redefine','override'].includes(c.localName)).map(c=>({kind:c.localName,namespace:attr(c,'namespace'),location:attr(c,'schemaLocation')}))};
  }
  // ---------- WSDL 1.1 ----------
  const local=q=>q.slice(q.indexOf(':')+1);
  function wsdl(root){
    const all=name=>kids(root,WSDL,name),doc=el=>clean(kids(el,WSDL,'documentation')[0]?.textContent);
    const byName=list=>new Map(list.map(x=>[attr(x,'name'),x]));
    const messages=byName(all('message')),ports=byName(all('portType')),bindings=byName(all('binding'));
    const parts=q=>{const m=messages.get(local(q));return kids(m,WSDL,'part').map(p=>({name:attr(p,'name'),element:attr(p,'element'),type:attr(p,'type')}));};
    const operations=[],usedPorts=new Set(),usedBindings=new Set();
    const list=(service,port,address,protocol,binding,portType)=>{
      usedPorts.add(attr(portType,'name'));
      for(const op of kids(portType,WSDL,'operation')){
        const name=attr(op,'name'),input=kids(op,WSDL,'input')[0],output=kids(op,WSDL,'output')[0];
        const bound=kids(binding,WSDL,'operation').find(o=>attr(o,'name')===name);
        const soap=[...(bound?.children||[])].find(c=>SOAP[c.namespaceURI]&&c.localName==='operation');
        operations.push({service,port,address,protocol,binding:attr(binding,'name'),port_type:attr(portType,'name'),operation:name,soap_action:attr(soap,'soapAction'),
          input_message:local(attr(input,'message')),input:parts(attr(input,'message')),output_message:local(attr(output,'message')),output:parts(attr(output,'message')),
          faults:kids(op,WSDL,'fault').map(f=>attr(f,'name')),documentation:doc(op)});
        if(operations.length>50000)bad('This service description is too large to list here.');
      }
    };
    const protocolOf=binding=>{const b=[...(binding?.children||[])].find(c=>SOAP[c.namespaceURI]&&c.localName==='binding');return b?SOAP[b.namespaceURI]:'';};
    const services=all('service').map(s=>({name:attr(s,'name'),documentation:doc(s),ports:kids(s,WSDL,'port').map(p=>{
      const binding=bindings.get(local(attr(p,'binding'))),where=[...p.children].find(c=>c.localName==='address');
      const info={name:attr(p,'name'),binding:local(attr(p,'binding')),address:attr(where,'location'),protocol:protocolOf(binding)};
      if(binding){usedBindings.add(attr(binding,'name'));const pt=ports.get(local(attr(binding,'type')));if(pt)list(attr(s,'name'),info.name,info.address,info.protocol,binding,pt);}
      return info;
    })}));
    // operations that no service exposes still belong in the list
    for(const [name,binding] of bindings)if(!usedBindings.has(name)){const pt=ports.get(local(attr(binding,'type')));if(pt)list('','','',protocolOf(binding),binding,pt);}
    for(const [name,pt] of ports)if(!usedPorts.has(name))list('','','','',null,pt);
    const rows=[];
    for(const types of all('types'))for(const schema of kids(types,XS,'schema'))xsd(schema,rows);
    return {targetNamespace:attr(root,'targetNamespace'),documentation:doc(root),services,operations,imports:all('import').map(i=>({namespace:attr(i,'namespace'),location:attr(i,'location')})),types:rows};
  }
  window.ConvertXsd=async function(file,target){
    const root=await read(file),isWsdl=/\.wsdl$/i.test(file.name);
    let data,table;
    if(isWsdl){
      if(root.namespaceURI==='http://www.w3.org/ns/wsdl')bad('This is WSDL 2.0, which is not supported. WSDL 1.1 files are.');
      if(root.namespaceURI!==WSDL||root.localName!=='definitions')bad('This is not a WSDL file.');
      data=wsdl(root);
      const flat=p=>p.map(x=>x.name+': '+(x.element||x.type)).join('; ');
      table=[['service','port','protocol','address','operation','soap_action','input_message','input_parts','output_message','output_parts','faults','documentation'],...data.operations.map(o=>[o.service,o.port,o.protocol,o.address,o.operation,o.soap_action,o.input_message,flat(o.input),o.output_message,flat(o.output),o.faults.join('; '),o.documentation])];
      if(table.length===1&&target==='csv')bad('This WSDL declares no operations. The JSON option shows its types and imports.');
    }else{
      if(root.namespaceURI!==XS||root.localName!=='schema')bad('This is not a W3C XML Schema file.');
      const rows=[],info=xsd(root,rows);
      data={...info,components:rows};
      table=[['component','parent','name','type','min_occurs','max_occurs','use','base','allowed_values','documentation'],...rows.map(r=>[r.component,r.parent,r.name,r.type,r.min,r.max,r.use,r.base,r.values.join(' | '),r.doc])];
      if(table.length===1&&target==='csv')bad('This schema declares no elements or types of its own. The JSON option lists what it imports.');
    }
    if(target==='json')return new Blob([JSON.stringify(data,null,2)],{type:'application/json'});
    const cell=v=>{let s=String(v??'');if(/^[=+\-@\t\r]/.test(s)&&!/^-?\d+(\.\d+)?$/.test(s))s="'"+s;return /[",\r\n]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s;};
    return new Blob([table.map(r=>r.map(cell).join(',')).join('\r\n')+'\r\n'],{type:'text/csv'});
  };
})();
