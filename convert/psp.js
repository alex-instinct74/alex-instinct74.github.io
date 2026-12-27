// PaintShop Pro images (.pspimage, .psp, .tub). Reads the flattened "composite" picture the
// program saves next to the layers. Layers themselves are not re-blended here.
(function () {
  async function inflate(bytes, limit) {
    var reader = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate")).getReader(), parts = [], size = 0;
    for (;;) {
      var step = await reader.read();
      if (step.done) break;
      size += step.value.length;
      if (size > limit) { reader.cancel(); throw new Error("Damaged PaintShop Pro picture data."); }
      parts.push(step.value);
    }
    var out = new Uint8Array(size), at = 0;
    parts.forEach(function (p) { out.set(p, at); at += p.length; });
    return out;
  }
  function unrle(src, max) {
    var out = new Uint8Array(max), o = 0, i = 0;
    while (i < src.length && o < max) {
      var n = src[i++];
      if (n > 128) { var v = src[i++]; for (n -= 128; n && o < max; n--) out[o++] = v; }
      else { var run = src.subarray(i, i + Math.min(n, max - o)); out.set(run, o); o += run.length; i += n; }
    }
    return out.subarray(0, o);
  }
  // returns { blob | pixels, width, height, full }
  window.ConvertPsp = async function (file) {
    if (file.size > 128 * 1024 * 1024) throw new Error("PaintShop Pro files are limited to 128 MB.");
    var u8 = new Uint8Array(await file.arrayBuffer()), d = new DataView(u8.buffer);
    if (String.fromCharCode.apply(null, u8.subarray(0, 24)) !== "Paint Shop Pro Image Fil") throw new Error("This is not a PaintShop Pro image. (A Sony PSP file with the same ending is something else.)");
    if (d.getUint16(32, true) < 4) throw new Error("PaintShop Pro 5 files don't carry a flattened picture this converter can read.");
    function blocks(at, end) {
      var list = [];
      while (at + 10 <= end && u8[at] === 0x7e && u8[at + 1] === 0x42 && u8[at + 2] === 0x4b && u8[at + 3] === 0) {
        var len = d.getUint32(at + 6, true);
        if (len > end - at - 10) throw new Error("This PaintShop Pro file is cut off.");
        list.push({ id: d.getUint16(at + 4, true), start: at + 10, end: at + 10 + len });
        at += 10 + len;
      }
      return list;
    }
    var top = blocks(36, u8.length);
    var head = top.find(function (b) { return b.id === 0; }), bank = top.find(function (b) { return b.id === 16; });
    if (!head || !bank) throw new Error("This file has no saved flattened picture.");
    var canvasW = d.getUint32(head.start + 4, true), canvasH = d.getUint32(head.start + 8, true);
    var inner = blocks(bank.start + d.getUint32(bank.start, true), bank.end);
    var attrs = inner.filter(function (b) { return b.id === 17; }).map(function (b) {
      var s = b.start;
      return { w: d.getUint32(s + 4, true), h: d.getUint32(s + 8, true), depth: d.getUint16(s + 12, true), comp: d.getUint16(s + 14, true) };
    });
    var images = inner.filter(function (b) { return b.id === 9 || b.id === 18; });
    var choices = images.map(function (b, i) { return { block: b, a: attrs[i] }; }).filter(function (c) {
      return c.a && c.a.w && c.a.h && c.a.w * c.a.h <= 40e6 && (c.block.id === 18 || (c.a.depth === 24 && c.a.comp <= 2));
    }).sort(function (x, y) { return y.a.w * y.a.h - x.a.w * x.a.h; });
    if (!choices.length) throw new Error("This file's saved picture uses a color depth this converter can't read.");
    var pick = choices[0], w = pick.a.w, h = pick.a.h, s = pick.block.start;
    var result = { width: w, height: h, full: w === canvasW && h === canvasH };
    if (pick.block.id === 18) {
      var jpg = s + d.getUint32(s, true), length = d.getUint32(s + 4, true);
      if (u8[jpg] !== 0xff || u8[jpg + 1] !== 0xd8 || jpg + length > pick.block.end) throw new Error("Damaged PaintShop Pro preview.");
      result.blob = new Blob([u8.slice(jpg, jpg + length)], { type: "image/jpeg" });
      return result;
    }
    var rgba = new Uint8ClampedArray(w * h * 4).fill(255), seen = 0;
    var channels = blocks(s + d.getUint32(s, true), pick.block.end).filter(function (b) { return b.id === 5; });
    for (var k = 0; k < channels.length; k++) {
      var c = channels[k].start, data = c + d.getUint32(c, true), packed = d.getUint32(c + 4, true);
      var kind = d.getUint16(c + 12, true), color = d.getUint16(c + 14, true);
      var slot = color >= 1 && color <= 3 ? color - 1 : (color === 0 && (kind === 1 || kind === 9) ? 3 : -1);
      if (slot < 0 || data + packed > channels[k].end) continue;
      var raw = u8.subarray(data, data + packed), stride = (w + 3) & ~3;
      var plane = pick.a.comp === 2 ? await inflate(raw, stride * h * 3) : pick.a.comp === 1 ? unrle(raw, stride * h) : raw;
      if (plane.length === w * h) stride = w;
      else if (plane.length !== stride * h) throw new Error("Damaged PaintShop Pro picture data.");
      for (var y = 0; y < h; y++) for (var x = 0; x < w; x++) rgba[(y * w + x) * 4 + slot] = plane[y * stride + x];
      if (slot < 3) seen |= 1 << slot;
    }
    if (seen !== 7) throw new Error("This file's flattened picture is missing a color channel.");
    result.pixels = rgba;
    return result;
  };
})();
