// QlikView / Qlik Sense data files (.qvd) to CSV.
(function () {
  var LIMIT = 6000000;
  var cell = function (s) {
    if (/^[=+\-@\t\r]/.test(s) && !/^-?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/.test(s)) s = "'" + s;
    return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  };
  var damaged = function () { throw new Error("This QVD file is damaged or cut off."); };
  window.ConvertQvd = function (buffer) {
    var u8 = new Uint8Array(buffer), d = new DataView(buffer), utf8 = new TextDecoder("utf-8");
    var head = utf8.decode(u8.subarray(0, Math.min(u8.length, 8 * 1024 * 1024)));
    var end = head.indexOf("</QvdTableHeader>");
    if (head.indexOf("<QvdTableHeader") < 0 || end < 0) throw new Error("This is not a QlikView QVD file.");
    var xml = head.slice(head.indexOf("<QvdTableHeader"), end + 17);
    var doc = new DOMParser().parseFromString(xml, "application/xml");
    if (doc.getElementsByTagName("parsererror").length) damaged();
    var root = doc.documentElement;
    var text = function (el, name) { for (var c = el.firstElementChild; c; c = c.nextElementSibling) if (c.tagName === name) return c.textContent; return ""; };
    var int = function (el, name) { var v = Number(text(el, name).trim()); if (!Number.isInteger(v)) damaged(); return v; };
    if (text(root, "Compression").trim()) throw new Error("This QVD file is compressed or encrypted, which isn't supported.");
    // the binary part starts after the header's closing tag, a line break and one zero byte
    var base = u8.indexOf(0, new TextEncoder().encode(head.slice(0, end + 17)).length) + 1;
    if (base <= 0) damaged();
    var holder = Array.from(root.children).find(function (c) { return c.tagName === "Fields"; });
    var fields = holder ? Array.from(holder.children) : [];
    if (!fields.length) throw new Error("This QVD file has no columns.");
    var rows = int(root, "NoOfRecords"), size = int(root, "RecordByteSize"), index = base + int(root, "Offset");
    if (rows < 0 || size < 0) damaged();
    if (rows * fields.length > LIMIT) throw new Error("This table has too many cells to convert in the browser.");
    if (index + rows * size > u8.length) damaged();
    var cols = fields.map(function (f) {
      var at = base + int(f, "Offset"), stop = at + int(f, "Length"), count = int(f, "NoOfSymbols");
      var off = int(f, "BitOffset"), width = int(f, "BitWidth"), bias = int(f, "Bias");
      if (at < base || stop > u8.length || count < 0 || count > stop - at || width < 0 || width > 52 || off < 0 || off + width > size * 8) damaged();
      var str = function () { var z = u8.indexOf(0, at); if (z < 0 || z >= stop) damaged(); var s = utf8.decode(u8.subarray(at, z)); at = z + 1; return s; };
      var symbols = new Array(count);
      for (var i = 0; i < count; i++) {
        if (at >= stop) damaged();
        var type = u8[at++], n = null;
        if (type === 1 || type === 5) { if (at + 4 > stop) damaged(); n = d.getInt32(at, true); at += 4; }
        else if (type === 2 || type === 6) { if (at + 8 > stop) damaged(); n = d.getFloat64(at, true); at += 8; }
        else if (type !== 4) damaged();
        // types 5 and 6 keep the number and also the text Qlik shows for it
        symbols[i] = cell(type >= 4 ? str() : String(n));
      }
      return { name: cell(text(f, "FieldName")), symbols: symbols, off: off, width: width, bias: bias };
    });
    var out = [cols.map(function (c) { return c.name; }).join(",")];
    for (var r = 0; r < rows; r++) {
      var rec = index + r * size, line = new Array(cols.length);
      for (var k = 0; k < cols.length; k++) {
        var c = cols[k], v = 0, got = 0;
        while (got < c.width) {
          var bit = c.off + got, take = Math.min(8 - (bit & 7), c.width - got);
          v += ((u8[rec + (bit >> 3)] >> (bit & 7)) & ((1 << take) - 1)) * Math.pow(2, got);
          got += take;
        }
        var s = v + c.bias;
        if (s >= c.symbols.length) { if (c.symbols.length) damaged(); s = -1; }
        line[k] = s < 0 ? "" : c.symbols[s];
      }
      out.push(line.join(","));
    }
    return { text: out.join("\r\n") + "\r\n", rows: rows, columns: cols.length };
  };
})();
