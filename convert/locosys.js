// GPS logger files to GPX: SiRF binary .sbn (geodetic message 41) and Locosys .sbp.
(function () {
  var stamp = function (y, mo, d, h, mi, ms) {
    if (y < 1990 || y > 2100 || mo < 1 || mo > 12 || d < 1 || d > 31 || h > 23 || mi > 59 || ms >= 61000) return null;
    return new Date(Date.UTC(y, mo - 1, d, h, mi) + ms).toISOString().replace(".000Z", "Z");
  };
  var point = function (p) {
    return '<trkpt lat="' + p.lat.toFixed(7) + '" lon="' + p.lon.toFixed(7) + '"><ele>' + p.ele.toFixed(2) + "</ele>" + (p.time ? "<time>" + p.time + "</time>" : "") + (p.sat ? "<sat>" + p.sat + "</sat>" : "") + (p.hdop ? "<hdop>" + p.hdop.toFixed(1) + "</hdop>" : "") + "</trkpt>";
  };
  var usable = function (p) { return Math.abs(p.lat) <= 90 && Math.abs(p.lon) <= 180 && (p.lat || p.lon); };
  var sbn = function (u8, d) {
    var points = [], frames = 0, at = 0;
    while (at + 8 <= u8.length) {
      if (u8[at] !== 0xa0 || u8[at + 1] !== 0xa2) { at++; continue; }
      var n = d.getUint16(at + 2), body = at + 4, end = body + n;
      if (end + 4 > u8.length || u8[end + 2] !== 0xb0 || u8[end + 3] !== 0xb3) { at++; continue; }
      var sum = 0;
      for (var i = body; i < end; i++) sum = (sum + u8[i]) & 0x7fff;
      if (sum !== d.getUint16(end)) { at++; continue; }
      frames++;
      if (u8[body] === 41 && n >= 91 && d.getUint16(body + 1) === 0 && [3, 4, 5, 6].indexOf(d.getUint16(body + 3) & 7) >= 0) {
        var p = { lat: d.getInt32(body + 23) / 1e7, lon: d.getInt32(body + 27) / 1e7, ele: d.getInt32(body + 35) / 100, sat: u8[body + 88], hdop: u8[body + 89] / 5, time: stamp(d.getUint16(body + 11), u8[body + 13], u8[body + 14], u8[body + 15], u8[body + 16], d.getUint16(body + 17)) };
        if (usable(p)) points.push(p);
      }
      at = end + 4;
    }
    if (!frames) throw new Error("This .sbn file isn't a SiRF GPS log. (ArcGIS also uses .sbn, for shapefile indexes, which hold no track.)");
    return points;
  };
  var sbp = function (u8, d) {
    if (u8.length < 96 || u8[2] !== 0xa0 || u8[3] !== 0xa2 || u8[6] !== 0xfd) throw new Error("This isn't a Locosys .sbp GPS log.");
    var points = [];
    for (var at = 64; at + 32 <= u8.length; at += 32) {
      var t = d.getUint32(at + 4, true), ym = t >>> 22;
      var p = { lat: d.getInt32(at + 12, true) / 1e7, lon: d.getInt32(at + 16, true) / 1e7, ele: d.getInt32(at + 20, true) / 100, sat: u8[at + 1], hdop: u8[at] / 5, time: stamp(2000 + Math.floor(ym / 12), ym % 12, (t >>> 17) & 31, (t >>> 12) & 31, (t >>> 6) & 63, d.getUint16(at + 2, true)) };
      if (p.time && usable(p)) points.push(p);
    }
    return points;
  };
  window.ConvertLocosys = function (buffer, ext) {
    var u8 = new Uint8Array(buffer), points = (ext === "sbn" ? sbn : sbp)(u8, new DataView(buffer));
    if (!points.length) throw new Error("This GPS log holds no position fixes.");
    return ['<?xml version="1.0" encoding="UTF-8"?>', '<gpx version="1.1" creator="Converter" xmlns="http://www.topografix.com/GPX/1/1">', "<trk><trkseg>"].concat(points.map(point), ["</trkseg></trk>", "</gpx>"]).join("\n") + "\n";
  };
})();
