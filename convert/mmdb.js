// MaxMind DB files (.mmdb, the GeoIP database format) to one CSV row per network.
(function () {
  var ROWS = 1500000, CHARS = 200 * 1024 * 1024;
  var damaged = function () { throw new Error("This database is damaged or cut off."); };
  var cell = function (s) {
    s = String(s);
    if (/^[=+\-@\t\r]/.test(s) && !/^-?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/.test(s)) s = "'" + s;
    return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  };
  window.ConvertMmdb = function (buffer) {
    var u8 = new Uint8Array(buffer), d = new DataView(buffer), utf8 = new TextDecoder("utf-8");
    var marker = [0xab, 0xcd, 0xef, 77, 97, 120, 77, 105, 110, 100, 46, 99, 111, 109], meta = -1;
    for (var i = u8.length - marker.length; i >= 0 && i > u8.length - 131072; i--)
      if (u8[i] === 0xab && marker.every(function (b, k) { return u8[i + k] === b; })) { meta = i + marker.length; break; }
    if (meta < 0) throw new Error("This is not a MaxMind DB (.mmdb) file.");
    var byte = function (at) { if (at >= u8.length) damaged(); return u8[at]; };
    var uint = function (at, n) { var v = 0; for (var k = 0; k < n; k++) v = v * 256 + byte(at + k); return v; };
    var budget = 0, payload = 0, total = 0;
    var decode = function (at, base, depth) {
      // pointers can fan one small record out enormously, so each record has a fixed allowance
      if (depth > 32 || ++budget > 20000 || ++total > 20000000) damaged();
      var ctrl = byte(at++), type = ctrl >> 5, size = ctrl & 31;
      if (type === 1) {
        var ss = (size >> 3) & 3, high = size & 7, to;
        if (ss === 0) to = high * 256 + byte(at);
        else if (ss === 1) to = high * 65536 + uint(at, 2) + 2048;
        else if (ss === 2) to = high * 16777216 + uint(at, 3) + 526336;
        else to = uint(at, 4);
        return { value: decode(base + to, base, depth + 1).value, next: at + ss + 1 };
      }
      if (type === 0) type = 7 + byte(at++);
      if (size === 29) size = 29 + byte(at++);
      else if (size === 30) { size = 285 + uint(at, 2); at += 2; }
      else if (size === 31) { size = 65821 + uint(at, 3); at += 3; }
      var value, k;
      if (type === 7) {
        value = [];
        for (k = 0; k < size; k++) { var key = decode(at, base, depth + 1), v = decode(key.next, base, depth + 1); value.push([String(key.value), v.value]); at = v.next; }
        return { value: { kv: value }, next: at };
      }
      if (type === 11) {
        value = [];
        for (k = 0; k < size; k++) { var item = decode(at, base, depth + 1); value.push(item.value); at = item.next; }
        return { value: value, next: at };
      }
      if (type === 14) return { value: size !== 0, next: at };
      if (at + size > u8.length || (payload += size) > 1048576) damaged();
      if (type === 2) value = utf8.decode(u8.subarray(at, at + size));
      else if (type === 3 && size === 8) value = d.getFloat64(at, false);
      else if (type === 15 && size === 4) { var f = d.getFloat32(at, false); value = f; for (var p = 6; p < 10; p++) if (Math.fround(Number(f.toPrecision(p))) === f) { value = Number(f.toPrecision(p)); break; } }
      else if (type === 4) value = Array.from(u8.subarray(at, at + size), function (b) { return (256 + b).toString(16).slice(1); }).join("");
      else if (type === 5 || type === 6) value = uint(at, size);
      else if (type === 8) value = size === 4 ? d.getInt32(at, false) : uint(at, size);
      else if (type === 9 || type === 10) { var big = 0n; for (k = 0; k < size; k++) big = big * 256n + BigInt(u8[at + k]); value = String(big); }
      else damaged();
      return { value: value, next: at + size };
    };
    var info = {};
    var top = decode(meta, meta, 0).value;
    if (!top || !top.kv) damaged();
    top.kv.forEach(function (pair) { info[pair[0]] = pair[1]; });
    var nodes = info.node_count, bits = info.record_size, v6 = info.ip_version === 6;
    if (![24, 28, 32].includes(bits) || !(nodes > 0) || (info.ip_version !== 4 && !v6)) damaged();
    var width = bits / 4, data = nodes * width + 16;
    if (data > u8.length) damaged();
    var child = function (node, side) {
      var at = node * width;
      if (bits === 24) return uint(at + side * 3, 3);
      if (bits === 32) return uint(at + side * 4, 4);
      return side ? (u8[at + 3] & 15) * 16777216 + uint(at + 4, 3) : (u8[at + 3] >> 4) * 16777216 + uint(at, 3);
    };
    // IPv4 lives under ::/96 in an IPv6 database; other prefixes that point there are aliases
    var v4 = -1;
    if (v6) { var n = 0, k = 0; for (; k < 96 && n < nodes; k++) n = child(n, 0); if (k === 96 && n < nodes) v4 = n; }
    var records = new Map(), columns = [], seen = new Set(), found = [], path = new Uint8Array(16), visits = 0;
    var flatten = function (value, name, out) {
      if (value && value.kv) value.kv.forEach(function (p) { flatten(p[1], name ? name + "." + p[0] : p[0], out); });
      else if (Array.isArray(value)) value.forEach(function (x, j) { flatten(x, (name || "value") + "." + j, out); });
      else {
        var column = name || "value";
        if (!seen.has(column)) { seen.add(column); columns.push(column); if (columns.length > 2000) throw new Error("This database has too many different fields for one table."); }
        out[column] = String(value);
      }
    };
    var network = function (depth) {
      var v4net = !v6 || (depth >= 96 && path.subarray(0, 12).every(function (b) { return !b; }));
      if (v4net) { var o = v6 ? 12 : 0; return path[o] + "." + path[o + 1] + "." + path[o + 2] + "." + path[o + 3] + "/" + (v6 ? depth - 96 : depth); }
      var g = [], best = -1, run = 0;
      for (var j = 0; j < 8; j++) g.push((path[2 * j] * 256 + path[2 * j + 1]).toString(16));
      // shorten the longest run of zero groups to ::
      for (j = 0; j < 8;) { var e = j; while (e < 8 && g[e] === "0") e++; if (e - j > run && e - j > 1) { run = e - j; best = j; } j = e + 1; }
      var s = best < 0 ? g.join(":") : g.slice(0, best).join(":") + "::" + g.slice(best + run).join(":");
      return s + "/" + depth;
    };
    var walk = function (node, depth) {
      if (++visits > 40000000) damaged();
      if (node === nodes) return;
      if (node > nodes) {
        var at = data + (node - nodes - 16);
        if (at < data || at >= meta) damaged();
        var row = records.get(node);
        if (!row) { budget = 0; payload = 0; row = {}; flatten(decode(at, data, 0).value, "", row); records.set(node, row); }
        if (found.length >= ROWS) throw new Error("This database has more than 1.5 million networks, too many to turn into a CSV in the browser.");
        found.push([network(depth), row]);
        return;
      }
      if (node === v4 && !(depth === 96 && path.every(function (b) { return !b; }))) return;
      if (depth >= (v6 ? 128 : 32)) damaged();
      var mask = 128 >> (depth & 7);
      walk(child(node, 0), depth + 1);
      path[depth >> 3] |= mask;
      walk(child(node, 1), depth + 1);
      path[depth >> 3] &= ~mask;
    };
    walk(0, 0);
    if (!found.length) throw new Error("This database holds no networks.");
    var lines = ["network," + columns.map(cell).join(",")], size = 0;
    for (var f of found) {
      var line = f[0];
      for (var c of columns) line += "," + (c in f[1] ? cell(f[1][c]) : "");
      if ((size += line.length) > CHARS) throw new Error("This database is too large to turn into a CSV in the browser.");
      lines.push(line);
    }
    return { text: lines.join("\r\n") + "\r\n", networks: found.length };
  };
})();
