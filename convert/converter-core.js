(function(){
"use strict";

// ---------- format tables ----------
var IMAGE_IN = ["png","jpg","jpeg","jfif","webp","gif","bmp","ico","cur","svg","svgz","heic","heif","tif","tiff","avif","apng","jxl","qoi","ppm","pgm","pbm","pnm","tga","pcx","psd","psb"];
var IMAGE_OUT = ["png","jpeg","webp","ico","bmp","gif"];
var AUDIO_IN = ["wav","mp3","ogg","oga","flac","m4a","aac"];
var AUDIO_OUT = ["wav","mp3"];
var DOC_PAIRS = { __proto__:null,
  txt:  ["pdf","md","html","rtf"],
  md:   ["html","txt","pdf"],
  markdown: ["html","txt","pdf"],
  html: ["txt"],
  htm:  ["txt"],
  rtf:  ["txt"],
  pdf:  ["txt"],
  tex:  ["txt"]
};
DOC_PAIRS.log = ["pdf","md","html","rtf","docx"];
DOC_PAIRS.txt.push("docx"); DOC_PAIRS.md.push("docx"); DOC_PAIRS.markdown.push("docx");
var DATA_PAIRS = { __proto__:null,
  csv:  ["json","tsv","xlsx"],
  tsv:  ["csv","json","xlsx"],
  json: ["csv","tsv","yaml","xml","xlsx"],
  yaml: ["json"],
  yml:  ["json"],
  xml:  ["json"]
};
var SUB_PAIRS = { __proto__:null, srt:["vtt"], vtt:["srt"], ass:["srt","vtt"], ssa:["srt","vtt"], lrc:["srt","vtt"], sbv:["srt","vtt"], sub:["srt","vtt"] };
var SHEET_PAIRS = { __proto__:null, xlsx:["csv","tsv","json","ods"], ods:["csv","tsv","json","xlsx"] };
var ARCHIVE_PAIRS = { __proto__:null, zip:["extract"], jar:["extract"], apk:["extract"], cbz:["extract"], tar:["extract"], tgz:["extract"], "tar.gz":["extract"],
  "7z":["extract"], rar:["extract"], "tar.bz2":["extract"], tbz2:["extract"], tbz:["extract"], "tar.xz":["extract"], txz:["extract"], cab:["extract"], iso:["extract"], gz:["extract"], bz2:["extract"], xz:["extract"], lzma:["extract"], z:["extract"],
  cbt:["extract"], cb7:["extract"], cbg:["extract"], arj:["extract"], lzh:["extract"], wim:["extract"] };
var DB_PAIRS = { __proto__:null, sqlite:["csv","json"], sqlite3:["csv","json"], db:["csv","json"], dbf:["csv"] };
var NB_PAIRS = { __proto__:null, ipynb:["py","md"] };
var FONT_PAIRS = { __proto__:null, ttf:["woff"], otf:["woff"], woff:["sfnt"], woff2:["sfnt"], eot:["sfnt"], ttc:["extract"], otc:["extract"], dfont:["extract"] };
var OFFICE_PAIRS = { __proto__:null, djvu:["txt"], docx:["txt"], odt:["txt"], pptx:["txt"], epub:["txt"], fb2:["txt"], xps:["txt"], fbz:["txt"] };
var CARD_PAIRS = { __proto__:null, vcf:["csv","json"], ics:["csv","json"], vcard:["csv","json"] };
var MAIL_PAIRS = { __proto__:null, eml:["txt"], mbox:["txt"] };
var GEO_PAIRS = { __proto__:null, geojson:["kml","gpx"], kml:["geojson"], gpx:["geojson"], wkt:["geojson"] };
var CAD_PAIRS = { __proto__:null, dxf:["svg"] };
var EBOOK2_PAIRS = { __proto__:null, mobi:["txt"], azw3:["txt"], azw:["txt"], prc:["txt"] };
DATA_PAIRS.toml = ["json"]; DATA_PAIRS.ini = ["json"]; DATA_PAIRS.jsonl = ["json"]; DATA_PAIRS.ndjson = ["json"]; DATA_PAIRS.plist = ["json"];
DATA_PAIRS.bib = ["json","csv"]; DATA_PAIRS.ris = ["json","csv"];
DATA_PAIRS.conf = ["json"]; DATA_PAIRS.env = ["json"];
DATA_PAIRS.geojson = ["kml","gpx"]; DATA_PAIRS.wkt = ["geojson"];
DATA_PAIRS.json = ["csv","tsv","yaml","xml","xlsx","toml","ini","jsonl"];
var MODEL = { __proto__:null, "3ds":["obj","stl-binary"], amf:["obj","stl-binary"], vox:["obj","stl-binary"], step:["obj","stl-binary"], iges:["obj","stl-binary"], brep:["obj","stl-binary"], x3d:["obj","stl-binary"], stl:["obj","ply","off","stl-binary","stl-ascii"], obj:["stl-binary","stl-ascii","ply","off"], ply:["stl-binary","stl-ascii","obj","off"], off:["stl-binary","stl-ascii","obj","ply"], "3mf":["stl-binary","stl-ascii","obj","ply","off"], dae:["stl-binary","stl-ascii","obj","ply","off"], glb:["stl-binary","stl-ascii","obj","ply","off"], gltf:["stl-binary","stl-ascii","obj","ply","off"] };
var MODEL_ASYNC = { __proto__:null, "3ds":1, amf:1, vox:1, step:1, iges:1, brep:1, x3d:1, "3mf":1, dae:1, glb:1, gltf:1 };

// ---------- batch 1: subtitles, xml/json, yaml, rtf, bmp, tiff, avif, pdf-in, xlsx ----------

// lazy CDN library loader (libraries load from jsDelivr; files themselves never leave the tab)
var _libCache = {};
function loadLib(name, src, ready){
  if (_libCache[name]) return _libCache[name];
  if (ready && ready()) return (_libCache[name] = Promise.resolve());
  _libCache[name] = new Promise(function(res, rej){
    var s = document.createElement("script");
    s.src = src;
    s.onload = function(){ res(); };
    s.onerror = function(){ rej(new Error("Could not load the " + name + " library. Check your connection and try again.")); };
    document.head.appendChild(s);
  });
  return _libCache[name];
}
var SRC_JSYAML = "https://cdn.jsdelivr.net/npm/js-yaml@4.1.0/dist/js-yaml.min.js";
var SRC_XLSX = "https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js";
var SRC_UTIF = "https://cdn.jsdelivr.net/npm/utif@3.1.0/UTIF.min.js";
var SRC_PDFJS = "https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.min.js";
var SRC_PDFJS_WORKER = "https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.worker.min.js";

// ---------- subtitles ----------
var SUB_TIME_SRT = /(\d{1,2}:\d{2}:\d{2},\d{3})\s+-->\s+(\d{1,2}:\d{2}:\d{2},\d{3})/;
var SUB_TIME_VTT = /((?:\d{1,2}:)?\d{1,2}:\d{2}\.\d{3})\s+-->\s+((?:\d{1,2}:)?\d{1,2}:\d{2}\.\d{3})([^\n]*)/;
function normSubTime(t){ var p = t.split(":"); while (p.length < 3) p.unshift("00"); return p.join(":"); }

function subBlocks(text){
  var norm = text.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  return norm.split(/\n{2,}/).map(function(b){ return b.trim(); }).filter(function(b){ return b; });
}
function srtToVtt(text){
  var out = ["WEBVTT"];
  var n = 0;
  subBlocks(text).forEach(function(block){
    var lines = block.split("\n");
    var ti = lines.findIndex(function(l){ return SUB_TIME_SRT.test(l); });
    if (ti < 0) return;
    var timing = lines[ti].replace(SUB_TIME_SRT, "$1 --> $2").replace(/,/g, ".");
    var body = lines.slice(ti + 1).join("\n");
    if (!body.trim()) return;
    n++;
    out.push(timing + "\n" + body);
  });
  if (!n) throw new Error("No SRT cues found. SRT cues look like: 00:00:01,000 --> 00:00:02,000");
  return out.join("\n\n") + "\n";
}
function vttToSrt(text){
  var blocks = subBlocks(text.replace(/^WEBVTT[^\n]*(\n|$)/i, ""));
  var out = [], n = 0;
  blocks.forEach(function(block){
    if (/^(NOTE|STYLE|REGION)(\s|$)/.test(block)) return;
    var lines = block.split("\n");
    var ti = lines.findIndex(function(l){ return SUB_TIME_VTT.test(l); });
    if (ti < 0) return;
    var timing = lines[ti].replace(SUB_TIME_VTT, function(m, a, b){ return normSubTime(a) + " --> " + normSubTime(b); }).replace(/\./g, ",");
    var body = lines.slice(ti + 1).join("\n");
    if (!body.trim()) return;
    n++;
    out.push(n + "\n" + timing + "\n" + body);
  });
  if (!n) throw new Error("No WebVTT cues found. VTT cues look like: 00:00:01.000 --> 00:00:02.000");
  return out.join("\n\n") + "\n";
}
function assTimeToMs(t){
  var m = /(\d+):(\d{2}):(\d{2})\.(\d{2})/.exec(t.trim());
  if (!m) return null;
  return ((+m[1]) * 3600 + (+m[2]) * 60 + (+m[3])) * 1000 + (+m[4]) * 10;
}
function msToSrtTime(ms){
  var h = Math.floor(ms / 3600000); ms -= h * 3600000;
  var m = Math.floor(ms / 60000); ms -= m * 60000;
  var s = Math.floor(ms / 1000); ms -= s * 1000;
  function p(x, l){ return String(x).padStart(l, "0"); }
  return p(h, 2) + ":" + p(m, 2) + ":" + p(s, 2) + "," + p(ms, 3);
}
function assToSrt(text){
  var lines = text.replace(/\r\n?/g, "\n").split("\n");
  var inEvents = false, fmt = null;
  var cues = [];
  lines.forEach(function(line){
    if (/^\s*\[Events\]\s*$/i.test(line)) { inEvents = true; return; }
    if (/^\s*\[/.test(line)) { inEvents = false; return; }
    if (!inEvents) return;
    var fm = /^\s*Format\s*:\s*(.+)$/i.exec(line);
    if (fm) { fmt = fm[1].split(",").map(function(f){ return f.trim().toLowerCase(); }); return; }
    var dm = /^\s*Dialogue\s*:\s*(.*)$/i.exec(line);
    if (!dm || !fmt) return;
    var parts = dm[1].split(",");
    var ti = fmt.indexOf("text");
    if (ti < 0) return;
    var head = parts.slice(0, ti);
    var textPart = parts.slice(ti).join(",");
    var rec = {};
    fmt.slice(0, ti).forEach(function(f, i){ rec[f] = head[i]; });
    var st = assTimeToMs(rec.start || ""), en = assTimeToMs(rec.end || "");
    if (st === null || en === null) return;
    var body = textPart
      .replace(/\{[^}]*\}/g, "")
      .replace(/\\N/gi, "\n")
      .replace(/\\h/g, " ")
      .trim();
    if (!body) return;
    cues.push({ start: st, end: en, body: body });
  });
  if (!cues.length) throw new Error("No subtitle lines found in that ASS/SSA file.");
  return cues.map(function(c, i){
    return (i + 1) + "\n" + msToSrtTime(c.start) + " --> " + msToSrtTime(c.end) + "\n" + c.body;
  }).join("\n\n") + "\n";
}
function convertSubtitle(file, ext, target){
  return file.text().then(function(text){
    var out;
    if (ext === "srt" && target === "vtt") out = srtToVtt(text);
    else if (ext === "vtt" && target === "srt") out = vttToSrt(text);
    else if ((ext === "ass" || ext === "ssa") && target === "srt") out = assToSrt(text);
    else if ((ext === "ass" || ext === "ssa") && target === "vtt") out = srtToVtt(assToSrt(text));
    else if (ext === "srt" && target === "ass") out = srtToAss(text);
    else if (ext === "vtt" && target === "ass") out = srtToAss(vttToSrt(text));
    else throw new Error("That subtitle conversion is not supported.");
    return new Blob([out], { type: target === "vtt" ? "text/vtt" : "text/plain" });
  });
}

// ---------- xml <-> json ----------
function xmlToJson(text){
  var doc = new DOMParser().parseFromString(text, "text/xml");
  var err = doc.querySelector("parsererror");
  if (err) throw new Error("That XML could not be parsed.");
  function conv(el){
    var o = Object.create(null);
    if (el.attributes && el.attributes.length) {
      var at = Object.create(null);
      for (var i = 0; i < el.attributes.length; i++) at[el.attributes[i].name] = el.attributes[i].value;
      o["@attributes"] = at;
    }
    var kids = [];
    for (var i2 = 0; i2 < el.childNodes.length; i2++) {
      var n = el.childNodes[i2];
      if (n.nodeType === 1) kids.push(n);
      else if (n.nodeType === 3 && n.nodeValue.trim()) {
        o["#text"] = (o["#text"] ? o["#text"] + " " : "") + n.nodeValue.trim();
      }
    }
    kids.forEach(function(k){
      var v = conv(k);
      if (o[k.nodeName] === undefined) o[k.nodeName] = v;
      else if (Array.isArray(o[k.nodeName])) o[k.nodeName].push(v);
      else o[k.nodeName] = [o[k.nodeName], v];
    });
    return o;
  }
  var root = Object.create(null);
  root[doc.documentElement.nodeName] = conv(doc.documentElement);
  return JSON.stringify(root, null, 2);
}
function jsonToXml(text){
  var data = JSON.parse(text);
  if (data === null || typeof data !== "object") throw new Error("JSON to XML needs an object at the top level.");
  function esc(s){ return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;"); }
  function escA(s){ return esc(s).replace(/"/g, "&quot;"); }
  function okName(n){ return /^[A-Za-z_][A-Za-z0-9_.-]*$/.test(n); }
  function build(name, val){
    var tag = okName(name) ? name : "item";
    if (val === null || val === undefined) return "<" + tag + "/>";
    if (Array.isArray(val)) return val.map(function(v){ return build(name, v); }).join("");
    if (typeof val === "object") {
      var attrs = "", inner = "";
      Object.keys(val).forEach(function(k){
        if (k === "@attributes" && val[k] && typeof val[k] === "object") {
          Object.keys(val[k]).forEach(function(a){
            if (okName(a)) attrs += " " + a + "=\"" + escA(val[k][a]) + "\"";
          });
        } else if (k === "#text") inner += esc(val[k]);
        else inner += build(k, val[k]);
      });
      return "<" + tag + attrs + ">" + inner + "</" + tag + ">";
    }
    return "<" + tag + ">" + esc(val) + "</" + tag + ">";
  }
  var keys = Object.keys(data);
  var body = keys.length === 1 && okName(keys[0])
    ? build(keys[0], data[keys[0]])
    : "<root>" + keys.map(function(k){ return build(k, data[k]); }).join("") + "</root>";
  return '<?xml version="1.0" encoding="UTF-8"?>\n' + body + "\n";
}

// ---------- yaml <-> json (js-yaml) ----------
function convertYaml(file, ext, target){
  return loadLib("YAML", SRC_JSYAML, function(){ return !!window.jsyaml; }).then(function(){
    return file.text();
  }).then(function(text){
    if (target === "json") {
      var docs = [];
      window.jsyaml.loadAll(text, function(d){ docs.push(d); });
      if (!docs.length) throw new Error("Empty YAML document.");
      var val = docs.length === 1 ? docs[0] : docs;
      return new Blob([JSON.stringify(val, null, 2) + "\n"], { type: "application/json" });
    }
    var data = JSON.parse(text);
    return new Blob([window.jsyaml.dump(data)], { type: "text/yaml" });
  });
}

// ---------- rtf ----------
function txtToRtf(text){
  var body = text.replace(/\r\n?/g, "\n").split("\n").map(function(line){
    var out = "";
    for (var i = 0; i < line.length; i++) {
      var c = line[i], code = line.charCodeAt(i);
      if (c === "\\" || c === "{" || c === "}") out += "\\" + c;
      else if (code < 128) out += c;
      else {
        var s = code > 32767 ? code - 65536 : code;
        out += "\\u" + s + "?";
      }
    }
    return out;
  }).join("\\line\n");
  return "{\\rtf1\\ansi\\deff0{\\fonttbl{\\f0 Courier New;}}\\f0\\fs20\n" + body + "\n}";
}
window.rtfToTxt = rtfToTxt;
function rtfToTxt(rtf){
  var out = "";
  var i = 0, n = rtf.length;
  var depth = 0, skipDepth = -1;
  var stack = [];
  var skipGroups = { fonttbl: 1, colortbl: 1, stylesheet: 1, info: 1, pict: 1, object: 1, xmlnstbl: 1, datafield: 1, generator: 1, header: 1, footer: 1, headerl: 1, headerr: 1, headerf: 1, footerl: 1, footerr: 1, footerf: 1, footnote: 1, annotation: 1, xe: 1, tc: 1, field: 0 };
  while (i < n) {
    var c = rtf[i];
    if (c === "{") {
      stack.push(skipDepth);
      if (rtf[i + 1] === "\\" && rtf[i + 2] === "*") { if (skipDepth < 0) skipDepth = depth; }
      depth++; i++;
    } else if (c === "}") {
      depth--;
      skipDepth = stack.length ? stack.pop() : -1;
      i++;
    } else if (c === "\\") {
      var hx = /^\\'([0-9a-fA-F]{2})/.exec(rtf.slice(i, i + 4));
      var m = hx ? null : /^\\([a-z]+)(-?\d+)? ?/i.exec(rtf.slice(i, i + 32));
      if (hx) {
        if (skipDepth < 0) out += String.fromCharCode(parseInt(hx[1], 16));
        i += hx[0].length;
      } else if (m) {
        var word = m[1].toLowerCase(), arg = m[2] !== undefined && m[2] !== "" ? parseInt(m[2], 10) : null;
        if (skipDepth < 0 && skipGroups[word] === 1) skipDepth = depth - 1;
        else if (skipDepth < 0) {
          if (word === "par" || word === "line" || word === "row") out += "\n";
          else if (word === "tab") out += "\t";
          else if (word === "emdash") out += "--";
          else if (word === "endash") out += "-";
          else if (word === "bullet") out += "- ";
          else if (word === "u" && arg !== null) {
            out += String.fromCharCode(arg < 0 ? arg + 65536 : arg);
            i += m[0].length;
            var fb = /^\\'[0-9a-fA-F]{2}/.exec(rtf.slice(i, i + 4));
            if (fb) i += fb[0].length;
            else if (i < n && rtf[i] !== "\\" && rtf[i] !== "{" && rtf[i] !== "}") i++;
            continue;
          }
        }
        i += m[0].length;
      } else {
        var sym = rtf[i + 1];
        if (skipDepth < 0) {
          if (sym === "{" || sym === "}" || sym === "\\") out += sym;
          else if (sym === "~") out += " ";
          else if (sym === "_") out += "-";
        }
        i += 2;
      }
    } else if (c === "\n" || c === "\r") i++;
    else {
      if (skipDepth < 0) out += c;
      i++;
    }
  }
  return out.replace(/\n{3,}/g, "\n\n").trim() + "\n";
}

// ---------- bmp encode ----------
function canvasToBmp(canvas){
  var w = canvas.width, h = canvas.height;
  var ctx = canvas.getContext("2d");
  var data = ctx.getImageData(0, 0, w, h).data;
  var rowSize = Math.ceil(w * 3 / 4) * 4;
  var imgSize = rowSize * h;
  var out = new Uint8Array(54 + imgSize);
  var dv = new DataView(out.buffer);
  out[0] = 0x42; out[1] = 0x4D; // BM
  dv.setUint32(2, out.length, true);
  dv.setUint32(10, 54, true);
  dv.setUint32(14, 40, true);
  dv.setInt32(18, w, true);
  dv.setInt32(22, h, true);
  dv.setUint16(26, 1, true);
  dv.setUint16(28, 24, true);
  dv.setUint32(34, imgSize, true);
  for (var y = 0; y < h; y++) {
    var rowStart = 54 + (h - 1 - y) * rowSize;
    for (var x = 0; x < w; x++) {
      var si = (y * w + x) * 4;
      var a = data[si + 3] / 255; // flatten transparency onto white
      out[rowStart + x * 3]     = Math.round(data[si + 2] * a + 255 * (1 - a));
      out[rowStart + x * 3 + 1] = Math.round(data[si + 1] * a + 255 * (1 - a));
      out[rowStart + x * 3 + 2] = Math.round(data[si] * a + 255 * (1 - a));
    }
  }
  return new Blob([out], { type: "image/bmp" });
}

// ---------- tiff decode (UTIF) ----------
function tiffToCanvas(file){
  return loadLib("TIFF", SRC_UTIF, function(){ return !!window.UTIF; }).then(function(){
    return file.arrayBuffer();
  }).then(function(ab){
    var ifds = window.UTIF.decode(ab);
    if (!ifds.length) throw new Error("No image found in that TIFF file.");
    var page = ifds[0];
    window.UTIF.decodeImage(ab, page);
    var rgba = window.UTIF.toRGBA8(page);
    if (!rgba || !page.width || !page.height) throw new Error("This browser could not decode that TIFF file.");
    var canvas = document.createElement("canvas");
    canvas.width = page.width; canvas.height = page.height;
    canvas.getContext("2d").putImageData(new ImageData(new Uint8ClampedArray(rgba), page.width, page.height), 0, 0);
    return canvas;
  });
}

// ---------- pdf -> txt (pdf.js) ----------
function pdfToTxt(file){
  return loadLib("PDF", SRC_PDFJS, function(){ return !!window.pdfjsLib; }).then(function(){
    window.pdfjsLib.GlobalWorkerOptions.workerSrc = SRC_PDFJS_WORKER;
    return file.arrayBuffer();
  }).then(function(ab){
    return window.pdfjsLib.getDocument({ data: ab, isEvalSupported: false, enableXfa: false }).promise;
  }).then(function(pdf){
    var parts = [];
    var chain = Promise.resolve();
    var _loop = function(n){
      chain = chain.then(function(){
        return pdf.getPage(n).then(function(page){
          return page.getTextContent().then(function(tc){
            parts.push(tc.items.map(function(it){ return it.str; }).join(" ").replace(/[ \t]+/g, " ").trim());
          });
        });
      });
    };
    for (var n = 1; n <= pdf.numPages; n++) _loop(n);
    return chain.then(function(){
      var text = parts.join("\n\n").trim();
      if (!text) throw new Error("No text found. Scanned PDFs are photos of pages and have no text to extract.");
      return new Blob([text + "\n"], { type: "text/plain" });
    });
  });
}

// ---------- spreadsheets (SheetJS) ----------
function sheetToOut(file, target){
  return loadLib("spreadsheet", SRC_XLSX, function(){ return !!window.XLSX; }).then(function(){
    return file.arrayBuffer();
  }).then(function(ab){
    var wb = window.XLSX.read(ab, { type: "array" });
    var name = wb.SheetNames[0];
    if (!name) throw new Error("That workbook has no sheets.");
    var ws = wb.Sheets[name];
    if (target === "csv") return new Blob([window.XLSX.utils.sheet_to_csv(ws)], { type: "text/csv" });
    if (target === "tsv") return new Blob([window.XLSX.utils.sheet_to_csv(ws, { FS: "\t" })], { type: "text/tab-separated-values" });
    var rows = window.XLSX.utils.sheet_to_json(ws);
    return new Blob([JSON.stringify(rows, null, 2) + "\n"], { type: "application/json" });
  });
}
function tableToXlsx(file, ext, bookType){
  bookType = bookType || "xlsx";
  return loadLib("spreadsheet", SRC_XLSX, function(){ return !!window.XLSX; }).then(function(){
    return file.text();
  }).then(function(text){
    var ws;
    if (ext === "json") {
      var data = JSON.parse(text);
      if (!Array.isArray(data) || !data.length) throw new Error("JSON to XLSX needs an array of objects (a list of rows).");
      ws = window.XLSX.utils.json_to_sheet(data);
    } else {
      var rows = parseCSV(text, ext === "tsv" ? "\t" : ",");
      if (!rows.length) throw new Error("Empty table.");
      ws = window.XLSX.utils.aoa_to_sheet(rows);
    }
    var wb = window.XLSX.utils.book_new();
    window.XLSX.utils.book_append_sheet(wb, ws, "Sheet1");
    var out = window.XLSX.write(wb, { bookType: bookType, type: "array" });
    return new Blob([out], { type: bookType === "ods" ? "application/vnd.oasis.opendocument.spreadsheet" : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
  });
}

// ---------- batch 2: archives (zip/tar/tgz), office docs (docx/odt/epub/pptx/fb2), more subtitles, more data ----------
var SRC_JSZIP = "https://cdn.jsdelivr.net/npm/jszip@3.10.1/dist/jszip.min.js";
var SRC_PAKO = "https://cdn.jsdelivr.net/npm/pako@2.1.0/dist/pako.min.js";

// ---------- tar parsing (ustar + gnu longname) ----------
function parseTar(bytes){
  var files = [], pos = 0, longName = null;
  function octal(arr, off, len){
    var s = "";
    for (var i = 0; i < len; i++) { var c = arr[off + i]; if (c === 0 || c === 32) { if (s) break; continue; } s += String.fromCharCode(c); }
    return s ? parseInt(s, 8) : 0;
  }
  function str(arr, off, len){
    var s = "";
    for (var i = 0; i < len && arr[off + i] !== 0; i++) s += String.fromCharCode(arr[off + i]);
    return s;
  }
  while (pos + 512 <= bytes.length) {
    if (bytes[pos] === 0 && bytes[pos + 1] === 0) break; // zero block = end
    var name = str(bytes, pos, 100);
    var size = octal(bytes, pos + 124, 12);
    var type = String.fromCharCode(bytes[pos + 156]);
    var prefix = str(bytes, pos + 345, 155);
    if (prefix) name = prefix + "/" + name;
    var bodyStart = pos + 512;
    if (bodyStart + size > bytes.length) throw new Error("Truncated tar archive.");
    if (type === "L") { // GNU longname: applies to next entry
      longName = new TextDecoder().decode(bytes.subarray(bodyStart, bodyStart + size)).replace(/\0+$/, "");
    } else if (type === "0" || type === "\0" || type === "") {
      files.push({ name: longName || name, data: bytes.slice(bodyStart, bodyStart + size) });
      longName = null;
    } else {
      longName = null; // directories, links, pax headers: skip
    }
    pos = bodyStart + Math.ceil(size / 512) * 512;
  }
  return files;
}

// ---------- archive extraction ----------
var ARCHIVE_MAX_FILE = 64 * 1024 * 1024;      // compressed input cap
var ARCHIVE_MAX_TOTAL = 192 * 1024 * 1024;    // decompressed total cap
var ARCHIVE_MAX_COUNT = 200;

function extractFiles(entries){
  var out = [], total = 0;
  entries.sort(function(a, b){ return a.name < b.name ? -1 : 1; });
  for (var i = 0; i < entries.length; i++) {
    var e = entries[i];
    if (!e.name || /\/$/.test(e.name) || e.name.indexOf("__MACOSX/") === 0) continue;
    total += e.data.length;
    if (out.length >= ARCHIVE_MAX_COUNT) throw new Error("More than " + ARCHIVE_MAX_COUNT + " files inside; only the first " + ARCHIVE_MAX_COUNT + " would be safe to extract here.");
    if (total > ARCHIVE_MAX_TOTAL) throw new Error("The archive unpacks to more than 192 MB; too big for an in-browser extract.");
    var clean = e.name.split("/").map(function(p){ return p.replace(/[\\/:*?"<>|]/g, "_"); }).join("/");
    out.push({ name: clean, blob: new Blob([e.data]) });
  }
  if (!out.length) throw new Error("No files found in that archive.");
  return out;
}

function extractZip(file){
  return loadLib("ZIP", SRC_JSZIP, function(){ return !!window.JSZip; }).then(function(){
    return file.arrayBuffer();
  }).then(function(ab){
    return window.JSZip.loadAsync(ab);
  }).then(function(zip){
    var entries = [];
    zip.forEach(function(rel, entry){
      if (!entry.dir) entries.push(entry);
    });
    return Promise.all(entries.map(function(e){
      return e.async("uint8array").then(function(d){ return { name: e.name, data: d }; });
    })).then(function(list){ return { multi: extractFiles(list), kind: "extract" }; });
  });
}

function extractTar(file, gzipped){
  var work = gzipped
    ? loadLib("gzip", SRC_PAKO, function(){ return !!window.pako; }).then(function(){ return file.arrayBuffer(); }).then(function(ab){
        try { return window.pako.ungzip(new Uint8Array(ab)); }
        catch (e) { throw new Error("That gzip stream could not be decompressed."); }
      })
    : file.arrayBuffer().then(function(ab){ return new Uint8Array(ab); });
  return work.then(function(bytes){
    return { multi: extractFiles(parseTar(bytes)), kind: "extract" };
  });
}

// ---------- zip creation ----------
function bundleZip(files){
  return loadLib("ZIP", SRC_JSZIP, function(){ return !!window.JSZip; }).then(function(){
    var zip = new window.JSZip();
    var seen = {};
    files.forEach(function(f){
      var name = f.name || "file";
      if (seen[name]) {
        var base = name.replace(/(\.[^.]*)?$/, ""), ext = (name.match(/\.[^.]*$/) || [""])[0], i = 2;
        while (seen[base + "-" + i + ext]) i++;
        name = base + "-" + i + ext;
      }
      seen[name] = true;
      zip.file(name, f);
    });
    return zip.generateAsync({ type: "blob", compression: "DEFLATE" });
  });
}

// ---------- office docs -> txt (via JSZip + XML) ----------
function xmlDoc(text){
  var doc = new DOMParser().parseFromString(text, "text/xml");
  if (doc.querySelector("parsererror")) throw new Error("That document's XML could not be parsed.");
  return doc;
}
function tagText(el, ns, tag){
  // collect text of descendant nodes named ns:tag (or local-name match)
  var out = "";
  var all = el.getElementsByTagNameNS("*", tag);
  for (var i = 0; i < all.length; i++) out += all[i].textContent;
  return out;
}
function parasOf(doc, tagNames){
  var paras = [];
  function walk(node){
    if (node.nodeType !== 1) return;
    if (tagNames.indexOf(node.localName) >= 0) {
      var t = node.textContent.replace(/\s+/g, " ").trim();
      if (t) paras.push(t);
      return;
    }
    for (var i = 0; i < node.childNodes.length; i++) walk(node.childNodes[i]);
  }
  walk(doc.documentElement);
  return paras;
}
function docxToTxt(zip){
  var f = zip.file("word/document.xml");
  if (!f) throw new Error("Not a Word document (word/document.xml missing).");
  return f.async("text").then(function(text){
    var paras = parasOf(xmlDoc(text), ["p"]);
    if (!paras.length) throw new Error("No text found in that document.");
    return paras.join("\n\n") + "\n";
  });
}
function odtToTxt(zip){
  var f = zip.file("content.xml");
  if (!f) throw new Error("Not an OpenDocument text file (content.xml missing).");
  return f.async("text").then(function(text){
    var paras = parasOf(xmlDoc(text), ["p", "h"]);
    if (!paras.length) throw new Error("No text found in that document.");
    return paras.join("\n\n") + "\n";
  });
}
function pptxToTxt(zip){
  var names = Object.keys(zip.files).filter(function(n){
    return /^ppt\/slides\/slide\d+\.xml$/.test(n);
  }).sort(function(a, b){
    return parseInt(a.match(/\d+/)[0], 10) - parseInt(b.match(/\d+/)[0], 10);
  });
  if (!names.length) throw new Error("Not a PowerPoint file (no slides found).");
  return Promise.all(names.map(function(n){ return zip.file(n).async("text"); })).then(function(texts){
    return texts.map(function(text, i){
      var paras = parasOf(xmlDoc(text), ["p"]);
      return "Slide " + (i + 1) + "\n" + paras.join("\n");
    }).join("\n\n") + "\n";
  });
}
function epubToTxt(zip){
  var container = zip.file("META-INF/container.xml");
  if (!container) throw new Error("Not an EPUB (container.xml missing).");
  return container.async("text").then(function(c){
    var cdoc = xmlDoc(c);
    var roots = cdoc.getElementsByTagNameNS("*", "rootfile");
    if (!roots.length) throw new Error("Not an EPUB (no rootfile).");
    var opfPath = roots[0].getAttribute("full-path");
    var opf = zip.file(opfPath);
    if (!opf) throw new Error("Not an EPUB (package file missing).");
    var base = opfPath.replace(/[^/]*$/, "");
    return opf.async("text").then(function(o){
      var odoc = xmlDoc(o);
      var manifest = {};
      var items = odoc.getElementsByTagNameNS("*", "item");
      for (var i = 0; i < items.length; i++) manifest[items[i].getAttribute("id")] = items[i].getAttribute("href");
      var title = "";
      var t = odoc.getElementsByTagNameNS("*", "title");
      if (t.length) title = t[0].textContent.trim();
      var refs = odoc.getElementsByTagNameNS("*", "itemref");
      var paths = [];
      for (var r = 0; r < refs.length; r++) {
        var href = manifest[refs[r].getAttribute("idref")];
        if (href) paths.push(base + href);
      }
      if (!paths.length) throw new Error("That EPUB has no readable chapters.");
      return Promise.all(paths.map(function(p){
        var f = zip.file(p);
        return f ? f.async("text") : Promise.resolve("");
      })).then(function(chapters){
        var body = chapters.map(function(ch){
          try {
            var d = new DOMParser().parseFromString(ch, "text/html");
            return (d.body ? d.body.textContent : "").replace(/[ \t]+/g, " ").replace(/\n\s*\n+/g, "\n\n").trim();
          } catch (e) { return ""; }
        }).filter(function(s){ return s; }).join("\n\n");
        if (!body) throw new Error("No readable text found in that EPUB.");
        return (title ? title + "\n\n" : "") + body + "\n";
      });
    });
  });
}
function officeToTxt(file, ext){
  if (file.size > 48 * 1024 * 1024) return Promise.reject(new Error("Office documents are limited to 48 MB."));
  return loadLib("ZIP", SRC_JSZIP, function(){ return !!window.JSZip; }).then(function(){
    return file.arrayBuffer();
  }).then(function(ab){
    return window.JSZip.loadAsync(ab);
  }).then(function(zip){
    var p = ext === "docx" ? docxToTxt(zip) : (ext === "odt" || ext === "odp") ? odtToTxt(zip) : ext === "pptx" ? pptxToTxt(zip) : epubToTxt(zip);
    return p.then(function(txt){ return new Blob([txt], { type: "text/plain" }); });
  }, function(){ throw new Error("That file is not a readable " + ext.toUpperCase() + " (it should be a ZIP-based document)."); });
}
// .fbz is a FictionBook packed in a ZIP
async function fbzToTxt(file){
  if (file.size > 30*1024*1024) throw new Error("FBZ books are limited to 30 MB.");
  await loadLib("ZIP", SRC_JSZIP, function(){ return !!window.JSZip; });
  var zip = await window.JSZip.loadAsync(await file.arrayBuffer()).catch(function(){ throw new Error("This is not a readable FBZ book."); });
  var books = Object.values(zip.files).filter(function(e){ return !e.dir && /\.fb2$/i.test(e.name); });
  if (books.length !== 1) throw new Error(books.length ? "This archive holds several books. Unzip it first." : "There is no FictionBook inside this file.");
  if (books[0]._data && books[0]._data.uncompressedSize > 60*1024*1024) throw new Error("The book inside is too large to read here.");
  var bytes = await books[0].async("uint8array");
  var enc = /encoding\s*=\s*["']([A-Za-z0-9_-]+)["']/.exec(String.fromCharCode.apply(null, bytes.subarray(0, 120)));
  var text = new TextDecoder(enc ? enc[1] : "utf-8").decode(bytes);
  return fb2ToTxt({ name: books[0].name, size: bytes.length, text: function(){ return Promise.resolve(text); } });
}
function fb2ToTxt(file){
  return file.text().then(function(text){
    var doc = xmlDoc(text);
    var title = tagText(doc, null, "book-title");
    var paras = parasOf(doc, ["p"]);
    if (!paras.length) throw new Error("No text found in that FB2 book.");
    return new Blob([(title ? title + "\n\n" : "") + paras.join("\n\n") + "\n"], { type: "text/plain" });
  });
}

// ---------- more subtitles: lrc, sbv, microdvd sub ----------
function lrcToCues(text){
  var cues = [];
  text.replace(/\r\n?/g, "\n").split("\n").forEach(function(line){
    var m = /^\[(\d+):(\d{2})(?:[.:](\d{1,3}))?\]\s*(.*)$/.exec(line.trim());
    if (!m) return;
    var ms = (+m[1]) * 60000 + (+m[2]) * 1000 + (m[3] ? +m[3].padEnd(3, "0") : 0);
    if (m[4]) cues.push({ start: ms, body: m[4] });
  });
  cues.sort(function(a, b){ return a.start - b.start; });
  if (!cues.length) throw new Error("No timed lyrics found. LRC lines look like: [01:23.45] words");
  cues.forEach(function(c, i){
    c.end = i + 1 < cues.length ? cues[i + 1].start : c.start + 3000;
  });
  return cues;
}
function sbvToCues(text){
  var cues = [];
  subBlocks(text).forEach(function(block){
    var lines = block.split("\n");
    var m = /^(\d+):(\d{2}):(\d{2})\.(\d{3}),(\d+):(\d{2}):(\d{2})\.(\d{3})$/.exec(lines[0].trim());
    if (!m) return;
    var st = ((+m[1]) * 3600 + (+m[2]) * 60 + (+m[3])) * 1000 + (+m[4]);
    var en = ((+m[5]) * 3600 + (+m[6]) * 60 + (+m[7])) * 1000 + (+m[8]);
    var body = lines.slice(1).join("\n").trim();
    if (body) cues.push({ start: st, end: en, body: body });
  });
  if (!cues.length) throw new Error("No SBV cues found. SBV cues look like: 0:01:00.000,0:01:02.000");
  return cues;
}
function microdvdToCues(text){
  var fps = 25, cues = [];
  text.replace(/\r\n?/g, "\n").split("\n").forEach(function(line){
    var m = /^\{(\d+)\}\{(\d*)\}(.*)$/.exec(line.trim());
    if (!m) return;
    var st = +m[1], en = m[2] ? +m[2] : st + 50;
    if (st === 1 && /^\d+(\.\d+)?$/.test(m[3].trim())) { fps = parseFloat(m[3]); return; } // fps declaration line
    var body = m[3].split("|").join("\n").replace(/\{[^}]*\}/g, "").trim();
    if (body) cues.push({ start: Math.round(st / fps * 1000), end: Math.round(en / fps * 1000), body: body });
  });
  if (!cues.length) throw new Error("No MicroDVD cues found. They look like: {100}{150} words");
  return cues;
}
function cuesToSrt(cues){
  return cues.map(function(c, i){
    return (i + 1) + "\n" + msToSrtTime(c.start) + " --> " + msToSrtTime(c.end) + "\n" + c.body;
  }).join("\n\n") + "\n";
}

// ---------- more data: toml (via smol-toml), ini, jsonl, plist ----------
var SRC_TOML = "https://cdn.jsdelivr.net/npm/smol-toml@1.3.1/+esm";
function convertToml(file, ext, target){
  if (!_libCache.toml) _libCache.toml = import(SRC_TOML).catch(function(){
    delete _libCache.toml;
    throw new Error("Could not load the TOML library. Check your connection and try again.");
  });
  return _libCache.toml.then(function(lib){
    return file.text().then(function(text){
      if (target === "json") return new Blob([JSON.stringify(lib.parse(text), null, 2) + "\n"], { type: "application/json" });
      return new Blob([lib.stringify(JSON.parse(text))], { type: "text/plain" });
    });
  });
}
function iniToJson(text){
  var root = Object.create(null), cur = root;
  text.replace(/\r\n?/g, "\n").split("\n").forEach(function(line){
    var t = line.trim();
    if (!t || t[0] === ";" || t[0] === "#") return;
    var s = /^\[(.*)\]$/.exec(t);
    if (s) { cur = root[s[1].trim()] = Object.create(null); return; }
    var kv = /^([^=:]+)[=:](.*)$/.exec(t);
    if (kv) cur[kv[1].trim()] = kv[2].trim();
  });
  return JSON.stringify(root, null, 2) + "\n";
}
function jsonToIni(text){
  var data = JSON.parse(text);
  if (data === null || typeof data !== "object" || Array.isArray(data)) throw new Error("JSON to INI needs an object at the top level.");
  var scalars = [], sections = [];
  Object.keys(data).forEach(function(k){
    var v = data[k];
    if (v !== null && typeof v === "object" && !Array.isArray(v)) {
      var sec = ["[" + k + "]"];
      Object.keys(v).forEach(function(k2){ sec.push(k2 + "=" + (v[k2] === null ? "" : String(v[k2]))); });
      sections.push(sec.join("\n"));
    } else if (!Array.isArray(v)) scalars.push(k + "=" + (v === null ? "" : String(v)));
  });
  return scalars.concat(sections).join("\n\n") + "\n";
}
function jsonlToJson(text){
  var arr = [];
  text.replace(/\r\n?/g, "\n").split("\n").forEach(function(line, i){
    if (!line.trim()) return;
    try { arr.push(JSON.parse(line)); }
    catch (e) { throw new Error("Line " + (i + 1) + " is not valid JSON."); }
  });
  if (!arr.length) throw new Error("Empty JSONL file.");
  return JSON.stringify(arr, null, 2) + "\n";
}
function jsonToJsonl(text){
  var data = JSON.parse(text);
  if (!Array.isArray(data)) throw new Error("JSON to JSONL needs an array at the top level.");
  return data.map(function(d){ return JSON.stringify(d); }).join("\n") + "\n";
}
function plistToJson(text){
  var doc = xmlDoc(text);
  function val(el){
    switch (el.localName) {
      case "dict": {
        var o = Object.create(null);
        var kids = []; for (var i = 0; i < el.childNodes.length; i++) if (el.childNodes[i].nodeType === 1) kids.push(el.childNodes[i]);
        for (var k = 0; k + 1 < kids.length; k += 2) o[kids[k].textContent] = val(kids[k + 1]);
        return o;
      }
      case "array": {
        var a = []; for (var j = 0; j < el.childNodes.length; j++) if (el.childNodes[j].nodeType === 1) a.push(val(el.childNodes[j]));
        return a;
      }
      case "string": case "data": case "date": return el.textContent;
      case "integer": return parseInt(el.textContent, 10);
      case "real": return parseFloat(el.textContent);
      case "true": return true;
      case "false": return false;
      default: return el.textContent;
    }
  }
  var plist = doc.getElementsByTagNameNS("*", "plist")[0];
  if (!plist) throw new Error("Not a plist file.");
  var first = null;
  for (var i = 0; i < plist.childNodes.length; i++) if (plist.childNodes[i].nodeType === 1) { first = plist.childNodes[i]; break; }
  if (!first) throw new Error("Empty plist.");
  return JSON.stringify(val(first), null, 2) + "\n";
}

// ---------- batch 3: fonts (woff<->ttf/otf, ttc, eot), more images (qoi, pnm, tga, pcx, gif out, svgz, cur, apng, jfif) ----------
var SRC_OMGGIF = "https://cdn.jsdelivr.net/npm/omggif@1.0.10/omggif.js";
var FONT_MAX = 30 * 1024 * 1024;

// ---------- sfnt <-> woff ----------
function sfntFlavor(u32){
  return u32 === 0x00010000 || u32 === 0x74727565 ? "ttf" : u32 === 0x4F54544F ? "otf" : null; // 1.0/'true' -> ttf, 'OTTO' -> otf
}
function woffToSfnt(buf){
  var b = new Uint8Array(buf);
  var dv = new DataView(buf);
  if (dv.getUint32(0, false) !== 0x774F4646) throw new Error("Not a WOFF file."); // 'wOFF'
  var flavor = dv.getUint32(4, false);
  var ext = sfntFlavor(flavor);
  if (!ext) throw new Error("Unknown font flavor in that WOFF.");
  var numTables = dv.getUint16(12, false);
  var tables = [];
  for (var i = 0; i < numTables; i++) {
    var o = 44 + i * 20;
    var tag = dv.getUint32(o, false);
    var off = dv.getUint32(o + 4, false);
    var compLen = dv.getUint32(o + 8, false);
    var origLen = dv.getUint32(o + 12, false);
    var sum = dv.getUint32(o + 16, false);
    var data = b.slice(off, off + compLen);
    if (compLen !== origLen) {
      data = window.pako.inflate(data);
      if (data.length !== origLen) throw new Error("Corrupt WOFF table data.");
    }
    tables.push({ tag: tag, data: data, sum: sum });
  }
  return { bytes: buildSfnt(flavor, tables), ext: ext };
}
function buildSfnt(flavor, tables){
  tables.sort(function(a, b){ return a.tag < b.tag ? -1 : 1; });
  var n = tables.length;
  var maxPow = 1, entrySelector = 0;
  while (maxPow * 2 <= n) { maxPow *= 2; entrySelector++; }
  var searchRange = maxPow * 16, rangeShift = n * 16 - searchRange;
  var dirLen = 12 + n * 16;
  var offsets = [], pos = dirLen;
  tables.forEach(function(t){
    pos = (pos + 3) & ~3;
    offsets.push(pos);
    pos += t.data.length;
  });
  var out = new Uint8Array(pos);
  var dv = new DataView(out.buffer);
  dv.setUint32(0, flavor >>> 0, false);
  dv.setUint16(4, n, false); dv.setUint16(6, searchRange, false); dv.setUint16(8, entrySelector, false); dv.setUint16(10, rangeShift, false);
  tables.forEach(function(t, i){
    var o = 12 + i * 16;
    dv.setUint32(o, t.tag, false);
    dv.setUint32(o + 4, t.sum >>> 0, false);
    dv.setUint32(o + 8, offsets[i], false);
    dv.setUint32(o + 12, t.data.length, false);
    out.set(t.data, offsets[i]);
  });
  return out;
}
function sfntToWoff(buf, forcedExt){
  var b = new Uint8Array(buf);
  var dv = new DataView(buf);
  var flavor = dv.getUint32(0, false);
  if (sfntFlavor(flavor) === null) throw new Error("Not a TTF/OTF font (bad sfnt header).");
  var n = dv.getUint16(4, false);
  var tables = [];
  for (var i = 0; i < n; i++) {
    var o = 12 + i * 16;
    tables.push({
      tag: dv.getUint32(o, false),
      sum: dv.getUint32(o + 4, false),
      off: dv.getUint32(o + 8, false),
      len: dv.getUint32(o + 12, false)
    });
  }
  var packed = tables.map(function(t){
    var raw = b.slice(t.off, t.off + t.len);
    var comp = window.pako.deflate(raw);
    return { tag: t.tag, sum: t.sum, raw: raw, comp: comp.length < raw.length ? comp : null };
  });
  var dirLen = 44 + n * 20, pos = dirLen;
  packed.forEach(function(t){
    pos = (pos + 3) & ~3;
    t.woffOff = pos;
    pos += (t.comp || t.raw).length;
  });
  var out = new Uint8Array(pos);
  var odv = new DataView(out.buffer);
  odv.setUint32(0, 0x774F4646, false);       // 'wOFF'
  odv.setUint32(4, flavor >>> 0, false);
  odv.setUint32(8, out.length, false);
  odv.setUint16(12, n, false);
  odv.setUint16(14, 0, false);
  odv.setUint32(16, 0, false);
  odv.setUint16(20, 1, false); odv.setUint16(22, 0, false);
  odv.setUint32(24, 0, false); odv.setUint32(28, 0, false);
  odv.setUint32(32, 0, false); odv.setUint32(36, 0, false); odv.setUint32(40, 0, false);
  packed.forEach(function(t, i){
    var o = 44 + i * 20;
    odv.setUint32(o, t.tag, false);
    odv.setUint32(o + 4, t.woffOff, false);
    odv.setUint32(o + 8, (t.comp || t.raw).length, false);
    odv.setUint32(o + 12, t.raw.length, false);
    odv.setUint32(o + 16, t.sum >>> 0, false);
    out.set(t.comp || t.raw, t.woffOff);
  });
  return new Blob([out], { type: "font/woff" });
}
function ttcExtract(buf){
  var b = new Uint8Array(buf);
  var dv = new DataView(buf);
  if (dv.getUint32(0, false) !== 0x74746366) throw new Error("Not a TrueType Collection."); // 'ttcf'
  var n = dv.getUint32(8, false);
  if (n < 1 || n > 64) throw new Error("That collection has an odd font count.");
  var out = [];
  for (var i = 0; i < n; i++) {
    var off = dv.getUint32(12 + i * 4, false);
    var flavor = dv.getUint32(off, false);
    var ext = sfntFlavor(flavor) || "ttf";
    var numTables = dv.getUint16(off + 4, false);
    var tables = [];
    for (var j = 0; j < numTables; j++) {
      var o = off + 12 + j * 16;
      var toff = dv.getUint32(o + 8, false), tlen = dv.getUint32(o + 12, false);
      tables.push({ tag: dv.getUint32(o, false), sum: dv.getUint32(o + 4, false), data: b.slice(toff, toff + tlen) });
    }
    out.push({ name: "font-" + (i + 1) + "." + ext, blob: new Blob([buildSfnt(flavor, tables)]) });
  }
  return out;
}
// Mac suitcase (.dfont): a resource fork stored as a normal file; outline fonts are its "sfnt" resources
function dfontExtract(buf, base){
  var bad = function(){ throw new Error("This is not a readable Mac .dfont file."); };
  var b = new Uint8Array(buf), dv = new DataView(buf), size = buf.byteLength;
  var u16 = function(o){ if (o + 2 > size) bad(); return dv.getUint16(o); };
  var u32 = function(o){ if (o + 4 > size) bad(); return dv.getUint32(o); };
  var dataAt = u32(0), mapAt = u32(4);
  if (dataAt < 16 || dataAt >= size || mapAt >= size || mapAt + u32(12) > size) bad();
  var types = mapAt + u16(mapAt + 24), count = (u16(types) + 1) & 0xffff, out = [], bitmaps = false;
  for (var i = 0; i < count; i++) {
    var t = types + 2 + i * 8, type = u32(t);
    if (type === 0x4e464e54 || type === 0x464f4e54) bitmaps = true; // 'NFNT' / 'FONT'
    if (type !== 0x73666e74) continue; // 'sfnt'
    var n = u16(t + 4) + 1, refs = types + u16(t + 6);
    if (n > 256) bad();
    for (var j = 0; j < n; j++) {
      var at = dataAt + (u32(refs + j * 12 + 4) & 0xffffff), len = u32(at);
      if (len < 12 || at + 4 + len > size) bad();
      var font = b.slice(at + 4, at + 4 + len), flavor = u32(at + 4);
      var kind = flavor === 0x74797031 ? "" : sfntFlavor(flavor);
      if (kind) out.push({ name: base + (n > 1 ? "-" + (out.length + 1) : "") + "." + kind, blob: new Blob([font], { type: "font/" + kind }) });
    }
  }
  if (!out.length) throw new Error(bitmaps ? "This suitcase only holds old bitmap fonts, which cannot be turned into TrueType here." : "No TrueType or OpenType font was found in this file.");
  return out;
}
function eotToSfnt(buf){
  var b = new Uint8Array(buf);
  var dv = new DataView(buf, 0, Math.min(buf.byteLength, 82));
  var eotSize = dv.getUint32(0, true);
  var fontDataSize = dv.getUint32(4, true);
  var flags = dv.getUint32(12, true);
  if (eotSize !== buf.byteLength || fontDataSize > buf.byteLength) throw new Error("Not an EOT file (bad header sizes).");
  if (flags & 0x00000004) throw new Error("That EOT is compressed (MicroType Express); only plain EOT fonts can be converted here.");
  if (flags & 0x10000000) throw new Error("That EOT is XOR-obfuscated; only plain EOT fonts can be converted here.");
  var data = b.slice(buf.byteLength - fontDataSize);
  var dv2 = new DataView(data.buffer, data.byteOffset, 4);
  var ext = sfntFlavor(dv2.getUint32(0, false));
  if (!ext) throw new Error("No readable font inside that EOT.");
  return { bytes: data, ext: ext };
}
var woff2Decoder13;
function convertFont(file, ext, target){
  if (file.size > FONT_MAX) return Promise.reject(new Error("Font files are limited to 30 MB."));
  if (ext === "woff2") {
    var base2 = file.name.replace(/\.[^.]+$/, "");
    return file.arrayBuffer().then(function(ab){
      var h = new DataView(ab);
      if (h.byteLength < 48 || h.getUint32(0) !== 0x774f4632 || h.getUint32(8) !== ab.byteLength) throw new Error("Not a complete WOFF2 font.");
      if (!sfntFlavor(h.getUint32(4))) throw new Error("WOFF2 collections are not supported.");
      if (h.getUint32(16) > FONT_MAX) throw new Error("The unpacked font exceeds 30 MB.");
      if (!woff2Decoder13) woff2Decoder13 = import("https://cdn.jsdelivr.net/npm/woff2-encoder@3.0.0-beta.1/dist/decompress.mjs").catch(function(){
        woff2Decoder13 = null;
        throw new Error("Could not load the WOFF2 decoder. Check your connection and try again.");
      });
      return woff2Decoder13.then(function(m){return m.default(new Uint8Array(ab));});
    }).then(function(b){
      var flavor = b.length >= 12 && sfntFlavor(new DataView(b.buffer,b.byteOffset,b.byteLength).getUint32(0));
      if (!flavor) throw new Error("No readable font inside this WOFF2.");
      return {multi:[{name:base2+"."+flavor,blob:new Blob([b],{type:"font/"+flavor})}],kind:"convert"};
    });
  }
  var needsPako = (ext === "woff") || ((ext === "ttf" || ext === "otf") && target === "woff");
  var ready = needsPako
    ? loadLib("gzip", SRC_PAKO, function(){ return !!window.pako; })
    : Promise.resolve();
  return ready.then(function(){ return file.arrayBuffer(); }).then(function(ab){
    var base = file.name.replace(/\.[^.]+$/, "");
    if (ext === "woff") {
      var r = woffToSfnt(ab);
      return { multi: [{ name: base + "." + r.ext, blob: new Blob([r.bytes], { type: "font/" + r.ext }) }], kind: "convert" };
    }
    if (ext === "ttc" || ext === "otc") return { multi: ttcExtract(ab), kind: "extract" };
    if (ext === "dfont") return { multi: dfontExtract(ab, base), kind: "extract" };
    if (ext === "eot") {
      var r2 = eotToSfnt(ab);
      return { multi: [{ name: base + "." + r2.ext, blob: new Blob([r2.bytes], { type: "font/" + r2.ext }) }], kind: "convert" };
    }
    return sfntToWoff(ab);
  });
}

// ---------- image decoders producing RGBA canvases ----------
function rgbaCanvas(w, h, rgba){
  var canvas = document.createElement("canvas");
  canvas.width = w; canvas.height = h;
  canvas.getContext("2d").putImageData(new ImageData(new Uint8ClampedArray(rgba.buffer ? rgba.buffer.slice(0) : rgba), w, h), 0, 0);
  return canvas;
}
function decodeQoi(buf){
  var b = new Uint8Array(buf), dv = new DataView(buf);
  if (dv.getUint32(0, false) !== 0x716F6966) throw new Error("Not a QOI file."); // 'qoif'
  var w = dv.getUint32(4, false), h = dv.getUint32(8, false);
  if (!w || !h || w * h > 67108864) throw new Error("That QOI image is too large.");
  var px = new Uint8Array(w * h * 4);
  var index = new Uint8Array(64 * 4);
  var r = 0, g = 0, bl = 0, a = 255, run = 0, p = 14, out = 0;
  function emit(){ px[out++] = r; px[out++] = g; px[out++] = bl; px[out++] = a; }
  for (var i = 0; i < w * h; i++) {
    if (run > 0) { run--; emit(); continue; }
    var b1 = b[p++];
    if (b1 === 0xFE) { r = b[p++]; g = b[p++]; bl = b[p++]; }
    else if (b1 === 0xFF) { r = b[p++]; g = b[p++]; bl = b[p++]; a = b[p++]; }
    else if ((b1 & 0xC0) === 0x00) { var ix = b1 * 4; r = index[ix]; g = index[ix + 1]; bl = index[ix + 2]; a = index[ix + 3]; emit(); continue; }
    else if ((b1 & 0xC0) === 0x40) {
      r = (r + ((b1 >> 4 & 3) - 2)) & 255; g = (g + ((b1 >> 2 & 3) - 2)) & 255; bl = (bl + ((b1 & 3) - 2)) & 255;
    } else if ((b1 & 0xC0) === 0x80) {
      var b2 = b[p++];
      var dg = (b1 & 0x3F) - 32;
      g = (g + dg) & 255;
      r = (r + dg + ((b2 >> 4) - 8)) & 255;
      bl = (bl + dg + ((b2 & 15) - 8)) & 255;
    } else { run = b1 & 0x3F; emit(); continue; }
    var ii = (r * 3 + g * 5 + bl * 7 + a * 11) % 64 * 4;
    index[ii] = r; index[ii + 1] = g; index[ii + 2] = bl; index[ii + 3] = a;
    emit();
  }
  return rgbaCanvas(w, h, px);
}
function decodePnm(buf){
  var b = new Uint8Array(buf);
  var p = 0;
  function tok(){
    while (p < b.length) {
      var c = b[p];
      if (c === 35) { while (p < b.length && b[p] !== 10) p++; }
      else if (c === 32 || c === 9 || c === 13 || c === 10) p++;
      else break;
    }
    var s = "";
    while (p < b.length && b[p] > 32 && b[p] !== 35) s += String.fromCharCode(b[p++]);
    return s;
  }
  var magic = String.fromCharCode(b[0], b[1]);
  if (!/^P[1-6]$/.test(magic)) throw new Error("Not a PNM file (P1-P6).");
  p = 2;
  var w = parseInt(tok(), 10), h = parseInt(tok(), 10);
  if (!w || !h || w * h > 67108864) throw new Error("That image is too large.");
  var maxval = magic === "P1" || magic === "P4" ? 1 : parseInt(tok(), 10);
  if (!maxval) throw new Error("Bad PNM header.");
  p++; // single whitespace after header
  var px = new Uint8Array(w * h * 4);
  var o = 0;
  function put(r, g, bl){ px[o++] = r; px[o++] = g; px[o++] = bl; px[o++] = 255; }
  function scale(v){ return Math.round(v * 255 / maxval); }
  if (magic === "P6") {
    var step = maxval > 255 ? 2 : 1;
    for (var i = 0; i < w * h; i++) {
      if (step === 2) put(scale((b[p] << 8) | b[p + 1]), scale((b[p + 2] << 8) | b[p + 3]), scale((b[p + 4] << 8) | b[p + 5])), p += 6;
      else put(scale(b[p]), scale(b[p + 1]), scale(b[p + 2])), p += 3;
    }
  } else if (magic === "P5") {
    var st5 = maxval > 255 ? 2 : 1;
    for (var i5 = 0; i5 < w * h; i5++) {
      var v = st5 === 2 ? scale((b[p] << 8) | b[p + 1]) : scale(b[p]);
      p += st5; put(v, v, v);
    }
  } else if (magic === "P4") {
    var rowBytes = Math.ceil(w / 8);
    for (var y = 0; y < h; y++) for (var x = 0; x < w; x++) {
      var bit = (b[p + y * rowBytes + (x >> 3)] >> (7 - (x & 7))) & 1;
      put(bit ? 0 : 255, bit ? 0 : 255, bit ? 0 : 255);
    }
  } else { // P1/P2/P3 ascii
    for (var ia = 0; ia < w * h; ia++) {
      if (magic === "P3") put(scale(+tok()), scale(+tok()), scale(+tok()));
      else if (magic === "P2") { var v2 = scale(+tok()); put(v2, v2, v2); }
      else { var bit2 = +tok(); put(bit2 ? 0 : 255, bit2 ? 0 : 255, bit2 ? 0 : 255); }
    }
  }
  return rgbaCanvas(w, h, px);
}
function decodeTga(buf){
  var b = new Uint8Array(buf), dv = new DataView(buf);
  var idLen = b[0], cmap = b[1], type = b[2];
  if (cmap !== 0 || (type !== 2 && type !== 3 && type !== 10 && type !== 11)) throw new Error("Only uncompressed or RLE true-color/grayscale TGA is supported.");
  var w = dv.getUint16(12, true), h = dv.getUint16(14, true), depth = b[16], desc = b[17];
  if (!w || !h || w * h > 67108864) throw new Error("That TGA is too large.");
  var bpp = depth / 8;
  if (bpp !== 3 && bpp !== 4 && bpp !== 1 && bpp !== 2) throw new Error("Unsupported TGA pixel depth: " + depth + ".");
  var p = 18 + idLen;
  var px = new Uint8Array(w * h * 4);
  var topDown = !(desc & 0x20);
  function pos(i){
    var x = i % w, y = Math.floor(i / w);
    var row = topDown ? h - 1 - y : y;
    return (row * w + x) * 4;
  }
  function readPix(){
    var o;
    if (bpp === 1) { var v = b[p++]; o = [v, v, v, 255]; }
    else if (bpp === 2) { var c = b[p] | (b[p + 1] << 8); p += 2; o = [((c >> 10) & 31) * 8, ((c >> 5) & 31) * 8, (c & 31) * 8, (c & 0x8000) ? 255 : 0]; }
    else if (bpp === 3) { o = [b[p + 2], b[p + 1], b[p], 255]; p += 3; }
    else { o = [b[p + 2], b[p + 1], b[p], b[p + 3]]; p += 4; }
    return o;
  }
  var total = w * h, i = 0;
  while (i < total) {
    var c;
    if (type === 10 || type === 11) {
      var header = b[p++], count = (header & 0x7F) + 1;
      if (header & 0x80) {
        c = readPix();
        for (var k = 0; k < count; k++) { var o2 = pos(i++); px[o2] = c[0]; px[o2 + 1] = c[1]; px[o2 + 2] = c[2]; px[o2 + 3] = c[3]; }
      } else {
        for (var k2 = 0; k2 < count; k2++) { c = readPix(); var o3 = pos(i++); px[o3] = c[0]; px[o3 + 1] = c[1]; px[o3 + 2] = c[2]; px[o3 + 3] = c[3]; }
      }
    } else {
      c = readPix();
      var o4 = pos(i++);
      px[o4] = c[0]; px[o4 + 1] = c[1]; px[o4 + 2] = c[2]; px[o4 + 3] = c[3];
    }
  }
  return rgbaCanvas(w, h, px);
}
// 1-bit PCX (fax pages): a set bit is white
function pcxMono(b, w, h, bytesPerLine){
  if (bytesPerLine * 8 < w) throw new Error("That PCX is damaged.");
  var raw = new Uint8Array(bytesPerLine * h), p = 128, o = 0;
  while (o < raw.length && p < b.length) {
    var c = b[p++];
    if ((c & 0xC0) === 0xC0) { var n = c & 0x3F, v = b[p++]; while (n-- && o < raw.length) raw[o++] = v; }
    else raw[o++] = c;
  }
  if (o < raw.length) throw new Error("That PCX is cut short.");
  return monoCanvas(raw, w, h, bytesPerLine);
}
function monoCanvas(raw, w, h, stride){
  var px = new Uint8Array(w * h * 4);
  for (var y = 0; y < h; y++) for (var x = 0; x < w; x++) {
    var v = (raw[y * stride + (x >> 3)] >> (7 - (x & 7))) & 1 ? 255 : 0, i = (y * w + x) * 4;
    px[i] = px[i + 1] = px[i + 2] = v; px[i + 3] = 255;
  }
  return rgbaCanvas(w, h, px);
}
// Microsoft Paint for Windows 1.x/2.x
function decodeMsp(buf){
  var b = new Uint8Array(buf), dv = new DataView(buf), magic = b.length >= 32 ? String.fromCharCode(b[0], b[1], b[2], b[3]) : "";
  if (magic !== "DanM" && magic !== "LinS") throw new Error("Not a Microsoft Paint .msp file.");
  var w = dv.getUint16(4, true), h = dv.getUint16(6, true), stride = (w + 7) >> 3;
  if (!w || !h || w * h > 33554432) throw new Error("That picture size is not supported.");
  var raw = new Uint8Array(stride * h), cut = "That .msp file is cut short.";
  if (magic === "DanM") {
    if (b.length < 32 + raw.length) throw new Error(cut);
    raw.set(b.subarray(32, 32 + raw.length));
  } else {
    var p = 32 + h * 2;
    if (p > b.length) throw new Error(cut);
    for (var y = 0; y < h; y++) {
      var len = dv.getUint16(32 + y * 2, true), end = p + len, o = y * stride, stop = o + stride;
      if (end > b.length) throw new Error(cut);
      if (!len) { raw.fill(255, o, stop); continue; }
      while (p < end) {
        var t = b[p++];
        if (t === 0) { var n = b[p++], v = b[p++]; if (o + n > stop) throw new Error("That .msp file is damaged."); raw.fill(v, o, o + n); o += n; }
        else { if (o + t > stop || p + t > end) throw new Error("That .msp file is damaged."); raw.set(b.subarray(p, p + t), o); p += t; o += t; }
      }
    }
  }
  return monoCanvas(raw, w, h, stride);
}
// DCX: a fax container of PCX pages
async function convertDcx(file, target){
  if (file.size > 64 * 1048576) throw new Error("DCX files are limited to 64 MB.");
  var ab = await file.arrayBuffer(), dv = new DataView(ab);
  if (ab.byteLength < 8 || dv.getUint32(0, true) !== 0x3ADE68B1) throw new Error("Not a DCX file.");
  var offs = [];
  for (var i = 0; i < 1023 && 8 + i * 4 <= ab.byteLength; i++) {
    var off = dv.getUint32(4 + i * 4, true);
    if (!off) break;
    if (off >= ab.byteLength || (offs.length && off <= offs[offs.length - 1])) throw new Error("That DCX page list is damaged.");
    offs.push(off);
  }
  if (!offs.length) throw new Error("That DCX has no pages.");
  var page = function(n){ return canvasToBlob(decodePcx(ab.slice(offs[n], n + 1 < offs.length ? offs[n + 1] : ab.byteLength)), "image/png"); };
  if (target === "png") return page(0);
  if (target !== "zip") throw new Error("Unsupported output.");
  await loadLib("ZIP", SRC_JSZIP, function(){ return !!window.JSZip; });
  var zip = new window.JSZip(), total = 0;
  for (var n = 0; n < offs.length; n++) {
    var png = await page(n); total += png.size;
    if (total > 200 * 1048576) throw new Error("The pages are too large to zip.");
    zip.file("page-" + String(n + 1).padStart(4, "0") + ".png", await png.arrayBuffer());
  }
  return zip.generateAsync({ type: "blob", compression: "DEFLATE" });
}
function decodePcx(buf){
  var b = new Uint8Array(buf), dv = new DataView(buf);
  if (b[0] !== 0x0A) throw new Error("Not a PCX file.");
  var xmin = dv.getUint16(4, true), ymin = dv.getUint16(6, true), xmax = dv.getUint16(8, true), ymax = dv.getUint16(10, true);
  var w = xmax - xmin + 1, h = ymax - ymin + 1;
  var bpp = b[3], planes = b[65], bytesPerLine = dv.getUint16(66, true);
  if (!w || !h || w * h > 67108864) throw new Error("That PCX is too large.");
  if (bpp === 1 && planes === 1) return pcxMono(b, w, h, bytesPerLine);
  if (bpp !== 8) throw new Error("Only 1-bit black-and-white and 8-bit PCX files are supported.");
  if (planes !== 1 && planes !== 3) throw new Error("Only 1- and 3-plane PCX files are supported.");
  var p = 128;
  var raw = new Uint8Array(planes * bytesPerLine * h);
  var o = 0;
  while (o < raw.length && p < b.length) {
    var c = b[p++];
    if ((c & 0xC0) === 0xC0) {
      var count = c & 0x3F, v = b[p++];
      for (var k = 0; k < count && o < raw.length; k++) raw[o++] = v;
    } else raw[o++] = c;
  }
  var px = new Uint8Array(w * h * 4);
  var palette = null;
  if (planes === 1) {
    var palOff = b.length - 769;
    if (palOff >= 0 && b[palOff] === 12) palette = b.subarray(palOff + 1);
    else {
      palette = new Uint8Array(768);
      for (var g = 0; g < 256; g++) palette[g * 3] = palette[g * 3 + 1] = palette[g * 3 + 2] = g;
    }
  }
  for (var y = 0; y < h; y++) for (var x = 0; x < w; x++) {
    var oo = (y * w + x) * 4;
    if (planes === 3) {
      var base = y * 3 * bytesPerLine + x;
      px[oo] = raw[base]; px[oo + 1] = raw[base + bytesPerLine]; px[oo + 2] = raw[base + 2 * bytesPerLine]; px[oo + 3] = 255;
    } else {
      var idx = raw[y * bytesPerLine + x] * 3;
      px[oo] = palette[idx]; px[oo + 1] = palette[idx + 1]; px[oo + 2] = palette[idx + 2]; px[oo + 3] = 255;
    }
  }
  return rgbaCanvas(w, h, px);
}
// ---------- gif output (omggif) ----------
// median cut over 15-bit colors; exact colors are kept when a frame has 255 or fewer
function gifQuantize(px,n){
  const index=new Uint8Array(n),exact=new Map();
  for(let i=0;i<n&&exact.size<=255;i++)if(px[i*4+3]>=128)exact.set(px[i*4]<<16|px[i*4+1]<<8|px[i*4+2],0);
  const palette=[0];
  if(exact.size<=255){
    for(const k of exact.keys()){exact.set(k,palette.length);palette.push(k);}
    for(let i=0;i<n;i++)index[i]=px[i*4+3]<128?0:exact.get(px[i*4]<<16|px[i*4+1]<<8|px[i*4+2]);
  }else{
    const bins=new Map();
    for(let i=0;i<n;i++){if(px[i*4+3]<128)continue;const k=(px[i*4]>>3)<<10|(px[i*4+1]>>3)<<5|px[i*4+2]>>3;let b=bins.get(k);if(!b)bins.set(k,b=[0,0,0,0,k]);b[0]+=px[i*4];b[1]+=px[i*4+1];b[2]+=px[i*4+2];b[3]++;}
    const measure=items=>{let best=0,axis=0;for(let a=0;a<3;a++){let lo=255,hi=0;for(const b of items){const v=b[a]/b[3];if(v<lo)lo=v;if(v>hi)hi=v;}if(hi-lo>best){best=hi-lo;axis=a;}}return {items,axis,score:items.length>1?best*Math.sqrt(items.reduce((s,b)=>s+b[3],0)):0};};
    const boxes=[measure([...bins.values()])];
    while(boxes.length<255){
      let at=0;for(let i=1;i<boxes.length;i++)if(boxes[i].score>boxes[at].score)at=i;if(!boxes[at].score)break;
      const {items,axis}=boxes[at];items.sort((a,b)=>a[axis]/a[3]-b[axis]/b[3]);
      let half=items.reduce((s,b)=>s+b[3],0)/2,cut=0;while(cut<items.length-1&&(half-=items[cut][3])>0)cut++;cut=Math.max(1,cut);
      boxes.splice(at,1,measure(items.slice(0,cut)),measure(items.slice(cut)));
    }
    const map=new Map();
    for(const {items} of boxes){const t=[0,0,0,0];for(const b of items){for(let j=0;j<4;j++)t[j]+=b[j];map.set(b[4],palette.length);}palette.push(Math.round(t[0]/t[3])<<16|Math.round(t[1]/t[3])<<8|Math.round(t[2]/t[3]));}
    for(let i=0;i<n;i++)index[i]=px[i*4+3]<128?0:map.get((px[i*4]>>3)<<10|(px[i*4+1]>>3)<<5|px[i*4+2]>>3);
  }
  let size=2;while(size<palette.length)size*=2;while(palette.length<size)palette.push(0);
  return {index,palette};
}
function canvasToGif(canvas){
  return loadLib("GIF", SRC_OMGGIF, function(){ return !!(window.omggif || window.GifWriter); }).then(function(){
    var lib = window.omggif || window;
    var w = canvas.width, h = canvas.height;
    var data = canvas.getContext("2d").getImageData(0, 0, w, h).data;
    var q = gifQuantize(data, w * h); // palette slot 0 is kept for see-through pixels only
    var holes = false;
    for (var i = 3; i < data.length; i += 4) if (data[i] < 128) { holes = true; break; }
    var buf = new Uint8Array(w * h * 2 + 2048);
    var gw = new lib.GifWriter(buf, w, h, { palette: q.palette });
    gw.addFrame(0, 0, w, h, q.index, holes ? { transparent: 0, delay: 0 } : { delay: 0 });
    return new Blob([buf.slice(0, gw.end())], { type: "image/gif" });
  });
}

// ---------- batch 4: audio/video conversion via ffmpeg.wasm (lazy, single-thread core, main thread) ----------
var SRC_FFCORE_JS = "https://cdn.jsdelivr.net/npm/@ffmpeg/core@0.12.6/dist/umd/ffmpeg-core.js";
var SRC_FFCORE_WASM = "https://cdn.jsdelivr.net/npm/@ffmpeg/core@0.12.6/dist/umd/ffmpeg-core.wasm";
var FF_MAX = 25 * 1024 * 1024;

var AUDIO_FF_IN = ["aiff","aif","amr","ape","au","caf","mp2","m4b","ac3","dts","voc","wv","mka","opus","spx"];
var AUDIO_ARCHIVE19 = ["w64","mpc","tak","8svx"];
var VIDEO_FF_IN = ["mp4","mov","mkv","avi","webm","flv","wmv","m4v","3gp","mpg","mpeg","vob","ogv","ts","mts","m2ts"];

var _ffcore = null, _ffLoading = null;
// Matroska subtitle files: save every track in the file format that matches what it holds
function mksSubtitles240(file, onStatus){
  if (file.size > FF_MAX && !file.decodedFromInput) return Promise.reject(new Error("Subtitle files are limited to 25 MB."));
  var job = ffQueue19.then(async function(){
    var input = new Uint8Array(await file.arrayBuffer()), tracks = [], log = [];
    async function run(args, outputs){
      await ffmpegReady(onStatus);
      var core = _ffcore;
      try {
        core.setLogger(function(m){ log.push(m.message); });
        core.FS.writeFile("input.mks", input);
        core.exec.apply(core, args);
        return outputs.map(function(n){ try { return core.FS.readFile(n).slice(); } catch (e) { return null; } });
      } finally {
        outputs.concat("input.mks").forEach(function(n){ try { core.FS.unlink(n); } catch (e) {} });
        _ffcore = null; _ffLoading = null;
      }
    }
    await run(["-i", "input.mks"], []);
    if (!log.some(function(l){ return /Input #0, matroska/.test(l); })) throw new Error("This is not a Matroska subtitle file.");
    log.forEach(function(l){
      var m = /Stream #0:(\d+)(?:\[\w+\])?(?:\(([A-Za-z-]+)\))?: Subtitle: (\w+)/.exec(l);
      if (!m) return;
      var ext = { subrip: "srt", text: "srt", ass: "ass", ssa: "ass", webvtt: "vtt", hdmv_pgs_subtitle: "sup" }[m[3]];
      if (ext) tracks.push({ index: m[1], lang: m[2] || "", ext: ext });
    });
    if (!tracks.length) throw new Error("No SRT, ASS, WebVTT or Blu-ray subtitle tracks were found in this file.");
    if (tracks.length > 64) throw new Error("This file has more than 64 subtitle tracks.");
    var args = ["-i", "input.mks"], names = [];
    tracks.forEach(function(t, i){
      var out = "track" + i + "." + t.ext; names.push(out);
      // webvtt is rewritten; the others are copied as stored
      args.push("-map", "0:" + t.index, "-c:s", t.ext === "vtt" ? "webvtt" : "copy", out);
    });
    var data = await run(args, names), stem = file.name.replace(/\.[^.]+$/, "");
    if (data.some(function(d){ return !d || !d.length; })) throw new Error("A subtitle track could not be read, so nothing was exported.");
    return { multi: data.map(function(d, i){ return { name: stem + "-track" + (i + 1) + (tracks[i].lang ? "-" + tracks[i].lang : "") + "." + tracks[i].ext, blob: new Blob([d]) }; }), kind: "extract" };
  });
  ffQueue19 = job.then(function(){}, function(){});
  return job;
}

function ffmpegReady(onStatus){
  if (_ffcore) return Promise.resolve(_ffcore);
  if (_ffLoading) return _ffLoading;
  if (onStatus && !_ffParts) onStatus("Loading the audio/video engine (one-time, about 30 MB)\u2026");
  _ffLoading = (_ffParts ? Promise.resolve(_ffParts) : Promise.all([
    fetch(SRC_FFCORE_JS).then(function(r){ if (!r.ok) throw new Error("bad core"); return r.text(); }),
    fetch(SRC_FFCORE_WASM).then(function(r){ if (!r.ok) throw new Error("bad wasm"); return r.arrayBuffer(); })
  ])).then(function(parts){
    _ffParts = parts;
    if (window.createFFmpegCore) return window.createFFmpegCore({ wasmBinary: new Uint8Array(parts[1].slice(0)) });
    return new Promise(function(res, rej){
      var s = document.createElement("script");
      s.src = URL.createObjectURL(new Blob([parts[0]], { type: "text/javascript" }));
      s.onload = res; s.onerror = rej;
      document.head.appendChild(s);
    }).then(function(){
      return window.createFFmpegCore({ wasmBinary: new Uint8Array(parts[1].slice(0)) });
    });
  }).then(function(core){
    return (_ffcore = core);
  }).catch(function(e){
    _ffLoading = null;
    throw new Error("Could not load the audio/video engine. Check your connection and try again.");
  });
  return _ffLoading;
}

var ffQueue19=Promise.resolve();
var _ffParts=null;
function ffmpegConvert(file, target, inExt, onStatus){
  var job=ffQueue19.then(function(){
    // this engine cannot feed these decoders straight into the MP3 or Opus encoders, so go through WAV
    if (["sbc","msbc","aptx","aptxhd"].indexOf(inExt)>=0 && (target==="mp3"||target==="opus")) return ffmpegConvertInner19(file,"wav",inExt,onStatus).then(function(wav){
      var mid=new File([wav],"decoded.wav");mid.decodedFromInput=true;return ffmpegConvertInner19(mid,target,"wav",onStatus);
    });
    return ffmpegConvertInner19(file,target,inExt,onStatus);
  });
  ffQueue19=job.then(function(){},function(){});return job;
}
var FF_RAW_IN={al:["-f","alaw","-ar","8000","-ac","1"],alaw:["-f","alaw","-ar","8000","-ac","1"],ul:["-f","mulaw","-ar","8000","-ac","1"],ulaw:["-f","mulaw","-ar","8000","-ac","1"],sln:["-f","s16le","-ar","8000","-ac","1"],dfpwm:["-f","dfpwm","-ar","48000"],g723:["-f","g723_1"],h261:["-f","h261"],g726:["-f","g726","-code_size","4","-ar","8000"],sbc:["-f","sbc"],msbc:["-f","sbc"],aptx:["-f","aptx","-ar","44100"],aptxhd:["-f","aptx_hd","-ar","48000"],"265":["-f","hevc"]};
function ffmpegConvertInner19(file, target, inExt, onStatus){
  if (file.size > FF_MAX && !file.decodedFromInput) return Promise.reject(new Error("Audio and video files are limited to 25 MB for on-device conversion."));
  return ffmpegReady(onStatus).then(function(core){
    return file.arrayBuffer();
  }).then(function(ab){
    var core = _ffcore;
    // restart markers come out garbled in this engine build, so say so instead of returning a wrong picture
    if (inExt === "jls") { var u = new Uint8Array(ab); for (var k = 0; k + 1 < u.length; k++) { if (u[k] === 0xFF && u[k+1] === 0xDA) break; if (u[k] === 0xFF && u[k+1] === 0xDD) throw new Error("This JPEG-LS picture uses restart markers, which this page cannot decode correctly."); } }
    var inName = "input." + inExt;
    var outName = "output." + target;
    try { core.FS.unlink(outName); } catch (e) {}
    core.FS.writeFile(inName, new Uint8Array(ab));
    if (onStatus) onStatus("Converting on this device. The page may pause while it works\u2026");
    // Let the status paint before the engine blocks the tab.
    return new Promise(function(r){ setTimeout(r, 80); }).then(function(){
      var args;
      if (target === "mp3") args = ["-i", inName, "-vn", "-codec:a", "libmp3lame", "-b:a", "192k", outName];
      else if (target === "ogg") args = ["-i", inName, "-vn", "-af", "aformat=sample_rates=8000|11025|16000|22050|32000|44100|48000|96000", "-codec:a", "libvorbis", "-q:a", "5", outName];
      else if (target === "opus") args = ["-i", inName, "-vn", "-af", "aformat=channel_layouts=mono|stereo", "-rematrix_maxval", "1.0", "-codec:a", "libopus", "-b:a", "128k", "-compression_level", "0", outName] // 160k or default complexity crashes this wasm engine on stereo input;
      else if (target === "wav") args = ["-i", inName, "-vn", "-codec:a", "pcm_s16le", outName];
      else if (target === "png") args = ["-i", inName, "-frames:v", "1", outName];
      else if (target === "gif") args = ["-i", inName, "-vf", "fps=10,scale=480:-1:flags=lanczos", "-t", "15", outName];
      else if (target === "webm") args = ["-i", inName, "-codec:v", "libvpx", "-crf", "10", "-b:v", "1M", "-codec:a", "libvorbis", "-q:a", "4", outName];
      else args = ["-i", inName, "-vf", "pad=ceil(iw/2)*2:ceil(ih/2)*2", "-codec:v", "libx264", "-preset", "veryfast", "-crf", "23", "-pix_fmt", "yuv420p", "-codec:a", "aac", "-b:a", "128k", "-movflags", "+faststart", outName]; // mp4
      if (Object.prototype.hasOwnProperty.call(FF_RAW_IN,inExt)) args = FF_RAW_IN[inExt].concat(args);
      var code, data=null;
      try {
        code = core.exec.apply(core,args);
        if (code===0) data=core.FS.readFile(outName);
      } catch (e) {
        _ffcore=null;_ffLoading=null;
        throw new Error("The audio/video engine stopped while reading this file. Try another output format.");
      } finally {
        try {core.FS.unlink(inName);} catch (e) {}
        try {core.FS.unlink(outName);} catch (e) {}
        // a reused engine crashes on some later jobs, so each job gets a fresh one
        _ffcore=null;_ffLoading=null;
      }
      if (code !== 0 || !data || !data.length) throw new Error("That file could not be converted (the engine rejected it).");
      var mimes = { mp3: "audio/mpeg", ogg: "audio/ogg", opus: "audio/ogg", wav: "audio/wav", gif: "image/gif", png: "image/png", mp4: "video/mp4", webm: "video/webm" };
      return new Blob([data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength)], { type: mimes[target] || "application/octet-stream" });
    });
  });
}

// routes: which conversions go through ffmpeg
// batch 17: more containers the same engine reads, each checked against a real sample file
var FFA110 = "aa3 aea apc apm ast aud awb bcstm bfstm brstm dff dss eac3 ec3 g722 iss mlp nist sph oma qcp rsd shn xa xma xwm xwma thd adx sf sox mmf tco rf64".split(" ");
var FFAV110 = "amv bik roq smk mxf nsv rm thp mve str tgv tgq vmd wve mad nut gxf swf dv".split(" ");
var FFV110 = "h264 264 h265 hevc fli y4m m1v m2v mjpeg mjpg ivf cmv vp6".split(" ");
var FFI112 = "jls pct pict txd pix xface pic".split(" "); // still pictures, decoded by the same engine
// phone, camera and disc spellings of containers the engine already reads
var FFA113 = "m4r 3ga f4a f4b adts".split(" ");
var FFAV113 = "3g2 3gpp qt lrv insv ismv mk3d trp m2t tod m2p vro mpe".split(" ");
function ffTargetsFor(ext){
  if (FFA113.includes(ext)) return ["mp3","wav","ogg","opus"];
  if (FFAV113.includes(ext)) return ["mp4","webm","gif","mp3"];
  if (FFI112.includes(ext)) return ["png"];
  if (ext === "iss") return ["mp3","wav","ogg"]; // opus came out short for this one
  if (FFA110.includes(ext)) return ["mp3","wav","ogg","opus"];
  if (FFAV110.includes(ext)) return ["mp4","webm","gif","mp3"];
  if (FFV110.includes(ext)) return ["mp4","webm","gif"];
  if (AUDIO_ARCHIVE19.includes(ext)) return ext === "tak" ? ["wav","ogg"] : ["mp3","wav","ogg"];
  if (AUDIO_FF_IN.indexOf(ext) >= 0) return ["mp3","wav","ogg","opus"];
  if (VIDEO_FF_IN.indexOf(ext) >= 0) {
    var t = ["mp3","gif","mp4","webm"];
    return t.filter(function(o){ return o !== ext; });
  }
  return [];
}

// ---------- batch 5: xps, ods, vcf, ics, docx output, 3mf/dae/glb/gltf meshes ----------
var SRC_DOCX = "https://cdn.jsdelivr.net/npm/docx@8.5.0/build/index.umd.js";

// ---------- xps -> txt (zip of XAML pages) ----------
function xpsToTxt(file){
  if (file.size > 48 * 1024 * 1024) return Promise.reject(new Error("XPS files are limited to 48 MB."));
  return loadLib("ZIP", SRC_JSZIP, function(){ return !!window.JSZip; }).then(function(){
    return file.arrayBuffer();
  }).then(function(ab){
    return window.JSZip.loadAsync(ab);
  }).then(function(zip){
    var names = Object.keys(zip.files).filter(function(n){
      return /\.fpage$/i.test(n);
    }).sort();
    if (!names.length) throw new Error("Not an XPS document (no pages found).");
    return Promise.all(names.map(function(n){ return zip.file(n).async("text"); })).then(function(pages){
      var text = pages.map(function(p){
        var out = [];
        var re = /UnicodeString="([^"]*)"/g, m;
        while ((m = re.exec(p))) out.push(m[1]);
        return out.join(" ").replace(/\s+/g, " ").trim();
      }).filter(function(s){ return s; }).join("\n\n");
      if (!text) throw new Error("No text found in that XPS file.");
      return new Blob([text + "\n"], { type: "text/plain" });
    });
  }, function(){ throw new Error("That file is not a readable XPS (it should be a ZIP-based document)."); });
}

// ---------- vcf / ics -> csv ----------
function csvLine(vals){
  return vals.map(function(v){
    v = v === null || v === undefined ? "" : String(v);
    return /[",\r\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v;
  }).join(",");
}
function unfoldIcals(text){ // iCalendar/vCard line folding: continuation lines start with space/tab
  return text.replace(/\r\n?/g, "\n").replace(/\n[ \t]/g, "");
}
function vcardProp(card, name){
  var re = new RegExp("^" + name + "(?:;[^:]*)?:(.*)$", "mi");
  var m = re.exec(card);
  return m ? m[1].trim() : "";
}
function icsText(event, name){
  return vcardProp(event, name).replace(/\\([\\;,nN])/g, function(_, c){ return c === "n" || c === "N" ? "\n" : c; });
}
function vcfToCsv(text){
  var cards = unfoldIcals(text).split(/BEGIN:VCARD/i).slice(1);
  if (!cards.length) throw new Error("No contacts found in that vCard file.");
  var rows = [["name","first","last","phone","email","org","title"].join(",")];
  cards.forEach(function(c){
    var fn = vcardProp(c, "FN");
    var n = vcardProp(c, "N").split(";");
    var tel = vcardProp(c, "TEL");
    var email = vcardProp(c, "EMAIL");
    rows.push(csvLine([fn, n[1] || "", n[0] || "", tel, email, vcardProp(c, "ORG"), vcardProp(c, "TITLE")]));
  });
  return new Blob([rows.join("\r\n") + "\r\n"], { type: "text/csv" });
}
function icsToCsv(text){
  var events = unfoldIcals(text).split(/BEGIN:VEVENT/i).slice(1);
  if (!events.length) throw new Error("No events found in that calendar file.");
  function dt(v){ // 20261214T170000Z -> 2026-12-14 17:00 UTC
    var m = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})/.exec(v);
    return m ? m[1] + "-" + m[2] + "-" + m[3] + " " + m[4] + ":" + m[5] : v;
  }
  var rows = [["summary","start","end","location","description"].join(",")];
  events.forEach(function(e){
    rows.push(csvLine([
      icsText(e, "SUMMARY"), dt(vcardProp(e, "DTSTART")), dt(vcardProp(e, "DTEND")),
      icsText(e, "LOCATION"), icsText(e, "DESCRIPTION").replace(/\\n/gi, " ").replace(/\\,/g, ",")
    ]));
  });
  return new Blob([rows.join("\r\n") + "\r\n"], { type: "text/csv" });
}

// ---------- docx output (docx.js) ----------
function makeDocx(paragraphs){
  return loadLib("DOCX", SRC_DOCX, function(){ return !!window.docx; }).then(function(){
    var d = window.docx;
    var doc = new d.Document({
      sections: [{ properties: {}, children: paragraphs }]
    });
    return d.Packer.toBlob(doc);
  });
}
function txtToDocx(text){
  return loadLib("DOCX", SRC_DOCX, function(){ return !!window.docx; }).then(function(){
    var d = window.docx;
    return makeDocx(text.replace(/\r\n?/g, "\n").split("\n").map(function(line){
      return new d.Paragraph({ text: line });
    }));
  });
}
function mdToDocx(text){
  var d;
  return loadLib("DOCX", SRC_DOCX, function(){ return !!window.docx; }).then(function(){
    d = window.docx;
    var paras = [];
    text.replace(/\r\n?/g, "\n").split("\n").forEach(function(line){
      var h = /^(#{1,6})\s+(.*)$/.exec(line);
      if (h) {
        var level = d.HeadingLevel["HEADING_" + h[1].length];
        paras.push(new d.Paragraph({ text: h[2].replace(/[*`]/g, ""), heading: level }));
      } else if (/^\s*[-*+]\s+/.test(line)) {
        paras.push(new d.Paragraph({ text: line.replace(/^\s*[-*+]\s+/, "").replace(/[*`]/g, ""), bullet: { level: 0 } }));
      } else if (/^\s*\d+\.\s+/.test(line)) {
        paras.push(new d.Paragraph({ text: line.replace(/^\s*\d+\.\s+/, "").replace(/[*`]/g, "") }));
      } else {
        paras.push(new d.Paragraph({ text: line.replace(/(\*\*|__)(.*?)\1/g, "$2").replace(/`/g, "") }));
      }
    });
    var doc = new d.Document({ sections: [{ properties: {}, children: paras }] });
    return d.Packer.toBlob(doc);
  });
}

// ---------- 3mf -> mesh (zip of XML) ----------
function threeMfToMesh(file){
  if (file.size > 24 * 1024 * 1024) return Promise.reject(new Error("Mesh files are limited to 24 MB."));
  return loadLib("ZIP", SRC_JSZIP, function(){ return !!window.JSZip; }).then(function(){
    return file.arrayBuffer();
  }).then(function(ab){
    return window.JSZip.loadAsync(ab);
  }).then(function(zip){
    var names = Object.keys(zip.files).filter(function(n){ return /\.model$/i.test(n); });
    if (!names.length) throw new Error("Not a 3MF file (no model found).");
    return zip.file(names[0]).async("text");
  }).then(function(text){
    var doc = xmlDoc(text);
    var verts = [];
    var vEls = doc.getElementsByTagNameNS("*", "vertex");
    for (var i = 0; i < vEls.length; i++) {
      verts.push(parseFloat(vEls[i].getAttribute("x")), parseFloat(vEls[i].getAttribute("y")), parseFloat(vEls[i].getAttribute("z")));
    }
    var out = [];
    var tEls = doc.getElementsByTagNameNS("*", "triangle");
    for (var t = 0; t < tEls.length; t++) {
      [1, 2, 3].forEach(function(k){
        var idx = parseInt(tEls[t].getAttribute("v" + k), 10) * 3;
        out.push(verts[idx], verts[idx + 1], verts[idx + 2]);
      });
    }
    if (!out.length) throw new Error("No triangles found in that 3MF file.");
    return { pos: new Float32Array(out) };
  });
}

// ---------- dae (COLLADA) -> mesh ----------
function daeToMesh(text){
  var doc = xmlDoc(text);
  var srcs = {};
  var fa = doc.getElementsByTagNameNS("*", "float_array");
  for (var i = 0; i < fa.length; i++) {
    var id = fa[i].getAttribute("id");
    if (id) srcs["#" + id] = fa[i].textContent.trim().split(/\s+/).map(parseFloat);
  }
  var sEls = doc.getElementsByTagNameNS("*", "source");
  for (var s = 0; s < sEls.length; s++) {
    var sid = sEls[s].getAttribute("id");
    var inner = sEls[s].getElementsByTagNameNS("*", "float_array")[0];
    if (sid && inner) srcs["#" + sid] = inner.textContent.trim().split(/\s+/).map(parseFloat);
  }
  function floatSource(verticesEl){
    var inputs = verticesEl.getElementsByTagNameNS("*", "input");
    for (var i = 0; i < inputs.length; i++) {
      if (inputs[i].getAttribute("semantic") === "POSITION") {
        var arr = srcs[inputs[i].getAttribute("source")];
        if (!arr) throw new Error("Bad COLLADA reference.");
        return arr;
      }
    }
    throw new Error("No POSITION source in COLLADA file.");
  }
  var out = [];
  var tris = doc.getElementsByTagNameNS("*", "triangles");
  for (var t = 0; t < tris.length; t++) {
    var verts = null, vOff = 0, maxOff = 1;
    var inputs = tris[t].getElementsByTagNameNS("*", "input");
    for (var k = 0; k < inputs.length; k++) {
      var off = parseInt(inputs[k].getAttribute("offset") || "0", 10);
      if (inputs[k].getAttribute("semantic") === "VERTEX") { vOff = off; }
      maxOff = Math.max(maxOff, off + 1);
    }
    var vEls = tris[t].getElementsByTagNameNS("*", "vertices");
    // resolve VERTEX semantic through the referenced <vertices> element
    var vref = null;
    for (var k2 = 0; k2 < inputs.length; k2++) {
      if (inputs[k2].getAttribute("semantic") === "VERTEX") vref = inputs[k2].getAttribute("source");
    }
    if (vref) {
      var vEl = doc.getElementById(vref.slice(1));
      if (vEl) verts = floatSource(vEl);
    }
    if (!verts) continue;
    var p = tris[t].getElementsByTagNameNS("*", "p")[0];
    if (!p) continue;
    var idx = p.textContent.trim().split(/\s+/).map(Number);
    var count = parseInt(tris[t].getAttribute("count"), 10);
    for (var tri = 0; tri < count; tri++) {
      for (var v = 0; v < 3; v++) {
        var vi = idx[(tri * 3 + v) * maxOff + vOff] * 3;
        out.push(verts[vi], verts[vi + 1], verts[vi + 2]);
      }
    }
  }
  if (!out.length) throw new Error("No triangles found in that COLLADA file (only plain <triangles> meshes are supported).");
  return { pos: new Float32Array(out) };
}

// ---------- glb/gltf -> mesh ----------
var GLTF_COMP = { 5120: Int8Array, 5121: Uint8Array, 5122: Int16Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array };
var GLTF_SIZE = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
function gltfAccessors(json, bin){
  return function(ai){
    var acc = json.accessors[ai];
    var bv = json.bufferViews[acc.bufferView];
    var T = GLTF_COMP[acc.componentType];
    if (!T) throw new Error("Unsupported glTF accessor type.");
    var byteOffset = (bv.byteOffset || 0) + (acc.byteOffset || 0);
    var count = acc.count * GLTF_SIZE[acc.type];
    return new T(bin.slice(byteOffset, byteOffset + count * T.BYTES_PER_ELEMENT));
  };
}
function gltfMeshFromJson(json, bin){
  if (!json.meshes || !json.meshes.length) throw new Error("No meshes in that glTF file.");
  var read = gltfAccessors(json, bin);
  var out = [];
  // node world transforms (matrix or TRS), default identity
  function matIdentity(){ return [1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1]; }
  function matMul(a, b){
    var r = new Array(16);
    for (var c = 0; c < 4; c++) for (var row = 0; row < 4; row++) {
      r[c*4+row] = a[row]*b[c*4] + a[4+row]*b[c*4+1] + a[8+row]*b[c*4+2] + a[12+row]*b[c*4+3];
    }
    return r;
  }
  function trsToMat(n){
    if (n.matrix) return n.matrix;
    var t = n.translation || [0,0,0], q = n.rotation || [0,0,0,1], s = n.scale || [1,1,1];
    var x=q[0], y=q[1], z=q[2], w=q[3];
    return [
      (1-2*(y*y+z*z))*s[0], (2*(x*y+z*w))*s[0], (2*(x*z-y*w))*s[0], 0,
      (2*(x*y-z*w))*s[1], (1-2*(x*x+z*z))*s[1], (2*(y*z+x*w))*s[1], 0,
      (2*(x*z+y*w))*s[2], (2*(y*z-x*w))*s[2], (1-2*(x*x+y*y))*s[2], 0,
      t[0], t[1], t[2], 1
    ];
  }
  function applyMat(m, x, y, z){
    return [m[0]*x + m[4]*y + m[8]*z + m[12], m[1]*x + m[5]*y + m[9]*z + m[13], m[2]*x + m[6]*y + m[10]*z + m[14]];
  }
  function emitMesh(mi, world){
    json.meshes[mi].primitives.forEach(function(prim){
      if (prim.mode !== undefined && prim.mode !== 4) return; // triangles only
      var pos = read(prim.attributes.POSITION);
      if (!pos) return;
      var idx = prim.indices !== undefined ? read(prim.indices) : null;
      var n = idx ? idx.length : pos.length / 3;
      for (var i = 0; i < n; i++) {
        var vi = idx ? idx[i] : i;
        var p = applyMat(world, pos[vi*3], pos[vi*3+1], pos[vi*3+2]);
        out.push(p[0], p[1], p[2]);
      }
    });
  }
  function walk(ni, parent){
    var n = json.nodes[ni];
    var world = matMul(parent, trsToMat(n));
    if (n.mesh !== undefined) emitMesh(n.mesh, world);
    (n.children || []).forEach(function(c){ walk(c, world); });
  }
  var scenes = json.scenes || [];
  var sceneIdx = json.scene || 0;
  var roots = scenes[sceneIdx] ? scenes[sceneIdx].nodes : [];
  if (!roots.length && json.nodes) roots = json.nodes.map(function(n, i){ return i; });
  if (!roots.length) {
    // No scene graph: emit every mesh untransformed.
    json.meshes.forEach(function(m, mi){ emitMesh(mi, matIdentity()); });
  } else {
    roots.forEach(function(r){ walk(r, matIdentity()); });
  }
  if (!out.length) throw new Error("No triangle geometry found in that glTF file.");
  return { pos: new Float32Array(out) };
}
function glbToMesh(buf){
  var dv = new DataView(buf);
  if (dv.getUint32(0, true) !== 0x46546C67) throw new Error("Not a GLB file."); // 'glTF'
  var jsonLen = dv.getUint32(12, true);
  if (dv.getUint32(16, true) !== 0x4E4F534A) throw new Error("Bad GLB (no JSON chunk)."); // 'JSON'
  var json = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 20, jsonLen)));
  var binStart = 20 + jsonLen;
  var bin = new ArrayBuffer(0);
  if (binStart + 8 <= buf.byteLength) {
    var binLen = dv.getUint32(binStart, true);
    if (dv.getUint32(binStart + 4, true) === 0x004E4942) { // 'BIN\0'
      bin = buf.slice(binStart + 8, binStart + 8 + binLen);
    }
  }
  return gltfMeshFromJson(json, bin);
}
function gltfToMesh(text){
  var json = JSON.parse(text);
  var bin = new ArrayBuffer(0);
  var uri = json.buffers && json.buffers[0] && json.buffers[0].uri;
  if (uri) {
    var m = /^data:.*?;base64,(.*)$/.exec(uri);
    if (!m) throw new Error("glTF with external .bin files is not supported; use a GLB or embed the buffer.");
    var raw = atob(m[1]);
    var u = new Uint8Array(raw.length);
    for (var i = 0; i < raw.length; i++) u[i] = raw.charCodeAt(i);
    bin = u.buffer;
  }
  return gltfMeshFromJson(json, bin);
}

// ---------- batch 6: sqlite, 7z-family archives, psd, ipynb, tex, bib/ris ----------
var SRC_SQLJS = "https://cdn.jsdelivr.net/npm/sql.js@1.12.0/dist/sql-wasm.js";
var SRC_SQLJS_WASM = "https://cdn.jsdelivr.net/npm/sql.js@1.12.0/dist/sql-wasm.wasm";
var SRC_7Z = "https://cdn.jsdelivr.net/npm/7z-wasm@1.2.0/7zz.umd.js";
var SRC_7Z_WASM = "https://cdn.jsdelivr.net/npm/7z-wasm@1.2.0/7zz.wasm";
var SRC_AGPSD = "https://cdn.jsdelivr.net/npm/ag-psd@27.0.0/dist/bundle.js";

// generic main-thread emscripten loader (proven pattern from the ffmpeg engine)
function emscriptenLoad(cacheKey, jsUrl, wasmUrl, globalName, onStatus, label){
  if (_libCache[cacheKey]) return _libCache[cacheKey];
  if (onStatus) onStatus("Loading the " + label + " engine (one-time download)…");
  _libCache[cacheKey] = Promise.all([
    fetch(jsUrl).then(function(r){ if (!r.ok) throw new Error("bad js"); return r.text(); }),
    fetch(wasmUrl).then(function(r){ if (!r.ok) throw new Error("bad wasm"); return r.arrayBuffer(); })
  ]).then(function(parts){
    return new Promise(function(res, rej){
      var s = document.createElement("script");
      s.src = URL.createObjectURL(new Blob([parts[0]], { type: "text/javascript" }));
      s.onload = res; s.onerror = rej;
      document.head.appendChild(s);
    }).then(function(){
      return window[globalName]({ wasmBinary: new Uint8Array(parts[1]) });
    });
  }).catch(function(e){
    delete _libCache[cacheKey];
    throw new Error("Could not load the " + label + " engine. Check your connection and try again.");
  });
  return _libCache[cacheKey];
}

// ---------- sqlite -> csv (one file per table) / json ----------
function sqliteConvert(file, target, onStatus){
  if (file.size > 48 * 1024 * 1024) return Promise.reject(new Error("Database files are limited to 48 MB."));
  return emscriptenLoad("sqljs", SRC_SQLJS, SRC_SQLJS_WASM, "initSqlJs", onStatus, "database")
    .then(function(SQL){ return file.arrayBuffer().then(function(ab){ return new SQL.Database(new Uint8Array(ab)); }); })
    .then(function(db){
      try {
        var tables = [];
        var res = db.exec("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name");
        if (res.length) res[0].values.forEach(function(r){ tables.push(r[0]); });
        if (!tables.length) throw new Error("No tables found in that database.");
        if (target === "json") {
          var out = Object.create(null);
          tables.forEach(function(t){
            var r = db.exec('SELECT * FROM "' + t.replace(/"/g, '""') + '"');
            out[t] = r.length ? r[0].values.map(function(row){
              var o = Object.create(null);
              r[0].columns.forEach(function(c, i){ o[c] = row[i]; });
              return o;
            }) : [];
          });
          return new Blob([JSON.stringify(out, null, 2) + "\n"], { type: "application/json" });
        }
        var multi = tables.map(function(t){
          var r = db.exec('SELECT * FROM "' + t.replace(/"/g, '""') + '"');
          var lines = [];
          if (r.length) {
            lines.push(r[0].columns.map(function(c){ return csvEsc(c); }).join(","));
            r[0].values.forEach(function(row){
              lines.push(row.map(function(v){ return csvEsc(v === null ? "" : typeof v === "object" ? JSON.stringify(v) : String(v)); }).join(","));
            });
          }
          return { name: t.replace(/[\\/:*?"<>|]/g, "_") + ".csv", blob: new Blob([lines.join("\r\n") + "\r\n"], { type: "text/csv" }) };
        });
        return { multi: multi, kind: "convert" };
      } finally { db.close(); }
    });
}
function csvEsc(s){
  return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}

// ---------- 7z family extraction ----------
var SEVENZ_IN = ["7z","rar","tar.bz2","tbz2","tbz","tar.xz","txz","cab","iso","gz","bz2","xz","lzma","z"];
var _sevenZSeq = 0;
var ARCHIVE_EXTRA31 = ["arj","lzh","wim"], archiveQueue31 = Promise.resolve();
function unpackExtra31(file,ext,onStatus){
  if(!file.size||file.size>ARCHIVE_MAX_FILE)return Promise.reject(new Error("Archives are limited to 64 MB."));
  var work=archiveQueue31.then(async function(){
    if(onStatus)onStatus("Extracting on this device…");
    var buffer=await file.arrayBuffer();
    return new Promise(function(resolve,reject){
      var worker=new Worker(new URL("extra-archive-worker.js?v=1",location.href));
      var timer=setTimeout(function(){finish(new Error("This archive took too long to extract."));},40000);
      function finish(err,entries){
        clearTimeout(timer);worker.terminate();
        if(err)reject(err);
        else {try{resolve({multi:extractFiles(entries),kind:"extract"});}catch(e){reject(e);}}
      }
      worker.onmessage=function(ev){var x=ev.data;if(x.error)finish(new Error(x.error));else if(Array.isArray(x.entries))finish(null,x.entries);else finish(new Error("The archive reader returned no files."));};
      worker.onerror=function(ev){ev.preventDefault();finish(new Error("Could not start the on-device archive reader."));};
      try{worker.postMessage({buffer:buffer,ext:ext},[buffer]);}catch(e){finish(e);}
    });
  });
  archiveQueue31=work.then(function(){},function(){});
  return work;
}
function sevenZConvert(file, onStatus, keepRaw){
  if (file.size > 64 * 1024 * 1024) return Promise.reject(new Error("Archives are limited to 64 MB."));
  return emscriptenLoad("sevenz", SRC_7Z, SRC_7Z_WASM, "SevenZip", onStatus, "archive")
    .then(function(sz){ return file.arrayBuffer().then(function(ab){ return { sz: sz, ab: ab }; }); })
    .then(function(ctx){
      var sz = ctx.sz;
      var seq = ++_sevenZSeq;
      if (onStatus) onStatus("Extracting on this device…");
      function collect(dir, prefix, entries){
        sz.FS.readdir(dir).forEach(function(name){
          if (name === "." || name === "..") return;
          var path = dir + "/" + name;
          var st = sz.FS.lstat(path);
          if (sz.FS.isLink(st.mode)) return; // shortcuts inside packages carry no data
          if (sz.FS.isDir(st.mode)) collect(path, prefix + name + "/", entries);
          else entries.push({ name: prefix + name, data: sz.FS.readFile(path), path: path });
        });
      }
      function cleanup(entries){
        entries.forEach(function(e){ try { sz.FS.unlink(e.path); } catch (err) {} });
      }
      function isTar(data){
        return data.length > 262 && data[257] === 0x75 && data[258] === 0x73 && data[259] === 0x74 && data[260] === 0x61 && data[261] === 0x72; // 'ustar'
      }
      var data = new Uint8Array(ctx.ab);
      var name = file.name;
      var entries = null;
      for (var level = 0; level < 3; level++) {
        var inPath = "/in" + seq + "_" + level + ".bin";
        var outDir = "/out" + seq + "_" + level;
        sz.FS.writeFile(inPath, data);
        // -snld: rpm build-id links point outside the folder; 7-Zip otherwise fails the whole package
        var code = sz.callMain(["x", "-y"].concat(/\.rpm$/i.test(name) ? ["-snld"] : [], ["-o" + outDir, inPath]));
        try { sz.FS.unlink(inPath); } catch (e) {}
        if (code !== 0) { try { sz.reset(); } catch (e) {} throw new Error("That archive could not be extracted here (it may be encrypted or use an unsupported variant)."); }
        entries = [];
        collect(outDir, "", entries);
        // an .rpm unpacks to its compressed cpio payload first
        if (entries.length === 1 && name !== "lzip-member.lzma" && (isTar(entries[0].data) || (/\.rpm$/i.test(name) && /\.(cpio|xz|zst|zstd|gz|bz2|lzma)$|^[^.]*$/i.test(entries[0].name) && level < 2))) {
          // 7z unpacks one layer at a time: tar.bz2/tar.xz first yield the inner .tar
          data = entries[0].data;
          cleanup(entries);
          continue;
        }
        break;
      }
      var finalEntries = entries.map(function(e){ return { name: e.name, data: e.data }; });
      cleanup(entries);
      try { sz.reset(); } catch (e) {}
      if (keepRaw) {
        if (finalEntries.reduce(function(n,e){ return n + e.data.length; }, 0) > ARCHIVE_MAX_TOTAL) throw new Error("This unpacks to more than 192 MB; too big to handle in the browser.");
        return finalEntries;
      }
      if (!finalEntries.length) throw new Error("No files were found inside (the disk or archive looks empty).");
      return { multi: extractFiles(finalEntries), kind: "extract" };
    });
}

// An AppImage is a small program followed by its file system: find where the program ends
async function appImagePayload(file){
  var head = new Uint8Array(await file.slice(0, 64).arrayBuffer()), d = new DataView(head.buffer);
  if (head.length < 64 || d.getUint32(0) !== 0x7F454C46 || head[5] !== 1) throw new Error("This is not an AppImage.");
  var wide = head[4] === 2;
  var at = wide ? Number(d.getBigUint64(40, true)) + d.getUint16(58, true) * d.getUint16(60, true)
                : d.getUint32(32, true) + d.getUint16(46, true) * d.getUint16(48, true);
  var magic = await file.slice(at, at + 4).text();
  if (magic !== "hsqs") throw new Error("No SquashFS file system was found. Older ISO-style AppImages are not supported.");
  return new File([file.slice(at)], "payload.squashfs");
}

// ---------- psd/psb input (ag-psd) ----------
function psdToCanvas(file){
  return loadLib("PSD", SRC_AGPSD, function(){ return !!window.agPsd; }).then(function(){
    return file.arrayBuffer();
  }).then(function(ab){
    var psd = window.agPsd.readPsd(ab, { useImageData: true, skipLayerImageData: true, skipLinkedFilesData: true, skipThumbnail: true });
    var img = psd.imageData;
    if (!img || !img.width || !img.height) throw new Error("No flattened image found in that PSD (flattened preview missing).");
    var canvas = document.createElement("canvas");
    canvas.width = img.width; canvas.height = img.height;
    canvas.getContext("2d").putImageData(new ImageData(new Uint8ClampedArray(img.data.buffer ? img.data.buffer.slice(0) : img.data), img.width, img.height), 0, 0);
    return canvas;
  });
}

// ---------- ipynb -> py / md ----------
function ipynbConvert(text, target){
  var nb = JSON.parse(text);
  if (!nb || !Array.isArray(nb.cells)) throw new Error("Not a notebook (no cells).");
  function src(c){ return Array.isArray(c.source) ? c.source.join("") : (c.source || ""); }
  if (target === "py") {
    var code = nb.cells.filter(function(c){ return c.cell_type === "code"; }).map(function(c){ return src(c); });
    if (!code.length) throw new Error("That notebook has no code cells.");
    return new Blob([code.join("\n\n# %%\n\n") + "\n"], { type: "text/x-python" });
  }
  var parts = [];
  nb.cells.forEach(function(c){
    if (c.cell_type === "markdown") parts.push(src(c));
    else if (c.cell_type === "code") parts.push("```python\n" + src(c) + "\n```");
  });
  if (!parts.length) throw new Error("That notebook is empty.");
  return new Blob([parts.join("\n\n") + "\n"], { type: "text/markdown" });
}

// ---------- latex -> txt ----------
function texToTxt(text){
  var t = text.replace(/\r\n?/g, "\n");
  t = t.replace(/(^|[^\\])%.*$/gm, "$1"); // comments
  var docStart = t.indexOf("\\begin{document}");
  if (docStart >= 0) t = t.slice(docStart + 16);
  t = t.replace(/\\end\{document\}[\s\S]*$/, "");
  t = t.replace(/\\(section|subsection|subsubsection|chapter|paragraph)\*?\{([^{}]*)\}/g, "\n\n$2\n\n");
  t = t.replace(/\\(textbf|emph|textit|texttt|underline|textrm|textsf|textsc)\{([^{}]*)\}/g, "$2");
  t = t.replace(/\\(item)\s+/g, "\n- ");
  t = t.replace(/\\(begin|end)\{[^{}]*\}(\[[^\]]*\])?/g, "\n");
  t = t.replace(/\\(usepackage|documentclass|newcommand|renewcommand|setlength|pagestyle|thispagestyle|title|author|date|maketitle|tableofcontents|label|ref|cite|bibliography|bibliographystyle)[^\n]*/g, "");
  t = t.replace(/\\(hline|hline\\|toprule|midrule|bottomrule)/g, "\n");
  t = t.replace(/\\([a-zA-Z]+)\*?/g, " ");
  t = t.replace(/[{}]/g, "");
  t = t.replace(/~/g, " ");
  return t.replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim() + "\n";
}

// ---------- bib / ris -> json / csv ----------
function parseBib(text){
  var entries = [];
  var re = /@(\w+)\s*\{\s*([^,\s]+)\s*,/g, m;
  while ((m = re.exec(text))) {
    var entry = { type: m[1].toLowerCase(), key: m[2] };
    var depth = 1, i = re.lastIndex, start = i;
    while (i < text.length && depth > 0) {
      if (text[i] === "{") depth++;
      else if (text[i] === "}") depth--;
      i++;
    }
    var body = text.slice(start, i - 1);
    var fre = /(\w+)\s*=\s*[{"]([^}"]*)[}"]/g, fm;
    while ((fm = fre.exec(body))) entry[fm[1].toLowerCase()] = fm[2].trim();
    entries.push(entry);
    re.lastIndex = i;
  }
  if (!entries.length) throw new Error("No entries found in that BibTeX file.");
  return entries;
}
function parseRis(text){
  var entries = [], cur = null;
  text.replace(/\r\n?/g, "\n").split("\n").forEach(function(line){
    var m = /^([A-Z0-9]{2})  - (.*)$/.exec(line);
    if (!m) return;
    if (m[1] === "TY") { cur = { type: m[2] }; entries.push(cur); }
    else if (m[1] === "ER") cur = null;
    else if (cur) {
      if (cur[m[1]] !== undefined) cur[m[1]] += "; " + m[2];
      else cur[m[1]] = m[2];
    }
  });
  entries = entries.filter(function(e){ return Object.keys(e).length > 1; });
  if (!entries.length) throw new Error("No records found in that RIS file.");
  return entries;
}
function entriesToOut(entries, target){
  if (target === "json") return new Blob([JSON.stringify(entries, null, 2) + "\n"], { type: "application/json" });
  var cols = [];
  entries.forEach(function(e){ Object.keys(e).forEach(function(k){ if (cols.indexOf(k) < 0) cols.push(k); }); });
  var lines = [cols.map(csvEsc).join(",")];
  entries.forEach(function(e){
    lines.push(cols.map(function(c){ return csvEsc(e[c] === undefined ? "" : String(e[c])); }).join(","));
  });
  return new Blob([lines.join("\r\n") + "\r\n"], { type: "text/csv" });
}

// ---------- batch 7: eml/mbox, dbf, geo transforms, dxf, mobi, comic aliases, misc ----------

// ---------- eml / mbox -> txt ----------
function decodeMimeWords(s){
  return s.replace(/=\?([^?]+)\?([BQ])\?([^?]*)\?=/gi, function(m, cs, enc, text){
    try {
      var bytes;
      if (enc.toUpperCase() === "B") {
        var bin = atob(text);
        bytes = new Uint8Array(bin.length);
        for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      } else {
        var qp = text.replace(/_/g, " ").replace(/=([0-9A-Fa-f]{2})/g, function(m2, h){ return String.fromCharCode(parseInt(h, 16)); });
        bytes = new Uint8Array(qp.length);
        for (var j = 0; j < qp.length; j++) bytes[j] = qp.charCodeAt(j);
      }
      return new TextDecoder(cs.toLowerCase() === "utf-8" ? "utf-8" : "windows-1252").decode(bytes);
    } catch (e) { return m; }
  });
}
function decodeBodyStr(text, encoding, charset){
  var s = text;
  var enc = (encoding || "").toLowerCase();
  if (enc === "base64") {
    s = atob(s.replace(/\s+/g, "")).split("").map(function(c){ return c; }).join("");
  } else if (enc === "quoted-printable") {
    s = s.replace(/=\r?\n/g, "").replace(/=([0-9A-Fa-f]{2})/g, function(m, h){ return String.fromCharCode(parseInt(h, 16)); });
  }
  var raw = new Uint8Array(s.length);
  for (var j = 0; j < s.length; j++) raw[j] = s.charCodeAt(j);
  var cs = /utf-?8/i.test(charset || "") ? "utf-8" : "windows-1252";
  try { return new TextDecoder(cs).decode(raw); } catch (e) { return new TextDecoder("utf-8").decode(raw); }
}
window.emlToText = emlToText;
function emlToText(text){
  // split head/body on first blank line
  var m = /\r?\n\r?\n/.exec(text);
  if (!m) throw new Error("Not an email file.");
  var head = text.slice(0, m.index);
  var body = text.slice(m.index + m[0].length);
  // unfold headers
  head = head.replace(/\r/g, "").replace(/\n[ \t]/g, " ");
  function hdr(name){
    var re = new RegExp("^" + name + ":\\s*(.*)$", "mi");
    var h = re.exec(head);
    return h ? decodeMimeWords(h[1].trim()) : "";
  }
  var ctype = hdr("Content-Type");
  var encoding = hdr("Content-Transfer-Encoding");
  var out = "";
  ["From","To","Cc","Date","Subject"].forEach(function(h){
    var v = hdr(h);
    if (v) out += h + ": " + v + "\n";
  });
  out += "\n";
  var csMatch = /charset="?([^";]+)"?/i.exec(ctype);
  var charset = csMatch ? csMatch[1] : "utf-8";
  if (/^multipart\//i.test(ctype)) {
    var bMatch = /boundary="?([^";]+)"?/i.exec(ctype);
    if (!bMatch) throw new Error("Multipart email without a boundary.");
    var boundary = bMatch[1];
    var parts = body.split("--" + boundary);
    var plain = "", html = "";
    parts.forEach(function(part){
      var pm = /\r?\n\r?\n/.exec(part);
      if (!pm) return;
      var phead = part.slice(0, pm.index).replace(/\r/g, "").replace(/\n[ \t]/g, " ");
      var pbody = part.slice(pm.index + pm[0].length).replace(/\r?\n--[^\n]*$/, "");
      var pct = /^Content-Type:\s*([^\s;]+)/mi.exec(phead);
      var pen = /^Content-Transfer-Encoding:\s*([^\s]+)/mi.exec(phead);
      var pcs = /charset="?([^";\s]+)"?/i.exec(phead);
      var type = pct ? pct[1].toLowerCase() : "text/plain";
      if (type !== "text/plain" && type !== "text/html") return;
      var dec = decodeBodyStr(pbody, pen ? pen[1] : "", pcs ? pcs[1] : charset);
      if (type === "text/plain" && !plain) plain = dec;
      if (type === "text/html" && !html) html = dec;
    });
    var chosen = plain || html;
    if (!chosen) throw new Error("No readable text part in that email.");
    out += (plain ? plain : htmlToTxt(html)).trim() + "\n";
  } else {
    var decoded = decodeBodyStr(body, encoding, charset);
    out += (/^text\/html/i.test(ctype) ? htmlToTxt(decoded) : decoded).trim() + "\n";
  }
  return out;
}
function mboxToText(text){
  var msgs = text.split(/^From [^\n]*$/m).slice(1);
  if (!msgs.length) throw new Error("No messages found in that mbox file.");
  return msgs.map(function(m2, i){
    try { return "=== Message " + (i + 1) + " ===\n" + emlToText(m2.replace(/^\n+/, "")); }
    catch (e) { return "=== Message " + (i + 1) + " (unreadable) ==="; }
  }).join("\n\n") + "\n";
}

// ---------- dbf -> csv ----------
function dbfToCsv(buf){
  var dv = new DataView(buf);
  var b = new Uint8Array(buf);
  if (b.length < 32) throw new Error("Not a DBF file.");
  var numRecs = dv.getUint32(4, true);
  var headerLen = dv.getUint16(8, true);
  var recLen = dv.getUint16(10, true);
  if (!recLen || headerLen < 33) throw new Error("Not a DBF file (bad header).");
  var fields = [];
  for (var off = 32; off + 32 <= headerLen; off += 32) {
    if (b[off] === 0x0D) break;
    var name = "";
    for (var i = 0; i < 11 && b[off + i]; i++) name += String.fromCharCode(b[off + i]);
    fields.push({ name: name.trim(), type: String.fromCharCode(b[off + 11]), len: b[off + 16] });
  }
  if (!fields.length) throw new Error("No fields found in that DBF file.");
  var lines = [fields.map(function(f){ return csvEsc(f.name); }).join(",")];
  var pos = headerLen;
  for (var r = 0; r < numRecs && pos + recLen <= b.length; r++, pos += recLen) {
    if (b[pos] === 0x2A) continue; // deleted record
    var row = [], p = pos + 1;
    fields.forEach(function(f){
      var raw = new TextDecoder("windows-1252").decode(b.subarray(p, p + f.len)).trim();
      p += f.len;
      row.push(csvEsc(raw));
    });
    lines.push(row.join(","));
  }
  return new Blob([lines.join("\r\n") + "\r\n"], { type: "text/csv" });
}

// ---------- geo transforms ----------
function geoCoordsText(coords){
  return coords.map(function(c){ return c[0] + "," + c[1] + ",0"; }).join(" ");
}
function geojsonToKml(json){
  function geomKml(g){
    if (!g) return "";
    if (g.type === "Point") return "<Point><coordinates>" + g.coordinates[0] + "," + g.coordinates[1] + ",0</coordinates></Point>";
    if (g.type === "LineString") return "<LineString><coordinates>" + geoCoordsText(g.coordinates) + "</coordinates></LineString>";
    if (g.type === "Polygon") return "<Polygon>" + g.coordinates.map(function(ring, i){
      var tag = i === 0 ? "outerBoundaryIs" : "innerBoundaryIs";
      return "<" + tag + "><LinearRing><coordinates>" + geoCoordsText(ring) + "</coordinates></LinearRing></" + tag + ">";
    }).join("") + "</Polygon>";
    if (g.type === "MultiPoint") return "<MultiGeometry>" + g.coordinates.map(function(c){ return geomKml({type:"Point", coordinates:c}); }).join("") + "</MultiGeometry>";
    if (g.type === "MultiLineString") return "<MultiGeometry>" + g.coordinates.map(function(c){ return geomKml({type:"LineString", coordinates:c}); }).join("") + "</MultiGeometry>";
    if (g.type === "MultiPolygon") return "<MultiGeometry>" + g.coordinates.map(function(c){ return geomKml({type:"Polygon", coordinates:c}); }).join("") + "</MultiGeometry>";
    if (g.type === "GeometryCollection") return "<MultiGeometry>" + (g.geometries || []).map(geomKml).join("") + "</MultiGeometry>";
    return "";
  }
  function esc(s){ return String(s).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;"); }
  var feats = json.type === "FeatureCollection" ? json.features : json.type === "Feature" ? [json] : [{ type: "Feature", geometry: json, properties: {} }];
  var places = feats.map(function(f){
    var name = f.properties && (f.properties.name || f.properties.title || f.properties.Name);
    return "<Placemark>" + (name ? "<name>" + esc(name) + "</name>" : "") + geomKml(f.geometry) + "</Placemark>";
  }).join("\n");
  return '<?xml version="1.0" encoding="UTF-8"?>\n<kml xmlns="http://www.opengis.net/kml/2.2"><Document>\n' + places + "\n</Document></kml>\n";
}
function kmlToGeojson(text){
  var doc = xmlDoc(text);
  function numArr(s){
    return s.trim().split(/\s+/).map(function(t){ var p = t.split(","); return [parseFloat(p[0]), parseFloat(p[1])]; }).filter(function(c){ return !isNaN(c[0]) && !isNaN(c[1]); });
  }
  var feats = [];
  var pms = doc.getElementsByTagNameNS("*", "Placemark");
  for (var i = 0; i < pms.length; i++) {
    var pm = pms[i];
    var nameEl = pm.getElementsByTagNameNS("*", "name")[0];
    var props = {};
    if (nameEl) props.name = nameEl.textContent;
    function coordsOf(tag){
      var els = pm.getElementsByTagNameNS("*", tag);
      for (var j = 0; j < els.length; j++) {
        var c = els[j].getElementsByTagNameNS("*", "coordinates")[0];
        if (c) return numArr(c.textContent);
      }
      return null;
    }
    var pt = coordsOf("Point");
    var ls = coordsOf("LineString");
    var rings = pm.getElementsByTagNameNS("*", "LinearRing");
    var geom = null;
    if (rings.length) {
      var ringsArr = [];
      for (var r = 0; r < rings.length; r++) {
        var c2 = rings[r].getElementsByTagNameNS("*", "coordinates")[0];
        if (c2) ringsArr.push(numArr(c2.textContent));
      }
      geom = { type: "Polygon", coordinates: ringsArr };
    } else if (ls) geom = { type: "LineString", coordinates: ls };
    else if (pt) geom = { type: "Point", coordinates: pt[0] };
    if (geom) feats.push({ type: "Feature", geometry: geom, properties: props });
  }
  if (!feats.length) throw new Error("No placemarks with coordinates found in that KML file.");
  return JSON.stringify({ type: "FeatureCollection", features: feats }, null, 2) + "\n";
}
function geojsonToGpx(json){
  function esc(s){ return String(s).replace(/&/g,"&amp;").replace(/</g,"&lt;"); }
  var feats = json.type === "FeatureCollection" ? json.features : json.type === "Feature" ? [json] : [{ type: "Feature", geometry: json, properties: {} }];
  var parts = [];
  feats.forEach(function(f){
    var g = f.geometry || {};
    var name = f.properties && (f.properties.name || f.properties.title);
    var nm = name ? "<name>" + esc(name) + "</name>" : "";
    if (g.type === "Point") parts.push('<wpt lat="' + g.coordinates[1] + '" lon="' + g.coordinates[0] + '">' + nm + "</wpt>");
    else if (g.type === "LineString") parts.push("<trk>" + nm + "<trkseg>" + g.coordinates.map(function(c){ return '<trkpt lat="' + c[1] + '" lon="' + c[0] + '"></trkpt>'; }).join("") + "</trkseg></trk>");
    else if (g.type === "Polygon") parts.push("<trk>" + nm + "<trkseg>" + (g.coordinates[0] || []).map(function(c){ return '<trkpt lat="' + c[1] + '" lon="' + c[0] + '"></trkpt>'; }).join("") + "</trkseg></trk>");
  });
  if (!parts.length) throw new Error("No points, lines or polygons to put in the GPX.");
  return '<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="Convert" xmlns="http://www.topografix.com/GPX/1/1">\n' + parts.join("\n") + "\n</gpx>\n";
}
function gpxToGeojson(text){
  var doc = xmlDoc(text);
  var feats = [];
  function num(el, attr){ return parseFloat(el.getAttribute(attr)); }
  var wpts = doc.getElementsByTagNameNS("*", "wpt");
  for (var i = 0; i < wpts.length; i++) {
    var props = {};
    var nm = wpts[i].getElementsByTagNameNS("*", "name")[0];
    if (nm) props.name = nm.textContent;
    feats.push({ type: "Feature", geometry: { type: "Point", coordinates: [num(wpts[i], "lon"), num(wpts[i], "lat")] }, properties: props });
  }
  var trks = doc.getElementsByTagNameNS("*", "trk");
  for (var t = 0; t < trks.length; t++) {
    var coords = [];
    var pts = trks[t].getElementsByTagNameNS("*", "trkpt");
    for (var p = 0; p < pts.length; p++) coords.push([num(pts[p], "lon"), num(pts[p], "lat")]);
    var props2 = {};
    var nm2 = trks[t].getElementsByTagNameNS("*", "name")[0];
    if (nm2) props2.name = nm2.textContent;
    if (coords.length) feats.push({ type: "Feature", geometry: { type: "LineString", coordinates: coords }, properties: props2 });
  }
  var rtes = doc.getElementsByTagNameNS("*", "rte");
  for (var r = 0; r < rtes.length; r++) {
    var rc = [];
    var rpts = rtes[r].getElementsByTagNameNS("*", "rtept");
    for (var q = 0; q < rpts.length; q++) rc.push([num(rpts[q], "lon"), num(rpts[q], "lat")]);
    if (rc.length) feats.push({ type: "Feature", geometry: { type: "LineString", coordinates: rc }, properties: {} });
  }
  if (!feats.length) throw new Error("No waypoints, tracks or routes found in that GPX file.");
  return JSON.stringify({ type: "FeatureCollection", features: feats }, null, 2) + "\n";
}
function wktToGeojson(text){
  var t = text.trim();
  function coords(str){
    return str.trim().split(",").map(function(pair){
      var p = pair.trim().split(/\s+/).map(parseFloat);
      return [p[0], p[1]];
    });
  }
  var geom = null;
  var m;
  if ((m = /^POINT\s*\(([^)]*)\)/i.exec(t))) geom = { type: "Point", coordinates: coords(m[1])[0] };
  else if ((m = /^LINESTRING\s*\(([^)]*)\)/i.exec(t))) geom = { type: "LineString", coordinates: coords(m[1]) };
  else if ((m = /^POLYGON\s*\(\((.*)\)\)\s*$/i.exec(t))) {
    geom = { type: "Polygon", coordinates: m[1].split(/\)\s*,\s*\(/).map(coords) };
  }
  else if ((m = /^MULTIPOINT\s*\(([^)]*)\)/i.exec(t))) geom = { type: "MultiPoint", coordinates: coords(m[1].replace(/[()]/g, "")) };
  if (!geom) throw new Error("Unsupported or invalid WKT (POINT, LINESTRING, POLYGON and MULTIPOINT work).");
  return JSON.stringify({ type: "Feature", geometry: geom, properties: {} }, null, 2) + "\n";
}

// ---------- dxf -> svg ----------
function dxfToSvg(text){
  var lines = text.replace(/\r\n?/g, "\n").split("\n");
  var ents = [];
  var inEnt = false, cur = null;
  function group(line){ return /^\s*\d{1,3}\s*$/.test(line) ? parseInt(line.trim(), 10) : -1; }
  for (var i = 0; i + 1 < lines.length; i += 2) {
    var code = group(lines[i]);
    var val = lines[i + 1] !== undefined ? lines[i + 1].trim() : "";
    if (code === 0 && val === "SECTION" && lines[i + 2] !== undefined && /^\s*2\s*$/.test(lines[i + 2]) && lines[i + 3] === "ENTITIES") { inEnt = true; i += 2; continue; }
    if (!inEnt) continue;
    if (code === 0 && val === "ENDSEC") break;
    if (code === 0) {
      if (cur) ents.push(cur);
      cur = ["LINE","LWPOLYLINE","CIRCLE","ARC","POINT","POLYLINE"].indexOf(val) >= 0 ? { type: val, xs: [], ys: [], extra: {} } : null;
      continue;
    }
    if (!cur) continue;
    if (code === 10) cur.xs.push(parseFloat(val));
    else if (code === 20) cur.ys.push(parseFloat(val));
    else if (code === 40) cur.extra.radius = parseFloat(val);
    else if (code === 50) cur.extra.a0 = parseFloat(val);
    else if (code === 51) cur.extra.a1 = parseFloat(val);
  }
  if (cur) ents.push(cur);
  if (!ents.length) throw new Error("No drawable entities (LINE, LWPOLYLINE, CIRCLE, ARC, POINT) found in that DXF.");
  var minX = 1e9, minY = 1e9, maxX = -1e9, maxY = -1e9;
  ents.forEach(function(e){
    var xs = e.xs, ys = e.ys;
    if (e.type === "CIRCLE" || e.type === "ARC") {
      var r = e.extra.radius || 0;
      xs = [e.xs[0] - r, e.xs[0] + r]; ys = [e.ys[0] - r, e.ys[0] + r];
    }
    xs.forEach(function(x){ if (x < minX) minX = x; if (x > maxX) maxX = x; });
    ys.forEach(function(y){ if (y < minY) minY = y; if (y > maxY) maxY = y; });
  });
  if (maxX <= minX) { maxX = minX + 1; }
  if (maxY <= minY) { maxY = minY + 1; }
  var W = 800, pad = 20;
  var scale = (W - pad * 2) / Math.max(maxX - minX, maxY - minY);
  var H = Math.ceil((maxY - minY) * scale + pad * 2);
  function X(x){ return (x - minX) * scale + pad; }
  function Y(y){ return H - ((y - minY) * scale + pad); } // DXF y is up
  var parts = [];
  ents.forEach(function(e){
    if (e.type === "LINE") parts.push('<line x1="' + X(e.xs[0]) + '" y1="' + Y(e.ys[0]) + '" x2="' + X(e.xs[1]) + '" y2="' + Y(e.ys[1]) + '"/>');
    else if (e.type === "LWPOLYLINE" || e.type === "POLYLINE") {
      var pts = e.xs.map(function(x, i2){ return X(x) + "," + Y(e.ys[i2]); }).join(" ");
      parts.push('<polyline points="' + pts + '" fill="none"/>');
    } else if (e.type === "CIRCLE") parts.push('<circle cx="' + X(e.xs[0]) + '" cy="' + Y(e.ys[0]) + '" r="' + (e.extra.radius * scale) + '" fill="none"/>');
    else if (e.type === "ARC") {
      var r = e.extra.radius * scale;
      var a0 = (e.extra.a0 || 0) * Math.PI / 180, a1 = (e.extra.a1 || 360) * Math.PI / 180;
      var x0 = X(e.xs[0]) + r * Math.cos(a0), y0 = Y(e.ys[0]) - r * Math.sin(a0);
      var x1 = X(e.xs[0]) + r * Math.cos(a1), y1 = Y(e.ys[0]) - r * Math.sin(a1);
      var large = ((a1 - a0) % (2 * Math.PI)) > Math.PI ? 1 : 0;
      parts.push('<path d="M ' + x0 + " " + y0 + " A " + r + " " + r + " 0 " + large + " 0 " + x1 + " " + y1 + '" fill="none"/>');
    } else if (e.type === "POINT") parts.push('<circle cx="' + X(e.xs[0]) + '" cy="' + Y(e.ys[0]) + '" r="2"/>');
  });
  return '<svg xmlns="http://www.w3.org/2000/svg" width="' + W + '" height="' + H + '" viewBox="0 0 ' + W + " " + H + '"><g stroke="#000000" stroke-width="1.5">' + parts.join("") + "</g></svg>\n";
}

// ---------- mobi/azw3 -> txt ----------
function palmdocDecompress(data){
  var out = [];
  var i = 0;
  while (i < data.length) {
    var c = data[i++];
    if (c >= 1 && c <= 8) { while (c-- > 0 && i < data.length) out.push(data[i++]); }
    else if (c < 128) out.push(c);
    else if (c >= 192) { out.push(32, c ^ 128); }
    else {
      if (i >= data.length) break;
      var c2 = data[i++];
      var dist = (((c & 0x3F) >> 3) << 8) + c2 + 1; // PalmDOC LZ77 back-reference distance
      var len = (c & 7) + 3;
      for (var k = 0; k < len; k++) out.push(out[out.length - dist]);
    }
  }
  return Uint8Array.from(out);
}
function mobiToTxt(buf){
  var b = new Uint8Array(buf);
  var dv = new DataView(buf);
  if (b.length < 78) throw new Error("Not a MOBI file.");
  var numRecs = dv.getUint16(76, false);
  if (numRecs < 1) throw new Error("Not a MOBI file.");
  var recOff = [];
  for (var i = 0; i < numRecs; i++) recOff.push(dv.getUint32(78 + i * 8, false));
  var r0 = recOff[0];
  var compression = dv.getUint16(r0 + 0, false);
  if (compression !== 1 && compression !== 2) throw new Error("That MOBI uses an unsupported compression (not PalmDOC).");
  var textLen = dv.getUint32(r0 + 4, false);
  var recCount = dv.getUint16(r0 + 8, false);
  var encoding = dv.getUint32(r0 + 28, false);
  var cs = encoding === 65001 ? "utf-8" : "windows-1252";
  var parts = [];
  var last = Math.min(1 + recCount, numRecs);
  for (var r = 1; r < last; r++) {
    var data = b.slice(recOff[r], r + 1 < numRecs ? recOff[r + 1] : b.length);
    parts.push(compression === 2 ? palmdocDecompress(data) : data);
  }
  var all = parts.length === 1 ? parts[0] : (function(){
    var total = parts.reduce(function(a, p){ return a + p.length; }, 0);
    var u = new Uint8Array(total), o = 0;
    parts.forEach(function(p){ u.set(p, o); o += p.length; });
    return u;
  })();
  if (textLen && textLen < all.length) all = all.slice(0, textLen);
  var text = new TextDecoder(cs).decode(all);
  text = htmlToTxt(text.replace(/<mbp:pagebreak[^>]*>/gi, "\n\n"));
  if (!text.trim()) throw new Error("No readable text in that MOBI file.");
  return text;
}

// ---------- vcf / ics -> json ----------
function vcfToJson(text){
  var cards = unfoldIcals(text).split(/BEGIN:VCARD/i).slice(1);
  if (!cards.length) throw new Error("No contacts found in that vCard file.");
  var out = cards.map(function(c){
    var n = vcardProp(c, "N").split(";");
    return { name: vcardProp(c, "FN"), first: n[1] || "", last: n[0] || "", phone: vcardProp(c, "TEL"), email: vcardProp(c, "EMAIL"), org: vcardProp(c, "ORG"), title: vcardProp(c, "TITLE") };
  });
  return new Blob([JSON.stringify(out, null, 2) + "\n"], { type: "application/json" });
}
function icsToJson(text){
  var events = unfoldIcals(text).split(/BEGIN:VEVENT/i).slice(1);
  if (!events.length) throw new Error("No events found in that calendar file.");
  var out = events.map(function(e){
    return { summary: icsText(e, "SUMMARY"), start: vcardProp(e, "DTSTART"), end: vcardProp(e, "DTEND"), location: icsText(e, "LOCATION"), description: icsText(e, "DESCRIPTION") };
  });
  return new Blob([JSON.stringify(out, null, 2) + "\n"], { type: "application/json" });
}

function extOf(name){
  var compound = /\.tar\.(gz|bz2|xz)$/i.exec(name || "");
  if (compound) return "tar." + compound[1].toLowerCase();
  if (/\.nii\.gz$/i.test(name || "")) return "nii.gz";
  if (/\.jpk-qi-image$/i.test(name || "")) return "jpk-qi-image";
  if (/\.phd\.\d+$/i.test(name || "")) return "phd.1";
  var kicad = /\.kicad_(pcb|sch|mod|sym)$/i.exec(name || "");
  if (kicad) return "kicad_" + kicad[1].toLowerCase();
  var m = /\.([a-z0-9]+)$/i.exec(name || "");
  return m ? m[1].toLowerCase() : "";
}
var RAW_INPUT13 = ["dng","cr2","cr3","nef","arw","raf","orf","rw2","pef","srw","sr2","nrw","gpr","crw","iiq","x3f","erf","mrw","dcr"], rawQueue13 = Promise.resolve();
var EMBROIDERY14 = ["pes","dst","jef","exp","vp3"];
function embroideryPreview14(file,target){
  if(file.size>8*1024*1024) return Promise.reject(new Error("Embroidery previews are limited to 8 MB."));
  return Promise.all([file.arrayBuffer(),loadLib("embroidery-preview-v13","embroidery-preview.js?v=13",function(){return typeof EmbroideryPreview14!=="undefined";})]).then(function(v){
    var lib=EmbroideryPreview14, design=lib.readEmbroidery(new Uint8Array(v[0]),file.name), stats=lib.computeStats(design);
    if(stats.stitches>120000 || design.stitches.length>180000) throw new Error("This design has too many stitch commands to preview.");
    var ratio=Math.max(0.2,Math.min(5,Math.max(0.1,stats.widthMm)/Math.max(0.1,stats.heightMm)));
    var w=Math.round(900*Math.min(1,ratio)), h=Math.round(900/Math.max(1,ratio)), bg="#dce1e4";
    if(target==="png"){
      var canvas=document.createElement("canvas"), ctx=canvas.getContext("2d");
      lib.renderPattern(design,ctx,{width:w,height:h,background:bg});
      return canvasToBlob(canvas,"image/png");
    }
    var paths=[], points=[], style="#222222";
    function num(x){if(!Number.isFinite(x)) throw new Error("Invalid stitch coordinate.");return Number(x.toFixed(2));}
    var svgCtx={beginPath:function(){points=[];},moveTo:function(x,y){points.push("M"+num(x)+" "+num(y));},
      lineTo:function(x,y){points.push("L"+num(x)+" "+num(y));},stroke:function(){
        style=/^#[a-f0-9]{6}$/i.test(this.strokeStyle)?this.strokeStyle:"#222222";
        if(points.length) paths.push('<path d="'+points.join(" ")+'" stroke="'+style+'" stroke-width="'+num(this.lineWidth)+'"/>');
      }};
    lib.renderPattern(design,svgCtx,{width:w,height:h});
    return new Blob(['<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 '+w+' '+h+'" width="'+w+'" height="'+h+'"><title>Embroidery stitch preview</title><desc>'+stats.stitches+' stitches; '+stats.widthMm+' by '+stats.heightMm+' mm. Preview only, not a machine file.</desc><rect width="100%" height="100%" fill="'+bg+'"/><g fill="none" stroke-linecap="round" stroke-linejoin="round">',paths.join(""),'</g></svg>\n'],{type:"image/svg+xml"});
  });
}

function metafilePng13(file,ext){
  if(file.size>8*1024*1024) return Promise.reject(new Error("Metafiles are limited to 8 MB."));
  return file.arrayBuffer().then(function(ab){
    var d=new DataView(ab), n=d.byteLength, a,b,w,h, start, count=0;
    if(ext==="wmf"){
      if(n<46 || d.getUint32(0,true)!==0x9ac6cdd7 || ![1,2].includes(d.getUint16(22,true)) || d.getUint16(24,true)!==9) throw new Error("A placeable WMF with a page size is required.");
      a=d.getInt16(6,true); b=d.getInt16(8,true); w=d.getInt16(10,true)-a; h=d.getInt16(12,true)-b; start=40;
      while(start+6<=n){var size=d.getUint32(start,true)*2,endCode=d.getUint16(start+4,true);if(size<6||size>n-start||++count>25000) throw new Error("Incomplete or complex WMF drawing.");start+=size;if(endCode===0)break;}
      if(endCode!==0)throw new Error("WMF drawing is missing its final record.");
    }else{
      if(n<88 || d.getUint32(0,true)!==1 || d.getUint32(40,true)!==0x464d4520 || d.getUint32(48,true)!==n) throw new Error("Not a complete EMF drawing.");
      a=d.getInt32(8,true); b=d.getInt32(12,true); w=d.getInt32(16,true)-a+1; h=d.getInt32(20,true)-b+1; start=0;
      while(start+8<=n){var type=d.getUint32(start,true), len=d.getUint32(start+4,true);if(len<8||len%4||len>n-start||++count>25000)throw new Error("Incomplete or complex EMF drawing.");if(type===70 && (len<16 || d.getUint32(start+12,true)!==0x43494447))throw new Error("Embedded EMF+ and unrecognized comments are unsupported.");start+=len;if(type===14)break;}
      if(type!==14 || start!==n)throw new Error("EMF drawing is missing its final record.");
    }
    if(w<1||h<1||w>1000000||h>1000000)throw new Error("No usable metafile drawing size.");
    if(ext==="emf"){
      // a picture saved as EMF is often just one bitmap record, which rtf.js paints black
      var draws=[];
      for(var p=0;p+8<=n;){var t=d.getUint32(p,true),l=d.getUint32(p+4,true);if((t>=2&&t<=8)||t===15||(t>=41&&t<=47)||(t>=53&&t<=56)||(t>=59&&t<=64)||(t>=71&&t<=74)||(t>=76&&t<=92)||t===96||t===97||t===108||(t>=114&&t<=118))draws.push({t:t,p:p,l:l});p+=l;}
      var last=draws[draws.length-1];
      // whatever was drawn earlier is hidden when the last record is a bitmap over the whole canvas
      var covers=last&&last.t===81&&last.l>=80&&d.getInt32(last.p+24,true)<=a&&d.getInt32(last.p+28,true)<=b&&d.getInt32(last.p+24,true)+d.getInt32(last.p+72,true)>=a+w&&d.getInt32(last.p+28,true)+d.getInt32(last.p+76,true)>=b+h;
      if(covers&&draws.filter(function(x){return x.t===81;}).length===1){
        var r=last.p, u=function(o){return d.getUint32(r+o,true);}, offBmi=u(48), cbBmi=u(52), offBits=u(56), cbBits=u(60), rl=last.l;
        if(u(68)===0x00cc0020&&u(64)===0&&cbBmi>=40&&cbBits>0&&offBmi+cbBmi<=rl&&offBits+cbBits<=rl){
          var bmp=new Uint8Array(14+cbBmi+cbBits), bv=new DataView(bmp.buffer);
          bmp[0]=0x42;bmp[1]=0x4d;bv.setUint32(2,bmp.length,true);bv.setUint32(10,14+cbBmi,true);
          bmp.set(new Uint8Array(ab,r+offBmi,cbBmi),14);bmp.set(new Uint8Array(ab,r+offBits,cbBits),14+cbBmi);
          return blobToImage(new Blob([bmp],{type:"image/bmp"})).then(function(img){
            var iw=img.naturalWidth||img.width,ih=img.naturalHeight||img.height;
            var c=document.createElement("canvas");c.width=iw;c.height=ih;c.getContext("2d").drawImage(img,0,0);return canvasToBlob(c,"image/png");
          });
        }
      }
    }
    var bitmaps=ext==="emf"&&draws.some(function(x){return x.t===80||x.t===81||((x.t===76||x.t===77||x.t===114||x.t===116)&&x.l>140);});
    var scale=Math.min(1.5,1500/Math.max(w,h));
    var width=Math.max(1,Math.round(w*scale)),height=Math.max(1,Math.round(h*scale));
    var key=ext==="wmf"?"WMFJS":"EMFJS";
    return loadLib(key,"https://cdn.jsdelivr.net/npm/rtf.js@3.0.9/dist/"+key+".bundle.min.js",function(){return !!window[key];}).then(function(){
      var lib=window[key];lib.loggingEnabled(false);
      var res=new lib.Renderer(ab).render({width:width+"px",height:height+"px",wExt:width,hExt:height,xExt:width,yExt:height,mapMode:8});
      if(bitmaps&&!res.querySelector("image"))throw new Error("This metafile mixes a picture with other drawing in a way the PNG preview can't show.");
      var allowed=new Set(["svg","g","path","polygon","polyline","rect","line","circle","ellipse","defs","clipPath","pattern","text","tspan","image"]);
      for(var el of [res].concat(Array.from(res.querySelectorAll("*")))){
        if(!allowed.has(el.localName))throw new Error("This metafile uses drawing features not supported by the PNG preview.");
        for(var at of Array.from(el.attributes)){
          var v=at.value, name=at.localName;
          if(/^on/i.test(name)||name==="style"||name==="base"||(/url\(/i.test(v)&&!/^url\(#[\w.-]+\)$/.test(v))) throw new Error("Unsafe markup in metafile preview.");
          if(name==="href"&&!/^#[\w.-]+$/.test(v)&&!/^data:image\/(png|jpeg|bmp|gif);base64,[a-z0-9+/=]+$/i.test(v))throw new Error("External references in metafiles are unsupported.");
        }
      }
      var text=new XMLSerializer().serializeToString(res);
      if(text.length>16000000||!res.querySelector("path,polygon,polyline,rect,line,circle,ellipse,text,image"))throw new Error("No usable drawing in this metafile.");
      return blobToImage(new Blob([text],{type:"image/svg+xml"})).then(function(img){
        var c=document.createElement("canvas");c.width=width;c.height=height;c.getContext("2d").drawImage(img,0,0,width,height);return canvasToBlob(c,"image/png");
      });
    });
  });
}

var LEGACY_OFFICE15 = {__proto__:null,odg:["txt"],otg:["txt"],sxg:["txt"],stc:["csv","tsv","json"],sti:["txt"],std:["txt"],doc:["txt"],vdx:["txt"],vsdx:["txt"],abw:["txt"],zabw:["txt"],sxw:["txt"],stw:["txt"],sxc:["csv","tsv","json"],sxi:["txt"],sxd:["txt"],fodt:["txt"],fods:["csv","tsv","json"],fodp:["txt"],fodg:["txt"]};
var PLAYLIST25 = ["m3u","pls","xspf","asx","wpl"];
var TIMELINE24 = ["fcpxml","edl","otio","cue"];
var ICON_PACK23 = ["icns","ani"];
var POINT_CLOUD33 = ["pcd","las","laz"], pointQueue33 = Promise.resolve();
var TRACKER_AUDIO30 = ["mod","xm","s3m","it","669","okt","far","ult","stm","dbm","digi","dmf","dsm","gdm","imf","plm","psm","ptm"], trackerQueue30 = Promise.resolve();
function trackerWav30(file,ext){
  if(!file.size||file.size>8*1024*1024)return Promise.reject(new Error("Tracker modules are limited to 8 MB."));
  var job = trackerQueue30.then(async function(){
    var buffer=await file.arrayBuffer();
    return new Promise(function(resolve,reject){
      var worker=new Worker(new URL("tracker-audio-worker.js?v=3",location.href),{type:"module"});
      var timer=setTimeout(function(){finish(new Error("The tracker module took too long to render."));},30000);
      function finish(err,value){clearTimeout(timer);worker.terminate();if(err)reject(err);else resolve(new Blob([value],{type:"audio/wav"}));}
      worker.onmessage=function(e){var x=e.data;if(x.error)finish(new Error(x.error));else if(x.buffer instanceof ArrayBuffer)finish(null,x.buffer);else finish(new Error("The tracker engine returned no audio."));};
      worker.onerror=function(e){e.preventDefault();finish(new Error("Could not start the on-device tracker audio engine."));};
      try{worker.postMessage({buffer:buffer,ext:ext},[buffer]);}catch(e){finish(e);}
    });
  });
  trackerQueue30=job.then(function(){},function(){});
  return job;
}
var GRADIENT38 = ["ggr"];
var COLOR_TABLE39 = ["cpt"];
var MIDI_IN41 = ["mid","midi","kar","rmi"];
var SCORE_IN42 = ["musicxml","mxl"];
var GUITAR_PRO43 = ["gp","gp3","gp4","gp5","capx"];
var ABC_IN44 = ["abc"];
var SCC_IN45 = ["scc"];
var SRC_ABCJS = "https://cdn.jsdelivr.net/npm/abcjs@6.7.3/dist/abcjs-basic-min.js";
var SRC_ALPHATAB = "https://cdn.jsdelivr.net/npm/@coderline/alphatab@1.9.0/dist/alphaTab.min.js";
var THEME_SWATCH40 = ["colors","icls","itermcolors","xccolortheme","tmtheme","colorscheme"];
var COLOR_JSON28 = ["sbz","cxf"];
var PALETTE22 = ["gpl","ase","pal","aco","act","kpl","soc","acb","swatches"];
var ACTIVITY21 = ["fit","tcx"];
var WAYPOINT_FILES37 = ["loc","wpt","rte"];
var TOMTOM_PLACES36 = ["ov2","itn"];
var GPS_TRACK34 = ["igc","plt","nmea"];
var BITMAP_FONTS20 = ["bdf","pcf","psf"];
var CAPTIONS19 = ["ttml","smi"];
var LAYERED18 = ["ora","kra"];
var DESIGN_IMAGE35 = ["xcf","pam","dib","wbmp","sgi","ras","xpm","xwd","xbm","ff","miff","vic","gbr","gih","pat"];
var BANK17 = ["ofx","qif","qfx","qbo","sta","mt940","940","942","mt942"];
var OUTLOOK46 = ["msg","oft","tnef","dat"];
var IWORK47 = ["numbers","pages","key"];
var RECORDS49 = ["po","mo","xlf","xliff","resx","strings","ged","gedcom","emlx","vcs","pkpass","xcstrings","stringsdict","resw","sdlxliff","sdlppx","sdlrpx","wsxz","txml","ttx","isl","catkeys"];
var SCIENCE50 = ["npy","npz","cer","crt","der","pem"];
var DICOM51 = ["dcm","dicom"];
var GEO52 = ["gpkg","kmz","crx"];
var STATS53 = ["sav","zsav","dta"];
var DATA54 = ["mat","xpt","avro"];
var MINDMAP56 = ["mm","xmind","mmap","smmx","mup","km","itmz","vym"];
var CITE56 = ["nbib","enw","ciw"];
var SPRITE57 = ["aseprite"];
var HWP61 = ["hwp"];
var ABLETON62 = ["als"];
var SEQ64 = { pgn:["csv","json"], fasta:["csv","json"], fa:["csv","json"], fna:["csv","json"], faa:["csv","json"], fastq:["csv","json","fasta"], fq:["csv","json","fasta"] };
var PCAP65 = ["pcap","pcapng","cap"];
var GENOME66 = ["gff","gff3","gtf","bed"];
var SGF67 = ["sgf"];
var SAM68 = ["sam"];
var MOLECULE69 = ["mol","sdf","xyz"];
var TEXTART70 = { nfo:["png","txt"], diz:["png","txt"], ans:["png","txt"] };
var ARFF71 = ["arff"];
var CIF72 = ["cif","mmcif"];
var BOARD73 = { excalidraw:["png","svg"], canvas:["png","svg","md"] };
var MODEL74 = ["safetensors","gguf"];
var ONNX75 = ["onnx"];
var IIF76 = ["iif"];
var ARROW77 = ["arrow","arrows","feather"];
var SRC_ARROW = "https://cdn.jsdelivr.net/npm/apache-arrow@21.2.0/Arrow.es2015.min.js";
var LUT78 = { cube:["png","3dl"], "3dl":["png","cube"], spi1d:["png","cube"], spi3d:["png","cube"], csp:["png","cube"], itx:["png","cube"], mga:["png","cube"], m3d:["png","cube"], spimtx:["png","cube"], lut:["png","cube"], look:["png","cube"] };
var PRESET79 = ["xmp","lrtemplate"];
var RDATA80 = ["rds","rdata","rda"];
var HDF581 = ["h5","hdf5","he5","nc","nc4"];
var SRC_H5WASM = "https://cdn.jsdelivr.net/npm/h5wasm@0.11.1/dist/iife/h5wasm.js";
var DRAWIO83 = ["drawio","dio"];
var PE84 = ["exe","dll","sys"];
var FLP85 = ["flp"];
var RPP86 = ["rpp"];
var ENEX87 = ["enex"];
var SF88 = ["sf2","sf3"];
var VTF89 = ["vtf"];
var PSK90 = ["piskel"];
var OSU91 = ["osu"];
var PAK92 = ["pak","vpk"];
var EVTX93 = ["evtx"];
var SAS94 = ["sas7bdat"];
var JEX95 = ["jex"];
var POR96 = ["por"];
var BLP97 = ["blp"];
var DISK98 = ["cbr","cramfs","ext2","ext3","ext4","img","squashfs","sqfs","vhd","vhdx","vmdk","vdi","qcow2"];
var MCA100 = ["mca","mcr"];
var ZIPGAME101 = ["mcpack","mcworld","mcaddon","mctemplate","osz","osk","pk3"];
var WAD102 = ["wad"];
var SUBS103 = ["mpl","dfxp","sami"];
var PICKLE104 = ["pkl","pickle"];
var PFM105 = ["pfm"];
var ABR106 = ["abr"];
var ILBM107 = ["iff","ilbm","lbm"];
var RETRO108 = ["pi1","pi3","mac","pntg","pi2","pc1","pc2","pc3","neo","tny","tn1","tn2","tn3","spu","scr","sna","z80"];
var SUBS109 = ["jss","pjs","rt","aqt"];
var ICC111 = ["icc","icm"];
var CHM115 = ["chm"];
var VTK116 = ["vtk","vtu","vtp"];
var VOL117 = ["nii","nii.gz","nrrd","mha","mrc","map","ccp4"];
var LAB119 = ["fcs","lmd","ab1"];
var SIG121 = ["bam","edf"];
var MS122 = ["mzml","mzxml","mgf"];
var WRL123 = ["wrl","vrml"];
var JET124 = ["mdb","accdb"];
var PST125 = ["pst"];
var STR126 = ["sff","gro","mol2"];
var FBX127 = ["fbx"];
var AIM128 = ["md2","md3","md5mesh","mdc","mdl","x","ac","ms3d","lwo","lxo","b3d","smd","cob","iqm","nff","q3o","q3s","sib","xgl","zgl","ogex","pmx","hmp"];
var BIO129 = ["gb","gbk","genbank","embl","sto","stockholm","aln","clustal","phy"];
var TRK130 = ["bw","bigwig","bb","bigbed","2bit","mtx"];
var TREE131 = ["nwk","newick","tree","nex","nexus"];
var ENC132 = ["uu","uue","xxe","hqx"], ENC189=["yenc","ync","b64","base64"];
ENC132.push.apply(ENC132, ENC189);
var ORC133 = ["orc"];
var SCAN134 = ["e57"];
var DBC135 = ["dbc"];
var LAB136 = ["wig","gct"];
var GRAPH137=["graphml","gexf","gml","dot","gv","net"];
var SCANTXT138=["pts","ptx"];
var RMD139=["rmd","qmd"];
var CML140=["cml"];
var DRILL141=["drl","xln"];
var HJSON142=["hjson"];
var BBCODE143=["bbcode"];
var TEXTILE144=["textile"];
var DOCXML145=["docbook","dbk","jats","nxml"];
var WIKI146=["mediawiki","wiki"];
var KICAD147=["kicad_pcb","kicad_sch"];
var ANKI148=["apkg","colpkg","anki2"];
var TIPRGM149=["8xp","83p","82p","8xg"];
var LDRAW150=["ldr","mpd"];
var ROBLOX152=["rbxm","rbxl","rbxmx","rbxlx"];
var GGB153=["ggb"];
var BBM154=["bbmodel"];
var DSG155=["sketch","xd"];
var UPK156=["unitypackage"];
var AUP157=["aup3"];
var NBS158=["nbs"];
var PXO159=["pxo"];
var XER160=["xer"];
var TRN161=["tbx","ftl"];
var N64162=["z64","v64","n64"];
var CHT163=["chart"];
var BNK164=["ach","nacha","bai","bai2"];
var EDI165=["edi","x12","835","837","edifact","hl7"];
var HEX166=["hex","ihex","ihx","eep","srec","s19","s28","s37","mot"];
var FWR167=["uf2","elf","axf"];
var VOC168=["ust","ustx","svp","s5p","vsqx","vpr","vsq","ccs"];
var MSC169=["mscz","mscx"];
var GMA170=["gma"];
var LMMS171=["mmp","mmpz"];
var XRNS172=["xrns"];
var SM173=["sm","ssc"];
var OSR174=["osr"];
var ALIAS175=["jpe","jif","jfi","pjpeg","pjp","icb","vda","vst","targa"];
IMAGE_IN.push.apply(IMAGE_IN, ALIAS175);
FFA113.push("wma","snd","gsm","bwf","mpa");
FFAV113.push("xvid","movie","3gp2","tp","wtv");
FFV110.push("flc");
var FFA176="vqf vag mp1 paf dtshd".split(" "), FFAV176="nuv lxf dxa 4xm yop xmv".split(" "), FFV176=["vc1"];
FFA113.push.apply(FFA113,FFA176); FFAV113.push.apply(FFAV113,FFAV176); FFV110.push.apply(FFV110,FFV176);
var FFA177=["rso"], FFAV177="ogm vp7 smv vdr vp5 cdxl bmv pss sfd duk".split(" "), FFV177="vqa anm cdg h263 vid hnm".split(" "), FFI177=["sun"];
FFA113.push.apply(FFA113,FFA177); FFAV113.push.apply(FFAV113,FFAV177); FFV110.push.apply(FFV110,FFV177); FFI112.push.apply(FFI112,FFI177);
var GNUM178=["gnumeric"], ALIAS178={lha:"lzh",appx:"apk",msix:"apk",appxbundle:"apk",msixbundle:"apk",egg:"whl",mpl2:"mpl",sylk:"slk",itt:"ttml",m3u8:"m3u",imscc:"zip",ewkb:"wkb",thm:"jpg",jps:"jpg",insp:"jpg",pns:"png",abi:"ab1",ffn:"fasta",frn:"fasta",tre:"nwk",treefile:"nwk",clw:"aln",phylip:"phy",im1:"sun",im8:"sun",im24:"sun"}, ALIASK178=Object.keys(ALIAS178);
var DCX179=["dcx"], MSP179=["msp"];
IMAGE_IN.push.apply(IMAGE_IN, MSP179);
var ATARI180=["pi2","pc1","pc2","pc3","neo"], SCREEN182=["tny","tn1","tn2","tn3","spu","scr"];
var C64181=["koa","kla","koala","gg","dd","jj","art","aas","ocp"];
var DISK183=["d64","d71","d81","adf","adz"], FAT184=["ima","st","msa"];
var ZXSNAP185=["sna","z80"], TAPE185=["t64"];
var ATARI186=["atr","xfd"];
var APPLE187=["do","dsk","2mg"];
DISK183.push.apply(DISK183, FAT184.concat(TAPE185, ATARI186, APPLE187));
var MACPKG190=["dmg","pkg","xar"], LINUXPKG191=["snap","appimage"];
MACPKG190.push.apply(MACPKG190, LINUXPKG191);
var DISC192=["cso","zso","ecm"], RAWCD193=["bin","mdf","nrg"];
DISC192.push.apply(DISC192, RAWCD193);
var GCN194=["gcz","ciso"]; DISC192.push.apply(DISC192, GCN194);
var DUMP196=["imd","td0","cqm","dc42","image"];
var PAK197=["rpa","rgssad","rgss2a","rgss3a","pck","asar","pbo","grp","hog","pod","gob","lab","big","viv","lbr"];
var XNB198=["xnb"];
var PAK199=["bsa","vpp","rff"]; PAK197.push.apply(PAK197, PAK199);
var GTEX200=["tim","tm2","gim","pvr","ktx","pkm","spr","mip"];
var OLDARC201=["zoo","arc","lzx"];
var IMG202=["fat","vfd","ext","sfs","sqsh","mbr","gpt","ppkg","a","lib"]; DISK98.push.apply(DISK98, IMG202);
var BAS203=["bas","prg","p00"];
PAK197.push("sin");
var FORKS205=["pp","as","applesingle","appledouble","macbin"];
var OLDPIX206=["info","rle","cut","doo"];
var OLDSAMP207=["qoa","16sv","maud","avr","smp"];
var PDN208=["pdn"];
var JNG209=["jng"];
var OLDDOC210=["puz","wri","crd","tcr"];
var IFC211=["ifc"];
var PROJ212=["mqo","guide","gan"];
var FAX213=["cal","cals","mil","g3","six","sixel"];
var TYPE1214=["pfb","pfa"];
var WINFNT215=["fon","fnt"];
var USD216=["usdz","usdc","usda","usd"];
var ART217=["procreate","afphoto","afdesign","afpub","af","blend","cdr","clip","brush","brushset","dwg","skp","f3d","sldprt","sldasm","slddrw","ipt","iam"];
var RH223=["3dm"];
var WPD225=["wpd"];
var WKS226=["wps"];
var MSI227=["msi"];
var LRF229=["lrf"];
var CWK230=["cwk","cws"];
var HLP232=["hlp"];
var VSD233=["vsd","vss"];
var SHAR234=["shar"];
var INDD235=["indd","indt"], ZMETA235=["emz","wmz"];
var PSP236=["pspimage","psp","tub"];
var MPO237=["mpo"], FIG237=["fig"];
var PGS238=["sup"];
var AFM239=["afm"];
var MKS240=["mks"];
var MTL241=["mtl"];
var WAVE242=["vcd","bvh"];
var C3D243=["c3d"];
var SEIS244=["sac","mseed","miniseed"];
var PMD245=["pmd"], VPD245=["vpd"];
var ECAD246=["sch","brd"];
var MLT247=["kdenlive","mlt"];
var BINVOX248=["binvox"], QB248=["qb"];
var TRC249=["trc"];
var P7250=["p7m","p7s"];
var MGH251=["mgh","mgz"], GII251=["gii"];
var XISF252=["xisf"];
var VOT253=["vot","votable"], ECSV253=["ecsv"];
var TLE254=["tle","3le","2le"];
var RNX255=["rnx","obs"], SP3255=["sp3"];
var JDX256=["jdx","dx"], SPC256=["spc"];
var QVD257=["qvd"];
var ULG258=["ulg"];
var FCS259=["fcstd"];
var MMD260=["mmdb"];
var MLX261=["mlx"];
var PMT262=["pmtiles"];
var SAZ263=["saz"];
var OFD264=["ofd"];
var GDB265=["gdb"];
var USR266=["usr"];
var GTM267=["gtm"];
var CDL268=["cc","ccc","cdl"];
var VRV269=["mei","krn"];
var SBX270=["sbn","sbp"];
var MML272=["mml","mathml","odf"];
var SCR273=["fountain","fdx"];
var RTT274=["rtttl","imy","ota","mxmf"];
var TXP277=["textpack"];
var IPS280=["ips"];
var PUB283=["mif","icml","wcml","dita"];
var XOJ285=["xopp","xoj"];
var LYX287=["lyx"];
var SCR289=["trelby","fadein","celtx"];
var NML290=["nml"];
var FZZ291=["fzz"];
var SOR293=["sor"];
var EPW294=["epw"];
var TRX295=["trx"];
var CUP296=["cup"];
var CPU297=["cpuprofile"];
var ABF298=["abf"];
var OSMPBF299=["pbf"];
var UBX300=["ubx"];
var MTZ301=["mtz"];
var PYPROF302=["pstats","prof"];
var CDXML303=["cdxml"];
var OMNIC304=["spa","spg"];
var WDF305=["wdf"];
var PZFX306=["pzfx"];
var XRDML307=["xrdml"];
var TDMS308=["tdms"];
var DM309=["dm3","dm4"];
var FSA310=["fsa"];
var IBW311=["ibw"];
var GWY312=["gwy"];
var SPM313=["spm"];
var TOP314=["top"];
var JPK315=["jpk","jpk-qi-image"];
var ASD316=["asd"];
var LIF317=["lif"];
var BIO318=["mpr","mpt"];
var NDAX319=["ndax"];
var NDA320=["nda"];
var SXM321=["sxm"];
var VMS322=["vms","vamas"];
var SIF323=["sif"];
var XRD324=["brml","rasx"];
var CZI325=["czi"];
var BLF326=["blf"];
var TLOG327=["tlog"];
var IBT328=["ibt"];
var MCAP329=["mcap"];
var BAG330=["bag"];
var MF4331=["mf4"];
var LVM332=["lvm"];
var ATF333=["atf"];
var XDF334=["xdf"];
var DCD335=["dcd"];
var XTC336=["xtc"];
var TRR337=["trr"];
var PXP338=["pxp","pxt"];
var OMV339=["omv"];
var JASP340=["jasp"];
var GDF341=["gdf"];
var SPE342=["spe"];
var WXMX343=["wxmx"];
var NCNT344=["cnt"];
var SET345=["set"];
var FGB346=["fgb"];
var GNC347=["gnucash"];
var MPX348=["mpx"];
var ONE349=["1pux"];
var GIB350=["gib","ngf"];
var ABA351=["aba"];
var GDZ352=["gdz"];
var CHO353=["cho","chordpro","chopro"];
var ZPL354=["zpl","prn"];
var FEN355=["fen","epd"];
var HPG356=["hpgl","hpg","hgl"];
var ACQ357=["acq"];
var AXG358=["axgd","axgx"];
var DEM359=["dem"];
var MCC360=["mcc"];
var PWX361=["pwx"];
var HRM362=["hrm","srm"];
var SML363=["sml","fitlog"];
var ZWO364=["zwo"];
var ERG365=["erg"];
var SLF366=["slf"];
var JWT367=["jwt"];
var GDS368=["gds"];
var TFS369=["tfstate"];
var OVF371=["ova","ovf"];
var ION372=["ion","10n"];
var PGP373=["gpg","pgp"];
var TOR374=["pt","pth","ckpt"];
var PRO375=["proto"];
var TFV376=["tfvars"];
var DMP377=["dmp","mdmp"];
var HCL378=["hcl"];
var RDF379=["ttl","nt","nq","trig","n3","rdf","owl"];
var WSM380=["wasm"];
var MMD381=["mmd","mermaid"];
var OBJ382=["so","o","dylib"];
var GQL383=["graphql","gql"];
var JVC384=["class"];
var DEX385=["dex"];
var AVS386=["avsc"];
var THR387=["thrift"];
var BPM388=["bpmn"];
var CST389=["cast"];
var SNP390=["s1p","s2p","s3p","s4p","s6p","s7p","s8p"];
var TFL391=["tflite"];
var BCT392=["beancount"];
var DMN393=["dmn"];
var VMF394=["vmf"];
var SVM395=["libsvm","svmlight"];
var WKB396=["wkb"];
var KFP397=["kicad_mod"];
var KSY398=["kicad_sym"];
var SVA400=["svga"];
var CLF401=["clf","ctf"];
var ANN403=["textgrid","eaf","trs","cha","exb"];
var ACV404=["acv"];
var QM405=["qm"];
var XB406=["xb"];
var GBR407=["gtl","gbl","gts","gbs","gto","gbo","gtp","gbp","gko","gm1","ger","gerber"];
var MAN408=["man","1","3","5","8"];
var H2411=["h2song"];
var SMP413=["sfz","dspreset"];
var WSZ415=["wsz"];
var RES416=["photon","cbddlp","ctb","sl1","sl1s","goo","ufp"];
var UOF418=["uot","uos","uop"];
var RAS419=["viff","avs","hrz","otb","atk","cmuwm","mgr","ybm","sld"];
var TIV422=["8xn","8xc","8xl","8xm","8xs","8xy"];
var CAN423=["kcd","sym","arxml"];
var SRV424=["sgy","segy","su","dt0","dt1","dt2","grd"];
var FDF425=["fdf","xfdf"];
var REC426=["ntf","nitf","fif"];
var MARC427=["marc"];
function bad427(){throw new Error("These are MARC library records. Choose CSV or JSON.");}
var DEP428=["csproj","vbproj","fsproj","vcxproj","nuspec","pom"];
var LOCK429=["lock","sum","resolved"];
var PBT430=["pbtxt","textproto"];
var KDL431=["kdl","ron"];
var PYC432=["pyc"];
var HOC434=["hocon"];
var FEM436=["msh","inp","unv","su2","mesh","nas"];
var NGC439=["ngc","tap","cnc"];
var SPL440=["spz","splat"];
var PRP441=["prproj"];
var PBX442=["pbxproj"];
var ZON443=["zone"];
var CFF444=["cff"];
var PSM445=["prisma"];
var DBM446=["dbml"];
var MLK447=["metalink","meta4"];
var AVD448=["avdl"];
var XSD449=["xsd","wsdl"];
var LDF450=["lef","def"];
var FBS451=["fbs"];
var SUM452=["sfv","md5","sha1","sha256","sha512"];
var MWB453=["mwb"];
var PRM454=["prom","openmetrics"];
var IPC455=["ipc","d356","356"];
var SLX456=["slx"];
var CPN457=["capnp"];
var SEC458=["cef","leef"];
var CLZ459=["htmlz","txtz"];
var QMG460=["gjf","com","fchk","fch","molden","pqr"];
var SNG461=["dna"];
var ATM462=["vasp","poscar","contcar","xsf","axsf","pdbqt","cell","gen"];
var SHX464=["res","ins"];
var KVL466=["logfmt","ltsv"];
var LVP467=["livp"];
var FLM470=["ale","mhl"];
var OC471=["contact","vmg"];
var SL473=["b4s","tgf"];
var EVT474=["evt"];
var WXL475=["wxl"];
var SML476=["smile"];
var KT2477=["ktx2"];
var DIM478=["col","clq"];
var QBSP479=["bsp"];
var USF480=["usf"];
var XRAW481=["xraw"];
var BCF482=["bcf"];
var A3M483=["a3m","a2m"];
var MBZ484=["mbz"];
var CAMT485=["camt","c52","c53","c54"];
var ISF486=["isf"];
var GIFT487=["gift"];
var TZX488=["tzx"];
var BBC489=["ssd","dsd"];
var NES490=["nes"];
var OLM491=["olm"];
var ZX492=["trd","scl"];
var D88493=["d88","88d","d77"];
var HFE494=["hfe"];
var TAB495=["twb","tds","twbx","tdsx"];
var MAF496=["maf"];
var SCF497=["scf"];
var DFU499=["dfu"];
var APKS500=["xapk","apks","apkm"];
var SR501=["sr"];
var RXN502=["rxn"];
var PHD503=["phd","phd1","phd.1"];
var MAE504=["mae","maegz"];
var GME505=["vgm","vgz","nsf","nsfe","ay","hes","sap","gym"];
var YM507=["ym"];
var HVL508=["ahx","hvl"];
var TRK195=["mtm","med","mt2","ams","dsym","dtm","symmod","umx","gt2","gtk","xmf","cba","667","c67","fmt","mus","rtm","stp","puma","mms","sfx","sfx2","ice"]; TRACKER_AUDIO30.push.apply(TRACKER_AUDIO30, TRK195);
var FEED60 = { rss:["csv","json"], atom:["csv","json"], ldif:["csv","json"], pub:["json"], jks:["pem","json"], mbtiles:["zip"], vdf:["json"], acf:["json"], vmt:["json"], gem:["zip"], opf:["csv","json"], ncx:["md","json"] };
var DEV59 = { p7b:["pem","json"], p7c:["pem","json"], csr:["json"], crl:["csv","json"], mobileprovision:["json","plist"], provisionprofile:["json","plist"], mobileconfig:["json","plist"], cbor:["json"], ubj:["json"], edn:["json"], lnk:["json"], warc:["zip","csv"], reg:["json"], inf:["json"], desktop:["json"], rdp:["json"], arb:["csv","json"], tmx:["csv","json"] };
var SCRATCH58 = ["sb3","sb2","sprite3"];
var LOTTIE58 = ["tgs","lottie"];
var SRC_LOTTIE = "https://cdn.jsdelivr.net/npm/lottie-web@5.12.2/build/player/lottie_light_canvas.min.js"; // light build: no expression evaluation
var MINECRAFT55 = ["nbt","schem","schematic","litematic","mcstructure"];
var PPT48 = ["ppt","pps","pot"];
var SHEET48 = ["xlsb","xlt","dif","slk","wk1","wk3","wk4","wks","wq1","123","wb1","wb2","qpw"];
// same container as a format handled above, so read it the same way
var SAME48 = { __proto__:null, docm:"docx", dotx:"docx", dotm:"docx", pptm:"pptx", ppsx:"pptx", ppsm:"pptx", potx:"pptx", potm:"pptx", xlsm:"xlsx", xltx:"xlsx", xltm:"xlsx", ott:"odt", odm:"odt", otm:"odt", oth:"odt", ots:"ods", otp:"odp", xpi:"zip", whl:"zip", nupkg:"zip", vsix:"zip", ipa:"zip", aar:"zip", war:"zip", ear:"zip" };
var PUBLISH_TEXT29 = ["idml","sla","hwpx"];
var WEB_FILES16 = ["webarchive","webloc","url"];
// other names for formats read elsewhere on this page
var ALIAS414={__proto__:null,igs:"iges",pk4:"pk3",blend1:"blend",vsdm:"vsdx",vstx:"vsdx",vstm:"vsdx"};
function targetsFor(ext){
  ext = ALIAS414[ext] || ext;
  if(ext==="stp")return ["stl-binary","obj","wav"];
  if(SCC_IN45.includes(ext))return ["srt","vtt","txt"];
  if(ABC_IN44.includes(ext))return ["mid","mp3","wav","csv"];
  if(GUITAR_PRO43.includes(ext))return ["mid","mp3","wav","csv"];
  if(SCORE_IN42.includes(ext))return ["mid","mp3","wav","csv"];
  if(ext==="kar")return ["lrc","txt","mp3","wav"];
  if(ext==="rmi")return ["mid","mp3","wav","csv","json"];
  if(MIDI_IN41.includes(ext))return ["mp3","wav","csv","json"];
  if(POINT_CLOUD33.includes(ext))return ["ply","csv"];
  if (TRACKER_AUDIO30.includes(ext)) return ["wav"];
  if (PUBLISH_TEXT29.includes(ext)) return ["txt"];
  if (PLAYLIST25.includes(ext)) return ["csv","json"];
  if (TIMELINE24.includes(ext)) return ["csv","json"];
  if (ICON_PACK23.includes(ext)) return ["png","jpeg"];
  if (COLOR_JSON28.includes(ext)) return ["json"];
  if (PALETTE22.includes(ext)||GRADIENT38.includes(ext)||COLOR_TABLE39.includes(ext)||THEME_SWATCH40.includes(ext)) return ["png","json"];
  if (ACTIVITY21.includes(ext)||GPS_TRACK34.includes(ext)||TOMTOM_PLACES36.includes(ext)||WAYPOINT_FILES37.includes(ext)) return ["csv","gpx"];
  if (BITMAP_FONTS20.includes(ext)) return ["png"];
  if (CAPTIONS19.includes(ext)) return ["srt","vtt","txt"];
  if(ext==="san")return ["mp4","webm","gif"];
  if(ext==="gbr")return ["png","svg"];
  if(DESIGN_IMAGE35.includes(ext))return ["png"];
  if (LAYERED18.includes(ext)) return ["png","jpeg"];
  if (ext === "msg" || ext === "oft") return ["eml","txt","json","zip"];
  if (ext === "tnef" || ext === "dat") return ["zip","txt","eml"];
  if (SAME48[ext]) return targetsFor(SAME48[ext]).filter(function(t){ return t !== ext; });
  if (PPT48.includes(ext)) return ["txt"];
  if (SHEET48.includes(ext)) return ["csv","tsv","json","xlsx","ods"];
  if (ext === "emlx") return ["eml","txt"];
  if (ext === "vcs") return ["ics","csv","json"];
  if (ext === "pkpass") return ["txt","json"];
  if (RECORDS49.includes(ext)) return ["csv","json"];
  if (ext === "npy") return ["csv","json"];
  if (ext === "npz") return ["zip","json"];
  if (SCIENCE50.includes(ext)) return ["txt","json","pem","der"].filter(function(t){ return t !== ext; });
  if (DICOM51.includes(ext)) return ["png","jpg","json"];
  if (ext === "gpkg") return ["geojson","csv"];
  if (ext === "kmz") return ["kml","geojson","gpx","wkt"];
  if (ext === "crx") return targetsFor("zip");
  if (STATS53.includes(ext)) return ["csv","json"];
  if (HWP61.includes(ext)) return ["txt"];
  if (ABLETON62.includes(ext)) return ["csv","json"];
  if (PCAP65.includes(ext)) return ["csv","json"];
  if (PICKLE104.includes(ext)) return ["json","csv"];
  if (PFM105.includes(ext)) return ["png"];
  if (DUMP196.includes(ext)) return ["img"];
  if (PAK197.includes(ext)) return ["zip"];
  if (XNB198.includes(ext)) return ["png","wav"];
  if (GTEX200.includes(ext) || OLDPIX206.includes(ext)) return ["png"];
  if (OLDSAMP207.includes(ext)) return ["wav"];
  if (PDN208.includes(ext)) return ["png", "zip"];
  if (JNG209.includes(ext) || FAX213.includes(ext)) return ["png"];
  if (TYPE1214.includes(ext)) return ["otf"];
  if (USD216.includes(ext)) return ["glb", "obj", "stl"];
  if (WPD225.includes(ext) || WKS226.includes(ext) || CWK230.includes(ext) || HLP232.includes(ext) || VSD233.includes(ext)) return ["txt", "docx"];
  if (MSI227.includes(ext)) return ["extract"];
  if (QVD257.includes(ext)) return ["csv"];
  if (ULG258.includes(ext)) return ["extract"];
  if (GTM267.includes(ext)) return ["gpx"];
  if (HVL508.includes(ext)) return ["wav","json"];
  if (YM507.includes(ext)) return ["wav","json"];
  if (GME505.includes(ext)) return ["wav","zip","json"];
  if (MAE504.includes(ext)) return ["sdf"];
  if (PHD503.includes(ext)) return ["fasta","fastq","csv"];
  if (RXN502.includes(ext)) return ["sdf"];
  if (SR501.includes(ext)) return ["csv","vcd"];
  if (APKS500.includes(ext)) return ["apk","zip","json"];
  if (DFU499.includes(ext)) return ["bin","hex","zip"];
  if (SCF497.includes(ext)) return ["fasta","fastq","csv"];
  if (MAF496.includes(ext)) return ["csv","fasta"];
  if (TAB495.includes(ext)) return /x$/.test(ext) ? ["csv","json","zip"] : ["csv","json"];
  if (HFE494.includes(ext)) return ["img","csv"];
  if (D88493.includes(ext)) return ["img","csv"];
  if (ZX492.includes(ext)) return ["zip","csv"];
  if (OLM491.includes(ext)) return ["mbox","csv"];
  if (NES490.includes(ext)) return ["png","json"];
  if (BBC489.includes(ext)) return ["zip","csv"];
  if (TZX488.includes(ext)) return ["tap","csv"];
  if (GIFT487.includes(ext)) return ["csv","json"];
  if (ISF486.includes(ext)) return ["csv","png"];
  if (CAMT485.includes(ext)) return ["csv","json"];
  if (MBZ484.includes(ext)) return ["zip","csv"];
  if (A3M483.includes(ext)) return ["fasta","aln"];
  if (BCF482.includes(ext)) return ["vcf","csv"];
  if (XRAW481.includes(ext)) return ["ply","obj","stl"];
  if (USF480.includes(ext)) return ["srt","vtt","json"];
  if (QBSP479.includes(ext)) return ["obj","stl"];
  if (DIM478.includes(ext)) return ["graphml","dot","csv"];
  if (KT2477.includes(ext)) return ["png","zip"];
  if (SML476.includes(ext)) return ["json"];
  if (WXL475.includes(ext)) return ["csv","json"];
  if (EVT474.includes(ext)) return ["csv","json"];
  if (SL473.includes(ext)) return ext==="tgf"?["dot","graphml","csv"]:["m3u","csv","json"];
  if (OC471.includes(ext)) return ext==="vmg"?["csv","json","txt"]:["vcf","csv","json"];
  if (FLM470.includes(ext)) return ["csv","json"];
  if (LVP467.includes(ext)) return ["jpeg","mp4","zip"];
  if (KVL466.includes(ext)) return ["csv","json"];
  if (SHX464.includes(ext)) return ["cif","xyz","csv"];
  if (ATM462.includes(ext)) return ext === "pdbqt" ? ["pdb","xyz","csv"] : ["xyz","cif","csv"];
  if (SNG461.includes(ext)) return ["fasta","gb"];
  if (QMG460.includes(ext)) return ["xyz","csv"];
  if (CLZ459.includes(ext)) return ext === "txtz" ? ["txt"] : ["html","txt"];
  if (SEC458.includes(ext)) return ["csv","json"];
  if (CPN457.includes(ext)) return ["csv","json"];
  if (SLX456.includes(ext)) return ["csv","json"];
  if (IPC455.includes(ext)) return ["csv","json"];
  if (PRM454.includes(ext)) return ["csv","json"];
  if (MWB453.includes(ext)) return ["sql","csv","json"];
  if (SUM452.includes(ext)) return ["csv","json"];
  if (FBS451.includes(ext)) return ["json","csv"];
  if (LDF450.includes(ext)) return ext === "def" ? ["svg","csv","json"] : ["csv","json"];
  if (XSD449.includes(ext)) return ["csv","json"];
  if (AVD448.includes(ext)) return ["json","csv"];
  if (MLK447.includes(ext)) return ["csv","json","txt"];
  if (DBM446.includes(ext)) return ["sql","json","csv"];
  if (PSM445.includes(ext)) return ["csv","json"];
  if (CFF444.includes(ext)) return ["bib","ris"];
  if (ZON443.includes(ext)) return ["csv","json"];
  if (PBX442.includes(ext)) return ["json","csv"];
  if (PRP441.includes(ext)) return ["csv","json"];
  if (SPL440.includes(ext)) return ext === "splat" ? ["ply"] : ["ply","splat"];
  if (NGC439.includes(ext)) return ["svg","csv"];
  if (FEM436.includes(ext)) return ["obj","stl-binary","csv"];
  if (HOC434.includes(ext)) return ["json"];
  if (PYC432.includes(ext)) return ["txt","json"];
  if (KDL431.includes(ext)) return ["json"];
  if (PBT430.includes(ext)) return ["json"];
  if (LOCK429.includes(ext)) return ["csv","json"];
  if (DEP428.includes(ext)) return ["csv","json"];
  if (MARC427.includes(ext)) return ["csv","json"];
  if (REC426.includes(ext)) return ext === "fif" ? ["csv"] : ["png"];
  if (FDF425.includes(ext)) return ["csv","json"];
  if (SRV424.includes(ext)) return ["png","csv"];
  if (CAN423.includes(ext)) return ["csv","json"];
  if (TIV422.includes(ext)) return /^8x[lm]$/.test(ext) ? ["csv"] : ["txt"];
  if (RAS419.includes(ext)) return ext === "sld" ? ["svg","png"] : ["png"];
  if (UOF418.includes(ext)) return ext === "uos" ? ["csv"] : ["txt"];
  if (RES416.includes(ext)) return ext === "ufp" ? ["png","extract"] : /^sl1/.test(ext) ? ["png","json","extract"] : ["png","json"];
  if (WSZ415.includes(ext)) return ["png","extract"];
  if (SMP413.includes(ext)) return ["csv","json"];
  if (H2411.includes(ext)) return ["mid","csv"];
  if (MAN408.includes(ext)) return ["html","txt"];
  if (ext === "gbs") return ["svg","png","wav","zip","json"];
  if (GBR407.includes(ext)) return ["svg","png"];
  if (XB406.includes(ext)) return ["png","txt"];
  if (QM405.includes(ext)) return ["csv","json","ts"];
  if (ACV404.includes(ext)) return ["png","cube"];
  if (ANN403.includes(ext)) return ["srt","vtt","txt","csv"];
  if (CLF401.includes(ext)) return ["png","cube"];
  if (SVA400.includes(ext)) return ["gif","zip"];
  if (KSY398.includes(ext)) return ["svg","png","csv"];
  if (KFP397.includes(ext)) return ["svg","png","csv"];
  if (WKB396.includes(ext)) return ["geojson","wkt"];
  if (SVM395.includes(ext)) return ["csv","json"];
  if (VMF394.includes(ext)) return ["obj","stl"];
  if (DMN393.includes(ext)) return ["html","csv","json"];
  if (BCT392.includes(ext)) return ["csv","json"];
  if (TFL391.includes(ext)) return ["json","csv"];
  if (SNP390.includes(ext)) return ["csv","json","png"];
  if (CST389.includes(ext)) return ["txt","png","gif"];
  if (BPM388.includes(ext)) return ["svg","png"];
  if (THR387.includes(ext)) return ["json","csv"];
  if (AVS386.includes(ext)) return ["csv","json"];
  if (DEX385.includes(ext)) return ["json","csv"];
  if (JVC384.includes(ext)) return ["txt","json"];
  if (GQL383.includes(ext)) return ["json","csv"];
  if (OBJ382.includes(ext)) return ["json","csv"];
  if (MMD381.includes(ext)) return ["svg","png"];
  if (WSM380.includes(ext)) return ["wat","json"];
  if (RDF379.includes(ext)) return ({rdf:["ttl","nt","csv"],owl:["ttl","nt","csv"],ttl:["nt","csv"],n3:["nt","csv"],nt:["ttl","csv"],nq:["trig","csv"],trig:["nq","csv"]})[ext];
  if (HCL378.includes(ext)) return ["json"];
  if (DMP377.includes(ext)) return ["json","csv"];
  if (TFV376.includes(ext)) return ["json"];
  if (PRO375.includes(ext)) return ["json","csv"];
  if (TOR374.includes(ext)) return ["csv","json"];
  if (PGP373.includes(ext)) return ["json"];
  if (ION372.includes(ext)) return ["json"];
  if (OVF371.includes(ext)) return ["json"];
  if (TFS369.includes(ext)) return ["csv","json"];
  if (GDS368.includes(ext)) return ["svg","json"];
  if (JWT367.includes(ext)) return ["json"];
  if (SLF366.includes(ext)) return ["csv"];
  if (ZWO364.includes(ext)) return ["mrc","csv"];
  if (ERG365.includes(ext)) return ["zwo","mrc","csv"];
  if (SML363.includes(ext)) return ["csv","gpx"];
  if (PWX361.includes(ext)) return ["csv","gpx"];
  if (HRM362.includes(ext)) return ["csv"];
  if (MCC360.includes(ext)) return ["srt","vtt","txt","scc"];
  if (DEM359.includes(ext)) return ["png","csv"];
  if (AXG358.includes(ext)) return ["csv"];
  if (ACQ357.includes(ext)) return ["csv"];
  if (HPG356.includes(ext)) return ["png","svg"];
  if (FEN355.includes(ext)) return ["png","svg"];
  if (ZPL354.includes(ext)) return ["png"];
  if (CHO353.includes(ext)) return ["txt"];
  if (GDZ352.includes(ext)) return ["ged","csv","json"];
  if (ABA351.includes(ext)) return ["csv","json"];
  if (GIB350.includes(ext)) return ["sgf"];
  if (ONE349.includes(ext)) return ["csv","json"];
  if (MPX348.includes(ext)) return ["csv","json"];
  if (GNC347.includes(ext)) return ["csv","json"];
  if (FGB346.includes(ext)) return ["geojson","csv"];
  if (SET345.includes(ext)) return ["csv","json"];
  if (NCNT344.includes(ext)) return ["csv","json"];
  if (WXMX343.includes(ext)) return ["txt","mac"];
  if (SPE342.includes(ext)) return ["csv","png","json"];
  if (GDF341.includes(ext)) return ["csv","json"];
  if (JASP340.includes(ext)) return ["csv","json"];
  if (OMV339.includes(ext)) return ["csv","json"];
  if (PXP338.includes(ext)) return ["csv","json"];
  if (TRR337.includes(ext)) return ["xyz","csv"];
  if (XTC336.includes(ext)) return ["xyz","csv"];
  if (DCD335.includes(ext)) return ["xyz","csv"];
  if (XDF334.includes(ext)) return ["csv","json"];
  if (ATF333.includes(ext)) return ["csv","json"];
  if (LVM332.includes(ext)) return ["csv","json"];
  if (MF4331.includes(ext)) return ["csv","json"];
  if (BAG330.includes(ext)) return ["csv","json"];
  if (MCAP329.includes(ext)) return ["csv","json"];
  if (IBT328.includes(ext)) return ["csv","gpx","json"];
  if (TLOG327.includes(ext)) return ["csv","gpx","json"];
  if (BLF326.includes(ext)) return ["csv","log"];
  if (CZI325.includes(ext)) return ["png","json"];
  if (XRD324.includes(ext)) return ["csv","json"];
  if (SIF323.includes(ext)) return ["csv","json"];
  if (VMS322.includes(ext)) return ["csv","json"];
  if (SXM321.includes(ext)) return ["png","csv","json"];
  if (NDA320.includes(ext)) return ["csv","json"];
  if (NDAX319.includes(ext)) return ["csv","json"];
  if (BIO318.includes(ext)) return ["csv","json"];
  if (LIF317.includes(ext)) return ["png","json"];
  if (ASD316.includes(ext)) return ["png","json"];
  if (JPK315.includes(ext)) return ["png","csv","json"];
  if (TOP314.includes(ext)) return ["png","csv","json"];
  if (SPM313.includes(ext)) return ["png","csv","json"];
  if (GWY312.includes(ext)) return ["png","csv","json"];
  if (IBW311.includes(ext)) return ["csv","png","json"];
  if (FSA310.includes(ext)) return ["csv","json"];
  if (DM309.includes(ext)) return ["png","csv","json"];
  if (TDMS308.includes(ext)) return ["csv","json"];
  if (XRDML307.includes(ext)) return ["csv","json"];
  if (PZFX306.includes(ext)) return ["xlsx","csv","json"];
  if (WDF305.includes(ext)) return ["csv","json"];
  if (OMNIC304.includes(ext)) return ["csv","json"];
  if (CDXML303.includes(ext)) return ["sdf","mol"];
  if (PYPROF302.includes(ext)) return ["csv","json"];
  if (MTZ301.includes(ext)) return ["csv","json"];
  if (UBX300.includes(ext)) return ["gpx","kml","csv"];
  if (OSMPBF299.includes(ext)) return ["geojson","osm"];
  if (ABF298.includes(ext)) return ["csv","png"];
  if (CUP296.includes(ext)) return ["gpx","kml","csv"];
  if (CPU297.includes(ext)) return ["csv","txt"];
  if (EPW294.includes(ext)) return ["csv","json"];
  if (TRX295.includes(ext)) return ["html","csv","xml","json"];
  if (SOR293.includes(ext)) return ["csv","json","png"];
  if (FZZ291.includes(ext)) return ["csv","json"];
  if (NML290.includes(ext)) return ["csv","json","extract"];
  if (LYX287.includes(ext)) return ["md","txt"];
  if (XOJ285.includes(ext)) return ["pdf","extract"];
  if (ext === "dita") return ["md","txt"];
  if (PUB283.includes(ext)) return ["txt"];
  if (IPS280.includes(ext)) return ["txt"];
  if (TXP277.includes(ext)) return ["md","extract"];
  if (ext === "fdx") return ["fountain","txt"];
  if (ext === "fountain") return ["fdx","txt"];
  if (SCR289.includes(ext)) return ["fountain","fdx","txt"];
  if (MML272.includes(ext)) return ["tex"];
  if (SBX270.includes(ext)) return ["gpx"];
  if (ext === "cc") return ["cube"];
  if (VRV269.includes(ext)) return ["mid","mp3","wav","csv"];
  if (RTT274.includes(ext)) return ["mid","mp3","wav","csv"];
  if (CDL268.includes(ext)) return ["extract"];
  if (USR266.includes(ext)) return ["gpx"];
  if (GDB265.includes(ext)) return ["gpx"];
  if (OFD264.includes(ext)) return ["extract"];
  if (SAZ263.includes(ext)) return ["har","csv"];
  if (PMT262.includes(ext)) return ["zip"];
  if (MLX261.includes(ext)) return ["extract"];
  if (MMD260.includes(ext)) return ["csv"];
  if (FCS259.includes(ext)) return ["stl-binary","obj"];
  if (JDX256.includes(ext)) return ["extract"];
  // .spc is also SNES music and .gbs is also Game Boy music; the file list narrows these by content
  if (SPC256.includes(ext)) return ["csv","wav","zip","json"];
  if (RNX255.includes(ext) || SP3255.includes(ext)) return ["csv"];
  if (TLE254.includes(ext)) return ["csv"];
  if (VOT253.includes(ext)) return ["extract"];
  if (ECSV253.includes(ext)) return ["csv"];
  if (XISF252.includes(ext)) return ["png", "jpg", "fits"];
  if (MGH251.includes(ext)) return ["nii"];
  if (GII251.includes(ext)) return ["extract"];
  if (P7250.includes(ext)) return ["extract"];
  if (TRC249.includes(ext)) return ["csv"];
  if (BINVOX248.includes(ext)) return ["obj", "stl"];
  if (QB248.includes(ext)) return ["ply", "obj", "stl"];
  if (MLT247.includes(ext)) return ["extract"];
  if (ECAD246.includes(ext)) return ["csv"];
  if (PMD245.includes(ext)) return ["obj", "stl"];
  if (VPD245.includes(ext)) return ["csv"];
  if (SEIS244.includes(ext)) return ["csv"];
  if (C3D243.includes(ext)) return ["extract"];
  if (WAVE242.includes(ext)) return ["csv"];
  if (MTL241.includes(ext)) return ["csv", "json"];
  if (MKS240.includes(ext)) return ["extract"];
  if (AFM239.includes(ext)) return ["csv", "json"];
  if (PGS238.includes(ext)) return ["zip"];
  if (MPO237.includes(ext)) return ["jpg"];
  if (FIG237.includes(ext)) return ["png", "extract"];
  if (PSP236.includes(ext)) return ["png", "jpg"];
  if (INDD235.includes(ext)) return ["jpg", "png"];
  if (ZMETA235.includes(ext)) return ["png"];
  if (SHAR234.includes(ext)) return ["extract"];
  if (LRF229.includes(ext)) return ["txt", "epub"];
  if (RH223.includes(ext)) return ["obj", "stl"];
  if (ART217.includes(ext)) return ext === "brush" ? ["zip", "png"] : ext === "brushset" ? ["zip"] : ext === "procreate" ? ["png", "jpg", "zip"] : ["png", "jpg"];
  if (WINFNT215.includes(ext)) return ext === "fon" ? ["zip", "png"] : ["bdf", "png"];
  if (PROJ212.includes(ext)) return {mqo:["obj","stl"],guide:["html","txt"],gan:["csv","json"]}[ext];
  if (IFC211.includes(ext)) return ["obj", "stl"];
  if (OLDDOC210.includes(ext)) return {puz:["html","json"],wri:["txt"],crd:["csv","txt"],tcr:["txt"]}[ext];
  if (OLDARC201.includes(ext)) return ["zip"];
  if (FORKS205.includes(ext)) return ["extract"];
  if (BAS203.includes(ext)) return [ext === "p00" ? "prg" : "txt"];
  if (GNUM178.includes(ext)) return ["csv","tsv","json","xlsx"];
  if (DISC192.includes(ext)) return [ext === "ecm" ? "bin" : "iso"];
  if (MACPKG190.includes(ext)) return ["zip"];
  if (DISK183.includes(ext)) return ["zip","csv"];
  if (C64181.includes(ext)) return ["png"];
  if (DCX179.includes(ext)) return ["png","zip"];
  if (Object.prototype.hasOwnProperty.call(ALIAS178, ext)) return targetsFor(ALIAS178[ext]);
  if (OSR174.includes(ext)) return ["csv","json"];
  if (SM173.includes(ext)) return ["csv","json"];
  if (XRNS172.includes(ext)) return ["mid","mp3","wav","csv"];
  if (LMMS171.includes(ext)) return ["mid","mp3","wav","csv"];
  if (GMA170.includes(ext)) return ["zip"];
  if (MSC169.includes(ext)) return ["mid","mp3","wav","csv"];
  if (VOC168.includes(ext)) return ["mid","csv"];
  if (FWR167.includes(ext)) return ["bin","json"];
  if (HEX166.includes(ext)) return ["bin","json"];
  if (EDI165.includes(ext)) return ["csv","json","txt"];
  if (BNK164.includes(ext)) return ["csv","xlsx","json"];
  if (CHT163.includes(ext)) return ["mid","csv"];
  if (N64162.includes(ext)) return ext === "z64" ? ["v64","n64"] : ext === "v64" ? ["z64","n64"] : ["z64","v64"];
  if (TRN161.includes(ext)) return ["csv","xlsx","json"];
  if (XER160.includes(ext)) return ["xlsx","zip","json"];
  if (PXO159.includes(ext)) return ["png","zip"];
  if (NBS158.includes(ext)) return ["mid","csv"];
  if (AUP157.includes(ext)) return ["wav","zip"];
  if (UPK156.includes(ext)) return ["zip","csv"];
  if (DSG155.includes(ext)) return ["png","zip"];
  if (BBM154.includes(ext)) return ["zip","obj","png"];
  if (GGB153.includes(ext)) return ["png","csv","json"];
  if (ROBLOX152.includes(ext)) return ["zip","csv"];
  if (LDRAW150.includes(ext)) return ["csv","json"];
  if (TIPRGM149.includes(ext)) return ["txt"];
  if (ANKI148.includes(ext)) return ["csv","txt","json"];
  if (KICAD147.includes(ext)) return ["csv","json"];
  if (WIKI146.includes(ext)) return ["html","md","txt"];
  if (DOCXML145.includes(ext)) return ["html","md","txt"];
  if (TEXTILE144.includes(ext)) return ["html","txt"];
  if (BBCODE143.includes(ext)) return ["html","md","txt"];
  if (HJSON142.includes(ext)) return ["json"];
  if (DRILL141.includes(ext)) return ["csv","svg"];
  if (CML140.includes(ext)) return ["sdf","xyz","csv","json"];
  if (RMD139.includes(ext)) return ext === "rmd" ? ["ipynb","md","r"] : ["ipynb","md","py","r"];
  if (SCANTXT138.includes(ext)) return ["ply","csv","xyz"];
  if (GRAPH137.includes(ext)) return ext === "graphml" ? ["csv","json"] : ["graphml","csv","json"];
  if (LAB136.includes(ext)) return ext === "wig" ? ["bedgraph","csv"] : ["csv"];
  if (DBC135.includes(ext)) return ["csv","dbf"];
  if (SCAN134.includes(ext)) return ["ply","csv","xyz"];
  if (ORC133.includes(ext)) return ["csv","json"];
  if (TREE131.includes(ext)) return ext === "nex" || ext === "nexus" ? ["fasta","csv","nwk","json"] : ["csv","json"];
  if (ENC132.includes(ext)) return ["zip"];
  if (TRK130.includes(ext)) return ext === "2bit" ? ["fasta"] : ext === "mtx" ? ["csv","json"] : ext === "bb" || ext === "bigbed" ? ["bed","csv"] : ["bedgraph","csv"];
  if (BIO129.includes(ext)) return ["gb","gbk","genbank","embl"].includes(ext) ? ["fasta","csv","gff3","json"] : ["fasta","csv","json"];
  if (AIM128.includes(ext)) return ["stl","obj"];
  if (FBX127.includes(ext)) return ["stl","obj"];
  if (STR126.includes(ext)) return ext === "sff" ? ["fastq","fasta"] : ext === "gro" ? ["pdb","xyz","csv"] : ["sdf","pdb","xyz","csv"];
  if (PST125.includes(ext)) return ["zip","csv","json"];
  if (JET124.includes(ext)) return ["xlsx","zip","json"];
  if (WRL123.includes(ext)) return ["stl","obj"];
  if (MS122.includes(ext)) return ext === "mgf" ? ["csv","json"] : ["csv","mgf","json"];
  if (SIG121.includes(ext)) return ext === "bam" ? ["sam","fastq"] : ["csv","json"];
  if (LAB119.includes(ext)) return ext === "ab1" ? ["fasta","fastq","csv"] : ["csv","json"];
  if (VOL117.includes(ext)) return ext === "mrc" ? ["png","zip","json","csv"] : ["png","zip","json"];
  if (VTK116.includes(ext)) return ["csv","obj"];
  if (CHM115.includes(ext)) return ["zip","txt"];
  if (ICC111.includes(ext)) return ["json","csv"];
  if (SUBS109.includes(ext)) return ["srt","vtt","txt"];
  if (RETRO108.includes(ext)) return ["png"];
  if (ABR106.includes(ext)) return ["zip"];
  if (ILBM107.includes(ext)) return ["png"];
  if (SUBS103.includes(ext)) return ["srt","vtt","txt"];
  if (WAD102.includes(ext)) return ["zip","csv"];
  if (ZIPGAME101.includes(ext)) return ["extract"];
  if (MCA100.includes(ext)) return ["csv","json"];
  if (DISK98.includes(ext)) return ["extract"];
  if (BLP97.includes(ext)) return ["png"];
  if (POR96.includes(ext)) return ["csv","json"];
  if (JEX95.includes(ext)) return ["zip","json"];
  if (SAS94.includes(ext)) return ["csv","json"];
  if (EVTX93.includes(ext)) return ["csv","json","xml"];
  if (PAK92.includes(ext)) return ["zip"];
  if (OSU91.includes(ext)) return ["csv","json"];
  if (PSK90.includes(ext)) return ["png","zip"];
  if (VTF89.includes(ext)) return ["png","zip"];
  if (SF88.includes(ext)) return ["zip","csv","json"];
  if (ENEX87.includes(ext)) return ["zip","txt","json"];
  if (RPP86.includes(ext)) return ["csv","json"];
  if (FLP85.includes(ext)) return ["json","csv"];
  if (PE84.includes(ext)) return ["json","csv"];
  if (DRAWIO83.includes(ext)) return ["md","csv"];
  if (HDF581.includes(ext)) return ["json","zip","csv"];
  if (RDATA80.includes(ext)) return ["csv","json"];
  if (PRESET79.includes(ext)) return ["csv","json"];
  if (ARROW77.includes(ext)) return ["csv","json"];
  if (IIF76.includes(ext)) return ["csv","json"];
  if (ONNX75.includes(ext)) return ["json","csv"];
  if (MODEL74.includes(ext)) return ["json","csv"];
  if (CIF72.includes(ext)) return ["csv","json"];
  if (ARFF71.includes(ext)) return ["csv","json"];
  if (MOLECULE69.includes(ext)) return ["csv","json"];
  if (SAM68.includes(ext)) return ["csv","json"];
  if (SGF67.includes(ext)) return ["csv","json"];
  if (GENOME66.includes(ext)) return ["csv","json"];
  if (Object.prototype.hasOwnProperty.call(SEQ64, ext)) return SEQ64[ext].slice();
  if (Object.prototype.hasOwnProperty.call(TEXTART70, ext)) return TEXTART70[ext].slice();
  if (Object.prototype.hasOwnProperty.call(BOARD73, ext)) return BOARD73[ext].slice();
  if (Object.prototype.hasOwnProperty.call(LUT78, ext)) return LUT78[ext].slice();
  if (Object.prototype.hasOwnProperty.call(FEED60, ext)) return FEED60[ext].slice();
  if (Object.prototype.hasOwnProperty.call(DEV59, ext)) return DEV59[ext].slice();
  if (SCRATCH58.includes(ext)) return ["zip","json"];
  if (LOTTIE58.includes(ext)) return ["gif","png","json"];
  if (SPRITE57.includes(ext)) return ["png","gif","zip"];
  if (MINDMAP56.includes(ext)) return ["md","opml","json"];
  if (CITE56.includes(ext)) return ["ris","bib","csv","json"];
  if (MINECRAFT55.includes(ext)) return ext === "nbt" ? ["json","csv"] : ["csv","json"];
  if (ext === "mat") return ["json","zip"];
  if (ext === "xpt") return ["csv","json"];
  if (ext === "avro") return ["csv","json","jsonl"];
  if (ext === "numbers") return ["xlsx","csv","json","jpg"];
  if (ext === "pages" || ext === "key") return ["txt","jpg"];
  if (BANK17.includes(ext)) return ["csv","json"];
  if (WEB_FILES16.includes(ext)) return ["txt"];
  if (ext === "ai") return ["png","jpeg"];
  if (LEGACY_OFFICE15[ext]) return LEGACY_OFFICE15[ext].slice();
  if(ext === "wmf" || ext === "emf") return ["png"];
  if (EMBROIDERY14.includes(ext)) return ["svg","png"];
  if (["asc","hgt","dpx","cin","fits","j2k","jp2"].includes(ext) || RAW_INPUT13.includes(ext)) return ["png","jpeg"];
  if (IMAGE_IN.indexOf(ext) >= 0) {
    var it = IMAGE_OUT.filter(function(o){ return o !== ext && !(o==="jpeg" && ["jpg","jpe","jif","jfi","pjpeg","pjp"].indexOf(ext) >= 0); });
    if (ext === "gif") it.push("mp4");
    it.push("pdf");
    return it;
  }
  if (AUDIO_IN.indexOf(ext) >= 0) {
    return AUDIO_OUT.filter(function(o){ return o !== ext; })
      .concat(["ogg","opus"].filter(function(o){ return o !== ext && !(ext === "oga" && o === "ogg"); }));
  }
  var fft = ffTargetsFor(ext);
  if (fft.length) return fft;
  if (DOC_PAIRS[ext]) return DOC_PAIRS[ext].slice();
  if (DATA_PAIRS[ext]) return DATA_PAIRS[ext].slice();
  if (SUB_PAIRS[ext]) return SUB_PAIRS[ext].slice();
  if (SHEET_PAIRS[ext]) return SHEET_PAIRS[ext].slice();
  if (ARCHIVE_PAIRS[ext]) return ARCHIVE_PAIRS[ext].slice();
  if (DB_PAIRS[ext]) return DB_PAIRS[ext].slice();
  if (NB_PAIRS[ext]) return NB_PAIRS[ext].slice();
  if (MAIL_PAIRS[ext]) return MAIL_PAIRS[ext].slice();
  if (GEO_PAIRS[ext]) return GEO_PAIRS[ext].slice();
  if (CAD_PAIRS[ext]) return CAD_PAIRS[ext].slice();
  if (EBOOK2_PAIRS[ext]) return EBOOK2_PAIRS[ext].slice();
  if (CARD_PAIRS[ext]) return CARD_PAIRS[ext].slice();
  if (FONT_PAIRS[ext]) return FONT_PAIRS[ext].slice();
  if (OFFICE_PAIRS[ext]) return OFFICE_PAIRS[ext].slice();
  if (MODEL[ext]) return MODEL[ext].slice();
  if (["gcode","gco","gc","bgcode"].includes(ext)) return ["stl-rebuilt","inspect"];
  return [];
}
function fmtSize(n){
  if (n < 1024) return n + " B";
  if (n < 1048576) return (n/1024).toFixed(1) + " KB";
  return (n/1048576).toFixed(2) + " MB";
}

// ---------- image ----------
var jxlDecoder13, rawDecoder13;
function loadCameraRaw13(file){
  if (file.size > 64*1024*1024) return Promise.reject(new Error("Camera RAW files are limited to 64 MB."));
  if (!rawDecoder13) rawDecoder13 = import("https://cdn.jsdelivr.net/npm/flashraw@0.7.0/dist/browser.js").catch(function(){
    rawDecoder13 = null;
    throw new Error("Could not load the camera RAW decoder. Check your connection and try again.");
  });
  return rawDecoder13.then(function(m){
    return m.decodeRaw(file,{output:"rgba8",backend:"cpu",corruptionPolicy:"strict",previewFallback:false,
      init:{threads:false},limits:{maxDimension:12000,maxOutputPixels:40000000,maxSamples:160000000,maxMemory:536870912}});
  }).then(function(frame){
    if (frame.source !== "sensor" || frame.incomplete || !frame.width || !frame.height || frame.width*frame.height > 40000000 || frame.data.length !== frame.width*frame.height*4)
      throw new Error("Could not decode a complete camera RAW image within this tool’s limits.");
    return rgbaToCanvas(frame);
  });
}
var jp2Decoder13;
function jp2Shape13(ab){
  var d=new DataView(ab), shape, color, stream;
  if (d.byteLength < 12 || d.getUint32(0)!==12 || d.getUint32(4)!==0x6a502020 || d.getUint32(8)!==0x0d0a870a) throw new Error("Not a boxed JPEG 2000 (.jp2) file.");
  function boxes(start, end, visit){
    for(var p=start;p<end;){
      if(end-p<8) throw new Error("Incomplete JPEG 2000 box.");
      var len=d.getUint32(p), tag=d.getUint32(p+4), h=8;
      if(len===1){if(end-p<16 || d.getUint32(p+8)!==0) throw new Error("Unsupported JPEG 2000 box size.");len=d.getUint32(p+12);h=16;}
      else if(len===0) len=end-p;
      if(len<h || len>end-p) throw new Error("Incomplete JPEG 2000 box.");
      visit(tag,p+h,p+len); p+=len;
    }
  }
  boxes(12,ab.byteLength,function(tag,a,b){
    if(tag===0x6a703268) boxes(a,b,function(t,x,y){
      if(t===0x69686472 && y-x===14 && d.getUint8(x+10)===7) shape=[d.getUint32(x+4),d.getUint32(x),d.getUint16(x+8)];
      if(t===0x636f6c72 && y-x===7 && d.getUint8(x)===1) color=d.getUint32(x+3);
    });
    if(tag===0x6a703263 && !stream) stream=[a,b];
  });
  if(!shape || !stream || !((shape[2]===1&&color===17)||(shape[2]===3&&color===16))) throw new Error("This tool reads 8-bit grayscale or sRGB JPEG 2000 without alpha.");
  var w=shape[0], h=shape[1], k=shape[2], p=stream[0];
  if(!w||!h||w>10000||h>10000||w*h>16000000) throw new Error("JPEG 2000 output is limited to 16 megapixels and 10,000 pixels per side.");
  if(stream[1]-p<42+3*k || d.getUint32(p)!==0xff4fff51 || d.getUint32(p+8)-d.getUint32(p+16)!==w || d.getUint32(p+12)-d.getUint32(p+20)!==h || d.getUint16(p+40)!==k) throw new Error("JPEG 2000 image and codestream headers do not agree.");
  for(var j=0;j<k;j++) if(d.getUint8(p+42+j*3)!==7 || d.getUint8(p+43+j*3)!==1 || d.getUint8(p+44+j*3)!==1) throw new Error("Unsupported JPEG 2000 sample layout.");
  return shape;
}
function rawJ2KShape17(ab){
  var d=new DataView(ab), n=d.byteLength;
  if(n<47||d.getUint32(0)!==0xff4fff51||d.getUint16(n-2)!==0xffd9)throw new Error("Not a complete raw JPEG 2000 codestream (.j2k).");
  var x=d.getUint32(8),y=d.getUint32(12),ox=d.getUint32(16),oy=d.getUint32(20),w=x-ox,h=y-oy;
  var tw=d.getUint32(24),th=d.getUint32(28),tx=d.getUint32(32),ty=d.getUint32(36),k=d.getUint16(40),sz=38+3*k;
  if(![1,3].includes(k)||d.getUint16(4)!==sz||n<4+sz+2)throw new Error("Raw JPEG 2000 needs one gray or three color channels.");
  if(w<1||h<1||w>10000||h>10000||w*h>16000000||x>32768||y>32768||!tw||!th||tw>32768||th>32768||tx>ox||ty>oy||tx+tw<=ox||ty+th<=oy||Math.ceil((x-tx)/tw)*Math.ceil((y-ty)/th)>4096)
    throw new Error("Raw JPEG 2000 dimensions or tile layout are unsupported.");
  for(var i=0;i<k;i++)if(d.getUint8(42+i*3)!==7||d.getUint8(43+i*3)!==1||d.getUint8(44+i*3)!==1)throw new Error("Only unsigned 8-bit JPEG 2000 channels without subsampling are supported.");
  return [w,h,k];
}
function loadJp213(file,ext){
  if(file.size>24*1024*1024) return Promise.reject(new Error("JPEG 2000 files are limited to 24 MB."));
  var cdn="https://cdn.jsdelivr.net/npm/@cornerstonejs/codec-openjpeg@1.3.6/dist/";
  return file.arrayBuffer().then(function(ab){
    var shape=ext==="j2k"?rawJ2KShape17(ab):jp2Shape13(ab);
    if(!jp2Decoder13) jp2Decoder13=loadLib("openjpeg",cdn+"openjpegwasm_decode.js",function(){return typeof OpenJPEGWASM==="function";})
      .then(function(){return OpenJPEGWASM({locateFile:function(name){return cdn+name;}});});
    return jp2Decoder13.then(function(m){
      var d=new m.J2KDecoder();
      try{
        d.getEncodedBuffer(ab.byteLength).set(new Uint8Array(ab)); d.decode();
        var f=d.getFrameInfo(), k=shape[2], px=shape[0]*shape[1], source=d.getDecodedBuffer();
        if(f.width!==shape[0] || f.height!==shape[1] || f.componentCount!==k || f.bitsPerSample!==8 || f.isSigned || source.byteLength!==px*k) throw new Error("JPEG 2000 decoder returned an unexpected image layout.");
        var rgba=new Uint8ClampedArray(px*4);
        for(var i=0;i<px;i++){var a=i*4,s=i*k;rgba[a]=source[s];rgba[a+1]=source[s+(k===3?1:0)];rgba[a+2]=source[s+(k===3?2:0)];rgba[a+3]=255;}
        return rgbaToCanvas({width:f.width,height:f.height,data:rgba});
      }finally{d.delete();}
    });
  });
}

function loadDrawable(blob, ext){
  if (ICON_PACK23.includes(ext)) return loadLib("icon-pack-23","icon-pack.js?v=13p",function(){return !!window.ConvertIconPack;}).then(function(){return window.ConvertIconPack(blob,ext);});
  if (ext === "jp2" || ext === "j2k") return loadJp213(blob, ext);
  if (["asc","hgt","fits","dpx","cin"].includes(ext)) return loadLib("astro-image-17","astro-image.js?v=13m",function(){return !!window.ConvertFitsImage;}).then(function(){return ext === "fits" ? window.ConvertFitsImage(blob) : (ext === "asc" || ext === "hgt") ? window.ConvertElevation(blob,ext) : window.ConvertFilmFrame(blob,ext);});
  if (RAW_INPUT13.includes(ext)) return loadCameraRaw13(blob);
  if (ext === "jxl") {
    if (blob.size > 24*1024*1024) return Promise.reject(new Error("JPEG XL files are limited to 24 MB."));
    if (!jxlDecoder13) jxlDecoder13 = import("https://cdn.jsdelivr.net/npm/@jsquash/jxl@1.3.0/decode.js").catch(function(err){
      jxlDecoder13 = null;
      throw new Error("Could not load the JPEG XL decoder. Check your connection and try again.");
    });
    return Promise.all([jxlDecoder13,blob.arrayBuffer()]).then(function(v){return v[0].default(v[1]);}).then(function(image){
      if (!image.width || !image.height || image.width*image.height > 32000000) throw new Error("JPEG XL output exceeds 32 megapixels.");
      return rgbaToCanvas(image);
    });
  }
  if (ext === "svg") blob = new Blob([blob], { type: "image/svg+xml" });
  if (ext === "avif") blob = new Blob([blob], { type: "image/avif" });
  if (ext === "apng") blob = new Blob([blob], { type: "image/png" });
  if (["jfif","jpe","jif","jfi","pjpeg","pjp"].indexOf(ext) >= 0) blob = new Blob([blob], { type: "image/jpeg" });
  if (ext === "svgz") {
    return loadLib("gzip", SRC_PAKO, function(){ return !!window.pako; }).then(function(){ return blob.arrayBuffer(); }).then(function(ab){
      var svg = window.pako.ungzip(new Uint8Array(ab));
      return blobToImage(new Blob([svg], { type: "image/svg+xml" }));
    });
  }
  if (ext === "cur") {
    return blob.arrayBuffer().then(function(ab){
      var b = new Uint8Array(ab);
      var dv = new DataView(ab);
      if (dv.getUint16(2, true) !== 2) throw new Error("Not a cursor file.");
      dv.setUint16(2, 1, true); // CUR and ICO share a container; ICO renders in browsers
      return blobToImage(new Blob([b], { type: "image/x-icon" }));
    });
  }
  if (ext === "psd" || ext === "psb") return psdToCanvas(blob);
  if (ext === "hdr") return blob.arrayBuffer().then(function(ab){ return rgbaToCanvas(decodeHdr(ab)); });
  if (ext === "dds") return blob.arrayBuffer().then(function(ab){ return rgbaToCanvas(decodeDds(ab)); });
  if (ext === "exr") return blob.arrayBuffer().then(function(ab){ return decodeExr(ab).then(rgbaToCanvas); });
  if (ext === "qoi") return blob.arrayBuffer().then(decodeQoi);
  if (["ppm","pgm","pbm","pnm"].indexOf(ext) >= 0) return blob.arrayBuffer().then(decodePnm);
  if (["tga","icb","vda","vst","targa"].indexOf(ext) >= 0) return blob.arrayBuffer().then(decodeTga);
  if (ext === "pcx") return blob.arrayBuffer().then(decodePcx);
  if (ext === "msp") return blob.arrayBuffer().then(decodeMsp);
  if (ext === "tif" || ext === "tiff") return tiffToCanvas(blob);
  if (ext === "heic" || ext === "heif" || ext === "hif") return heifToCanvas(blob);
  return blobToImage(blob);
}
// libheif 1.19: handles 8-bit and 10-bit HEIF (heic2any 0.0.4 garbled 10-bit camera files)
var heifLib = null;
function heifToCanvas(blob){
  if (!heifLib) heifLib = import("https://cdn.jsdelivr.net/npm/libheif-js@1.19.8/libheif-wasm/libheif-bundle.mjs")
    .then(function(m){ return m.default(); })
    .catch(function(){ heifLib = null; throw new Error("The HEIC decoder could not be loaded. Check your connection and try again."); });
  return Promise.all([heifLib, blob.arrayBuffer()]).then(function(r){
    var images = new r[0].HeifDecoder().decode(new Uint8Array(r[1]));
    if (!images.length) throw new Error("This HEIC image could not be decoded.");
    var im = images[0], w = im.get_width(), h = im.get_height();
    var canvas = document.createElement("canvas"); canvas.width = w; canvas.height = h;
    var ctx = canvas.getContext("2d"), data = ctx.createImageData(w, h);
    return new Promise(function(res, rej){
      im.display(data, function(out){
        if (!out) { rej(new Error("This HEIC image could not be decoded.")); return; }
        ctx.putImageData(out, 0, 0); images.forEach(function(i){ i.free(); }); res(canvas);
      });
    });
  });
}
function blobToImage(blob){
  return new Promise(function(res, rej){
    var url = URL.createObjectURL(blob);
    var img = new Image();
    img.onload = function(){ URL.revokeObjectURL(url); res(img); };
    img.onerror = function(){ URL.revokeObjectURL(url); rej(new Error("This browser could not decode that image.")); };
    img.src = url;
  });
}
function canvasToBlob(canvas, type, quality){
  return new Promise(function(res, rej){
    canvas.toBlob(function(b){
      if (b) res(b); else rej(new Error("This browser cannot encode " + type + "."));
    }, type, quality);
  });
}
function pngToIco(pngBlob, size){
  return pngBlob.arrayBuffer().then(function(buf){
    var bytes = new Uint8Array(buf);
    var out = new Uint8Array(22 + bytes.length);
    var dv = new DataView(out.buffer);
    dv.setUint16(0, 0, true);        // reserved
    dv.setUint16(2, 1, true);        // type: icon
    dv.setUint16(4, 1, true);        // one image
    out[6] = size >= 256 ? 0 : size; // width
    out[7] = size >= 256 ? 0 : size; // height
    out[8] = 0;                      // palette
    out[9] = 0;                      // reserved
    dv.setUint16(10, 1, true);       // planes
    dv.setUint16(12, 32, true);      // bpp
    dv.setUint32(14, bytes.length, true);
    dv.setUint32(18, 22, true);
    out.set(bytes, 22);
    return new Blob([out], { type: "image/x-icon" });
  });
}
function convertImage(file, ext, target){
  return loadDrawable(file, ext).then(function(img){
    var w = img.naturalWidth || img.width || 512;
    var h = img.naturalHeight || img.height || 512;
    if (target === "ico" && (w > 256 || h > 256)) {
      var s = 256 / Math.max(w, h);
      w = Math.max(1, Math.round(w * s));
      h = Math.max(1, Math.round(h * s));
    }
    var canvas = document.createElement("canvas");
    canvas.width = w; canvas.height = h;
    var ctx = canvas.getContext("2d");
    if (target === "jpeg") {
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, w, h);
    }
    ctx.drawImage(img, 0, 0, w, h);
    if (target === "ico") {
      return canvasToBlob(canvas, "image/png").then(function(b){ return pngToIco(b, w); });
    }
    if (target === "bmp") return Promise.resolve(canvasToBmp(canvas));
    if (target === "gif") return canvasToGif(canvas);
    if (target === "pdf") return canvasToPdfBlob(canvas);
    var mime = target === "jpeg" ? "image/jpeg" : "image/" + target;
    var q = target === "png" ? undefined : 0.92;
    return canvasToBlob(canvas, mime, q);
  });
}

// ---------- audio ----------
function decodeAudio(file){
  var AC = window.AudioContext || window.webkitAudioContext;
  var ctx = new AC();
  return file.arrayBuffer().then(function(ab){
    return new Promise(function(res, rej){
      ctx.decodeAudioData(ab, function(buf){ res(buf); }, function(){
        rej(new Error("This browser could not decode that audio file."));
      });
    });
  }).finally(function(){ if (ctx.close) ctx.close(); });
}
function resample(buf, rate){
  if (buf.sampleRate === rate) return Promise.resolve(buf);
  var frames = Math.ceil(buf.duration * rate);
  var off = new OfflineAudioContext(buf.numberOfChannels, frames, rate);
  var src = off.createBufferSource();
  src.buffer = buf; src.connect(off.destination); src.start(0);
  return off.startRendering();
}
function floatTo16(f){
  var out = new Int16Array(f.length);
  for (var i = 0; i < f.length; i++) {
    var v = Math.max(-1, Math.min(1, f[i]));
    out[i] = v < 0 ? v * 32768 : v * 32767;
  }
  return out;
}
function encodeWav(buf){
  var ch = buf.numberOfChannels, rate = buf.sampleRate;
  var len = buf.length;
  var dataSize = len * ch * 2;
  var out = new Uint8Array(44 + dataSize);
  var dv = new DataView(out.buffer);
  function ws(o, s){ for (var i = 0; i < s.length; i++) out[o + i] = s.charCodeAt(i); }
  ws(0, "RIFF"); dv.setUint32(4, 36 + dataSize, true); ws(8, "WAVE");
  ws(12, "fmt "); dv.setUint32(16, 16, true); dv.setUint16(20, 1, true);
  dv.setUint16(22, ch, true); dv.setUint32(24, rate, true);
  dv.setUint32(28, rate * ch * 2, true); dv.setUint16(32, ch * 2, true);
  dv.setUint16(34, 16, true); ws(36, "data"); dv.setUint32(40, dataSize, true);
  var chans = [];
  for (var c = 0; c < ch; c++) chans.push(buf.getChannelData(c));
  var p = 44;
  for (var i = 0; i < len; i++) {
    for (var c2 = 0; c2 < ch; c2++) {
      var v = Math.max(-1, Math.min(1, chans[c2][i]));
      dv.setInt16(p, v < 0 ? v * 32768 : v * 32767, true);
      p += 2;
    }
  }
  return new Blob([out], { type: "audio/wav" });
}
function encodeMp3(buf){
  return resample(buf, 44100).then(function(b){
    var ch = b.numberOfChannels;
    var left = floatTo16(b.getChannelData(0));
    var right = ch > 1 ? floatTo16(b.getChannelData(1)) : null;
    var enc = new lamejs.Mp3Encoder(Math.min(ch, 2), 44100, 192);
    var parts = [];
    var block = 1152;
    for (var i = 0; i < left.length; i += block) {
      var l = left.subarray(i, i + block);
      var r = right ? right.subarray(i, i + block) : null;
      var d = right ? enc.encodeBuffer(l, r) : enc.encodeBuffer(l);
      if (d.length) parts.push(new Int8Array(d));
    }
    var tail = enc.flush();
    if (tail.length) parts.push(new Int8Array(tail));
    return new Blob(parts, { type: "audio/mpeg" });
  });
}
function convertAudio(file, target){
  return decodeAudio(file).then(function(buf){
    return target === "mp3" ? encodeMp3(buf) : encodeWav(buf);
  });
}

// ---------- text / data ----------
function parseCSV(text, delimiter = ","){
  var rows = [], row = [], cur = "", inQ = false;
  for (var i = 0; i < text.length; i++) {
    var c = text[i];
    if (inQ) {
      if (c === '"') {
        if (text[i + 1] === '"') { cur += '"'; i++; }
        else inQ = false;
      } else cur += c;
    } else if (c === '"') inQ = true;
    else if (c === delimiter) { row.push(cur); cur = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(cur); cur = "";
      if (row.length > 1 || row[0] !== "") rows.push(row);
      row = [];
    } else cur += c;
  }
  row.push(cur);
  if (row.length > 1 || row[0] !== "") rows.push(row);
  return rows;
}
function csvToJson(text, delimiter){
  var rows = parseCSV(text, delimiter);
  if (!rows.length) throw new Error("Empty CSV.");
  var head = rows[0];
  if (new Set(head).size !== head.length || rows.some(r=>r.length>head.length)) throw new Error("Use unique column names and the same number of fields per row.");
  return JSON.stringify(rows.slice(1).map(function(r){
    var o = Object.create(null);
    head.forEach(function(h, i){ o[h] = r[i] !== undefined ? r[i] : ""; });
    return o;
  }), null, 2);
}
function jsonToCsv(text, delimiter = ","){
  var data = JSON.parse(text);
  if (!Array.isArray(data) || !data.length) throw new Error("JSON must be an array of objects (a list of rows).");
  var flat = data.map(function(item){
    if (item === null || typeof item !== "object" || Array.isArray(item))
      throw new Error("JSON must be an array of objects (a list of rows).");
    var o = Object.create(null);
    Object.keys(item).forEach(function(k){
      var v = item[k];
      o[k] = (v !== null && typeof v === "object") ? JSON.stringify(v) : v;
    });
    return o;
  });
  var cols = [];
  flat.forEach(function(o){
    Object.keys(o).forEach(function(k){ if (cols.indexOf(k) < 0) cols.push(k); });
  });
  function cell(v){
    var s = v === null || v === undefined ? "" : String(v);
    return (s.includes(delimiter) || /["\n\r]/.test(s)) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }
  var lines = [cols.map(cell).join(delimiter)];
  flat.forEach(function(o){
    lines.push(cols.map(function(c){ return cell(o[c]); }).join(delimiter));
  });
  return lines.join("\r\n");
}
function mdInline(s){
  return s
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/`([^`]+)`/g, "<code>$1</code>")
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
    .replace(/\*([^*\n]+)\*/g, "<em>$1</em>")
    .replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, '<a href="$2">$1</a>');
}
function mdToHtml(md){
  var lines = md.replace(/\r\n?/g, "\n").split("\n");
  var html = [], i = 0;
  while (i < lines.length) {
    var line = lines[i];
    if (/^```/.test(line)) {
      var code = [];
      i++;
      while (i < lines.length && !/^```/.test(lines[i])) { code.push(lines[i]); i++; }
      i++;
      html.push("<pre><code>" + code.join("\n").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;") + "</code></pre>");
      continue;
    }
    var h = /^(#{1,6})\s+(.*)$/.exec(line);
    if (h) { html.push("<h" + h[1].length + ">" + mdInline(h[2]) + "</h" + h[1].length + ">"); i++; continue; }
    if (/^\s*([-*+]|\d+\.)\s+/.test(line)) {
      var ordered = /^\s*\d+\./.test(line);
      var tag = ordered ? "ol" : "ul";
      var items = [];
      while (i < lines.length && /^\s*([-*+]|\d+\.)\s+/.test(lines[i])) {
        items.push("<li>" + mdInline(lines[i].replace(/^\s*([-*+]|\d+\.)\s+/, "")) + "</li>");
        i++;
      }
      html.push("<" + tag + ">" + items.join("") + "</" + tag + ">");
      continue;
    }
    if (/^\s*>\s?/.test(line)) {
      var q = [];
      while (i < lines.length && /^\s*>\s?/.test(lines[i])) { q.push(lines[i].replace(/^\s*>\s?/, "")); i++; }
      html.push("<blockquote>" + mdInline(q.join(" ")) + "</blockquote>");
      continue;
    }
    if (/^\s*(-{3,}|\*{3,})\s*$/.test(line)) { html.push("<hr>"); i++; continue; }
    if (/^\s*$/.test(line)) { i++; continue; }
    var para = [line];
    i++;
    while (i < lines.length && !/^\s*$/.test(lines[i]) && !/^(#{1,6}\s|```|\s*([-*+]|\d+\.)\s|\s*>)/.test(lines[i])) {
      para.push(lines[i]); i++;
    }
    html.push("<p>" + mdInline(para.join(" ")) + "</p>");
  }
  return '<!DOCTYPE html>\n<html><head><meta charset="utf-8"><title>Document</title>\n' +
    '<style>body{font-family:Georgia,serif;max-width:700px;margin:40px auto;padding:0 16px;line-height:1.5;color:#222}code,pre{background:#f0ead9;padding:2px 4px;border-radius:3px}pre{padding:10px;overflow-x:auto}blockquote{border-left:3px solid #ccc;margin-left:0;padding-left:12px;color:#555}</style>\n' +
    "</head><body>\n" + html.join("\n") + "\n</body></html>";
}
function mdToTxt(md){
  return md
    .replace(/```[\s\S]*?```/g, function(m){ return m.replace(/```\w*\n?/g, ""); })
    .replace(/^(#{1,6})\s+/gm, "")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/\*([^*\n]+)\*/g, "$1")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/^\s*>\s?/gm, "")
    .replace(/^\s*[-*+]\s+/gm, "- ")
    .replace(/^\s*(-{3,}|\*{3,})\s*$/gm, "---");
}
function htmlToTxt(html){
  var doc = new DOMParser().parseFromString(html, "text/html");
  return (doc.body.textContent || "").replace(/\n{3,}/g, "\n\n").trim() + "\n";
}
function textToPdf(text, title){
  var doc = new window.jspdf.jsPDF({ unit: "pt", format: "letter" });
  doc.setFont("courier", "normal");
  doc.setFontSize(10);
  var margin = 56, lineH = 14;
  var lines = doc.splitTextToSize(text, 612 - margin * 2);
  var y = margin;
  doc.setFontSize(13);
  if (title) { doc.text(title, margin, y); y += lineH * 1.6; doc.setFontSize(10); }
  for (var i = 0; i < lines.length; i++) {
    if (y > 792 - margin) { doc.addPage(); y = margin; }
    doc.text(lines[i], margin, y);
    y += lineH;
  }
  return doc.output("blob");
}
function convertText(file, ext, target){
  return file.text().then(function(text){
    var base = file.name.replace(/\.[^.]+$/, "");
    if (ext === "tsv" && target === "json") return new Blob([csvToJson(text, "\t")], {type:"application/json"});
    if (ext === "json" && target === "tsv") return new Blob([jsonToCsv(text,"\t")], {type:"text/tab-separated-values"});
    if ((ext === "csv" || ext === "tsv") && (target === "csv" || target === "tsv")) {
      const d = target === "tsv" ? "\t" : ",";
      const rows = parseCSV(text, ext === "tsv" ? "\t" : ",");
      const output = rows.map(r => r.map(v => (v.includes(d) || /["\r\n]/.test(v)) ? '"' + v.replace(/"/g,'""') + '"' : v).join(d)).join("\r\n");
      return new Blob([output], {type:target === "tsv" ? "text/tab-separated-values" : "text/csv"});
    }
    if (ext === "csv" && target === "json") return new Blob([csvToJson(text)], { type: "application/json" });
    if (ext === "json" && target === "csv") return new Blob([jsonToCsv(text)], { type: "text/csv" });
    if ((ext === "md" || ext === "markdown") && target === "html") return new Blob([mdToHtml(text)], { type: "text/html" });
    if ((ext === "md" || ext === "markdown") && target === "txt") return new Blob([mdToTxt(text)], { type: "text/plain" });
    if ((ext === "md" || ext === "markdown") && target === "pdf") return textToPdf(mdToTxt(text), base);
    if (ext === "txt" && target === "pdf") return textToPdf(text, base);
    if (ext === "txt" && target === "rtf") return new Blob([txtToRtf(text)], { type: "application/rtf" });
    if (ext === "rtf" && target === "txt") return new Blob([rtfToTxt(text)], { type: "text/plain" });
    if (ext === "txt" && target === "md") return new Blob([text], { type: "text/markdown" });
    if (ext === "txt" && target === "html") return new Blob([mdToHtml(text)], { type: "text/html" });
    if ((ext === "html" || ext === "htm") && target === "txt") return new Blob([htmlToTxt(text)], { type: "text/plain" });
    if (DOC_PAIRS[ext] && DOC_PAIRS[ext].indexOf(target) >= 0) {
      if (target === "pdf") return textToPdf(text, base);
      if (target === "rtf") return new Blob([txtToRtf(text)], { type: "application/rtf" });
      if (target === "md") return new Blob([text], { type: "text/markdown" });
      if (target === "html") return new Blob([mdToHtml(text)], { type: "text/html" });
      if (target === "txt") return new Blob([text], { type: "text/plain" });
      if (target === "docx") return txtToDocx(text);
    }
    throw new Error("That conversion pair is not supported.");
  });
}

// Reads G-code text from plain-text files or decodes Prusa binary .bgcode on-device.
function gcodeText(file, ext){
  if (ext === "bgcode") return file.arrayBuffer().then(function(buf){ return Bgcode.decode(buf); });
  return file.text();
}

// ---------- dispatch ----------
var _progressCb = null;
// ---------- batch 8: code/markup text aliases, mht, json5/msgpack/bson, xls, cpio/ar/deb/lz4, topojson/osm/shp, odp/oxps/pdb, hdr/dds/exr, image->pdf, pdf->images ----------

// registrations (must run after the format table declarations above)
(function(){
  ["c","cpp","h","hpp","cs","java","js","jsx","ts","tsx","py","css","scss","less","php","rb","go","rs","swift","kt","lua","pl","r","sql","sh","ps1","bat","dart","vue","scala","rst","adoc","org"].forEach(function(e){ DOC_PAIRS[e] = ["pdf","md","html","rtf","docx"]; });
  DOC_PAIRS.mht = ["html","txt"]; DOC_PAIRS.mhtml = ["html","txt"];
  DOC_PAIRS.pdf = DOC_PAIRS.pdf.concat(["png","jpeg"]);
  DATA_PAIRS.json5 = ["json"]; DATA_PAIRS.msgpack = ["json"]; DATA_PAIRS.bson = ["json"];
  SHEET_PAIRS.xls = ["csv","tsv","json"];
  ARCHIVE_PAIRS.cpio = ["extract"]; ARCHIVE_PAIRS.ar = ["extract"]; ARCHIVE_PAIRS.deb = ["extract"]; ARCHIVE_PAIRS.lz4 = ["extract"];
  SEVENZ_IN.push("cpio","ar","deb");
  ARCHIVE_PAIRS.rpm = ["extract"]; SEVENZ_IN.push("rpm");
  GEO_PAIRS.topojson = ["geojson"]; GEO_PAIRS.osm = ["geojson"]; GEO_PAIRS.shp = ["geojson"];
  OFFICE_PAIRS.odp = ["txt"]; OFFICE_PAIRS.oxps = ["txt"]; OFFICE_PAIRS.pdb = ["txt"];
  AUDIO_FF_IN.push("tta","ra","aifc");
  VIDEO_FF_IN.push("asf","rmvb","divx","f4v");
  IMAGE_IN.push("hdr","dds","exr");
})();

// ---------- mht / mhtml -> html / txt ----------
function mhtToHtml(text){
  var m = /\r?\n\r?\n/.exec(text);
  if (!m) throw new Error("Not an MHT file.");
  var head = text.slice(0, m.index).replace(/\r/g, "").replace(/\n[ \t]/g, " ");
  var body = text.slice(m.index + m[0].length);
  var ctype = (/^Content-Type:\s*([^\n]+)$/mi.exec(head) || [])[1] || "";
  var charset = (/charset="?([^";\s]+)"?/i.exec(ctype) || [])[1] || "utf-8";
  if (/^multipart\//i.test(ctype.trim())) {
    var boundary = (/boundary="?([^";]+)"?/i.exec(ctype) || [])[1];
    if (!boundary) throw new Error("Multipart MHT without a boundary.");
    var parts = body.split("--" + boundary);
    for (var i = 0; i < parts.length; i++) {
      var pm = /\r?\n\r?\n/.exec(parts[i]);
      if (!pm) continue;
      var phead = parts[i].slice(0, pm.index).replace(/\r/g, "").replace(/\n[ \t]/g, " ");
      var pbody = parts[i].slice(pm.index + pm[0].length).replace(/\r?\n--[^\n]*$/, "");
      var pct = (/^Content-Type:\s*([^\s;]+)/mi.exec(phead) || [])[1] || "";
      if (pct.toLowerCase() !== "text/html") continue;
      var pen = (/^Content-Transfer-Encoding:\s*([^\s]+)/mi.exec(phead) || [])[1] || "";
      var pcs = (/charset="?([^";\s]+)"?/i.exec(phead) || [])[1] || charset;
      return decodeBodyStr(pbody, pen, pcs);
    }
    throw new Error("No HTML part found in that MHT file.");
  }
  var enc = (/^Content-Transfer-Encoding:\s*([^\s]+)/mi.exec(head) || [])[1] || "";
  if (!/^text\/html/i.test(ctype.trim())) throw new Error("No HTML content in that MHT file.");
  return decodeBodyStr(body, enc, charset);
}

// ---------- json5 -> json ----------
var SRC_JSON5 = "https://cdn.jsdelivr.net/npm/json5@2.2.3/dist/index.min.js";
// ---------- msgpack -> json ----------
var SRC_MSGPACK = "https://cdn.jsdelivr.net/npm/msgpack-lite@0.1.26/dist/msgpack.min.js";

// ---------- bson -> json (pure JS) ----------
function bsonDecode(buf){
  var dv = new DataView(buf);
  var b = new Uint8Array(buf);
  var td = new TextDecoder("utf-8");
  function cstr(pos){ var end = pos; while (end < b.length && b[end]) end++; return { s: td.decode(b.subarray(pos, end)), next: end + 1 }; }
  function doc(pos){
    if (pos + 4 > b.length) throw new Error("Truncated BSON.");
    var len = dv.getInt32(pos, true);
    if (len < 5 || pos + len > b.length) throw new Error("Truncated BSON.");
    var out = {};
    var p = pos + 4;
    while (p < pos + len - 1) {
      var type = b[p++];
      var nm = cstr(p); p = nm.next;
      var v;
      switch (type) {
        case 0x01: v = dv.getFloat64(p, true); p += 8; break;
        case 0x02: case 0x0D: case 0x0E: {
          var sl = dv.getInt32(p, true); p += 4;
          v = td.decode(b.subarray(p, p + sl - 1)); p += sl; break;
        }
        case 0x03: v = doc(p).val; p += dv.getInt32(p, true); break;
        case 0x04: {
          var sub = doc(p); p += dv.getInt32(p, true);
          var arr = [];
          Object.keys(sub.val).forEach(function(k){ arr[+k] = sub.val[k]; });
          v = arr; break;
        }
        case 0x05: {
          var bl = dv.getInt32(p, true); p += 5; // skip subtype byte
          var bin = b.subarray(p, p + bl); p += bl;
          var s = "";
          for (var i = 0; i < bin.length; i++) s += String.fromCharCode(bin[i]);
          v = btoa(s); break;
        }
        case 0x07: {
          var hex = "";
          for (var j = 0; j < 12; j++) hex += ("0" + b[p + j].toString(16)).slice(-2);
          v = hex; p += 12; break;
        }
        case 0x08: v = !!b[p]; p += 1; break;
        case 0x09: v = new Date(Number(dv.getBigInt64(p, true))).toISOString(); p += 8; break;
        case 0x0A: case 0x06: case 0x7F: case 0xFF: v = null; break;
        case 0x0B: { var re = cstr(p); p = re.next; var fl = cstr(p); p = fl.next; v = "/" + re.s + "/" + fl.s; break; }
        case 0x10: v = dv.getInt32(p, true); p += 4; break;
        case 0x11: case 0x12: v = Number(dv.getBigInt64(p, true)); p += 8; break;
        case 0x13: { var dhex = ""; for (var k = 15; k >= 0; k--) dhex += ("0" + b[p + k].toString(16)).slice(-2); v = dhex; p += 16; break; }
        default: throw new Error("Unsupported BSON type 0x" + type.toString(16) + ".");
      }
      out[nm.s] = v;
    }
    return { val: out, len: len };
  }
  return doc(0).val;
}

// ---------- lz4 frame -> extract ----------
function lz4BlockDecompress(src){
  var out = [];
  var i = 0;
  while (i < src.length) {
    var token = src[i++];
    var lit = token >> 4;
    if (lit === 15) { var s; do { s = src[i++]; lit += s; } while (s === 255); }
    for (var l = 0; l < lit; l++) out.push(src[i++]);
    if (i >= src.length) break;
    var off = src[i] | (src[i + 1] << 8); i += 2;
    if (!off) throw new Error("Corrupt LZ4 block (zero offset).");
    var ml = token & 15;
    if (ml === 15) { var s2; do { s2 = src[i++]; ml += s2; } while (s2 === 255); }
    ml += 4;
    var start = out.length - off;
    if (start < 0) throw new Error("Corrupt LZ4 block (bad offset).");
    for (var k = 0; k < ml; k++) out.push(out[start + k]);
  }
  return Uint8Array.from(out);
}
function extractLz4(file){
  return file.arrayBuffer().then(function(ab){
    var out = lz4FrameDecompress(new Uint8Array(ab));
    return { multi: [{ name: file.name.replace(/\.lz4$/i, "") || "file", blob: new Blob([out]) }], kind: "extract" };
  });
}
function lz4FrameDecompress(b){
  var dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  if (b.length < 7 || dv.getUint32(0, true) !== 0x184D2204) throw new Error("Not an LZ4 frame file.");
  var flg = b[4];
  if ((flg >> 6) !== 1) throw new Error("Unsupported LZ4 frame version.");
  var pos = 5;
  pos++; // BD
  if (flg & 0x08) pos += 8; // content size
  if (flg & 0x01) pos += 4; // dict id
  pos++; // header checksum
  var out = [];
  while (true) {
    if (pos + 4 > b.length) throw new Error("Truncated LZ4 frame.");
    var sz = dv.getUint32(pos, true); pos += 4;
    if (sz === 0) break;
    var raw = (sz & 0x80000000) !== 0;
    var len = sz & 0x7fffffff;
    var data = b.subarray(pos, pos + len); pos += len;
    if (flg & 0x10) pos += 4; // block checksum
    var chunk = raw ? data : lz4BlockDecompress(data);
    for (var i = 0; i < chunk.length; i++) out.push(chunk[i]);
  }
  return Uint8Array.from(out);
}

// ---------- topojson -> geojson ----------
function topojsonToGeojson(topo){
  if (!topo || topo.type !== "Topology") throw new Error("Not a TopoJSON topology.");
  var arcs = (topo.arcs || []).map(function(arc){
    var x = 0, y = 0, pts = [];
    arc.forEach(function(p){
      x += p[0]; y += p[1];
      pts.push(topo.transform ? [x * topo.transform.scale[0] + topo.transform.translate[0], y * topo.transform.scale[1] + topo.transform.translate[1]] : [x, y]);
    });
    return pts;
  });
  function ring(idxs){
    var pts = [];
    idxs.forEach(function(i){
      var a = i >= 0 ? arcs[i] : arcs[~i].slice().reverse();
      for (var j = pts.length ? 1 : 0; j < a.length; j++) pts.push(a[j]);
    });
    return pts;
  }
  function geom(g){
    if (!g) return null;
    function pt(c){ return topo.transform ? [c[0] * topo.transform.scale[0] + topo.transform.translate[0], c[1] * topo.transform.scale[1] + topo.transform.translate[1]] : c; }
    switch (g.type) {
      case "Point": return { type: "Point", coordinates: pt(g.coordinates) };
      case "MultiPoint": return { type: "MultiPoint", coordinates: g.coordinates.map(pt) };
      case "LineString": return { type: "LineString", coordinates: ring(g.arcs) };
      case "MultiLineString": return { type: "MultiLineString", coordinates: g.arcs.map(ring) };
      case "Polygon": return { type: "Polygon", coordinates: g.arcs.map(ring) };
      case "MultiPolygon": return { type: "MultiPolygon", coordinates: g.arcs.map(function(rings){ return rings.map(ring); }) };
      case "GeometryCollection": return null;
      default: return null;
    }
  }
  function flatten(g, out){
    if (g.type === "GeometryCollection") { g.geometries.forEach(function(x){ flatten(x, out); }); return; }
    var gm = geom(g);
    if (!gm) return;
    var props = g.properties || {};
    if (g.id !== undefined) props = Object.assign({ id: g.id }, props);
    out.push({ type: "Feature", geometry: gm, properties: props });
  }
  var feats = [];
  Object.keys(topo.objects || {}).forEach(function(k){ flatten(topo.objects[k], feats); });
  if (!feats.length) throw new Error("No geometries found in that TopoJSON.");
  return JSON.stringify({ type: "FeatureCollection", features: feats }, null, 2) + "\n";
}

// ---------- osm -> geojson ----------
function osmToGeojson(text){
  var doc = xmlDoc(text);
  var nodeEls = doc.getElementsByTagName("node");
  if (!nodeEls.length) throw new Error("No nodes found in that OSM file.");
  function tagsOf(el){
    var t = {};
    var ts = el.getElementsByTagName("tag");
    for (var i = 0; i < ts.length; i++) t[ts[i].getAttribute("k")] = ts[i].getAttribute("v");
    return t;
  }
  var nodes = {};
  var feats = [];
  for (var i = 0; i < nodeEls.length; i++) {
    var el = nodeEls[i];
    var id = el.getAttribute("id");
    var coord = [parseFloat(el.getAttribute("lon")), parseFloat(el.getAttribute("lat"))];
    nodes[id] = coord;
    var tags = tagsOf(el);
    if (Object.keys(tags).length) feats.push({ type: "Feature", geometry: { type: "Point", coordinates: coord }, properties: tags });
  }
  var areaTags = ["building","landuse","natural","amenity","leisure","area"];
  var wayEls = doc.getElementsByTagName("way");
  for (var w = 0; w < wayEls.length; w++) {
    var nds = wayEls[w].getElementsByTagName("nd");
    var coords = [];
    for (var d = 0; d < nds.length; d++) {
      var c = nodes[nds[d].getAttribute("ref")];
      if (c) coords.push(c);
    }
    if (coords.length < 2) continue;
    var wtags = tagsOf(wayEls[w]);
    var closed = nds.length > 2 && nds[0].getAttribute("ref") === nds[nds.length - 1].getAttribute("ref");
    var isArea = closed && areaTags.some(function(t){ return wtags[t] !== undefined; });
    feats.push({ type: "Feature", geometry: isArea ? { type: "Polygon", coordinates: [coords] } : { type: "LineString", coordinates: coords }, properties: wtags });
  }
  if (!feats.length) throw new Error("No features found in that OSM file.");
  return JSON.stringify({ type: "FeatureCollection", features: feats }, null, 2) + "\n";
}

// ---------- shp -> geojson (geometry only) ----------
function shpToGeojson(buf){
  var dv = new DataView(buf);
  if (buf.byteLength < 100 || dv.getInt32(0, false) !== 9994) throw new Error("Not a shapefile (.shp).");
  var feats = [];
  var pos = 100;
  function ringOrLine(off, numParts, numPoints){
    var parts = [];
    for (var i = 0; i < numParts; i++) { parts.push(dv.getInt32(off, true)); off += 4; }
    var pts = [];
    for (var p = 0; p < numPoints; p++) { pts.push([dv.getFloat64(off, true), dv.getFloat64(off + 8, true)]); off += 16; }
    return { parts: parts, pts: pts, next: off };
  }
  while (pos + 8 <= buf.byteLength) {
    var recLen = dv.getInt32(pos + 4, false) * 2;
    var c = pos + 8;
    if (c + recLen > buf.byteLength) break;
    var type = dv.getInt32(c, true); c += 4;
    var geometry = null;
    if (type === 0) { /* null record */ }
    else if (type === 1 || type === 11 || type === 21) {
      geometry = { type: "Point", coordinates: [dv.getFloat64(c, true), dv.getFloat64(c + 8, true)] };
    }
    else if (type === 8) {
      var n8 = dv.getInt32(c + 32, true); c += 36;
      var mp = [];
      for (var m8 = 0; m8 < n8; m8++) { mp.push([dv.getFloat64(c, true), dv.getFloat64(c + 8, true)]); c += 16; }
      geometry = { type: "MultiPoint", coordinates: mp };
    }
    else if (type === 3 || type === 5 || type === 13 || type === 15 || type === 23 || type === 25) {
      var numParts = dv.getInt32(c + 32, true);
      var numPoints = dv.getInt32(c + 36, true);
      var rl = ringOrLine(c + 40, numParts, numPoints);
      var segs = rl.parts.map(function(start, si){
        var end = si + 1 < rl.parts.length ? rl.parts[si + 1] : numPoints;
        return rl.pts.slice(start, end);
      });
      if (type === 3 || type === 13 || type === 23) {
        geometry = segs.length === 1 ? { type: "LineString", coordinates: segs[0] } : { type: "MultiLineString", coordinates: segs };
      } else {
        geometry = { type: "Polygon", coordinates: segs };
      }
    }
    else { pos += 8 + recLen; continue; }
    if (geometry) feats.push({ type: "Feature", geometry: geometry, properties: { record: feats.length + 1 } });
    pos += 8 + recLen;
  }
  if (!feats.length) throw new Error("No shapes found in that shapefile (or an unsupported shape type).");
  return JSON.stringify({ type: "FeatureCollection", features: feats }, null, 2) + "\n";
}

// ---------- pdb (PalmDOC) -> txt ----------
function pdbToTxt(buf){
  var b = new Uint8Array(buf);
  var dv = new DataView(buf);
  if (b.length < 78) throw new Error("Not a PDB file.");
  var numRecs = dv.getUint16(76, false);
  if (numRecs < 1) throw new Error("Not a PDB file.");
  var recOff = [];
  for (var i = 0; i < numRecs; i++) recOff.push(dv.getUint32(78 + i * 8, false));
  var r0 = recOff[0];
  var compression = dv.getUint16(r0, false);
  if (compression !== 1 && compression !== 2) throw new Error("That PDB uses an unsupported compression (only plain and PalmDOC text are readable).");
  var textLen = dv.getUint32(r0 + 4, false);
  var recCount = dv.getUint16(r0 + 8, false);
  var parts = [];
  var last = Math.min(1 + recCount, numRecs);
  for (var r = 1; r < last; r++) {
    var data = b.slice(recOff[r], r + 1 < numRecs ? recOff[r + 1] : b.length);
    parts.push(compression === 2 ? palmdocDecompress(data) : data);
  }
  var total = parts.reduce(function(a, p){ return a + p.length; }, 0);
  var all = new Uint8Array(total), o = 0;
  parts.forEach(function(p){ all.set(p, o); o += p.length; });
  if (textLen && textLen < all.length) all = all.slice(0, textLen);
  var text = new TextDecoder("windows-1252").decode(all);
  text = htmlToTxt(text.replace(/<mbp:pagebreak[^>]*>/gi, "\n\n"));
  if (!text.trim()) throw new Error("No readable text in that PDB file.");
  return text.trim() + "\n";
}

// ---------- hdr (Radiance RGBE) decode -> {width,height,data} ----------
function rgbeToRgba(r, g, b2, e, out, o){
  if (e === 0) { out[o] = out[o + 1] = out[o + 2] = 0; out[o + 3] = 255; return; }
  var f = Math.pow(2, e - 136);
  out[o]     = Math.min(255, Math.round(Math.pow(Math.min(1, r * f / 255 * 4), 1 / 2.2) * 255));
  out[o + 1] = Math.min(255, Math.round(Math.pow(Math.min(1, g * f / 255 * 4), 1 / 2.2) * 255));
  out[o + 2] = Math.min(255, Math.round(Math.pow(Math.min(1, b2 * f / 255 * 4), 1 / 2.2) * 255));
  out[o + 3] = 255;
}
function decodeHdr(buf){
  var b = new Uint8Array(buf);
  var pos = 0;
  function line(){
    var s = "";
    while (pos < b.length && b[pos] !== 10) s += String.fromCharCode(b[pos++]);
    pos++;
    return s;
  }
  var magic = line();
  if (magic !== "#?RADIANCE" && magic !== "#?RGBE") throw new Error("Not a Radiance HDR file.");
  var l = line();
  while (l !== "" && pos < b.length) l = line();
  var dim = line();
  var dm = /^-Y (\d+) \+X (\d+)/.exec(dim);
  if (!dm) throw new Error("Unsupported HDR orientation (only -Y +X scans).");
  var h = +dm[1], w = +dm[2];
  if (w * h > 67108864) throw new Error("That HDR image is too large.");
  var data = new Uint8ClampedArray(w * h * 4);
  var flat = w < 8 || w > 0x7fff;
  for (var y = 0; y < h; y++) {
    if (flat) {
      for (var x = 0; x < w; x++) {
        rgbeToRgba(b[pos], b[pos + 1], b[pos + 2], b[pos + 3], data, (y * w + x) * 4);
        pos += 4;
      }
    } else {
      if (b[pos] !== 2 || b[pos + 1] !== 2 || (b[pos + 2] & 0x80)) { // old-style flat scanline
        for (var x2 = 0; x2 < w; x2++) {
          rgbeToRgba(b[pos], b[pos + 1], b[pos + 2], b[pos + 3], data, (y * w + x2) * 4);
          pos += 4;
        }
        continue;
      }
      var sw = (b[pos + 2] << 8) | b[pos + 3];
      if (sw !== w) throw new Error("Corrupt HDR scanline.");
      pos += 4;
      var chans = [new Uint8Array(w), new Uint8Array(w), new Uint8Array(w), new Uint8Array(w)];
      for (var c = 0; c < 4; c++) {
        var x3 = 0;
        while (x3 < w) {
          var count = b[pos++];
          if (count > 128) {
            count -= 128;
            var v = b[pos++];
            for (var k = 0; k < count; k++) chans[c][x3++] = v;
          } else {
            for (var k2 = 0; k2 < count; k2++) chans[c][x3++] = b[pos++];
          }
        }
      }
      for (var x4 = 0; x4 < w; x4++) rgbeToRgba(chans[0][x4], chans[1][x4], chans[2][x4], chans[3][x4], data, (y * w + x4) * 4);
    }
  }
  return { width: w, height: h, data: data };
}

// ---------- dds decode -> {width,height,data} ----------
function ddsColor565(c){
  return [(c >> 11 & 31) * 255 / 31, (c >> 5 & 63) * 255 / 63, (c & 31) * 255 / 31];
}
function decodeDds(buf){
  var b = new Uint8Array(buf);
  var dv = new DataView(buf);
  if (b.length < 128 || b[0] !== 0x44 || b[1] !== 0x44 || b[2] !== 0x53 || b[3] !== 0x20) throw new Error("Not a DDS file.");
  var h = dv.getUint32(12, true), w = dv.getUint32(16, true);
  if (w * h > 67108864) throw new Error("That DDS image is too large.");
  var fourCC = String.fromCharCode(b[84], b[85], b[86], b[87]);
  var bitCount = dv.getUint32(88, true);
  var data = new Uint8ClampedArray(w * h * 4);
  var pos = 128;
  function dxtColorBlock(blockPos, x0, y0, alphaMode){
    var c0 = dv.getUint16(blockPos, true), c1 = dv.getUint16(blockPos + 2, true);
    var cols = [ddsColor565(c0), ddsColor565(c1)];
    if (c0 > c1 || alphaMode === "dxt5") {
      cols.push([(cols[0][0] * 2 + cols[1][0]) / 3, (cols[0][1] * 2 + cols[1][1]) / 3, (cols[0][2] * 2 + cols[1][2]) / 3]);
      cols.push([(cols[0][0] + cols[1][0] * 2) / 3, (cols[0][1] + cols[1][1] * 2) / 3, (cols[0][2] + cols[1][2] * 2) / 3]);
    } else {
      cols.push([(cols[0][0] + cols[1][0]) / 2, (cols[0][1] + cols[1][1]) / 2, (cols[0][2] + cols[1][2]) / 2]);
      cols.push([0, 0, 0]);
    }
    var bits = dv.getUint32(blockPos + 4, true);
    for (var py = 0; py < 4; py++) {
      for (var px = 0; px < 4; px++) {
        var idx = (bits >> ((py * 4 + px) * 2)) & 3;
        var X = x0 + px, Y = y0 + py;
        if (X >= w || Y >= h) continue;
        var o = (Y * w + X) * 4;
        data[o] = cols[idx][0]; data[o + 1] = cols[idx][1]; data[o + 2] = cols[idx][2];
        if (alphaMode === "dxt1") data[o + 3] = (idx === 3 && c0 <= c1) ? 0 : 255;
      }
    }
  }
  if (fourCC === "DXT1") {
    for (var by = 0; by < Math.ceil(h / 4); by++) for (var bx = 0; bx < Math.ceil(w / 4); bx++) { dxtColorBlock(pos, bx * 4, by * 4, "dxt1"); pos += 8; }
  } else if (fourCC === "DXT5") {
    for (var by2 = 0; by2 < Math.ceil(h / 4); by2++) for (var bx2 = 0; bx2 < Math.ceil(w / 4); bx2++) {
      var a0 = b[pos], a1 = b[pos + 1];
      var alphas = [a0, a1];
      if (a0 > a1) { for (var ai = 1; ai <= 6; ai++) alphas.push(((7 - ai) * a0 + ai * a1) / 7); }
      else { for (var ai2 = 1; ai2 <= 4; ai2++) alphas.push(((5 - ai2) * a0 + ai2 * a1) / 5); alphas.push(0); alphas.push(255); }
      var aBits = 0;
      for (var ab = 2; ab < 8; ab++) aBits += b[pos + ab] * Math.pow(2, (ab - 2) * 8);
      for (var ay = 0; ay < 4; ay++) for (var ax = 0; ax < 4; ax++) {
        var ai3 = Math.floor(aBits / Math.pow(2, (ay * 4 + ax) * 3)) % 8;
        var AX = bx2 * 4 + ax, AY = by2 * 4 + ay;
        if (AX < w && AY < h) data[(AY * w + AX) * 4 + 3] = alphas[ai3];
      }
      dxtColorBlock(pos + 8, bx2 * 4, by2 * 4, "dxt5");
      pos += 16;
    }
    // fill any untouched alpha (should not happen)
    for (var f = 3; f < data.length; f += 4) if (data[f] === 0) data[f] = 255;
  } else if (fourCC === "\0\0\0\0" && bitCount === 32) {
    var rm = dv.getUint32(92, true), gm = dv.getUint32(96, true), bm = dv.getUint32(100, true), am = dv.getUint32(104, true);
    function ext(px, mask){
      if (!mask) return 255;
      var shift = 0; while (((mask >>> shift) & 1) === 0 && shift < 32) shift++;
      var bits = 0; var t = mask >>> shift; while (t & 1) { bits++; t >>>= 1; }
      var v = (px & mask) >>> shift;
      return Math.round(v * 255 / ((1 << bits) - 1));
    }
    for (var i = 0; i < w * h; i++) {
      var px = dv.getUint32(pos, true); pos += 4;
      data[i * 4] = ext(px, rm); data[i * 4 + 1] = ext(px, gm); data[i * 4 + 2] = ext(px, bm); data[i * 4 + 3] = am ? ext(px, am) : 255;
    }
  } else {
    throw new Error("Unsupported DDS encoding (" + (fourCC.trim() || bitCount + "-bit") + "). Supports DXT1, DXT5 and 32-bit uncompressed.");
  }
  return { width: w, height: h, data: data };
}

// ---------- exr (scanline, none/zip) decode -> {width,height,data} ----------
function halfToFloat(h){
  var s = (h & 0x8000) ? -1 : 1, e = (h >> 10) & 31, m = h & 1023;
  if (e === 0) return s * m * Math.pow(2, -24);
  if (e === 31) return m ? NaN : s * Infinity;
  return s * (1 + m / 1024) * Math.pow(2, e - 15);
}
function decodeExr(buf){
  var b = new Uint8Array(buf);
  var dv = new DataView(buf);
  if (b.length < 12 || dv.getUint32(0, true) !== 0x762f3101) throw new Error("Not an EXR file.");
  var pos = 8;
  function readCstr(){ var s = ""; while (b[pos]) s += String.fromCharCode(b[pos++]); pos++; return s; }
  var channels = null, compression = -1, dw = null;
  while (b[pos]) {
    var name = readCstr();
    var type = readCstr();
    var size = dv.getUint32(pos, true); pos += 4;
    if (name === "channels" && type === "chlist") {
      channels = [];
      var end = pos + size;
      while (pos < end && b[pos]) {
        var cn = readCstr();
        var ptype = dv.getUint32(pos, true);
        var xs = dv.getUint32(pos + 8, true), ys = dv.getUint32(pos + 12, true);
        pos += 16;
        if (xs !== 1 || ys !== 1) throw new Error("Subsampled EXR channels are not supported.");
        channels.push({ name: cn, ptype: ptype });
      }
      pos = end;
    } else if (name === "compression") { compression = b[pos]; pos += size; }
    else if (name === "dataWindow") {
      var x0 = dv.getInt32(pos, true), y0 = dv.getInt32(pos + 4, true), x1 = dv.getInt32(pos + 8, true), y1 = dv.getInt32(pos + 12, true);
      dw = { w: x1 - x0 + 1, h: y1 - y0 + 1, y0: y0 };
      pos += size;
    } else pos += size;
  }
  pos++;
  if (!channels || !dw || compression < 0) throw new Error("Incomplete EXR header.");
  if (compression !== 0 && compression !== 3) throw new Error("Unsupported EXR compression (only none and zip).");
  var linesPer = compression === 3 ? 16 : 1;
  var numChunks = Math.ceil(dw.h / linesPer);
  var offsets = [];
  for (var i = 0; i < numChunks; i++) { offsets.push(dv.getUint32(pos, true)); pos += 8; }
  var floats = {};
  channels.forEach(function(c){ floats[c.name] = new Float32Array(dw.w * dw.h).fill(0); });
  function unzip(data){
    return loadLib("gzip", SRC_PAKO, function(){ return !!window.pako; }).then(function(){
      var raw = window.pako.inflate(data);
      // undo predictor, then undo the even/odd reorder
      for (var i = 1; i < raw.length; i++) raw[i] = (raw[i] + raw[i - 1] - 128) & 255;
      var n = raw.length, out = new Uint8Array(n);
      for (var j = 0; j < n; j++) out[j] = (j % 2 === 0) ? raw[j / 2] : raw[Math.floor((n + 1) / 2) + (j - 1) / 2];
      return out;
    });
  }
  var chunks = [];
  var pending = Promise.resolve();
  for (var ci = 0; ci < numChunks; ci++) (function(ci){
    var cp = offsets[ci];
    var y = dv.getInt32(cp, true);
    var dsize = dv.getUint32(cp + 4, true);
    var data = b.slice(cp + 8, cp + 8 + dsize);
    if (compression === 3) {
      pending = pending.then(function(){ return unzip(data); }).then(function(out){ chunks[ci] = { y: y, data: out }; });
    } else chunks[ci] = { y: y, data: data };
  })(ci);
  return pending.then(function(){
    chunks.forEach(function(chunk){
      var cdv = new DataView(chunk.data.buffer, chunk.data.byteOffset, chunk.data.byteLength);
      var p = 0;
      var lines = Math.min(linesPer, dw.y0 + dw.h - chunk.y);
      for (var line = 0; line < lines; line++) {
        var yy = chunk.y - dw.y0 + line;
        channels.forEach(function(c){
          var arr = floats[c.name];
          for (var x = 0; x < dw.w; x++) {
            var v;
            if (c.ptype === 0) { v = cdv.getUint32(p, true); p += 4; }
            else if (c.ptype === 1) { v = halfToFloat(cdv.getUint16(p, true)); p += 2; }
            else { v = cdv.getFloat32(p, true); p += 4; }
            arr[yy * dw.w + x] = v;
          }
        });
      }
    });
    var data = new Uint8ClampedArray(dw.w * dw.h * 4);
    var R = floats.R || floats.Y, G = floats.G || floats.Y, B = floats.B || floats.Y, A = floats.A;
    if (!R || !G || !B) throw new Error("EXR has no R/G/B channels.");
    for (var px = 0; px < dw.w * dw.h; px++) {
      data[px * 4]     = Math.min(255, Math.round(Math.pow(Math.min(1, Math.max(0, R[px])), 1 / 2.2) * 255));
      data[px * 4 + 1] = Math.min(255, Math.round(Math.pow(Math.min(1, Math.max(0, G[px])), 1 / 2.2) * 255));
      data[px * 4 + 2] = Math.min(255, Math.round(Math.pow(Math.min(1, Math.max(0, B[px])), 1 / 2.2) * 255));
      data[px * 4 + 3] = A ? Math.min(255, Math.max(0, Math.round(A[px] * 255))) : 255;
    }
    return { width: dw.w, height: dw.h, data: data };
  });
}
function rgbaToCanvas(rgba){
  var canvas = document.createElement("canvas");
  canvas.width = rgba.width; canvas.height = rgba.height;
  var ctx = canvas.getContext("2d");
  ctx.putImageData(new ImageData(rgba.data, rgba.width, rgba.height), 0, 0);
  return canvas;
}

// ---------- image -> pdf ----------
function canvasToPdfBlob(canvas){
  return canvasToBlob(canvas, "image/jpeg", 0.92).then(function(blob){
    return blob.arrayBuffer();
  }).then(function(ab){
    return jpegToPdfBlob(new Uint8Array(ab), canvas.width, canvas.height);
  });
}
function jpegToPdfBlob(jpeg, w, h){
  var enc = new TextEncoder();
  var parts = [], offsets = [], pos = 0;
  function add(s){ var u = typeof s === "string" ? enc.encode(s) : s; parts.push(u); pos += u.length; }
  function pad(n){ var s = String(n); while (s.length < 10) s = "0" + s; return s; }
  add("%PDF-1.4\n");
  offsets[1] = pos; add("1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n");
  offsets[2] = pos; add("2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n");
  offsets[3] = pos; add("3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 " + w + " " + h + "] /Resources << /XObject << /Im0 4 0 R >> /ProcSet [/PDF /ImageC] >> /Contents 5 0 R >>\nendobj\n");
  offsets[4] = pos;
  add("4 0 obj\n<< /Type /XObject /Subtype /Image /Width " + w + " /Height " + h + " /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length " + jpeg.length + " >>\nstream\n");
  add(jpeg);
  add("\nendstream\nendobj\n");
  var content = "q\n" + w + " 0 0 " + h + " 0 0 cm\n/Im0 Do\nQ\n";
  offsets[5] = pos;
  add("5 0 obj\n<< /Length " + content.length + " >>\nstream\n" + content + "endstream\nendobj\n");
  var xref = pos;
  add("xref\n0 6\n0000000000 65535 f \n");
  for (var n = 1; n <= 5; n++) add(pad(offsets[n]) + " 00000 n \n");
  add("trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n" + xref + "\n%%EOF\n");
  return new Blob(parts, { type: "application/pdf" });
}

// ---------- pdf -> png/jpeg (page renders) ----------
function pdfToImages(file, target, onStatus, illustrator){
  if (onStatus) onStatus("Loading the PDF library...");
  return loadLib("PDF", SRC_PDFJS, function(){ return !!window.pdfjsLib; }).then(function(){
    window.pdfjsLib.GlobalWorkerOptions.workerSrc = SRC_PDFJS_WORKER;
    return file.arrayBuffer();
  }).then(function(ab){
    if (onStatus) onStatus("Rendering pages...");
    return window.pdfjsLib.getDocument({ data: ab, isEvalSupported: false, enableXfa: false }).promise;
  }).then(function(pdf){
    var n = Math.min(pdf.numPages, 20);
    var out = [];
    var chain = illustrator ? pdf.getPage(1).then(function(page){return page.getTextContent();}).then(function(content){
      var warning = content.items.map(function(i){return i.str||"";}).join(" ").replace(/\s+/g," ");
      if (/(saved without PDF Content|Create PDF Compatible File)/i.test(warning))throw new Error("Resave this Illustrator file with Create PDF Compatible File enabled.");
    }) : Promise.resolve();
    for (var p = 1; p <= n; p++) (function(p){
      chain = chain.then(function(){ return pdf.getPage(p); }).then(function(page){
        var vp = page.getViewport({ scale: 2 });
        if (illustrator && (vp.width*vp.height>16000000 || vp.width>10000 || vp.height>10000)) throw new Error("The Illustrator artboard exceeds the 16-megapixel preview limit.");
        var canvas = document.createElement("canvas");
        canvas.width = Math.ceil(vp.width); canvas.height = Math.ceil(vp.height);
        return page.render({ canvasContext: canvas.getContext("2d"), viewport: vp }).promise.then(function(){
          return canvasToBlob(canvas, target === "png" ? "image/png" : "image/jpeg", 0.92);
        }).then(function(b){
          out.push({ name: "page-" + p + (target === "png" ? ".png" : ".jpg"), blob: b });
        });
      });
    })(p);
    return chain.then(function(){ return { multi: out, kind: "convert" }; });
  });
}

// ---------- batch 9: zst, parquet, woff2, har/opml, latm/weba, epub output, docx->html, sub->txt, yaml<->toml, xml->yaml, jsonl->csv, glb output ----------

(function(){
  ARCHIVE_PAIRS.zst = ["extract"];
  ["br","sz","lzo","lz"].forEach(function(e){ ARCHIVE_PAIRS[e] = ["extract"]; });
  DATA_PAIRS.har = ["json"]; DATA_PAIRS.opml = ["json"]; DATA_PAIRS.parquet = ["csv","json"];
  AUDIO_FF_IN.push("latm","weba");
  DOC_PAIRS.txt.push("epub"); DOC_PAIRS.md.push("epub"); DOC_PAIRS.markdown.push("epub");
  DATA_PAIRS.jsonl.push("csv","tsv"); DATA_PAIRS.ndjson.push("csv","tsv");
  DATA_PAIRS.yaml.push("toml"); DATA_PAIRS.yml.push("toml"); DATA_PAIRS.toml.push("yaml");
  DATA_PAIRS.xml.push("yaml");
  ["srt","vtt","ass","ssa","lrc","sbv","sub"].forEach(function(e){ SUB_PAIRS[e].push("txt"); });
  OFFICE_PAIRS.docx.push("html");
  OFFICE_PAIRS.epub.push("pdf");
  ["mobi","azw3","azw","prc"].forEach(function(e){ EBOOK2_PAIRS[e].push("pdf"); });
  Object.keys(MODEL).forEach(function(k){ if(!["amf","vox","step","iges","brep"].includes(k)) MODEL[k].push("glb"); });
})();

// ---------- zst -> extract (fzstd, ESM) ----------
var SRC_FZSTD = "https://cdn.jsdelivr.net/npm/fzstd@0.1.1/+esm";
function extractZst(file){
  if (!_libCache.fzstd) _libCache.fzstd = import(SRC_FZSTD).catch(function(){
    delete _libCache.fzstd;
    throw new Error("Could not load the zstd library. Check your connection and try again.");
  });
  return _libCache.fzstd.then(function(m){ return file.arrayBuffer().then(function(ab){ return m.decompress(new Uint8Array(ab)); }); }).then(function(out){
    return { multi: [{ name: file.name.replace(/\.zst$/i, "") || "file", blob: new Blob([out]) }], kind: "extract" };
  });
}

// ---------- parquet -> csv/json (hyparquet, ESM) ----------
var SRC_HYPARQUET = "https://cdn.jsdelivr.net/npm/hyparquet@1.35.1/+esm";
var SRC_HYPARQUET_C = "https://cdn.jsdelivr.net/npm/hyparquet-compressors@1.1.5/+esm";
function parquetToOut(file, target){
  if (file.size > 64*1024*1024) return Promise.reject(new Error("Parquet files are limited to 64 MB."));
  if (!_libCache.parquet) _libCache.parquet = Promise.all([import(SRC_HYPARQUET), import(SRC_HYPARQUET_C)]).catch(function(){
    delete _libCache.parquet;
    throw new Error("Could not load the parquet library. Check your connection and try again.");
  });
  return _libCache.parquet.then(function(libs){
    return file.arrayBuffer().then(function(ab){
      var rows = [];
      return libs[0].parquetRead({ file: ab, compressors: libs[1].compressors, rowFormat: "object", onComplete: function(data){ rows.push.apply(rows, data); } }).then(function(){ return rows; });
    });
  }).then(function(rows){
    if (!rows || !rows.length) throw new Error("No rows found in that parquet file.");
    if (target === "json") return new Blob([JSON.stringify(rows, null, 2) + "\n"], { type: "application/json" });
    var cols = [];
    rows.forEach(function(r){ Object.keys(r).forEach(function(k){ if (cols.indexOf(k) < 0) cols.push(k); }); });
    var d = target === "tsv" ? "\t" : ",";
    var lines = [cols.join(d)];
    rows.forEach(function(r){
      lines.push(cols.map(function(c){
        var v = r[c] === undefined || r[c] === null ? "" : String(r[c]);
        return d === "," ? csvEsc(v) : v;
      }).join(d));
    });
    return new Blob([lines.join("\r\n") + "\r\n"], { type: target === "tsv" ? "text/tab-separated-values" : "text/csv" });
  });
}


// ---------- har / opml -> json ----------
function harToJson(text){
  var har = JSON.parse(text);
  if (!har || !har.log) throw new Error("Not a HAR file (no log object).");
  return new Blob([JSON.stringify(har, null, 2) + "\n"], { type: "application/json" });
}

// ---------- txt/md -> epub ----------
function textToEpub(text, base, isMd){
  return loadLib("ZIP", SRC_JSZIP, function(){ return !!window.JSZip; }).then(function(){
    var esc = function(s){ return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;"); };
    var body = isMd
      ? mdToHtml(text)
      : text.split(/\n{2,}/).map(function(p){ return "<p>" + esc(p.trim()).replace(/\n/g, "<br/>") + "</p>"; }).join("\n");
    var title = esc(base);
    var uid = "urn:uuid:" + Date.now().toString(16) + "-" + Math.floor(Math.random() * 1e9).toString(16);
    var xhtml = '<?xml version="1.0" encoding="utf-8"?>\n<!DOCTYPE html>\n<html xmlns="http://www.w3.org/1999/xhtml"><head><title>' + title + '</title><meta charset="utf-8"/></head><body>\n' + body + '\n</body></html>\n';
    var opf = '<?xml version="1.0" encoding="utf-8"?>\n<package xmlns="http://www.idpf.org/2007/opf" unique-identifier="bid" version="2.0"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>' + title + '</dc:title><dc:identifier id="bid">' + uid + '</dc:identifier><dc:language>en</dc:language></metadata><manifest><item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml"/><item id="page" href="page.xhtml" media-type="application/xhtml+xml"/></manifest><spine toc="ncx"><itemref idref="page"/></spine></package>\n';
    var ncx = '<?xml version="1.0" encoding="utf-8"?>\n<ncx xmlns="http://www.daisy.org/z3986/2005/ncx/" version="2005-1"><head><meta name="dtb:uid" content="' + uid + '"/></head><docTitle><text>' + title + '</text></docTitle><navMap><navPoint id="n1" playOrder="1"><navLabel><text>' + title + '</text></navLabel><content src="page.xhtml"/></navPoint></navMap></ncx>\n';
    var container = '<?xml version="1.0" encoding="utf-8"?>\n<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>\n';
    var zip = new window.JSZip();
    zip.file("mimetype", "application/epub+zip", { compression: "STORE" });
    zip.file("META-INF/container.xml", container);
    zip.file("OEBPS/content.opf", opf);
    zip.file("OEBPS/toc.ncx", ncx);
    zip.file("OEBPS/page.xhtml", xhtml);
    return zip.generateAsync({ type: "blob", mimeType: "application/epub+zip" });
  });
}

// ---------- subtitles -> plain text ----------
function subToPlain(ext, text){
  var t = text.replace(/\r\n?/g, "\n");
  var out = [];
  if (ext === "ass" || ext === "ssa") {
    t.split("\n").forEach(function(line){
      if (!/^\s*Dialogue:/i.test(line)) return;
      var parts = line.split(",");
      out.push(parts.slice(9).join(",").replace(/\{[^}]*\}/g, "").replace(/\\N/gi, " ").trim());
    });
  } else if (ext === "lrc") {
    lrcToCues(t).forEach(function(c){ out.push(c.body); });
  } else if (ext === "sbv") {
    sbvToCues(t).forEach(function(c){ out.push(c.body); });
  } else if (ext === "sub") {
    microdvdToCues(t).forEach(function(c){ out.push(c.body.replace(/\|/g, " ")); });
  } else { // srt / vtt
    t.split("\n").forEach(function(line){
      var s = line.trim();
      if (!s || /^\d+$/.test(s) || s.indexOf("-->") >= 0 || /^WEBVTT/.test(s) || /^NOTE/.test(s) || /^(Kind|Language):/.test(s)) return;
      s = s.replace(/<[^>]+>/g, "").trim();
      if (s) out.push(s);
    });
  }
  out = out.filter(Boolean);
  if (!out.length) throw new Error("No subtitle text found.");
  return out.join("\n") + "\n";
}

// ---------- jsonl -> csv/tsv ----------
function jsonlToTable(text, target){
  var rows = [];
  text.replace(/\r\n?/g, "\n").split("\n").forEach(function(line){
    var s = line.trim();
    if (!s) return;
    var o = JSON.parse(s);
    if (o === null || typeof o !== "object" || Array.isArray(o)) throw new Error("Each JSONL line must be an object.");
    rows.push(o);
  });
  if (!rows.length) throw new Error("Empty JSONL file.");
  var cols = [];
  rows.forEach(function(r){ Object.keys(r).forEach(function(k){ if (cols.indexOf(k) < 0) cols.push(k); }); });
  var d = target === "tsv" ? "\t" : ",";
  var lines = [cols.join(d)];
  rows.forEach(function(r){
    lines.push(cols.map(function(c){
      var v = r[c] === undefined || r[c] === null ? "" : String(r[c]);
      return d === "," ? csvEsc(v) : v;
    }).join(d));
  });
  return new Blob([lines.join("\r\n") + "\r\n"], { type: target === "tsv" ? "text/tab-separated-values" : "text/csv" });
}

// ---------- yaml <-> toml, xml -> yaml ----------
function yamlToTomlOut(text){
  return loadLib("YAML", SRC_JSYAML, function(){ return !!window.jsyaml; }).then(function(){
    if (!_libCache.toml) _libCache.toml = import(SRC_TOML);
    return _libCache.toml;
  }).then(function(lib){
    return new Blob([lib.stringify(window.jsyaml.load(text))], { type: "text/plain" });
  });
}
function tomlToYamlOut(text){
  if (!_libCache.toml) _libCache.toml = import(SRC_TOML);
  return _libCache.toml.then(function(lib){
    return loadLib("YAML", SRC_JSYAML, function(){ return !!window.jsyaml; }).then(function(){
      return new Blob([window.jsyaml.dump(lib.parse(text))], { type: "text/yaml" });
    });
  });
}
function xmlToYamlOut(text){
  return loadLib("YAML", SRC_JSYAML, function(){ return !!window.jsyaml; }).then(function(){
    return new Blob([window.jsyaml.dump(JSON.parse(xmlToJson(text)))], { type: "text/yaml" });
  });
}

// ---------- mesh -> glb ----------
Mesh.writeGLB = function(m){
  var pos = m.pos;
  var n = pos.length / 3;
  var min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (var i = 0; i < n; i++) {
    for (var a = 0; a < 3; a++) {
      var v = pos[i * 3 + a];
      if (v < min[a]) min[a] = v;
      if (v > max[a]) max[a] = v;
    }
  }
  var binLen = pos.length * 4;
  var binPad = (4 - (binLen % 4)) % 4;
  var json = JSON.stringify({
    asset: { version: "2.0", generator: "convert" },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0 }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 }, mode: 4 }] }],
    buffers: [{ byteLength: binLen + binPad }],
    bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: binLen }],
    accessors: [{ bufferView: 0, componentType: 5126, count: n, type: "VEC3", min: min, max: max }]
  });
  while (json.length % 4) json += " ";
  var enc = new TextEncoder();
  var jsonBytes = enc.encode(json);
  var total = 12 + 8 + jsonBytes.length + 8 + binLen + binPad;
  var out = new ArrayBuffer(total);
  var dv = new DataView(out);
  var u = new Uint8Array(out);
  dv.setUint32(0, 0x46546C67, true); // glTF
  dv.setUint32(4, 2, true);
  dv.setUint32(8, total, true);
  dv.setUint32(12, jsonBytes.length, true);
  dv.setUint32(16, 0x4E4F534A, true); // JSON
  u.set(jsonBytes, 20);
  var binOff = 20 + jsonBytes.length;
  dv.setUint32(binOff, binLen + binPad, true);
  dv.setUint32(binOff + 4, 0x004E4942, true); // BIN
  u.set(new Uint8Array(pos.buffer, pos.byteOffset, binLen), binOff + 8);
  return out;
};

// ---------- batch 10: m2a/mpga in, geo chains (kml<->gpx, geojson->wkt/topojson), office->pdf, pdf/ebooks->epub, srt/vtt->ass, json->bson/msgpack, avif out ----------

(function(){
  AUDIO_FF_IN.push("m2a","mpga");
  AUDIO_FF_IN.push("at3");
  VIDEO_FF_IN.push("pva","bfi");
  AUDIO_FF_IN.push("adp","sol");
  VIDEO_FF_IN.push("cpk","mtv","vb","rpl","seq","c93","tmv","jv","rl2","mvi","znm","pmp","moflex");
  FFV110.push("avc","jvt","dnxhr","rcv","dfa");
  // headerless telephone and game audio, plus two more raw video streams
  AUDIO_FF_IN.push("al","alaw","ul","ulaw","sln","dfpwm","g723");
  FFA113.push("al","alaw","ul","ulaw","sln","dfpwm","g723");
  FFV110.push("h261","265");
  // Bluetooth codec streams and raw G.726 telephone audio
  AUDIO_FF_IN.push("g726","sbc","msbc","aptx","aptxhd");
  FFA113.push("g726","sbc","msbc","aptx","aptxhd");
  VIDEO_FF_IN.push("san");
  AUDIO_FF_IN.push("tun");
  IMAGE_IN.push("hif");
  GEO_PAIRS.geojson.push("wkt","topojson");
  GEO_PAIRS.kml.push("gpx");
  GEO_PAIRS.gpx.push("kml");
  ["odt","odp","pptx"].forEach(function(e){ OFFICE_PAIRS[e].push("pdf"); });
  DOC_PAIRS.pdf.push("epub");
  ["mobi","azw3","azw","prc"].forEach(function(e){ EBOOK2_PAIRS[e].push("epub"); });
  SUB_PAIRS.srt.push("ass"); SUB_PAIRS.vtt.push("ass");
  DATA_PAIRS.json.push("bson","msgpack");
})();

// ---------- srt/vtt -> ass ----------
function srtToAss(text){
  var cues = [];
  subBlocks(text).forEach(function(block){
    var lines = block.split("\n");
    if (/^\d+$/.test(lines[0] || "")) lines.shift();
    var m = /^\s*(\d+):(\d{2}):(\d{2})[,.](\d{1,3})\s*-->\s*(\d+):(\d{2}):(\d{2})[,.](\d{1,3})/.exec(lines[0] || "");
    if (!m) return;
    var start = (+m[1]) * 3600 + (+m[2]) * 60 + (+m[3]) + (+m[4].padEnd(3, "0")) / 1000;
    var end = (+m[5]) * 3600 + (+m[6]) * 60 + (+m[7]) + (+m[8].padEnd(3, "0")) / 1000;
    var body = lines.slice(1).join("\\N").replace(/<[^>]+>/g, "");
    if (body.trim()) cues.push({ start: start, end: end, body: body });
  });
  if (!cues.length) throw new Error("No cues found in that subtitle file.");
  function at(sec){
    var cs = Math.round((sec % 1) * 100);
    var s = Math.floor(sec) % 60, m2 = Math.floor(sec / 60) % 60, h = Math.floor(sec / 3600);
    return h + ":" + String(m2).padStart(2, "0") + ":" + String(s).padStart(2, "0") + "." + String(cs).padStart(2, "0");
  }
  var head = "[Script Info]\r\nScriptType: v4.00+\r\nPlayResX: 384\r\nPlayResY: 288\r\n\r\n" +
    "[V4+ Styles]\r\nFormat: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding\r\n" +
    "Style: Default,Arial,20,&H00FFFFFF,&H000000FF,&H00000000,&H80000000,0,0,0,0,100,100,0,0,1,2,0,2,10,10,10,1\r\n\r\n" +
    "[Events]\r\nFormat: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text\r\n";
  return head + cues.map(function(c){
    return "Dialogue: 0," + at(c.start) + "," + at(c.end) + ",Default,,0,0,0,," + c.body;
  }).join("\r\n") + "\r\n";
}

// ---------- geojson -> wkt ----------
function geojsonToWkt(gj){
  function pt(c){ return c[0] + " " + c[1]; }
  function line(pts){ return pts.map(pt).join(", "); }
  function geom(g){
    switch (g.type) {
      case "Point": return "POINT (" + pt(g.coordinates) + ")";
      case "MultiPoint": return "MULTIPOINT (" + g.coordinates.map(function(c){ return "(" + pt(c) + ")"; }).join(", ") + ")";
      case "LineString": return "LINESTRING (" + line(g.coordinates) + ")";
      case "MultiLineString": return "MULTILINESTRING (" + g.coordinates.map(function(l){ return "(" + line(l) + ")"; }).join(", ") + ")";
      case "Polygon": return "POLYGON (" + g.coordinates.map(function(r){ return "(" + line(r) + ")"; }).join(", ") + ")";
      case "MultiPolygon": return "MULTIPOLYGON (" + g.coordinates.map(function(p){ return "(" + p.map(function(r){ return "(" + line(r) + ")"; }).join(", ") + ")"; }).join(", ") + ")";
      case "GeometryCollection": return "GEOMETRYCOLLECTION (" + g.geometries.map(geom).join(", ") + ")";
      default: throw new Error("Unsupported geometry type " + g.type + ".");
    }
  }
  if (gj.type === "FeatureCollection") {
    if (!gj.features.length) throw new Error("Empty FeatureCollection.");
    return gj.features.length === 1 ? geom(gj.features[0].geometry) : "GEOMETRYCOLLECTION (" + gj.features.map(function(f){ return geom(f.geometry); }).join(", ") + ")";
  }
  if (gj.type === "Feature") return geom(gj.geometry);
  return geom(gj);
}

// ---------- geojson -> topojson (absolute arcs, no quantization) ----------
function geojsonToTopojson(gj){
  var feats = gj.type === "FeatureCollection" ? gj.features : gj.type === "Feature" ? [gj] : [{ geometry: gj, properties: {} }];
  var arcs = [];
  function arc(pts){ arcs.push(pts); return arcs.length - 1; }
  function geom(g){
    switch (g.type) {
      case "Point": return { type: "Point", coordinates: g.coordinates };
      case "MultiPoint": return { type: "MultiPoint", coordinates: g.coordinates };
      case "LineString": return { type: "LineString", arcs: [arc(g.coordinates)] };
      case "MultiLineString": return { type: "MultiLineString", arcs: g.coordinates.map(function(l){ return [arc(l)]; }) };
      case "Polygon": return { type: "Polygon", arcs: g.coordinates.map(function(r){ return arc(r); }) };
      case "MultiPolygon": return { type: "MultiPolygon", arcs: g.coordinates.map(function(p){ return p.map(function(r){ return arc(r); }); }) };
      case "GeometryCollection": return { type: "GeometryCollection", geometries: g.geometries.map(geom) };
      default: throw new Error("Unsupported geometry type " + g.type + ".");
    }
  }
  var geometries = feats.map(function(f){
    var g = geom(f.geometry);
    if (f.properties && Object.keys(f.properties).length) g.properties = f.properties;
    return g;
  });
  return JSON.stringify({ type: "Topology", arcs: arcs, objects: { collection: { type: "GeometryCollection", geometries: geometries } } }, null, 2) + "\n";
}

// ---------- json -> bson ----------
function bsonEncode(obj){
  if (obj === null || typeof obj !== "object" || Array.isArray(obj)) throw new Error("BSON top level must be an object (not an array or scalar).");
  var te = new TextEncoder();
  function cstr(s){ var u = te.encode(s); var o = new Uint8Array(u.length + 1); o.set(u); return o; }
  function concat(parts){ var n = parts.reduce(function(a, p){ return a + p.length; }, 0); var o = new Uint8Array(n); var p = 0; parts.forEach(function(x){ o.set(x, p); p += x.length; }); return o; }
  function i32(v){ var u = new Uint8Array(4); new DataView(u.buffer).setInt32(0, v, true); return u; }
  function elem(key, val){
    var k = cstr(key);
    if (val === null || val === undefined) return concat([new Uint8Array([0x0A]), k]);
    if (typeof val === "boolean") return concat([new Uint8Array([0x08]), k, new Uint8Array([val ? 1 : 0])]);
    if (typeof val === "number") {
      if (Number.isInteger(val) && Math.abs(val) < 2147483648) return concat([new Uint8Array([0x10]), k, i32(val)]);
      var d = new Uint8Array(8); new DataView(d.buffer).setFloat64(0, val, true);
      return concat([new Uint8Array([0x01]), k, d]);
    }
    if (typeof val === "string") {
      var s = te.encode(val);
      return concat([new Uint8Array([0x02]), k, i32(s.length + 1), s, new Uint8Array([0])]);
    }
    if (Array.isArray(val)) return concat([new Uint8Array([0x04]), k, doc(val.reduce(function(o, v, i){ o[String(i)] = v; return o; }, {}))]);
    if (typeof val === "object") return concat([new Uint8Array([0x03]), k, doc(val)]);
    throw new Error("Cannot BSON-encode a value of type " + typeof val + ".");
  }
  function doc(o){
    var parts = [];
    Object.keys(o).forEach(function(key){ parts.push(elem(key, o[key])); });
    parts.push(new Uint8Array([0]));
    var body = concat(parts);
    return concat([i32(body.length + 4), body]);
  }
  return doc(obj);
}

// ---------- json -> msgpack (msgpack-lite encode) ----------
function jsonToMsgpack(text){
  return loadLib("msgpack", SRC_MSGPACK, function(){ return !!window.msgpack; }).then(function(){
    var bytes = window.msgpack.encode(JSON.parse(text));
    return new Blob([bytes], { type: "application/x-msgpack" });
  });
}

// ---------- batch 11: torrent/nzb/properties in, csv/tsv->xml, json->plist, ini->yaml, kml/gpx->wkt, osm->kml/gpx, epub->html, txt/md->odt ----------

(function(){
  DATA_PAIRS.torrent = ["json"];
  DATA_PAIRS.nzb = ["json"];
  DATA_PAIRS.properties = ["json"];
  DATA_PAIRS.csv.push("xml"); DATA_PAIRS.tsv.push("xml");
  DATA_PAIRS.json.push("plist");
  DATA_PAIRS.ini.push("yaml"); DATA_PAIRS.conf.push("yaml"); DATA_PAIRS.env.push("yaml");
  GEO_PAIRS.kml.push("wkt"); GEO_PAIRS.gpx.push("wkt");
  GEO_PAIRS.osm.push("kml","gpx");
  OFFICE_PAIRS.epub.push("html");
  DOC_PAIRS.txt.push("odt"); DOC_PAIRS.md.push("odt"); DOC_PAIRS.markdown.push("odt");
})();

// ---------- torrent (bencode) -> json ----------
function bencodeToJson(buf){
  var b = new Uint8Array(buf);
  var pos = 0;
  var td = new TextDecoder("utf-8", { fatal: true });
  function bytesToStr(u){
    try { return td.decode(u); }
    catch (e) {
      var s = "";
      for (var i = 0; i < u.length; i++) s += ("0" + u[i].toString(16)).slice(-2);
      return s;
    }
  }
  function parse(){
    if (pos >= b.length) throw new Error("Truncated bencode data.");
    var c = b[pos];
    if (c === 0x69) { // i<n>e
      pos++;
      var end = b.indexOf(0x65, pos);
      if (end < 0) throw new Error("Truncated bencode integer.");
      var n = parseInt(new TextDecoder().decode(b.subarray(pos, end)), 10);
      pos = end + 1;
      return n;
    }
    if (c === 0x6C) { // list
      pos++;
      var l = [];
      while (b[pos] !== 0x65) l.push(parse());
      pos++;
      return l;
    }
    if (c === 0x64) { // dict
      pos++;
      var d = {};
      while (b[pos] !== 0x65) {
        var k = parse();
        d[k] = parse();
      }
      pos++;
      return d;
    }
    if (c >= 0x30 && c <= 0x39) { // byte string
      var colon = b.indexOf(0x3A, pos);
      if (colon < 0) throw new Error("Truncated bencode string.");
      var len = parseInt(new TextDecoder().decode(b.subarray(pos, colon)), 10);
      pos = colon + 1;
      var u = b.subarray(pos, pos + len);
      pos += len;
      return bytesToStr(u);
    }
    throw new Error("Not a bencoded file.");
  }
  var out = parse();
  if (out && typeof out === "object" && out.info && typeof out.info === "object" && typeof out.info.pieces === "string" && /^[0-9a-f]+$/.test(out.info.pieces)) {
    out.info.pieces = out.info.pieces.length / 40 + " piece hashes (" + out.info.pieces.length + " hex chars)";
  }
  return JSON.stringify(out, null, 2) + "\n";
}

// ---------- csv/tsv -> xml ----------
function tableToXml(text, delimiter){
  var rows = parseCSV(text, delimiter);
  if (!rows.length) throw new Error("Empty table.");
  var head = rows[0];
  function tag(n){
    var t = n.trim().replace(/[^A-Za-z0-9_.-]/g, "_");
    if (!/^[A-Za-z_]/.test(t)) t = "c_" + t;
    return t || "col";
  }
  var tags = head.map(tag);
  var esc = function(s){ return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;"); };
  var out = ["<?xml version=\"1.0\" encoding=\"UTF-8\"?>", "<rows>"];
  rows.slice(1).forEach(function(r){
    out.push("  <row>");
    tags.forEach(function(t, i){
      out.push("    <" + t + ">" + esc(r[i] !== undefined ? r[i] : "") + "</" + t + ">");
    });
    out.push("  </row>");
  });
  out.push("</rows>");
  return new Blob([out.join("\n") + "\n"], { type: "text/xml" });
}

// ---------- json -> plist ----------
function jsonToPlist(text){
  var data = JSON.parse(text);
  var esc = function(s){ return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;"); };
  function build(v, ind){
    var p = ind + "\t";
    if (v === null || v === undefined) return ind + "<string></string>";
    if (typeof v === "boolean") return ind + (v ? "<true/>" : "<false/>");
    if (typeof v === "number") return ind + (Number.isInteger(v) ? "<integer>" + v + "</integer>" : "<real>" + v + "</real>");
    if (typeof v === "string") return ind + "<string>" + esc(v) + "</string>";
    if (Array.isArray(v)) {
      if (!v.length) return ind + "<array/>";
      return ind + "<array>\n" + v.map(function(x){ return build(x, p); }).join("\n") + "\n" + ind + "</array>";
    }
    if (typeof v === "object") {
      var keys = Object.keys(v);
      if (!keys.length) return ind + "<dict/>";
      return ind + "<dict>\n" + keys.map(function(k){
        return p + "<key>" + esc(k) + "</key>\n" + build(v[k], p);
      }).join("\n") + "\n" + ind + "</dict>";
    }
    throw new Error("Cannot plist-encode a value of type " + typeof v + ".");
  }
  return new Blob(["<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n<!DOCTYPE plist PUBLIC \"-//Apple//DTD PLIST 1.0//EN\" \"http://www.apple.com/DTDs/PropertyList-1.0.dtd\">\n<plist version=\"1.0\">\n" + build(data, "") + "\n</plist>\n"], { type: "text/xml" });
}

// ---------- ini/conf/env -> yaml ----------
function iniToYamlOut(text){
  return loadLib("YAML", SRC_JSYAML, function(){ return !!window.jsyaml; }).then(function(){
    return new Blob([window.jsyaml.dump(JSON.parse(iniToJson(text)))], { type: "text/yaml" });
  });
}

// ---------- epub -> html ----------
function epubToHtml(file){
  return loadLib("ZIP", SRC_JSZIP, function(){ return !!window.JSZip; }).then(function(){
    return file.arrayBuffer();
  }).then(function(ab){
    return window.JSZip.loadAsync(ab);
  }).then(function(zip){
    var container = zip.file("META-INF/container.xml");
    if (!container) throw new Error("Not an EPUB (container.xml missing).");
    return container.async("text").then(function(c){
      var cdoc = xmlDoc(c);
      var roots = cdoc.getElementsByTagNameNS("*", "rootfile");
      if (!roots.length) throw new Error("Not an EPUB (no rootfile).");
      var opfPath = roots[0].getAttribute("full-path");
      var base = opfPath.replace(/[^/]*$/, "");
      return zip.file(opfPath).async("text").then(function(o){
        var odoc = xmlDoc(o);
        var manifest = {};
        var items = odoc.getElementsByTagNameNS("*", "item");
        for (var i = 0; i < items.length; i++) manifest[items[i].getAttribute("id")] = items[i].getAttribute("href");
        var t = odoc.getElementsByTagNameNS("*", "title");
        var title = t.length ? t[0].textContent.trim() : "EPUB";
        var refs = odoc.getElementsByTagNameNS("*", "itemref");
        var paths = [];
        for (var r = 0; r < refs.length; r++) {
          var href = manifest[refs[r].getAttribute("idref")];
          if (href) paths.push(base + href);
        }
        if (!paths.length) throw new Error("That EPUB has no readable chapters.");
        return Promise.all(paths.map(function(p){
          var f = zip.file(p);
          return f ? f.async("text") : "";
        })).then(function(docs){
          var bodies = docs.map(function(d){
            var m = /<body[^>]*>([\s\S]*?)<\/body>/i.exec(d);
            return m ? m[1] : d.replace(/<[^>]+>/g, " ").trim();
          }).filter(Boolean);
          if (!bodies.length) throw new Error("No HTML content found in that EPUB.");
          var esc = function(s){ return s.replace(/&/g, "&amp;").replace(/</g, "&lt;"); };
          return new Blob(["<!DOCTYPE html>\n<html><head><meta charset=\"utf-8\"><title>" + esc(title) + "</title></head><body>\n" + bodies.join("\n<hr/>\n") + "\n</body></html>"], { type: "text/html" });
        });
      });
    });
  });
}

// ---------- txt/md -> odt ----------
function textToOdt(text, base, isMd){
  return loadLib("ZIP", SRC_JSZIP, function(){ return !!window.JSZip; }).then(function(){
    var plain = isMd ? mdToTxt(text) : text;
    var esc = function(s){ return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;"); };
    var paras = plain.split("\n").map(function(line){
      return line.trim() ? "<text:p text:style-name=\"Standard\">" + esc(line) + "</text:p>" : "<text:p text:style-name=\"Standard\"/>";
    }).join("\n");
    var title = esc(base);
    var content = '<?xml version="1.0" encoding="UTF-8"?>\n<office:document-content xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0" xmlns:style="urn:oasis:names:tc:opendocument:xmlns:style:1.0" xmlns:fo="urn:oasis:names:tc:opendocument:xmlns:xsl-fo-compatible:1.0" office:version="1.2"><office:automatic-styles><style:style style:name="Standard" style:family="paragraph"><style:paragraph-properties fo:margin-bottom="0.1in"/></style:style></office:automatic-styles><office:body><office:text>\n' + paras + '\n</office:text></office:body></office:document-content>\n';
    var styles = '<?xml version="1.0" encoding="UTF-8"?>\n<office:document-styles xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" office:version="1.2"><office:styles/></office:document-styles>\n';
    var meta = '<?xml version="1.0" encoding="UTF-8"?>\n<office:document-meta xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" xmlns:dc="http://purl.org/dc/elements/1.1/" office:version="1.2"><office:meta><dc:title>' + title + '</dc:title></office:meta></office:document-meta>\n';
    var manifest = '<?xml version="1.0" encoding="UTF-8"?>\n<manifest:manifest xmlns:manifest="urn:oasis:names:tc:opendocument:xmlns:manifest:1.0" manifest:version="1.2"><manifest:file-entry manifest:full-path="/" manifest:media-type="application/vnd.oasis.opendocument.text"/><manifest:file-entry manifest:full-path="content.xml" manifest:media-type="text/xml"/><manifest:file-entry manifest:full-path="styles.xml" manifest:media-type="text/xml"/><manifest:file-entry manifest:full-path="meta.xml" manifest:media-type="text/xml"/></manifest:manifest>\n';
    var zip = new window.JSZip();
    zip.file("mimetype", "application/vnd.oasis.opendocument.text", { compression: "STORE" });
    zip.file("content.xml", content);
    zip.file("styles.xml", styles);
    zip.file("meta.xml", meta);
    zip.file("META-INF/manifest.xml", manifest);
    return zip.generateAsync({ type: "blob", mimeType: "application/vnd.oasis.opendocument.text" });
  });
}

// Batch 12: commented JSON, delimited tables and line-delimited GeoJSON.
DATA_PAIRS.jsonc = ["json"];
DATA_PAIRS.tab = ["csv","tsv","json"];
DATA_PAIRS.psv = ["csv","tsv","json"];
GEO_PAIRS.geojsonl = ["geojson"];
GEO_PAIRS.ndgeojson = ["geojson"];
DATA_PAIRS.csv.push("md"); DATA_PAIRS.tsv.push("md");
function jsoncToJson12(input){
  var out = [], quoted = false, escaped = false, comma = -1, prev = "", validComma = false;
  input = input.replace(/^\uFEFF/, "");
  for (var i = 0; i < input.length; i++) {
    var ch = input[i], next = input[i+1];
    if (quoted) {
      out.push(ch);
      if (escaped) escaped = false;
      else if (ch === "\\") escaped = true;
      else if (ch === '"') quoted = false;
      continue;
    }
    if (ch === "/" && next === "/") {
      out.push(" ");
      i += 2;
      while (i < input.length && input[i] !== "\r" && input[i] !== "\n") i++;
      i--; continue;
    }
    if (ch === "/" && next === "*") {
      var end = input.indexOf("*/", i+2);
      if (end < 0) throw new Error("Unclosed JSON block comment.");
      out.push(" " + input.slice(i+2,end).replace(/[^\r\n]/g,""));
      i = end+1; continue;
    }
    if (!/[ \t\r\n]/.test(ch)) {
      if ((ch === "]" || ch === "}") && comma >= 0) {
        if (!validComma)
          throw new Error("Unexpected trailing comma in commented JSON.");
        out[comma] = "";
      }
      if (ch === ",") validComma = !!prev && !",{[".includes(prev);
      comma = ch === "," ? out.length : -1; prev = ch;
    }
    if (ch === '"') quoted = true;
    out.push(ch);
  }
  var json = out.join("").trim();
  JSON.parse(json);
  return new Blob([json,"\n"], {type:"application/json"});
}
function tableOut12(text, src, target){
  text = text.replace(/^\uFEFF/, "");
  var from = src === "psv" ? "|" : src === "csv" ? "," : "\t";
  var state = 0;
  for (var i=0; i<text.length; i++) {
    var c = text[i];
    if (state === 2) {
      if (c === '"') { if (text[i+1] === '"') i++; else state = 3; }
    } else if (c === from || c === "\r" || c === "\n") state = 0;
    else if (c === '"' && state === 0) state = 2;
    else if (state === 3 || c === '"') throw new Error("Unexpected character beside a quoted field.");
    else state = 1;
  }
  if (state === 2) throw new Error("Unclosed quoted field.");
  if (target === "json") return new Blob([csvToJson(text,from)], {type:"application/json"});
  var rows = parseCSV(text,from);
  if (!rows.length) throw new Error("No rows found in that table.");
  if (target === "md") {
    var width = rows[0].length;
    if (rows.some(function(r){return r.length !== width;})) throw new Error("Markdown tables need the same number of cells in every row.");
    function safeCell(s){
      return s.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/[\\|`*_\[\]~]/g,"\\$&").replace(/\r\n|[\r\n]/g,"<br>");
    }
    function line(r){return "| "+r.join(" | ")+" |";}
    return new Blob([[line(rows[0].map(safeCell)),line(rows[0].map(function(){return "---";}))].concat(rows.slice(1).map(function(r){return line(r.map(safeCell));})).join("\n")+"\n"], {type:"text/markdown"});
  }
  var to = target === "tsv" ? "\t" : ",";
  function quote(v){return v.includes(to) || /["\n\r]/.test(v) ? '"'+v.replace(/"/g,'""')+'"' : v;}
  return new Blob([rows.map(function(r){return r.map(quote).join(to);}).join("\r\n")+"\r\n"], {type:target === "tsv" ? "text/tab-separated-values" : "text/csv"});
}
function lineGeo12(text){
  var features = [];
  text.split(/\r\n|\n|\r/).forEach(function(line, i){
    line = line.trim(); if (!line) return;
    var f;
    try { f = JSON.parse(line); } catch (e) { throw new Error("Invalid JSON on line "+(i+1)+"."); }
    if (!f || f.type !== "Feature" || !Object.hasOwn(f,"geometry") || !Object.hasOwn(f,"properties") ||
        (f.geometry !== null && (!f.geometry || !["Point","MultiPoint","LineString","MultiLineString","Polygon","MultiPolygon","GeometryCollection"].includes(f.geometry.type))) ||
        (f.properties !== null && (typeof f.properties !== "object" || Array.isArray(f.properties))))
      throw new Error("Expected one GeoJSON Feature on line "+(i+1)+".");
    features.push(line);
  });
  return new Blob(['{"type":"FeatureCollection","features":[\n',features.join(",\n"),'] }\n'], {type:"application/geo+json"});
}

var djvuQueue32 = Promise.resolve();
function djvuText32(file){
  if(!file.size||file.size>32*1024*1024)return Promise.reject(new Error("DjVu files are limited to 32 MB."));
  var work=djvuQueue32.then(async function(){
    var buffer=await file.arrayBuffer();
    return new Promise(function(resolve,reject){
      var worker=new Worker(new URL("djvu-text-worker.js?v=1",location.href));
      var timer=setTimeout(function(){finish(new Error("This DjVu document took too long to read."));},25000);
      function finish(err,text){clearTimeout(timer);worker.terminate();if(err)reject(err);else resolve(new Blob([text],{type:"text/plain;charset=utf-8"}));}
      worker.onmessage=function(ev){var x=ev.data;if(x.error)finish(new Error(x.error));else if(typeof x.text==="string")finish(null,x.text);else finish(new Error("The DjVu reader returned no text."));};
      worker.onerror=function(ev){ev.preventDefault();finish(new Error("Could not start the on-device DjVu reader."));};
      try{worker.postMessage({buffer:buffer},[buffer]);}catch(e){finish(e);}
    });
  });
  djvuQueue32=work.then(function(){},function(){});
  return work;
}
function pointCloud33(file,ext,target){
  var type=ext.toUpperCase();
  if(!file.size||file.size>32*1024*1024)return Promise.reject(new Error(type+" files are limited to 32 MB."));
  var work=pointQueue33.then(async function(){
    var buffer=await file.arrayBuffer();
    return new Promise(function(resolve,reject){
      var worker=new Worker(new URL((ext!=="pcd"?"las-points-worker.js?v=2":"pcd-points-worker.js?v=1"),location.href));
      var timer=setTimeout(function(){finish(new Error("This "+type+" file took too long to read."));},20000);
      function finish(err,blob){clearTimeout(timer);worker.terminate();if(err)reject(err);else resolve(blob);}
      worker.onmessage=function(ev){var x=ev.data;if(x.error)finish(new Error(x.error));else if(x.blob instanceof Blob)finish(null,x.blob);else finish(new Error("The "+type+" reader returned no points."));};
      worker.onerror=function(ev){ev.preventDefault();finish(new Error("Could not start the on-device point cloud reader."));};
      try{worker.postMessage({buffer:buffer,target:target,ext:ext},[buffer]);}catch(e){finish(e);}
    });
  });
  pointQueue33=work.then(function(){},function(){});
  return work;
}
var xcfQueue35=Promise.resolve();
function designPreview35(file,ext){
  var type=ext.toUpperCase();
  if(!file.size||file.size>32*1024*1024)return Promise.reject(new Error(type+" files are limited to 32 MB."));
  var work=xcfQueue35.then(async function(){
    var buffer=await file.arrayBuffer();
    return new Promise(function(resolve,reject){
      var worker=new Worker(new URL(ext==="xcf"?"xcf-preview-worker.js?v=1":"portable-bitmap-worker.js?v=6",location.href),{type:"module"});
      var timer=setTimeout(function(){finish(new Error("This "+type+" image took too long to render."));},20000);
      function finish(err,blob){clearTimeout(timer);worker.terminate();if(err)reject(err);else resolve(blob);}
      worker.onmessage=function(ev){var x=ev.data;if(x.error)finish(new Error(x.error));else if(x.blob instanceof Blob)finish(null,x.blob);else finish(new Error("The "+type+" reader returned no preview."));};
      worker.onerror=function(ev){ev.preventDefault();finish(new Error("Could not start the on-device "+type+" reader."));};
      try{worker.postMessage({buffer:buffer,ext:ext},[buffer]);}catch(e){finish(e);}
    });
  });
  xcfQueue35=work.then(function(){},function(){});
  return work;
}
var voxQueue36=Promise.resolve();
function voxelMesh36(file){
  if(!file.size||file.size>8*1024*1024)return Promise.reject(new Error("MagicaVoxel files are limited to 8 MB."));
  var job=voxQueue36.then(async function(){
    var buffer=await file.arrayBuffer();
    return new Promise(function(resolve,reject){
      var worker=new Worker(new URL("vox-mesh-worker.js?v=1",location.href));
      var timer=setTimeout(function(){finish(new Error("The MagicaVoxel mesh took too long to build."));},20000);
      function finish(err,value){clearTimeout(timer);worker.terminate();if(err)reject(err);else resolve({pos:new Float32Array(value)});}
      worker.onmessage=function(e){var x=e.data;if(x.error)finish(new Error(x.error));else if(x.buffer instanceof ArrayBuffer)finish(null,x.buffer);else finish(new Error("The MagicaVoxel reader returned no mesh."));};
      worker.onerror=function(e){e.preventDefault();finish(new Error("Could not start the on-device MagicaVoxel reader."));};
      try{worker.postMessage(buffer,[buffer]);}catch(e){finish(e);}
    });
  });
  voxQueue36=job.then(function(){},function(){});
  return job;
}

var cadQueue37=Promise.resolve();
function fcstdMesh(shapes){
  var job=cadQueue37.then(function(){
    return new Promise(function(resolve,reject){
      var worker=new Worker(new URL("cad-mesh-worker.js?v=2",location.href));
      var timer=setTimeout(function(){finish(new Error("The CAD reader took too long to load or tessellate this project."));},90000);
      function finish(err,value){clearTimeout(timer);worker.terminate();if(err)reject(err);else resolve({pos:new Float32Array(value)});}
      worker.onmessage=function(e){var x=e.data;if(x.error)finish(new Error(x.error));else finish(null,x.buffer);};
      worker.onerror=function(e){e.preventDefault();finish(new Error("Could not start the on-device CAD reader."));};
      try{worker.postMessage({shapes:shapes},shapes.map(function(s){return s.buffer;}));}catch(e){finish(e);}
    });
  });
  cadQueue37=job.then(function(){},function(){});
  return job;
}

function cadMesh37(file,ext){
  if(!file.size||file.size>8*1024*1024)return Promise.reject(new Error("CAD mesh input is limited to 8 MB."));
  var job=cadQueue37.then(async function(){
    var buffer=await file.arrayBuffer();
    return new Promise(function(resolve,reject){
      var worker=new Worker(new URL("cad-mesh-worker.js?v=2",location.href));
      var timer=setTimeout(function(){finish(new Error("The CAD reader took too long to load or tessellate this file."));},45000);
      function finish(err,value){clearTimeout(timer);worker.terminate();if(err)reject(err);else resolve({pos:new Float32Array(value)});}
      worker.onmessage=function(e){var x=e.data;if(x.error)finish(new Error(x.error));else if(x.buffer instanceof ArrayBuffer)finish(null,x.buffer);else finish(new Error("The CAD reader returned no mesh."));};
      worker.onerror=function(e){e.preventDefault();finish(new Error("Could not start the on-device CAD reader."));};
      try{worker.postMessage({buffer:buffer,ext:ext},[buffer]);}catch(e){finish(e);}
    });
  });
  cadQueue37=job.then(function(){},function(){});
  return job;
}

async function convertFile(file, ext, target){
  ext = ALIAS414[ext] || ext;
  // .stp is shared by STEP CAD models and tracker music, so look at the file itself
  if(ext==="stp"){
    var cad=/^\s*ISO-10303-21/.test(await file.slice(0,64).text());
    if(cad&&target==="wav")throw new Error("This is a STEP CAD model, not music. Choose STL or OBJ.");
    if(!cad&&target!=="wav")throw new Error("This .stp file is not a STEP CAD model. If it is tracker music, choose WAV.");
    if(cad){var mesh=await cadMesh37(file,"step");return new Blob([(target==="obj"?Mesh.writeOBJ:Mesh.writeSTLbinary)(mesh)],{type:target==="obj"?"text/plain":"model/stl"});}
  }
  if(SCC_IN45.includes(ext)){
    await loadLib("scc-45","scc.js?v=1",function(){return !!window.ConvertSCC;});
    return window.ConvertSCC(file,target);
  }
  if(ABC_IN44.includes(ext)){
    await loadLib("abc-44","abc-notation.js?v=1",function(){return !!window.ConvertABC;});
    await loadLib("abcjs",SRC_ABCJS,function(){return !!window.ABCJS;});
    var abcMidi=await window.ConvertABC(file);
    if(target==="mid")return abcMidi;
    return convertFile(new File([abcMidi],"tune.mid"),"mid",target);
  }
  if(GUITAR_PRO43.includes(ext)){
    await loadLib("guitar-pro-43","guitar-pro.js?v=2",function(){return !!window.ConvertGuitarPro;});
    await loadLib("alphaTab",SRC_ALPHATAB,function(){return !!window.alphaTab;});
    var tabMidi=await window.ConvertGuitarPro(file,ext);
    if(target==="mid")return tabMidi;
    return convertFile(new File([tabMidi],"tab.mid"),"mid",target);
  }
  if(RTT274.includes(ext)){
    await loadLib("rtttl-274","rtttl.js?v=4",function(){return !!window.ConvertRtttl;});
    if(file.size>(ext==="mxmf"?8192:256)*1024) throw new Error("Ringtone files are limited to 256 KB (8 MB for MXMF).");
    var rttMidi=ext==="mxmf"?window.ConvertMxmf(await file.arrayBuffer()):ext==="ota"?window.ConvertOta(await file.arrayBuffer()):(ext==="imy"?window.ConvertImelody:window.ConvertRtttl)(await file.text());
    if(target==="mid")return rttMidi;
    return convertFile(new File([rttMidi],"ringtone.mid"),"mid",target);
  }
  if(VRV269.includes(ext)){
    await loadLib("verovio-269","verovio-score.js?v=1",function(){return !!window.ConvertVerovio;});
    var vrvMidi=await window.ConvertVerovio(file,ext);
    if(target==="mid")return vrvMidi;
    return convertFile(new File([vrvMidi],"score.mid"),"mid",target);
  }
  if(SCORE_IN42.includes(ext)){
    await loadLib("musicxml-42","musicxml.js?v=1",function(){return !!window.ConvertMusicXML;});
    if(ext==="mxl") await loadLib("ZIP",SRC_JSZIP,function(){return !!window.JSZip;});
    var scoreMidi=await window.ConvertMusicXML(file,ext);
    if(target==="mid")return scoreMidi;
    return convertFile(new File([scoreMidi],"score.mid"),"mid",target);
  }
  if(MIDI_IN41.includes(ext)){
    await loadLib("midi-41","midi.js?v=3",function(){return !!window.ConvertMidi;});
    if(target!=="mp3")return window.ConvertMidi(file,target);
    var midiWav=await window.ConvertMidi(file,"wav");
    return convertFile(new File([midiWav],"midi.wav",{type:"audio/wav"}),"wav","mp3");
  }
  // .gbr is both a GIMP brush (binary, starts with a zero byte) and a PCB Gerber layer (text)
  if(ext==="gbr"&&(target==="svg"||(target==="png"&&/^(G0?4|%(FS|MO|TF|AD))/m.test(await file.slice(0,4096).text())))){
    await loadLib("gts-407","gerber-to-svg.min.js?v=1",function(){return !!window.__gts;});
    await loadLib("gerber-407","gerber.js?v=1",function(){return !!window.ConvertGerber;});
    return window.ConvertGerber(file, target);
  }
  if(DESIGN_IMAGE35.includes(ext)&&target==="png")return designPreview35(file,ext);
  if(POINT_CLOUD33.includes(ext)&&(target==="ply"||target==="csv"))return pointCloud33(file,ext,target);
  if(ext==="djvu"&&target==="txt")return djvuText32(file);
  if (TRACKER_AUDIO30.includes(ext) && target === "wav") return trackerWav30(file,ext);
  if (PUBLISH_TEXT29.includes(ext) && target === "txt") {
    await loadLib("publishing-text-29","publishing-text.js?v=15g",function(){return !!window.ConvertPublishingText;});
    if(ext==="idml"||ext==="hwpx") await loadLib("ZIP",SRC_JSZIP,function(){return !!window.JSZip;});
    return window.ConvertPublishingText(file,ext);
  }
  if (PLAYLIST25.includes(ext) && (target === "csv" || target === "json")) {
    await loadLib("playlist-tables-25","playlist-tables.js?v=14d",function(){return !!window.ConvertPlaylistTable;});
    return window.ConvertPlaylistTable(file,ext,target);
  }
  if (TIMELINE24.includes(ext) && (target === "csv" || target === "json")) {
    await loadLib("timeline-tables-24","timeline-tables.js?v=14b",function(){return !!window.ConvertTimelineTable;});
    return window.ConvertTimelineTable(file,ext,target);
  }
  if (THEME_SWATCH40.includes(ext) && (target === "png" || target === "json")) {
    await loadLib("theme-swatches-40","theme-swatches.js?v=3",function(){return !!window.ConvertThemeSwatches;});
    return window.ConvertThemeSwatches(file,ext,target);
  }
  if (COLOR_TABLE39.includes(ext) && (target === "png" || target === "json")) {
    await Promise.all([loadLib("gmt-cpt-39","gmt-cpt.js?v=1",function(){return !!window.ConvertGMTColorTable;}),loadLib("gmt-cpt-x11","x11-colors.js?v=1",function(){return !!window.X11Colors;})]);
    return window.ConvertGMTColorTable(file,ext,target);
  }
  if (GRADIENT38.includes(ext) && (target === "png" || target === "json")) {
    await loadLib("gimp-gradient-38","gimp-gradient.js?v=1",function(){return !!window.ConvertGimpGradient;});
    return window.ConvertGimpGradient(file,ext,target);
  }
  if ((PALETTE22.includes(ext) && (target === "png" || target === "json")) || (COLOR_JSON28.includes(ext) && target === "json")) {
    await loadLib("color-palette-22","color-palettes.js?v=15v",function(){return !!window.ConvertColorPalette;});
    if(ext==="kpl"||ext==="sbz"||ext==="swatches") await loadLib("ZIP",SRC_JSZIP,function(){return !!window.JSZip;});
    return window.ConvertColorPalette(file,ext,target);
  }
  if (WAYPOINT_FILES37.includes(ext) && (target === "csv" || target === "gpx")) {
    await loadLib("waypoint-files-37","legacy-waypoints.js?v=1",function(){return !!window.ConvertLegacyWaypoints;});
    return window.ConvertLegacyWaypoints(file,ext,target);
  }
  if (TOMTOM_PLACES36.includes(ext) && (target === "csv" || target === "gpx")) {
    await loadLib("tomtom-places-36","tomtom-places.js?v=1",function(){return !!window.ConvertTomTomPlaces;});
    return window.ConvertTomTomPlaces(file,ext,target);
  }
  if (GPS_TRACK34.includes(ext) && (target === "csv" || target === "gpx")) {
    await loadLib("gps-track-34","legacy-gps-tracks.js?v=2",function(){return !!window.ConvertLegacyGPS34;});
    return window.ConvertLegacyGPS34(file,ext,target);
  }
  if (ACTIVITY21.includes(ext) && (target === "csv" || target === "gpx")) {
    await loadLib("activity-tracks-21","activity-tracks.js?v=13n",function(){return !!window.ConvertActivityTrack;});
    return window.ConvertActivityTrack(file,ext,target);
  }
  if (BITMAP_FONTS20.includes(ext) && target === "png") {
    await loadLib("bitmap-font-20","bitmap-font.js?v=13l",function(){return !!window.ConvertBitmapFont;});
    return window.ConvertBitmapFont(file,ext);
  }
  if (CAPTIONS19.includes(ext) && ["srt","vtt","txt"].includes(target)) {
    await loadLib("timed-captions-19","timed-captions.js?v=19b",function(){return !!window.ConvertTimedCaptions;});
    return window.ConvertTimedCaptions(file,ext,target);
  }
  if (LAYERED18.includes(ext) && (target === "png" || target === "jpeg")) {
    await Promise.all([loadLib("ZIP",SRC_JSZIP,function(){return !!window.JSZip;}),loadLib("layered-raster-18","layered-raster.js?v=13h",function(){return !!window.ConvertLayeredRaster;})]);
    return window.ConvertLayeredRaster(file,ext,target);
  }
  if ((ext === "spc" || ext === "gbs") && (target === "wav" || target === "zip" || target === "json")) {
    if (target === "zip") await loadLib("ZIP", SRC_JSZIP, function(){ return !!window.JSZip; });
    await loadLib("gme-core","gme-core.js?v=1",function(){return !!window.createGmeCore;});
    await loadLib("gme-505","gme.js?v=2",function(){return !!window.ConvertGme;});
    return window.ConvertGme(file, target, ext);
  }
  if (SAME48[ext] && targetsFor(ext).includes(target)) {
    return convertFile(new File([file], file.name.replace(/[^.]*$/, SAME48[ext]), { type: file.type }), SAME48[ext], target);
  }
  if ((PPT48.includes(ext) || SHEET48.includes(ext)) && targetsFor(ext).includes(target)) {
    if (PPT48.includes(ext)) await loadLib("spreadsheet", SRC_XLSX, function(){ return !!window.XLSX; });
    await loadLib("office-48","office-variants.js?v=231",function(){return !!window.ConvertOfficeVariant;});
    return window.ConvertOfficeVariant(file,ext,target);
  }
  if (RECORDS49.includes(ext) && targetsFor(ext).includes(target)) {
    if (["pkpass","sdlppx","sdlrpx","wsxz"].includes(ext)) await loadLib("ZIP", SRC_JSZIP, function(){ return !!window.JSZip; });
    await loadLib("records-49","records.js?v=15f",function(){return !!window.ConvertRecords;});
    if (ext === "vcs" && target !== "ics") {
      var ics = await window.ConvertRecords(file,ext,"ics");
      return convertFile(new File([ics], file.name.replace(/[^.]*$/, "ics")), "ics", target);
    }
    return window.ConvertRecords(file,ext,target);
  }
  if (SCIENCE50.includes(ext) && targetsFor(ext).includes(target)) {
    if (ext === "npz") await loadLib("ZIP", SRC_JSZIP, function(){ return !!window.JSZip; });
    await loadLib("science-50","science.js?v=14a",function(){return !!window.ConvertScience;});
    return window.ConvertScience(file,ext,target);
  }
  if (DICOM51.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("dicom-51","dicom.js?v=14a",function(){return !!window.ConvertDicom;});
    return window.ConvertDicom(file,target);
  }
  if (GEO52.includes(ext) && targetsFor(ext).includes(target)) {
    if (ext === "kmz") await loadLib("ZIP", SRC_JSZIP, function(){ return !!window.JSZip; });
    await loadLib("geo-52","geopackage.js?v=14a",function(){return !!window.ConvertGeoPackage;});
    var renamed = function(part, to){ return new File([part], file.name.replace(/[^.]*$/, to)); };
    if (ext === "crx") return convertFile(renamed(await window.StripCrx(file), "zip"), "zip", target);
    if (ext === "kmz") {
      var kml = await window.ReadKmz(file);
      return target === "kml" ? new Blob([kml], { type: "application/vnd.google-earth.kml+xml" }) : convertFile(renamed(kml, "kml"), "kml", target);
    }
    var SQL = await emscriptenLoad("sqljs", SRC_SQLJS, SRC_SQLJS_WASM, "initSqlJs", null, "database");
    return window.ConvertGeoPackage(file, SQL, target);
  }
  if (STATS53.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("stats-53","stats.js?v=15a",function(){return !!window.ConvertStats;});
    return window.ConvertStats(file,ext,target);
  }
  if (DATA54.includes(ext) && targetsFor(ext).includes(target)) {
    if (ext === "mat") await loadLib("ZIP", SRC_JSZIP, function(){ return !!window.JSZip; });
    await loadLib("data-54","datafiles.js?v=15a",function(){return !!window.ConvertData;});
    return window.ConvertData(file,ext,target);
  }
  if (MINECRAFT55.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("minecraft-55","minecraft.js?v=1",function(){return !!window.ConvertMinecraft;});
    return window.ConvertMinecraft(file,ext,target);
  }
  if ((SCRATCH58.includes(ext) || LOTTIE58.includes(ext)) && targetsFor(ext).includes(target)) {
    if (ext !== "tgs") await loadLib("ZIP", SRC_JSZIP, function(){ return !!window.JSZip; });
    if (target === "gif") await loadLib("GIF", SRC_OMGGIF, function(){ return !!(window.omggif || window.GifWriter); });
    if (LOTTIE58.includes(ext) && target !== "json") await loadLib("LOTTIE", SRC_LOTTIE, function(){ return !!window.lottie; });
    await loadLib("animations-58","animations.js?v=3",function(){return !!window.ConvertAnimation;});
    return window.ConvertAnimation(file,ext,target);
  }
  if (Object.prototype.hasOwnProperty.call(DEV59, ext) && targetsFor(ext).includes(target)) {
    if (ext === "warc" && target === "zip") await loadLib("ZIP", SRC_JSZIP, function(){ return !!window.JSZip; });
    await loadLib("dev-59","devfiles.js?v=3",function(){return !!window.ConvertDev;});
    return window.ConvertDev(file,ext,target);
  }
  if (Object.prototype.hasOwnProperty.call(SEQ64, ext) && targetsFor(ext).includes(target)) {
    await loadLib("seqgame-64","seqgame.js?v=1",function(){return !!window.ConvertSeq;});
    return window.ConvertSeq(file,ext,target);
  }
  if (Object.prototype.hasOwnProperty.call(FEED60, ext) && targetsFor(ext).includes(target)) {
    if (ext === "mbtiles" || ext === "gem") await loadLib("ZIP", SRC_JSZIP, function(){ return !!window.JSZip; });
    var feedSql = ext === "mbtiles" ? await emscriptenLoad("sqljs", SRC_SQLJS, SRC_SQLJS_WASM, "initSqlJs", null, "database") : null;
    await loadLib("feeds-60","feeds.js?v=3",function(){return !!window.ConvertFeeds;});
    return window.ConvertFeeds(file,ext,target,feedSql);
  }
  if (GENOME66.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("genome-66","genome.js?v=1",function(){return !!window.ConvertGenome;});
    return window.ConvertGenome(file, ext, target);
  }
  if (SGF67.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("sgf-67","sgf.js?v=1",function(){return !!window.ConvertSgf;});
    return window.ConvertSgf(file, target);
  }
  if (SAM68.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("sam-68","sam.js?v=1",function(){return !!window.ConvertSam;});
    return window.ConvertSam(file, target);
  }
  if (MOLECULE69.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("molecules-69","molecules.js?v=1",function(){return !!window.ConvertMolecule;});
    return window.ConvertMolecule(file, ext, target);
  }
  if (Object.prototype.hasOwnProperty.call(TEXTART70, ext) && targetsFor(ext).includes(target)) {
    await loadLib("textart-70","textart.js?v=1",function(){return !!window.ConvertTextArt;});
    return window.ConvertTextArt(file, ext, target);
  }
  if (ARFF71.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("arff-71","arff.js?v=1",function(){return !!window.ConvertArff;});
    return window.ConvertArff(file, target);
  }
  if (CIF72.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("cif-72","cif.js?v=1",function(){return !!window.ConvertCif;});
    return window.ConvertCif(file, target);
  }
  if (Object.prototype.hasOwnProperty.call(BOARD73, ext) && targetsFor(ext).includes(target)) {
    await loadLib("boards-73","boards.js?v=1",function(){return !!window.ConvertBoard;});
    return window.ConvertBoard(file, ext, target);
  }
  if (MODEL74.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("models-74","models.js?v=1",function(){return !!window.ConvertModel;});
    return window.ConvertModel(file, ext, target);
  }
  if (ONNX75.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("onnx-75","onnx.js?v=1",function(){return !!window.ConvertOnnx;});
    return window.ConvertOnnx(file, target);
  }
  if (IIF76.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("iif-76","iif.js?v=1",function(){return !!window.ConvertIif;});
    return window.ConvertIif(file, target);
  }
  if (ARROW77.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("Arrow", SRC_ARROW, function(){ return !!window.Arrow; });
    if (!_libCache.fzstd) _libCache.fzstd = import(SRC_FZSTD).catch(function(e){ delete _libCache.fzstd; throw e; });
    var zstd77 = await _libCache.fzstd;
    await loadLib("arrow-77","arrow.js?v=1",function(){return !!window.ConvertArrow;});
    return window.ConvertArrow(file, target, window.Arrow, zstd77.decompress);
  }
  if (Object.prototype.hasOwnProperty.call(LUT78, ext) && targetsFor(ext).includes(target)) {
    await loadLib("lut-78","lut.js?v=5",function(){return !!window.ConvertLut;});
    return window.ConvertLut(file, ext, target);
  }
  if (PRESET79.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("presets-79","presets.js?v=1",function(){return !!window.ConvertPreset;});
    return window.ConvertPreset(file, ext, target);
  }
  if (RDATA80.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("rdata-80","rdata.js?v=1",function(){return !!window.ConvertR;});
    return window.ConvertR(file, target);
  }
  if (HDF581.includes(ext) && targetsFor(ext).includes(target)) {
    if (target === "zip") await loadLib("ZIP", SRC_JSZIP, function(){ return !!window.JSZip; });
    await loadLib("h5wasm", SRC_H5WASM, function(){ return !!window.h5wasm; });
    await loadLib("hdf5-81","hdf5.js?v=2",function(){return !!window.ConvertHdf5;});
    return window.ConvertHdf5(file, target, window.h5wasm);
  }
  if (DRAWIO83.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("drawio-83","drawio.js?v=1",function(){return !!window.ConvertDrawio;});
    return window.ConvertDrawio(file, target);
  }
  if (PE84.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("pe-84","pe.js?v=1",function(){return !!window.ConvertPe;});
    return window.ConvertPe(file, target);
  }
  if (FLP85.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("flp-85","flp.js?v=1",function(){return !!window.ConvertFlp;});
    return window.ConvertFlp(file, target);
  }
  if (RPP86.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("rpp-86","rpp.js?v=1",function(){return !!window.ConvertRpp;});
    return window.ConvertRpp(file, target);
  }
  if (ENEX87.includes(ext) && targetsFor(ext).includes(target)) {
    if (target === "zip") await loadLib("ZIP", SRC_JSZIP, function(){return !!window.JSZip;});
    await loadLib("enex-87","enex.js?v=1",function(){return !!window.ConvertEnex;});
    return window.ConvertEnex(file, target);
  }
  if (SF88.includes(ext) && targetsFor(ext).includes(target)) {
    if (target === "zip") await loadLib("ZIP", SRC_JSZIP, function(){return !!window.JSZip;});
    await loadLib("soundfont-88","soundfont.js?v=1",function(){return !!window.ConvertSoundFont;});
    return window.ConvertSoundFont(file, target);
  }
  if (VTF89.includes(ext) && targetsFor(ext).includes(target)) {
    if (target === "zip") await loadLib("ZIP", SRC_JSZIP, function(){return !!window.JSZip;});
    await loadLib("vtf-89","vtf.js?v=2",function(){return !!window.ConvertVtf;});
    return window.ConvertVtf(file, target);
  }
  if (PSK90.includes(ext) && targetsFor(ext).includes(target)) {
    if (target === "zip") await loadLib("ZIP", SRC_JSZIP, function(){return !!window.JSZip;});
    await loadLib("piskel-90","piskel.js?v=1",function(){return !!window.ConvertPiskel;});
    return window.ConvertPiskel(file, target);
  }
  if (OSU91.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("osu-91","osu.js?v=1",function(){return !!window.ConvertOsu;});
    return window.ConvertOsu(file, target);
  }
  if (PAK92.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("ZIP", SRC_JSZIP, function(){return !!window.JSZip;});
    await loadLib("gamepak-92","gamepak.js?v=1",function(){return !!window.ConvertGamePak;});
    return window.ConvertGamePak(file, ext);
  }
  if (EVTX93.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("evtx-93","evtx.js?v=1",function(){return !!window.ConvertEvtx;});
    return window.ConvertEvtx(file, target);
  }
  if (SAS94.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("sas-94","sas7bdat.js?v=1",function(){return !!window.ConvertSas7bdat;});
    return window.ConvertSas7bdat(file, target);
  }
  if (JEX95.includes(ext) && targetsFor(ext).includes(target)) {
    if (target === "zip") await loadLib("ZIP", SRC_JSZIP, function(){return !!window.JSZip;});
    await loadLib("jex-95","jex.js?v=1",function(){return !!window.ConvertJex;});
    return window.ConvertJex(file, target);
  }
  if (POR96.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("por-96","por.js?v=1",function(){return !!window.ConvertPor;});
    return window.ConvertPor(file, target);
  }
  if (BLP97.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("vtf-89","vtf.js?v=2",function(){return !!window.ConvertVtf;});
    await loadLib("blp-97","blp.js?v=1",function(){return !!window.ConvertBlp;});
    return window.ConvertBlp(file);
  }
  // 7-Zip reads these containers and disk images directly
  if (DISK98.includes(ext) && target === "extract") return sevenZConvert(file);
  if (MCA100.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("mca-100","mca.js?v=1",function(){return !!window.ConvertMca;});
    return window.ConvertMca(file, target);
  }
  // game packages that are ordinary ZIP files under another name
  if (ZIPGAME101.includes(ext) && target === "extract") return extractZip(file);
  if (WAD102.includes(ext) && targetsFor(ext).includes(target)) {
    if (target === "zip") await loadLib("ZIP", SRC_JSZIP, function(){return !!window.JSZip;});
    await loadLib("wad-102","wad.js?v=1",function(){return !!window.ConvertWad;});
    return window.ConvertWad(file, target);
  }
  if (SUBS103.includes(ext) && targetsFor(ext).includes(target)) {
    if (ext === "mpl") {
      await loadLib("mpl-103","mpl.js?v=1",function(){return !!window.ConvertMpl;});
      return window.ConvertMpl(file, target);
    }
    // .dfxp is the older name for TTML, .sami the long name for .smi
    await loadLib("timed-captions-19","timed-captions.js?v=19b",function(){return !!window.ConvertTimedCaptions;});
    return window.ConvertTimedCaptions(file, ext === "dfxp" ? "ttml" : "smi", target);
  }
  if (RETRO108.includes(ext) && target === "png") {
    await loadLib("retro-108","retro.js?v=185",function(){return !!window.ConvertRetro;});
    return window.ConvertRetro(file, ext);
  }
  if (SUBS109.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("subs-109","subs-classic.js?v=1",function(){return !!window.ConvertClassicSubs;});
    return window.ConvertClassicSubs(file, ext, target);
  }
  if (ICC111.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("icc-111","icc.js?v=1",function(){return !!window.ConvertIcc;});
    return window.ConvertIcc(file, target);
  }
  if (CHM115.includes(ext) && targetsFor(ext).includes(target)) {
    var chmHead = new Uint8Array(await file.slice(0, 4).arrayBuffer());
    if (String.fromCharCode.apply(null, chmHead) !== "ITSF") throw new Error("This is not a Windows help (.chm) file.");
    if (target === "zip") await loadLib("ZIP",SRC_JSZIP,function(){return !!window.JSZip;});
    await loadLib("chm-115","chm.js?v=1",function(){return !!window.ConvertChm;});
    var chmFiles;
    try { chmFiles = await sevenZConvert(file, _progressCb, true); }
    catch (e) { throw (e && e.message) ? e : new Error("This help file is damaged or cut off."); }
    return window.ConvertChm(chmFiles, target);
  }
  if (VTK116.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("vtk-116","vtk.js?v=1",function(){return !!window.ConvertVtk;});
    return window.ConvertVtk(file, ext, target);
  }
  // .mrc is used both for microscopy volumes and for MARC library records; the record leader tells them apart
  if (ext === "mrc") {
    if (/^\d{5}[a-z]{2}[\s\S]{13}4500$/.test(await file.slice(0, 24).text())) {
      await loadLib("marc-427","marc.js?v=1",function(){return !!window.ConvertLibraryMarc;});
      return window.ConvertLibraryMarc(file, target === "json" ? "json" : target === "csv" ? "csv" : bad427());
    }
    if (target === "csv") throw new Error("This is a microscopy volume, not library records. Choose PNG, ZIP or JSON.");
  }
  if (VOL117.includes(ext) && targetsFor(ext).includes(target)) {
    if (target === "zip") await loadLib("ZIP",SRC_JSZIP,function(){return !!window.JSZip;});
    await loadLib("volume-117","volume.js?v=2",function(){return !!window.ConvertVolume;});
    return window.ConvertVolume(file, ext, target);
  }
  if (LAB119.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("lab-119","seqlab.js?v=2",function(){return !!window.ConvertSeqLab;});
    return window.ConvertSeqLab(file, ext, target);
  }
  if (SIG121.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("signals-121","alignments.js?v=1",function(){return !!window.ConvertAlignments;});
    return window.ConvertAlignments(file, ext, target);
  }
  if (MS122.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("spectra-122","spectra.js?v=1",function(){return !!window.ConvertSpectra;});
    return window.ConvertSpectra(file, ext, target);
  }
  if (WRL123.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("vrml-123","vrml.js?v=1",function(){return !!window.ConvertVrml;});
    return window.ConvertVrml(file, target);
  }
  if (JET124.includes(ext) && targetsFor(ext).includes(target)) {
    if (target === "zip") await loadLib("ZIP",SRC_JSZIP,function(){return !!window.JSZip;});
    if (target === "xlsx") await loadLib("spreadsheet",SRC_XLSX,function(){return !!window.XLSX;});
    await loadLib("mdb-reader-4","mdb-reader.min.js?v=4.0.0",function(){return !!window.MdbReaderLib;});
    await loadLib("access-124","access.js?v=1",function(){return !!window.ConvertAccess;});
    return window.ConvertAccess(file, target);
  }
  if (PST125.includes(ext) && targetsFor(ext).includes(target)) {
    if (target === "zip") await loadLib("ZIP",SRC_JSZIP,function(){return !!window.JSZip;});
    await loadLib("pst-extractor-1.12","pst-extractor.min.js?v=1.12.0",function(){return !!window.PstLib;});
    await loadLib("pst-125","pst.js?v=1",function(){return !!window.ConvertPst;});
    return window.ConvertPst(file, target);
  }
  if (STR126.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("structures-126","structures.js?v=1",function(){return !!window.ConvertStructure;});
    return window.ConvertStructure(file, ext, target);
  }
  if (FBX127.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("fbx-127","fbx.js?v=1",function(){return !!window.ConvertFbx;});
    return window.ConvertFbx(file, target);
  }
  if (AIM128.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("assimpjs-0.0.10","assimpjs.js?v=0.0.10",function(){return !!window.assimpjs;});
    await loadLib("assimp-128","assimp-models.js?v=1",function(){return !!window.ConvertAssimp;});
    return window.ConvertAssimp(file, target);
  }
  if (BIO129.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("bioseq-129","bioseq.js?v=1",function(){return !!window.ConvertBioSeq;});
    return window.ConvertBioSeq(file, ext, target);
  }
  if (TRK130.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("tracks-130","tracks.js?v=1",function(){return !!window.ConvertTracks;});
    return window.ConvertTracks(file, ext, target);
  }
  if (TREE131.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("trees-131","trees.js?v=1",function(){return !!window.ConvertTrees;});
    return window.ConvertTrees(file, ext, target);
  }
  if (ENC132.includes(ext) && target === "zip") {
    await loadLib("ZIP",SRC_JSZIP,function(){return !!window.JSZip;});
    await loadLib("encoded-132","encoded.js?v=189",function(){return !!window.ConvertEncoded;});
    return window.ConvertEncoded(file, ext);
  }
  if (ORC133.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("orc-133","orc.js?v=1",function(){return !!window.ConvertOrc;});
    return window.ConvertOrc(file, target, async function(){
      if (!_libCache.fzstd) _libCache.fzstd = import(SRC_FZSTD).catch(function(){ delete _libCache.fzstd; throw new Error("Could not load the zstd library. Check your connection and try again."); });
      const mod = await _libCache.fzstd;
      return mod.decompress || mod.default.decompress;
    });
  }
  if (SCAN134.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("e57-134","e57.js?v=1",function(){return !!window.ConvertE57;});
    return window.ConvertE57(file, target);
  }
  if (DBC135.includes(ext) && targetsFor(ext).includes(target)) {
    // .dbc is also the CAN bus database format, which is plain text
    if (/^(\uFEFF)?\s*(\/\/[^\n]*\n\s*)*(VERSION\s*"|BU_\s*:|NS_\s*:|BO_\s+\d)/.test(await file.slice(0, 2000).text())) {
      await loadLib("candb-423","candb.js?v=2",function(){return !!window.ConvertCanDb;});
      return window.ConvertCanDb(file, target);
    }
    await loadLib("dbc-135","dbc.js?v=1",function(){return !!window.ExplodeDbc;});
    const dbf = window.ExplodeDbc(new Uint8Array(await file.arrayBuffer()));
    if (target === "dbf") return new Blob([dbf], { type: "application/octet-stream" });
    return dbfToCsv(dbf.slice().buffer);
  }
  if (LAB136.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("labtables-136","labtables.js?v=1",function(){return !!window.ConvertLabTable;});
    return window.ConvertLabTable(file, ext, target);
  }
  if (GRAPH137.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("graphs-137","graphs.js?v=1",function(){return !!window.ConvertGraph;});
    return window.ConvertGraph(file, ext, target);
  }
  if (SCANTXT138.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("pointscans-138","pointscans.js?v=1",function(){return !!window.ConvertPointScan;});
    return window.ConvertPointScan(file, ext, target);
  }
  if (RMD139.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("rmd-139","rmd.js?v=1",function(){return !!window.ConvertRmd;});
    return window.ConvertRmd(file, ext, target);
  }
  if (CML140.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("cml-140","cml.js?v=1",function(){return !!window.ConvertCml;});
    return window.ConvertCml(file, target);
  }
  if (DRILL141.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("excellon-141","excellon.js?v=1",function(){return !!window.ConvertExcellon;});
    return window.ConvertExcellon(file, target);
  }
  if (HJSON142.includes(ext) && target === "json") {
    await loadLib("hjson-142","hjson.min.js?v=3.2.2",function(){return !!window.Hjson;});
    if (file.size > 20 * 1024 * 1024) throw new Error("This file is too large to convert here.");
    const text = (await file.text()).replace(/^\uFEFF/, "");
    if (!text.trim()) throw new Error("This file is empty.");
    let value;
    try { value = window.Hjson.parse(text); }
    catch (e) { throw new Error("This is not valid Hjson: " + String(e.message || e).slice(0, 160)); }
    return new Blob([JSON.stringify(value, null, 2) + "\n"], { type: "application/json" });
  }
  if (BBCODE143.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("bbcode-143","bbcode.js?v=1",function(){return !!window.ConvertBBCode;});
    return window.ConvertBBCode(file, target);
  }
  if (TEXTILE144.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("textile-144","textile.min.js?v=2.1.1",function(){return !!window.textile;});
    await loadLib("textile-convert-144","textile-convert.js?v=1",function(){return !!window.ConvertTextile;});
    return window.ConvertTextile(file, target);
  }
  if (DOCXML145.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("docxml-145","docxml.js?v=2",function(){return !!window.ConvertDocXml;});
    return window.ConvertDocXml(file, ext, target);
  }
  if (WIKI146.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("docxml-145","docxml.js?v=2",function(){return !!window.ConvertDocXml;});
    await loadLib("mediawiki-146","mediawiki.js?v=1",function(){return !!window.ConvertMediaWiki;});
    return window.ConvertMediaWiki(file, target);
  }
  if (KICAD147.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("kicad-147","kicad.js?v=1",function(){return !!window.ConvertKicad;});
    return window.ConvertKicad(file, ext, target);
  }
  if (ANKI148.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("ZIP",SRC_JSZIP,function(){return !!window.JSZip;});
    await loadLib("anki-148","anki.js?v=1",function(){return !!window.ConvertAnki;});
    return window.ConvertAnki(file, ext, target, {
      sql: function(){ return emscriptenLoad("sqljs", SRC_SQLJS, SRC_SQLJS_WASM, "initSqlJs", null, "database"); },
      zstd: async function(){
        if (!_libCache.fzstd) _libCache.fzstd = import(SRC_FZSTD).catch(function(){ delete _libCache.fzstd; throw new Error("Could not load the zstd library. Check your connection and try again."); });
        const mod = await _libCache.fzstd;
        return mod.decompress || mod.default.decompress;
      }
    });
  }
  if (TIPRGM149.includes(ext) && target === "txt") {
    await loadLib("ti-tokens-149","ti-tokens.js?v=1",function(){return !!window.TI_TOKENS;});
    await loadLib("ticalc-149","ticalc.js?v=1",function(){return !!window.ConvertTiProgram;});
    return window.ConvertTiProgram(file);
  }
  if (LDRAW150.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("ldraw-150","ldraw.js?v=1",function(){return !!window.ConvertLDraw;});
    return window.ConvertLDraw(file, target);
  }
  if (ROBLOX152.includes(ext) && targetsFor(ext).includes(target)) {
    if (target === "zip") await loadLib("ZIP",SRC_JSZIP,function(){return !!window.JSZip;});
    await loadLib("roblox-152","roblox.js?v=1",function(){return !!window.ConvertRoblox;});
    return window.ConvertRoblox(file, target, {
      zstd: async function(){
        if (!_libCache.fzstd) _libCache.fzstd = import(SRC_FZSTD).catch(function(){ delete _libCache.fzstd; throw new Error("Could not load the zstd library. Check your connection and try again."); });
        const mod = await _libCache.fzstd;
        return mod.decompress || mod.default.decompress;
      }
    });
  }
  if (GGB153.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("ZIP",SRC_JSZIP,function(){return !!window.JSZip;});
    await loadLib("geogebra-153","geogebra.js?v=1",function(){return !!window.ConvertGeoGebra;});
    return window.ConvertGeoGebra(file, target);
  }
  if (BBM154.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("ZIP",SRC_JSZIP,function(){return !!window.JSZip;});
    await loadLib("blockbench-154","blockbench.js?v=1",function(){return !!window.ConvertBlockbench;});
    return window.ConvertBlockbench(file, target);
  }
  if (DSG155.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("ZIP",SRC_JSZIP,function(){return !!window.JSZip;});
    await loadLib("designfile-155","designfile.js?v=1",function(){return !!window.ConvertDesignFile;});
    return window.ConvertDesignFile(file, ext, target);
  }
  if (UPK156.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("ZIP",SRC_JSZIP,function(){return !!window.JSZip;});
    await loadLib("unitypackage-156","unitypackage.js?v=1",function(){return !!window.ConvertUnityPackage;});
    return window.ConvertUnityPackage(file, target);
  }
  if (AUP157.includes(ext) && targetsFor(ext).includes(target)) {
    if (target === "zip") await loadLib("ZIP",SRC_JSZIP,function(){return !!window.JSZip;});
    var SQL157 = await emscriptenLoad("sqljs", SRC_SQLJS, SRC_SQLJS_WASM, "initSqlJs", null, "database");
    await loadLib("aup3-157","aup3.js?v=2",function(){return !!window.ConvertAup3;});
    return window.ConvertAup3(file, target, SQL157);
  }
  if (NBS158.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("noteblock-158","noteblock.js?v=1",function(){return !!window.ConvertNoteBlock;});
    return window.ConvertNoteBlock(file, target);
  }
  if (PXO159.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("ZIP",SRC_JSZIP,function(){return !!window.JSZip;});
    await loadLib("pixelorama-159","pixelorama.js?v=1",function(){return !!window.ConvertPixelorama;});
    return window.ConvertPixelorama(file, target);
  }
  if (XER160.includes(ext) && targetsFor(ext).includes(target)) {
    if (target === "zip") await loadLib("ZIP",SRC_JSZIP,function(){return !!window.JSZip;});
    if (target === "xlsx") await loadLib("spreadsheet",SRC_XLSX,function(){return !!window.XLSX;});
    await loadLib("xer-160","xer.js?v=1",function(){return !!window.ConvertXer;});
    return window.ConvertXer(file, target);
  }
  if (TRN161.includes(ext) && targetsFor(ext).includes(target)) {
    if (target === "xlsx") await loadLib("spreadsheet",SRC_XLSX,function(){return !!window.XLSX;});
    await loadLib("translation-161","translation.js?v=1",function(){return !!window.ConvertTranslation;});
    return window.ConvertTranslation(file, ext, target);
  }
  if (N64162.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("n64rom-162","n64rom.js?v=1",function(){return !!window.ConvertN64;});
    return window.ConvertN64(file, target);
  }
  if (CHT163.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("chartfile-163","chartfile.js?v=1",function(){return !!window.ConvertChart;});
    return window.ConvertChart(file, target);
  }
  if (BNK164.includes(ext) && targetsFor(ext).includes(target)) {
    if (target === "xlsx") await loadLib("spreadsheet",SRC_XLSX,function(){return !!window.XLSX;});
    await loadLib("bankfiles-164","bankfiles.js?v=1",function(){return !!window.ConvertBankFile;});
    return window.ConvertBankFile(file, ext, target);
  }
  if (EDI165.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("edimsg-165","edimsg.js?v=1",function(){return !!window.ConvertEdi;});
    return window.ConvertEdi(file, ext, target);
  }
  if (HEX166.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("hexfile-166","hexfile.js?v=1",function(){return !!window.ConvertHexFile;});
    return window.ConvertHexFile(file, target);
  }
  if (FWR167.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("firmware-167","firmware.js?v=1",function(){return !!window.ConvertFirmware;});
    return window.ConvertFirmware(file, ext, target);
  }
  if (VOC168.includes(ext) && (target === "mid" || target === "csv")) {
    if (ext === "vpr") await loadLib("ZIP",SRC_JSZIP,function(){return !!window.JSZip;});
    if (ext === "ustx") await loadLib("YAML",SRC_JSYAML,function(){return !!window.jsyaml;});
    await loadLib("vocal-168","vocal.js?v=1",function(){return !!window.ConvertVocal;});
    return window.ConvertVocal(file, ext, target);
  }
  if (MSC169.includes(ext) && (target === "mid" || target === "csv" || target === "mp3" || target === "wav")) {
    if (ext === "mscz") await loadLib("ZIP",SRC_JSZIP,function(){return !!window.JSZip;});
    await loadLib("musescore-169","musescore.js?v=1",function(){return !!window.ConvertMuseScore;});
    var msMidi = await window.ConvertMuseScore(file, ext, target === "csv" ? "csv" : "mid");
    if (target === "csv" || target === "mid") return msMidi;
    return convertFile(new File([msMidi],"score.mid"),"mid",target);
  }
  if (GMA170.includes(ext) && target === "zip") {
    await loadLib("ZIP",SRC_JSZIP,function(){return !!window.JSZip;});
    await loadLib("gma-170","gma.js?v=1",function(){return !!window.ConvertGma;});
    return window.ConvertGma(file);
  }
  if (LMMS171.includes(ext) && (target === "mid" || target === "csv" || target === "mp3" || target === "wav")) {
    await loadLib("lmms-171","lmms.js?v=1",function(){return !!window.ConvertLmms;});
    var lmMidi = await window.ConvertLmms(file, ext, target === "csv" ? "csv" : "mid");
    if (target === "csv" || target === "mid") return lmMidi;
    return convertFile(new File([lmMidi],"song.mid"),"mid",target);
  }
  if (XRNS172.includes(ext) && (target === "mid" || target === "csv" || target === "mp3" || target === "wav")) {
    await loadLib("ZIP",SRC_JSZIP,function(){return !!window.JSZip;});
    await loadLib("xrns-172","xrns.js?v=1",function(){return !!window.ConvertXrns;});
    var xrMidi = await window.ConvertXrns(file, target === "csv" ? "csv" : "mid");
    if (target === "csv" || target === "mid") return xrMidi;
    return convertFile(new File([xrMidi],"song.mid"),"mid",target);
  }
  if (SM173.includes(ext) && (target === "csv" || target === "json")) {
    await loadLib("stepmania-173","stepmania.js?v=1",function(){return !!window.ConvertStepMania;});
    return window.ConvertStepMania(file, target);
  }
  if (OSR174.includes(ext) && (target === "csv" || target === "json")) {
    await loadLib("osr-174","osr.js?v=1",function(){return !!window.ConvertOsr;});
    return window.ConvertOsr(file, target, async function(bytes){
      var entries = await sevenZConvert(new File([bytes],"replay.lzma"), null, true);
      return entries[0].data;
    });
  }
  if (Object.prototype.hasOwnProperty.call(ALIAS178, ext) && targetsFor(ext).includes(target)) {
    var real178 = ALIAS178[ext];
    return convertFile(new File([file], file.name.replace(/[^.]*$/, real178)), real178, target);
  }
  if (DCX179.includes(ext) && targetsFor(ext).includes(target)) return convertDcx(file, target);
  if (C64181.includes(ext) && target === "png") {
    await loadLib("c64-181","c64.js?v=181",function(){return !!window.ConvertC64;});
    return window.ConvertC64(file, ext);
  }
  if (DISK183.includes(ext) && targetsFor(ext).includes(target)) {
    if (target === "zip") await loadLib("ZIP", SRC_JSZIP, function(){ return !!window.JSZip; });
    await loadLib("disks-183","disks.js?v=187",function(){return !!window.ConvertDisk;});
    return window.ConvertDisk(file, ext, target);
  }
  if (MACPKG190.includes(ext) && target === "zip") {
    await loadLib("ZIP", SRC_JSZIP, function(){ return !!window.JSZip; });
    var packed = ext === "appimage" ? await appImagePayload(file) : file;
    var mac = await sevenZConvert(packed, _progressCb, true);
    if (!mac.length) throw new Error("Nothing could be read from this file.");
    var macZip = new window.JSZip(), macUsed = new Set();
    mac.forEach(function(e){
      var clean = e.name.split("/").filter(function(p){ return p && p !== "." && p !== ".."; }).join("/").replace(/[\u0000-\u001f]/g, "_") || "file";
      var n = clean, i = 2;
      while (macUsed.has(n)) n = (i++) + "-" + clean;
      macUsed.add(n); macZip.file(n, e.data);
    });
    return macZip.generateAsync({ type: "blob", compression: "DEFLATE" });
  }
  if (DISC192.includes(ext) && targetsFor(ext).includes(target)) {
    if (ext === "cso" || ext === "ciso") await loadLib("pako", SRC_PAKO, function(){ return !!window.pako; });
    await loadLib("discimage-192","discimage.js?v=194",function(){return !!window.ConvertDiscImage;});
    return window.ConvertDiscImage(file, ext, _progressCb);
  }
  if (BAS203.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("oldbasic-203","oldbasic.js?v=203",function(){return !!window.ConvertOldBasic;});
    return window.ConvertOldBasic(file, ext);
  }
  if (FORKS205.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("forks-205","forks.js?v=205",function(){return !!window.ConvertForks;});
    return { multi: extractFiles(await window.ConvertForks(file, ext)), kind: "extract" };
  }
  if (OLDARC201.includes(ext) && targetsFor(ext).includes(target)) {
    await Promise.all([loadLib("ZIP",SRC_JSZIP,function(){return !!window.JSZip;}),loadLib("oldarc-201","oldarc.js?v=204",function(){return !!window.ConvertOldArchive;})]);
    return window.ConvertOldArchive(file, ext);
  }
  if (OLDDOC210.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("olddocs-210","olddocs.js?v=210",function(){return !!window.ConvertOldDocument;});
    return window.ConvertOldDocument(file, ext, target);
  }
  if (IFC211.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("web-ifc-211","https://cdn.jsdelivr.net/npm/web-ifc@0.0.66/web-ifc-api-iife.js",function(){return !!window.WebIFC;});
    await loadLib("ifc-211","ifc.js?v=211",function(){return !!window.ConvertIfc;});
    return window.ConvertIfc(file, target);
  }
  if (PROJ212.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("proj-212","proj.js?v=212",function(){return !!window.ConvertProject;});
    return window.ConvertProject(file, ext, target);
  }
  if (WINFNT215.includes(ext) && targetsFor(ext).includes(target)) {
    if (target === "zip") await loadLib("ZIP", SRC_JSZIP, function(){ return !!window.JSZip; });
    await loadLib("winfnt-215","winfnt.js?v=215",function(){return !!window.ConvertWinFont;});
    return window.ConvertWinFont(file, target);
  }
  if (ART217.includes(ext) && targetsFor(ext).includes(target)) {
    if (ext === "procreate") await loadLib("ZIP", SRC_JSZIP, function(){ return !!window.JSZip; });
    if (["cdr","brush","brushset","f3d"].includes(ext)) await loadLib("ZIP", SRC_JSZIP, function(){ return !!window.JSZip; });
    if (/^(sld(prt|asm|drw)|ipt|iam)$/.test(ext)) await loadLib("XLSX", SRC_XLSX, function(){ return !!window.XLSX; });
    var artSql = ext === "clip" ? await emscriptenLoad("sqljs", SRC_SQLJS, SRC_SQLJS_WASM, "initSqlJs", null, "database") : null;
    await loadLib("artpreview-224","artpreview.js?v=224",function(){return !!window.ConvertArtPreview;});
    return window.ConvertArtPreview(file, ext, target, artSql);
  }
  if (RH223.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("rhino-223","rhino.js?v=223",function(){return !!window.ConvertRhino;});
    return window.ConvertRhino(file, target);
  }
  if (LRF229.includes(ext) && targetsFor(ext).includes(target)) {
    if (target === "epub") await loadLib("ZIP", SRC_JSZIP, function(){ return !!window.JSZip; });
    await loadLib("lrf-229","lrf.js?v=1",function(){return !!window.ConvertLrf;});
    return window.ConvertLrf(file, target, window.JSZip);
  }
  if (SHAR234.includes(ext) && target === "extract") {
    await loadLib("shar-234","shar.js?v=1",function(){return !!window.ConvertShar;});
    return { multi: extractFiles(await window.ConvertShar(file)), kind: "extract" };
  }
  if (INDD235.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("indd-235","indd.js?v=1",function(){return !!window.ConvertIndd;});
    var pages = await window.ConvertIndd(file);
    if (target === "png") pages = await Promise.all(pages.map(async function(b){
      var img = await blobToImage(b), c = document.createElement("canvas");
      c.width = img.naturalWidth || img.width; c.height = img.naturalHeight || img.height;
      c.getContext("2d").drawImage(img, 0, 0);
      return canvasToBlob(c, "image/png");
    }));
    if (pages.length === 1) return pages[0];
    var stem = file.name.replace(/\.[^.]+$/, "");
    return { multi: pages.map(function(b, i){ return { name: stem + "-page" + (i + 1) + "." + target, blob: b }; }), kind: "convert" };
  }
  if (ZMETA235.includes(ext) && target === "png") {
    // Office "compressed metafiles" are a WMF or EMF inside gzip
    var head = new Uint8Array(await file.slice(0, 4).arrayBuffer());
    if (head[0] === 0x50 && head[1] === 0x4b) throw new Error("This .wmz is a Windows Media Player skin, not a compressed picture. Rename it to .zip to open it.");
    if (head[0] !== 0x1f || head[1] !== 0x8b) throw new Error("This file is not a compressed Windows metafile.");
    var reader = file.stream().pipeThrough(new DecompressionStream("gzip")).getReader(), chunks = [], size = 0;
    for (;;) {
      var step = await reader.read();
      if (step.done) break;
      size += step.value.length;
      if (size > 8 * 1024 * 1024) { reader.cancel(); throw new Error("Metafiles are limited to 8 MB."); }
      chunks.push(step.value);
    }
    var inner = ext === "emz" ? "emf" : "wmf";
    return metafilePng13(new File(chunks, file.name.replace(/\.[^.]+$/, "") + "." + inner), inner);
  }
  if (PSP236.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("psp-236","psp.js?v=1",function(){return !!window.ConvertPsp;});
    var psp = await window.ConvertPsp(file);
    var canvas = document.createElement("canvas"); canvas.width = psp.width; canvas.height = psp.height;
    var g = canvas.getContext("2d");
    if (psp.pixels) g.putImageData(new ImageData(psp.pixels, psp.width, psp.height), 0, 0);
    else g.drawImage(await blobToImage(psp.blob), 0, 0);
    if (target === "jpg") { g.globalCompositeOperation = "destination-over"; g.fillStyle = "#fff"; g.fillRect(0, 0, psp.width, psp.height); }
    var picture = await canvasToBlob(canvas, target === "jpg" ? "image/jpeg" : "image/png");
    if (psp.full) return picture;
    // only a small saved preview: say so in the file name
    return { multi: [{ name: file.name.replace(/\.[^.]+$/, "") + "-preview-" + psp.width + "x" + psp.height + "." + target, blob: picture }], kind: "convert" };
  }
  if (MPO237.includes(ext) && target === "jpg") {
    await loadLib("mpofig-237","mpofig.js?v=1",function(){return !!window.ConvertMpo;});
    var shots = await window.ConvertMpo(file), base = file.name.replace(/\.[^.]+$/, "");
    return { multi: shots.map(function(b, i){ return { name: base + "-" + (i + 1) + ".jpg", blob: b }; }), kind: "convert" };
  }
  if (FIG237.includes(ext) && targetsFor(ext).includes(target)) {
    if (file.size > 256 * 1024 * 1024) throw new Error("Figma files are limited to 256 MB.");
    var magic = new TextDecoder("latin1").decode(await file.slice(0, 24).arrayBuffer());
    if (magic.startsWith("MATLAB")) throw new Error("This is a MATLAB figure, not a Figma file. Open it in MATLAB and export it.");
    if (!magic.startsWith("PK")) throw new Error("Only Figma local copies saved as a zip (File > Save local copy) are supported.");
    await loadLib("mpofig-237","mpofig.js?v=1",function(){return !!window.ConvertFig;});
    await loadLib("ZIP", SRC_JSZIP, function(){ return !!window.JSZip; });
    var got = await window.ConvertFig(await window.JSZip.loadAsync(await file.arrayBuffer()), target), stem237 = file.name.replace(/\.[^.]+$/, "");
    return { multi: got.map(function(g){ return { name: stem237 + "-" + g.name, blob: new Blob([g.data]) }; }), kind: target === "extract" ? "extract" : "convert" };
  }
  if (PGS238.includes(ext) && target === "zip") {
    await loadLib("pgs-238","pgs.js?v=1",function(){return !!window.ConvertPgs;});
    var cues = await window.ConvertPgs(file);
    await loadLib("ZIP", SRC_JSZIP, function(){ return !!window.JSZip; });
    var zip = new window.JSZip(), rows = ["number,start,end,x,y,width,height,picture"];
    for (var i = 0; i < cues.length; i++) {
      var cue = cues[i], name = "subtitle-" + String(i + 1).padStart(4, "0") + ".png";
      var cv = document.createElement("canvas"); cv.width = cue.width; cv.height = cue.height;
      cv.getContext("2d").putImageData(new ImageData(cue.rgba, cue.width, cue.height), 0, 0);
      zip.file(name, await canvasToBlob(cv, "image/png"));
      cue.rgba = null;
      rows.push([i + 1, cue.from, cue.to, cue.x, cue.y, cue.width, cue.height, name].join(","));
    }
    zip.file("timings.csv", rows.join("\r\n") + "\r\n");
    return zip.generateAsync({ type: "blob" });
  }
  if (AFM239.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("afm-239","afm.js?v=1",function(){return !!window.ConvertAfm;});
    if (file.size > 8 * 1024 * 1024) throw new Error("Font metrics files are limited to 8 MB.");
    return new Blob([window.ConvertAfm(await file.text(), target)], { type: target === "json" ? "application/json" : "text/csv" });
  }
  if (MKS240.includes(ext) && target === "extract") return mksSubtitles240(file, _progressCb);
  if (MTL241.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("mtl-241","mtl.js?v=1",function(){return !!window.ConvertMtl;});
    if (file.size > 8 * 1024 * 1024) throw new Error("Material files are limited to 8 MB.");
    return new Blob([window.ConvertMtl(await file.text(), target)], { type: target === "json" ? "application/json" : "text/csv" });
  }
  if (WAVE242.includes(ext) && target === "csv") {
    await loadLib("waves-242","waves.js?v=1",function(){return !!window.ConvertVcd;});
    if (file.size > 64 * 1024 * 1024) throw new Error("These files are limited to 64 MB.");
    return new Blob([(ext === "vcd" ? window.ConvertVcd : window.ConvertBvh)(await file.text())], { type: "text/csv" });
  }
  if (C3D243.includes(ext) && target === "extract") {
    await loadLib("c3d-243","c3d.js?v=1",function(){return !!window.ConvertC3d;});
    if (file.size > 48 * 1024 * 1024) throw new Error("C3D files are limited to 48 MB.");
    var c3dOut = window.ConvertC3d(await file.arrayBuffer()), c3dStem = file.name.replace(/\.[^.]+$/, "");
    return { multi: c3dOut.map(function(o){ return { name: c3dStem + "-" + o.name, blob: new Blob([o.text], { type: "text/csv" }) }; }), kind: "extract" };
  }
  if (SEIS244.includes(ext) && target === "csv") {
    await loadLib("seis-244","seis.js?v=1",function(){return !!window.ConvertSac;});
    if (file.size > 32 * 1024 * 1024) throw new Error("Seismic files are limited to 32 MB.");
    return new Blob([(ext === "sac" ? window.ConvertSac : window.ConvertMseed)(await file.arrayBuffer())], { type: "text/csv" });
  }
  if ((PMD245.includes(ext) || VPD245.includes(ext)) && targetsFor(ext).includes(target)) {
    await loadLib("mmd-245","mmd.js?v=1",function(){return !!window.ConvertPmd;});
    if (file.size > 32 * 1024 * 1024) throw new Error("MikuMikuDance files are limited to 32 MB.");
    var mmd = await file.arrayBuffer();
    if (ext === "vpd") return new Blob([window.ConvertVpd(mmd)], { type: "text/csv" });
    return new Blob([window.ConvertPmd(mmd, target)], { type: target === "obj" ? "model/obj" : "model/stl" });
  }
  if (ECAD246.includes(ext) && target === "csv") {
    await loadLib("ecad-246","ecad.js?v=1",function(){return !!window.ConvertEcad;});
    if (file.size > 16 * 1024 * 1024) throw new Error("Circuit files are limited to 16 MB.");
    var ecad = window.ConvertEcad(await file.text(), ext);
    return { multi: [{ name: file.name.replace(/\.[^.]+$/, "") + "-" + ecad.kind + ".csv", blob: new Blob([ecad.csv], { type: "text/csv" }) }], kind: "convert" };
  }
  if (MLT247.includes(ext) && target === "extract") {
    await loadLib("mlt-247","mlt.js?v=1",function(){return !!window.ConvertMlt;});
    if (file.size > 16 * 1024 * 1024) throw new Error("Project files are limited to 16 MB.");
    var mltOut = window.ConvertMlt(await file.text()), mltStem = file.name.replace(/\.[^.]+$/, "");
    return { multi: mltOut.map(function(o){ return { name: mltStem + "-" + o.name, blob: new Blob([o.text], { type: "text/csv" }) }; }), kind: "extract" };
  }
  if ((BINVOX248.includes(ext) || QB248.includes(ext)) && targetsFor(ext).includes(target)) {
    await loadLib("voxels-248","voxels.js?v=1",function(){return !!window.ConvertVoxels;});
    if (file.size > 32 * 1024 * 1024) throw new Error("Voxel files are limited to 32 MB.");
    var mesh = window.ConvertVoxels(await file.arrayBuffer(), ext, target);
    return new Blob([mesh], { type: target === "stl" ? "model/stl" : target === "obj" ? "model/obj" : "application/octet-stream" });
  }
  if (TRC249.includes(ext) && target === "csv") {
    await loadLib("trc-249","trc.js?v=1",function(){return !!window.ConvertTrc;});
    if (file.size > 48 * 1024 * 1024) throw new Error("Marker files are limited to 48 MB.");
    return new Blob([window.ConvertTrc(await file.text())], { type: "text/csv" });
  }
  if (P7250.includes(ext) && target === "extract") {
    await loadLib("p7-250","p7.js?v=1",function(){return !!window.ConvertP7;});
    var signed = window.ConvertP7(await file.arrayBuffer(), file.name);
    return { multi: signed.map(function(o){ return { name: o.name, blob: new Blob([o.data]) }; }), kind: "extract" };
  }
  if ((MGH251.includes(ext) && target === "nii") || (GII251.includes(ext) && target === "extract")) {
    await loadLib("neuro-251","neuro.js?v=1",function(){return !!window.ConvertMgh;});
    if (file.size > 256 * 1024 * 1024) throw new Error("Brain-imaging files are limited to 256 MB.");
    if (target === "nii") return new Blob([await window.ConvertMgh(await file.arrayBuffer())], { type: "application/octet-stream" });
    var gii = await window.ConvertGifti(await file.text()), giiStem = file.name.replace(/\.gii$/i, "");
    return { multi: gii.map(function(o){ return { name: giiStem + "-" + o.name, blob: new Blob([o.text]) }; }), kind: "extract" };
  }
  if (XISF252.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("xisf-252","xisf.js?v=1",function(){return !!window.ConvertXisf;});
    if (file.size > 256 * 1024 * 1024) throw new Error("XISF files are limited to 256 MB.");
    var xi = await window.ConvertXisf(await file.arrayBuffer(), target);
    if (target === "fits") return new Blob([xi.fits], { type: "application/fits" });
    var xc = document.createElement("canvas"); xc.width = xi.width; xc.height = xi.height;
    xc.getContext("2d").putImageData(new ImageData(xi.rgba, xi.width, xi.height), 0, 0);
    return canvasToBlob(xc, target === "jpg" ? "image/jpeg" : "image/png");
  }
  if ((VOT253.includes(ext) && target === "extract") || (ECSV253.includes(ext) && target === "csv")) {
    await loadLib("votable-253","votable.js?v=1",function(){return !!window.ConvertVot;});
    if (file.size > 48 * 1024 * 1024) throw new Error("Table files are limited to 48 MB.");
    if (target === "csv") return new Blob([window.ConvertEcsv(await file.text())], { type: "text/csv" });
    var vot = window.ConvertVot(await file.text()), votStem = file.name.replace(/\.[^.]+$/, "");
    return { multi: vot.map(function(o){ return { name: votStem + "-" + o.name, blob: new Blob([o.text], { type: "text/csv" }) }; }), kind: "extract" };
  }
  if (TLE254.includes(ext) && target === "csv") {
    await loadLib("tle-254","tle.js?v=1",function(){return !!window.ConvertTle;});
    if (file.size > 16 * 1024 * 1024) throw new Error("Element files are limited to 16 MB.");
    return new Blob([window.ConvertTle(await file.text())], { type: "text/csv" });
  }
  if ((RNX255.includes(ext) || SP3255.includes(ext)) && target === "csv") {
    await loadLib("gnss-255","gnss.js?v=1",function(){return !!window.ConvertRinex;});
    if (file.size > 48 * 1024 * 1024) throw new Error("Navigation files are limited to 48 MB.");
    if (ext === "sp3") return new Blob([window.ConvertSp3(await file.text())], { type: "text/csv" });
    var rnx = window.ConvertRinex(await file.text());
    return { multi: [{ name: file.name.replace(/\.[^.]+$/, "") + "-" + rnx.kind + ".csv", blob: new Blob([rnx.text], { type: "text/csv" }) }], kind: "convert" };
  }
  if ((JDX256.includes(ext) && target === "extract") || (SPC256.includes(ext) && target === "csv")) {
    await loadLib("labspec-256","labspec.js?v=1",function(){return !!window.ConvertJcamp;});
    if (file.size > 32 * 1024 * 1024) throw new Error("Spectrum files are limited to 32 MB.");
    if (target === "csv") return new Blob([window.ConvertSpc(await file.arrayBuffer())], { type: "text/csv" });
    var jc = window.ConvertJcamp(await file.text()), jcStem = file.name.replace(/\.[^.]+$/, "");
    return { multi: jc.map(function(o){ return { name: jcStem + "-" + o.name, blob: new Blob([o.text], { type: "text/csv" }) }; }), kind: "extract" };
  }
  if (QVD257.includes(ext) && target === "csv") {
    await loadLib("qvd-257","qvd.js?v=1",function(){return !!window.ConvertQvd;});
    if (file.size > 64 * 1024 * 1024) throw new Error("QVD files are limited to 64 MB.");
    return new Blob([window.ConvertQvd(await file.arrayBuffer()).text], { type: "text/csv" });
  }
  if (ULG258.includes(ext) && target === "extract") {
    await loadLib("ulog-258","ulog.js?v=1",function(){return !!window.ConvertUlog;});
    if (file.size > 48 * 1024 * 1024) throw new Error("Flight logs are limited to 48 MB.");
    return { multi: extractFiles(window.ConvertUlog(await file.arrayBuffer())), kind: "extract" };
  }
  if (FCS259.includes(ext) && (target === "obj" || target === "stl-binary")) {
    await loadLib("ZIP", SRC_JSZIP, function(){ return !!window.JSZip; });
    await loadLib("fcstd-259","fcstd.js?v=1",function(){return !!window.ConvertFcstd;});
    if (file.size > 48 * 1024 * 1024) throw new Error("FreeCAD projects are limited to 48 MB.");
    var fcMesh = await fcstdMesh(await window.ConvertFcstd(file, window.JSZip));
    return new Blob([(target === "obj" ? Mesh.writeOBJ : Mesh.writeSTLbinary)(fcMesh)], {type: target === "obj" ? "text/plain" : "model/stl"});
  }
  if (MMD260.includes(ext) && target === "csv") {
    await loadLib("mmdb-260","mmdb.js?v=1",function(){return !!window.ConvertMmdb;});
    if (file.size > 96 * 1024 * 1024) throw new Error("Databases are limited to 96 MB.");
    return new Blob([window.ConvertMmdb(await file.arrayBuffer()).text], { type: "text/csv" });
  }
  if (MLX261.includes(ext) && target === "extract") {
    await loadLib("ZIP", SRC_JSZIP, function(){ return !!window.JSZip; });
    await loadLib("mlx-261","mlx.js?v=1",function(){return !!window.ConvertMlx;});
    if (file.size > 48 * 1024 * 1024) throw new Error("Live scripts are limited to 48 MB.");
    return { multi: extractFiles(await window.ConvertMlx(file, window.JSZip)), kind: "extract" };
  }
  if (PMT262.includes(ext) && target === "zip") {
    await loadLib("ZIP", SRC_JSZIP, function(){ return !!window.JSZip; });
    await loadLib("pmtiles-262","pmtiles.js?v=1",function(){return !!window.ConvertPmtiles;});
    if (file.size > 96 * 1024 * 1024) throw new Error("Map archives are limited to 96 MB.");
    var pmFiles = await window.ConvertPmtiles(await file.arrayBuffer(), 20000), pmZip = new window.JSZip();
    pmFiles.forEach(function(f){ pmZip.file(f.name, f.data); });
    return pmZip.generateAsync({ type: "blob" });
  }
  if (SAZ263.includes(ext) && (target === "har" || target === "csv")) {
    await loadLib("ZIP", SRC_JSZIP, function(){ return !!window.JSZip; });
    await loadLib("saz-263","saz.js?v=1",function(){return !!window.ConvertSaz;});
    if (file.size > 48 * 1024 * 1024) throw new Error("Session archives are limited to 48 MB.");
    return new Blob([await window.ConvertSaz(file, target, window.JSZip)], { type: target === "csv" ? "text/csv" : "application/json" });
  }
  if (OFD264.includes(ext) && target === "extract") {
    await loadLib("ZIP", SRC_JSZIP, function(){ return !!window.JSZip; });
    await loadLib("ofd-264","ofd.js?v=1",function(){return !!window.ConvertOfd;});
    if (file.size > 48 * 1024 * 1024) throw new Error("OFD documents are limited to 48 MB.");
    return { multi: extractFiles(await window.ConvertOfd(file, window.JSZip)), kind: "extract" };
  }
  if (GDB265.includes(ext) && target === "gpx") {
    await loadLib("gdb-265","gdb.js?v=1",function(){return !!window.ConvertGdb;});
    if (file.size > 48 * 1024 * 1024) throw new Error("GPS databases are limited to 48 MB.");
    return new Blob([window.ConvertGdb(await file.arrayBuffer())], { type: "application/gpx+xml" });
  }
  if (USR266.includes(ext) && target === "gpx") {
    await loadLib("usr-266","usr.js?v=1",function(){return !!window.ConvertUsr;});
    if (file.size > 48 * 1024 * 1024) throw new Error("GPS data files are limited to 48 MB.");
    return new Blob([window.ConvertUsr(await file.arrayBuffer())], { type: "application/gpx+xml" });
  }
  if (GTM267.includes(ext) && target === "gpx") {
    await loadLib("gtm-267","gtm.js?v=1",function(){return !!window.ConvertGtm;});
    if (file.size > 48 * 1024 * 1024) throw new Error("GPS data files are limited to 48 MB.");
    return new Blob([window.ConvertGtm(await file.arrayBuffer())], { type: "application/gpx+xml" });
  }
  if (CDL268.includes(ext) && (target === "extract" || (ext === "cc" && target === "cube"))) {
    await loadLib("cdl-268","cdl.js?v=1",function(){return !!window.ConvertCdl;});
    if (file.size > 4 * 1024 * 1024) throw new Error("Color correction files are limited to 4 MB.");
    var luts = window.ConvertCdl(await file.text());
    if (target === "cube") {
      if (luts.length !== 1) throw new Error("This .cc file holds several corrections. Rename it to .ccc to get one LUT for each.");
      return new Blob([luts[0].data], { type: "text/plain" });
    }
    return { multi: extractFiles(luts), kind: "extract" };
  }
  if (SBX270.includes(ext) && target === "gpx") {
    await loadLib("locosys-270","locosys.js?v=1",function(){return !!window.ConvertLocosys;});
    if (file.size > 48 * 1024 * 1024) throw new Error("GPS data files are limited to 48 MB.");
    return new Blob([window.ConvertLocosys(await file.arrayBuffer(), ext)], { type: "application/gpx+xml" });
  }
  if (MML272.includes(ext) && target === "tex") {
    await loadLib("mathml-272","mathml-tex.js?v=1",function(){return !!window.ConvertMathML;});
    if (ext === "odf") await loadLib("ZIP", SRC_JSZIP, function(){ return !!window.JSZip; });
    return window.ConvertMathML(file, ext);
  }
  if (SCR289.includes(ext) && targetsFor(ext).includes(target)) {
    if (ext !== "trelby") await loadLib("ZIP", SRC_JSZIP, function(){ return !!window.JSZip; });
    await loadLib("screenplay-273","screenplay.js?v=3",function(){return !!window.ConvertScreenplayFile;});
    return window.ConvertScreenplayFile(file,ext,target);
  }
  if (SCR273.includes(ext) && (target === "txt" || target === "fdx" || target === "fountain")) {
    await loadLib("screenplay-273","screenplay.js?v=3",function(){return !!window.ConvertScreenplay;});
    if (file.size > 8 * 1024 * 1024) throw new Error("Scripts are limited to 8 MB.");
    return new Blob([window.ConvertScreenplay(await file.text(), ext, target)], { type: target === "fdx" ? "application/xml" : "text/plain" });
  }
  if (TXP277.includes(ext) && (target === "md" || target === "extract")) {
    await loadLib("textpack-277","textpack.js?v=1",function(){return !!window.ConvertTextpack;});
    await loadLib("ZIP", SRC_JSZIP, function(){ return !!window.JSZip; });
    if (file.size > 96 * 1024 * 1024) throw new Error("TextBundle archives are limited to 96 MB.");
    var pack = await window.ConvertTextpack(await file.arrayBuffer(), target);
    return target === "md" ? pack.markdown : { multi: extractFiles(pack.entries), kind: "extract" };
  }
  if (IPS280.includes(ext) && target === "txt") {
    await loadLib("ips-280","ips.js?v=1",function(){return !!window.ConvertIps;});
    if (file.size > 16 * 1024 * 1024) throw new Error("Crash reports are limited to 16 MB.");
    return new Blob([window.ConvertIps(await file.text())], { type: "text/plain" });
  }
  if (PUB283.includes(ext) && (target === "txt" || (ext === "dita" && target === "md"))) {
    await loadLib("publishdoc-283","publishdoc.js?v=2",function(){return !!window.ConvertMif;});
    if (file.size > 48 * 1024 * 1024) throw new Error("These documents are limited to 48 MB.");
    var pubBytes = new Uint8Array(await file.arrayBuffer());
    var pubText = ext === "mif" ? window.ConvertMif(pubBytes) : ext === "dita" ? window.ConvertDita(pubBytes, target) : window.ConvertInCopy(pubBytes);
    return new Blob([pubText], { type: target === "md" ? "text/markdown" : "text/plain" });
  }
  if (XOJ285.includes(ext) && (target === "pdf" || target === "extract")) {
    await loadLib("xournal-285","xournal.js?v=1",function(){return !!window.ConvertXournal;});
    await loadLib("PDF", SRC_PDFJS, function(){ return !!window.pdfjsLib; });
    window.pdfjsLib.GlobalWorkerOptions.workerSrc = SRC_PDFJS_WORKER;
    if (file.size > 96 * 1024 * 1024) throw new Error("Note files are limited to 96 MB.");
    var notes = await window.ConvertXournal(await file.arrayBuffer(), target);
    return target === "pdf" ? notes : { multi: extractFiles(notes), kind: "extract" };
  }
  if (LYX287.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("lyx-287","lyx.js?v=2",function(){return !!window.ConvertLyx;});
    return window.ConvertLyx(file,ext,target);
  }
  if (NML290.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("nml-290","nml.js?v=1",function(){return !!window.ConvertNml;});
    var traktor = await window.ConvertNml(file, target);
    return target === "extract" ? { multi: extractFiles(traktor), kind: "extract" } : traktor;
  }
  if (FZZ291.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("ZIP", SRC_JSZIP, function(){ return !!window.JSZip; });
    await loadLib("fritzing-291","fritzing.js?v=2",function(){return !!window.ConvertFritzing;});
    return window.ConvertFritzing(file, target);
  }
  if (SOR293.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("sor-293","sor.js?v=2",function(){return !!window.ConvertSor;});
    return window.ConvertSor(file, target);
  }
  if (EPW294.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("epw-294","epw.js?v=2",function(){return !!window.ConvertEpw;});
    return window.ConvertEpw(file, target);
  }
  if (TRX295.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("trx-295","trx.js?v=2",function(){return !!window.ConvertTrx;});
    return window.ConvertTrx(file, target);
  }
  if (CUP296.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("cup-296","cup.js?v=1",function(){return !!window.ConvertCup;});
    return window.ConvertCup(file, target);
  }
  if (CPU297.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("cpuprofile-297","cpuprofile.js?v=2",function(){return !!window.ConvertCpuprofile;});
    return window.ConvertCpuprofile(file, target);
  }
  if (ABF298.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("abf-298","abf.js?v=2",function(){return !!window.ConvertAbf;});
    return window.ConvertAbf(file, target);
  }
  if (OSMPBF299.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("osmpbf-299","osmpbf.js?v=1",function(){return !!window.ConvertOsmPbf;});
    return window.ConvertOsmPbf(file, target);
  }
  if (UBX300.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("ubx-300","ubx.js?v=1",function(){return !!window.ConvertUbx;});
    return window.ConvertUbx(file, target);
  }
  if (MTZ301.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("mtz-301","mtz.js?v=1",function(){return !!window.ConvertMtz;});
    return window.ConvertMtz(file, target);
  }
  if (PYPROF302.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("pyprof-302","pyprof.js?v=1",function(){return !!window.ConvertPyprof;});
    return window.ConvertPyprof(file, target);
  }
  if (CDXML303.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("cdxml-303","cdxml.js?v=2",function(){return !!window.ConvertCdxml;});
    return window.ConvertCdxml(file, target);
  }
  if (OMNIC304.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("omnic-304","omnic.js?v=1",function(){return !!window.ConvertOmnic;});
    return window.ConvertOmnic(file, target);
  }
  if (WDF305.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("wdf-305","wdf.js?v=1",function(){return !!window.ConvertWdf;});
    return window.ConvertWdf(file, target);
  }
  if (PZFX306.includes(ext) && targetsFor(ext).includes(target)) {
    if (target === "xlsx") await loadLib("XLSX", SRC_XLSX, function(){ return !!window.XLSX; });
    await loadLib("pzfx-306","pzfx.js?v=1",function(){return !!window.ConvertPzfx;});
    return window.ConvertPzfx(file, target);
  }
  if (XRDML307.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("xrdml-307","xrdml.js?v=1",function(){return !!window.ConvertXrdml;});
    return window.ConvertXrdml(file, target);
  }
  if (TDMS308.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("tdms-308","tdms.js?v=1",function(){return !!window.ConvertTdms;});
    return window.ConvertTdms(file, target);
  }
  if (DM309.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("dmimg-309","dmimg.js?v=1",function(){return !!window.ConvertDm;});
    return window.ConvertDm(file, target);
  }
  if (FSA310.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("lab-119","seqlab.js?v=2",function(){return !!window.ConvertSeqLab;});
    return window.ConvertSeqLab(file, ext, target);
  }
  if (IBW311.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("ibw-311","ibw.js?v=2",function(){return !!window.ConvertIbw;});
    return window.ConvertIbw(file, target);
  }
  if (GWY312.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("gwy-312","gwy.js?v=1",function(){return !!window.ConvertGwy;});
    return window.ConvertGwy(file, target);
  }
  if (SPM313.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("spm-313","spm.js?v=1",function(){return !!window.ConvertSpm;});
    return window.ConvertSpm(file, target);
  }
  if (TOP314.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("wsxm-314","wsxm.js?v=1",function(){return !!window.ConvertWsxm;});
    return window.ConvertWsxm(file, target);
  }
  if (JPK315.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("jpk-315","jpk.js?v=1",function(){return !!window.ConvertJpk;});
    return window.ConvertJpk(file, target);
  }
  if (ASD316.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("asd-316","asd.js?v=1",function(){return !!window.ConvertAsd;});
    return window.ConvertAsd(file, target);
  }
  if (LIF317.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("lif-317","lif.js?v=1",function(){return !!window.ConvertLif;});
    return window.ConvertLif(file, target);
  }
  if (BIO318.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("biologic-318","biologic.js?v=1",function(){return !!window.ConvertBiologic;});
    return window.ConvertBiologic(file, ext, target);
  }
  if (NDAX319.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("ZIP", SRC_JSZIP, function(){ return !!window.JSZip; });
    await loadLib("ndax-319","ndax.js?v=1",function(){return !!window.ConvertNdax;});
    return window.ConvertNdax(file, target);
  }
  if (NDA320.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("nda-320","nda.js?v=1",function(){return !!window.ConvertNda;});
    return window.ConvertNda(file, target);
  }
  if (SXM321.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("sxm-321","sxm.js?v=1",function(){return !!window.ConvertSxm;});
    return window.ConvertSxm(file, target);
  }
  if (VMS322.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("vamas-322","vamas.js?v=1",function(){return !!window.ConvertVamas;});
    return window.ConvertVamas(file, target);
  }
  if (SIF323.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("sif-323","sif.js?v=1",function(){return !!window.ConvertSif;});
    return window.ConvertSif(file, target);
  }
  if (XRD324.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("ZIP", SRC_JSZIP, function(){ return !!window.JSZip; });
    await loadLib("xrdzip-324","xrdzip.js?v=1",function(){return !!window.ConvertXrdZip;});
    return window.ConvertXrdZip(file, target);
  }
  if (CZI325.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("czi-325","czi.js?v=1",function(){return !!window.ConvertCzi;});
    return window.ConvertCzi(file, target);
  }
  if (BLF326.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("blf-326","blf.js?v=1",function(){return !!window.ConvertBlf;});
    return window.ConvertBlf(file, target);
  }
  if (TLOG327.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("tlog-327","tlog.js?v=1",function(){return !!window.ConvertTlog;});
    return window.ConvertTlog(file, target);
  }
  if (IBT328.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("ibt-328","ibt.js?v=1",function(){return !!window.ConvertIbt;});
    return window.ConvertIbt(file, target);
  }
  if (MCAP329.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("mcap-329","mcap.js?v=1",function(){return !!window.ConvertMcap;});
    return window.ConvertMcap(file, target);
  }
  if (BAG330.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("mcap-329","mcap.js?v=1",function(){return !!window.ConvertMcap;});
    await loadLib("bag-330","bag.js?v=1",function(){return !!window.ConvertBag;});
    return window.ConvertBag(file, target);
  }
  if (MF4331.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("mf4-331","mf4.js?v=1",function(){return !!window.ConvertMf4;});
    return window.ConvertMf4(file, target);
  }
  if (LVM332.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("lvm-332","lvm.js?v=1",function(){return !!window.ConvertLvm;});
    return window.ConvertLvm(file, target);
  }
  if (ATF333.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("atf-333","atf.js?v=1",function(){return !!window.ConvertAtf;});
    return window.ConvertAtf(file, target);
  }
  if (XDF334.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("xdf-334","xdf.js?v=1",function(){return !!window.ConvertXdf;});
    return window.ConvertXdf(file, target);
  }
  if (DCD335.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("dcd-335","dcd.js?v=1",function(){return !!window.ConvertDcd;});
    return window.ConvertDcd(file, target);
  }
  if (XTC336.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("xtc-336","xtc.js?v=1",function(){return !!window.ConvertXtc;});
    return window.ConvertXtc(file, target);
  }
  if (TRR337.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("trr-337","trr.js?v=1",function(){return !!window.ConvertTrr;});
    return window.ConvertTrr(file, target);
  }
  if (PXP338.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("ibw-311","ibw.js?v=2",function(){return !!window.ConvertIbw;});
    await loadLib("pxp-338","pxp.js?v=1",function(){return !!window.ConvertPxp;});
    return window.ConvertPxp(file, target);
  }
  if (OMV339.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("ZIP", SRC_JSZIP, function(){ return !!window.JSZip; });
    await loadLib("omv-339","omv.js?v=1",function(){return !!window.ConvertOmv;});
    return window.ConvertOmv(file, target);
  }
  if (JASP340.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("ZIP", SRC_JSZIP, function(){ return !!window.JSZip; });
    await loadLib("jasp-340","jasp.js?v=1",function(){return !!window.ConvertJasp;});
    var SQL340 = await emscriptenLoad("sqljs", SRC_SQLJS, SRC_SQLJS_WASM, "initSqlJs", null, "database");
    return window.ConvertJasp(file, target, SQL340);
  }
  if (GDF341.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("gdf-341","gdf.js?v=1",function(){return !!window.ConvertGdf;});
    return window.ConvertGdf(file, target);
  }
  if (SPE342.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("pispe-342","pispe.js?v=1",function(){return !!window.ConvertPiSpe;});
    return window.ConvertPiSpe(file, target);
  }
  if (WXMX343.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("ZIP", SRC_JSZIP, function(){ return !!window.JSZip; });
    await loadLib("wxmx-343","wxmx.js?v=1",function(){return !!window.ConvertWxmx;});
    return window.ConvertWxmx(file, target);
  }
  if (NCNT344.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("neurocnt-344","neurocnt.js?v=1",function(){return !!window.ConvertNeuroCnt;});
    return window.ConvertNeuroCnt(file, target);
  }
  if (SET345.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("eeglab-345","eeglab.js?v=1",function(){return !!window.ConvertEeglab;});
    return window.ConvertEeglab(file, target);
  }
  if (FGB346.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("fgb-346","fgb.js?v=1",function(){return !!window.ConvertFgb;});
    return window.ConvertFgb(file, target);
  }
  if (GNC347.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("gnucash-347","gnucash.js?v=1",function(){return !!window.ConvertGnucash;});
    return window.ConvertGnucash(file, target);
  }
  if (MPX348.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("mpx-348","mpx.js?v=1",function(){return !!window.ConvertMpx;});
    return window.ConvertMpx(file, target);
  }
  if (ONE349.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("ZIP", SRC_JSZIP, function(){ return !!window.JSZip; });
    await loadLib("onepux-349","onepux.js?v=1",function(){return !!window.ConvertOnepux;});
    return window.ConvertOnepux(file, target);
  }
  if (GIB350.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("gorec-350","gorec.js?v=1",function(){return !!window.ConvertGoRec;});
    return window.ConvertGoRec(file, target);
  }
  if (ABA351.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("aba-351","aba.js?v=1",function(){return !!window.ConvertAba;});
    return window.ConvertAba(file, target);
  }
  if (GDZ352.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("ZIP", SRC_JSZIP, function(){ return !!window.JSZip; });
    await loadLib("gdz-352","gdz.js?v=1",function(){return !!window.ConvertGdz;});
    return window.ConvertGdz(file, target, function(f,t){return convertFile(f,"ged",t);});
  }
  if (CHO353.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("chordpro-353","chordpro.js?v=1",function(){return !!window.ConvertChordPro;});
    return window.ConvertChordPro(file, target);
  }
  if (ZPL354.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("zpl-354","zpl.js?v=1",function(){return !!window.ConvertZpl;});
    return window.ConvertZpl(file, target);
  }
  if (FEN355.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("fen-355","fen.js?v=1",function(){return !!window.ConvertFen;});
    return window.ConvertFen(file, target);
  }
  if (HPG356.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("hpgl-356","hpgl.js?v=1",function(){return !!window.ConvertHpgl;});
    return window.ConvertHpgl(file, target);
  }
  if (ACQ357.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("acq-357","acq.js?v=1",function(){return !!window.ConvertAcq;});
    return window.ConvertAcq(file, target);
  }
  if (AXG358.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("axograph-358","axograph.js?v=1",function(){return !!window.ConvertAxograph;});
    return window.ConvertAxograph(file, target);
  }
  if (DEM359.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("usgsdem-359","usgsdem.js?v=1",function(){return !!window.ConvertUsgsDem;});
    return window.ConvertUsgsDem(file, target);
  }
  if (MCC360.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("mcc-360","mcc.js?v=1",function(){return !!window.ConvertMcc;});
    return window.ConvertMcc(file, target, function(f,t){return convertFile(f,"scc",t);});
  }
  if (HRM362.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("training-361","training.js?v=1",function(){return !!window.ConvertTraining;});
    return window.ConvertTraining(file, target);
  }
  if (PWX361.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("training-361","training.js?v=1",function(){return !!window.ConvertTraining;});
    return window.ConvertTraining(file, target);
  }
  if (SML363.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("watchlog-363","watchlog.js?v=1",function(){return !!window.ConvertWatchLog;});
    return window.ConvertWatchLog(file, target);
  }
  if (ERG365.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("trainer-364","trainer.js?v=1",function(){return !!window.ConvertTrainer;});
    return window.ConvertTrainer(file, target);
  }
  if (ZWO364.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("trainer-364","trainer.js?v=1",function(){return !!window.ConvertTrainer;});
    return window.ConvertTrainer(file, target);
  }
  if (SLF366.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("sigma-366","sigma.js?v=1",function(){return !!window.ConvertSigma;});
    return window.ConvertSigma(file, target);
  }
  if (JWT367.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("jwt-367","jwt.js?v=1",function(){return !!window.ConvertJwt;});
    return window.ConvertJwt(file, target);
  }
  if (GDS368.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("gds-368","gds.js?v=1",function(){return !!window.ConvertGds;});
    return window.ConvertGds(file, target);
  }
  if (TFS369.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("tfstate-369","tfstate.js?v=1",function(){return !!window.ConvertTfstate;});
    return window.ConvertTfstate(file, target);
  }
  if (OVF371.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("ovf-371","ovf.js?v=1",function(){return !!window.ConvertOvf;});
    return window.ConvertOvf(file, target);
  }
  if (ION372.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("ion-372","ion.js?v=1",function(){return !!window.ConvertIon;});
    return window.ConvertIon(file, target);
  }
  if (PGP373.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("pgp-373","pgp.js?v=1",function(){return !!window.ConvertPgp;});
    return window.ConvertPgp(file, target);
  }
  if (TOR374.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("pickle-104","pickle.js?v=2",function(){return !!window.ConvertPickle;});
    await loadLib("torchfile-374","torchfile.js?v=1",function(){return !!window.ConvertTorch;});
    return window.ConvertTorch(file, target);
  }
  if (PRO375.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("protoschema-375","protoschema.js?v=1",function(){return !!window.ConvertProto;});
    return window.ConvertProto(file, target);
  }
  if (TFV376.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("tfvars-376","tfvars.js?v=1",function(){return !!window.ConvertTfvars;});
    return window.ConvertTfvars(file, target);
  }
  if (DMP377.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("minidump-377","minidump.js?v=1",function(){return !!window.ConvertMinidump;});
    return window.ConvertMinidump(file, target);
  }
  if (HCL378.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("hcl-378","hcl.js?v=1",function(){return !!window.ConvertHcl;});
    return window.ConvertHcl(file, target);
  }
  if (RDF379.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("n3-379","n3-lib.js?v=1",function(){return !!window.N3;});
    await loadLib("rdf-438","rdf.js?v=2",function(){return !!window.ConvertRdf;});
    return window.ConvertRdf(file, target);
  }
  if (WSM380.includes(ext) && targetsFor(ext).includes(target)) {
    if (target === "wat") await loadLib("wabt-380","wabt-lib.js?v=1",function(){return !!window.WabtModule;});
    await loadLib("wasm2wat-380","wasm2wat.js?v=1",function(){return !!window.ConvertWasm;});
    return window.ConvertWasm(file, target);
  }
  if (MMD381.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("mermaid-381","mermaid-lib.js?v=1",function(){return !!window.mermaid;});
    await loadLib("diagram-381","diagram.js?v=1",function(){return !!window.ConvertMermaid;});
    return window.ConvertMermaid(file, target);
  }
  if (OBJ382.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("objfile-382","objfile.js?v=1",function(){return !!window.ConvertObjectFile;});
    return window.ConvertObjectFile(file, target);
  }
  if (GQL383.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("gqlschema-383","gqlschema.js?v=1",function(){return !!window.ConvertGraphql;});
    return window.ConvertGraphql(file, target);
  }
  if (JVC384.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("javaclass-384","javaclass.js?v=1",function(){return !!window.ConvertJavaClass;});
    return window.ConvertJavaClass(file, target);
  }
  if (DEX385.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("dex-385","dex.js?v=1",function(){return !!window.ConvertDex;});
    return window.ConvertDex(file, target);
  }
  if (AVS386.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("avsc-386","avsc.js?v=1",function(){return !!window.ConvertAvsc;});
    return window.ConvertAvsc(file, target);
  }
  if (THR387.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("thrift-387","thrift.js?v=1",function(){return !!window.ConvertThrift;});
    return window.ConvertThrift(file, target);
  }
  if (BPM388.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("bpmn-388","bpmn.js?v=1",function(){return !!window.ConvertBpmn;});
    return window.ConvertBpmn(file, target);
  }
  if (CST389.includes(ext) && targetsFor(ext).includes(target)) {
    if (target === "gif") await loadLib("GIF", SRC_OMGGIF, function(){ return !!(window.omggif || window.GifWriter); });
    await loadLib("asciinema-389","asciinema.js?v=1",function(){return !!window.ConvertCast;});
    return window.ConvertCast(file, target);
  }
  if (SNP390.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("touchstone-390","touchstone.js?v=1",function(){return !!window.ConvertTouchstone;});
    return window.ConvertTouchstone(file, target);
  }
  if (TFL391.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("tflite-391","tflite.js?v=1",function(){return !!window.ConvertTflite;});
    return window.ConvertTflite(file, target);
  }
  if (BCT392.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("beancount-392","beancount.js?v=1",function(){return !!window.ConvertBeancount;});
    return window.ConvertBeancount(file, target);
  }
  if (DMN393.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("dmn-393","dmn.js?v=1",function(){return !!window.ConvertDmn;});
    return window.ConvertDmn(file, target);
  }
  if (VMF394.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("vmf-394","vmf.js?v=1",function(){return !!window.ConvertVmf;});
    return window.ConvertVmf(file, target);
  }
  if (SVM395.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("libsvm-395","libsvm.js?v=1",function(){return !!window.ConvertLibsvm;});
    return window.ConvertLibsvm(file, target);
  }
  if (WKB396.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("wkb-396","wkb.js?v=1",function(){return !!window.ConvertWkb;});
    return window.ConvertWkb(file, target);
  }
  if (KFP397.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("footprint-397","footprint.js?v=1",function(){return !!window.ConvertFootprint;});
    return window.ConvertFootprint(file, target);
  }
  if (KSY398.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("kisymbol-398","kisymbol.js?v=1",function(){return !!window.ConvertKsym;});
    return window.ConvertKsym(file, target);
  }
  if (SVA400.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("ZIP", SRC_JSZIP, function(){ return !!window.JSZip; });
    if (target === "gif") await loadLib("GIF", SRC_OMGGIF, function(){ return !!(window.omggif || window.GifWriter); });
    await loadLib("svgaanim-400","svgaanim.js?v=1",function(){return !!window.ConvertSvgaAnim;});
    return window.ConvertSvgaAnim(file, target, gifQuantize);
  }
  if (CLF401.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("lut-78","lut.js?v=5",function(){return !!window.ConvertLut;});
    await loadLib("clf-401","clf.js?v=1",function(){return !!window.ConvertClf;});
    return window.ConvertClf(file, target);
  }
  if (ANN403.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("annot-403","annot.js?v=2",function(){return !!window.ConvertAnnot;});
    return window.ConvertAnnot(file, target);
  }
  if (ACV404.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("lut-78","lut.js?v=5",function(){return !!window.ConvertLut;});
    await loadLib("acv-404","acv.js?v=1",function(){return !!window.ConvertAcv;});
    return window.ConvertAcv(file, target);
  }
  if (QM405.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("qtqm-405","qtqm.js?v=1",function(){return !!window.ConvertQtQm;});
    return window.ConvertQtQm(file, target);
  }
  if (XB406.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("xbin-406","xbin.js?v=1",function(){return !!window.ConvertXbin;});
    return window.ConvertXbin(file, target);
  }
  if (GBR407.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("gts-407","gerber-to-svg.min.js?v=1",function(){return !!window.__gts;});
    await loadLib("gerber-407","gerber.js?v=1",function(){return !!window.ConvertGerber;});
    return window.ConvertGerber(file, target);
  }
  if (MAN408.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("manpage-408","manpage.js?v=1",function(){return !!window.ConvertMan;});
    return window.ConvertMan(file, target);
  }
  if (H2411.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("hydrogen-411","hydrogen.js?v=1",function(){return !!window.ConvertHydrogen;});
    return window.ConvertHydrogen(file, target);
  }
  if (SMP413.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("sampler-413","sampler.js?v=1",function(){return !!window.ConvertSampler;});
    return window.ConvertSampler(file, target);
  }
  if (WSZ415.includes(ext) && targetsFor(ext).includes(target)) {
    if(target==="extract")return extractZip(file);
    await loadLib("ZIP",SRC_JSZIP,function(){return !!window.JSZip;});
    await loadLib("winamp-415","winamp.js?v=1",function(){return !!window.ConvertWinamp;});
    return window.ConvertWinamp(file, target);
  }
  if (RES416.includes(ext) && targetsFor(ext).includes(target)) {
    if(target==="extract")return extractZip(file);
    await loadLib("ZIP",SRC_JSZIP,function(){return !!window.JSZip;});
    await loadLib("resin-416","resin.js?v=2",function(){return !!window.ConvertResin;});
    return window.ConvertResin(file, target);
  }
  if (UOF418.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("uof-418","uof.js?v=1",function(){return !!window.ConvertUof;});
    return window.ConvertUof(file, target);
  }
  if (RAS419.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("oldraster-419","oldraster.js?v=1",function(){return !!window.ConvertOldRaster;});
    return window.ConvertOldRaster(file, target);
  }
  if (TIV422.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("ti-tokens-149","ti-tokens.js?v=1",function(){return !!window.TI_TOKENS;});
    await loadLib("tivar-422","tivar.js?v=1",function(){return !!window.ConvertTiVar;});
    return window.ConvertTiVar(file, target);
  }
  if (CAN423.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("candb-423","candb.js?v=2",function(){return !!window.ConvertCanDb;});
    return window.ConvertCanDb(file, target);
  }
  if (SRV424.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("survey-424","survey.js?v=1",function(){return !!window.ConvertSurvey;});
    return window.ConvertSurvey(file, target);
  }
  if (FDF425.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("formdata-425","formdata.js?v=1",function(){return !!window.ConvertFormData;});
    return window.ConvertFormData(file, target);
  }
  if (REC426.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("recordings-426","recordings.js?v=1",function(){return !!window.ConvertRecording;});
    return window.ConvertRecording(file, target);
  }
  if (MARC427.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("marc-427","marc.js?v=1",function(){return !!window.ConvertLibraryMarc;});
    return window.ConvertLibraryMarc(file, target);
  }
  if (DEP428.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("deplist-428","deplist.js?v=1",function(){return !!window.ConvertDepList;});
    return window.ConvertDepList(file, target);
  }
  if (LOCK429.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("lockfile-429","lockfile.js?v=1",function(){return !!window.ConvertLockFile;});
    return window.ConvertLockFile(file, target);
  }
  if (PBT430.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("textproto-430","textproto.js?v=1",function(){return !!window.ConvertTextProto;});
    return window.ConvertTextProto(file, target);
  }
  if (KDL431.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("kdl-ron-431","kdl-ron.js?v=1",function(){return !!window.ConvertKdlRon;});
    return window.ConvertKdlRon(file, target);
  }
  if (PYC432.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("pyc-432","pyc.js?v=1",function(){return !!window.ConvertPyc;});
    return window.ConvertPyc(file, target);
  }
  if (HOC434.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("hocon-434","hocon.js?v=1",function(){return !!window.ConvertHocon;});
    return window.ConvertHocon(file, target);
  }
  if (FEM436.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("femesh-437","femesh.js?v=2",function(){return !!window.ConvertFemMesh;});
    return window.ConvertFemMesh(file, target);
  }
  if (NGC439.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("toolpath-439","toolpath.js?v=1",function(){return !!window.ConvertToolpath;});
    return window.ConvertToolpath(file, target);
  }
  if (SPL440.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("splats-440","splats.js?v=1",function(){return !!window.ConvertSplat;});
    return window.ConvertSplat(file, target);
  }
  if (PRP441.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("prproj-441","prproj.js?v=1",function(){return !!window.ConvertPrproj;});
    return window.ConvertPrproj(file, target);
  }
  if (PBX442.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("pbxproj-442","pbxproj.js?v=1",function(){return !!window.ConvertPbxproj;});
    return window.ConvertPbxproj(file, target);
  }
  if (ZON443.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("zonefile-443","zonefile.js?v=1",function(){return !!window.ConvertZone;});
    return window.ConvertZone(file, target);
  }
  if (CFF444.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("YAML",SRC_JSYAML,function(){return !!window.jsyaml;});
    await loadLib("cff-444","cff.js?v=1",function(){return !!window.ConvertCff;});
    return window.ConvertCff(file, target);
  }
  if (PSM445.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("prisma-445","prisma.js?v=1",function(){return !!window.ConvertPrisma;});
    return window.ConvertPrisma(file, target);
  }
  if (DBM446.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("dbml-446","dbml.js?v=1",function(){return !!window.ConvertDbml;});
    return window.ConvertDbml(file, target);
  }
  if (MLK447.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("metalink-447","metalink.js?v=1",function(){return !!window.ConvertMetalink;});
    return window.ConvertMetalink(file, target);
  }
  if (AVD448.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("avdl-448","avdl.js?v=1",function(){return !!window.ConvertAvdl;});
    return window.ConvertAvdl(file, target);
  }
  if (XSD449.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("xsd-449","xsd.js?v=1",function(){return !!window.ConvertXsd;});
    return window.ConvertXsd(file, target);
  }
  if (LDF450.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("lefdef-450","lefdef.js?v=1",function(){return !!window.ConvertLefDef;});
    return window.ConvertLefDef(file, target);
  }
  if (FBS451.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("fbs-451","fbs.js?v=1",function(){return !!window.ConvertFbs;});
    return window.ConvertFbs(file, target);
  }
  if (SUM452.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("checksums-452","checksums.js?v=1",function(){return !!window.ConvertChecksums;});
    return window.ConvertChecksums(file, target);
  }
  if (MWB453.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("ZIP", SRC_JSZIP, function(){ return !!window.JSZip; });
    await loadLib("mwb-453","mwb.js?v=1",function(){return !!window.ConvertMwb;});
    return window.ConvertMwb(file, target);
  }
  if (PRM454.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("prom-metrics-454","prom-metrics.js?v=1",function(){return !!window.ConvertPromMetrics;});
    return window.ConvertPromMetrics(file, target);
  }
  if (IPC455.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("ipc356-455","ipc356.js?v=1",function(){return !!window.ConvertIpc356;});
    return window.ConvertIpc356(file, target);
  }
  if (SLX456.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("ZIP", SRC_JSZIP, function(){ return !!window.JSZip; });
    await loadLib("slx-456","slx.js?v=1",function(){return !!window.ConvertSlx;});
    return window.ConvertSlx(file, target);
  }
  if (CPN457.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("capnp-schema-457","capnp-schema.js?v=1",function(){return !!window.ConvertCapnp;});
    return window.ConvertCapnp(file, target);
  }
  if (SEC458.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("security-events-458","security-events.js?v=1",function(){return !!window.ConvertSecurityEvents;});
    return window.ConvertSecurityEvents(file, target);
  }
  if (CLZ459.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("ZIP", SRC_JSZIP, function(){ return !!window.JSZip; });
    await loadLib("calibre-zip-459","calibre-zip.js?v=1",function(){return !!window.ConvertCalibreZip;});
    return window.ConvertCalibreZip(file, target);
  }
  if (QMG460.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("quantum-geometry-460","quantum-geometry.js?v=1",function(){return !!window.ConvertQuantumGeometry;});
    return window.ConvertQuantumGeometry(file, target);
  }
  if (SNG461.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("snapgene-461","snapgene.js?v=1",function(){return !!window.ConvertSnapGene;});
    return window.ConvertSnapGene(file, target);
  }
  if (ATM462.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("atomistic-462","atomistic.js?v=2",function(){return !!window.ConvertAtomistic;});
    return window.ConvertAtomistic(file, target);
  }
  if (SHX464.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("shelx-464","shelx.js?v=1",function(){return !!window.ConvertShelx;});
    return window.ConvertShelx(file, target);
  }
  if (KVL466.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("keyvalue-logs-466","keyvalue-logs.js?v=1",function(){return !!window.ConvertKeyValueLogs;});
    return window.ConvertKeyValueLogs(file, target);
  }
  if (LVP467.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("ZIP", SRC_JSZIP, function(){ return !!window.JSZip; });
    await loadLib("livephoto-467","livephoto.js?v=1",function(){return !!window.ConvertLivePhoto;});
    return window.ConvertLivePhoto(file, target, convertFile);
  }
  if (FLM470.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("filmlog-470","filmlog.js?v=1",function(){return !!window.ConvertFilmLog;});
    return window.ConvertFilmLog(file, target);
  }
  if (OC471.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("oldcontacts-471","oldcontacts.js?v=1",function(){return !!window.ConvertOldContacts;});
    return window.ConvertOldContacts(file, target);
  }
  if (SL473.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("smalllists-473","smalllists.js?v=1",function(){return !!window.ConvertSmallLists;});
    return window.ConvertSmallLists(file, target);
  }
  if (EVT474.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("evtlog-474","evtlog.js?v=1",function(){return !!window.ConvertEvtLog;});
    return window.ConvertEvtLog(file, target);
  }
  if (WXL475.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("wxl-475","wxl.js?v=1",function(){return !!window.ConvertWxl;});
    return window.ConvertWxl(file, target);
  }
  if (SML476.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("smile-476","smile.js?v=1",function(){return !!window.ConvertSmile;});
    return window.ConvertSmile(file, target);
  }
  if (KT2477.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("ktx2-477","ktx2.js?v=1",function(){return !!window.ConvertKtx2;});
    if (target === "zip") await loadLib("ZIP", SRC_JSZIP, function(){ return !!window.JSZip; });
    return window.ConvertKtx2(file, target);
  }
  if (DIM478.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("dimacs-478","dimacs.js?v=1",function(){return !!window.ConvertDimacs;});
    return window.ConvertDimacs(file, target);
  }
  if (QBSP479.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("quakebsp-479","quakebsp.js?v=1",function(){return !!window.ConvertQuakeBsp;});
    return window.ConvertQuakeBsp(file, target);
  }
  if (USF480.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("usf-480","usf.js?v=1",function(){return !!window.ConvertUsf;});
    return window.ConvertUsf(file, target);
  }
  if (XRAW481.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("xraw-481","xraw.js?v=1",function(){return !!window.ConvertXraw;});
    return window.ConvertXraw(file, target);
  }
  if (BCF482.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("bcf-482","bcf.js?v=1",function(){return !!window.ConvertBcf;});
    return window.ConvertBcf(file, target);
  }
  if (A3M483.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("a3m-483","a3m.js?v=1",function(){return !!window.ConvertA3m;});
    return window.ConvertA3m(file, target);
  }
  if (MBZ484.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("mbz-484","mbz.js?v=1",function(){return !!window.ConvertMbz;});
    await loadLib("ZIP", SRC_JSZIP, function(){ return !!window.JSZip; });
    return window.ConvertMbz(file, target);
  }
  if (CAMT485.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("camt-485","camt.js?v=1",function(){return !!window.ConvertCamt;});
    return window.ConvertCamt(file, target);
  }
  if (ISF486.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("isf-486","isf.js?v=1",function(){return !!window.ConvertIsf;});
    return window.ConvertIsf(file, target);
  }
  if (GIFT487.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("quizgift-487","quizgift.js?v=1",function(){return !!window.ConvertQuizGift;});
    return window.ConvertQuizGift(file, target);
  }
  if (TZX488.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("tzx-488","tzx.js?v=1",function(){return !!window.ConvertTzx;});
    return window.ConvertTzx(file, target);
  }
  if (BBC489.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("beebdisc-489","beebdisc.js?v=1",function(){return !!window.ConvertBeebDisc;});
    if (target === "zip") await loadLib("ZIP", SRC_JSZIP, function(){ return !!window.JSZip; });
    return window.ConvertBeebDisc(file, target);
  }
  if (NES490.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("nesrom-490","nesrom.js?v=1",function(){return !!window.ConvertNesRom;});
    return window.ConvertNesRom(file, target);
  }
  if (OLM491.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("olm-491","olm.js?v=1",function(){return !!window.ConvertOlm;});
    await loadLib("ZIP", SRC_JSZIP, function(){ return !!window.JSZip; });
    return window.ConvertOlm(file, target);
  }
  if (ZX492.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("zxdisk-492","zxdisk.js?v=1",function(){return !!window.ConvertZxDisk;});
    if (target === "zip") await loadLib("ZIP", SRC_JSZIP, function(){ return !!window.JSZip; });
    return window.ConvertZxDisk(file, target);
  }
  if (D88493.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("d88-493","d88.js?v=1",function(){return !!window.ConvertD88;});
    return window.ConvertD88(file, target);
  }
  if (HFE494.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("hfe-494","hfe.js?v=1",function(){return !!window.ConvertHfe;});
    return window.ConvertHfe(file, target);
  }
  if (TAB495.includes(ext) && targetsFor(ext).includes(target)) {
    if (/x$/.test(ext)) await loadLib("ZIP", SRC_JSZIP, function(){ return !!window.JSZip; });
    await loadLib("tableau-495","tableau.js?v=1",function(){return !!window.ConvertTableau;});
    return window.ConvertTableau(file, target);
  }
  if (MAF496.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("maf-496","maf.js?v=1",function(){return !!window.ConvertMaf;});
    return window.ConvertMaf(file, target);
  }
  if (SCF497.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("scf-497","scf.js?v=1",function(){return !!window.ConvertScf;});
    return window.ConvertScf(file, target);
  }
  if (DFU499.includes(ext) && targetsFor(ext).includes(target)) {
    if (target === "zip") await loadLib("ZIP", SRC_JSZIP, function(){ return !!window.JSZip; });
    await loadLib("dfu-499","dfu.js?v=1",function(){return !!window.ConvertDfu;});
    return window.ConvertDfu(file, target);
  }
  if (APKS500.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("ZIP", SRC_JSZIP, function(){ return !!window.JSZip; });
    await loadLib("apkset-500","apkset.js?v=1",function(){return !!window.ConvertApkSet;});
    return window.ConvertApkSet(file, target);
  }
  if (SR501.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("ZIP", SRC_JSZIP, function(){ return !!window.JSZip; });
    await loadLib("sigrok-501","sigrok.js?v=1",function(){return !!window.ConvertSigrok;});
    return window.ConvertSigrok(file, target);
  }
  if (RXN502.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("rxn-502","rxn.js?v=1",function(){return !!window.ConvertRxn;});
    return window.ConvertRxn(file, target);
  }
  if (PHD503.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("phd-503","phd.js?v=1",function(){return !!window.ConvertPhd;});
    return window.ConvertPhd(file, target);
  }
  if (MAE504.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("mae-504","mae.js?v=1",function(){return !!window.ConvertMae;});
    return window.ConvertMae(file, target);
  }
  if (GME505.includes(ext) && targetsFor(ext).includes(target)) {
    if (target === "zip") await loadLib("ZIP", SRC_JSZIP, function(){ return !!window.JSZip; });
    await loadLib("gme-core","gme-core.js?v=1",function(){return !!window.createGmeCore;});
    await loadLib("gme-505","gme.js?v=2",function(){return !!window.ConvertGme;});
    return window.ConvertGme(file, target, ext);
  }
  if (YM507.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("ym-core","ym-core.js?v=1",function(){return !!window.createYmCore;});
    await loadLib("ym-507","ym.js?v=1",function(){return !!window.ConvertYm;});
    return window.ConvertYm(file, target);
  }
  if (HVL508.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("hvl-core","hvl-core.js?v=1",function(){return !!window.createHvlCore;});
    await loadLib("hvl-508","hvl.js?v=1",function(){return !!window.ConvertHvl;});
    return window.ConvertHvl(file, target);
  }
  if (MSI227.includes(ext) && target === "extract") {
    await loadLib("XLSX", SRC_XLSX, function(){ return !!window.XLSX; });
    await loadLib("msi-227","msi.js?v=1",function(){return !!window.ConvertMsi;});
    var msiFiles = await window.ConvertMsi(file, window.XLSX.CFB, function(cab){ return sevenZConvert(cab, _progressCb, true); });
    return { multi: extractFiles(msiFiles), kind: "extract" };
  }
  if ((WPD225.includes(ext) || WKS226.includes(ext) || CWK230.includes(ext) || HLP232.includes(ext) || VSD233.includes(ext)) && targetsFor(ext).includes(target)) {
    var wpText;
    if (VSD233.includes(ext)) {
      await loadLib("XLSX", SRC_XLSX, function(){ return !!window.XLSX; });
      await loadLib("vsd-233","vsd.js?v=1",function(){return !!window.ConvertVsd;});
      wpText = await window.ConvertVsd(file, window.XLSX.CFB);
    } else if (HLP232.includes(ext)) {
      await loadLib("hlp-232","hlp.js?v=1",function(){return !!window.ConvertHlp;});
      wpText = await window.ConvertHlp(file);
    } else if (CWK230.includes(ext)) {
      await loadLib("claris-230","clarisworks.js?v=1",function(){return !!window.ConvertClarisWorks;});
      wpText = await window.ConvertClarisWorks(file);
    } else if (ext === "wps") {
      await loadLib("XLSX", SRC_XLSX, function(){ return !!window.XLSX; });
      await loadLib("works-226","works.js?v=226",function(){return !!window.ConvertWorks;});
      wpText = await window.ConvertWorks(file, window.XLSX.CFB);
    } else {
      await loadLib("wpd-225","wordperfect.js?v=225",function(){return !!window.ConvertWordPerfect;});
      wpText = await window.ConvertWordPerfect(file);
    }
    if (target === "txt") return wpText;
    return convertFile(new File([wpText], file.name.replace(/\.[^.]+$/, "") + ".txt"), "txt", "docx");
  }
  if (USD216.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("usd-216","usdz.js?v=216",function(){return !!window.ConvertUsd;});
    return window.ConvertUsd(file, ext, target);
  }
  if (TYPE1214.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("opentype-214","https://cdn.jsdelivr.net/npm/opentype.js@1.3.4/dist/opentype.min.js",function(){return !!window.opentype;});
    await loadLib("type1-214","type1.js?v=214",function(){return !!window.ConvertType1;});
    return window.ConvertType1(file);
  }
  if (FAX213.includes(ext) && targetsFor(ext).includes(target)) {
    if (ext !== "six" && ext !== "sixel") await loadLib("UTIF", SRC_UTIF, function(){ return !!window.UTIF; });
    await loadLib("fax-213","fax.js?v=213",function(){return !!window.ConvertFaxImage;});
    return window.ConvertFaxImage(file, ext);
  }
  if (JNG209.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("jng-209","jng.js?v=209",function(){return !!window.ConvertJng;});
    return window.ConvertJng(file);
  }
  if (PDN208.includes(ext) && targetsFor(ext).includes(target)) {
    if (target === "zip") await loadLib("ZIP", SRC_JSZIP, function(){ return !!window.JSZip; });
    await loadLib("pdn-208","pdn.js?v=208",function(){return !!window.ConvertPdn;});
    return window.ConvertPdn(file, target);
  }
  if (OLDSAMP207.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("oldsamp-207","oldsamp.js?v=207",function(){return !!window.ConvertOldSample;});
    return window.ConvertOldSample(file, ext);
  }
  if (OLDPIX206.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("oldpix-206","oldpix.js?v=206",function(){return !!window.ConvertOldPicture;});
    return window.ConvertOldPicture(file, ext);
  }
  if (GTEX200.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("gametex-200","gametex.js?v=200",function(){return !!window.ConvertGameTex;});
    return window.ConvertGameTex(file, ext);
  }
  if (XNB198.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("xnb-codec-198","xnb-codec.js?v=198",function(){return !!window.XnbCodec;});
    await loadLib("xnb-198","xnb.js?v=198",function(){return !!window.ConvertXnb;});
    return window.ConvertXnb(file, target);
  }
  if (PAK197.includes(ext) && targetsFor(ext).includes(target)) {
    await Promise.all([loadLib("ZIP",SRC_JSZIP,function(){return !!window.JSZip;}),loadLib("gamearc-197","gamearc.js?v=203",function(){return !!window.ConvertGameArc;})]);
    return window.ConvertGameArc(file, ext, _progressCb);
  }
  if (DUMP196.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("diskdump-196","diskdump.js?v=196",function(){return !!window.ConvertDiskDump;});
    return window.ConvertDiskDump(file, ext);
  }
  if (GNUM178.includes(ext) && targetsFor(ext).includes(target)) {
    if (target === "xlsx") await loadLib("spreadsheet",SRC_XLSX,function(){return !!window.XLSX;});
    await loadLib("gnumeric-178","gnumeric.js?v=1",function(){return !!window.ConvertGnumeric;});
    return window.ConvertGnumeric(file, target);
  }
  if (ABR106.includes(ext) && target === "zip") {
    await loadLib("ZIP",SRC_JSZIP,function(){return !!window.JSZip;});
    await loadLib("abr-106","abr.js?v=1",function(){return !!window.ConvertAbr;});
    return window.ConvertAbr(file);
  }
  if (ILBM107.includes(ext) && target === "png") {
    await loadLib("ilbm-107","ilbm.js?v=1",function(){return !!window.ConvertIlbm;});
    return window.ConvertIlbm(file);
  }
  if (PICKLE104.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("pickle-104","pickle.js?v=2",function(){return !!window.ConvertPickle;});
    return window.ConvertPickle(file, target);
  }
  if (PFM105.includes(ext) && target === "png") {
    await loadLib("pfm-105","pfm.js?v=1",function(){return !!window.ConvertPfm;});
    return window.ConvertPfm(file);
  }
  if (PCAP65.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("pcap-65","pcap.js?v=2",function(){return !!window.ConvertPcap;});
    return window.ConvertPcap(file, target);
  }
  if (ABLETON62.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("ableton-62","ableton.js?v=1",function(){return !!window.ConvertAbleton;});
    return window.ConvertAbleton(file, target);
  }
  if (HWP61.includes(ext) && target === "txt") {
    await loadLib("XLSX", SRC_XLSX, function(){ return !!window.XLSX; });
    await loadLib("hwp-61","hwp.js?v=1",function(){return !!window.ConvertHwp;});
    return window.ConvertHwp(file, window.XLSX.CFB);
  }
  if (SPRITE57.includes(ext) && targetsFor(ext).includes(target)) {
    if (target === "gif") await loadLib("GIF", SRC_OMGGIF, function(){ return !!(window.omggif || window.GifWriter); });
    if (target === "zip") await loadLib("ZIP", SRC_JSZIP, function(){ return !!window.JSZip; });
    await loadLib("aseprite-57","aseprite.js?v=1",function(){return !!window.ConvertAseprite;});
    return window.ConvertAseprite(file,ext,target);
  }
  if ((MINDMAP56.includes(ext) || CITE56.includes(ext)) && targetsFor(ext).includes(target)) {
    if (ext === "xmind" || ext === "mmap" || ext === "smmx" || ext === "itmz" || ext === "vym") await loadLib("ZIP", SRC_JSZIP, function(){ return !!window.JSZip; });
    await loadLib("outlines-56","outlines.js?v=7",function(){return !!window.ConvertOutline;});
    return window.ConvertOutline(file,ext,target);
  }
  if (IWORK47.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("ZIP", SRC_JSZIP, function(){ return !!window.JSZip; });
    await loadLib("iwork-47","iwork.js?v=14a",function(){return !!window.ConvertIWork;});
    return window.ConvertIWork(file,ext,target);
  }
  if (OUTLOOK46.includes(ext) && targetsFor(ext).includes(target)) {
    await loadLib("ZIP", SRC_JSZIP, function(){ return !!window.JSZip; });
    await loadLib("outlook-mail-46","outlook-mail.js?v=14a",function(){return !!window.ConvertOutlook;});
    return window.ConvertOutlook(file,ext,target);
  }
  if (BANK17.includes(ext) && (target === "csv" || target === "json")) {
    await loadLib("bank-export-17","bank-export.js?v=15a",function(){return !!window.ConvertBankExport;});
    return window.ConvertBankExport(file,ext,target);
  }
  if (WEB_FILES16.includes(ext) && target === "txt") {
    await loadLib("web-files-16","web-files.js?v=13b",function(){return !!window.ConvertWebFiles;});
    return window.ConvertWebFiles(file,ext);
  }
  if (ext === "ai" && (target === "png" || target === "jpeg")) {
    if (file.size>32*1024*1024) throw new Error("Illustrator files are limited to 32 MB.");
    if (!(await file.slice(0,8).text()).startsWith("%PDF-")) throw new Error("Only PDF-compatible Illustrator files can be previewed. Enable Create PDF Compatible File when saving.");
    return pdfToImages(file,target,_progressCb,true);
  }
  if (LEGACY_OFFICE15[ext] && LEGACY_OFFICE15[ext].includes(target)) {
    await loadLib("legacy-office-15","legacy-office.js?v=15j",function(){return !!window.LegacyOffice15;});
    if (ext[0] === "s" || ext === "vsdx" || ext === "odg" || ext === "otg") await loadLib("ZIP",SRC_JSZIP,function(){return !!window.JSZip;});
    return window.LegacyOffice15(file,ext,target);
  }
  if ((ext === "wmf" || ext === "emf") && target === "png") return metafilePng13(file,ext);
  if (EMBROIDERY14.includes(ext) && (target === "svg" || target === "png")) return embroideryPreview14(file,target);
  if ((ext === "jsonc" && target === "json") || (["tab","psv"].includes(ext) && ["csv","tsv","json"].includes(target)) ||
      (["csv","tsv"].includes(ext) && target === "md") || (["geojsonl","ndgeojson"].includes(ext) && target === "geojson")) {
    if (file.size > 24*1024*1024) throw new Error("Text data is limited to 24 MB.");
    var text12 = await file.text();
    if (ext === "jsonc") return jsoncToJson12(text12);
    if (target === "geojson") return lineGeo12(text12);
    return tableOut12(text12,ext,target);
  }
  if (FONT_PAIRS[ext] && FONT_PAIRS[ext].indexOf(target) >= 0) return convertFont(file, ext, target);
  if (ext === "dbf" && target === "csv") return file.arrayBuffer().then(dbfToCsv);
  if (MAIL_PAIRS[ext] && target === "txt") return file.text().then(function(t){ return new Blob([ext === "eml" ? emlToText(t) : mboxToText(t)], { type: "text/plain" }); });
  if (ext === "geojson" && target === "kml") return file.text().then(function(t){ return new Blob([geojsonToKml(JSON.parse(t))], { type: "application/vnd.google-earth.kml+xml" }); });
  if (ext === "geojson" && target === "gpx") return file.text().then(function(t){ return new Blob([geojsonToGpx(JSON.parse(t))], { type: "application/gpx+xml" }); });
  if (ext === "kml" && target === "geojson") return file.text().then(function(t){ return new Blob([kmlToGeojson(t)], { type: "application/geo+json" }); });
  if (ext === "gpx" && target === "geojson") return file.text().then(function(t){ return new Blob([gpxToGeojson(t)], { type: "application/geo+json" }); });
  if (ext === "wkt" && target === "geojson") return file.text().then(function(t){ return new Blob([wktToGeojson(t)], { type: "application/geo+json" }); });
  if (ext === "dxf" && target === "svg") return file.text().then(function(t){ return new Blob([dxfToSvg(t)], { type: "image/svg+xml" }); });
  if (EBOOK2_PAIRS[ext] && (target === "txt" || target === "pdf" || target === "epub")) {
    if (file.size > 48*1024*1024) throw new Error("Ebooks are limited to 48 MB.");
    return file.arrayBuffer().then(function(ab){
      var txt = mobiToTxt(ab);
      var base = file.name.replace(/\.[^.]+$/, "");
      if (target === "pdf") return textToPdf(txt, base);
      if (target === "epub") return textToEpub(txt, base, false);
      return new Blob([txt], { type: "text/plain" });
    });
  }
  if (DB_PAIRS[ext] && DB_PAIRS[ext].indexOf(target) >= 0) return sqliteConvert(file, target, _progressCb);
  if (ARCHIVE_EXTRA31.includes(ext) && target === "extract") return unpackExtra31(file,ext,_progressCb);
  if (SEVENZ_IN.indexOf(ext) >= 0 && target === "extract") return sevenZConvert(file, _progressCb);
  if (NB_PAIRS[ext] && NB_PAIRS[ext].indexOf(target) >= 0) return file.text().then(function(t){ return ipynbConvert(t, target); });
  if (ext === "tex" && target === "txt") return file.text().then(function(t){ return new Blob([texToTxt(t)], { type: "text/plain" }); });
  if ((ext === "bib" || ext === "ris") && (target === "json" || target === "csv")) {
    return file.text().then(function(t){ return entriesToOut(ext === "bib" ? parseBib(t) : parseRis(t), target); });
  }
  if (ext === "cbt" && target === "extract") return extractTar(file, false);
  if (ext === "cbg" && target === "extract") return extractTar(file, true);
  if (ARCHIVE_PAIRS[ext] && target === "extract") {
    if (file.size > ARCHIVE_MAX_FILE) throw new Error("Archives are limited to 64 MB.");
    if (ext === "tar") return extractTar(file, false);
    if (ext === "tgz" || ext === "tar.gz") return extractTar(file, true);
    if (ext === "lz4") return extractLz4(file);
    if (ext === "zst") return extractZst(file);
    if (ext === "br" || ext === "sz" || ext === "lzo" || ext === "lz") return loadLib("packed-221","packed.js?v=221",function(){return !!window.ConvertPacked;}).then(function(){
      return window.ConvertPacked(file, ext, function(bytes){
        return sevenZConvert(new File([bytes], "lzip-member.lzma"), null, true).then(function(list){ return list[0].data; });
      });
    });
    return extractZip(file);
  }
  if (OFFICE_PAIRS[ext] && OFFICE_PAIRS[ext].indexOf(target) >= 0) {
    if (ext === "fb2") return fb2ToTxt(file);
    if (ext === "fbz") return fbzToTxt(file);
    if (ext === "xps" || ext === "oxps") return xpsToTxt(file);
    if (ext === "pdb") {
      return file.arrayBuffer().then(function(ab){ return new Blob([pdbToTxt(ab)], { type: "text/plain" }); });
    }
    if (ext === "epub" && target === "html") return epubToHtml(file);
    if (ext === "docx" && target === "html") {
      return loadLib("mammoth", "https://cdn.jsdelivr.net/npm/mammoth@1.6.0/mammoth.browser.min.js", function(){ return !!window.mammoth; }).then(function(){ return file.arrayBuffer(); }).then(function(ab){
        return window.mammoth.convertToHtml({ arrayBuffer: ab });
      }).then(function(result){
        return new Blob(['<!DOCTYPE html>\n<html><head><meta charset="utf-8"><title>' + file.name.replace(/\.[^.]+$/, "") + '</title></head><body>\n' + result.value + '\n</body></html>'], { type: "text/html" });
      });
    }
    if ((ext === "epub" || ext === "odt" || ext === "odp" || ext === "pptx") && target === "pdf") {
      return officeToTxt(file, ext).then(function(b){ return b.text(); }).then(function(t){
        return textToPdf(t, file.name.replace(/\.[^.]+$/, ""));
      });
    }
    return officeToTxt(file, ext);
  }
  if (CARD_PAIRS[ext] && target === "csv") return file.text().then(function(t){ return ext !== "ics" ? vcfToCsv(t) : icsToCsv(t); });
  if (CARD_PAIRS[ext] && target === "json") return file.text().then(function(t){ return ext !== "ics" ? vcfToJson(t) : icsToJson(t); });
  if ((ext === "txt" || ext === "md" || ext === "markdown") && target === "docx") {
    if (file.size > 24*1024*1024) throw new Error("Documents are limited to 24 MB.");
    return file.text().then(function(t){ return ext === "txt" ? txtToDocx(t) : mdToDocx(t); });
  }
  if (MODEL_ASYNC[ext] && MODEL[ext].indexOf(target) >= 0) {
    if (file.size > 24*1024*1024) throw new Error("Mesh files are limited to 24 MB.");
    var m;
    if (ext === "3mf") m = await threeMfToMesh(file);
    else if (ext === "dae") m = daeToMesh(await file.text());
    else if (ext === "vox") m = await voxelMesh36(file);
    else if (["step","iges","brep"].includes(ext)) m = await cadMesh37(file,ext);
    else if (ext === "amf") {
      await loadLib("amf-mesh-36","amf-mesh.js?v=1",function(){return !!window.ConvertAmfMesh;});
      m = await window.ConvertAmfMesh(file);
    }
    else if (ext === "3ds") {
      await loadLib("three-ds-mesh-27","three-ds-mesh.js?v=15b",function(){return !!window.Convert3dsMesh;});
      m = await window.Convert3dsMesh(file,target === "glb");
    }
    else if (ext === "x3d") {
      await loadLib("x3d-mesh-26","x3d-mesh.js?v=15a",function(){return !!window.ConvertX3dMesh;});
      m = await window.ConvertX3dMesh(file);
    }
    else if (ext === "gltf") m = gltfToMesh(await file.text());
    else m = glbToMesh(await file.arrayBuffer());
    var wf = {obj:Mesh.writeOBJ, ply:Mesh.writePLY, off:Mesh.writeOFF, "stl-binary":Mesh.writeSTLbinary, "stl-ascii":Mesh.writeSTLascii, glb:Mesh.writeGLB};
    return new Blob([wf[target](m)], {type:target.startsWith("stl") ? "model/stl" : target === "glb" ? "model/gltf-binary" : "text/plain"});
  }
  if (SUB_PAIRS[ext] && SUB_PAIRS[ext].indexOf(target) >= 0) {
    if (target === "txt") return file.text().then(function(t){ return new Blob([subToPlain(ext, t)], { type: "text/plain" }); });
    if (ext === "lrc" || ext === "sbv" || ext === "sub") {
      return file.text().then(function(text){
        var cues = ext === "lrc" ? lrcToCues(text) : ext === "sbv" ? sbvToCues(text) : microdvdToCues(text);
        var srt = cuesToSrt(cues);
        return new Blob([target === "vtt" ? srtToVtt(srt) : srt], { type: target === "vtt" ? "text/vtt" : "text/plain" });
      });
    }
    return convertSubtitle(file, ext, target);
  }
  if (ext === "toml" && target === "yaml") return file.text().then(tomlToYamlOut);
  if (ext === "toml" || (ext === "json" && target === "toml")) return convertToml(file, ext, target);
  if ((ext === "ini" || ext === "conf" || ext === "env") && target === "json") return file.text().then(function(t){ return new Blob([iniToJson(t)], { type: "application/json" }); });
  if (ext === "json" && target === "ini") return file.text().then(function(t){ return new Blob([jsonToIni(t)], { type: "text/plain" }); });
  if ((ext === "jsonl" || ext === "ndjson") && target === "json") return file.text().then(function(t){ return new Blob([jsonlToJson(t)], { type: "application/json" }); });
  if (ext === "json" && target === "jsonl") return file.text().then(function(t){ return new Blob([jsonToJsonl(t)], { type: "application/json" }); });
  if (ext === "plist" && target === "json") return file.text().then(function(t){ return new Blob([plistToJson(t)], { type: "application/json" }); });
  if ((ext === "yaml" || ext === "yml") && target === "toml") return file.text().then(yamlToTomlOut);
  if (ext === "yaml" || ext === "yml" || (ext === "json" && target === "yaml")) return convertYaml(file, ext, target);
  if ((ext === "xml" && target === "json") || (ext === "json" && target === "xml")) {
    const t = await file.text();
    return new Blob([ext === "xml" ? xmlToJson(t) : jsonToXml(t)], { type: ext === "xml" ? "application/json" : "text/xml" });
  }
  if (SHEET_PAIRS[ext] && ["csv","tsv","json"].indexOf(target) >= 0) {
    if (file.size > 24*1024*1024) throw new Error("Spreadsheet files are limited to 24 MB.");
    return sheetToOut(file, target);
  }
  if (target === "xlsx" || target === "ods") {
    if (file.size > 24*1024*1024) throw new Error("Spreadsheet files are limited to 24 MB.");
    if (ext === "xlsx" || ext === "ods") {
      // repackage between spreadsheet formats: read then rewrite
      return loadLib("spreadsheet", SRC_XLSX, function(){ return !!window.XLSX; }).then(function(){ return file.arrayBuffer(); }).then(function(ab){
        var wb = window.XLSX.read(ab, { type: "array" });
        var out = window.XLSX.write(wb, { bookType: target, type: "array" });
        return new Blob([out], { type: target === "ods" ? "application/vnd.oasis.opendocument.spreadsheet" : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
      });
    }
    return tableToXlsx(file, ext, target);
  }
  if (ext === "pdf" && target === "txt") {
    if (file.size > 48*1024*1024) throw new Error("PDF files are limited to 48 MB.");
    return pdfToTxt(file);
  }
  if (["gcode","gco","gc","bgcode"].includes(ext) && target === "stl-rebuilt") {
    if (file.size > ReverseGcode.maxFile) throw new Error("G-code files are limited to 24 MB.");
    return ReverseGcode.stl(ReverseGcode.paths(await gcodeText(file, ext)));
  }
  if (MODEL[ext] && MODEL[ext].includes(target)) {
    if (file.size > 24*1024*1024) throw new Error("Mesh files are limited to 24 MB.");
    const m = Mesh.parseAny(file.name, new Uint8Array(await file.arrayBuffer()));
    const f = {obj:Mesh.writeOBJ, ply:Mesh.writePLY, off:Mesh.writeOFF, "stl-binary":Mesh.writeSTLbinary, "stl-ascii":Mesh.writeSTLascii, glb:Mesh.writeGLB};
    return new Blob([f[target](m)], {type:target.startsWith("stl") ? "model/stl" : target === "glb" ? "model/gltf-binary" : "text/plain"});
  }
  if ((ext === "mht" || ext === "mhtml") && (target === "html" || target === "txt")) {
    return file.text().then(function(t){
      var page = mhtToHtml(t);
      return new Blob([target === "html" ? page : htmlToTxt(page)], { type: target === "html" ? "text/html" : "text/plain" });
    });
  }
  if (ext === "json5" && target === "json") {
    return loadLib("JSON5", SRC_JSON5, function(){ return !!window.JSON5; }).then(function(){ return file.text(); }).then(function(t){
      return new Blob([JSON.stringify(window.JSON5.parse(t), null, 2) + "\n"], { type: "application/json" });
    });
  }
  if (ext === "msgpack" && target === "json") {
    return loadLib("msgpack", SRC_MSGPACK, function(){ return !!window.msgpack; }).then(function(){ return file.arrayBuffer(); }).then(function(ab){
      var obj = window.msgpack.decode(new Uint8Array(ab));
      return new Blob([JSON.stringify(obj, function(k, v){ return typeof v === "bigint" ? Number(v) : v; }, 2) + "\n"], { type: "application/json" });
    });
  }
  if (ext === "bson" && target === "json") {
    return file.arrayBuffer().then(function(ab){ return new Blob([JSON.stringify(bsonDecode(ab), null, 2) + "\n"], { type: "application/json" }); });
  }
  if (ext === "topojson" && target === "geojson") return file.text().then(function(t){ return new Blob([topojsonToGeojson(JSON.parse(t))], { type: "application/geo+json" }); });
  if (ext === "osm" && target === "geojson") return file.text().then(function(t){ return new Blob([osmToGeojson(t)], { type: "application/geo+json" }); });
  if (ext === "shp" && target === "geojson") {
    if (file.size > 48*1024*1024) throw new Error("Shapefiles are limited to 48 MB.");
    return file.arrayBuffer().then(function(ab){ return new Blob([shpToGeojson(ab)], { type: "application/geo+json" }); });
  }
  if (ext === "pdf" && (target === "png" || target === "jpeg")) {
    if (file.size > 48*1024*1024) throw new Error("PDF files are limited to 48 MB.");
    return pdfToImages(file, target, _progressCb);
  }
  if (ext === "zst" && target === "extract") {
    if (file.size > 64*1024*1024) throw new Error("Archives are limited to 64 MB.");
    return extractZst(file);
  }
  if (ext === "parquet" && (target === "csv" || target === "tsv" || target === "json")) return parquetToOut(file, target);
  if (ext === "har" && target === "json") return file.text().then(harToJson);
  if (ext === "opml" && target === "json") return file.text().then(function(t){ return new Blob([xmlToJson(t)], { type: "application/json" }); });
  if ((ext === "txt" || ext === "md" || ext === "markdown") && target === "epub") {
    if (file.size > 24*1024*1024) throw new Error("Documents are limited to 24 MB.");
    return file.text().then(function(t){ return textToEpub(t, file.name.replace(/\.[^.]+$/, ""), ext !== "txt"); });
  }
  if ((ext === "jsonl" || ext === "ndjson") && (target === "csv" || target === "tsv")) {
    return file.text().then(function(t){ return jsonlToTable(t, target); });
  }
  if (ext === "xml" && target === "yaml") return file.text().then(xmlToYamlOut);
  if (ext === "geojson" && target === "wkt") return file.text().then(function(t){ return new Blob([geojsonToWkt(JSON.parse(t)) + "\n"], { type: "text/plain" }); });
  if (ext === "geojson" && target === "topojson") return file.text().then(function(t){ return new Blob([geojsonToTopojson(JSON.parse(t))], { type: "application/json" }); });
  if (ext === "kml" && target === "gpx") return file.text().then(function(t){ return new Blob([geojsonToGpx(JSON.parse(kmlToGeojson(t)))], { type: "application/gpx+xml" }); });
  if (ext === "gpx" && target === "kml") return file.text().then(function(t){ return new Blob([geojsonToKml(JSON.parse(gpxToGeojson(t)))], { type: "application/vnd.google-earth.kml+xml" }); });
  if (ext === "pdf" && target === "epub") {
    if (file.size > 48*1024*1024) throw new Error("PDF files are limited to 48 MB.");
    return pdfToTxt(file).then(function(b){ return b.text(); }).then(function(t){ return textToEpub(t, file.name.replace(/\.[^.]+$/, ""), false); });
  }
  if (ext === "json" && target === "bson") return file.text().then(function(t){ return new Blob([bsonEncode(JSON.parse(t))], { type: "application/bson" }); });
  if (ext === "json" && target === "msgpack") return file.text().then(jsonToMsgpack);
  if (ext === "torrent" && target === "json") {
    if (file.size > 16*1024*1024) throw new Error("Torrent files are limited to 16 MB.");
    return file.arrayBuffer().then(function(ab){ return new Blob([bencodeToJson(ab)], { type: "application/json" }); });
  }
  if (ext === "nzb" && target === "json") return file.text().then(function(t){ return new Blob([xmlToJson(t)], { type: "application/json" }); });
  if (ext === "properties" && target === "json") return file.text().then(function(t){ return new Blob([iniToJson(t)], { type: "application/json" }); });
  if ((ext === "csv" || ext === "tsv") && target === "xml") return file.text().then(function(t){ return tableToXml(t, ext === "tsv" ? "\t" : ","); });
  if (ext === "json" && target === "plist") return file.text().then(jsonToPlist);
  if ((ext === "ini" || ext === "conf" || ext === "env") && target === "yaml") return file.text().then(iniToYamlOut);
  if (ext === "kml" && target === "wkt") return file.text().then(function(t){ return new Blob([geojsonToWkt(JSON.parse(kmlToGeojson(t))) + "\n"], { type: "text/plain" }); });
  if (ext === "gpx" && target === "wkt") return file.text().then(function(t){ return new Blob([geojsonToWkt(JSON.parse(gpxToGeojson(t))) + "\n"], { type: "text/plain" }); });
  if (ext === "osm" && target === "kml") return file.text().then(function(t){ return new Blob([geojsonToKml(JSON.parse(osmToGeojson(t)))], { type: "application/vnd.google-earth.kml+xml" }); });
  if (ext === "osm" && target === "gpx") return file.text().then(function(t){ return new Blob([geojsonToGpx(JSON.parse(osmToGeojson(t)))], { type: "application/gpx+xml" }); });
  if ((ext === "txt" || ext === "md" || ext === "markdown") && target === "odt") {
    if (file.size > 24*1024*1024) throw new Error("Documents are limited to 24 MB.");
    return file.text().then(function(t){ return textToOdt(t, file.name.replace(/\.[^.]+$/, ""), ext !== "txt"); });
  }
  if (AUDIO_IN.indexOf(ext) >= 0 && (target === "ogg" || target === "opus")) return ffmpegConvert(file, target, ext, _progressCb);
  if (ext === "gif" && target === "mp4") return ffmpegConvert(file, target, ext, _progressCb);
  if (ffTargetsFor(ext).indexOf(target) >= 0) return ffmpegConvert(file, target, ext, _progressCb);
  if (RAW_INPUT13.includes(ext) && (target === "png" || target === "jpeg")) {
    var photo13 = rawQueue13.then(function(){ return convertImage(file,ext,target); });
    rawQueue13 = photo13.then(function(){},function(){});
    return photo13;
  }
  if ((ICON_PACK23.includes(ext) || ["asc","hgt","dpx","cin","fits","j2k","jp2"].includes(ext)) && (target === "png" || target === "jpeg")) return convertImage(file, ext, target);
  if (IMAGE_IN.indexOf(ext) >= 0) return convertImage(file, ext, target);
  if (AUDIO_IN.indexOf(ext) >= 0) return convertAudio(file, target);
  return convertText(file, ext, target);
}
function outExtFor(target){ return target === "jpeg" ? "jpg" : target.startsWith("stl-") ? "stl" : target; }

function renderInspect(item, text){
  var res = GCodeInspect.parse(text);
  var old = item.li.querySelector(".inspect-panel");
  if (old) old.remove();
  var panel = document.createElement("div");
  panel.className = "inspect-panel";

  var stats = document.createElement("div");
  stats.className = "stats";
  var bits = [];

  bits.push(["Layers", String(res.layerCount)]);




  if (res.tools.length) bits.push(["Tools", res.tools.join(", ")]);
  bits.forEach(function(b){
    var s = document.createElement("span");
    var strong = document.createElement("b");
    strong.textContent = b[0] + ": ";
    s.appendChild(strong);
    s.appendChild(document.createTextNode(b[1]));
    stats.appendChild(s);
  });
  panel.appendChild(stats);
  if (res.truncatedPreview) {
    var note = document.createElement("div");
    note.style.fontSize = "12.5px";
    note.style.color = "var(--ink-soft)";
    note.textContent = "Preview shows the first part of a very large file; stats cover the whole file.";
    panel.appendChild(note);
  }

  var canvas = document.createElement("canvas");
  canvas.width = 340; canvas.height = 340;
  var slider = document.createElement("input");
  slider.type = "range"; slider.min = "1"; slider.max = String(res.layers.filter(l=>l.paths.length).length); slider.value = "1";
  slider.setAttribute("aria-label", "Extrusion layer");
  var layerLabel = document.createElement("div");
  layerLabel.style.fontSize = "12.5px";

  function drawLayer(ix){
    var layer = res.layers[ix - 1];
    layerLabel.textContent = layer ? ("Layer " + ix + " of " + res.layerCount + "  (z = " + layer.z.toFixed(2) + " mm)") : "No extrusion layers";
    var ctx = canvas.getContext("2d");
    ctx.fillStyle = "#ffffff"; ctx.fillRect(0, 0, 340, 340);
    if (!layer || !layer.paths.length || !res.bounds) { layerLabel.textContent = "No supported extrusion paths in this layer."; return; }
    var b = res.bounds;
    var span = Math.max(b.maxX - b.minX, b.maxY - b.minY) || 1;
    var scale = 320 / span;
    var ox = 10 - b.minX * scale + (340 - 20 - (b.maxX - b.minX) * scale) / 2;
    var oy = 10 - b.minY * scale + (340 - 20 - (b.maxY - b.minY) * scale) / 2;
    ctx.strokeStyle = "#7a4a1f"; ctx.lineWidth = 2.5; ctx.lineCap = "round";
    ctx.beginPath();
    for (var i = 0; i < layer.paths.length; i++) {
      var p = layer.paths[i];
      ctx.moveTo(ox + p[0] * scale, 340 - (oy + p[1] * scale));
      ctx.lineTo(ox + p[2] * scale, 340 - (oy + p[3] * scale));
    }
    ctx.stroke();
  }
  slider.addEventListener("input", function(){ drawLayer(+slider.value); });
  panel.appendChild(canvas);
  panel.appendChild(slider);
  panel.appendChild(layerLabel);
  item.li.appendChild(panel);
  drawLayer(1);
  return res;
}


// ---------- UI ----------
var drop = document.getElementById("drop");
var input = document.getElementById("fileInput");
var list = document.getElementById("list");
var convertAllBtn = document.getElementById("convertAll");
var items = [];

function addFiles(fileList){
  Array.prototype.forEach.call(fileList, function(file){
    var ext = extOf(file.name);
    var targets = targetsFor(ext);
    var li = document.createElement("li");

    var name = document.createElement("span");
    name.className = "fname"; name.textContent = file.name;
    var size = document.createElement("span");
    size.className = "fsize"; size.textContent = fmtSize(file.size);
    li.appendChild(name); li.appendChild(size);

    var status = document.createElement("div");
    status.className = "status";

    if (!targets.length) {
      status.textContent = "Unsupported type (." + (ext || "?") + "). See the list below for what works.";
      status.classList.add("err");
      li.appendChild(status);
      list.appendChild(li);
      return;
    }
    var arrow = document.createElement("span");
    arrow.className = "arrow"; arrow.textContent = "\u2192";
    var sel = document.createElement("select");
    sel.setAttribute("aria-label","Action for " + file.name);
    targets.forEach(function(t){
      var o = document.createElement("option");
      o.value = t; o.textContent = t === "inspect" ? "Preview layers" : t === "stl-rebuilt" ? "STL (rebuild paths)" : t === "extract" ? "Extract files" : t === "sfnt" ? ".ttf/.otf (auto)" : t === "stl-ascii" ? ".stl (ASCII)" : t === "stl-binary" ? ".stl (binary)" : "." + outExtFor(t);
      sel.appendChild(o);
    });
    var btn = document.createElement("button");
    btn.className = "go"; btn.textContent = sel.value === "inspect" ? "Preview" : sel.value === "extract" ? "Extract" : "Convert";
    li.appendChild(arrow); li.appendChild(sel); li.appendChild(btn); li.appendChild(status);
    list.appendChild(li);

    if (ext === "spc" || ext === "gbs") file.slice(0, 4).text().then(function(head){
      var music = head === (ext === "spc" ? "SNES" : "GBS\u0001");
      var keep = music ? ["wav","zip","json"] : ext === "spc" ? ["csv"] : ["svg","png"];
      Array.prototype.slice.call(sel.options).forEach(function(o){ if (keep.indexOf(o.value) < 0) o.remove(); });
      btn.textContent = "Convert";
    });
    var item = { file: file, ext: ext, sel: sel, btn: btn, status: status, li: li, done: false };
    items.push(item);
    btn.addEventListener("click", function(){ runItem(item); });
    sel.addEventListener("change", function(){
      btn.textContent = sel.value === "inspect" ? "Preview" : sel.value === "extract" ? "Extract" : "Convert";
      item.done=false; convertAllBtn.hidden=false;
      li.querySelectorAll("a.dl").forEach(function(old){ URL.revokeObjectURL(old.href); old.remove(); });
      const preview=li.querySelector(".inspect-panel");
      if(preview)preview.remove();
      status.className="status"; status.textContent="";
      updateZipAll();
    });
  });
  convertAllBtn.hidden = !items.some(function(it){ return !it.done; });
  updateZipAll();
}

var zipAllBtn = document.getElementById("zipAll");
function updateZipAll(){
  zipAllBtn.hidden = items.length < 2;
}
zipAllBtn.addEventListener("click", function(){
  zipAllBtn.disabled = true;
  bundleZip(items.map(function(it){ return it.file; })).then(function(blob){
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.href = url; a.download = "bundle.zip";
    a.click();
    setTimeout(function(){ URL.revokeObjectURL(url); }, 60000);
  }).catch(function(err){
    alert(err && err.message ? err.message : "Could not build the zip.");
  }).finally(function(){ zipAllBtn.disabled = false; });
});

function runItem(item){
  var target = item.sel.value;
  if(item.btn.disabled) return Promise.resolve();
  _progressCb = function(t){ item.status.textContent = t; };
  item.btn.disabled = true;
  item.sel.disabled = true;
  item.status.className = "status";
  item.status.textContent = "Working\u2026";
  item.li.querySelectorAll("a.dl").forEach(function(old){ URL.revokeObjectURL(old.href); old.remove(); });
  if (target === "inspect") return Promise.resolve().then(function(){
    if (item.file.size > 24*1024*1024) throw new Error("G-code files are limited to 24 MB.");
    return gcodeText(item.file, item.ext);
  }).then(function(text){
    renderInspect(item,text); item.status.className="status ok"; item.status.textContent="Previewed locally. This does not validate the print."; item.done=true;
  }).catch(function(err){ item.status.className="status err"; item.status.textContent=err.message; }).finally(function(){ _progressCb = null; item.btn.disabled=false; item.sel.disabled=false; convertAllBtn.hidden=!items.some(it=>!it.done); });
  return convertFile(item.file, item.ext, target).then(function(blob){
    if (blob && blob.multi) {
      blob.multi.forEach(function(f){
        var url2 = URL.createObjectURL(f.blob);
        var a2 = document.createElement("a");
        a2.href = url2; a2.download = f.name;
        a2.className = "dl"; a2.textContent = "Download " + f.name + " (" + fmtSize(f.blob.size) + ")";
        item.li.appendChild(a2);
      });
      item.status.className = "status ok";
      item.status.textContent = blob.kind === "convert"
        ? "Done. Converted locally."
        : "Extracted " + blob.multi.length + " file" + (blob.multi.length === 1 ? "" : "s") + " locally.";
      item.done = true;
      return;
    }
    var outName = item.file.name.replace(/\.nii\.gz$/i, ".nii").replace(/\.[^.]+$/, "") + (target === "stl-rebuilt" ? "-rebuilt" : "") + "." + outExtFor(target);
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.href = url; a.download = outName;
    a.className = "dl"; a.textContent = "Download " + outName + " (" + fmtSize(blob.size) + ")";
    item.li.appendChild(a);
    item.status.className = "status ok";
    item.status.textContent = "Done. Converted locally, " + fmtSize(item.file.size) + " \u2192 " + fmtSize(blob.size) + ".";
    if(target === "stl-rebuilt") item.status.textContent="Rebuilt locally as an STL. This mesh approximates the deposited paths.";
    item.done = true;
  }).catch(function(err){
    item.status.className = "status err";
    item.status.textContent = err && err.message ? err.message : "Conversion failed.";
  }).finally(function(){
    _progressCb = null;
    item.btn.disabled = false;
    item.sel.disabled = false;
    convertAllBtn.hidden = !items.some(function(it){ return !it.done; });
  });
}

convertAllBtn.addEventListener("click", function(){
  items.filter(function(it){ return !it.done; }).reduce(function(p, it){
    return p.then(function(){ return runItem(it); });
  }, Promise.resolve());
});

drop.addEventListener("click", function(){ input.click(); });
drop.addEventListener("keydown", function(e){ if (e.key === "Enter" || e.key === " ") { e.preventDefault(); input.click(); } });
input.addEventListener("change", function(){ addFiles(input.files); input.value = ""; });
["dragenter","dragover"].forEach(function(ev){
  drop.addEventListener(ev, function(e){ e.preventDefault(); drop.classList.add("over"); });
});
["dragleave","drop"].forEach(function(ev){
  drop.addEventListener(ev, function(e){ e.preventDefault(); drop.classList.remove("over"); });
});
drop.addEventListener("drop", function(e){ if (e.dataTransfer && e.dataTransfer.files) addFiles(e.dataTransfer.files); });

// exposed for automated checks
window.__convert = {
  convertFile: convertFile,
  Bgcode: Bgcode,
  targetsFor: targetsFor,
  csvToJson: csvToJson,
  jsonToCsv: jsonToCsv,
  mdToHtml: mdToHtml,
  mdToTxt: mdToTxt,
  htmlToTxt: htmlToTxt,
  addFiles: addFiles
};
})();
