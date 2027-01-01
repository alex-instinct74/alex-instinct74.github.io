// sigrok / PulseView logic analyzer sessions (.sr) to CSV or VCD.
(function () {
  var fail = function (m) { throw new Error(m); };
  var damaged = "This sigrok session is damaged or cut off.";
  var cell = function (s) { s = String(s); if (/^[=+\-@\t]/.test(s)) s = "'" + s; return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };

  function ini(text) {
    var out = {}, sec = null;
    text.split(/\r?\n/).forEach(function (l) {
      var m = /^\s*\[(.+)\]\s*$/.exec(l);
      if (m) { sec = out[m[1]] = {}; return; }
      var i = l.indexOf("=");
      if (sec && i > 0 && l[0] !== "#") sec[l.slice(0, i).trim()] = l.slice(i + 1).trim();
    });
    return out;
  }
  function rate(s) {
    var m = /^([\d.]+)\s*([kMG]?)(Hz)?$/i.exec(s || "");
    if (!m) return 0;
    var u = m[2]; return Number(m[1]) * (u === "" ? 1 : u.toLowerCase() === "k" ? 1e3 : u === "G" || u === "g" ? 1e9 : 1e6);
  }

  async function load(file) {
    var zip;
    try { zip = await window.JSZip.loadAsync(await file.arrayBuffer()); }
    catch (e) { fail(damaged); }
    var meta = zip.file("metadata"), ver = zip.file("version");
    if (!meta || !ver) fail("This isn't a sigrok session file (.sr is also used by other programs).");
    var conf = ini(await meta.async("string")), devices = Object.keys(conf).filter(function (k) { return /^device \d+$/.test(k); });
    if (devices.length !== 1) fail("Only sessions with one capture device are supported.");
    var d = conf[devices[0]], num = devices[0].split(" ")[1], hz = rate(d.samplerate);
    if (!(hz > 0)) fail("This session doesn't record its sample rate.");
    var unit = Number(d.unitsize || 1), logic = [], analog = [];
    Object.keys(d).forEach(function (k) {
      var m = /^(probe|analog)(\d+)$/.exec(k);
      if (m) (m[1] === "probe" ? logic : analog).push({ n: Number(m[2]), name: d[k] });
    });
    var byN = function (a, b) { return a.n - b.n; };
    logic.sort(byN); analog.sort(byN);
    var total = 0;
    // a channel's samples are one file, or numbered chunks of it
    async function joined(base) {
      var parts = [], one = zip.file(base), i;
      if (one) parts.push(one);
      else for (i = 1; zip.file(base + "-" + i); i++) parts.push(zip.file(base + "-" + i));
      var found = Object.keys(zip.files).filter(function (n) { return n === base || (n.indexOf(base + "-") === 0 && /^\d+$/.test(n.slice(base.length + 1))); }).length;
      if (found !== parts.length) fail("Part of the capture data is missing from this session.");
      var bufs = [], len = 0;
      for (i = 0; i < parts.length; i++) {
        var b = await parts[i].async("uint8array");
        len += b.length; total += b.length;
        if (total > 256 * 1048576) fail("This capture is too large to convert in a browser.");
        bufs.push(b);
      }
      var all = new Uint8Array(len), at = 0;
      bufs.forEach(function (b) { all.set(b, at); at += b.length; });
      return all;
    }
    var data = null, samples = -1;
    var same = function (n) { if (samples >= 0 && n !== samples) fail("The channels in this session have different lengths."); samples = n; };
    if (d.capturefile && logic.length) {
      if (!(unit >= 1 && unit <= 8) || logic.some(function (p) { return p.n < 1 || p.n > unit * 8; })) fail(damaged);
      data = await joined(d.capturefile);
      if (data.length) { if (data.length % unit) fail(damaged); same(data.length / unit); }
      else logic = [];
    } else logic = [];
    var waves = [];
    for (var k = 0; k < analog.length; k++) {
      var raw = await joined("analog-" + num + "-" + analog[k].n);
      if (!raw.length) continue;
      if (raw.length % 4) fail(damaged);
      var view = new DataView(raw.buffer), vals = new Float32Array(raw.length / 4);
      for (var i = 0; i < vals.length; i++) vals[i] = view.getFloat32(i * 4, true);
      same(vals.length);
      waves.push({ name: analog[k].name, values: vals });
    }
    if (!(samples > 0) || !(logic.length + waves.length)) fail("This session holds no captured samples.");
    var bits = logic.map(function (p) {
      var byte = (p.n - 1) >> 3, mask = 1 << ((p.n - 1) & 7);
      return { name: p.name, at: function (i) { return data[i * unit + byte] & mask ? 1 : 0; } };
    });
    var reals = waves.map(function (w) { return { name: w.name, at: function (i) { return +w.values[i].toPrecision(7); } }; });
    return { hz: hz, samples: samples, bits: bits, reals: reals };
  }

  window.ConvertSigrok = async function (file, target) {
    if (file.size > 128 * 1048576) fail("Session files are limited to 128 MB.");
    var s = await load(file), ch = s.bits.concat(s.reals), out = [], chunk = [], i, c;
    var push = function (line) { chunk.push(line); if (chunk.length > 8192) { out.push(chunk.join("")); chunk = []; } };
    if (target === "csv") {
      if (s.samples * (ch.length + 1) > 2e7) fail("This capture has " + s.samples.toLocaleString("en-US") + " samples, too many for a CSV here. VCD only records changes, so choose that.");
      push(["time_s"].concat(ch.map(function (x) { return cell(x.name); })).join(",") + "\n");
      for (i = 0; i < s.samples; i++) {
        var row = String(+(i / s.hz).toPrecision(12));
        for (c = 0; c < ch.length; c++) row += "," + ch[c].at(i);
        push(row + "\n");
      }
    } else {
      var id = function (n) { var t = ""; do { t += String.fromCharCode(33 + (n % 94)); n = Math.floor(n / 94); } while (n); return t; };
      var time = function (n) { return Math.round(n * 1e12 / s.hz); };
      push("$version sigrok session converted on device $end\n$timescale 1 ps $end\n$scope module capture $end\n");
      ch.forEach(function (x, n) { push("$var " + (n < s.bits.length ? "wire 1 " : "real 32 ") + id(n) + " " + (x.name.replace(/[\s$]+/g, "_") || "ch" + n) + " $end\n"); });
      push("$upscope $end\n$enddefinitions $end\n");
      var last = [], written = 0;
      for (i = 0; i < s.samples; i++) {
        var changes = "";
        for (c = 0; c < ch.length; c++) {
          var v = ch[c].at(i);
          if (i && Object.is(v, last[c])) continue;
          last[c] = v;
          changes += c < s.bits.length ? v + id(c) + "\n" : "r" + v + " " + id(c) + "\n";
        }
        if (changes) { written += changes.length; if (written > 200 * 1048576) fail("This capture changes too often to write as VCD in a browser."); push("#" + time(i) + "\n" + changes); }
      }
      push("#" + time(s.samples) + "\n");
    }
    out.push(chunk.join(""));
    return new Blob(out, { type: target === "csv" ? "text/csv" : "text/plain" });
  };
})();
