// Lab spectra: JCAMP-DX (.jdx, .dx) and Thermo/Galactic SPC (.spc) to CSV.
(function () {
  var cell = function (s) { s = String(s); if (/^[=+\-@]/.test(s) && !/^-?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/.test(s)) s = "'" + s; return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  var csv = function (head, rows) { return [head.map(cell).join(",")].concat(rows.map(function (r) { return r.join(","); })).join("\r\n") + "\r\n"; };
  var num = function (v) { return isFinite(v) ? String(Number(v.toPrecision(10))) : ""; };
  var LIMIT = 4000000;

  // one line of JCAMP "ASDF" packed numbers
  function unpack(line, state) {
    var re = /([+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]\d+)?)|([@A-Ia-i]\d*)|([%J-Rj-r]\d*)|([S-Zs]\d*)|(\?)/g, out = [], m, dif = null;
    while ((m = re.exec(line))) {
      var t = m[0], c = t[0], rest = t.slice(1);
      if (m[1] !== undefined) { out.push(Number(t)); dif = null; }
      else if (m[2]) { var s = c === "@" ? "0" : c <= "I" ? String(c.charCodeAt(0) - 64) : "-" + (c.charCodeAt(0) - 96); out.push(Number(s + rest)); dif = null; }
      else if (m[3]) {
        var d = c === "%" ? "0" : c <= "R" ? String(c.charCodeAt(0) - 73) : "-" + (c.charCodeAt(0) - 105);
        dif = Number(d + rest);
        if (!out.length) throw new Error("This JCAMP file's packed data is damaged.");
        out.push(out[out.length - 1] + dif);
      } else if (m[4]) {
        var n = Number((c === "s" ? "9" : String(c.charCodeAt(0) - 82)) + rest) - 1;
        if (!out.length || n > LIMIT) throw new Error("This JCAMP file's packed data is damaged.");
        while (n-- > 0) out.push(out[out.length - 1] + (dif === null ? 0 : dif));
      } else { out.push(NaN); dif = null; }
    }
    state.dif = dif !== null;
    return out;
  }
  function xydata(lines, count) {
    var ys = [], state = { dif: false }, check = false;
    for (var li = 0; li < lines.length; li++) {
      var values = unpack(lines[li], state);
      if (!values.length) continue;
      var y = values.slice(1);
      // after a difference line, the next line repeats the last value as a check
      if (check && y.length) {
        // some writers end with a stray checkpoint after every listed point
        if (li === lines.length - 1 && y.length === 1 && count && ys.length === count) break;
        if (Math.abs(y[0] - ys[ys.length - 1]) > 0.5) throw new Error("This JCAMP file fails its own data check, so nothing was exported.");
        y.shift();
      }
      check = state.dif;
      for (var v of y) ys.push(v);
      if (ys.length > LIMIT) throw new Error("This spectrum is too large.");
    }
    if (count && ys.length !== count) throw new Error("This JCAMP file lists " + count + " points but holds " + ys.length + ".");
    return ys;
  }
  window.ConvertJcamp = function (text) {
    var lines = text.replace(/^\uFEFF/, "").split(/\r\n|\r|\n/), records = [];
    lines.forEach(function (raw) {
      var line = raw.split("$$")[0];
      var m = /^\s*##([^=]*)=(.*)$/.exec(line);
      if (m) records.push({ key: m[1].toUpperCase().replace(/[\s\-_\/]/g, ""), value: m[2].trim(), body: [] });
      else if (records.length && line.trim()) records[records.length - 1].body.push(line.trim());
    });
    if (!records.some(function (r) { return r.key === "JCAMPDX"; }) && !(records.some(function (r) { return r.key === "TITLE"; }) && records.some(function (r) { return r.key === "XUNITS"; }))) throw new Error("This is not a JCAMP-DX spectrum. (OpenDX .dx grids are a different format.)");
    var meta = {}, tables = [], pages = null;
    records.forEach(function (r) {
      if (r.key === "TITLE") meta = { TITLE: r.value };
      else if (r.key === "XYDATA" && !/^\(XY/.test(r.value.replace(/\s/g, ""))) {
        if (!/^\(X\+\+\(Y\.\.Y\)\)?/.test(r.value.replace(/\s/g, ""))) throw new Error("This JCAMP data layout isn't supported.");
        var n = Number(meta.NPOINTS), ys = xydata(r.body, n), first = Number(meta.FIRSTX), last = Number(meta.LASTX), yf = Number(meta.YFACTOR || 1);
        if (!isFinite(first) || !isFinite(last)) throw new Error("This spectrum doesn't say where its X axis starts and ends.");
        var step = ys.length > 1 ? (last - first) / (ys.length - 1) : 0;
        tables.push({ title: meta.TITLE, head: [meta.XUNITS || "x", meta.YUNITS || "y"], rows: ys.map(function (y, i) { return [num(first + i * step), num(y * yf)]; }) });
      } else if (r.key === "XYDATA" || r.key === "XYPOINTS" || r.key === "PEAKTABLE" || (r.key === "DATATABLE" && /^\(XY/.test(r.value.replace(/\s/g, "")))) {
        var xf = Number(meta.XFACTOR || 1), f = Number(meta.YFACTOR || 1), width = /XYW|XYM/i.test(r.value.replace(/\s/g, "")) && !/</.test(r.body.join("")) ? 3 : 2;
        // every number in the block, in order; quoted-style <labels> are dropped
        var nums = r.body.join(" ").replace(/<[^>]*>/g, "").split(/[\s,;]+/).filter(Boolean), rows = [];
        if (!nums.length || nums.length % width || nums.some(function (v) { return !isFinite(Number(v)) && v !== "?"; })) throw new Error("This JCAMP peak list is damaged.");
        for (var q = 0; q < nums.length; q += width) rows.push([num(Number(nums[q]) * xf), num(Number(nums[q + 1]) * f)]);
        if (Number(meta.NPOINTS) && rows.length !== Number(meta.NPOINTS)) throw new Error("This JCAMP file lists " + meta.NPOINTS + " points but holds " + rows.length + ".");
        tables.push({ title: meta.TITLE, head: [meta.XUNITS || "x", meta.YUNITS || "y"], rows: rows });
      } else if (r.key === "NTUPLES") pages = {};
      else if (r.key === "DATATABLE" && pages) {
        var form = /\(X\+\+\(([A-Z])\.\.\1\)\)/.exec(r.value.replace(/\s/g, ""));
        if (!form) throw new Error("This JCAMP data layout isn't supported.");
        var list = function (k) { return (pages[k] || "").split(",").map(function (s) { return s.trim(); }); };
        var symbols = list("SYMBOL"), xi = symbols.indexOf("X"), yi = symbols.indexOf(form[1]);
        if (xi < 0 || yi < 0) throw new Error("This JCAMP file's table description is incomplete.");
        var count = Number(list("VARDIM")[yi]), a = Number(list("FIRST")[xi]), b = Number(list("LAST")[xi]), factor = Number(list("FACTOR")[yi] || 1);
        var values = xydata(r.body, count), d = values.length > 1 ? (b - a) / (values.length - 1) : 0;
        tables.push({ title: meta.TITLE + " " + form[1], head: [list("UNITS")[xi] || "x", (list("UNITS")[yi] || "y") + " (" + form[1] + ")"], rows: values.map(function (y, i) { return [num(a + i * d), num(y * factor)]; }) });
      } else if (pages && /^(VARNAME|SYMBOL|VARTYPE|VARFORM|VARDIM|UNITS|FIRST|LAST|MIN|MAX|FACTOR)$/.test(r.key)) pages[r.key] = r.value;
      else meta[r.key] = r.value;
    });
    if (!tables.length) throw new Error("No spectrum or peak table was found in this file.");
    return tables.map(function (t, i) { return { name: (tables.length > 1 ? "spectrum" + (i + 1) : "spectrum") + ".csv", text: csv(t.head, t.rows) }; });
  };

  var XUNITS = { 1: "wavenumber (cm-1)", 2: "wavelength (um)", 3: "wavelength (nm)", 4: "time (s)", 5: "time (min)", 6: "frequency (Hz)", 7: "frequency (kHz)", 8: "frequency (MHz)", 9: "mass (m/z)", 10: "ppm", 13: "Raman shift (cm-1)", 14: "energy (eV)" };
  var YUNITS = { 1: "interferogram", 2: "absorbance", 3: "Kubelka-Munk", 4: "counts", 5: "volts", 6: "degrees", 7: "mA", 8: "mm", 9: "mV", 11: "percent", 12: "intensity", 128: "transmission", 129: "reflectance" };
  window.ConvertSpc = function (buffer) {
    var u8 = new Uint8Array(buffer), d = new DataView(buffer), flags = u8[0], version = u8[1];
    if (u8.length < 256 || (version !== 0x4b && version !== 0x4d && version !== 0x4c)) throw new Error("This is not a spectroscopy SPC file. (Super Nintendo .spc music is a different format.)");
    if (version === 0x4c) throw new Error("This big-endian SPC variant isn't supported.");
    var old = version === 0x4d, short = !!(flags & 1), multi = !!(flags & 4), each = !!(flags & 64), explicit = !!(flags & 128);
    var need = function (at, n) { if (at + n > u8.length) throw new Error("This SPC file is cut off."); };
    var fexp, npts, first, last, nsub, xname, yname, at;
    if (old) {
      fexp = d.getInt16(2, true); npts = Math.round(d.getFloat32(4, true)); first = d.getFloat32(8, true); last = d.getFloat32(12, true);
      nsub = 0; xname = XUNITS[u8[16]] || "x"; yname = YUNITS[u8[17]] || "y"; at = 224; each = explicit = false;
    } else {
      need(0, 512);
      fexp = d.getInt8(3); npts = d.getUint32(4, true); first = d.getFloat64(8, true); last = d.getFloat64(16, true); nsub = d.getUint32(24, true) || 1;
      xname = XUNITS[u8[28]] || "x"; yname = YUNITS[u8[29]] || "y"; at = 512;
      if (flags & 32) {
        var labels = new TextDecoder("latin1").decode(u8.subarray(218, 248)).split("\0");
        if (labels[0]) xname = labels[0].trim(); if (labels[1]) yname = labels[1].trim();
      }
    }
    if ((!each && !(npts > 0 && npts <= LIMIT)) || nsub > 100000) throw new Error("This SPC file is damaged or too large.");
    var shared = null;
    if (explicit && !each) { need(at, npts * 4); shared = []; for (var i = 0; i < npts; i++, at += 4) shared.push(d.getFloat32(at, true)); }
    var even = function (n) { var step = n > 1 ? (last - first) / (n - 1) : 0; return Array.from({ length: n }, function (_, k) { return first + k * step; }); };
    var subs = [], total = 0;
    while (old ? at + 32 + npts * (short ? 2 : 4) <= u8.length : subs.length < nsub) {
      need(at, 32);
      var subexp = d.getInt8(at + 1), n = each ? d.getUint32(at + 16, true) : npts;
      var exp = old ? (multi && subs.length ? subexp : fexp) : multi ? subexp : fexp;
      at += 32;
      if (!(n >= 0 && n <= LIMIT) || (total += n) > LIMIT) throw new Error("This SPC file is damaged or too large.");
      var xs = shared;
      if (each) { need(at, n * 4); xs = []; for (var j = 0; j < n; j++, at += 4) xs.push(d.getFloat32(at, true)); }
      var float = exp === -128, width = float || !short ? 4 : 2, ys = new Array(n);
      need(at, n * width);
      for (var k = 0; k < n; k++, at += width) {
        if (float) ys[k] = d.getFloat32(at, true);
        else if (short) ys[k] = d.getInt16(at, true) * Math.pow(2, exp - 16);
        // the old layout stores 32-bit values as two swapped 16-bit words
        else ys[k] = (old ? (d.getInt16(at, true) * 65536 + d.getUint16(at + 2, true)) : d.getInt32(at, true)) * Math.pow(2, exp - 32);
      }
      subs.push({ x: xs || even(n), y: ys });
    }
    if (!subs.length) throw new Error("This SPC file holds no spectra.");
    var single = function (v) { return isFinite(v) ? String(Number(v.toPrecision(9))) : ""; };
    if (each) {
      var long = [];
      subs.forEach(function (s, i) { s.y.forEach(function (y, k) { long.push([i + 1, single(s.x[k]), single(y)]); }); });
      return csv(["spectrum", xname, yname], long);
    }
    if (subs[0].y.length * subs.length > LIMIT || subs.length > 4000) throw new Error("This SPC file has too many spectra for one table.");
    var head = [xname].concat(subs.map(function (_, i) { return subs.length > 1 ? yname + " " + (i + 1) : yname; }));
    return csv(head, subs[0].x.map(function (x, k) { return [num(x)].concat(subs.map(function (s) { return single(s.y[k]); })); }));
  };
})();
