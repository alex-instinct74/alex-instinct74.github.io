// Blu-ray picture subtitles (.sup, PGS). Draws every subtitle as a transparent PNG and lists
// its timing. It does not read the words (no OCR).
(function () {
  function rle(data, w, h) {
    var out = new Uint8Array(w * h), i = 0, x = 0, y = 0;
    while (i < data.length && y < h) {
      var b = data[i++], color = b, len = 1;
      if (b === 0) {
        var c = data[i++];
        if (c === 0) { x = 0; y++; continue; }
        len = c & 63;
        if (c & 64) len = (len << 8) | data[i++];
        color = c & 128 ? data[i++] : 0;
      }
      if (x + len > w) len = w - x;
      out.fill(color, y * w + x, y * w + x + len);
      x += len;
    }
    return out;
  }
  function clock(ticks) {
    var ms = Math.round(ticks / 90), p = function (n, k) { return String(n).padStart(k || 2, "0"); };
    return p(Math.floor(ms / 3600000)) + ":" + p(Math.floor(ms / 60000) % 60) + ":" + p(Math.floor(ms / 1000) % 60) + "." + p(ms % 1000, 3);
  }
  window.ConvertPgs = async function (file) {
    if (file.size > 128 * 1024 * 1024) throw new Error("Subtitle files are limited to 128 MB.");
    var u8 = new Uint8Array(await file.arrayBuffer()), d = new DataView(u8.buffer);
    if (u8[0] !== 0x50 || u8[1] !== 0x47) throw new Error("This is not a Blu-ray (PGS) subtitle file.");
    var palettes = {}, objects = {}, show = null, cues = [], open = null, at = 0, pixels = 0;
    while (at + 13 <= u8.length) {
      if (u8[at] !== 0x50 || u8[at + 1] !== 0x47) throw new Error("This subtitle file is damaged partway through.");
      var pts = d.getUint32(at + 2), type = u8[at + 10], len = d.getUint16(at + 11), s = at + 13;
      if (s + len > u8.length) break;
      if (type === 0x16) {
        if (u8[s + 7] & 0x80) { palettes = {}; objects = {}; }
        show = { pts: pts, w: d.getUint16(s), h: d.getUint16(s + 2), palette: u8[s + 9], items: [] };
        for (var k = 0, p = s + 11; k < u8[s + 10] && p + 8 <= s + len; k++) {
          var cropped = u8[p + 3] & 0x80;
          show.items.push({ id: d.getUint16(p), x: d.getUint16(p + 4), y: d.getUint16(p + 6) });
          p += cropped ? 16 : 8;
        }
      } else if (type === 0x14) {
        var pal = palettes[u8[s]] || (palettes[u8[s]] = new Uint8ClampedArray(1024));
        for (var e = s + 2; e + 5 <= s + len; e += 5) {
          var Y = 1.164 * (u8[e + 1] - 16), Cr = u8[e + 2] - 128, Cb = u8[e + 3] - 128;
          pal.set([Y + 1.793 * Cr, Y - 0.213 * Cb - 0.533 * Cr, Y + 2.112 * Cb, u8[e + 4]], u8[e] * 4);
        }
      } else if (type === 0x15) {
        var id = d.getUint16(s), flag = u8[s + 3];
        if (flag & 0x80) objects[id] = { w: d.getUint16(s + 7), h: d.getUint16(s + 9), parts: [u8.subarray(s + 11, s + len)] };
        else if (objects[id]) objects[id].parts.push(u8.subarray(s + 4, s + len));
      } else if (type === 0x80 && show) {
        if (open) { open.end = show.pts; open = null; }
        var pal2 = palettes[show.palette], items = show.items.filter(function (i) { var o = objects[i.id]; return o && o.w && o.h && o.w <= 4096 && o.h <= 2304; });
        if (items.length && pal2) {
          var x0 = Math.min.apply(null, items.map(function (i) { return i.x; })), y0 = Math.min.apply(null, items.map(function (i) { return i.y; }));
          var x1 = Math.max.apply(null, items.map(function (i) { return i.x + objects[i.id].w; })), y1 = Math.max.apply(null, items.map(function (i) { return i.y + objects[i.id].h; }));
          var W = x1 - x0, H = y1 - y0;
          pixels += W * H;
          if (W > 4096 || H > 2304 || pixels > 400e6 || cues.length >= 5000) throw new Error("This subtitle file is too large to draw in the browser.");
          var rgba = new Uint8ClampedArray(W * H * 4), any = false;
          items.forEach(function (i) {
            var o = objects[i.id], data = o.parts.length === 1 ? o.parts[0] : new Uint8Array(o.parts.reduce(function (n, q) { return n + q.length; }, 0));
            if (o.parts.length > 1) { var off = 0; o.parts.forEach(function (q) { data.set(q, off); off += q.length; }); }
            var idx = rle(data, o.w, o.h);
            for (var y = 0; y < o.h; y++) for (var x = 0; x < o.w; x++) {
              var c4 = idx[y * o.w + x] * 4;
              if (!pal2[c4 + 3]) continue;
              any = true;
              rgba.set(pal2.subarray(c4, c4 + 4), ((i.y - y0 + y) * W + i.x - x0 + x) * 4);
            }
          });
          if (any) { open = { start: show.pts, end: null, x: x0, y: y0, width: W, height: H, rgba: rgba }; cues.push(open); }
        }
        show = null;
      }
      at = s + len;
    }
    if (!cues.length) throw new Error("No subtitle pictures were found in this file.");
    cues.forEach(function (c) { c.from = clock(c.start); c.to = c.end === null ? "" : clock(c.end); });
    return cues;
  };
})();
