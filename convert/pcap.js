// Network captures (.pcap, .pcapng, .cap) to a packet list, read on this device
(function(){
  const LIMIT=60*1024*1024, MAX=200000;
  const bad=m=>{throw Error(m||'This capture file is damaged or cut off.');};
  const cell=v=>{v=String(v??'');if(/^[=+\-@\t\r]/.test(v))v="'"+v;return /[",\r\n]/.test(v)?'"'+v.replace(/"/g,'""')+'"':v;};
  function packets(b){
    const v=new DataView(b.buffer,b.byteOffset,b.byteLength),n=b.length,list=[];
    const push=(o,cap,orig,link,sec,frac,digits)=>{
      if(list.length>=MAX)bad('This capture has more than '+MAX+' packets, too many to read here.');
      list.push({data:b.subarray(o,o+cap),length:orig,link,time:sec===null?'':sec+(digits?'.'+String(frac).padStart(digits,'0'):'')});
    };
    if(n<24)bad('This is not a packet capture.');
    const m=v.getUint32(0);
    if(m===0x0a0d0d0a){
      let o=0,le=true,ifs=[];
      while(o+12<=n){
        let type=v.getUint32(o,le);
        if(v.getUint32(o)===0x0a0d0d0a){const bom=v.getUint32(o+8);if(bom===0x1a2b3c4d)le=false;else if(bom===0x4d3c2b1a)le=true;else bad();type=0x0a0d0d0a;ifs=[];}
        const len=v.getUint32(o+4,le);
        if(len<12||len%4||o+len>n)bad();
        const body=o+8,end=o+len-4;
        if(type===1){
          if(body+8>end)bad();
          const i={link:v.getUint16(body,le),snap:v.getUint32(body+4,le),unit:1000000n,offset:0n};
          for(let p=body+8;p+4<=end;){
            const code=v.getUint16(p,le),l=v.getUint16(p+2,le);if(!code||p+4+l>end)break;
            if(code===9&&l>=1){const r=b[p+4];i.unit=r&128?1n<<BigInt(r&127):10n**BigInt(r);}
            if(code===14&&l>=8)i.offset=v.getBigInt64(p+4,le);
            p+=4+l+(4-l%4)%4;
          }
          ifs.push(i);
        }else if(type===6||type===2){
          if(body+20>end)bad();
          const i=ifs[type===6?v.getUint32(body,le):v.getUint16(body,le)];if(!i)bad();
          const t=(BigInt(v.getUint32(body+4,le))<<32n)|BigInt(v.getUint32(body+8,le)),cap=v.getUint32(body+12,le);
          if(body+20+cap>end)bad();
          let digits=0;while(10n**BigInt(digits)<i.unit&&digits<12)digits++;
          push(body+20,cap,v.getUint32(body+16,le),i.link,t/i.unit+i.offset,(t%i.unit)*10n**BigInt(digits)/i.unit,digits);
        }else if(type===3){
          const i=ifs[0];if(!i||body+4>end)bad();
          const orig=v.getUint32(body,le);
          push(body+4,Math.min(orig,end-body-4,i.snap||orig),orig,i.link,null);
        }
        o+=len;
      }
      if(o!==n)bad();
    }else{
      let le,digits;
      if(m===0xa1b2c3d4){le=false;digits=6;}else if(m===0xd4c3b2a1){le=true;digits=6;}
      else if(m===0xa1b23c4d){le=false;digits=9;}else if(m===0x4d3cb2a1){le=true;digits=9;}
      else bad('This is not a packet capture, or it is a variant this page does not read.');
      const link=v.getUint32(20,le)&0xffff;
      for(let o=24;o<n;){
        if(o+16>n)bad();
        const cap=v.getUint32(o+8,le);if(o+16+cap>n)bad();
        push(o+16,cap,v.getUint32(o+12,le),link,v.getUint32(o,le),v.getUint32(o+4,le),digits);
        o+=16+cap;
      }
    }
    return list;
  }
  const u16=(d,o)=>d[o]<<8|d[o+1];
  const mac=(d,o)=>Array.from(d.subarray(o,o+6),x=>x.toString(16).padStart(2,'0')).join(':');
  const ip4=(d,o)=>d[o]+'.'+d[o+1]+'.'+d[o+2]+'.'+d[o+3];
  function ip6(d,o){
    const g=[];for(let i=0;i<16;i+=2)g.push(u16(d,o+i));
    let best=-1,size=1;
    for(let i=0;i<8;i++){let j=i;while(j<8&&!g[j])j++;if(j-i>size){best=i;size=j-i;}}
    const h=a=>a.map(x=>x.toString(16)).join(':');
    return best<0?h(g):h(g.slice(0,best))+'::'+h(g.slice(best+size));
  }
  function dns(d,r){
    if(d.length<17||!u16(d,4))return;
    const parts=[];
    for(let o=12;o<d.length&&d[o];){const l=d[o];if(l>63||o+1+l>d.length)return;parts.push(String.fromCharCode(...d.subarray(o+1,o+1+l)).replace(/[^!-~]/g,'?'));o+=1+l;}
    r.protocol='DNS';r.info=(d[2]&128?'Response ':'Query ')+(parts.join('.')||'.');
  }
  function transport(proto,d,r){
    if(proto===6&&d.length>=20){
      r.protocol='TCP';r.sourcePort=u16(d,0);r.destinationPort=u16(d,2);
      r.info=['FIN','SYN','RST','PSH','ACK','URG','ECE','CWR'].filter((f,i)=>d[13]>>i&1).join(' ');
      const p=d.subarray((d[12]>>4)*4);
      const head=String.fromCharCode(...p.subarray(0,300)).split(/\r?\n/)[0];
      if(/^(GET|POST|PUT|DELETE|HEAD|OPTIONS|PATCH|CONNECT) \S+ HTTP\/\d|^HTTP\/\d(\.\d)? \d{3}/.test(head)){r.protocol='HTTP';r.info=head.replace(/[^ -~]/g,'?');}
    }else if(proto===17&&d.length>=8){
      r.protocol='UDP';r.sourcePort=u16(d,0);r.destinationPort=u16(d,2);
      if([53,5353,5355].some(p=>p===r.sourcePort||p===r.destinationPort))dns(d.subarray(8),r);
    }else if((proto===1||proto===58)&&d.length>=2){r.protocol=proto===1?'ICMP':'ICMPv6';r.info='type '+d[0]+' code '+d[1];}
    else r.protocol={1:'ICMP',2:'IGMP',6:'TCP',17:'UDP',47:'GRE',50:'ESP',51:'AH',58:'ICMPv6',89:'OSPF',132:'SCTP'}[proto]||'IP protocol '+proto;
  }
  function network(type,d,r){
    if(type===0x0800&&d.length>=20&&d[0]>>4===4){
      const ihl=(d[0]&15)*4,total=u16(d,2);
      r.source=ip4(d,12);r.destination=ip4(d,16);
      if(u16(d,6)&0x1fff){r.protocol='IPv4';r.info='fragment of IP protocol '+d[9];return;}
      transport(d[9],d.subarray(ihl,total>=ihl?total:d.length),r);
    }else if(type===0x86dd&&d.length>=40&&d[0]>>4===6){
      r.source=ip6(d,8);r.destination=ip6(d,24);
      let next=d[6],o=40;const end=u16(d,4)?40+u16(d,4):d.length;
      while([0,43,44,60].includes(next)&&o+8<=d.length){
        if(next===44&&u16(d,o+2)&0xfff8){r.protocol='IPv6';r.info='fragment of IP protocol '+d[o];return;}
        const len=next===44?8:(d[o+1]+1)*8;next=d[o];o+=len;
      }
      transport(next,d.subarray(o,end),r);
    }else if(type===0x0806&&d.length>=28){
      r.protocol='ARP';r.source=ip4(d,14);r.destination=ip4(d,24);
      r.info=u16(d,6)===1?'who has '+r.destination:u16(d,6)===2?r.source+' is at '+mac(d,8):'operation '+u16(d,6);
    }else if(type===0x888e&&d.length>=4){r.protocol='EAPOL';r.info={0:'EAP packet',1:'Start',2:'Logoff',3:'Key'}[d[1]]||'type '+d[1];
    }else r.protocol='Ethertype 0x'+type.toString(16).padStart(4,'0');
  }
  const MGMT=['Association request','Association response','Reassociation request','Reassociation response','Probe request','Probe response','Timing advertisement','','Beacon','ATIM','Disassociation','Authentication','Deauthentication','Action','Action no ack'];
  function ssid(d,o){
    for(;o+2<=d.length;o+=2+d[o+1])if(d[o]===0){
      const name=d.subarray(o+2,o+2+d[o+1]);
      return name.some(c=>c)?'SSID '+new TextDecoder().decode(name).replace(/[\x00-\x1f\x7f]/g,'?'):'hidden SSID';
    }
    return '';
  }
  // Wi-Fi frames, as written by monitor-mode captures
  function wifi(d,r){
    r.protocol='802.11';
    if(d.length<10){r.info='short frame';return;}
    const type=d[0]>>2&3,sub=d[0]>>4,flags=d[1],addr=o=>d.length>=o+6?mac(d,o):'';
    r.destination=addr(4);r.source=addr(10);
    if(type===0){
      const name=MGMT[sub]||'Management frame',fixed={0:4,2:10,4:0,5:12,8:12}[sub];
      r.info=name+(fixed!==undefined&&!(flags&64)?' '+ssid(d,24+(flags&128?4:0)+fixed):'');r.info=r.info.trim();
    }else if(type===1){
      r.info={8:'Block ack request',9:'Block ack',10:'PS-Poll',11:'RTS',12:'CTS',13:'Ack',14:'CF-End'}[sub]||'Control frame';
      if(sub===12||sub===13)r.source='';
    }else if(type===2){
      const ds=flags&3;
      if(ds===1)r.destination=addr(16);else if(ds===2)r.source=addr(16);else if(ds===3){r.destination=addr(16);r.source=addr(24);}
      let o=24+(ds===3?6:0);
      if(sub&8){o+=2;if(flags&128)o+=4;}
      if(sub&4){r.info='Null data';return;}
      if(flags&64){r.info='Encrypted data';return;}
      if(d.length>=o+8&&d[o]===0xaa&&d[o+1]===0xaa&&d[o+2]===3){r.protocol='';r.info='';network(u16(d,o+6),d.subarray(o+8),r);if(!r.protocol)r.protocol='802.11';}
      else r.info='Data';
    }else r.info='Extension frame';
  }
  function describe(p){
    const d=p.data,r={source:'',destination:'',protocol:'',sourcePort:'',destinationPort:'',info:''};
    const byVersion=x=>x[0]>>4===6?0x86dd:0x0800;
    if(p.link===1&&d.length>=14){
      r.source=mac(d,6);r.destination=mac(d,0);
      let type=u16(d,12),o=14;
      while((type===0x8100||type===0x88a8)&&o+4<=d.length){type=u16(d,o+2);o+=4;}
      if(type<=1500)r.protocol='802.3';else network(type,d.subarray(o),r);
    }else if(p.link===113&&d.length>=16)network(u16(d,14),d.subarray(16),r);
    else if(p.link===276&&d.length>=20)network(u16(d,0),d.subarray(20),r);
    else if(p.link===101||p.link===12||p.link===228||p.link===229){if(d.length)network(byVersion(d),d,r);}
    else if((p.link===0||p.link===108)&&d.length>=4)network(byVersion(d.subarray(4)),d.subarray(4),r);
    else if(p.link===105)wifi(d,r);
    else if(p.link===119&&d.length>=8){const skip=new DataView(d.buffer,d.byteOffset,d.byteLength).getUint32(4,d[0]!==0);if(skip>=8&&skip<=d.length)wifi(d.subarray(skip),r);}
    else if(p.link===127&&d.length>=8){const skip=d[2]|d[3]<<8;if(skip>=8&&skip<=d.length)wifi(d.subarray(skip),r);}
    else r.protocol='link type '+p.link;
    return r;
  }
  window.ConvertPcap=async function(file,target){
    if(file.size>LIMIT)bad('This capture is too large to read here.');
    const b=new Uint8Array(await file.arrayBuffer());
    if(b[0]===31&&b[1]===139)bad('This capture is gzip-compressed. Unpack it first.');
    const list=packets(b);
    if(!list.length)bad('This capture has no packets.');
    const rows=list.map((p,i)=>({number:i+1,time:p.time,...describe(p),length:p.length,captured:p.data.length}));
    if(target==='json')return new Blob([JSON.stringify({packets:rows},null,1)],{type:'application/json'});
    const cols=['number','time','source','destination','protocol','sourcePort','destinationPort','length','captured','info'];
    return new Blob([[cols,...rows.map(r=>cols.map(c=>r[c]))].map(r=>r.map(cell).join(',')).join('\r\n')+'\r\n'],{type:'text/csv'});
  };
})();
