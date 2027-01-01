// Staden SCF sequencing traces (.scf, versions 2 and 3): base calls, qualities and the four dye signals.
(function () {
  var fail = function (m) { throw new Error(m); };
  var damaged = "This SCF trace is damaged or cut off.";
  var cell = function (v) { v = String(v); if (/^[=+@\t]/.test(v) || (v.length > 1 && v[0] === "-")) v = "'" + v; return /[",\r\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };

  function read(b) {
    if (b.length < 128 || String.fromCharCode(b[0], b[1], b[2], b[3]) !== ".scf") fail("This isn't a sequencing trace. Windows Explorer shortcut files also use .scf, and those aren't supported.");
    var d = new DataView(b.buffer, b.byteOffset, b.byteLength), u = function (o) { return d.getUint32(o); };
    var samples = u(4), samplesAt = u(8), bases = u(12), basesAt = u(24), version = String.fromCharCode(b[36], b[37], b[38], b[39]), size = u(40);
    var major = parseInt(version, 10);
    if (major !== 2 && major !== 3) fail("This SCF version isn't supported (only 2 and 3).");
    if (size !== 1 && size !== 2) fail(damaged);
    if (samples > 5e6 || bases > 1e6 || samplesAt + samples * 4 * size > b.length || basesAt + bases * 12 > b.length) fail(damaged);
    var get = size === 1 ? function (o) { return b[o]; } : function (o) { return d.getUint16(o); };
    var lanes = [[], [], [], []], c, i;
    for (c = 0; c < 4; c++) {
      if (major === 2) {
        for (i = 0; i < samples; i++) lanes[c].push(get(samplesAt + (i * 4 + c) * size));
      } else {
        // version 3 stores each channel whole, as differences of differences
        var at = samplesAt + c * samples * size, mod = size === 1 ? 256 : 65536, first = 0, value = 0;
        for (i = 0; i < samples; i++) { first = (first + get(at + i * size)) % mod; value = (value + first) % mod; lanes[c].push(value); }
      }
    }
    var calls = [];
    for (i = 0; i < bases; i++) {
      var peak, probs, code;
      if (major === 2) {
        var r = basesAt + i * 12;
        peak = u(r); probs = [b[r + 4], b[r + 5], b[r + 6], b[r + 7]]; code = b[r + 8];
      } else {
        peak = u(basesAt + i * 4);
        probs = [0, 1, 2, 3].map(function (k) { return b[basesAt + bases * (4 + k) + i]; });
        code = b[basesAt + bases * 8 + i];
      }
      if (code < 33 || code > 126) fail(damaged);
      var base = String.fromCharCode(code), which = "ACGT".indexOf(base.toUpperCase());
      calls.push({ peak: peak, base: base, quality: which >= 0 ? probs[which] : Math.max.apply(null, probs) });
    }
    return { lanes: lanes, calls: calls };
  }

  window.ConvertScf = async function (file, target) {
    if (file.size > 64 * 1048576) fail("SCF traces are limited to 64 MB.");
    var t = read(new Uint8Array(await file.arrayBuffer()));
    var id = file.name.replace(/\.[^.]+$/, "").replace(/\s+/g, "_") || "trace";
    var seq = t.calls.map(function (x) { return x.base; }).join("");
    if (target === "csv") {
      var high = 0;
      t.lanes.forEach(function (l) { l.forEach(function (v) { if (v > 32767) high++; }); });
      if (high > t.lanes[0].length) fail("This trace's signal values are implausible (many wrap past the top of the range), so a CSV would be misleading. FASTA still works.");
      var at = new Map();
      t.calls.forEach(function (x) { at.set(x.peak, x); });
      var out = ["point,A,C,G,T,base,quality"], n = t.lanes[0].length;
      if (!n) fail("This trace has no signal samples.");
      for (var p = 0; p < n; p++) {
        var x = at.get(p);
        out.push(p + "," + t.lanes.map(function (l) { return l[p]; }).join(",") + "," + (x ? cell(x.base) + "," + x.quality : ","));
      }
      return new Blob([out.join("\n") + "\n"], { type: "text/csv" });
    }
    if (!seq) fail("This trace has no base calls. Try CSV for the signal.");
    if (target === "fasta") return new Blob([">" + id + "\n" + seq.replace(/.{1,70}/g, "$&\n")], { type: "text/plain" });
    if (!t.calls.some(function (x) { return x.quality > 0; })) fail("This trace has no quality scores. Use FASTA instead.");
    if (t.calls.some(function (x) { return x.quality > 93; })) fail("This trace's quality values are outside the normal range, so FASTQ would be misleading. Use FASTA instead.");
    var q = t.calls.map(function (x) { return String.fromCharCode(33 + x.quality); }).join("");
    return new Blob(["@" + id + "\n" + seq + "\n+\n" + q + "\n"], { type: "text/plain" });
  };
})();
