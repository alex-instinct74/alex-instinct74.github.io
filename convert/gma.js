// Garry's Mod addon archives (.gma) to ZIP. Files with a stored CRC-32 are checked (some packers write 0).
(function(){
  var MAX_FILES = 20000, MAX_TOTAL = 512 * 1024 * 1024;
  function bad(m){ return new Error(m); }
  var table;
  function crc32(b){
    if (!table) { table = new Int32Array(256); for (var n = 0; n < 256; n++) { var c = n; for (var k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; table[n] = c; } }
    var v = -1; for (var i = 0; i < b.length; i++) v = table[(v ^ b[i]) & 255] ^ (v >>> 8);
    return (v ^ -1) >>> 0;
  }
  window.ConvertGma = async function(file){
    if (file.size > MAX_TOTAL) throw bad("Addon archives are limited to 512 MB.");
    var b = new Uint8Array(await file.arrayBuffer()), dv = new DataView(b.buffer), pos = 0;
    function need(n){ if (n < 0 || pos + n > b.length) throw bad("This .gma file is truncated."); }
    function u8(){ need(1); return b[pos++]; }
    function u32(){ need(4); var v = dv.getUint32(pos, true); pos += 4; return v; }
    function u64(){ need(8); var v = dv.getUint32(pos, true) + dv.getUint32(pos + 4, true) * 4294967296; pos += 8; return v; }
    function str(){ var end = b.indexOf(0, pos); if (end < 0) throw bad("This .gma file is truncated."); var s = new TextDecoder().decode(b.subarray(pos, end)); pos = end + 1; return s; }
    if (b.length < 5 || String.fromCharCode(b[0], b[1], b[2], b[3]) !== "GMAD") throw bad("This is not a Garry's Mod addon archive (no GMAD header). Compressed Workshop downloads need to be decompressed first.");
    pos = 4;
    var version = u8();
    if (version < 1 || version > 3) throw bad("This .gma uses an unknown format version (" + version + ").");
    u64(); var stamp = u64();
    if (version > 1) while (str() !== "") {}
    var info = { name: str(), description: str(), author: str() };
    info.addon_version = u32();
    if (stamp > 0 && stamp < 4102444800) info.created = new Date(stamp * 1000).toISOString();
    var entries = [], total = 0;
    while (u32() !== 0) {
      var name = str(), size = u64(), crc = u32();
      total += size;
      if (entries.length >= MAX_FILES || total > MAX_TOTAL) throw bad("This addon is too large to unpack here.");
      entries.push({ name: name, size: size, crc: crc });
    }
    if (!entries.length) throw bad("This addon contains no files.");
    var zip = new window.JSZip(), used = Object.create(null);
    entries.forEach(function(e){
      need(e.size);
      var data = b.subarray(pos, pos + e.size); pos += e.size;
      if (e.crc !== 0 && crc32(data) !== e.crc) throw bad("A file inside this addon fails its checksum, so the archive is damaged.");
      // keep every path inside the ZIP root
      var clean = e.name.replace(/\\/g, "/").split("/").filter(function(p){ return p && p !== "." && p !== ".."; }).join("/").replace(/[\x00-\x1f:]/g, "_") || "file";
      var out = clean, n = 1;
      while (used[out.toLowerCase()]) out = clean.replace(/(\.[^./]*)?$/, "_" + (++n) + "$1");
      used[out.toLowerCase()] = true;
      zip.file(out, data, { createFolders: false });
    });
    var meta = "gma_info.json", k = 1;
    while (used[meta]) meta = "gma_info_" + (++k) + ".json";
    zip.file(meta, JSON.stringify(info, null, 2) + "\n");
    return zip.generateAsync({ type: "blob", compression: "DEFLATE" });
  };
})();
