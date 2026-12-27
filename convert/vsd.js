// Visio binary drawings (.vsd, .vss, .vst, Visio 2000 to 2013): walk the stream pointers of
// "VisioDocument", undo its compression and collect the text of every shape.
// Stream layout as documented by the libvisio project.
(function () {
  function u16(d, o) { return d[o] | (d[o + 1] << 8); }
  function u32(d, o) { return (d[o] | (d[o + 1] << 8) | (d[o + 2] << 16) | (d[o + 3] << 24)) >>> 0; }
  function inflate(src) {
    var win = new Uint8Array(4096), out = new Uint8Array(src.length * 9 + 32), n = 0, pos = 0, i = 0;
    while (i < src.length) {
      var flags = src[i++];
      for (var m = 1; m < 256 && i < src.length; m <<= 1) {
        if (flags & m) { win[pos++ & 4095] = out[n++] = src[i++]; }
        else {
          if (i + 2 > src.length) { i = src.length; break; }
          var a = src[i++], b = src[i++], len = (b & 15) + 3, from = ((b & 0xf0) << 4) | a;
          from = from > 4078 ? from - 4078 : from + 18;
          for (var j = 0; j < len; j++) { var c = win[(from + j) & 4095]; win[(pos + j) & 4095] = c; out[n++] = c; }
          pos += len;
        }
      }
    }
    return out.subarray(0, n);
  }

  window.ConvertVsd = async function (file, CFB) {
    if (file.size > 48 * 1024 * 1024) throw new Error("Drawings are limited to 48 MB.");
    var bytes = new Uint8Array(await file.arrayBuffer());
    if (u32(bytes, 0) !== 0xe011cfd0) throw new Error("This is not a binary Visio file.");
    var entry = CFB.find(CFB.read(bytes, { type: "array" }), "/VisioDocument");
    if (!entry || !entry.content) throw new Error("This file has no Visio drawing inside.");
    var d = new Uint8Array(entry.content), version = d[0x1a];
    if (version !== 6 && version !== 11) throw new Error("Only drawings from Visio 2000 and later can be read; this one is older.");
    var wide = version === 11, decoder = new TextDecoder(wide ? "utf-16le" : "windows-1252");
    var seen = new Set(), texts = [], total = 0;
    function pointer(b, o) { return { type: u32(b, o), at: u32(b, o + 8), length: u32(b, o + 12), format: u16(b, o + 16) }; }
    function walk(p, depth) {
      var key = p.at + ":" + p.length;
      if (depth > 16 || seen.has(key) || p.at + p.length > d.length) return;
      seen.add(key);
      var packed = !!(p.format & 2), data = d.subarray(p.at, p.at + p.length);
      if (packed) data = inflate(data);
      total += data.length;
      if (total > 256 * 1024 * 1024) throw new Error("This drawing is too large to read here.");
      var shift = packed ? 4 : 0, kind = p.format >> 4;
      if (kind === 4 || kind === 5 || kind === 0) {
        if (data.length < shift + 4) return;
        var q = u32(data, shift) + shift - 4;
        if (q < 0 || q + 12 > data.length) return;
        // list size, then pointer count, then four unused bytes
        var count = u32(data, q + 4); q += 12;
        for (var i = 0; i < count && q + 18 <= data.length; i++, q += 18) {
          var next = pointer(data, q);
          if (next.type) walk(next, depth + 1);
        }
        return;
      }
      // chunk stream: take text records (type 0x0E, 19-byte header, 8 zero bytes, then the text)
      for (var at = 0; at + 27 <= data.length; at++) {
        if (data[at] !== 0x0e || data[at + 1] || data[at + 2] || data[at + 3]) continue;
        var list = u32(data, at + 8), len = u32(data, at + 12), level = u16(data, at + 16), mark = data[at + 18];
        if (list > 1000 || len < 9 || len > data.length - at - 19 || level < 1 || level > 8 || (mark !== 0x50 && mark !== 0x54 && mark !== 0x55)) continue;
        if (u32(data, at + 19) || u32(data, at + 23)) continue;
        var text = decoder.decode(data.subarray(at + 27, at + 19 + len))
          .replace(/\0+$/, "").replace(/[\u2028\u2029\r\x0b]/g, "\n").replace(/[\x00-\x08\x0c\x0e-\x1f\ufffc]/g, "").trim();
        if (text) texts.push(text);
        at += 18 + len;
      }
    }
    walk(pointer(d, 0x24), 0);
    if (!texts.length) throw new Error("No shape text was found in this drawing.");
    return new Blob([texts.join("\n\n") + "\n"], { type: "text/plain;charset=utf-8" });
  };
})();
