// PMTiles map archives (version 3) to the individual tiles plus their metadata.
(function () {
  var damaged = function () { throw new Error("This PMTiles file is damaged or cut off."); };
  window.ConvertPmtiles = async function (buffer, maxTiles) {
    var u8 = new Uint8Array(buffer), d = new DataView(buffer);
    if (u8.length < 127 || String.fromCharCode.apply(null, u8.subarray(0, 7)) !== "PMTiles") throw new Error("This is not a PMTiles file.");
    if (u8[7] !== 3) throw new Error("Only PMTiles version 3 is supported.");
    var num = function (at) { var v = Number(d.getBigUint64(at, true)); if (!Number.isSafeInteger(v)) damaged(); return v; };
    var rootAt = num(8), rootLen = num(16), metaAt = num(24), metaLen = num(32), leafAt = num(40), leafLen = num(48), dataAt = num(56), dataLen = num(64);
    var internal = u8[97], compression = u8[98], type = u8[99];
    var slice = function (at, n) { if (at + n > u8.length || n < 0) damaged(); return u8.subarray(at, at + n); };
    var expanded = 0;
    var inflate = async function (bytes, how) {
      if (how === 1) return bytes;
      if (how !== 2) throw new Error("This PMTiles file uses Brotli or Zstandard compression, which isn't supported.");
      if (!bytes.length) return bytes;
      var reader = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip")).getReader(), parts = [], size = 0;
      try {
        for (;;) {
          var step = await reader.read();
          if (step.done) break;
          size += step.value.length; expanded += step.value.length;
          if (expanded > 192 * 1024 * 1024) { await reader.cancel(); throw new Error("This map unpacks to more than 192 MB; too big to extract in the browser."); }
          parts.push(step.value);
        }
      } catch (e) { if (/192 MB/.test(e.message)) throw e; damaged(); }
      var out = new Uint8Array(size), pos = 0;
      parts.forEach(function (p) { out.set(p, pos); pos += p.length; });
      return out;
    };
    var tiles = [], count = 0, visited = 0;
    var directory = async function (at, length, depth) {
      if (depth > 4 || ++visited > 4096) damaged();
      var b = await inflate(slice(at, length), internal), p = 0;
      var varint = function () {
        var v = 0, scale = 1;
        for (var i = 0; i < 9; i++) { if (p >= b.length) damaged(); var x = b[p++]; v += (x & 127) * scale; if (x < 128) return v; scale *= 128; }
        damaged();
      };
      var n = varint();
      if (n > b.length) damaged();
      var entries = [], id = 0, i;
      for (i = 0; i < n; i++) entries.push({ id: (id += varint()) });
      for (i = 0; i < n; i++) entries[i].run = varint();
      for (i = 0; i < n; i++) entries[i].length = varint();
      for (i = 0; i < n; i++) { var o = varint(); if (!o && !i) damaged(); entries[i].offset = o ? o - 1 : entries[i - 1].offset + entries[i - 1].length; }
      for (var e of entries) {
        if (e.run === 0) { await directory(leafAt + e.offset, e.length, depth + 1); continue; }
        count += e.run;
        if (count > maxTiles) throw new Error("This map holds more than " + maxTiles + " tiles, too many to extract in the browser.");
        if (e.offset + e.length > dataLen) damaged();
        tiles.push(e);
      }
    };
    await directory(rootAt, rootLen, 0);
    if (!tiles.length) throw new Error("This PMTiles file holds no tiles.");
    // tile IDs number every zoom level in turn, each along a Hilbert curve
    var zxy = function (id) {
      var z = 0, size = 1;
      while (id >= size) { id -= size; size *= 4; if (++z > 26) damaged(); }
      var x = 0, y = 0, t = id;
      for (var s = 1; s < Math.pow(2, z); s *= 2) {
        var rx = Math.floor(t / 2) % 2, ry = (t % 2) ^ rx;
        if (ry === 0) { if (rx === 1) { x = s - 1 - x; y = s - 1 - y; } var swap = x; x = y; y = swap; }
        x += s * rx; y += s * ry; t = Math.floor(t / 4);
      }
      return z + "/" + x + "/" + y;
    };
    var ext = ["bin", "mvt", "png", "jpg", "webp", "avif", "mlt"][type] || "bin";
    var out = [], cache = new Map(), total = 0;
    for (var e of tiles) {
      var bytes = cache.get(e.offset);
      if (!bytes) { bytes = await inflate(slice(dataAt + e.offset, e.length), compression === 0 ? 1 : compression); cache.set(e.offset, bytes); }
      for (var k = 0; k < e.run; k++) {
        if ((total += bytes.length) > 192 * 1024 * 1024) throw new Error("This map unpacks to more than 192 MB; too big to extract in the browser.");
        out.push({ name: zxy(e.id + k) + "." + ext, data: bytes });
      }
    }
    if (metaLen) out.push({ name: "metadata.json", data: await inflate(slice(metaAt, metaLen), internal) });
    return out;
  };
})();
