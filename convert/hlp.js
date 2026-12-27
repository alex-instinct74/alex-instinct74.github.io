// Windows Help files (.hlp, WinHelp 3.0 to 4.0): read the internal file system, undo the
// LZ77 and phrase compression and collect the text of every topic.
// Format details follow Manfred Winterhoff's helpdeco.
(function () {
  function lz77(src, limit) {
    var out = [], win = new Uint8Array(4096), pos = 0, i = 0;
    while (i < src.length && out.length < limit) {
      var bits = src[i++];
      for (var m = 1; m < 256 && i < src.length; m <<= 1) {
        if (bits & m) {
          if (i + 1 >= src.length) { i = src.length; break; }
          var w = src[i] | (src[i + 1] << 8); i += 2;
          var len = (w >> 12) + 3, back = pos - (w & 0xfff) - 1;
          while (len-- > 0) { var c = win[back++ & 0xfff]; win[pos++ & 0xfff] = c; out.push(c); }
        } else { var b = src[i++]; win[pos++ & 0xfff] = b; out.push(b); }
      }
    }
    return Uint8Array.from(out);
  }
  function u16(d, o) { return d[o] | (d[o + 1] << 8); }
  function u32(d, o) { return (d[o] | (d[o + 1] << 8) | (d[o + 2] << 16) | (d[o + 3] << 24)) >>> 0; }

  function parse(d) {
    if (d.length < 16 || u32(d, 0) !== 0x00035f3f) throw new Error("This is not a Windows Help (.hlp) file.");
    function cstr(o) { var e = d.indexOf(0, o); return e < 0 ? d.length : e; }
    var files = new Map(), dir = u32(d, 4), head = dir + 9, pages = head + 38;
    if (head + 38 > d.length || u16(d, head) !== 0x293b) throw new Error("This help file is damaged.");
    var pageSize = u16(d, head + 4), root = u16(d, head + 26), levels = u16(d, head + 32), page = root;
    for (var level = 1; level < levels; level++) page = u16(d, pages + page * pageSize + 4);
    for (var guard = 0; page !== 0xffff && guard < 4096; guard++) {
      var at = pages + page * pageSize, n = u16(d, at + 2), o = at + 8;
      for (var i = 0; i < n && o < d.length; i++) {
        var end = cstr(o), name = String.fromCharCode.apply(null, d.subarray(o, end)), off = u32(d, end + 1);
        o = end + 5;
        if (off + 9 <= d.length) files.set(name, d.subarray(off + 9, off + 9 + u32(d, off + 4)));
      }
      page = u16(d, at + 6);
    }
    return files;
  }

  function phrases(files, before31) {
    var idx = files.get("|PhrIndex"), img = files.get("|PhrImage"), list = [], i;
    if (idx && img) {
      var count = u32(idx, 4), size = u32(idx, 12), packed = u32(idx, 16), bits = u16(idx, 24) & 15;
      var data = size === packed ? img : lz77(img, size), word = 0, mask = 0, o = 28;
      var bit = function () {
        mask = (mask << 1) >>> 0;
        if (!mask) { word = u32(idx, o); o += 4; mask = 1; }
        return (word & mask) !== 0;
      };
      if (count > 1000000) throw new Error("This help file is damaged.");
      var offset = 0;
      for (i = 0; i < count && o <= idx.length + 4; i++) {
        var len = 1;
        while (bit() && o <= idx.length) len += 1 << bits;
        for (var k = 0; k < Math.max(bits, 1) && k < 5; k++) if (bit()) len += 1 << k;
        list.push(data.subarray(offset, offset + len));
        offset += len;
      }
      return { hall: true, list: list };
    }
    var f = files.get("|Phrases");
    if (!f) return { hall: false, list: list };
    var p = 0, total = u16(f, p); p += 2;
    var wide = total === 0x0800;
    if (wide) { total = u16(f, p); p += 2; }
    if (u16(f, p) !== 0x0100) return { hall: false, list: list };
    p += 2;
    var text, table, base = (total + 1) * 2;
    if (before31) { table = p; text = f.subarray(p + base); }
    else {
      var length = u32(f, p); p += 4;
      if (wide) p += 30;
      table = p;
      text = lz77(f.subarray(p + base), length);
    }
    for (i = 0; i < total; i++) list.push(text.subarray(u16(f, table + i * 2) - base, u16(f, table + i * 2 + 2) - base));
    return { hall: false, list: list };
  }

  function expand(src, ph, size) {
    var out = new Uint8Array(size + 64), n = 0, i = 0;
    function byte(c) { if (n < out.length) out[n++] = c; }
    function phrase(k) { var s = ph.list[k]; if (s) for (var j = 0; j < s.length; j++) byte(s[j]); }
    while (i < src.length) {
      var c = src[i++];
      if (ph.hall) {
        if (!(c & 1)) phrase(c >> 1);
        else if ((c & 3) === 1) phrase(128 + (c >> 2) * 256 + src[i++]);
        else if ((c & 7) === 3) { for (var a = c; a > 0; a -= 8) byte(src[i++]); }
        else if ((c & 15) === 7) { for (var b = c; b > 0; b -= 16) byte(32); }
        else { for (var e = c; e > 0; e -= 16) byte(0); }
      } else if (c > 0 && c < 16) {
        var num = 256 * (c - 1) + src[i++];
        phrase(num >> 1);
        if (num & 1) byte(32);
      } else byte(c);
    }
    return out.subarray(0, size);
  }

  function read(d) {
    var files = parse(d), sys = files.get("|SYSTEM"), topic = files.get("|TOPIC");
    if (!sys || !topic) throw new Error("This help file has no topics to read.");
    var minor = u16(sys, 2), flags = u16(sys, 10), before31 = minor < 16;
    var packed = !before31 && (flags === 4 || flags === 8);
    var blockSize = before31 || flags === 8 ? 2048 : 4096, span = before31 ? 2048 : 0x4000;
    var ph = phrases(files, before31), decoder = new TextDecoder("windows-1252");
    var title = "";
    if (before31) title = decoder.decode(sys.subarray(12, Math.max(12, sys.indexOf(0, 12))));
    else for (var s = 12; s + 4 <= sys.length;) {
      var type = u16(sys, s), size = u16(sys, s + 2);
      if (type === 1) title = decoder.decode(sys.subarray(s + 4, s + 4 + size)).replace(/\0[\s\S]*/, "");
      s += 4 + size;
    }
    var cache = new Map();
    function block(n) {
      if (!cache.has(n)) {
        var at = n * blockSize;
        var raw = topic.subarray(at + 12, Math.min(at + blockSize, topic.length));
        cache.set(n, at >= topic.length ? null : packed ? lz77(raw, 0x4000) : raw);
      }
      return cache.get(n);
    }
    var cursor = 0;
    function readAt(pos, length) {
      var out = new Uint8Array(length), got = 0;
      while (got < length) {
        var n = Math.floor((pos - 12) / span), off = (pos - 12) % span, b = block(n);
        if (!b) break;
        var take = Math.max(0, Math.min(length - got, b.length - off));
        out.set(b.subarray(off, off + take), got);
        got += take;
        pos += take;
        if (got < length) pos = (n + 1) * span + 12;
      }
      cursor = pos;
      return out.subarray(0, got);
    }

    var topics = [], current = null, pos = 12, total = 0, seen = new Set();
    function start(name) { current = { title: name, lines: [] }; topics.push(current); }
    while (!seen.has(pos)) {
      seen.add(pos);
      var link = readAt(pos, 21);
      if (link.length < 21) break;
      var blockLen = u32(link, 0), len2 = u32(link, 4), next = u32(link, 12), len1 = u32(link, 16), record = link[20];
      if (len1 < 21 || blockLen < len1 || blockLen > 0x200000 || len2 > 0x800000) break;
      var one = readAt(cursor, len1 - 21), two = null;
      var stored = blockLen - len1;
      if (stored > 0) {
        if (len2 <= stored) { two = readAt(cursor, len2); if (len2 < stored) readAt(cursor, stored - len2); }
        else two = expand(readAt(cursor, stored), ph, len2);
      }
      total += len2;
      if (total > 40 * 1024 * 1024) throw new Error("This help file is too large to convert here.");
      if (record === 2) {
        var zero = two ? two.indexOf(0) : -1;
        start(two ? decoder.decode(two.subarray(0, zero < 0 ? two.length : zero)) : "");
      } else if (two && (record === 1 || record === 0x20 || record === 0x23)) {
        if (!current) start("");
        body(one, two, record, current.lines);
      }
      if (before31) { if (!next || pos + next >= topic.length) break; pos += next; }
      else { if (!next || next === 0xffffffff || next <= pos) break; pos = next; }
    }

    // one record: paragraph layout bytes, then commands interleaved with NUL-terminated strings
    function body(c, text, record, lines) {
      var p = 0, t = 0, line = "";
      function word() { var v; if (c[p] & 1) { v = u16(c, p) >> 1; p += 2; } else { v = c[p] >> 1; p += 1; } return v; }
      function long() { var v; if (c[p] & 1) { v = (u32(c, p) >>> 1) - 0x40000000; p += 4; } else { v = (u16(c, p) >> 1) - 0x4000; p += 2; } return v; }
      function flush() { lines.push(line.replace(/[ \t]+$/, "")); line = ""; }
      long();
      if (record !== 1) word();
      var table = record === 0x23;
      if (table) {
        var cols = c[p++], kind = c[p++];
        if (kind === 0 || kind === 2) p += 2;
        p += 4 * cols;
      }
      for (var col = 0; (table ? p + 1 < c.length && u16(c, p) !== 0xffff : col === 0) && p < c.length; col++) {
        var thisCol = 0;
        if (table) { thisCol = u16(c, p); p += 5; }
        p += 4;
        var f = u16(c, p); p += 2;
        if (f & 0x0001) long();
        for (var m = 0x0002; m <= 0x0040; m <<= 1) if (f & m) p += c[p] & 1 ? 2 : 1;
        if (f & 0x0100) p += 3;
        if (f & 0x0200) {
          var tabs = (c[p] & 1) ? (u16(c, p) >> 1) - 0x4000 : (c[p] >> 1) - 0x40;
          p += c[p] & 1 ? 2 : 1;
          while (tabs-- > 0 && p < c.length) if (word() & 0x4000) word();
        }
        while (true) {
          var end = text.indexOf(0, t);
          if (end < 0) end = text.length;
          if (end > t) line += decoder.decode(text.subarray(t, end));
          t = end + 1;
          if (p >= c.length) break;
          var op = c[p];
          if (op === 0xff) { p++; break; }
          if (op === 0x80 || op === 0x21) p += 3;
          else if (op === 0x20) p += 5;
          else if (op === 0x81) { flush(); p++; }
          else if (op === 0x82) {
            if (!table || c[p + 1] !== 0xff) flush();
            else if (u16(c, p + 2) === 0xffff || u16(c, p + 2) === thisCol) flush();
            else line += "\t";
            p++;
          }
          else if (op === 0x83) { line += "\t"; p++; }
          else if (op >= 0x86 && op <= 0x88) {
            var sub = c[p + 1]; p += 2;
            var size = long();
            if (sub === 0x22) word();
            p += Math.max(0, size);
          }
          else if (op === 0x8b) { line += "\u00a0"; p++; }
          else if (op === 0x8c) { line += "-"; p++; }
          else if (op === 0xc8 || op === 0xcc || op === 0xea || op === 0xeb || op === 0xee || op === 0xef) p += u16(c, p + 1) + 3;
          else if ((op >= 0xe0 && op <= 0xe3) || op === 0xe6 || op === 0xe7) p += 5;
          else p++;
        }
      }
      if (line) flush();
    }
    return { title: title, topics: topics };
  }

  window.ConvertHlp = async function (file) {
    if (file.size > 32 * 1024 * 1024) throw new Error("Help files are limited to 32 MB.");
    var book = read(new Uint8Array(await file.arrayBuffer()));
    var parts = book.topics.map(function (t) {
      var body = t.lines.join("\n").replace(/[\x00-\x08\x0b-\x1f]/g, "").replace(/\n{3,}/g, "\n\n").replace(/^\n+|\s+$/g, "");
      var head = t.title && body.split("\n")[0].trim() !== t.title.trim() ? t.title : "";
      return [head, body].filter(Boolean).join("\n\n");
    }).filter(Boolean);
    if (!parts.length) throw new Error("No topic text was found in this help file.");
    var all = (book.title ? book.title + "\n\n" : "") + parts.join("\n\n\n");
    return new Blob([all + "\n"], { type: "text/plain;charset=utf-8" });
  };
})();
