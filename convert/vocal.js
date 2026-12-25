// Singing-synth projects (UTAU, OpenUtau, Synthesizer V, VOCALOID, CeVIO) to MIDI (with lyrics) or CSV.
// Reads notes, lyrics, tempo and time signatures. Pitch curves, voices and audio are not converted.
(function(){
  var TPQ = 480, MAX_NOTES = 200000;
  function bad(msg){ return new Error(msg); }
  function num(v, what){ var n = Number(v); if (v === null || v === undefined || v === "" || !isFinite(n)) throw bad("This project has an unreadable " + what + " value."); return n; }
  function decodeText(bytes){
    if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder("utf-16le").decode(bytes);
    try { return new TextDecoder("utf-8", { fatal: true }).decode(bytes); }
    catch (e) { return new TextDecoder("shift_jis").decode(bytes); }
  }
  // time signatures given by bar index -> ticks
  function sigsFromBars(list){
    list.sort(function(a,b){ return a.bar - b.bar; });
    if (!list.length || list[0].bar > 0) list.unshift({ bar: 0, num: 4, den: 4 });
    var tick = 0;
    return list.map(function(s, i){
      if (i) { var p = list[i-1]; tick += (s.bar - p.bar) * p.num * TPQ * 4 / p.den; }
      return { tick: tick, num: s.num, den: s.den };
    });
  }
  function barsToTick(list, bars){
    var sigs = list.slice().sort(function(a,b){ return a.bar - b.bar; }), tick = 0;
    for (var bar = 0; bar < bars; bar++) {
      var cur = { num: 4, den: 4 };
      for (var i = 0; i < sigs.length; i++) if (sigs[i].bar <= bar) cur = sigs[i];
      tick += cur.num * TPQ * 4 / cur.den;
    }
    return tick;
  }

  function parseUst(bytes){
    var head = new TextDecoder("latin1").decode(bytes.subarray(0, 400));
    var m = /^Charset=([\w-]+)/mi.exec(head), text = null;
    if (m) { try { text = new TextDecoder(m[1].toLowerCase()).decode(bytes); } catch (e) {} }
    if (text === null) text = decodeText(bytes);
    if (text.indexOf("[#SETTING]") < 0 && text.indexOf("[#0000]") < 0) throw bad("This is not an UTAU .ust sequence.");
    var section = null, tick = 0, note = null, tempos = [], notes = [], name = "UTAU";
    function flush(){
      if (!note) return;
      if (note.length === undefined) throw bad("A note in this .ust file has no length.");
      var len = num(note.length, "note length");
      if (note.tempo !== undefined) tempos.push({ tick: tick, bpm: num(note.tempo, "tempo") });
      var lyric = note.lyric === undefined ? "" : note.lyric;
      if (lyric !== "R" && lyric !== "r" && lyric !== "" && len > 0) notes.push({ on: tick, off: tick + len, key: num(note.key, "note number"), lyric: lyric });
      tick += len; note = null;
    }
    text.split(/\r\n|\r|\n/).forEach(function(line){
      var s = /^\[#(.+)\]\s*$/.exec(line);
      if (s) { flush(); section = s[1]; if (/^(\d+|INSERT)$/.test(section)) note = {}; return; }
      var at = line.indexOf("="); if (at < 0) return;
      var k = line.slice(0, at), v = line.slice(at + 1);
      if (section === "SETTING") {
        if (k === "Tempo") tempos.push({ tick: 0, bpm: num(v.replace(",", "."), "tempo") });
        if (k === "ProjectName" && v) name = v;
      } else if (note) {
        if (k === "Length") note.length = v;
        if (k === "Lyric") note.lyric = v;
        if (k === "NoteNum") note.key = v;
        if (k === "Tempo") note.tempo = v.replace(",", ".");
      }
    });
    flush();
    return { tracks: [{ name: name, notes: notes }], tempos: tempos, sigs: [] };
  }

  function parseUstx(bytes){
    var d = window.jsyaml.load(decodeText(bytes).replace(/^\uFEFF/, ""));
    if (!d || !Array.isArray(d.voice_parts)) throw bad("This is not an OpenUtau .ustx project.");
    var scale = TPQ / num(d.resolution || 480, "resolution");
    var tracks = (d.tracks || []).map(function(t, i){ return { name: (t && t.track_name) || "Track " + (i + 1), notes: [] }; });
    d.voice_parts.forEach(function(p){
      var no = p.track_no || 0;
      while (tracks.length <= no) { if (tracks.length > 256) throw bad("Too many tracks."); tracks.push({ name: "Track " + (tracks.length + 1), notes: [] }); }
      (p.notes || []).forEach(function(n){
        if (n.lyric === "R") return;
        var on = (num(p.position || 0, "part position") + num(n.position, "note position")) * scale;
        tracks[no].notes.push({ on: on, off: on + num(n.duration, "note length") * scale, key: num(n.tone, "note number"), lyric: String(n.lyric === undefined || n.lyric === null ? "" : n.lyric) });
      });
    });
    var tempos = (d.tempos || []).map(function(t){ return { tick: num(t.position || 0, "tempo position") * scale, bpm: num(t.bpm, "tempo") }; });
    if (!tempos.length && d.bpm) tempos = [{ tick: 0, bpm: num(d.bpm, "tempo") }];
    var bars = (d.time_signatures || []).map(function(s){ return { bar: s.bar_position || 0, num: s.beat_per_bar, den: s.beat_unit }; });
    if (!bars.length && d.beat_per_bar) bars = [{ bar: 0, num: d.beat_per_bar, den: d.beat_unit || 4 }];
    return { tracks: tracks, tempos: tempos, sigs: sigsFromBars(bars) };
  }

  var BLICK = 705600000 / TPQ; // Synthesizer V time unit
  function parseSvp(bytes){
    var chunks = decodeText(bytes).replace(/^\uFEFF/, "").split("\u0000").filter(function(s){ return s.trim(); });
    var projects = chunks.map(function(s){ return JSON.parse(s); });
    projects.sort(function(a,b){ return (b.version || 0) - (a.version || 0); });
    var d = projects[0];
    if (!d || !d.time || !Array.isArray(d.tracks)) throw bad("This is not a Synthesizer V .svp project.");
    var library = {}; (d.library || []).forEach(function(g){ library[g.uuid] = g; });
    var tracks = d.tracks.slice().sort(function(a,b){ return (a.dispOrder || 0) - (b.dispOrder || 0); }).map(function(t, i){
      var notes = [], count = 0;
      function add(group, ref){
        if (!group || !ref || ref.isInstrumental) return;
        var offset = ref.blickOffset || 0, shift = ref.pitchOffset || 0;
        (group.notes || []).forEach(function(n){
          if (++count > MAX_NOTES) throw bad("This project has too many notes.");
          var start = num(n.onset, "note position") + offset;
          if (start < 0) return;
          notes.push({ on: start / BLICK, off: (start + num(n.duration, "note length")) / BLICK, key: num(n.pitch, "pitch") + shift, lyric: String(n.lyrics || "") });
        });
      }
      add(t.mainGroup, t.mainRef);
      (t.groups || []).forEach(function(ref){ add(library[ref.groupID], ref); });
      return { name: t.name || "Track " + (i + 1), notes: notes };
    });
    return {
      tracks: tracks,
      tempos: (d.time.tempo || []).map(function(t){ return { tick: num(t.position, "tempo position") / BLICK, bpm: num(t.bpm, "tempo") }; }),
      sigs: sigsFromBars((d.time.meter || []).map(function(s){ return { bar: s.index, num: s.numerator, den: s.denominator }; }))
    };
  }

  function parseS5p(bytes){
    var d = JSON.parse(decodeText(bytes).replace(/^\uFEFF/, "").replace(/\u0000+$/, ""));
    if (!d || !Array.isArray(d.tracks) || !Array.isArray(d.tempo)) throw bad("This is not a Synthesizer V R1 .s5p project.");
    var tracks = d.tracks.slice().sort(function(a,b){ return (a.displayOrder || 0) - (b.displayOrder || 0); }).map(function(t, i){
      return { name: t.name || "Track " + (i + 1), notes: (t.notes || []).map(function(n){
        var on = num(n.onset, "note position") / BLICK;
        return { on: on, off: on + num(n.duration, "note length") / BLICK, key: num(n.pitch, "pitch"), lyric: String(n.lyric || "") };
      }) };
    });
    return {
      tracks: tracks,
      tempos: d.tempo.map(function(t){ return { tick: num(t.position, "tempo position") / BLICK, bpm: num(t.beatPerMinute, "tempo") }; }),
      sigs: sigsFromBars((d.meter || []).map(function(s){ return { bar: s.measure, num: s.beatPerMeasure, den: s.beatGranularity }; }))
    };
  }

  function xml(text){
    var doc = new DOMParser().parseFromString(text, "application/xml");
    if (doc.getElementsByTagName("parsererror").length) throw bad("This project's XML is damaged.");
    return doc.documentElement;
  }
  function kids(el, name){ return el ? Array.prototype.filter.call(el.children, function(c){ return c.localName === name; }) : []; }
  function kid(el, name){ return kids(el, name)[0] || null; }
  function val(el, name){ var c = kid(el, name); return c ? c.textContent : null; }

  function parseVsqx(bytes){
    var root = xml(decodeText(bytes));
    var v4 = root.localName === "vsq4";
    if (!v4 && root.localName !== "vsq3") throw bad("This is not a VOCALOID .vsqx project.");
    var T = v4 ? { m:"m", nu:"nu", de:"de", t:"t", bpm:"v", name:"name", part:"vsPart", dur:"dur", n:"n", y:"y" }
               : { m:"posMes", nu:"nume", de:"denomi", t:"posTick", bpm:"bpm", name:"trackName", part:"musicalPart", dur:"durTick", n:"noteNum", y:"lyric" };
    var master = kid(root, "masterTrack");
    var pre = num(val(master, "preMeasure"), "pre-measure");
    if (pre < 0 || pre > 64) throw bad("This project has an unreadable pre-measure value.");
    var bars = kids(master, "timeSig").map(function(s){ return { bar: num(val(s, T.m), "bar"), num: num(val(s, T.nu), "time signature"), den: num(val(s, T.de), "time signature") }; });
    var prefix = barsToTick(bars, pre);
    var shifted = bars.map(function(s){ return { bar: s.bar - pre, num: s.num, den: s.den }; }).sort(function(a,b){ return a.bar - b.bar; });
    while (shifted.length > 1 && shifted[1].bar <= 0) shifted.shift();
    if (shifted.length) shifted[0].bar = 0;
    var tempos = kids(master, "tempo").map(function(t){ return { tick: num(val(t, T.t), "tempo position") - prefix, bpm: num(val(t, T.bpm), "tempo") / 100 }; });
    var tracks = kids(root, "vsTrack").map(function(tr, i){
      var notes = [];
      kids(tr, T.part).forEach(function(part){
        var start = num(val(part, T.t), "part position") - prefix;
        kids(part, "note").forEach(function(n){
          var on = start + num(val(n, T.t), "note position");
          notes.push({ on: on, off: on + num(val(n, T.dur), "note length"), key: num(val(n, T.n), "note number"), lyric: val(n, T.y) || "" });
        });
      });
      return { name: val(tr, T.name) || "Track " + (i + 1), notes: notes };
    });
    return { tracks: tracks, tempos: tempos, sigs: sigsFromBars(shifted) };
  }

  function parseCcs(bytes){
    var root = xml(decodeText(bytes));
    var scene = kid(kid(root, "Sequence"), "Scene");
    if (root.localName !== "Scenario" || !scene) throw bad("This is not a CeVIO .ccs project.");
    var names = {};
    kids(kid(scene, "Groups"), "Group").forEach(function(g){ names[g.getAttribute("Id")] = g.getAttribute("Name"); });
    var units = kids(kid(scene, "Units"), "Unit").filter(function(u){ return u.getAttribute("Category") === "SingerSong"; });
    if (!units.length) throw bad("This CeVIO project has no song tracks (talk-only projects are not supported).");
    var tempos = null, sigs = null;
    var tracks = units.map(function(u, i){
      var song = kid(u, "Song");
      // Clock runs at 960 per quarter and includes one lead-in measure.
      var tick = 0, bar = 0, cur = { num: 4, den: 4 }, bars = [];
      kids(kid(song, "Beat"), "Time").forEach(function(t){
        var at = num(t.getAttribute("Clock"), "time signature") / 2;
        bar += Math.round((at - tick) / (cur.num * TPQ * 4 / cur.den)); tick = at;
        cur = { num: num(t.getAttribute("Beats"), "time signature"), den: num(t.getAttribute("BeatType"), "time signature") };
        bars.push({ bar: bar, num: cur.num, den: cur.den });
      });
      var prefix = barsToTick(bars, 1);
      var own = kids(kid(song, "Tempo"), "Sound").map(function(s){ return { tick: num(s.getAttribute("Clock"), "tempo position") / 2 - prefix, bpm: num(s.getAttribute("Tempo"), "tempo") }; });
      if (!tempos && own.length) tempos = own;
      if (!sigs && bars.length) {
        var sh = bars.map(function(s){ return { bar: s.bar - 1, num: s.num, den: s.den }; });
        while (sh.length > 1 && sh[1].bar <= 0) sh.shift();
        sh[0].bar = 0; sigs = sigsFromBars(sh);
      }
      var notes = kids(kid(song, "Score"), "Note").map(function(n){
        var on = num(n.getAttribute("Clock"), "note position") / 2 - prefix;
        return { on: on, off: on + num(n.getAttribute("Duration"), "note length") / 2,
          key: num(n.getAttribute("PitchStep"), "pitch") + (num(n.getAttribute("PitchOctave"), "pitch") + 1) * 12,
          lyric: n.getAttribute("Lyric") || "" };
      });
      return { name: names[u.getAttribute("Group")] || "Track " + (i + 1), notes: notes };
    });
    return { tracks: tracks, tempos: tempos || [], sigs: sigs || [] };
  }

  async function parseVpr(bytes){
    var zip = await window.JSZip.loadAsync(bytes);
    var name = Object.keys(zip.files).filter(function(n){ return /^Project[\/\\]sequence\.json$/i.test(n); })[0];
    if (!name) throw bad("This is not a VOCALOID .vpr project (no sequence data inside).");
    var entry = zip.files[name];
    if (entry._data && entry._data.uncompressedSize > 64 * 1024 * 1024) throw bad("This project's sequence data is too large.");
    var d = JSON.parse((await entry.async("string")).replace(/^\uFEFF/, "").replace(/\u0000+$/, ""));
    var master = d.masterTrack || {};
    var tracks = (d.tracks || []).map(function(t, i){
      var notes = [];
      (t.parts || []).forEach(function(p){
        (p.notes || []).forEach(function(n){
          var on = num(p.pos, "part position") + num(n.pos, "note position");
          notes.push({ on: on, off: on + num(n.duration, "note length"), key: num(n.number, "note number"), lyric: String(n.lyric || "") });
        });
      });
      return { name: t.name || "Track " + (i + 1), notes: notes };
    });
    return {
      tracks: tracks,
      tempos: ((master.tempo || {}).events || []).map(function(t){ return { tick: num(t.pos, "tempo position"), bpm: num(t.value, "tempo") / 100 }; }),
      sigs: sigsFromBars(((master.timeSig || {}).events || []).map(function(s){ return { bar: s.bar, num: s.numer, den: s.denom }; }))
    };
  }

  // VOCALOID2 .vsq: a MIDI file whose text events hold an INI-style score per track.
  function parseVsq(b){
    var pos = 0;
    function u32(){ var v = ((b[pos] << 24) | (b[pos+1] << 16) | (b[pos+2] << 8) | b[pos+3]) >>> 0; pos += 4; return v; }
    function tag(){ return String.fromCharCode(b[pos], b[pos+1], b[pos+2], b[pos+3]); }
    function vlq(){ var v = 0, c, k = 0; do { if (pos >= b.length || ++k > 4) throw bad("This .vsq file is truncated."); c = b[pos++]; v = v * 128 + (c & 127); } while (c & 128); return v; }
    if (tag() !== "MThd") throw bad("This is not a VOCALOID2 .vsq file.");
    pos += 4; u32(); pos += 0;
    var division = (b[12] << 8) | b[13];
    if (!division || (division & 0x8000)) throw bad("This .vsq file uses an unsupported timing mode.");
    pos = 8 + (((b[4] << 24) | (b[5] << 16) | (b[6] << 8) | b[7]) >>> 0);
    var tempos = [], rawSigs = [], texts = [];
    while (pos + 8 <= b.length) {
      var id = tag(); pos += 4; var len = u32(), end = pos + len;
      if (end > b.length) throw bad("This .vsq file is truncated.");
      if (id !== "MTrk") { pos = end; continue; }
      var tick = 0, status = 0, chunks = [];
      while (pos < end) {
        tick += vlq();
        var c = b[pos];
        if (c & 128) { pos++; if (c < 0xf0) status = c; } else c = status;
        if (c === 0xff) {
          var type = b[pos++], n = vlq(), data = b.subarray(pos, pos + n); pos += n;
          if (type === 0x51 && n === 3) tempos.push({ raw: tick, bpm: 60000000 / ((data[0] << 16) | (data[1] << 8) | data[2]) });
          else if (type === 0x58 && n >= 2) rawSigs.push({ raw: tick, num: data[0], den: Math.pow(2, data[1]) });
          else if (type === 0x01 && data[0] === 68 && data[1] === 77 && data[2] === 58) {
            var k = 3; while (k < data.length && data[k] !== 58) k++;
            chunks.push(data.subarray(k + 1));
          }
        } else if (c === 0xf0 || c === 0xf7) { var sl = vlq(); pos += sl; }
        else { var hi = c >> 4; if (hi < 8) throw bad("This .vsq file is damaged."); pos += (hi === 12 || hi === 13) ? 1 : 2; }
      }
      pos = end;
      if (chunks.length) {
        var size = chunks.reduce(function(s, x){ return s + x.length; }, 0), all = new Uint8Array(size), at = 0;
        chunks.forEach(function(x){ all.set(x, at); at += x.length; });
        texts.push(new TextDecoder("shift_jis").decode(all));
      }
    }
    if (!texts.length) throw bad("This MIDI file carries no VOCALOID score.");
    var sc = TPQ / division;
    var m = /^PreMeasure=(\d+)/m.exec(texts[0]), pre = m ? Math.min(64, Number(m[1])) : 0;
    var bar = 0, last = 0, cur = { num: 4, den: 4 }, bars = [];
    rawSigs.forEach(function(s){
      bar += Math.round((s.raw - last) * sc / (cur.num * TPQ * 4 / cur.den)); last = s.raw; cur = s;
      bars.push({ bar: bar, num: s.num, den: s.den });
    });
    var prefix = barsToTick(bars, pre);
    var shifted = bars.map(function(s){ return { bar: s.bar - pre, num: s.num, den: s.den }; });
    while (shifted.length > 1 && shifted[1].bar <= 0) shifted.shift();
    if (shifted.length) shifted[0].bar = 0;
    var tracks = texts.map(function(text, i){
      var sections = Object.create(null), current = null;
      text.split(/\r\n|\r|\n/).forEach(function(line){
        var s = /^\[(.*)\]$/.exec(line);
        if (s) { current = sections[s[1]] = Object.create(null); return; }
        var eq = line.indexOf("=");
        if (current && eq >= 0) current[line.slice(0, eq)] = line.slice(eq + 1);
      });
      var events = sections.EventList || {}, notes = [];
      Object.keys(events).forEach(function(at){
        events[at].split(",").forEach(function(ref){
          var s = sections[ref];
          if (!s || s.Type !== "Anote") return;
          var on = num(at, "note position") * sc - prefix;
          var handle = s.LyricHandle && sections[s.LyricHandle];
          var l0 = handle && handle.L0 ? /^"((?:[^"]|"")*)"/.exec(handle.L0) : null;
          notes.push({ on: on, off: on + num(s.Length, "note length") * sc, key: num(s["Note#"], "note number"), lyric: l0 ? l0[1].replace(/""/g, '"') : "" });
        });
      });
      return { name: (sections.Common && sections.Common.Name) || "Track " + (i + 1), notes: notes };
    });
    return { tracks: tracks, tempos: tempos.map(function(t){ return { tick: t.raw * sc - prefix, bpm: t.bpm }; }), sigs: sigsFromBars(shifted) };
  }

  // Clamp lead-in events to 0, keep one event per tick, validate ranges.
  function tidy(song){
    var total = 0;
    song.tracks.forEach(function(t){
      t.notes.forEach(function(n){
        n.on = Math.round(n.on); n.off = Math.round(n.off); n.key = Math.round(n.key);
        if (n.key < 0 || n.key > 127 || n.on < 0 || n.off <= n.on || n.off > 0x0fffffff) throw bad("This project has a note outside the MIDI range (pitch 0-127, positive length).");
      });
      t.notes.sort(function(a,b){ return a.on - b.on || a.key - b.key; });
      total += t.notes.length;
    });
    if (!total) throw bad("No sung notes were found in this project.");
    if (total > MAX_NOTES) throw bad("This project has too many notes.");
    function dedupe(list){
      list.forEach(function(e){ e.tick = Math.max(0, Math.round(e.tick)); });
      list.sort(function(a,b){ return a.tick - b.tick; });
      return list.filter(function(e, i){ return i === list.length - 1 || list[i+1].tick !== e.tick; });
    }
    song.tempos = dedupe(song.tempos);
    song.tempos.forEach(function(t){ if (!(t.bpm >= 3.6 && t.bpm <= 1000)) throw bad("This project has a tempo MIDI cannot store."); });
    if (!song.tempos.length || song.tempos[0].tick > 0) song.tempos.unshift({ tick: 0, bpm: song.tempos.length ? song.tempos[0].bpm : 120 });
    song.sigs = dedupe(song.sigs);
    song.sigs.forEach(function(s){ if (!(s.num >= 1 && s.num <= 255 && [1,2,4,8,16,32,64].indexOf(s.den) >= 0)) throw bad("This project has a time signature MIDI cannot store."); });
    return song;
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
      return new Uint8Array(head.concat(body));
    }
    var used = song.tracks.filter(function(t){ return t.notes.length; });
    var master = [];
    song.tempos.forEach(function(t){ var us = Math.round(60000000 / t.bpm); master.push({ t: t.tick, o: 0, d: meta(0x51, [us >> 16, (us >> 8) & 255, us & 255]) }); });
    song.sigs.forEach(function(s){ master.push({ t: s.tick, o: 0, d: meta(0x58, [s.num, Math.log2(s.den), 24, 8]) }); });
    var parts = [new Uint8Array([77,84,104,100,0,0,0,6,0,1,0,used.length + 1,TPQ >> 8,TPQ & 255]), chunk(master)];
    if (used.length > 255) throw bad("Too many tracks.");
    used.forEach(function(t, i){
      var ch = i % 15; if (ch >= 9) ch++;
      var ev = [{ t: 0, o: 0, d: meta(0x03, enc.encode(t.name)) }];
      t.notes.forEach(function(n){
        if (n.lyric) ev.push({ t: n.on, o: 2, d: meta(0x05, enc.encode(n.lyric)) });
        ev.push({ t: n.on, o: 3, d: [0x90 | ch, n.key, 96] });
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
    // quote every text cell and neutralise spreadsheet formulas
    function q(v){ v = String(v); if (/^[=+\-@\t\r]/.test(v)) v = "'" + v; return '"' + v.replace(/"/g, '""') + '"'; }
    var rows = ["track,start_seconds,end_seconds,start_tick,length_ticks,midi_note,lyric"];
    song.tracks.forEach(function(t){ t.notes.forEach(function(n){ rows.push([q(t.name), secs(n.on), secs(n.off), n.on, n.off - n.on, n.key, q(n.lyric)].join(",")); }); });
    return new Blob(["\ufeff" + rows.join("\r\n") + "\r\n"], { type: "text/csv" });
  }

  var PARSERS = { ust: parseUst, ustx: parseUstx, svp: parseSvp, s5p: parseS5p, vsqx: parseVsqx, ccs: parseCcs, vpr: parseVpr, vsq: parseVsq };
  window.ConvertVocal = async function(file, ext, target){
    if (file.size > 32 * 1024 * 1024) throw bad("Vocal synth projects are limited to 32 MB.");
    var bytes = new Uint8Array(await file.arrayBuffer()), song;
    try { song = await PARSERS[ext](bytes); }
    catch (e) { if (e instanceof SyntaxError || e instanceof TypeError || (e && e.name === "YAMLException")) throw bad("This ." + ext + " project could not be read. It may be damaged or a different format."); throw e; }
    tidy(song);
    return target === "mid" ? midi(song) : csv(song);
  };
})();
