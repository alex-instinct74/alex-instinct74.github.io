// Motion-capture marker tables (.trc, used by OpenSim and Motion Analysis) to a plain CSV.
(function () {
  window.ConvertTrc = function (text) {
    var lines = text.split(/\r\n|\r|\n/);
    if (!/^PathFileType\t/.test(lines[0] || "")) throw new Error("This is not a marker-motion .trc file. Other programs use .trc for logs and traces.");
    var keys = (lines[1] || "").split("\t"), values = (lines[2] || "").split("\t"), meta = {};
    keys.forEach(function (k, i) { meta[k.trim()] = (values[i] || "").trim(); });
    var markers = (lines[3] || "").split("\t").slice(2).map(function (s) { return s.trim(); }).filter(Boolean), unit = meta.Units || "";
    if (!markers.length || Number(meta.NumMarkers) !== markers.length) throw new Error("This marker file's header doesn't add up.");
    var cell = function (s) { if (/^[=+\-@]/.test(s)) s = "'" + s; return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
    var head = ["frame", "seconds"];
    markers.forEach(function (m) { ["x", "y", "z"].forEach(function (a) { head.push(cell(m + "." + a + (unit ? " (" + unit + ")" : ""))); }); });
    var rows = [head.join(",")];
    for (var i = 5; i < lines.length; i++) {
      var f = lines[i].split("\t").map(function (s) { return s.trim(); });
      // the column-label row and blank spacer lines are not data
      if (!/^\d+$/.test(f[0])) continue;
      while (f.length > head.length && f[f.length - 1] === "") f.pop();
      while (f.length < head.length) f.push("");
      if (f.length !== head.length || f.some(function (v) { return v !== "" && !/^-?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$|^-?nan$/i.test(v); })) throw new Error("Frame " + f[0] + " doesn't match the marker list.");
      rows.push(f.join(","));
    }
    if (rows.length === 1) throw new Error("This marker file has no frames.");
    if (Number(meta.NumFrames) && rows.length - 1 !== Number(meta.NumFrames)) throw new Error("This marker file is cut off: it lists " + meta.NumFrames + " frames but holds " + (rows.length - 1) + ".");
    return rows.join("\r\n") + "\r\n";
  };
})();
