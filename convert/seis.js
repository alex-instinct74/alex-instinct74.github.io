// Earthquake recordings: SAC traces and miniSEED (version 2) records as CSV tables.
(function () {
  var cell = function (s) { if (/^[=+\-@]/.test(s)) s = "'" + s; return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  var iso = function (us) {
    var ms = Math.floor(us / 1000), rest = Math.round(us - ms * 1000);
    if (rest >= 1000) { ms += 1; rest -= 1000; }
    return new Date(ms).toISOString().slice(0, -1) + String(rest).padStart(3, "0") + "Z";
  };
  var chars = function (u8, at, n) { return String.fromCharCode.apply(null, u8.subarray(at, at + n)).replace(/\0/g, "").trim(); };
  window.ConvertSac = function (buffer) {
    var d = new DataView(buffer), u8 = new Uint8Array(buffer);
    if (u8.length < 632) throw new Error("This is not a SAC seismic trace.");
    var le = [6, 7].indexOf(d.getInt32(304, true)) >= 0;
    if (!le && [6, 7].indexOf(d.getInt32(304, false)) < 0) throw new Error("This is not a binary SAC seismic trace.");
    var f = function (i) { return d.getFloat32(i * 4, le); }, n = function (i) { return d.getInt32(i * 4, le); };
    var npts = n(79), type = n(85), even = n(105) !== 0, two = !even || type === 2 || type === 3 || type === 4;
    if (npts < 1 || npts > 3000000 || 632 + npts * 4 * (two ? 2 : 1) > u8.length) throw new Error("This SAC file is cut off or too large.");
    var spectral = type === 2 || type === 3, delta = f(0), begin = f(5);
    var ref = null, year = n(70);
    if (year > 0 && n(71) > 0) ref = Date.UTC(year, 0, n(71), Math.max(0, n(72)), Math.max(0, n(73)), Math.max(0, n(74)), Math.max(0, n(75))) * 1000;
    var timed = !spectral && type !== 4 && ref !== null;
    var head = spectral ? (type === 2 ? "frequency,real,imaginary" : "frequency,amplitude,phase") : type === 4 ? "x,y" : "seconds" + (timed ? ",time" : "") + ",value";
    var rows = [head], num = function (v) { return isFinite(v) ? String(Number(v.toPrecision(9))) : ""; };
    for (var i = 0; i < npts; i++) {
      var y = d.getFloat32(632 + i * 4, le);
      if (spectral) rows.push(num(i * delta) + "," + num(y) + "," + num(d.getFloat32(632 + (npts + i) * 4, le)));
      else {
        var x = two ? d.getFloat32(632 + (npts + i) * 4, le) : begin + i * delta;
        rows.push(num(x) + (timed ? "," + iso(ref + Math.round(x * 1e6)) : "") + "," + num(y));
      }
    }
    return rows.join("\r\n") + "\r\n";
  };

  function steim(d, at, end, count, big, two) {
    var out = [], x0 = 0, xn = 0, prev = 0, first = true;
    var add = function (diff) {
      if (out.length >= count) return;
      prev = first ? x0 : (prev + diff) | 0;
      first = false; out.push(prev);
    };
    var split = function (w, bits, num) { for (var k = num - 1; k >= 0; k--) add((w << (32 - bits * (k + 1))) >> (32 - bits)); };
    for (var frame = at; frame + 64 <= end && out.length < count; frame += 64) {
      var codes = d.getUint32(frame, !big);
      for (var j = 1; j < 16 && out.length < count; j++) {
        var p = frame + j * 4, code = (codes >>> (30 - 2 * j)) & 3;
        if (frame === at && j === 1) { x0 = d.getInt32(p, !big); continue; }
        if (frame === at && j === 2) { xn = d.getInt32(p, !big); continue; }
        if (code === 0) continue;
        if (code === 1) { for (var b = 0; b < 4; b++) add(d.getInt8(p + b)); continue; }
        if (!two) {
          if (code === 2) { add(d.getInt16(p, !big)); add(d.getInt16(p + 2, !big)); }
          else add(d.getInt32(p, !big));
          continue;
        }
        var w = d.getUint32(p, !big), dnib = w >>> 30;
        if (code === 2 && dnib === 1) split(w, 30, 1);
        else if (code === 2 && dnib === 2) split(w, 15, 2);
        else if (code === 2 && dnib === 3) split(w, 10, 3);
        else if (code === 3 && dnib === 0) split(w, 6, 5);
        else if (code === 3 && dnib === 1) split(w, 5, 6);
        else if (code === 3 && dnib === 2) split(w, 4, 7);
        else throw new Error("Damaged compressed data in this miniSEED file.");
      }
    }
    if (out.length !== count || out[count - 1] !== xn) throw new Error("A miniSEED record failed its built-in data check, so nothing was exported.");
    return out;
  }
  window.ConvertMseed = function (buffer) {
    var d = new DataView(buffer), u8 = new Uint8Array(buffer), rows = ["channel,time,value"], at = 0, records = 0, length = 0;
    var isData = function (o) {
      if (o + 48 > u8.length || !/^[0-9 \0]{6}[DRQM][ \0]/.test(String.fromCharCode.apply(null, u8.subarray(o, o + 8)))) return false;
      return u8[o + 24] < 24 && u8[o + 25] < 60 && u8[o + 26] <= 60;
    };
    while (at + 48 <= u8.length) {
      if (!isData(at)) { at += 256; continue; } // volume headers and padding
      var big = d.getUint16(at + 20) >= 1900 && d.getUint16(at + 20) <= 2100, le = !big;
      var year = d.getUint16(at + 20, le), count = d.getUint16(at + 30, le), factor = d.getInt16(at + 32, le), mult = d.getInt16(at + 34, le);
      var rate = factor > 0 ? (mult > 0 ? factor * mult : mult < 0 ? -factor / mult : 0) : factor < 0 ? (mult > 0 ? -mult / factor : mult < 0 ? 1 / (factor * mult) : 0) : 0;
      var encoding = null, order = big, micro = 0, size = 0, link = d.getUint16(at + 46, le), seen = 0;
      while (link >= 48 && at + link + 4 <= u8.length && seen++ < 32) {
        var kind = d.getUint16(at + link, le);
        if (kind === 1000 && at + link + 7 <= u8.length) { encoding = u8[at + link + 4]; order = u8[at + link + 5] === 1; size = 1 << u8[at + link + 6]; }
        else if (kind === 1001) micro = d.getInt8(at + link + 5);
        else if (kind === 100) rate = d.getFloat32(at + link + 4, le);
        var next = d.getUint16(at + link + 2, le);
        if (next <= link) break;
        link = next;
      }
      if (encoding === null) throw new Error("This miniSEED file doesn't say how its data is stored (no blockette 1000).");
      if (size < 128 || size > 65536 || at + size > u8.length) throw new Error("This miniSEED file is cut off.");
      var data = d.getUint16(at + 44, le), start = at + data, end = at + size;
      if (count && encoding !== 0) {
        if (data < 48 || data >= size) throw new Error("Damaged miniSEED record.");
        var values;
        if (encoding === 10 || encoding === 11) values = steim(d, start, end, count, order, encoding === 11);
        else {
          var width = { 1: 2, 3: 4, 4: 4, 5: 8 }[encoding];
          if (!width) throw new Error("This miniSEED file uses an older data encoding (" + encoding + ") that isn't supported.");
          if (start + count * width > end) throw new Error("Damaged miniSEED record.");
          values = [];
          for (var i = 0; i < count; i++) {
            var o = start + i * width;
            values.push(encoding === 1 ? d.getInt16(o, !order) : encoding === 3 ? d.getInt32(o, !order) : encoding === 4 ? Number(d.getFloat32(o, !order).toPrecision(9)) : d.getFloat64(o, !order));
          }
        }
        var t = Date.UTC(year, 0, d.getUint16(at + 22, le), u8[at + 24], u8[at + 25], u8[at + 26]) * 1000 + d.getUint16(at + 28, le) * 100 + micro;
        if (!(u8[at + 36] & 2)) t += d.getInt32(at + 40, le) * 100;
        var id = cell([chars(u8, at + 18, 2), chars(u8, at + 8, 5), chars(u8, at + 13, 2), chars(u8, at + 15, 3)].join("."));
        for (var s = 0; s < values.length; s++) rows.push(id + "," + (rate > 0 ? iso(t + Math.round(s * 1e6 / rate)) : "") + "," + values[s]);
        records++;
        if (rows.length > 3000000) throw new Error("This recording has more than 3 million samples, too many for one table.");
      }
      at += size;
    }
    if (!records) throw new Error("No miniSEED (version 2) waveform records were found in this file.");
    return rows.join("\r\n") + "\r\n";
  };
})();
