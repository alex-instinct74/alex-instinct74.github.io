// Adobe Font Metrics (.afm): the measurement table that goes with a Type 1 font.
(function () {
  window.ConvertAfm = function (text, target) {
    var lines = text.split(/\r\n|\r|\n/);
    if (!/^StartFontMetrics\s/.test(lines[0] || "")) throw new Error("This is not an Adobe Font Metrics file.");
    var font = {}, glyphs = [], kerning = [], mode = "", ended = false;
    for (var i = 1; i < lines.length && !ended; i++) {
      var line = lines[i].trim(), sp = line.search(/\s/), key = sp < 0 ? line : line.slice(0, sp), value = sp < 0 ? "" : line.slice(sp).trim();
      if (!line) continue;
      if (key === "StartCharMetrics") mode = "chars";
      else if (/^StartKernPairs/.test(key)) mode = "kern";
      else if (key === "StartComposites" || key === "StartTrackKern") mode = "skip";
      else if (/^End(CharMetrics|KernPairs|Composites|TrackKern)/.test(key)) mode = "";
      else if (key === "EndFontMetrics") ended = true;
      else if (mode === "chars") {
        var g = { code: -1, name: "", width: null, llx: null, lly: null, urx: null, ury: null };
        line.split(";").forEach(function (part) {
          var f = part.trim().split(/\s+/);
          if (f[0] === "C") g.code = Number(f[1]);
          else if (f[0] === "CH") g.code = parseInt(f[1].replace(/[<>]/g, ""), 16);
          else if (f[0] === "WX" || f[0] === "W0X") g.width = Number(f[1]);
          else if (f[0] === "N") g.name = f[1];
          else if (f[0] === "B") { g.llx = Number(f[1]); g.lly = Number(f[2]); g.urx = Number(f[3]); g.ury = Number(f[4]); }
        });
        glyphs.push(g);
      } else if (mode === "kern") {
        var f = line.split(/\s+/);
        if (f[0] === "KPX" || f[0] === "KP") kerning.push({ left: f[1], right: f[2], x: Number(f[3]), y: f[0] === "KP" ? Number(f[4]) : 0 });
        else if (f[0] === "KPY") kerning.push({ left: f[1], right: f[2], x: 0, y: Number(f[3]) });
      } else if (!mode && key !== "Comment" && !/^(Start|End)/.test(key)) font[key] = value;
    }
    if (!ended || !glyphs.length) throw new Error("This font metrics file is cut off.");
    if (target === "json") return JSON.stringify({ font: font, glyphs: glyphs, kerning: kerning }, null, 2);
    var cell = function (v) {
      var s = v === null ? "" : String(v);
      if (typeof v === "string" && /^[=+\-@]/.test(s)) s = "'" + s;
      return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
    };
    return ["code,name,width,llx,lly,urx,ury"].concat(glyphs.map(function (g) {
      return [g.code, g.name, g.width, g.llx, g.lly, g.urx, g.ury].map(cell).join(",");
    })).join("\r\n") + "\r\n";
  };
})();
