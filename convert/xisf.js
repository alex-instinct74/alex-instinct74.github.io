// PixInsight XISF astrophotography images: first image as an 8-bit preview, or as FITS with
// the original pixel values.
(function () {
  var MAXBYTES = 512 * 1024 * 1024;
  async function inflate(bytes, size) {
    var reader = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate")).getReader(), out = new Uint8Array(size), at = 0;
    for (;;) {
      var step = await reader.read();
      if (step.done) break;
      if (at + step.value.length > size) { reader.cancel(); throw new Error("Damaged compressed XISF data."); }
      out.set(step.value, at); at += step.value.length;
    }
    if (at !== size) throw new Error("Damaged compressed XISF data.");
    return out;
  }
  function lz4(src, size) {
    var out = new Uint8Array(size), i = 0, o = 0, bad = function () { throw new Error("Damaged compressed XISF data."); };
    var more = function (n) { if (n === 15) { var b; do { if (i >= src.length) bad(); b = src[i++]; n += b; } while (b === 255); } return n; };
    while (i < src.length) {
      var token = src[i++], lit = more(token >> 4);
      if (i + lit > src.length || o + lit > size) bad();
      out.set(src.subarray(i, i + lit), o); i += lit; o += lit;
      if (i >= src.length) break;
      var back = src[i] | (src[i + 1] << 8); i += 2;
      var len = more(token & 15) + 4;
      if (!back || back > o || o + len > size) bad();
      while (len--) { out[o] = out[o - back]; o++; }
    }
    if (o !== size) bad();
    return out;
  }
  function unshuffle(data, item) {
    var out = new Uint8Array(data.length), n = Math.floor(data.length / item), o = 0;
    for (var i = 0; i < n; i++) for (var j = 0; j < item; j++) out[o++] = data[j * n + i];
    out.set(data.subarray(n * item), n * item);
    return out;
  }
  var FORMATS = { UInt8: [1, "getUint8", 8, 0], UInt16: [2, "getUint16", 16, 32768], UInt32: [4, "getUint32", 32, 2147483648], Float32: [4, "getFloat32", -32, 0], Float64: [8, "getFloat64", -64, 0] };
  async function read(buffer) {
    var u8 = new Uint8Array(buffer);
    if (u8.length < 16 || String.fromCharCode.apply(null, u8.subarray(0, 8)) !== "XISF0100") throw new Error("This is not an XISF image file.");
    var hlen = new DataView(buffer).getUint32(8, true);
    if (hlen > u8.length - 16 || hlen > 32 * 1024 * 1024) throw new Error("This XISF file is cut off.");
    var doc = new DOMParser().parseFromString(new TextDecoder().decode(u8.subarray(16, 16 + hlen)).replace(/\0+$/, ""), "application/xml");
    var image = doc.getElementsByTagName("Image")[0];
    if (doc.getElementsByTagName("parsererror").length || !image) throw new Error("This XISF file has no readable image.");
    var g = (image.getAttribute("geometry") || "").split(":").map(Number), w = g[0], h = g[1], ch = g[2];
    var fmt = FORMATS[image.getAttribute("sampleFormat")];
    if (g.length !== 3 || !(w > 0 && h > 0 && ch > 0 && ch <= 16)) throw new Error("Only flat (2D) XISF images are supported.");
    if (!fmt) throw new Error("This XISF image uses a sample type that isn't supported.");
    var size = w * h * ch * fmt[0];
    if (size > MAXBYTES || w * h > 80e6) throw new Error("This image is too large to open in the browser.");
    var loc = (image.getAttribute("location") || "").split(":");
    if (loc[0] !== "attachment") throw new Error("This XISF file stores its pixels in a way this converter can't read.");
    var at = Number(loc[1]), len = Number(loc[2]);
    if (!(at >= 16 && len >= 0 && at + len <= u8.length)) throw new Error("This XISF file is cut off.");
    var data = u8.subarray(at, at + len), comp = image.getAttribute("compression");
    if (comp) {
      var c = comp.split(":"), codec = c[0].replace("+sh", "");
      if (Number(c[1]) !== size) throw new Error("Damaged compressed XISF data.");
      if (image.getAttribute("subblocks")) throw new Error("This XISF file splits its compressed data into sub-blocks, which isn't supported.");
      if (codec === "zlib") data = await inflate(data, size);
      else if (codec === "lz4" || codec === "lz4hc") data = lz4(data, size);
      else throw new Error("This XISF file uses " + codec + " compression. Save it with zlib or LZ4 instead.");
      if (/\+sh$/.test(c[0])) data = unshuffle(data, Number(c[2]) || fmt[0]);
    }
    if (data.length !== size) throw new Error("This XISF file is cut off.");
    var view = new DataView(data.buffer, data.byteOffset, data.byteLength), little = image.getAttribute("byteOrder") !== "big";
    var interleaved = image.getAttribute("pixelStorage") === "Normal";
    var bounds = (image.getAttribute("bounds") || "0:1").split(":").map(Number);
    return {
      w: w, h: h, ch: ch, fmt: fmt, rgb: image.getAttribute("colorSpace") === "RGB" && ch >= 3, bounds: bounds,
      get: function (x, y, k) { var i = y * w + x; return view[fmt[1]]((interleaved ? i * ch + k : k * w * h + i) * fmt[0], little); }
    };
  }
  window.ConvertXisf = async function (buffer, target) {
    var img = await read(buffer), w = img.w, h = img.h;
    if (target === "fits") {
      var planes = img.ch, cards = [["SIMPLE", "T"], ["BITPIX", img.fmt[2]], ["NAXIS", planes > 1 ? 3 : 2], ["NAXIS1", w], ["NAXIS2", h]];
      if (planes > 1) cards.push(["NAXIS3", planes]);
      if (img.fmt[3]) cards.push(["BZERO", img.fmt[3]], ["BSCALE", 1]);
      cards.push(["ROWORDER", "'TOP-DOWN'"]);
      var head = cards.map(function (c) { var v = String(c[1]); return (c[0].padEnd(8) + "= " + (v[0] === "'" ? v : v.padStart(20))).padEnd(80); }).join("") + "END".padEnd(80);
      head = head.padEnd(Math.ceil(head.length / 2880) * 2880);
      var bytes = w * h * planes * img.fmt[0], out = new Uint8Array(head.length + Math.ceil(bytes / 2880) * 2880), view = new DataView(out.buffer), o = head.length;
      for (var i = 0; i < head.length; i++) out[i] = head.charCodeAt(i);
      var set = { 8: "setUint8", 16: "setInt16", 32: "setInt32", "-32": "setFloat32", "-64": "setFloat64" }[img.fmt[2]];
      for (var k = 0; k < planes; k++) for (var y = 0; y < h; y++) for (var x = 0; x < w; x++, o += img.fmt[0]) view[set](o, img.get(x, y, k) - img.fmt[3]);
      return { fits: out };
    }
    var lo = img.fmt[2] < 0 ? img.bounds[0] : 0, hi = img.fmt[2] < 0 ? img.bounds[1] : Math.pow(2, img.fmt[2]) - 1;
    if (!(hi > lo)) { lo = 0; hi = 1; }
    var rgba = new Uint8ClampedArray(w * h * 4);
    for (var yy = 0, p = 0; yy < h; yy++) for (var xx = 0; xx < w; xx++, p += 4) {
      for (var j = 0; j < 3; j++) rgba[p + j] = (img.get(xx, yy, img.rgb ? j : 0) - lo) / (hi - lo) * 255;
      rgba[p + 3] = 255;
    }
    return { width: w, height: h, rgba: rgba };
  };
})();
