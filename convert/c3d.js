// C3D motion capture: marker positions and analog (force plate, EMG) channels as CSV tables.
(function () {
  window.ConvertC3d = function (buffer) {
    var u8 = new Uint8Array(buffer), d = new DataView(buffer);
    if (u8.length < 1024 || u8[1] !== 0x50 || !u8[0]) throw new Error("This is not a C3D motion capture file.");
    var base = (u8[0] - 1) * 512;
    if (base + 4 > u8.length) throw new Error("This C3D file is cut off.");
    var cpu = u8[base + 3];
    if (cpu !== 84 && cpu !== 85 && cpu !== 86) throw new Error("This C3D file uses an unknown number format.");
    var le = cpu !== 86, tmp = new DataView(new ArrayBuffer(4));
    var i16 = function (o) { return d.getInt16(o, le); }, u16 = function (o) { return d.getUint16(o, le); };
    var f32 = function (o) {
      if (cpu !== 85) return d.getFloat32(o, le);
      tmp.setUint8(0, u8[o + 2]); tmp.setUint8(1, u8[o + 3]); tmp.setUint8(2, u8[o]); tmp.setUint8(3, u8[o + 1]);
      return tmp.getFloat32(0, true) / 4;
    };
    var groups = {}, params = [], at = base + 4;
    while (at + 2 <= u8.length) {
      var n = Math.abs(d.getInt8(at)), gid = d.getInt8(at + 1);
      if (!n || !gid) break;
      var name = String.fromCharCode.apply(null, u8.subarray(at + 2, at + 2 + n)).toUpperCase();
      var link = at + 2 + n, next = u16(link), p = link + 2;
      if (gid < 0) groups[-gid] = name;
      else if (p + 2 <= u8.length) {
        var type = d.getInt8(p), nd = u8[p + 1], dims = Array.from(u8.subarray(p + 2, p + 2 + nd)), count = dims.reduce(function (a, b) { return a * b; }, 1);
        var data = p + 2 + nd;
        if (data + count * Math.abs(type) <= u8.length) params.push({ group: gid, name: name, type: type, dims: dims, count: count, at: data });
      }
      if (!next) break;
      at = link + next;
    }
    function find(group, key) { return params.find(function (q) { return q.name === key && groups[q.group] === group; }); }
    function numbers(q, unsigned) {
      var out = [];
      if (!q) return out;
      for (var i = 0; i < q.count; i++) out.push(q.type === 4 ? f32(q.at + 4 * i) : q.type === 2 ? (unsigned ? u16(q.at + 2 * i) : i16(q.at + 2 * i)) : unsigned ? u8[q.at + i] : d.getInt8(q.at + i));
      return out;
    }
    function strings(group, key) {
      var out = [];
      for (var suffix = 1; ; suffix++) {
        var q = find(group, key + (suffix > 1 ? suffix : ""));
        if (!q || q.type !== -1) return out;
        var width = q.dims[0] || 1, total = q.dims.length > 1 ? q.count / width : 1;
        for (var i = 0; i < total; i++) out.push(new TextDecoder("latin1").decode(u8.subarray(q.at + i * width, q.at + (i + 1) * width)).replace(/[\0 ]+$/, ""));
      }
    }
    var points = u16(2), analogPerFrame = u16(4), first = u16(6), last = u16(8);
    var used = numbers(find("POINT", "USED"), true)[0]; if (used !== undefined) points = used;
    var scaleParam = numbers(find("POINT", "SCALE"))[0], scale = scaleParam !== undefined ? scaleParam : f32(12);
    var rate = numbers(find("POINT", "RATE"))[0] || f32(20);
    var startBlock = numbers(find("POINT", "DATA_START"), true)[0] || u16(16);
    var real = scale < 0, frames = last - first + 1;
    var long = function (key) { var v = numbers(find("TRIAL", key), true); return v.length === 2 ? v[0] + v[1] * 65536 : 0; };
    var from = long("ACTUAL_START_FIELD"), to = long("ACTUAL_END_FIELD");
    if (to > 65535 && to >= from) frames = to - from + 1;
    else if (last === 65535) { var listed = numbers(find("POINT", "FRAMES"), true)[0]; if (listed > frames) frames = listed; }
    var channels = numbers(find("ANALOG", "USED"), true)[0] || 0;
    var perChannel = channels ? analogPerFrame / channels : 0;
    if (analogPerFrame && (!channels || perChannel !== Math.floor(perChannel))) throw new Error("This C3D file's analog channel counts don't add up.");
    var size = real ? 4 : 2, frameBytes = (points * 4 + analogPerFrame) * size, begin = (startBlock - 1) * 512;
    if (!frameBytes || frames < 1) throw new Error("This C3D file holds no motion or analog data.");
    if (startBlock < 2 || begin + frameBytes * frames > u8.length) throw new Error("This C3D file is cut off.");
    if (frames * (points * 3 + analogPerFrame) > 6000000) throw new Error("This recording is too large for CSV tables.");
    var cell = function (s) { if (/^[=+\-@]/.test(s)) s = "'" + s; return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
    var num = function (v) { return isFinite(v) ? String(Number(v.toPrecision(7))) : ""; };
    var labels = strings("POINT", "LABELS"), unit = (strings("POINT", "UNITS")[0] || "").trim();
    var alabels = strings("ANALOG", "LABELS"), aunits = strings("ANALOG", "UNITS");
    var unsigned = (strings("ANALOG", "FORMAT")[0] || "").trim().toUpperCase() === "UNSIGNED";
    var ascale = numbers(find("ANALOG", "SCALE")), offsets = numbers(find("ANALOG", "OFFSET"), unsigned), gen = numbers(find("ANALOG", "GEN_SCALE"))[0];
    if (gen === undefined) gen = 1;
    var head = ["frame", "seconds"];
    for (var i = 0; i < points; i++) ["x", "y", "z"].forEach(function (axis) { head.push(cell((labels[i] || "point" + (i + 1)) + "." + axis + (unit ? " (" + unit + ")" : ""))); });
    var prows = [head.join(",")], arows = [["frame", "sample", "seconds"].concat(Array.from({ length: channels }, function (_, c) {
      return cell((alabels[c] || "channel" + (c + 1)) + (aunits[c] && aunits[c].trim() ? " (" + aunits[c].trim() + ")" : ""));
    })).join(",")];
    for (var f = 0; f < frames; f++) {
      var o = begin + f * frameBytes, row = [first + f, Number((f / rate).toFixed(6))];
      for (var k = 0; k < points; k++, o += 4 * size) {
        var residual = real ? f32(o + 12) : i16(o + 6);
        for (var a = 0; a < 3; a++) row.push(residual < 0 ? "" : num(real ? f32(o + 4 * a) : i16(o + 2 * a) * scale));
      }
      if (points) prows.push(row.join(","));
      for (var s = 0; s < perChannel; s++) {
        var line = [first + f, s + 1, Number(((f + s / perChannel) / rate).toFixed(7))];
        for (var c = 0; c < channels; c++, o += size) {
          var raw = real ? f32(o) : unsigned ? u16(o) : i16(o);
          line.push(num((raw - (offsets[c] || 0)) * (ascale[c] === undefined ? 1 : ascale[c]) * gen));
        }
        arows.push(line.join(","));
      }
    }
    var out = [];
    if (points) out.push({ name: "markers.csv", text: prows.join("\r\n") + "\r\n" });
    if (channels && perChannel) out.push({ name: "analog.csv", text: arows.join("\r\n") + "\r\n" });
    if (!out.length) throw new Error("This C3D file holds no motion or analog data.");
    return out;
  };
})();
