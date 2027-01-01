// USB firmware files (.dfu): plain DFU and ST's DfuSe. Checks the file's checksum, then extracts the firmware.
(function () {
  var fail = function (m) { throw new Error(m); };
  var damaged = "This DFU file is damaged or cut off.";
  var hex2 = function (n) { return (n < 16 ? "0" : "") + n.toString(16).toUpperCase(); };
  var addr = function (a) { return "0x" + ("0000000" + a.toString(16).toUpperCase()).slice(-8); };

  // DFU uses CRC-32 without the usual final inversion
  function crc(b) {
    var t = new Uint32Array(256), i, k, c;
    for (i = 0; i < 256; i++) { c = i; for (k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[i] = c; }
    c = 0xffffffff;
    for (i = 0; i < b.length; i++) c = t[(c ^ b[i]) & 255] ^ (c >>> 8);
    return c >>> 0;
  }

  function parse(b) {
    var n = b.length;
    if (n < 16 || String.fromCharCode(b[n - 8], b[n - 7], b[n - 6]) !== "UFD") fail("This isn't a USB DFU firmware file (it has no DFU suffix).");
    var d = new DataView(b.buffer, b.byteOffset, n), suffix = b[n - 5];
    if (suffix < 16 || suffix > n) fail(damaged);
    if (crc(b.subarray(0, n - 4)) !== d.getUint32(n - 4, true)) fail("This DFU file's checksum doesn't match, so it is damaged or was changed. It was not converted.");
    var body = b.subarray(0, n - suffix);
    if (String.fromCharCode.apply(null, body.subarray(0, 5)) !== "DfuSe") return { dfuse: false, data: body };
    if (body.length < 11 || body[5] !== 1 || d.getUint32(6, true) !== body.length) fail(damaged);
    var at = 11, targets = body[10], elements = [];
    for (var t = 0; t < targets; t++) {
      if (at + 274 > body.length || String.fromCharCode.apply(null, body.subarray(at, at + 6)) !== "Target") fail(damaged);
      var alt = body[at + 6], size = d.getUint32(at + 266, true), count = d.getUint32(at + 270, true);
      at += 274;
      var end = at + size;
      if (end > body.length) fail(damaged);
      for (var e = 0; e < count; e++) {
        if (at + 8 > end) fail(damaged);
        var address = d.getUint32(at, true), len = d.getUint32(at + 4, true);
        at += 8;
        if (at + len > end || address + len > 0x100000000) fail(damaged);
        if (len) elements.push({ alt: alt, address: address, data: body.subarray(at, at + len) });
        at += len;
      }
      if (at !== end) fail(damaged);
    }
    if (at !== body.length || !elements.length) fail(damaged);
    return { dfuse: true, elements: elements };
  }

  var sorted = function (els) { return els.slice().sort(function (a, b) { return a.address - b.address; }); };
  var overlaps = function (els) { return els.some(function (x, i) { return i && x.address < els[i - 1].address + els[i - 1].data.length; }); };

  function intelHex(els) {
    var out = [], upper = -1;
    var record = function (offset, type, bytes) {
      var sum = bytes.length + (offset >> 8) + (offset & 255) + type, s = ":" + hex2(bytes.length) + hex2(offset >> 8) + hex2(offset & 255) + hex2(type);
      for (var i = 0; i < bytes.length; i++) { sum += bytes[i]; s += hex2(bytes[i]); }
      out.push(s + hex2((256 - (sum & 255)) & 255));
    };
    els.forEach(function (x) {
      for (var i = 0; i < x.data.length;) {
        var a = x.address + i, high = Math.floor(a / 65536), low = a % 65536, len = Math.min(16, x.data.length - i, 65536 - low);
        if (high !== upper) { record(0, 4, [high >> 8, high & 255]); upper = high; }
        record(low, 0, x.data.subarray(i, i + len));
        i += len;
      }
    });
    out.push(":00000001FF");
    return out.join("\r\n") + "\r\n";
  }

  window.ConvertDfu = async function (file, target) {
    if (file.size > 32 * 1048576) fail("DFU files are limited to 32 MB.");
    var f = parse(new Uint8Array(await file.arrayBuffer()));
    var bin = function (parts) { return new Blob(parts, { type: "application/octet-stream" }); };
    if (!f.dfuse) {
      if (target !== "bin") fail("This plain DFU file holds one block of firmware with no memory addresses, so only BIN is possible.");
      if (!f.data.length) fail("This DFU file holds no firmware.");
      return bin([f.data]);
    }
    var els = sorted(f.elements);
    if (target === "zip") {
      var zip = new window.JSZip();
      f.elements.forEach(function (x, i) { zip.file((i + 1) + "-alt" + x.alt + "-" + addr(x.address) + ".bin", x.data); });
      return zip.generateAsync({ type: "blob", compression: "DEFLATE" });
    }
    var mixed = els.some(function (x) { return x.alt !== els[0].alt; });
    if (mixed || overlaps(els)) fail("This file holds firmware for more than one memory area, which can't be merged safely. Choose ZIP.");
    if (target === "hex") return new Blob([intelHex(els)], { type: "text/plain" });
    // a BIN has no addresses: filling a gap would overwrite whatever lives there when flashed
    if (els.some(function (x, i) { return i && x.address !== els[i - 1].address + els[i - 1].data.length; }))
      fail("This firmware has separate parts with a gap between them, which a single BIN can't keep safely. Choose HEX (keeps addresses) or ZIP (one BIN per part).");
    return bin(els.map(function (x) { return x.data; }));
  };
})();
