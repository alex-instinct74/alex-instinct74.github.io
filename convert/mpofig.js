// Multi-picture camera files (.mpo) and Figma local copies (.fig).
(function () {
  // Every picture stored in an MPO, as the original JPEG bytes.
  window.ConvertMpo = async function (file) {
    if (file.size > 128 * 1024 * 1024) throw new Error("MPO files are limited to 128 MB.");
    var u8 = new Uint8Array(await file.arrayBuffer()), d = new DataView(u8.buffer);
    if (u8[0] !== 0xff || u8[1] !== 0xd8) throw new Error("This is not an MPO photo.");
    var at = 2, base = -1;
    while (at + 4 <= u8.length && u8[at] === 0xff && u8[at + 1] !== 0xda) {
      var len = d.getUint16(at + 2);
      if (u8[at + 1] === 0xe2 && String.fromCharCode(u8[at + 4], u8[at + 5], u8[at + 6], u8[at + 7]) === "MPF\0") { base = at + 8; break; }
      at += 2 + len;
    }
    if (base < 0) throw new Error("This file has no multi-picture index, so it is an ordinary JPEG.");
    var le = u8[base] === 0x49, u16 = function (o) { return d.getUint16(o, le); }, u32 = function (o) { return d.getUint32(o, le); };
    var ifd = base + u32(base + 4), count = u16(ifd), table = -1, size = 0;
    for (var i = 0; i < count; i++) {
      var e = ifd + 2 + i * 12;
      if (u16(e) === 0xb002) { size = u32(e + 4); table = base + u32(e + 8); }
    }
    if (table < 0 || size < 16 || size > 16 * 64 || table + size > u8.length) throw new Error("Damaged multi-picture index.");
    var out = [];
    for (var k = 0; k < size / 16; k++) {
      var row = table + k * 16, length = u32(row + 4), offset = u32(row + 8);
      var start = offset ? base + offset : 0;
      // some editors grow the index by a couple of bytes without updating the offsets
      for (var slip = 1; offset && slip <= 4 && !(u8[start] === 0xff && u8[start + 1] === 0xd8); slip++) if (u8[base + offset + slip] === 0xff && u8[base + offset + slip + 1] === 0xd8) start = base + offset + slip;
      if (!length || start + length > u8.length + 4 || u8[start] !== 0xff || u8[start + 1] !== 0xd8) throw new Error("This MPO is cut off or its picture index is damaged.");
      out.push(new Blob([u8.slice(start, start + length)], { type: "image/jpeg" }));
    }
    return out;
  };
  // zip is an already loaded JSZip archive of the .fig
  window.ConvertFig = async function (zip, target) {
    if (!zip.file("canvas.fig")) throw new Error("This zip is not a Figma local copy.");
    if (target === "png") {
      var thumb = zip.file("thumbnail.png");
      if (!thumb) throw new Error("This Figma file has no saved preview.");
      return [{ name: "preview.png", data: await thumb.async("uint8array") }];
    }
    var list = zip.file(/^images\/[^\/]+$/), out = [], total = 0;
    if (!list.length) throw new Error("This Figma file has no placed pictures to extract.");
    if (list.length > 500) throw new Error("This Figma file holds more than 500 pictures.");
    for (var i = 0; i < list.length; i++) {
      var b = await list[i].async("uint8array");
      total += b.length;
      if (total > 256 * 1024 * 1024) throw new Error("The pictures in this file are over 256 MB.");
      var ext = b[0] === 0x89 && b[1] === 0x50 ? "png" : b[0] === 0xff && b[1] === 0xd8 ? "jpg" : b[0] === 0x47 && b[1] === 0x49 ? "gif" : b[8] === 0x57 && b[9] === 0x45 ? "webp" : "bin";
      out.push({ name: "image-" + (i + 1) + "." + ext, data: b });
    }
    return out;
  };
})();
