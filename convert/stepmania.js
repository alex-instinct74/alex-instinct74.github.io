// StepMania charts (.sm, .ssc) to CSV or JSON: every chart's notes with beat and time in seconds,
// following BPM changes, stops, delays, warps and the song offset. Music and graphics are not included.
(function(){
  var MAX_NOTES = 1000000;
  function bad(m){ return new Error(m); }
  function decode(bytes){
    if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder("utf-16le").decode(bytes);
    try { return new TextDecoder("utf-8", { fatal: true }).decode(bytes); }
    catch (e) { return new TextDecoder("windows-1252").decode(bytes); }
  }
  // MSD: #NAME:value; with // comments and backslash escapes
  function tags(text){
    var out = [], lines = text.replace(/^\uFEFF/, "").split(/\r\n|\r|\n/), cur = null;
    function end(){ if (cur) { out.push(cur); cur = null; } }
    for (var l = 0; l < lines.length; l++) {
      var line = lines[l], i = 0;
      // a tag that lost its ";" ends where the next line starts a new one
      if (cur && /^\s*#/.test(line)) end();
      while (i < line.length) {
        var c = line[i];
        if (c === "/" && line[i + 1] === "/") break;
        if (!cur) { if (c === "#") cur = [""]; i++; continue; }
        if (c === "\\" && i + 1 < line.length) { cur[cur.length - 1] += line[i + 1]; i += 2; continue; }
        if (c === ";") { end(); i++; continue; }
        if (c === ":") { cur.push(""); i++; continue; }
        var j = i + 1; while (j < line.length && ";:\\/".indexOf(line[j]) < 0) j++;
        cur[cur.length - 1] += line.slice(i, j); i = j;
      }
      if (cur) cur[cur.length - 1] += "\n";
    }
    end();
    return out;
  }
  function pairs(s){
    return (s || "").split(",").map(function(x){ var p = x.split("="); return p.length >= 2 ? [Number(p[0].trim()), Number(p[1].trim())] : null; })
      .filter(function(p){ return p && isFinite(p[0]) && isFinite(p[1]); }).sort(function(a,b){ return a[0] - b[0]; });
  }
  function timing(t){
    var bpms = pairs(t.BPMS), stops = pairs(t.STOPS || t.FREEZES), delays = pairs(t.DELAYS), warps = pairs(t.WARPS), fakes = pairs(t.FAKES);
    if (!bpms.length) throw bad("This chart has no BPM, so note times cannot be worked out.");
    if (bpms.some(function(p){ return p[1] <= 0; }) || stops.some(function(p){ return p[1] < 0; }) || delays.some(function(p){ return p[1] < 0; }))
      throw bad("This chart uses negative BPM or stop gimmicks, which are not supported.");
    var offset = Number((t.OFFSET || "0").trim()) || 0;
    function inside(list, b){ return list.some(function(w){ return b >= w[0] - 1e-6 && b < w[0] + w[1] - 1e-6; }); }
    // merge warp ranges so overlaps are not subtracted twice
    var merged = [];
    warps.forEach(function(w){ var a = w[0], z = w[0] + Math.max(0, w[1]), last = merged[merged.length - 1]; if (last && a <= last[1]) last[1] = Math.max(last[1], z); else merged.push([a, z]); });
    function warped(from, to){ var s = 0; merged.forEach(function(w){ s += Math.max(0, Math.min(to, w[1]) - Math.max(from, w[0])); }); return s; }
    return {
      offset: offset,
      time: function(beat){
        var s = -offset;
        for (var i = 0; i < bpms.length; i++) {
          var from = i ? bpms[i][0] : 0, to = i + 1 < bpms.length ? Math.min(beat, bpms[i + 1][0]) : beat;
          if (to <= from) { if (i === 0 && beat < from) s += beat * 60 / bpms[0][1]; if (bpms[i][0] >= beat) break; continue; }
          s += (to - from - warped(from, to)) * 60 / bpms[i][1];
        }
        stops.forEach(function(p){ if (p[0] < beat - 1e-6) s += p[1]; });
        delays.forEach(function(p){ if (p[0] <= beat + 1e-6) s += p[1]; });
        return s;
      },
      fake: function(beat){
        var here = function(p){ return Math.abs(p[0] - beat) < 1e-6 && p[1] > 0; };
        return inside(fakes, beat) || (inside(warps, beat) && !stops.some(here) && !delays.some(here));
      }
    };
  }
  var KIND = { "1": "tap", "2": "hold", "4": "roll", "M": "mine", "L": "lift", "F": "fake", "K": "keysound" };
  function parseNotes(data, clock, budget){
    var notes = [];
    data.split("&").forEach(function(player, pi){
      var held = {};
      player.split(",").forEach(function(measure, mi){
        var rows = measure.split("\n").map(function(r){ return r.replace(/\{[^}]*\}|\[[^\]]*\]/g, "").trim(); }).filter(Boolean);
        rows.forEach(function(row, ri){
          var beat = mi * 4 + ri * 4 / rows.length;
          for (var col = 0; col < row.length; col++) {
            var ch = row[col];
            if (ch === "0") continue;
            if (ch === "3") {
              var h = held[col];
              if (h) { h.end_beat = +beat.toFixed(4); h.end_seconds = +clock.time(beat).toFixed(3); delete held[col]; }
              continue;
            }
            if (!KIND[ch]) continue;
            if (++budget.n > MAX_NOTES) throw bad("This simfile has too many notes.");
            var note = { beat: +beat.toFixed(4), seconds: +clock.time(beat).toFixed(3), column: col + 1, type: KIND[ch] };
            if (clock.fake(beat)) note.type = "fake";
            if (pi) note.player = pi + 1;
            if (ch === "2" || ch === "4") held[col] = note;
            notes.push(note);
          }
        });
      });
    });
    notes.sort(function(a,b){ return a.beat - b.beat || a.column - b.column; });
    return notes;
  }
  var TIMING = ["BPMS", "STOPS", "DELAYS", "WARPS", "FAKES", "OFFSET"];
  function parse(text){
    var song = {}, charts = [], cur = null;
    tags(text).forEach(function(t){
      var name = t[0].trim().toUpperCase(), value = t.slice(1).join(":").trim();
      if (name === "NOTEDATA") { cur = {}; return; }
      if (name === "NOTES" || name === "NOTES2") {
        if (cur) { cur.data = value; charts.push(cur); cur = null; }
        else if (t.length >= 7) charts.push({ STEPSTYPE: t[1].trim(), DESCRIPTION: t[2].trim(), DIFFICULTY: t[3].trim(), METER: t[4].trim(), data: t.slice(6).join(":").trim() });
        return;
      }
      (cur || song)[name] = value;
    });
    if (!charts.length) throw bad("No note charts were found. This does not look like a StepMania simfile.");
    var budget = { n: 0 };
    return {
      title: song.TITLE || "", subtitle: song.SUBTITLE || "", artist: song.ARTIST || "", music: song.MUSIC || "",
      offset_seconds: Number(song.OFFSET) || 0, bpms: pairs(song.BPMS).map(function(p){ return { beat: p[0], bpm: p[1] }; }),
      charts: charts.map(function(c){
        // a chart with any timing tag of its own uses its own timing data as a whole
        var own = TIMING.slice(0, 5).some(function(k){ return c[k]; }), src = own ? c : song;
        var clock = timing(Object.assign({}, src, { OFFSET: c.OFFSET || song.OFFSET }));
        return { type: c.STEPSTYPE || "", difficulty: c.DIFFICULTY || "", meter: Number(c.METER) || 0, author: c.CREDIT || c.DESCRIPTION || "", notes: parseNotes(c.data || "", clock, budget) };
      })
    };
  }
  function csv(song){
    function q(v){ v = String(v); if (/^[=+\-@\t\r]/.test(v)) v = "'" + v; return '"' + v.replace(/"/g, '""') + '"'; }
    var rows = ["chart_type,difficulty,meter,beat,seconds,column,note,end_beat,end_seconds"];
    song.charts.forEach(function(c){ c.notes.forEach(function(n){ rows.push([q(c.type), q(c.difficulty), c.meter, n.beat, n.seconds, n.column, n.type, n.end_beat === undefined ? "" : n.end_beat, n.end_seconds === undefined ? "" : n.end_seconds].join(",")); }); });
    return new Blob(["\ufeff" + rows.join("\r\n") + "\r\n"], { type: "text/csv" });
  }
  window.ConvertStepMania = async function(file, target){
    if (file.size > 32 * 1024 * 1024) throw bad("Simfiles are limited to 32 MB.");
    var song = parse(decode(new Uint8Array(await file.arrayBuffer())));
    return target === "csv" ? csv(song) : new Blob([JSON.stringify(song, null, 1) + "\n"], { type: "application/json" });
  };
})();
