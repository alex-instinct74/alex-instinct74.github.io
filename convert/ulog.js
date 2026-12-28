// PX4 flight logs (.ulg, the ULog format) to CSV tables.
(function () {
  var SIZES = { int8_t: 1, uint8_t: 1, int16_t: 2, uint16_t: 2, int32_t: 4, uint32_t: 4, int64_t: 8, uint64_t: 8, float: 4, double: 8, bool: 1, char: 1 };
  var LEVELS = ["EMERGENCY", "ALERT", "CRITICAL", "ERROR", "WARNING", "NOTICE", "INFO", "DEBUG"];
  var LIMIT = 160 * 1024 * 1024;
  var cell = function (s) {
    s = String(s);
    if (/^[=+\-@\t\r]/.test(s) && !/^-?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/.test(s) && s !== "-Infinity") s = "'" + s;
    return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  };
  // shortest text that reads back as the same 32-bit float
  var single = function (v) {
    if (!isFinite(v) || v === 0) return String(v);
    for (var p = 6; p < 9; p++) { var s = Number(v.toPrecision(p)); if (Math.fround(s) === v) return String(s); }
    return String(Number(v.toPrecision(9)));
  };
  var read = function (d, at, type) {
    switch (type) {
      case "int8_t": return d.getInt8(at);
      case "uint8_t": case "bool": return d.getUint8(at);
      case "int16_t": return d.getInt16(at, true);
      case "uint16_t": return d.getUint16(at, true);
      case "int32_t": return d.getInt32(at, true);
      case "uint32_t": return d.getUint32(at, true);
      case "int64_t": return d.getBigInt64(at, true);
      case "uint64_t": return d.getBigUint64(at, true);
      case "float": return single(d.getFloat32(at, true));
      default: return d.getFloat64(at, true);
    }
  };
  window.ConvertUlog = function (buffer) {
    var u8 = new Uint8Array(buffer), d = new DataView(buffer), utf8 = new TextDecoder("utf-8");
    var magic = [0x55, 0x4c, 0x6f, 0x67, 0x01, 0x12, 0x35];
    if (u8.length < 16 || magic.some(function (b, i) { return u8[i] !== b; })) throw new Error("This is not a PX4 ULog flight log.");
    var text = function (from, to) { return utf8.decode(u8.subarray(from, to)).replace(/\0+$/, ""); };
    var formats = new Map(), layouts = new Map(), topics = new Map(), info = [], params = [], messages = [], total = 0, appended = [];
    // flatten a format (which may nest other formats) into columns with byte offsets
    var layout = function (name, depth) {
      if (layouts.has(name)) return layouts.get(name);
      var fields = formats.get(name);
      if (!fields || depth > 8) throw new Error("This flight log describes its data incompletely.");
      var cols = [], size = 0;
      fields.forEach(function (f) {
        var type = f.type, count = f.count, pad = f.name.indexOf("_padding") === 0, one = SIZES.hasOwnProperty(type) ? null : layout(type, depth + 1);
        var width = one ? one.size : SIZES[type];
        if (size + width * count > 65535) throw new Error("This flight log describes its data incompletely.");
        if (!pad) {
          if (type === "char" && f.array) cols.push({ name: f.name, at: size, type: "text", size: count });
          else for (var i = 0; i < count; i++) {
            var label = f.array ? f.name + "[" + i + "]" : f.name;
            if (one) one.cols.forEach(function (c) { cols.push({ name: label + "." + c.name, at: size + i * width + c.at, type: c.type, size: c.size }); });
            else cols.push({ name: label, at: size + i * width, type: type, size: width });
          }
        }
        size += width * count;
        if (cols.length > 4000) throw new Error("This flight log has too many columns.");
      });
      var made = { cols: cols, size: size };
      layouts.set(name, made);
      return made;
    };
    var add = function (list, s) { total += s.length + 2; if (total > LIMIT) throw new Error("This flight log is too large to turn into tables here."); list.push(s); };
    var keyValue = function (from, to) {
      var keyLength = u8[from], key = text(from + 1, from + 1 + keyLength), at = from + 1 + keyLength, space = key.indexOf(" ");
      if (at > to || space < 0) return null;
      var type = key.slice(0, space), name = key.slice(space + 1), base = type.replace(/\[\d+\]$/, ""), value;
      if (base === "char") value = text(at, to);
      else if (SIZES.hasOwnProperty(base)) {
        var values = [];
        for (var p = at; p + SIZES[base] <= to; p += SIZES[base]) values.push(String(read(d, p, base)));
        value = values.join(" ");
      } else return null;
      return [name, value];
    };
    var section = function (from, to) {
      var at = from;
      while (at + 3 <= to) {
        var size = d.getUint16(at, true), type = String.fromCharCode(u8[at + 2]), p = at + 3, end = p + size;
        // a log that stops mid-record (power loss) keeps everything before it
        if (end > to) return;
        at = end;
        if (type === "F") {
          var s = text(p, end), colon = s.indexOf(":");
          if (colon < 1) continue;
          formats.set(s.slice(0, colon), s.slice(colon + 1).split(";").filter(Boolean).map(function (part) {
            var m = /^([^ \[]+)(?:\[(\d+)\])? (.+)$/.exec(part);
            if (!m) throw new Error("This flight log describes its data incompletely.");
            return { type: m[1], array: m[2] !== undefined, count: m[2] === undefined ? 1 : Number(m[2]), name: m[3] };
          }));
          layouts.clear();
        } else if (type === "A" && size > 3) {
          topics.set(d.getUint16(p + 1, true), { name: text(p + 3, end), multi: u8[p], rows: [], layout: null });
        } else if (type === "D" && size >= 2) {
          var topic = topics.get(d.getUint16(p, true));
          if (!topic) continue;
          if (!topic.layout) topic.layout = layout(topic.name, 0);
          var cols = topic.layout.cols, row = new Array(cols.length), base = p + 2;
          for (var i = 0; i < cols.length; i++) {
            var c = cols[i];
            if (base + c.at + c.size > end) row[i] = "";
            else row[i] = c.type === "text" ? cell(text(base + c.at, base + c.at + c.size).split("\0")[0]) : String(read(d, base + c.at, c.type));
          }
          add(topic.rows, row.join(","));
        } else if ((type === "I" || type === "P") && size > 1) {
          var kv = keyValue(p, end);
          if (kv) add(type === "I" ? info : params, cell(kv[0]) + "," + cell(kv[1]));
        } else if (type === "L" && size >= 9) {
          add(messages, String(d.getBigUint64(p + 1, true)) + "," + (LEVELS[u8[p] - 48] || u8[p]) + "," + cell(text(p + 9, end)));
        } else if (type === "C" && size >= 11) {
          add(messages, String(d.getBigUint64(p + 3, true)) + "," + (LEVELS[u8[p] - 48] || u8[p]) + "," + cell(text(p + 11, end)));
        } else if (type === "B" && size >= 40) {
          if (u8.subarray(p + 9, p + 16).some(Boolean) || (u8[p + 8] & ~1)) throw new Error("This flight log uses a newer ULog feature that isn't supported.");
          if (u8[p + 8] & 1) for (var k = 0; k < 3; k++) { var off = Number(d.getBigUint64(p + 16 + k * 8, true)); if (off > end && off < u8.length) appended.push(off); }
          if (appended.length && appended[0] < to) to = appended[0];
        }
      }
    };
    section(16, u8.length);
    // crash data appended after the normal end of the log
    appended.slice().forEach(function (off, i, all) { section(off, i + 1 < all.length ? all[i + 1] : u8.length); });
    var out = [], enc = new TextEncoder(), used = new Set();
    var table = function (name, head, rows) {
      var base = name.replace(/[^A-Za-z0-9._-]+/g, "_"), final = base, n = 2;
      while (used.has(final)) final = base + "-" + n++;
      used.add(final);
      out.push({ name: final + ".csv", data: enc.encode(head + "\r\n" + rows.join("\r\n") + "\r\n") });
    };
    topics.forEach(function (t) { if (t.rows.length) table(t.name + "_" + t.multi, t.layout.cols.map(function (c) { return cell(c.name); }).join(","), t.rows); });
    if (!out.length && !params.length && !messages.length) throw new Error("This flight log holds no recorded data.");
    if (messages.length) table("log_messages", "timestamp,level,message", messages);
    if (params.length) table("parameters", "name,value", params);
    if (info.length) table("info", "name,value", info);
    return out;
  };
})();
