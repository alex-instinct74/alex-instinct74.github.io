// Lowrance GPS data (.usr, versions 2 to 6) to GPX. Record layout follows GPSBabel's published reader.
(function () {
  var esc = function (s) { return String(s).replace(/\0/g, "").replace(/[\x01-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]/g, "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"); };
  var damaged = function () { throw new Error("This .usr file is damaged, or it isn't Lowrance GPS data. (Many programs use the .usr name.)"); };
  var SEMIMINOR = 6356752.3142, RAD = Math.PI / 180;
  window.ConvertUsr = function (buffer) {
    var u8 = new Uint8Array(buffer), d = new DataView(buffer), at = 0;
    var need = function (n) { if (n < 0 || at + n > u8.length) damaged(); };
    var skip = function (n) { need(n); at += n; };
    var byte = function () { need(1); return u8[at++]; };
    var i16 = function () { need(2); var v = d.getInt16(at, true); at += 2; return v; };
    var i32 = function () { need(4); var v = d.getInt32(at, true); at += 4; return v; };
    var flt = function () { need(4); var v = d.getFloat32(at, true); at += 4; return v; };
    var dbl = function () { need(8); var v = d.getFloat64(at, true); at += 8; return v; };
    var latin = new TextDecoder("windows-1252"), utf8 = new TextDecoder("utf-8", { fatal: true }), wide = new TextDecoder("utf-16le");
    var str = function (bytes) {
      var n = i32();
      if (n <= 0) return "";
      need(n);
      var part = u8.subarray(at, at + n); at += n;
      if (bytes === 2) return wide.decode(part);
      try { return utf8.decode(part); } catch (e) { return latin.decode(part); }
    };
    var lat = function (y) { return (2 * Math.atan(Math.exp(y / SEMIMINOR)) - Math.PI / 2) / RAD; };
    var lon = function (x) { return x / (RAD * SEMIMINOR); };
    var total = 0;
    var count = function (n, size) { if (n < 0 || n * size > u8.length - at || (total += n) > 1000000) damaged(); return n; };
    var version = i16(), stream = i16();
    if (version < 2 || version > 6 || stream < 0 || stream > 100) damaged();
    var waypoints = [], routes = [], tracks = [], ids = new Map(), uuids = new Map();
    if (version >= 4) { i32(); str(1); str(1); i32(); i32(); byte(); i32(); str(1); }
    var oldPoint = function (numbered) {
      if (numbered) i16();
      var w = {};
      w.lat = lat(i32()); w.lon = lon(i32());
      var feet = stream === 0 ? flt() : i32();
      w.ele = isFinite(feet) && feet > -10000 && Math.abs(feet) > 0.001 ? feet * 0.3048 : null; // units without a height store 0
      w.name = str(1); w.desc = str(1);
      var t = i32();
      if (t) w.time = (t + 946706400) * 1000;
      if (i32() === 0) i32();
      i16();
      if (version === 3) flt();
      return w;
    };
    // the date is a Julian day number and the time is milliseconds after midnight
    var julian = function (day, ms) { return day > 2440587 && day < 2816788 ? (day - 2440588) * 86400000 + (ms >>> 0) : null; };
    var uuid = function () { return [i32(), i32(), i32(), i32()].join(":"); };
    var triple = function () { return [i32(), i32(), i32()].join(":"); };
    var n = count(version < 4 ? i16() : i32(), 12);
    for (var i = 0; i < n; i++) {
      if (version < 4) { waypoints.push(oldPoint(true)); continue; }
      var global = version > 4 ? uuid() : null, id = triple(), w = {};
      i16(); w.name = str(2);
      if (version > 4) i32();
      w.lon = lon(i32()); w.lat = lat(i32()); i32(); i16(); i16();
      w.desc = str(2); flt();
      var day = i32(), ms = i32();
      w.time = julian(day, ms);
      byte(); flt(); i32(); i32(); i32();
      waypoints.push(w);
      if (!ids.has(id)) ids.set(id, w);
      if (global && !uuids.has(global)) uuids.set(global, w);
    }
    n = count(version < 4 ? i16() : i32(), 5);
    for (i = 0; i < n; i++) {
      var route = { points: [] };
      if (version < 4) {
        route.name = str(1);
        var legs = count(i16(), 12); byte();
        for (var j = 0; j < legs; j++) route.points.push(oldPoint(false));
      } else {
        if (version >= 5) uuid();
        triple(); i16(); route.name = str(2);
        if (version >= 5) i32();
        var stops = count(i32(), 12);
        for (var k = 0; k < stops; k++) {
          var found = version <= 4 ? ids.get(triple()) : uuids.get(uuid());
          if (found) route.points.push(found);
        }
        if (version > 4) { i32(); i32(); byte(); }
        byte();
      }
      routes.push(route);
    }
    if (version < 4) {
      n = count(i16(), 12);
      for (i = 0; i < n; i++) {
        var marker = { lat: lat(i32()), lon: lon(i32()), name: "Event Marker " + (i + 1), ele: null };
        i32(); waypoints.push(marker);
      }
    }
    n = count(version < 4 ? i16() : i32(), 5);
    for (i = 0; i < n; i++) {
      var track = { segments: [[]] };
      if (version < 4) {
        track.name = str(1); byte();
        var left = i16(); i16();
        while (left > 0) {
          var section = count(i16(), 9);
          if (!section) damaged();
          for (var s = 0; s < section; s++, left--) {
            var p = { lat: lat(i32()), lon: lon(i32()) };
            if (!byte() && track.segments[track.segments.length - 1].length) track.segments.push([]);
            track.segments[track.segments.length - 1].push(p);
          }
        }
      } else {
        triple();
        var tv = i16();
        if (tv < 3 || tv > 5) throw new Error("This Lowrance file has a trail version that isn't supported.");
        track.name = str(2); i32(); i32(); track.desc = str(2); i32(); i32(); skip(3);
        var attrs = i32();
        if (attrs < 0 || attrs > u8.length) damaged();
        skip(tv === 5 ? attrs * 4 : attrs);
        var pts = count(i32(), 27);
        for (var q = 0; q < pts; q++) {
          skip(3);
          var when = i32(), x = dbl() / RAD, y = dbl() / RAD, extra = i32();
          if (extra < 0 || extra > u8.length) damaged();
          skip(extra * 5);
          track.segments[0].push({ lat: y, lon: x, time: when > 0 ? when * 1000 : null });
        }
      }
      if (track.segments[0].length) tracks.push(track);
    }
    if (!waypoints.length && !routes.length && !tracks.length) throw new Error("This Lowrance file holds no waypoints, routes or trails.");
    var tag = function (name, value) { return value ? "<" + name + ">" + esc(value) + "</" + name + ">" : ""; };
    var point = function (element, p) {
      if (!(Math.abs(p.lat) <= 90 && Math.abs(p.lon) <= 180)) damaged();
      var inner = (p.ele === null || p.ele === undefined ? "" : "<ele>" + p.ele.toFixed(3) + "</ele>") +
        (p.time ? "<time>" + new Date(p.time).toISOString().replace(".000Z", "Z") + "</time>" : "") + tag("name", p.name) + tag("desc", p.desc);
      return "<" + element + ' lat="' + p.lat.toFixed(9) + '" lon="' + p.lon.toFixed(9) + '">' + inner + "</" + element + ">";
    };
    var out = ['<?xml version="1.0" encoding="UTF-8"?>', '<gpx version="1.1" creator="Converter" xmlns="http://www.topografix.com/GPX/1/1">'];
    waypoints.forEach(function (w) { out.push(point("wpt", w)); });
    routes.forEach(function (r) { out.push("<rte>" + tag("name", r.name)); r.points.forEach(function (p) { out.push(point("rtept", p)); }); out.push("</rte>"); });
    tracks.forEach(function (t) {
      out.push("<trk>" + tag("name", t.name) + tag("desc", t.desc));
      t.segments.forEach(function (seg) { out.push("<trkseg>"); seg.forEach(function (p) { out.push(point("trkpt", p)); }); out.push("</trkseg>"); });
      out.push("</trk>");
    });
    out.push("</gpx>");
    return out.join("\n") + "\n";
  };
})();
