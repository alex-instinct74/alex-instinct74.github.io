// MuseScore scores (.mscz / .mscx) to MIDI or CSV. Reads notes, ties, tuplets, repeats and jumps,
// ottava lines, tempo and time signatures. Grace notes, ornaments, rolled chords, swing, pauses and dynamics are not played.
(function(){
  var TPQ = 480, WHOLE = 1920, MAX_MEASURES = 20000, MAX_NOTES = 300000;
  var TYPES = { "long": 4, breve: 2, whole: 1, half: 1/2, quarter: 1/4, eighth: 1/8, "16th": 1/16, "32nd": 1/32, "64th": 1/64, "128th": 1/128, "256th": 1/256, "512th": 1/512, "1024th": 1/1024 };
  var OTTAVA = { "8va": 12, "8vb": -12, "15ma": 24, "15mb": -24, "22ma": 36, "22mb": -36 };
  function bad(m){ return new Error(m); }
  function kids(el, name){ var out = []; if (el) for (var c = el.firstElementChild; c; c = c.nextElementSibling) if (!name || c.nodeName === name) out.push(c); return out; }
  function kid(el, name){ if (el) for (var c = el.firstElementChild; c; c = c.nextElementSibling) if (c.nodeName === name) return c; return null; }
  function val(el, name){ var c = kid(el, name); return c ? c.textContent.trim() : null; }
  function frac(s){ var m = /^\s*(-?\d+)\s*\/\s*(\d+)\s*$/.exec(s || ""); return m && +m[2] ? (+m[1] / +m[2]) * WHOLE : null; }
  function locOffset(loc, measureLen){ return { measures: Number(val(loc, "measures") || 0), ticks: frac(val(loc, "fractions")) || 0 }; }

  function parseScore(doc){
    var root = doc.documentElement;
    if (root.nodeName !== "museScore") throw bad("This is not a MuseScore score.");
    var score = kid(root, "Score") || root;
    var division = Number(val(score, "Division") || val(root, "Division") || TPQ);
    if (!(division > 0)) throw bad("This score has an unreadable tick division.");
    var scale = TPQ / division;
    var parts = [], staffPart = {};
    kids(score, "Part").forEach(function(p){
      var ins = kid(p, "Instrument"), ch = kid(ins, "Channel"), prog = kid(ch, "program");
      var part = { name: val(p, "trackName") || val(ins, "longName") || val(p, "name") || "Part " + (parts.length + 1),
        program: prog ? Math.max(0, Math.min(127, Number(prog.getAttribute("value")) || 0)) : 0,
        drums: val(ins, "useDrumset") === "1" || val(p, "useDrumset") === "1", notes: [] };
      parts.push(part);
      kids(p, "Staff").forEach(function(s){ staffPart[s.getAttribute("id")] = parts.length - 1; });
    });
    var staves = kids(score, "Staff").filter(function(s){ return kid(s, "Measure"); });
    if (!staves.length) throw bad("No measures were found in this score.");
    if (!parts.length) parts.push({ name: "Music", program: 0, drums: false, notes: [] });

    var info = []; // per measure index
    function M(i){ return info[i] || (info[i] = { len: null, startRepeat: false, endRepeat: 0, endings: null, jump: null, markers: [], tempos: [], sigs: [] }); }
    var allNotes = [], ottavas = [], total = 0, noteCount = 0;

    staves.forEach(function(staff, staffIndex){
      var measures = kids(staff, "Measure");
      if (measures.length > MAX_MEASURES) throw bad("This score has too many measures.");
      var sig = { n: 4, d: 4 }, stretch = 1, absolute = 0, tuplets = {}, openOttava = {}, history = [];
      var staffNotes = [];
      measures.forEach(function(measure, mi){
        var m = M(mi);
        var lenAttr = frac(measure.getAttribute("len"));
        var voices = kids(measure, "voice");
        var modern = voices.length > 0;
        // a time signature applies to the measure that contains it
        var tsEl = null;
        (modern ? voices : [measure]).forEach(function(v){ tsEl = tsEl || kid(v, "TimeSig"); });
        if (tsEl) {
          var n = Number(val(tsEl, "sigN") || val(tsEl, "nom1") || 0), d = Number(val(tsEl, "sigD") || val(tsEl, "den") || 0);
          if (n > 0 && d > 0) {
            sig = { n: n, d: d };
            // a staff with its own ("local") time signature is squeezed into the score's bar
            var sn = Number(val(tsEl, "stretchN") || 1), sd = Number(val(tsEl, "stretchD") || 1);
            stretch = sn > 0 && sd > 0 ? sd / sn : 1;
            if (stretch === 1 && !m.sigs.length) m.sigs.push(sig);
          }
        }
        var nominal = sig.n * WHOLE / sig.d * stretch;
        var len = lenAttr || nominal;
        if (m.len === null) m.len = len;
        len = m.len;
        if (kid(measure, "startRepeat")) m.startRepeat = true;
        if (kids(measure, "LayoutBreak").some(function(b){ return val(b, "subtype") === "section"; })) m.section = true;
        var er = kid(measure, "endRepeat"); if (er) m.endRepeat = Math.max(2, Number(er.textContent) || 2);
        var measureStart = absolute;
        var notes = [], pendingCopy = 0;

        function scanMeta(e, pos){
          var name = e.nodeName;
          if (name === "Tempo") { var t = Number(val(e, "tempo")); if (t > 0) m.tempos.push({ at: pos, bpm: t * 60 }); }
          else if (name === "Jump") m.jump = { to: val(e, "jumpTo") || "start", until: val(e, "playUntil") || "end", cont: val(e, "continueAt") || "", repeats: val(e, "playRepeats") === "1" };
          else if (name === "Marker") { var label = val(e, "label"); if (label) m.markers.push(label); }
          else if (name === "Volta") {
            // MuseScore 1-2 form; the closing endSpanner is matched by id
            var endings = (val(e, "endings") || "1").split(/[,. ]+/).map(Number).filter(Boolean);
            m.voltaOpen = { id: e.getAttribute("id"), endings: endings };
          }
          else if (name === "Spanner" && e.getAttribute("type") === "Volta") {
            var v = kid(e, "Volta"), next = kid(e, "next");
            if (v && next) {
              var span = locOffset(kid(next, "location"));
              var list = (val(v, "endings") || "1").split(/[,. ]+/).map(Number).filter(Boolean);
              var count = Math.max(1, span.measures + (span.ticks > 0 ? 1 : 0));
              for (var k = 0; k < count && mi + k < measures.length; k++) M(mi + k).endings = list;
            }
          }
          else if (name === "Spanner" && e.getAttribute("type") === "Ottava") {
            var o = kid(e, "Ottava"), nx = kid(e, "next");
            if (o && nx) {
              var sp = locOffset(kid(nx, "location"));
              ottavas.push({ staff: staffIndex, from: [mi, pos], to: [mi + sp.measures, pos + sp.ticks], shift: OTTAVA[val(o, "subtype")] || 0 });
            }
          }
          else if (name === "Ottava") openOttava[e.getAttribute("id")] = { staff: staffIndex, from: [mi, pos], shift: OTTAVA[val(e, "subtype")] || 0 };
          else if (name === "endSpanner") {
            var id = e.getAttribute("id");
            if (openOttava[id]) { openOttava[id].to = [mi, pos]; ottavas.push(openOttava[id]); delete openOttava[id]; }
          }
        }
        function chordTicks(e, ratio){
          var type = val(e, "durationType");
          if (type === "measure") return frac(val(e, "duration")) || len;
          if (!(type in TYPES)) return null;
          var dots = Number(val(e, "dots") || 0);
          return TYPES[type] * WHOLE * (2 - Math.pow(2, -dots)) * ratio * stretch;
        }
        function addChord(e, pos, dur, voice){
          kids(e, "Note").forEach(function(note){
            if (val(note, "play") === "0") return;
            var pitch = Number(val(note, "pitch"));
            if (val(note, "pitch") === null || !isFinite(pitch)) return;
            var tie = !!kid(note, "Tie") || kids(note, "Spanner").some(function(s){ return s.getAttribute("type") === "Tie" && kid(s, "next"); });
            if (++noteCount > MAX_NOTES) throw bad("This score has too many notes.");
            notes.push({ at: pos, dur: dur, pitch: pitch, tie: tie, voice: voice });
          });
        }
        function isGrace(e){ return kids(e).some(function(c){ return /^(acciaccatura|appoggiatura|grace\d+(after)?)$/.test(c.nodeName); }); }
        function halfTremolo(e){ var t = kid(e, "Tremolo") || kid(e, "TremoloTwoChord"); return !!t && /^c/.test(val(t, "subtype") || ""); }

        if (modern) {
          // jumps and markers sit on the measure itself, outside the voices
          kids(measure).forEach(function(e){ if (e.nodeName === "Jump" || e.nodeName === "Marker") scanMeta(e, 0); });
          voices.forEach(function(v, vi){
            var pos = 0, stack = [], tremolo = false;
            kids(v).forEach(function(e){
              var name = e.nodeName;
              if (name === "location") { pos += (frac(val(e, "fractions")) || 0) * stretch; return; }
              if (name === "Tuplet") { var a = Number(val(e, "actualNotes")), nn = Number(val(e, "normalNotes")); stack.push(a > 0 && nn > 0 ? nn / a : 1); return; }
              if (name === "endTuplet") { stack.pop(); return; }
              if (name === "RepeatMeasure" || name === "MeasureRepeat") { pendingCopy = Number(val(e, "subtype") || 1) || 1; return; }
              if (name === "Chord" || name === "Rest") {
                if (name === "Chord" && isGrace(e)) return;
                var ratio = stack.reduce(function(x, y){ return x * y; }, 1);
                var dur = chordTicks(e, ratio);
                if (dur === null) return;
                if (name === "Chord") {
                  if (halfTremolo(e)) { dur /= 2; tremolo = true; }
                  else if (tremolo) { dur /= 2; tremolo = false; }
                  addChord(e, pos, dur, vi);
                }
                pos += dur; return;
              }
              scanMeta(e, pos);
            });
          });
        } else {
          // MuseScore 1-2: one flat list, <tick> and <track> move the cursor
          var pos = 0, track = staffIndex * 4, tremolo = false;
          kids(measure).forEach(function(e){
            var name = e.nodeName;
            if (name === "tick") { pos = Number(e.textContent) * scale - measureStart; return; }
            if (name === "track") { track = Number(e.textContent); return; }
            if (name === "Tuplet" && e.getAttribute("id") !== null) {
              var a = Number(val(e, "actualNotes")), nn = Number(val(e, "normalNotes")), parent = val(e, "Tuplet");
              tuplets[e.getAttribute("id")] = (a > 0 && nn > 0 ? nn / a : 1) * (parent && tuplets[parent] ? tuplets[parent] : 1);
              return;
            }
            if (name === "RepeatMeasure") { pendingCopy = 1; pos += len; return; }
            if (name === "Chord" || name === "Rest") {
              var tn = kid(e, "track"); var voice = (tn ? Number(tn.textContent) : track) % 4;
              if (name === "Chord" && isGrace(e)) return;
              var ref = val(e, "Tuplet");
              var dur = chordTicks(e, ref && tuplets[ref] ? tuplets[ref] : 1);
              if (dur === null) return;
              if (name === "Chord") {
                if (halfTremolo(e)) { dur /= 2; tremolo = true; }
                else if (tremolo) { dur /= 2; tremolo = false; }
                addChord(e, pos, dur, voice);
              }
              pos += dur; return;
            }
            scanMeta(e, pos);
          });
        }
        kids(measure, "endSpanner").forEach(function(){});
        if (m.voltaOpen) {
          m.endings = m.voltaOpen.endings;
          // span runs until the measure holding the matching endSpanner
          var vid = m.voltaOpen.id;
          for (var j = mi; j < measures.length && j < mi + 64; j++) {
            if (j > mi && kids(measures[j], "endSpanner").some(function(x){ return x.getAttribute("id") === vid; })) break;
            M(j).endings = m.voltaOpen.endings;
            if (kid(measures[j], "endRepeat") || kids(measures[j], "endSpanner").some(function(x){ return x.getAttribute("id") === vid; })) break;
          }
          delete m.voltaOpen;
        }
        var repeatIndex = Number(val(measure, "measureRepeatCount") || 0);
        if (repeatIndex) {
          // MuseScore 4 numbers each bar of a 2- or 4-bar repeat; only one of them holds the sign
          for (var g = Math.max(0, mi - repeatIndex + 1); g <= mi - repeatIndex + 4 && g < measures.length; g++) {
            var sign = null; kids(measures[g], "voice").forEach(function(v){ sign = sign || kid(v, "MeasureRepeat") || kid(v, "RepeatMeasure"); });
            if (sign) { pendingCopy = Number(val(sign, "subtype") || 1) || 1; break; }
          }
        }
        if (pendingCopy) {
          // "repeat the previous measure(s)" signs
          var src = history[history.length - pendingCopy];
          if (src) notes = notes.concat(src.map(function(x){ return { at: x.at, dur: x.dur, pitch: x.pitch, tie: x.tie, voice: x.voice }; }));
        }
        history.push(notes); staffNotes.push(notes);
        absolute += len;
      });
      var first = staff.getAttribute("id");
      allNotes.push({ part: staffPart[first] !== undefined ? staffPart[first] : Math.min(staffIndex, parts.length - 1), measures: staffNotes });
    });

    // ottava lines shift sounding pitch
    ottavas.forEach(function(o){
      var s = allNotes[o.staff]; if (!s || !o.shift) return;
      for (var i = o.from[0]; i <= o.to[0] && i < s.measures.length; i++) s.measures[i].forEach(function(n){
        if (i === o.from[0] && n.at < o.from[1] - 0.5) return;
        if (i === o.to[0] && n.at >= o.to[1] - 0.5) return;
        n.shift = o.shift;
      });
    });
    return { info: info, staves: allNotes, parts: parts };
  }

  // Playback order: repeat barlines, numbered endings, D.C. / D.S. / Coda / Fine.
  function unroll(info){
    var order = [], i = 0, start = 0, pass = 1, done = {}, jumped = null, steps = 0;
    function repeatPending(at){
      for (var k = at; k < info.length; k++) {
        if (k > at && info[k].startRepeat) return false;
        if (info[k].endRepeat) {
          if (info[at].endings && info[at].endings.indexOf(pass + 1) < 0) return false;
          return (done[k] || 0) < info[k].endRepeat - 1;
        }
      }
      return false;
    }
    function marker(label){ for (var k = 0; k < info.length; k++) if (info[k].markers.indexOf(label) >= 0) return k; return -1; }
    while (i < info.length) {
      if (++steps > MAX_MEASURES * 4 || order.length > MAX_MEASURES) throw bad("The repeats in this score do not end.");
      var m = info[i];
      if (m.startRepeat && start !== i) { start = i; pass = 1; }
      var passed = jumped && !jumped.repeats && i <= jumped.origin; // repeats already heard are not replayed after a jump
      if (m.endings) {
        var later = false, listed = false, k;
        for (k = i + 1; k < info.length && info[k].endings; k++) { if (String(info[k].endings) !== String(m.endings)) later = true; if (info[k].endings.indexOf(pass) >= 0) listed = true; }
        for (k = i - 1; k >= 0 && info[k].endings; k--) if (info[k].endings.indexOf(pass) >= 0) listed = true;
        if (passed) { if (later) { i++; continue; } }
        else if (m.endings.indexOf(pass) < 0 && (later || listed)) { i++; continue; }
      }
      order.push(i);
      if (jumped) {
        var until = jumped.until;
        if (until !== "end" && m.markers.indexOf(until) >= 0) {
          var next = jumped.cont ? marker(jumped.cont) : -1;
          if (next < 0) break;
          jumped.until = "end"; i = next; continue;
        }
      }
      // a D.C./D.S. inside a repeat waits for the repeat's last pass
      if (m.jump && !jumped && !repeatPending(i)) {
        var to = m.jump.to === "start" ? 0 : marker(m.jump.to);
        if (to >= 0) { jumped = { until: m.jump.until, cont: m.jump.cont, repeats: m.jump.repeats, origin: i }; done = {}; pass = 1; start = to; i = to; continue; }
      }
      if (m.endRepeat && !passed) {
        done[i] = done[i] || 0;
        if (done[i] < m.endRepeat - 1) { done[i]++; pass++; i = start; continue; }
      }
      if (m.endRepeat) {
        // leaving a finished repeat: a later plain repeat returns to here
        var nxt = info[i + 1];
        if (!nxt || !nxt.endings) { start = i + 1; pass = 1; }
      }
      if (m.section) { start = i + 1; pass = 1; }
      i++;
    }
    return order;
  }

  function render(parsed){
    var info = parsed.info, order = unroll(info), tempos = [], sigs = [];
    // tempo and meter in force at the start of each written measure
    var tempoAt = [], sigAt = [], bpm = 120, sg = { n: 4, d: 4 };
    info.forEach(function(m, i){
      tempoAt[i] = bpm; sigAt[i] = sg;
      m.tempos.sort(function(a,b){ return a.at - b.at; });
      if (m.tempos.length) bpm = m.tempos[m.tempos.length - 1].bpm;
      if (m.sigs.length) { sg = m.sigs[0]; sigAt[i] = sg; }
    });
    var t = 0, lastBpm = null, lastSig = "";
    var tracks = parsed.parts.map(function(p){ return { name: p.name, program: p.program, drums: p.drums, notes: [] }; });
    var open = parsed.staves.map(function(){ return new Map(); });
    order.forEach(function(i){
      var m = info[i], head = m.tempos.length && m.tempos[0].at < 0.5 ? m.tempos[0].bpm : tempoAt[i];
      if (head !== lastBpm) { tempos.push({ tick: t, bpm: head }); lastBpm = head; }
      m.tempos.forEach(function(x){ if (x.bpm !== lastBpm) { tempos.push({ tick: t + x.at, bpm: x.bpm }); lastBpm = x.bpm; } });
      var s = sigAt[i], key = s.n + "/" + s.d;
      if (key !== lastSig) { sigs.push({ tick: t, num: s.n, den: s.d }); lastSig = key; }
      parsed.staves.forEach(function(staff, si){
        var list = staff.measures[i] || [], track = tracks[staff.part];
        list.slice().sort(function(a,b){ return a.at - b.at; }).forEach(function(n){
          var pitch = n.pitch + (n.shift || 0), on = t + n.at, off = on + n.dur, key = pitch;
          var waiting = open[si].get(key);
          var prev = null;
          if (waiting) for (var k = 0; k < waiting.length; k++) if (Math.abs(waiting[k].off - on) < 1) { prev = waiting.splice(k, 1)[0]; break; }
          if (prev) prev.off = off; else { prev = { on: on, off: off, key: pitch }; track.notes.push(prev); }
          if (n.tie) { if (!open[si].has(key)) open[si].set(key, []); open[si].get(key).push(prev); }
        });
      });
      t += m.len;
    });
    var count = 0;
    tracks.forEach(function(tr){
      tr.notes.forEach(function(n){ n.on = Math.round(n.on); n.off = Math.max(n.on + 1, Math.round(n.off)); });
      tr.notes = tr.notes.filter(function(n){ return n.on >= 0 && n.key >= 0 && n.key <= 127; });
      tr.notes.sort(function(a,b){ return a.on - b.on || a.key - b.key; });
      count += tr.notes.length;
    });
    if (!count) throw bad("This score has no playable notes.");
    return { tracks: tracks.filter(function(x){ return x.notes.length; }), tempos: tempos, sigs: sigs };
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
    var master = [];
    song.tempos.forEach(function(t){ var us = Math.max(1, Math.min(0xffffff, Math.round(60000000 / t.bpm))); master.push({ t: Math.round(t.tick), o: 0, d: meta(0x51, [us >> 16, (us >> 8) & 255, us & 255]) }); });
    song.sigs.forEach(function(s){ var p = Math.log2(s.den); if (s.num <= 255 && p === Math.floor(p)) master.push({ t: Math.round(s.tick), o: 0, d: meta(0x58, [s.num, p, 24, 8]) }); });
    if (song.tracks.length > 255) throw bad("This score has too many parts.");
    var parts = [new Uint8Array([77,84,104,100,0,0,0,6,0,1,0,song.tracks.length + 1,TPQ >> 8,TPQ & 255]), chunk(master)];
    var channel = 0;
    song.tracks.forEach(function(t){
      var ch = 9;
      if (!t.drums) { ch = channel % 15; if (ch >= 9) ch++; channel++; }
      var ev = [{ t: 0, o: 0, d: meta(0x03, enc.encode(t.name)) }, { t: 0, o: 0, d: [0xc0 | ch, t.program] }];
      // one note-off per pitch: a unison between two voices must not be cut short
      var busy = {};
      t.notes.forEach(function(n){
        var b = busy[n.key];
        if (b && n.on < b.off) { if (n.on === b.on) { b.off = Math.max(b.off, n.off); return; } b.off = n.on; }
        busy[n.key] = n;
        n.sound = true;
      });
      t.notes.forEach(function(n){
        if (!n.sound) return;
        ev.push({ t: n.on, o: 2, d: [0x90 | ch, n.key, 80] });
        ev.push({ t: n.off, o: 1, d: [0x80 | ch, n.key, 0] });
      });
      parts.push(chunk(ev));
    });
    return new Blob(parts, { type: "audio/midi" });
  }

  function csv(song){
    function secs(tick){
      var s = 0, last = 0, bpm = song.tempos[0].bpm;
      for (var i = 0; i < song.tempos.length && song.tempos[i].tick <= tick; i++) { s += (song.tempos[i].tick - last) * 60 / (bpm * TPQ); last = song.tempos[i].tick; bpm = song.tempos[i].bpm; }
      return (s + (tick - last) * 60 / (bpm * TPQ)).toFixed(3);
    }
    function q(v){ v = String(v); if (/^[=+\-@\t\r]/.test(v)) v = "'" + v; return '"' + v.replace(/"/g, '""') + '"'; }
    var rows = ["part,start_seconds,end_seconds,start_beat,length_beats,midi_note"];
    song.tracks.forEach(function(t){ t.notes.forEach(function(n){ rows.push([q(t.name), secs(n.on), secs(n.off), +(n.on / TPQ).toFixed(4), +((n.off - n.on) / TPQ).toFixed(4), n.key].join(",")); }); });
    return new Blob(["\ufeff" + rows.join("\r\n") + "\r\n"], { type: "text/csv" });
  }

  window.ConvertMuseScore = async function(file, ext, target){
    if (file.size > 32 * 1024 * 1024) throw bad("MuseScore files are limited to 32 MB.");
    var text;
    if (ext === "mscz") {
      var zip;
      try { zip = await window.JSZip.loadAsync(await file.arrayBuffer()); }
      catch (e) { throw bad("This .mscz file is damaged or is not a MuseScore archive."); }
      var names = Object.keys(zip.files).filter(function(n){ return /\.mscx$/i.test(n) && !/^Excerpts\//i.test(n); });
      names.sort(function(a,b){ return a.split("/").length - b.split("/").length; });
      if (!names.length) throw bad("No score was found inside this .mscz file.");
      var entry = zip.files[names[0]];
      if (entry._data && entry._data.uncompressedSize > 96 * 1024 * 1024) throw bad("This score is too large.");
      text = await entry.async("string");
    } else text = await file.text();
    var doc = new DOMParser().parseFromString(text.replace(/^\uFEFF/, ""), "application/xml");
    if (doc.getElementsByTagName("parsererror").length) throw bad("This score's XML is damaged.");
    var song = render(parseScore(doc));
    return target === "csv" ? csv(song) : midi(song);
  };
})();
