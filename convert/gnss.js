// Satellite-navigation files: RINEX 2/3 observation and navigation files (.rnx, .obs) and SP3
// orbit files (.sp3) to CSV. Times are the file's own GNSS time scale, not converted to UTC.
(function () {
  var LIMIT = 6000000;
  var cell = function (s) { s = String(s); if (/^[=+\-@]/.test(s) && !/^-?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/.test(s)) s = "'" + s; return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  var csv = function (head, rows) { return [head.map(cell).join(",")].concat(rows.map(function (r) { return r.map(cell).join(","); })).join("\r\n") + "\r\n"; };
  var pad = function (n) { return String(n).padStart(2, "0"); };
  var stamp = function (y, mo, d, h, mi, s) {
    y = Number(y); if (y < 100) y += y < 80 ? 2000 : 1900;
    var sec = Number(s).toFixed(7).replace(/0{1,7}$/, "").replace(/\.$/, "").split(".");
    if (![y, mo, d, h, mi, s].every(function (v) { return isFinite(Number(v)); }) || !(Number(mo) >= 1 && Number(d) >= 1)) throw new Error("A time stamp in this file is damaged.");
    return y + "-" + pad(Number(mo)) + "-" + pad(Number(d)) + "T" + pad(Number(h)) + ":" + pad(Number(mi)) + ":" + pad(sec[0]) + (sec[1] ? "." + sec[1] : "");
  };
  var field = function (s) { s = s.trim().replace(/[dD]/, "E"); if (!s) return ""; if (!isFinite(Number(s))) throw new Error("A number in this file is damaged."); return String(Number(s)); };
  var sat = function (s, fallback) { var sys = s[0] === " " ? fallback : s[0]; return sys + pad(Number(s.slice(1))); };

  function observations(lines, i, version, system) {
    var types = {}, rows = [], columns = [], index = new Map(), values = 0;
    var column = function (name) { if (!index.has(name)) { index.set(name, columns.length); columns.push(name); } return index.get(name); };
    var header = function (line, state) {
      var label = line.slice(60).trim();
      if (label === "# / TYPES OF OBSERV") {
        if (line.slice(0, 6).trim()) { state.sys = "*"; types["*"] = []; }
        types["*"].push.apply(types["*"], line.slice(6, 60).trim().split(/\s+/).filter(Boolean));
      } else if (label === "SYS / # / OBS TYPES") {
        if (line[0] !== " ") { state.sys = line[0]; types[state.sys] = []; }
        types[state.sys].push.apply(types[state.sys], line.slice(7, 60).trim().split(/\s+/).filter(Boolean));
      }
    };
    var state = {};
    for (; i < lines.length && !/END OF HEADER/.test(lines[i]); i++) header(lines[i], state);
    for (i++; i < lines.length; ) {
      var line = lines[i++];
      if (!line.trim()) continue;
      var flag, count, time, sats = [], k;
      if (version >= 3) {
        if (line[0] !== ">") throw new Error("This RINEX file is damaged near line " + i + ".");
        flag = Number(line.slice(31, 32)); count = Number(line.slice(32, 35));
      } else { flag = Number(line.slice(28, 29)); count = Number(line.slice(29, 32)); }
      if (!(count >= 0)) throw new Error("This RINEX file is damaged near line " + i + ".");
      if (flag > 1 && flag !== 6) { for (k = 0; k < count && i < lines.length; k++) header(lines[i++], state); continue; }
      if (version >= 3) time = stamp(line.slice(2, 6), line.slice(7, 9), line.slice(10, 12), line.slice(13, 15), line.slice(16, 18), line.slice(19, 29));
      else {
        time = stamp(line.slice(1, 3), line.slice(4, 6), line.slice(7, 9), line.slice(10, 12), line.slice(13, 15), line.slice(15, 26));
        for (k = 0; k < count; k++) {
          if (k && k % 12 === 0) line = lines[i++] || "";
          sats.push(sat(line.slice(32 + (k % 12) * 3, 35 + (k % 12) * 3), system));
        }
      }
      for (var n = 0; n < count; n++) {
        var name, body, codes;
        if (version >= 3) {
          var obs = lines[i++];
          if (obs === undefined) throw new Error("This RINEX file is cut off.");
          name = sat(obs.slice(0, 3), system); codes = types[obs[0]]; body = obs.slice(3);
        } else {
          name = sats[n]; codes = types["*"];
          if (!codes) throw new Error("This RINEX file never lists its observation types.");
          body = "";
          for (var l = 0; l < Math.ceil(codes.length / 5); l++) {
            if (i >= lines.length) throw new Error("This RINEX file is cut off.");
            body += lines[i++].slice(0, 80).padEnd(80);
          }
        }
        if (!codes) throw new Error("This RINEX file never lists observation types for " + name[0] + ".");
        if (flag === 6) continue; // cycle-slip records repeat the layout but aren't measurements
        var row = [time, name];
        for (k = 0; k < codes.length; k++) {
          var value = field(body.slice(k * 16, k * 16 + 14));
          if (value !== "") row[2 + column(codes[k])] = value;
        }
        rows.push(row);
        if ((values += codes.length) > LIMIT) throw new Error("This observation file is too large for one table.");
      }
    }
    if (!rows.length) throw new Error("This RINEX file has no observations.");
    return csv(["time", "satellite"].concat(columns), rows.map(function (r) {
      return [r[0], r[1]].concat(columns.map(function (_, c) { return r[c + 2] === undefined ? "" : r[c + 2]; }));
    }));
  }
  function navigation(lines, i, version, system) {
    for (; i < lines.length && !/END OF HEADER/.test(lines[i]); i++) {}
    var rows = [], widest = 0, indent = version >= 3 ? 4 : 3;
    var starts = version >= 3 ? /^[A-Z][ \d]\d \d{4} / : /^[ \d]\d [ \d]\d [ \d]\d [ \d]\d [ \d]\d [ \d]\d/;
    for (i++; i < lines.length; i++) {
      var line = lines[i];
      if (!line.trim()) continue;
      var row;
      if (starts.test(line)) {
        if (version >= 3) row = [sat(line.slice(0, 3), system), stamp(line.slice(4, 8), line.slice(9, 11), line.slice(12, 14), line.slice(15, 17), line.slice(18, 20), line.slice(21, 23))];
        else row = [system + pad(Number(line.slice(0, 2))), stamp(line.slice(3, 5), line.slice(6, 8), line.slice(9, 11), line.slice(12, 14), line.slice(15, 17), line.slice(17, 22))];
        var first = version >= 3 ? 23 : 22;
        for (var k = 0; k < 3; k++) row.push(field(line.slice(first + k * 19, first + (k + 1) * 19)));
        rows.push(row);
      } else {
        row = rows[rows.length - 1];
        if (!row || line.slice(0, indent).trim()) throw new Error("This navigation file is damaged near line " + (i + 1) + ".");
        for (var c = 0; c < 4; c++) row.push(field(line.slice(indent + c * 19, indent + (c + 1) * 19)));
      }
      if (row.length > widest) widest = row.length;
      if (rows.length > 200000) throw new Error("This navigation file is too large for one table.");
    }
    if (!rows.length) throw new Error("This navigation file has no records.");
    var head = ["satellite", "epoch", "clock_1", "clock_2", "clock_3"];
    for (var j = 5; j < widest; j++) head.push("orbit_" + (Math.floor((j - 5) / 4) + 1) + "_" + ((j - 5) % 4 + 1));
    return csv(head, rows.map(function (r) { while (r.length < widest) r.push(""); return r; }));
  }
  window.ConvertRinex = function (text) {
    var lines = text.split(/\r\n|\r|\n/), first = lines[0] || "";
    if (first.slice(60).trim() === "CRINEX VERS   / TYPE") throw new Error("This is a Hatanaka-compressed RINEX file. Unpack it with CRX2RNX first.");
    if (first.slice(60).trim() !== "RINEX VERSION / TYPE") throw new Error("This is not a RINEX file. Other programs also use this file ending.");
    var version = Number(first.slice(0, 9)), type = first[20], system = first[40] && first[40] !== " " && first[40] !== "M" ? first[40] : "G";
    if (!(version >= 2 && version < 4)) throw new Error("Only RINEX versions 2 and 3 are supported.");
    if (type === "O") return { kind: "observations", text: observations(lines, 1, version, system) };
    if (type === "N" || (version < 3 && (type === "G" || type === "H"))) return { kind: "navigation", text: navigation(lines, 1, version, type === "G" ? "R" : type === "H" ? "S" : system) };
    throw new Error("Only RINEX observation and navigation files are supported.");
  };
  window.ConvertSp3 = function (text) {
    var lines = text.replace(/^\uFEFF?\s+/, "").split(/\r\n|\r|\n/);
    if (!/^#[a-d][PV]/.test(lines[0] || "")) throw new Error("This is not an SP3 orbit file.");
    var rows = [], time = "", current = new Map(), velocity = false;
    var num = function (s, missing) { var v = field(s); return v !== "" && missing(Number(v)) ? "" : v; };
    var bad = function (v) { return Math.abs(v) >= 999999; };
    for (var line of lines) {
      if (line[0] === "*") { var p = line.slice(1).trim().split(/\s+/); time = stamp(p[0], p[1], p[2], p[3], p[4], p[5]); current = new Map(); }
      else if (line[0] === "P" && time) {
        var xyz = [line.slice(4, 18), line.slice(18, 32), line.slice(32, 46)].map(function (s) { return field(s); });
        // an all-zero position means "unknown"
        if (xyz.every(function (v) { return Number(v) === 0; })) xyz = ["", "", ""];
        var row = [time, line.slice(1, 4).trim()].concat(xyz, num(line.slice(46, 60), bad), "", "", "", "");
        current.set(line.slice(1, 4), row); rows.push(row);
      } else if (line[0] === "V" && time) {
        var target = current.get(line.slice(1, 4));
        if (!target) throw new Error("This SP3 file has a velocity without a position.");
        velocity = true;
        for (var k = 0; k < 4; k++) target[6 + k] = num(line.slice(4 + k * 14, 18 + k * 14), bad);
      } else if (line.slice(0, 3) === "EOF") break;
      if (rows.length > 600000) throw new Error("This orbit file is too large for one table.");
    }
    if (!rows.length) throw new Error("This SP3 file has no satellite positions.");
    var head = ["time", "satellite", "x_km", "y_km", "z_km", "clock_us"];
    if (velocity) head.push("vx_dm_per_s", "vy_dm_per_s", "vz_dm_per_s", "clock_rate");
    return csv(head, rows.map(function (r) { return r.slice(0, head.length); }));
  };
})();
