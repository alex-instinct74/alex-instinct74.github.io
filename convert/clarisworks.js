// ClarisWorks / AppleWorks documents (.cwk, .cws): gather the text stored in each zone.
(function () {
  window.ConvertClarisWorks = async function (file) {
    if (file.size > 32 * 1024 * 1024) throw new Error("Documents are limited to 32 MB.");
    var d = new Uint8Array(await file.arrayBuffer()), v = new DataView(d.buffer);
    var tag = function (at, s) { for (var i = 0; i < s.length; i++) if (d[at + i] !== s.charCodeAt(i)) return false; return true; };
    if (d.length < 16 || !tag(4, "BOBO")) throw new Error("This is not a ClarisWorks or AppleWorks 6 document (Apple's .cwk format).");
    var zones = [];
    for (var i = 0; i + 8 < d.length; i++) if (tag(i, "DSET")) zones.push(i);
    var parts = [];
    zones.forEach(function (start, n) {
      var end = n + 1 < zones.length ? zones[n + 1] : d.length, j = start + 8 + v.getUint32(start + 4), chunks = [];
      // a zone is a run of length-prefixed blocks; the ones without zero bytes hold its text
      while (j + 4 <= end) {
        var len = v.getUint32(j);
        if (len > end - j - 4) break;
        var b = d.subarray(j + 4, j + 4 + len);
        j += 4 + len;
        var stop = b.length;
        while (stop && b[stop - 1] === 0) stop--;
        b = b.subarray(0, stop);
        var printable = 0;
        for (var k = 0; k < b.length; k++) { if (b[k] === 0) { printable = -1; break; } if (b[k] >= 32 || b[k] === 9 || b[k] === 13) printable++; }
        if (b.length && printable >= b.length * 0.9) chunks.push(b);
      }
      if (!chunks.length) return;
      var all = new Uint8Array(chunks.reduce(function (s, c) { return s + c.length; }, 0)), at = 0;
      chunks.forEach(function (c) { all.set(c, at); at += c.length; });
      parts.push(all);
    });
    // Japanese editions store Shift-JIS; everything else is Mac Roman
    var high = 0, kana = 0;
    parts.forEach(function (p) {
      for (var k = 0; k < p.length; k++) if (p[k] >= 0x80) { high++; if ((p[k] === 0x82 && p[k + 1] >= 0x9f) || (p[k] === 0x83 && p[k + 1] >= 0x40 && p[k + 1] <= 0x96)) { kana++; k++; high++; } }
    });
    var decoder = new TextDecoder(high > 8 && kana * 2 > high * 0.3 ? "shift_jis" : "macintosh");
    var text = parts.map(function (p) {
      return decoder.decode(p).replace(/\r|\x0b|\x0c/g, "\n").replace(/[\x00-\x08\x0e-\x1f]/g, "").replace(/\s+$/, "");
    }).filter(function (s) { return s.trim(); }).join("\n\n");
    if (!text) throw new Error("No text was found in this document (drawings and pictures are not converted).");
    return new Blob([text + "\n"], { type: "text/plain;charset=utf-8" });
  };
})();
