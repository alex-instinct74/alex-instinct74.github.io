// Garmin MapSource / BaseCamp databases (.gdb, versions 1 to 3) to GPX.
// Record layout follows GPSBabel's published reader.
(function () {
  var esc = function (s) { return String(s).replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]/g, "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"); };
  var damaged = function () { throw new Error("This Garmin database is damaged or cut off."); };
  window.ConvertGdb = function (buffer) {
    var u8 = new Uint8Array(buffer), d = new DataView(buffer), at = 0, end = u8.length, ver = 1, decoder = new TextDecoder("windows-1252");
    var need = function (n) { if (n < 0 || at + n > end) damaged(); };
    var skip = function (n) { need(n); at += n; };
    var byte = function () { need(1); return u8[at++]; };
    var i16 = function () { need(2); var v = d.getInt16(at, true); at += 2; return v; };
    var i32 = function () { need(4); var v = d.getInt32(at, true); at += 4; return v; };
    var dbl = function () { need(8); var v = d.getFloat64(at, true); at += 8; return v; };
    var deg = function () { return i32() * (180 / 2147483648); };
    var str = function () { var z = u8.indexOf(0, at); if (z < 0 || z >= end) damaged(); var s = decoder.decode(u8.subarray(at, z)); at = z + 1; return s; };
    var list = function () { var n = i32(), out = []; if (n < 0 || n > end - at) damaged(); while (n--) { var s = str(); if (s) out.push(s); } return out; };
    var optional = function (read) { return byte() === 1 ? read() : null; };
    var height = function () { var v = optional(dbl); return v !== null && v < 1e24 && v > -1e24 ? v : null; };
    var head = "MsRcf\0";
    if (u8.length < 16 || String.fromCharCode.apply(null, u8.subarray(0, 6)) !== head) throw new Error("This is not a Garmin MapSource .gdb file. (Other programs also use the .gdb name.)");
    at = 6; i32();
    var version = str();
    ver = version.charCodeAt(1) - "k".charCodeAt(0) + 1;
    if (version[0] !== "D" || ver < 1 || ver > 3) throw new Error("This Garmin database version isn't supported.");
    skip(i32() + 1);
    var app = str();
    if (app !== "MapSource" && app !== "BaseCamp") throw new Error("This Garmin database wasn't written by MapSource or BaseCamp.");
    if (ver >= 3) decoder = new TextDecoder("utf-8");
    var waypoints = [], byName = new Map(), routes = [], tracks = [], points = 0;
    var count = function () { if (++points > 1000000) throw new Error("This database holds more than a million points."); };
    var waypoint = function () {
      var w = { name: str() }, kind = i32(), flag = 0;
      w.hidden = kind !== 0;
      str(); skip(22);
      w.lat = deg(); w.lon = deg(); w.ele = height(); w.cmt = str();
      optional(dbl); i32(); i32(); i32(); str(); str(); str(); skip(1); optional(dbl);
      if (ver <= 2) {
        skip(2); flag = byte(); skip(flag === 0 ? 3 : 2); str();
        var link = str();
        w.links = link ? [link] : [];
        if (kind !== 0) w.desc = link;
      } else {
        str(); skip(1); i32(); w.desc = str(); w.links = list();
      }
      i16(); optional(dbl);
      if (ver <= 2 && flag !== 0) skip(1);
      w.time = optional(i32);
      return w;
    };
    var bounds = function () { if (byte() !== 0) return; skip(8); height(); skip(8); height(); };
    var route = function () {
      var r = { name: str(), points: [] };
      skip(1); bounds();
      var n = i32();
      if (n < 0 || n > end - at) damaged();
      for (var i = 0; i < n; i++) {
        count();
        var p = { name: str() };
        i32(); str(); skip(22);
        if (byte() !== 0) skip(ver >= 3 ? 16 : 8);
        skip(18);
        var links = i32();
        if (links < 0 || links > end - at) damaged();
        for (var j = 0; j < links; j++) {
          var lat = deg(), lon = deg(), ele = height();
          if (j === 0) { p.lat = lat; p.lon = lon; p.ele = ele; }
        }
        bounds();
        if (ver >= 2) skip(ver >= 3 ? 10 : 8);
        var known = byName.get(p.name.toLowerCase()) || [];
        var match = p.lat === undefined ? known[0] : known.find(function (w) { return w.lat === p.lat && w.lon === p.lon; });
        if (match) p = match;
        if (p.lat === undefined) damaged();
        r.points.push(p);
      }
      if (ver <= 2) { var u = str(); r.links = u ? [u] : []; }
      else {
        r.links = list(); i32();
        if (byte() === 1) { skip(6); skip(1); i32(); skip(1); i32(); skip(40); skip(8); }
        r.desc = str();
      }
      return r;
    };
    var track = function () {
      var t = { name: str(), points: [] };
      skip(1); i32();
      var n = i32();
      if (n < 0 || n > end - at) damaged();
      for (var i = 0; i < n; i++) {
        count();
        var p = { lat: deg(), lon: deg() };
        p.ele = height(); p.time = optional(i32); optional(dbl); optional(dbl);
        t.points.push(p);
      }
      if (ver >= 3) t.links = list(); else { var u = str(); t.links = u ? [u] : []; }
      return t;
    };
    for (;;) {
      end = u8.length;
      var length = i32(), type = String.fromCharCode(byte());
      if (type === "V") break;
      need(length);
      var next = at + length;
      end = next;
      if (type === "W") {
        count();
        var w = waypoint(), key = w.name.toLowerCase();
        waypoints.push(w);
        if (!byName.has(key)) byName.set(key, []);
        byName.get(key).push(w);
      } else if (type === "R") routes.push(route());
      else if (type === "T") tracks.push(track());
      at = next;
    }
    if (!waypoints.length && !routes.length && !tracks.length) throw new Error("This database holds no waypoints, routes or tracks.");
    var coordinate = function (v) { return v.toFixed(9); };
    var tag = function (name, value) { return value ? "<" + name + ">" + esc(value) + "</" + name + ">" : ""; };
    var links = function (l) { return (l || []).map(function (u) { return '<link href="' + esc(u) + '"/>'; }).join(""); };
    var point = function (element, p) {
      var time = p.time !== null && p.time !== undefined && p.time > 0 ? "<time>" + new Date(p.time * 1000).toISOString().replace(".000Z", "Z") + "</time>" : "";
      var inner = (p.ele === null || p.ele === undefined ? "" : "<ele>" + p.ele.toFixed(3) + "</ele>") + time + tag("name", p.name) + tag("cmt", p.cmt) + tag("desc", p.desc) + links(p.links);
      return "<" + element + ' lat="' + coordinate(p.lat) + '" lon="' + coordinate(p.lon) + '">' + inner + "</" + element + ">";
    };
    var out = ['<?xml version="1.0" encoding="UTF-8"?>', '<gpx version="1.1" creator="Converter" xmlns="http://www.topografix.com/GPX/1/1">'];
    // MapSource stores extra hidden entries for the places its routes pass; list only the saved waypoints
    waypoints.forEach(function (w) { if (!w.hidden || !routes.length) out.push(point("wpt", w)); });
    routes.forEach(function (r) { out.push("<rte>" + tag("name", r.name) + tag("desc", r.desc) + links(r.links)); r.points.forEach(function (p) { out.push(point("rtept", p)); }); out.push("</rte>"); });
    tracks.forEach(function (t) { out.push("<trk>" + tag("name", t.name) + links(t.links) + "<trkseg>"); t.points.forEach(function (p) { out.push(point("trkpt", p)); }); out.push("</trkseg></trk>"); });
    out.push("</gpx>");
    return out.join("\n") + "\n";
  };
})();
