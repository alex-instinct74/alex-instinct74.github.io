/* Prusa binary G-code (.bgcode) decoder.
   Container per libbgcode spec v1: GCDE header, then typed blocks.
   G-code blocks may be Heatshrink- (window 11/12, lookahead 4) or Deflate-compressed
   and optionally MeatPack-encoded. All processing is local to this page. */
var Bgcode = (function(){
"use strict";

function crc32(bytes){
  var t = crc32.table;
  if(!t){
    t = new Uint32Array(256);
    for(var n=0;n<256;n++){
      var c=n;
      for(var k=0;k<8;k++) c = (c&1) ? (0xEDB88320 ^ (c>>>1)) : (c>>>1);
      t[n]=c>>>0;
    }
    crc32.table=t;
  }
  var crc=0xFFFFFFFF;
  for(var i=0;i<bytes.length;i++) crc = t[(crc ^ bytes[i]) & 0xFF] ^ (crc>>>8);
  return (crc ^ 0xFFFFFFFF)>>>0;
}

/* All-at-once port of the reference heatshrink decoder (MSB-first bit stream). */
function heatshrinkDecode(input, windowBits, lookaheadBits){
  var mask=(1<<windowBits)-1;
  var win=new Uint8Array(1<<windowBits);
  var head=0;
  var out=[];
  var pos=0, bitIndex=0, cur=0;
  function getBits(count){
    var acc=0;
    for(var i=0;i<count;i++){
      if(bitIndex===0){
        if(pos>=input.length) return null;
        cur=input[pos++];
        bitIndex=0x80;
      }
      acc<<=1;
      if(cur & bitIndex) acc|=1;
      bitIndex>>=1;
    }
    return acc;
  }
  for(;;){
    var tag=getBits(1);
    if(tag===null) break; // end of stream; up to 7 padding bits may follow the last item
    if(tag===1){
      var b=getBits(8);
      if(b===null) break;
      win[head++ & mask]=b;
      out.push(b);
    } else {
      var index, count, v;
      if(windowBits>8){
        var msb=getBits(windowBits-8); if(msb===null) break;
        v=getBits(8); if(v===null) break;
        index=((msb<<8)|v)+1;
      } else {
        v=getBits(windowBits); if(v===null) break;
        index=v+1;
      }
      if(lookaheadBits>8){
        var cmsb=getBits(lookaheadBits-8); if(cmsb===null) break;
        v=getBits(8); if(v===null) break;
        count=((cmsb<<8)|v)+1;
      } else {
        v=getBits(lookaheadBits); if(v===null) break;
        count=v+1;
      }
      if(index>head && head < (1<<windowBits)) throw new Error("Corrupt compressed data (bad back-reference).");
      for(var i=0;i<count;i++){
        var b2=win[(head-index) & mask];
        win[head & mask]=b2; head++;
        out.push(b2);
      }
    }
  }
  return Uint8Array.from(out);
}

function inflate(bytes){
  if(typeof DecompressionStream !== "function")
    return Promise.reject(new Error("This browser cannot decompress that .bgcode file."));
  var ds=new DecompressionStream("deflate");
  return new Response(new Blob([bytes]).stream().pipeThrough(ds)).arrayBuffer()
    .then(function(buf){ return new Uint8Array(buf); });
}

/* MeatPack decode (port of libbgcode's unbinarize): strips packing, restores spaces
   before G-line parameters, collapses doubled newlines. */
function unbinarize(src){
  var TBL="0123456789. \nGX";
  var PARAMS={X:1,Y:1,Z:1,E:1,F:1,I:1,J:1,R:1,S:1,G:1,P:1,W:1,H:1,C:1,A:1};
  var unbinarizing=false, nospace=false, cmdActive=false, cmdCount=0;
  var charBuf=0, fullCharQueue=0, addSpace=false;
  var out=[];
  function getChar(v){ return v===11 ? (nospace ? 'E' : ' ') : TBL[v]; }
  function handleRx(codes, c){
    if(unbinarizing){
      if(fullCharQueue>0){
        codes.push(c);
        if(charBuf>0){ codes.push(charBuf); charBuf=0; }
        fullCharQueue--;
      } else {
        var lo=c&0xF, hi=(c>>4)&0xF;
        var nextFirst=lo===0xF, nextSecond=hi===0xF;
        var b0=nextFirst ? null : getChar(lo);
        var b1=nextSecond ? null : getChar(hi);
        if(nextFirst){
          fullCharQueue++;
          if(nextSecond) fullCharQueue++;
          else charBuf=b1.charCodeAt(0);
        } else {
          codes.push(b0.charCodeAt(0));
          if(b0!=='\n'){
            if(nextSecond) fullCharQueue++;
            else codes.push(b1.charCodeAt(0));
          }
        }
      }
    } else {
      codes.push(c);
    }
  }
  for(var i=0;i<src.length;i++){
    var cBin=src[i];
    if(cBin===0xFF){
      if(cmdCount>0){ cmdActive=true; cmdCount=0; }
      else cmdCount++;
    } else if(cmdActive){
      if(cBin===251) unbinarizing=true;        // EnablePacking
      else if(cBin===250) unbinarizing=false;  // DisablePacking
      else if(cBin===247) nospace=true;        // EnableNoSpaces
      else if(cBin===246) nospace=false;       // DisableNoSpaces
      else if(cBin===249) unbinarizing=false;  // ResetAll
      cmdActive=false;
    } else {
      if(cmdCount>0){
        var esc=[]; handleRx(esc,0xFF); cmdCount=0;
        drain(esc);
      }
      var codes=[]; handleRx(codes,cBin);
      drain(codes);
      continue;
    }
    // command bytes emit nothing, but a pending single 0xFF before a command is invalid; ignore
    if(cmdCount>0 && !cmdActive){ /* lone signal byte before command: kept pending */ }
  }
  function drain(codes){
    for(var j=0;j<codes.length;j++){
      var code=codes[j], ch=String.fromCharCode(code), newLine=false;
      if(ch==='G' && (out.length===0 || out[out.length-1]===10)){ addSpace=true; newLine=true; }
      else if(ch==='\n' || ch===' ') addSpace=false;
      if(!newLine && addSpace && PARAMS[ch]) out.push(32);
      if(ch!=='\n' || out.length===0 || out[out.length-1]!==10) out.push(code);
    }
  }
  return new TextDecoder().decode(Uint8Array.from(out));
}

async function decode(buffer){
  var bytes=new Uint8Array(buffer);
  if(bytes.length<10) throw new Error("Too small to be a .bgcode file.");
  var dv=new DataView(buffer);
  if(dv.getUint32(0,true)!==0x45444347) throw new Error("Not a Prusa binary G-code (.bgcode) file.");
  var version=dv.getUint32(4,true);
  if(version>1) throw new Error("This .bgcode format version ("+version+") is newer than this tool supports.");
  var checksumType=dv.getUint16(8,true);
  if(checksumType>1) throw new Error("Unsupported .bgcode checksum type.");
  var off=10, parts=[], leading=[], trailing=[], gcodeBlocks=0;
  while(off<bytes.length){
    if(off+8>bytes.length) throw new Error("Truncated .bgcode block header.");
    var blockStart=off;
    var type=dv.getUint16(off,true), comp=dv.getUint16(off+2,true), usize=dv.getUint32(off+4,true); off+=8;
    var csize=usize;
    if(comp!==0){
      if(off+4>bytes.length) throw new Error("Truncated .bgcode block header.");
      csize=dv.getUint32(off,true); off+=4;
    }
    if(type>5) throw new Error("Unsupported .bgcode block type ("+type+").");
    if(comp>3) throw new Error("Unsupported .bgcode compression ("+comp+").");
    if(usize>256*1024*1024 || csize>bytes.length) throw new Error("Invalid .bgcode block size.");
    var paramSize=type===5 ? 6 : 2;
    var enc=type===5 ? 0 : dv.getUint16(off,true);
    off+=paramSize;
    if(off+csize>bytes.length) throw new Error("Truncated .bgcode block data.");
    var data=bytes.subarray(off,off+csize); off+=csize;
    if(checksumType===1){
      if(off+4>bytes.length) throw new Error("Truncated .bgcode checksum.");
      var stored=dv.getUint32(off,true); off+=4;
      var actual=crc32(bytes.subarray(blockStart, blockStart+(comp===0?8:12)+paramSize+csize));
      if(actual!==stored) throw new Error("This .bgcode file is corrupted (checksum mismatch).");
    }
    if(type===1){
      gcodeBlocks++;
      var raw;
      if(comp===0) raw=data;
      else if(comp===1) raw=await inflate(data);
      else raw=heatshrinkDecode(data, comp===2?11:12, 4);
      if(raw.length!==usize) throw new Error("Decompressed size mismatch; the file may be corrupted.");
      if(enc===1 || enc===2) parts.push(unbinarize(raw));
      else if(enc===0) parts.push(new TextDecoder().decode(raw));
      else throw new Error("Unsupported .bgcode G-code encoding ("+enc+").");
    } else if(enc===0 && (type===0 || type===2 || type===3 || type===4)){
      // INI metadata blocks: re-emit as G-code comments, like the reference converter,
      // so the rebuild picks up details such as the configured layer height.
      var meta;
      if(comp===0) meta=data;
      else if(comp===1) meta=await inflate(data);
      else meta=heatshrinkDecode(data, comp===2?11:12, 4);
      if(meta.length===usize){
        var ini=new TextDecoder().decode(meta).split(/\r\n?|\n/).filter(function(l){ return l.trim(); })
          .map(function(l){
            var pm=/^Producer\s*=\s*(.*)$/i.exec(l);
            return pm ? "; generated by " + pm[1].trim() : "; " + l;
          }).join("\n");
        if(type===2) trailing.push("\n; prusaslicer_config = begin\n" + ini + "\n; prusaslicer_config = end\n");
        else leading.push(ini + "\n");
      }
    }
  }
  if(!gcodeBlocks) throw new Error("No G-code blocks found in this .bgcode file.");
  return leading.join("") + parts.join("") + trailing.join("");
}

return { decode:decode, _heatshrinkDecode:heatshrinkDecode, _unbinarize:unbinarize };
})();

// Reconstruct deposited paths as capped, overlapping beads, not the original mesh.
const ReverseGcode = (() => {
  const maxFile=24*1024*1024,maxBeads=80000, width=0.45, sides=8, facesPerBead=4*sides-4;
  const num='[-+]?(?:\\d+(?:\\.\\d*)?|\\.\\d+)';
  const arg=new RegExp('([A-Z])\\s*('+num+')','gy');
  const bad=(msg,line)=>{throw Error(msg+(line?` (line ${line})`:''));};
  function paths(text){
    if(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffd]/.test(text))bad('Use plain-text G-code, not binary .bgcode.');
    const rows=text.split(/\r\n?|\n/);let xyz=[NaN,NaN,NaN],off=[0,0,0],e=0,debt=0,abs=true,absE=null,tool=null,nominal=0;
    const deposits=[],heights=new Set();
    for(let i=0;i<rows.length;i++){
      const raw=rows[i], layer=/^;\s*(?:layer_height|layer height)\s*[:=]\s*(\d+(?:\.\d+)?)/i.exec(raw);
      if(layer&&Number(layer[1])>=.04&&Number(layer[1])<=1)nominal=Number(layer[1]);
      let l=raw.split(';',1)[0].replace(/\([^()]*\)/g,' ').trim().toUpperCase().replace(/^N\d+\s*/,'').replace(/\s*\*\d+$/,'');
      if(!l||l==='%')continue;
      const m=/^([GMT])(\d+(?:\.\d+)?)/.exec(l);
      if(!m)bad('Unrecognized command; use standard FDM slicer G-code',i+1);
      const kind=m[1], c=Number(m[2]);l=l.slice(m[0].length).trim();
      if(kind==='T'){if(tool===null)tool=c;else if(tool!==c)bad('Multiple tools are not supported',i+1);continue;}
      if(kind==='M'){
        if(c===82||c===83){absE=c===82;continue;}
        if(c===200){if(/(?:^|\s)D\s*0(?:\.0*)?(?:\s|$)/.test(l)&&!/(?:^|\s)S\s*1(?:\s|$)/.test(l))continue;bad('Volumetric extrusion is not supported',i+1);}
        if([6,92,132,163,164,165,218,221.1,290,428,600,605,808,900.1].includes(c))bad('This geometry-changing machine command is not supported',i+1);
        continue;
      }
      if(c===20||c===2||c===3||c===5||c===10||c===11)bad('Inches, curved moves and firmware retraction are not supported. Export straight moves in millimeters',i+1);
      if(c===21||c===4||c===29||c===80)continue;
      if(c===90||c===91){abs=c===90;absE=null;continue;}
      if(c===28){const axes=[...'XYZ'].map(k=>l.includes(k));xyz=xyz.map((x,a)=>axes[a]||!axes.some(Boolean)?NaN:x);off=off.map((x,a)=>axes[a]||!axes.some(Boolean)?0:x);continue;}
      if(![0,1,92].includes(c))bad('Unsupported motion or coordinate command',i+1);
      const args=Object.create(null);while(l.length){arg.lastIndex=0;const a=arg.exec(l);if(!a||!['X','Y','Z','E','F'].includes(a[1])||a[1] in args)bad('Unrecognized motion parameter',i+1);const v=Number(a[2]);if(!Number.isFinite(v)||Math.abs(v)>1000000)bad('Invalid motion value',i+1);args[a[1]]=v;l=l.slice(arg.lastIndex).trimStart();}
      if(c===92){for(const [a,k] of [...'XYZ'].entries())if(k in args){if(!Number.isFinite(xyz[a]))bad('Cannot reset an unknown axis',i+1);off[a]=xyz[a]-args[k];}if('E' in args)e=args.E;continue;}
      const next=[...'XYZ'].map((k,a)=>k in args?(abs?args[k]+off[a]:xyz[a]+args[k]):xyz[a]);
      const ea=absE===null?abs:absE;let delta='E' in args?(ea?args.E-e:args.E):0;e+=delta;
      if(delta<0)debt-=delta;else if(delta>0){
        const paid=Math.min(delta,debt);debt-=paid;
        const moved='X' in args||'Y' in args;
        if(delta-paid>1e-7&&moved){
          if(![...xyz,...next].every(Number.isFinite))bad('Extrusion starts before XYZ position is known',i+1);
          if(Math.abs(next[2]-xyz[2])>.002)bad('Nonplanar extrusion is not supported',i+1);
          const t=paid/delta, x=xyz[0]+t*(next[0]-xyz[0]),y=xyz[1]+t*(next[1]-xyz[1]);
          if(Math.hypot(next[0]-x,next[1]-y)>1e-5){
            const z=Math.round(next[2]*1000)/1000;heights.add(z);deposits.push([x,y,next[0],next[1],z]);
            if(deposits.length>maxBeads)bad('This file has more than 80,000 extrusion segments. Try a smaller print.');
          }
        }
      }
      xyz=next;
    }
    if(!deposits.length)bad('No supported extrusion moves found. Use text G-code from a filament printer.');
    const zs=[...heights].sort((a,b)=>a-b),ds=zs.slice(1).map((z,i)=>z-zs[i]).filter(d=>d>=.04&&d<=1).sort((a,b)=>a-b);
    const typical=nominal||(ds.length?ds[Math.floor(ds.length/2)]:.2);
    const layers=new Map(zs.map((z,i)=>{const h=i?z-zs[i-1]:z;return [z,h>=.04&&h<=1?h:typical];}));
    return {deposits,layers};
  }
  function stl(model){
    const triangles=model.deposits.length*facesPerBead,out=new ArrayBuffer(84+triangles*50), d=new DataView(out);
    new Uint8Array(out).set(new TextEncoder().encode('Convert: deposited-path approximation, not the original model'));
    d.setUint32(80,triangles,true);let o=84;
    function tri(a,b,c){const u=b.map((x,i)=>x-a[i]),v=c.map((x,i)=>x-a[i]),n=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]],s=Math.hypot(...n)||1;[...n.map(x=>x/s),...a,...b,...c].forEach((x,i)=>d.setFloat32(o+i*4,x,true));o+=50;}
    for(const [x,y,nx,ny,z] of model.deposits){
      const len=Math.hypot(nx-x,ny-y),ux=(nx-x)/len,uy=(ny-y)/len,r=width/2,h=model.layers.get(z),mid=z-h/2,a=[],b=[];
      // A small cap overlap closes visible gaps at corners. Individual beads are closed shells.
      const overlap=Math.min(r/3,len/4);
      for(let k=0;k<sides;k++){
        const angle=k*Math.PI*2/sides, side=r*Math.cos(angle),zz=mid+h/2*Math.sin(angle);
        a.push([x-ux*overlap-uy*side,y-uy*overlap+ux*side,zz]);b.push([nx+ux*overlap-uy*side,ny+uy*overlap+ux*side,zz]);
      }
      for(let k=0;k<sides;k++){const q=(k+1)%sides;tri(a[k],a[q],b[q]);tri(a[k],b[q],b[k]);}
      for(let k=1;k<sides-1;k++){tri(a[0],a[k+1],a[k]);tri(b[0],b[k],b[k+1]);}
    }
    return new Blob([out],{type:'model/stl'});
  }
  return {paths,stl,maxFile};
})();

/* Mesh parse/write: STL (ascii+binary), OBJ, PLY (ascii+binary LE), OFF.
   Model: { pos: Float32Array triangle soup (9 floats/tri) } */
var Mesh = (function(){
  "use strict";

  function parseSTL(buf){
    var u8 = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
    // binary check: length == 84 + 50*count
    if (u8.length >= 84) {
      var dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
      var count = dv.getUint32(80, true);
      if (84 + count * 50 === u8.length) {
        var pos = new Float32Array(count * 9);
        for (var i = 0; i < count; i++) {
          var o = 84 + i * 50;
          for (var v = 0; v < 9; v++) pos[i*9+v] = dv.getFloat32(o + 12 + v*4, true);
        }
        return { pos: pos };
      }
    }
    // ascii
    var text = new TextDecoder().decode(u8);
    if (!/^\s*solid/i.test(text)) throw new Error("Not a valid STL file.");
    var verts = [];
    var re = /vertex\s+([+-]?[\d.eE+-]+)\s+([+-]?[\d.eE+-]+)\s+([+-]?[\d.eE+-]+)/g;
    var m;
    while ((m = re.exec(text))) {
      verts.push(parseFloat(m[1]), parseFloat(m[2]), parseFloat(m[3]));
    }
    if (!verts.length || verts.length % 9) throw new Error("Not a valid STL file.");
    return { pos: new Float32Array(verts) };
  }

  function parseOBJ(text){
    var verts = [], out = [];
    var lines = text.split(/\r?\n/);
    for (var li = 0; li < lines.length; li++) {
      var line = lines[li].split("#",1)[0].trim().replace(/\s+/, " ");
      if (line.startsWith("v ")) {
        var p = line.slice(2).trim().split(/\s+/);
        if (p.length < 3) throw new Error("Bad OBJ vertex on line " + (li+1));
        verts.push(parseFloat(p[0]), parseFloat(p[1]), parseFloat(p[2]));
      } else if (line.startsWith("f ")) {
        var parts = line.slice(2).trim().split(/\s+/);
        if (parts.length < 3) throw new Error("Bad OBJ face on line " + (li+1));
        var idx = parts.map(function(tok){
          var n = Number(tok.split("/")[0]);
          if (!Number.isInteger(n) || !n) throw new Error("Bad OBJ face index on line " + (li+1));
          return n < 0 ? verts.length/3 + n : n - 1;
        });
        for (var i = 1; i + 1 < idx.length; i++) {
          [0, i, i+1].forEach(function(k){
            var b = idx[k] * 3;
            out.push(verts[b], verts[b+1], verts[b+2]);
          });
        }
      }
    }
    if (!out.length) throw new Error("No faces found in OBJ file.");
    return { pos: new Float32Array(out) };
  }

  function parseOFF(text){
    var clean = text.split(/\r?\n/).map(function(l){ return l.replace(/#.*/, "").trim(); })
      .filter(function(l){ return l.length; });
    var i = 0;
    var hdr = clean[i++];
    if (!/^OFF/.test(hdr)) throw new Error("Not a valid OFF file.");
    var rest = hdr.length > 3 ? hdr.slice(3).trim() : null;
    var counts = rest ? rest.split(/\s+/) : clean[i++].split(/\s+/);
    var nv = +counts[0], nf = +counts[1];
    var verts = [];
    for (var v = 0; v < nv; v++) {
      var p = clean[i++].split(/\s+/);
      verts.push(+p[0], +p[1], +p[2]);
    }
    var out = [];
    for (var f = 0; f < nf; f++) {
      var fp = clean[i++].split(/\s+/).map(Number);
      var n = fp[0];
      for (var k = 1; k + 1 < n; k++) {
        [fp[1], fp[1+k], fp[1+k+1]].forEach(function(ix){
          out.push(verts[ix*3], verts[ix*3+1], verts[ix*3+2]);
        });
      }
    }
    if (!out.length) throw new Error("No faces found in OFF file.");
    return { pos: new Float32Array(out) };
  }

  var PLY_SCALARS = { char:1, int8:1, uchar:1, uint8:1, short:2, int16:2, ushort:2, uint16:2, int:4, int32:4, uint:4, uint32:4, float:4, float32:4, double:8, float64:8 };

  function parsePLY(buf){
    var u8 = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
    // find end_header
    var headEnd = -1, scan = Math.min(u8.length, 65536);
    var dec = "";
    for (var i = 0; i < scan; i++) dec += String.fromCharCode(u8[i]);
    var m = /end_header\r?\n/.exec(dec);
    if (!m || !/^ply\r?\n/.test(dec)) throw new Error("Not a valid PLY file.");
    headEnd = m.index + m[0].length;
    var head = dec.slice(0, headEnd).split(/\r?\n/);
    var format = "ascii";
    var elements = [];
    var cur = null;
    head.forEach(function(l){
      var p = l.trim().split(/\s+/);
      if (p[0] === "format") format = p[1];
      else if (p[0] === "element") { cur = { name: p[1], count: +p[2], props: [] }; elements.push(cur); }
      else if (p[0] === "property" && cur) {
        if (p[1] === "list") cur.props.push({ list: true, countType: p[2], type: p[3], name: p[4] });
        else cur.props.push({ list: false, type: p[1], name: p[2] });
      }
    });
    if (elements.some(el => !Number.isInteger(el.count) || el.count < 0 || el.count > u8.length || !el.props.length || el.props.some(pr => !Object.hasOwn(PLY_SCALARS, pr.type) || (pr.list && !Object.hasOwn(PLY_SCALARS, pr.countType))))) throw new Error("Invalid PLY header.");
    function listSize(n, left){ if (!Number.isSafeInteger(n) || n < 0 || n > left) throw new Error("Invalid PLY list."); return n; }
    var verts = [], out = [];

    function readScalarBin(dv, off, type, le){
      switch (type) {
        case "char": case "int8": return dv.getInt8(off);
        case "uchar": case "uint8": return dv.getUint8(off);
        case "short": case "int16": return dv.getInt16(off, le);
        case "ushort": case "uint16": return dv.getUint16(off, le);
        case "int": case "int32": return dv.getInt32(off, le);
        case "uint": case "uint32": return dv.getUint32(off, le);
        case "float": case "float32": return dv.getFloat32(off, le);
        case "double": case "float64": return dv.getFloat64(off, le);
      }
      throw new Error("Unsupported PLY type " + type);
    }

    if (format === "ascii") {
      var body = new TextDecoder().decode(u8.subarray(headEnd));
      var toks = body.trim().split(/\s+/);
      var ti = 0;
      elements.forEach(function(el){
        for (var e = 0; e < el.count; e++) {
          if (el.name === "vertex") {
            var rec = {};
            el.props.forEach(function(pr){
              if (pr.list) { var n = +toks[ti++]; listSize(n, toks.length-ti); for (var j=0;j<n;j++) ti++; }
              else rec[pr.name] = parseFloat(toks[ti++]);
            });
            verts.push(rec.x, rec.y, rec.z);
          } else if (el.name === "face") {
            var faceIdx = [];
            el.props.forEach(function(pr){
              if (pr.list) {
                var n2 = +toks[ti++]; listSize(n2, toks.length-ti);
                for (var j2 = 0; j2 < n2; j2++) {
                  var val = +toks[ti++];
                  if (pr.name === "vertex_indices" || pr.name === "vertex_index") faceIdx.push(val);
                }
              } else ti++;
            });
            for (var k = 1; k + 1 < faceIdx.length; k++) {
              [faceIdx[0], faceIdx[k], faceIdx[k+1]].forEach(function(ix){
                out.push(verts[ix*3], verts[ix*3+1], verts[ix*3+2]);
              });
            }
          } else {
            // skip unknown element
            for (var s = 0; s < el.props.length; s++) {
              var pr2 = el.props[s];
              if (pr2.list) { var n3 = +toks[ti++]; listSize(n3, toks.length-ti); ti += n3; } else ti++;
            }
          }
        }
      });
    } else if (format === "binary_little_endian" || format === "binary_big_endian") {
      var le = format === "binary_little_endian";
      var dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
      var off = headEnd;
      elements.forEach(function(el){
        for (var e = 0; e < el.count; e++) {
          if (el.name === "vertex") {
            var x, y, z;
            el.props.forEach(function(pr){
              if (pr.list) {
                var n = readScalarBin(dv, off, pr.countType, le); off += PLY_SCALARS[pr.countType]; listSize(n, (u8.length-off) / PLY_SCALARS[pr.type]);
                off += n * PLY_SCALARS[pr.type];
              } else {
                var val = readScalarBin(dv, off, pr.type, le); off += PLY_SCALARS[pr.type];
                if (pr.name === "x") x = val; else if (pr.name === "y") y = val; else if (pr.name === "z") z = val;
              }
            });
            verts.push(x, y, z);
          } else if (el.name === "face") {
            var faceIdx = [];
            el.props.forEach(function(pr){
              if (pr.list) {
                var n2 = readScalarBin(dv, off, pr.countType, le); off += PLY_SCALARS[pr.countType]; listSize(n2, (u8.length-off) / PLY_SCALARS[pr.type]);
                for (var j2 = 0; j2 < n2; j2++) {
                  var val2 = readScalarBin(dv, off, pr.type, le); off += PLY_SCALARS[pr.type];
                  if (pr.name === "vertex_indices" || pr.name === "vertex_index") faceIdx.push(val2);
                }
              } else off += PLY_SCALARS[pr.type];
            });
            for (var k = 1; k + 1 < faceIdx.length; k++) {
              [faceIdx[0], faceIdx[k], faceIdx[k+1]].forEach(function(ix){
                out.push(verts[ix*3], verts[ix*3+1], verts[ix*3+2]);
              });
            }
          } else {
            el.props.forEach(function(pr){
              if (pr.list) {
                var n3 = readScalarBin(dv, off, pr.countType, le); off += PLY_SCALARS[pr.countType]; listSize(n3, (u8.length-off) / PLY_SCALARS[pr.type]);
                off += n3 * PLY_SCALARS[pr.type];
              } else off += PLY_SCALARS[pr.type];
            });
          }
        }
      });
    } else {
      throw new Error("Unsupported PLY format: " + format);
    }
    if (!out.length) throw new Error("No faces found in PLY file.");
    return { pos: new Float32Array(out) };
  }

  function writeSTLascii(mesh){
    var p = mesh.pos, n = p.length / 9;
    var lines = ["solid mesh"];
    for (var i = 0; i < n; i++) {
      var o = i * 9;
      var nx=0, ny=0, nz=0;
      var ux=p[o+3]-p[o], uy=p[o+4]-p[o+1], uz=p[o+5]-p[o+2];
      var vx=p[o+6]-p[o], vy=p[o+7]-p[o+1], vz=p[o+8]-p[o+2];
      nx=uy*vz-uz*vy; ny=uz*vx-ux*vz; nz=ux*vy-uy*vx;
      var l=Math.sqrt(nx*nx+ny*ny+nz*nz)||1;
      lines.push(" facet normal " + (nx/l) + " " + (ny/l) + " " + (nz/l));
      lines.push("  outer loop");
      for (var v = 0; v < 3; v++)
        lines.push("   vertex " + p[o+v*3] + " " + p[o+v*3+1] + " " + p[o+v*3+2]);
      lines.push("  endloop", " endfacet");
    }
    lines.push("endsolid mesh");
    return lines.join("\n") + "\n";
  }

  function writeSTLbinary(mesh){
    var p = mesh.pos, n = p.length / 9;
    var out = new Uint8Array(84 + n * 50);
    var dv = new DataView(out.buffer);
    dv.setUint32(80, n, true);
    for (var i = 0; i < n; i++) {
      var o84 = 84 + i * 50, o = i * 9;
      var ux=p[o+3]-p[o], uy=p[o+4]-p[o+1], uz=p[o+5]-p[o+2];
      var vx=p[o+6]-p[o], vy=p[o+7]-p[o+1], vz=p[o+8]-p[o+2];
      var nx=uy*vz-uz*vy, ny=uz*vx-ux*vz, nz=ux*vy-uy*vx;
      var l=Math.sqrt(nx*nx+ny*ny+nz*nz)||1;
      dv.setFloat32(o84, nx/l, true); dv.setFloat32(o84+4, ny/l, true); dv.setFloat32(o84+8, nz/l, true);
      for (var v = 0; v < 9; v++) dv.setFloat32(o84 + 12 + v*4, p[o+v], true);
    }
    return out;
  }

  function dedupe(mesh){
    var p = mesh.pos, map = {}, verts = [], idx = new Uint32Array(p.length/3);
    for (var i = 0; i < p.length; i += 3) {
      var key = p[i] + "," + p[i+1] + "," + p[i+2];
      var id = map[key];
      if (id === undefined) { id = verts.length/3; map[key] = id; verts.push(p[i], p[i+1], p[i+2]); }
      idx[i/3] = id;
    }
    return { verts: new Float32Array(verts), idx: idx };
  }

  function writeOBJ(mesh){
    var d = dedupe(mesh);
    var lines = ["# converted"];
    for (var i = 0; i < d.verts.length; i += 3)
      lines.push("v " + d.verts[i] + " " + d.verts[i+1] + " " + d.verts[i+2]);
    for (var f = 0; f < d.idx.length; f += 3)
      lines.push("f " + (d.idx[f]+1) + " " + (d.idx[f+1]+1) + " " + (d.idx[f+2]+1));
    return lines.join("\n") + "\n";
  }

  function writePLY(mesh){
    var d = dedupe(mesh);
    var lines = ["ply","format ascii 1.0","comment converted",
      "element vertex " + d.verts.length/3,
      "property float x","property float y","property float z",
      "element face " + d.idx.length/3,
      "property list uchar int vertex_indices","end_header"];
    for (var i = 0; i < d.verts.length; i += 3)
      lines.push(d.verts[i] + " " + d.verts[i+1] + " " + d.verts[i+2]);
    for (var f = 0; f < d.idx.length; f += 3)
      lines.push("3 " + d.idx[f] + " " + d.idx[f+1] + " " + d.idx[f+2]);
    return lines.join("\n") + "\n";
  }

  function writeOFF(mesh){
    var d = dedupe(mesh);
    var lines = ["OFF", (d.verts.length/3) + " " + (d.idx.length/3) + " 0"];
    for (var i = 0; i < d.verts.length; i += 3)
      lines.push(d.verts[i] + " " + d.verts[i+1] + " " + d.verts[i+2]);
    for (var f = 0; f < d.idx.length; f += 3)
      lines.push("3 " + d.idx[f] + " " + d.idx[f+1] + " " + d.idx[f+2]);
    return lines.join("\n") + "\n";
  }

  function parseAny(name, buf){
    if(buf.byteLength > 24*1024*1024) throw new Error("Mesh files are limited to 24 MB.");
    var ext = (name.match(/\.([a-z0-9]+)$/i) || [,""])[1].toLowerCase();
    var m;
    if (ext === "stl") m = parseSTL(buf);
    if (ext === "obj") m = parseOBJ(new TextDecoder().decode(buf));
    if (ext === "off") m = parseOFF(new TextDecoder().decode(buf));
    if (ext === "ply") m = parsePLY(buf);
    if (!m || !m.pos.length || m.pos.length%9 || !m.pos.every(Number.isFinite)) throw new Error("Invalid or empty mesh.");
    return m;
  }

  return {
    parseSTL: parseSTL, parseOBJ: parseOBJ, parseOFF: parseOFF, parsePLY: parsePLY,
    parseAny: parseAny, writeSTLascii: writeSTLascii, writeSTLbinary: writeSTLbinary,
    writeOBJ: writeOBJ, writePLY: writePLY, writeOFF: writeOFF, dedupe: dedupe
  };
})();
/* G-code inspection: stats + 2D layer paths for preview. Read-only analysis,
   not a conversion to a mesh. */
var GCodeInspect = (function(){
  "use strict";
  function parse(text){
    var lines = text.split(/\r?\n/);
    var absE = true, absPos = true;
    var pos = { x: 0, y: 0, z: 0, e: 0 };
    var feed = 1800; // default mm/min if no F seen
    var filament = 0, timeSec = 0, moves = 0, extrudeMoves = 0;
    var minX = 1e9, minY = 1e9, minZ = 1e9, maxX = -1e9, maxY = -1e9, maxZ = -1e9;
    var layerZ = {}, tools = {}, fans = 0;
    var layers = []; // {z, paths: [ [x0,y0,x1,y1,extruding], ... ]}
    var curLayer = null;
    var slicer = null;
    var num = function(s){ return parseFloat(s); };
    var argRe = /([A-Z])([-+]?[0-9]*\.?[0-9]+)/g;
    var maxSeg = 300000; // cap stored preview segments for huge files
    var stored = 0;

    for (var li = 0; li < lines.length; li++) {
      var raw = lines[li];
      var line = raw.split(";")[0].replace(/\([^)]*\)/g, "").trim().toUpperCase().replace(/^N\d+\s*/, "");
      if (!line) {
        if (li < 40 && /;/.test(raw)) {
          if (!slicer) {
            var sm = /generated by ([^;\n]+)/i.exec(raw) || /(PrusaSlicer|Cura|SuperSlicer|Kiri|Kiri:Moto|Slic3r|OrcaSlicer|Bambu)/i.exec(raw);
            if (sm) slicer = (sm[1] || sm[0]).trim();
          }
        }
        continue;
      }
      var word = /^([GMT]\d+)/.exec(line);
      if (!word) continue;
      var cmd = word[1][0] + Number(word[1].slice(1));
      if (cmd === "G20" || cmd === "G2" || cmd === "G3" || cmd === "M200") throw new Error("Preview supports millimeter FDM files with straight moves and non-volumetric extrusion only.");
      var args = {}, m;
      argRe.lastIndex = 0;
      while ((m = argRe.exec(line))) args[m[1].toUpperCase()] = num(m[2]);

      if (cmd === "M82") { absE = true; continue; }
      if (cmd === "M83") { absE = false; continue; }
      if (cmd === "G90") { absPos = true; absE = true; continue; }
      if (cmd === "G91") { absPos = false; absE = false; continue; }
      if (cmd === "G92") {
        if (args.E !== undefined) pos.e = args.E;
        if (args.X !== undefined) pos.x = args.X;
        if (args.Y !== undefined) pos.y = args.Y;
        if (args.Z !== undefined) pos.z = args.Z;
        continue;
      }
      if (cmd === "M106") { fans++; continue; }
      if (/^T\d+/.test(cmd)) { tools[cmd] = true; continue; }
      if (cmd !== "G0" && cmd !== "G1" && cmd !== "G2" && cmd !== "G3") continue;

      var nx = args.X !== undefined ? (absPos ? args.X : pos.x + args.X) : pos.x;
      var ny = args.Y !== undefined ? (absPos ? args.Y : pos.y + args.Y) : pos.y;
      var nz = args.Z !== undefined ? (absPos ? args.Z : pos.z + args.Z) : pos.z;
      var de = 0;
      if (args.E !== undefined) {
        de = absE ? args.E - pos.e : args.E;
        pos.e = absE ? args.E : pos.e + args.E;
      }
      if (args.F !== undefined) feed = Math.abs(args.F);

      var dist = Math.sqrt((nx-pos.x)*(nx-pos.x) + (ny-pos.y)*(ny-pos.y) + (nz-pos.z)*(nz-pos.z));
      moves++;
      if (feed > 0 && dist > 0) timeSec += dist / (feed / 60);
      var extruding = de > 0 && (args.X !== undefined || args.Y !== undefined);
      if (extruding) {
        extrudeMoves++;
        filament += de;
        if (nz !== (curLayer && curLayer.z)) {
          layerZ[nz] = true;
          curLayer = { z: nz, paths: [] };
          layers.push(curLayer);
        }
        if (curLayer && stored < maxSeg) {
          curLayer.paths.push([pos.x, pos.y, nx, ny]);
          stored++;
        }
        minX = Math.min(minX, pos.x, nx); maxX = Math.max(maxX, pos.x, nx);
        minY = Math.min(minY, pos.y, ny); maxY = Math.max(maxY, pos.y, ny);
        if (nz < minZ) minZ = nz; if (nz > maxZ) maxZ = nz;
      }
      pos.x = nx; pos.y = ny; pos.z = nz;
    }
    if (!extrudeMoves) throw new Error("No FDM extrusion paths found. Use text G-code from a filament printer slicer.");
    return {
      moves: moves,
      extrudeMoves: extrudeMoves,
      filamentMm: filament,
      layers: layers,
      layerCount: layers.length,
      height: maxZ > -1e8 ? maxZ : 0,
      bounds: maxX > -1e8 ? { minX: minX, maxX: maxX, minY: minY, maxY: maxY, maxZ: maxZ } : null,
      timeSec: timeSec,
      tools: Object.keys(tools),
      slicer: slicer,
      truncatedPreview: stored >= maxSeg
    };
  }
  function fmtTime(sec){
    var h = Math.floor(sec / 3600), m = Math.round((sec % 3600) / 60);
    if (m === 60) { h++; m = 0; }
    return h ? h + "h " + m + "m" : m + "m";
  }
  return { parse: parse, fmtTime: fmtTime };
})();
