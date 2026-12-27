// Adobe InDesign documents (.indd, .indt): pull out the page preview pictures that InDesign
// saves in the file's XMP metadata. The layout itself is not rendered.
(function () {
  window.ConvertIndd = async function (file) {
    if (file.size > 128 * 1024 * 1024) throw new Error("InDesign files are limited to 128 MB.");
    var u8 = new Uint8Array(await file.arrayBuffer());
    var magic = [0x06, 0x06, 0xed, 0xf5, 0xd8, 0x1d, 0x46, 0xe5];
    if (!magic.every(function (b, i) { return u8[i] === b; })) throw new Error("This is not an InDesign document.");
    var parts = [];
    for (var at = 0; at < u8.length; at += 32768) parts.push(String.fromCharCode.apply(null, u8.subarray(at, at + 32768)));
    var text = parts.join("");
    // a file can keep older metadata packets; the last one with pictures is the newest save
    var packets = text.split("<?xpacket begin=").slice(1).map(function (p) { var e = p.indexOf("<?xpacket end="); return e < 0 ? p : p.slice(0, e); });
    var found = [];
    for (var k = packets.length - 1; k >= 0 && !found.length; k--) {
      var re = /<(\w+):image>([^<]+)<\/\1:image>|\b\w+GImg:image="([^"]+)"/g, m;
      while ((m = re.exec(packets[k]))) {
        var b64 = (m[2] || m[3]).replace(/&#x?[0-9A-Fa-f]+;|\s/g, "");
        var raw;
        try { raw = atob(b64); } catch (e) { continue; }
        if (raw.charCodeAt(0) !== 0xff || raw.charCodeAt(1) !== 0xd8) continue;
        var data = new Uint8Array(raw.length);
        for (var i = 0; i < raw.length; i++) data[i] = raw.charCodeAt(i);
        found.push(data);
        if (found.length >= 500) break;
      }
    }
    if (!found.length) throw new Error("This document has no saved preview. In InDesign, turn on \"Always Save Preview Images with Documents\" and save again.");
    return found.map(function (d) { return new Blob([d], { type: "image/jpeg" }); });
  };
})();
