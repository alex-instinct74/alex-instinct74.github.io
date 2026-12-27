// Sony Reader books (.lrf, BroadBand eBook): walk the page tree and pull out text and pictures.
(function () {
  async function inflate(bytes) {
    var stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate"));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  }
  function esc(s) { return s.replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]/g, "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"); }
  var IMAGE_KIND = { 0x11: ["jpg", "image/jpeg"], 0x12: ["png", "image/png"], 0x13: ["bmp", "image/bmp"], 0x14: ["gif", "image/gif"] };

  async function read(file) {
    if (file.size > 64 * 1024 * 1024) throw new Error("Books are limited to 64 MB.");
    var u8 = new Uint8Array(await file.arrayBuffer()), v = new DataView(u8.buffer);
    if (u8.length < 0x58 || u8[0] !== 76 || u8[1] || u8[2] !== 82 || u8[3] || u8[4] !== 70) throw new Error("This is not a Sony Reader .lrf book.");
    var key = v.getUint16(10, true), count = v.getUint32(16, true), index = v.getUint32(24, true);
    if (index + count * 16 > u8.length) throw new Error("This book is cut off or damaged.");
    var objects = new Map();
    for (var i = 0; i < count; i++) {
      var at = index + 16 * i, id = v.getUint32(at, true), off = v.getUint32(at + 4, true), size = v.getUint32(at + 8, true);
      if (off + size <= u8.length && size >= 8) objects.set(id, { type: v.getUint16(off + 6, true), bytes: u8.subarray(off, off + size) });
    }
    function find(b, tag, from) { for (var k = from || 0; k + 1 < b.length; k++) if (b[k] === tag && b[k + 1] === 0xf5) return k; return -1; }
    function u32(b, k) { return (b[k] | (b[k + 1] << 8) | (b[k + 2] << 16) | (b[k + 3] << 24)) >>> 0; }
    async function stream(o) {
      var b = o.bytes, start = find(b, 0x05);
      if (start < 6) return new Uint8Array(0);
      var length = u32(b, start - 4), flagAt = find(b, 0x54), flags = flagAt >= 0 ? b[flagAt + 2] | (b[flagAt + 3] << 8) : 0;
      var data = b.slice(start + 2, start + 2 + length);
      if (flags & 0x200) {
        var x = (data.length % key + 0x0f) & 0xff, n = data.length;
        if (n > 0x400 && (o.type === 0x11 || o.type === 0x19 || o.type === 0x16)) n = 0x400;
        for (var k = 0; k < n; k++) data[k] ^= x;
      }
      if ((flags & 0x100) && data.length > 4) data = await inflate(data.subarray(4));
      return data;
    }
    var seen = new Set(), pictures = new Map(), total = 0;
    async function walk(id, out, depth) {
      var o = objects.get(id);
      if (!o || depth > 8 || (seen.has(id) && o.type !== 0x0c)) return;
      seen.add(id);
      if (o.type === 0x0a) {
        var t = await stream(o), line = "";
        total += t.length;
        if (total > 40 * 1024 * 1024) throw new Error("This book is too large to convert here.");
        var flush = function () { var s = line.replace(/[ \t]+/g, " ").trim(); if (s) out.push({ text: s }); line = ""; };
        for (var p = 0; p + 1 < t.length; p += 2) {
          if (t[p + 1] !== 0xf5) continue;
          if (t[p] === 0xcc && p + 4 <= t.length) {
            var len = t[p + 2] | (t[p + 3] << 8);
            line += new TextDecoder("utf-16le").decode(t.subarray(p + 4, p + 4 + len));
            p += 2 + len;
          } else if (t[p] === 0xd2 || t[p] === 0xa2) flush();
          else if (t[p] === 0xd1 && p + 10 <= t.length) { flush(); await walk(u32(t, p + 6), out, depth + 1); p += 8; }
        }
        flush();
      } else if (o.type === 0x0c) {
        var ref = find(o.bytes, 0x4c);
        if (ref < 0) return;
        var src = u32(o.bytes, ref + 2), s = objects.get(src);
        if (!s) return;
        if (!pictures.has(src)) {
          var flagAt = find(s.bytes, 0x54), kind = IMAGE_KIND[flagAt >= 0 ? s.bytes[flagAt + 2] : 0];
          if (!kind) return;
          pictures.set(src, { name: "img" + src + "." + kind[0], mime: kind[1], data: await stream(s) });
        }
        out.push({ image: pictures.get(src).name });
      } else if (o.type === 0x06 || o.type === 0x0d || o.type === 0x02 || o.type === 0x08) {
        var b = await stream(o);
        for (var q = 0; q + 6 <= b.length; q += 2) {
          if (b[q + 1] !== 0xf5) continue;
          if (b[q] === 0x03) { await walk(u32(b, q + 2), out, depth + 1); q += 4; }
          else if (b[q] === 0x49 && q + 10 <= b.length) { await walk(u32(b, q + 6), out, depth + 1); q += 8; }
        }
      }
    }
    var pageIds = [];
    objects.forEach(function (o) {
      if (o.type !== 0x01) return;
      var k = find(o.bytes, 0x5c);
      if (k < 0) return;
      var n = o.bytes[k + 2] | (o.bytes[k + 3] << 8);
      for (var j = 0; j < n && k + 8 + 4 * j <= o.bytes.length; j++) pageIds.push(u32(o.bytes, k + 4 + 4 * j));
    });
    var sections = [];
    for (var s = 0; s < pageIds.length; s++) {
      var items = [];
      await walk(pageIds[s], items, 0);
      if (items.length) sections.push(items);
    }
    var title = "", author = "";
    try {
      var comp = v.getUint16(0x4c, true);
      var xml = await inflate(u8.subarray(0x58, 0x58 + comp - 4));
      var text = new TextDecoder(xml[0] === 0xff || xml[1] === 0 ? "utf-16le" : "utf-8").decode(xml);
      var doc = new DOMParser().parseFromString(text, "application/xml");
      var t1 = doc.querySelector("BookInfo > Title"), a1 = doc.querySelector("BookInfo > Author");
      title = t1 ? t1.textContent.trim() : ""; author = a1 ? a1.textContent.trim() : "";
    } catch (e) {}
    if (!sections.length) throw new Error("No readable text or pictures were found in this book.");
    return { title: title, author: author, sections: sections, pictures: Array.from(pictures.values()) };
  }

  window.ConvertLrf = async function (file, target, JSZip) {
    var book = await read(file), base = file.name.replace(/\.[^.]+$/, "");
    if (target === "txt") {
      var txt = book.sections.map(function (s) { return s.filter(function (i) { return i.text; }).map(function (i) { return i.text; }).join("\n\n"); }).filter(Boolean).join("\n\n\n");
      if (!txt) throw new Error("This book has pictures only; there is no text to save.");
      return new Blob([txt + "\n"], { type: "text/plain;charset=utf-8" });
    }
    var title = esc(book.title || base), uid = "urn:uuid:" + (crypto.randomUUID ? crypto.randomUUID() : Date.now());
    var zip = new JSZip();
    zip.file("mimetype", "application/epub+zip", { compression: "STORE" });
    zip.file("META-INF/container.xml", '<?xml version="1.0" encoding="utf-8"?>\n<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>\n');
    var manifest = '<item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml"/>', spine = "", nav = "";
    book.sections.forEach(function (items, n) {
      var name = "part" + (n + 1) + ".xhtml";
      var body = items.map(function (i) { return i.image ? '<p><img src="' + i.image + '" alt="" style="max-width:100%"/></p>' : "<p>" + esc(i.text) + "</p>"; }).join("\n");
      zip.file("OEBPS/" + name, '<?xml version="1.0" encoding="utf-8"?>\n<!DOCTYPE html>\n<html xmlns="http://www.w3.org/1999/xhtml"><head><title>' + title + '</title></head><body>\n' + body + "\n</body></html>\n");
      var first = items.find(function (i) { return i.text; });
      var label = esc(first ? Array.from(first.text).slice(0, 60).join("") : "Part " + (n + 1));
      manifest += '<item id="p' + n + '" href="' + name + '" media-type="application/xhtml+xml"/>';
      spine += '<itemref idref="p' + n + '"/>';
      nav += '<navPoint id="n' + n + '" playOrder="' + (n + 1) + '"><navLabel><text>' + label + '</text></navLabel><content src="' + name + '"/></navPoint>';
    });
    book.pictures.forEach(function (p, n) { zip.file("OEBPS/" + p.name, p.data); manifest += '<item id="i' + n + '" href="' + p.name + '" media-type="' + p.mime + '"/>'; });
    zip.file("OEBPS/content.opf", '<?xml version="1.0" encoding="utf-8"?>\n<package xmlns="http://www.idpf.org/2007/opf" unique-identifier="bid" version="2.0"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>' + title + "</dc:title>" + (book.author ? "<dc:creator>" + esc(book.author) + "</dc:creator>" : "") + '<dc:identifier id="bid">' + uid + '</dc:identifier><dc:language>en</dc:language></metadata><manifest>' + manifest + '</manifest><spine toc="ncx">' + spine + "</spine></package>\n");
    zip.file("OEBPS/toc.ncx", '<?xml version="1.0" encoding="utf-8"?>\n<ncx xmlns="http://www.daisy.org/z3986/2005/ncx/" version="2005-1"><head><meta name="dtb:uid" content="' + uid + '"/></head><docTitle><text>' + title + "</text></docTitle><navMap>" + nav + "</navMap></ncx>\n");
    return zip.generateAsync({ type: "blob", mimeType: "application/epub+zip", compression: "DEFLATE" });
  };
})();
