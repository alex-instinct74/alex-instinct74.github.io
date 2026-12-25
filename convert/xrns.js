// Renoise songs (.xrns) to MIDI or CSV. Follows the pattern sequence, note columns, note delays, muted
// tracks/slots and the ZT/ZL/ZB song commands. Samples, plugins, effects and phrases are not converted.
(function(){
  var TPQ = 960, MAX_NOTES = 300000, MAX_XML = 256 * 1024 * 1024;
  var STEP = { "C-":0, "C#":1, "D-":2, "D#":3, "E-":4, "F-":5, "F#":6, "G-":7, "G#":8, "A-":9, "A#":10, "B-":11 };
  function bad(m){ return new Error(m); }
  function kids(el, name){ var out = []; if (el) for (var c = el.firstElementChild; c; c = c.nextElementSibling) if (!name || c.nodeName === name) out.push(c); return out; }
  function kid(el, name){ if (el) for (var c = el.firstElementChild; c; c = c.nextElementSibling) if (c.nodeName === name) return c; return null; }
  function val(el, name){ var c = kid(el, name); return c ? c.textContent.trim() : null; }
  function hex(s, dflt){ return /^[0-9A-Fa-f]{1,2}$/.test(s || "") ? parseInt(s, 16) : dflt; }

  function parse(doc){
    var root = doc.documentElement;
    if (root.nodeName !== "RenoiseSong") throw bad("This is not a Renoise song.");
    var g = kid(root, "GlobalSongData") || kid(root, "GlobalData");
    var bpm = Number(val(g, "BeatsPerMin")) || 120, lpb = Number(val(g, "LinesPerBeat")) || 4;
    var num = Number(val(g, "SignatureNumerator")) || 4, den = Number(val(g, "SignatureDenominator")) || 4;
    var defs = kids(kid(root, "Tracks"));
    var patterns = kids(kid(kid(root, "PatternPool"), "Patterns"), "Pattern").map(function(p){
      return { lines: Number(val(p, "NumberOfLines")) || Number(val(kid(root, "PatternPool"), "DefaultPatternLength")) || 64, tracks: kids(kid(p, "Tracks")), cache: [] };
    });
    var seqEl = kid(root, "PatternSequence");
    var seq = kids(kid(seqEl, "SequenceEntries"), "SequenceEntry").map(function(e){
      return { pattern: Number(val(e, "Pattern")), muted: kids(kid(e, "MutedTracks"), "MutedTrack").map(function(m){ return Number(m.textContent); }) };
    });
    // the oldest files list bare pattern numbers
    if (!seq.length) seq = kids(kid(seqEl, "PatternSequence"), "Pattern").map(function(e){ return { pattern: Number(e.textContent), muted: [] }; });
    if (!patterns.length || !seq.length) throw bad("This song has no pattern sequence.");

    function linesOf(pi, ti){
      var p = patterns[pi], t = p.tracks[ti];
      if (p.cache[ti]) return p.cache[ti];
      var alias = Number(val(t, "AliasPatternIndex"));
      if (val(t, "AliasPatternIndex") !== null && alias >= 0 && patterns[alias] && alias !== pi) t = patterns[alias].tracks[ti];
      return (p.cache[ti] = kids(kid(t, "Lines"), "Line").map(function(l){
        return { at: Number(l.getAttribute("index")) || 0,
          notes: kids(kid(l, "NoteColumns"), "NoteColumn").map(function(c, col){ return { col: col, note: val(c, "Note"), vol: val(c, "Volume"), delay: hex(val(c, "Delay"), 0) }; }),
          fx: kids(kid(l, "EffectColumns"), "EffectColumn").map(function(e){ return { n: (val(e, "Number") || "").toUpperCase(), v: hex(val(e, "Value"), 0) }; }) };
      }));
    }
    var muteTrack = defs.map(function(d){ var s = val(d, "State"); return s === "Off" || s === "Muted"; });
    var tracks = defs.map(function(d, i){ return { name: val(d, "Name") || "Track " + (i + 1), notes: [] }; });
    var tempos = [{ tick: 0, bpm: bpm }], open = new Map(), tick = 0, count = 0;
    function close(key, at){ var n = open.get(key); if (n) { n.off = Math.max(n.on + 1, at); open.delete(key); } }
    seq.forEach(function(entry){
      var pat = patterns[entry.pattern];
      if (!pat) return;
      var byLine = new Map();
      defs.forEach(function(d, ti){
        if (!pat.tracks[ti]) return;
        linesOf(entry.pattern, ti).forEach(function(l){
          if (l.at >= pat.lines) return;
          if (!byLine.has(l.at)) byLine.set(l.at, []);
          byLine.get(l.at).push({ ti: ti, line: l, silent: muteTrack[ti] || entry.muted.indexOf(ti) >= 0 });
        });
      });
      var rows = Array.from(byLine.keys()).sort(function(a,b){ return a - b; }), last = 0, lineTicks = TPQ / lpb, stop = pat.lines;
      for (var r = 0; r < rows.length && rows[r] < stop; r++) {
        var row = rows[r], cells = byLine.get(row);
        tick += (row - last) * lineTicks; last = row;
        // tempo commands apply from their own line
        cells.forEach(function(c){ c.line.fx.forEach(function(f){
          if (f.n === "ZT" && f.v >= 32) { bpm = f.v; tempos.push({ tick: tick, bpm: bpm }); }
          else if (f.n === "ZL" && f.v > 0) lpb = f.v;
          else if (f.n === "ZB") stop = Math.min(stop, row + 1);
        }); });
        lineTicks = TPQ / lpb;
        cells.forEach(function(c){
          c.line.notes.forEach(function(n){
            if (!n.note || n.note === "---") return;
            var key = c.ti * 64 + n.col, at = tick + n.delay / 256 * lineTicks;
            if (n.note === "OFF") { close(key, at); return; }
            var m = /^([A-G][-#])(\d)$/.exec(n.note);
            if (!m) return;
            close(key, at);
            var pitch = STEP[m[1]] + 12 * Number(m[2]);
            if (c.silent || pitch > 127) return;
            var v = hex(n.vol, 127); if (v > 127) v = 127;
            if (v === 0) return;
            if (++count > MAX_NOTES) throw bad("This song has too many notes.");
            var note = { on: at, off: at + lineTicks, key: pitch, vel: v };
            tracks[c.ti].notes.push(note); open.set(key, note);
          });
        });
      }
      tick += (stop - last) * (TPQ / lpb);
    });
    Array.from(open.keys()).forEach(function(k){ close(k, tick); });
    tracks = tracks.filter(function(t){ return t.notes.length; });
    if (!tracks.length) throw bad("No notes were found in this song's sequence (phrase-only or sample-loop songs have nothing to export).");
    tracks.forEach(function(t){
      t.notes.forEach(function(n){ n.on = Math.round(n.on); n.off = Math.max(n.on + 1, Math.round(n.off)); });
      t.notes.sort(function(a,b){ return a.on - b.on || a.key - b.key; });
    });
    tempos.forEach(function(t){ t.tick = Math.round(t.tick); });
    return { tracks: tracks, tempos: tempos, num: num, den: den };
  }

  function midi(song){
    var enc = new TextEncoder();
    function vlq(v){ var out = [v & 127]; while ((v = Math.floor(v / 128))) out.unshift((v & 127) | 128); return out; }
    function meta(type, data){ return [0xff, type].concat(vlq(data.length), Array.from(data)); }
    function chunk(events){
      events.sort(function(a,b){ return a.t - b.t || a.o - b.o; });
      var body = [], last = 0;
      events.forEach(function(e){ var d = vlq(e.t - last); last = e.t; for (var i = 0; i < d.length; i++) body.push(d[i]); for (var j = 0; j < e.d.length; j++) body.push(e.d[j]); });
      body.push(0, 0xff, 0x2f, 0);
      var head = [77,84,114,107, body.length >>> 24, (body.length >>> 16) & 255, (body.length >>> 8) & 255, body.length & 255];
      var out = new Uint8Array(8 + body.length); out.set(head); out.set(body, 8); return out;
    }
    if (song.tracks.length > 255) throw bad("This song has too many tracks.");
    var master = song.tempos.map(function(t){ var us = Math.round(60000000 / t.bpm); return { t: t.tick, o: 0, d: meta(0x51, [us >> 16, (us >> 8) & 255, us & 255]) }; });
    var p = Math.log2(song.den);
    if (p === Math.floor(p) && song.num > 0 && song.num <= 255) master.push({ t: 0, o: 0, d: meta(0x58, [song.num, p, 24, 8]) });
    var parts = [new Uint8Array([77,84,104,100,0,0,0,6,0,1,0,song.tracks.length + 1,TPQ >> 8,TPQ & 255]), chunk(master)];
    song.tracks.forEach(function(t, i){
      var ch = i % 15; if (ch >= 9) ch++;
      var ev = [{ t: 0, o: 0, d: meta(0x03, enc.encode(t.name)) }];
      var busy = {};
      t.notes.forEach(function(n){
        var b = busy[n.key];
        if (b && n.on < b.off) { if (n.on === b.on) { b.off = Math.max(b.off, n.off); return; } b.off = n.on; }
        busy[n.key] = n; n.sound = true;
      });
      t.notes.forEach(function(n){
        if (!n.sound) return;
        ev.push({ t: n.on, o: 2, d: [0x90 | ch, n.key, n.vel] });
        ev.push({ t: n.off, o: 1, d: [0x80 | ch, n.key, 0] });
      });
      parts.push(chunk(ev));
    });
    return new Blob(parts, { type: "audio/midi" });
  }

  function csv(song){
    function q(v){ v = String(v); if (/^[=+\-@\t\r]/.test(v)) v = "'" + v; return '"' + v.replace(/"/g, '""') + '"'; }
    function secs(tick){
      var s = 0, last = 0, bpm = song.tempos[0].bpm;
      for (var i = 0; i < song.tempos.length && song.tempos[i].tick <= tick; i++) { s += (song.tempos[i].tick - last) * 60 / (bpm * TPQ); last = song.tempos[i].tick; bpm = song.tempos[i].bpm; }
      return (s + (tick - last) * 60 / (bpm * TPQ)).toFixed(3);
    }
    var rows = ["track,start_seconds,end_seconds,start_beat,length_beats,midi_note,velocity"];
    song.tracks.forEach(function(t){ t.notes.forEach(function(n){ rows.push([q(t.name), secs(n.on), secs(n.off), +(n.on / TPQ).toFixed(4), +((n.off - n.on) / TPQ).toFixed(4), n.key, n.vel].join(",")); }); });
    return new Blob(["\ufeff" + rows.join("\r\n") + "\r\n"], { type: "text/csv" });
  }

  window.ConvertXrns = async function(file, target){
    if (file.size > 256 * 1024 * 1024) throw bad("Renoise songs are limited to 256 MB.");
    var zip;
    try { zip = await window.JSZip.loadAsync(await file.arrayBuffer()); }
    catch (e) { throw bad("This .xrns file is damaged or is not a Renoise song archive."); }
    var entry = zip.files["Song.xml"];
    if (!entry) throw bad("No Song.xml was found, so this is not a Renoise song.");
    if (entry._data && entry._data.uncompressedSize > MAX_XML) throw bad("This song is too large.");
    var doc = new DOMParser().parseFromString((await entry.async("string")).replace(/^\uFEFF/, ""), "application/xml");
    if (doc.getElementsByTagName("parsererror").length) throw bad("This song's XML is damaged.");
    var song = parse(doc);
    return target === "csv" ? csv(song) : midi(song);
  };
})();
