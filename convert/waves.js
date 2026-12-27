// Tables from two plain-text recordings: digital waveforms (.vcd) and motion capture (.bvh).
(function () {
  var cell = function (v) {
    var s = String(v);
    if (/^[=+\-@]/.test(s) && !/^-?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/.test(s) && !/^-$/.test(s)) s = "'" + s;
    return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  };
  // one row per value change
  window.ConvertVcd = function (text) {
    var tok = text.split(/\s+/).filter(Boolean), i = 0, scope = [], names = new Map(), unit = "", time = "0", rows = [], defs = false;
    function body() { var out = []; while (i < tok.length && tok[i] !== "$end") out.push(tok[i++]); i++; return out; }
    function change(id, value) {
      var signals = names.get(id);
      if (!signals) throw new Error("The waveform file changes a signal it never declared.");
      for (var k = 0; k < signals.length; k++) rows.push(time + "," + cell(signals[k]) + "," + cell(value));
      if (rows.length > 2000000) throw new Error("This waveform has more than 2 million changes, too many for one table.");
    }
    while (i < tok.length) {
      var t = tok[i++];
      if (!defs) {
        if (t === "$scope") { var s = body(); scope.push(s[1] || s[0] || ""); }
        else if (t === "$upscope") { body(); scope.pop(); }
        else if (t === "$var") {
          var v = body();
          if (v.length < 4) throw new Error("Damaged signal declaration in the waveform file.");
          var full = scope.concat(v.slice(3).join("")).join(".");
          if (!names.has(v[2])) names.set(v[2], []);
          names.get(v[2]).push(full);
        } else if (t === "$timescale") unit = body().join("");
        else if (t === "$enddefinitions") { body(); defs = true; }
        else if (t[0] === "$") body();
        else throw new Error("This is not a Value Change Dump (digital waveform) file.");
      } else if (t[0] === "#") time = t.slice(1);
      else if (t === "$comment") body();
      else if (t[0] === "$") continue; // $dumpvars, $dumpoff, $end and friends
      else if (/^[01xXzZuUwWlLhH-]/.test(t)) change(t.slice(1), t[0]);
      else if (/^[bBrRsS]/.test(t)) change(tok[i++], t.slice(1));
      else throw new Error("The waveform file has a value this converter can't read.");
    }
    if (!defs || !names.size) throw new Error("This is not a Value Change Dump (digital waveform) file.");
    return ["time" + (unit ? " (" + unit + ")" : "") + ",signal,value"].concat(rows).join("\r\n") + "\r\n";
  };
  // one row per frame, one column per joint channel
  window.ConvertBvh = function (text) {
    var split = text.search(/^\s*MOTION\s*$/m);
    if (!/^\s*HIERARCHY/.test(text) || split < 0) throw new Error("This is not a BVH motion capture file.");
    var tok = text.slice(0, split).split(/\s+/).filter(Boolean), joint = "", columns = [], seen = {};
    for (var i = 0; i < tok.length; i++) {
      if (tok[i] === "ROOT" || tok[i] === "JOINT") {
        var name = [];
        while (++i < tok.length && tok[i] !== "{") name.push(tok[i]);
        joint = name.join(" ");
        seen[" " + joint] = (seen[" " + joint] || 0) + 1;
        if (seen[" " + joint] > 1) joint += "#" + seen[" " + joint];
      } else if (tok[i] === "CHANNELS") {
        var n = Number(tok[++i]);
        for (var k = 0; k < n; k++) columns.push(joint + "." + tok[++i]);
      }
    }
    var lines = text.slice(split).trim().split(/\r\n|\r|\n/).slice(1).map(function (l) { return l.trim(); }).filter(Boolean);
    var count = /^Frames:\s*(\d+)$/i.exec(lines[0] || ""), step = /^Frame Time:\s*([\d.eE+-]+)$/i.exec(lines[1] || "");
    if (!count || !step || !columns.length) throw new Error("This BVH file has a damaged motion header.");
    var frames = lines.slice(2);
    if (frames.length !== Number(count[1])) throw new Error("This BVH file is cut off: it lists " + count[1] + " frames but holds " + frames.length + ".");
    if (frames.length * columns.length > 5000000) throw new Error("This motion capture is too large for one table.");
    return ["frame,seconds," + columns.map(cell).join(",")].concat(frames.map(function (line, f) {
      var values = line.split(/\s+/);
      if (values.length !== columns.length || values.some(function (v) { return !isFinite(Number(v)); })) throw new Error("Frame " + (f + 1) + " doesn't match the skeleton's channels.");
      return f + "," + Number((f * Number(step[1])).toFixed(6)) + "," + values.join(",");
    })).join("\r\n") + "\r\n";
  };
})();
