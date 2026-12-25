// LMMS projects (.mmp, and compressed .mmpz) to MIDI or CSV. Song clips and Beat/Bassline patterns are
// followed; muted tracks and clips are left out. Samples, synth sounds, effects and automation are not converted.
(function(){
  var BAR44 = 192, TPQ = 48, MAX_NOTES = 300000, MAX_XML = 96 * 1024 * 1024;
  function bad(m){ return new Error(m); }
  function kids(el, names){ var out = []; if (el) for (var c = el.firstElementChild; c; c = c.nextElementSibling) if (!names || names.indexOf(c.nodeName) >= 0) out.push(c); return out; }
  function kid(el, name){ return kids(el, [name])[0] || null; }
  function attr(el, name, dflt){ var v = el && el.getAttribute(name); if (v === null || v === undefined || v === "") return dflt; var n = Number(v); return isFinite(n) ? n : dflt; }
  async function unpack(bytes){
    if (bytes.length < 6) throw bad("This .mmpz file is truncated.");
    var size = ((bytes[0] << 24) | (bytes[1] << 16) | (bytes[2] << 8) | bytes[3]) >>> 0;
    if (size > MAX_XML) throw bad("This .mmpz file is damaged or the project is too large.");
    try {
      var reader = new Blob([bytes.subarray(4)]).stream().pipeThrough(new DecompressionStream("deflate")).getReader(), parts = [], total = 0;
      for (;;) { var r = await reader.read(); if (r.done) break; total += r.value.length; if (total > MAX_XML) throw bad("large"); parts.push(r.value); }
      return await new Blob(parts).text();
    } catch (e) { throw bad("This .mmpz file is damaged or is not a compressed LMMS project."); }
  }
  var INST_CLIPS = ["pattern", "midiclip"], BB_CLIPS = ["bbtco", "patternclip"], BB_TRACK = ["bbtrack", "patterntrack"];
  function on(el){ return el.getAttribute("muted") !== "1"; }

  function parse(doc){
    var root = doc.documentElement;
    if (root.nodeName !== "lmms-project" && root.nodeName !== "multimedia-project") throw bad("This is not an LMMS project.");
    var head = kid(root, "head"), song = kid(root, "song");
    if (!song) throw bad("This LMMS file has no song (instrument presets are not supported).");
    var bpm = attr(head, "bpm", attr(kid(head, "bpm"), "value", 140));
    var num = attr(head, "timesig_numerator", 4), den = attr(head, "timesig_denominator", 4);
    var bar = BAR44 * num / den; if (!(bar >= 1)) bar = BAR44;
    var masterPitch = attr(head, "masterpitch", attr(kid(head, "masterpitch"), "value", 0));
    var top = kids(kid(song, "trackcontainer"), ["track"]);
    var bbTracks = top.filter(function(t){ return t.getAttribute("type") === "1"; });
    var tracks = [], count = 0;

    function makeTrack(el){
      var it = kid(el, "instrumenttrack");
      var sf = it && it.getElementsByTagName("sf2player")[0];
      var base = 69 - attr(it, "basenote", 57);
      if (attr(it, "usemasterpitch", 1)) base += masterPitch;
      return { name: el.getAttribute("name") || "Track " + (tracks.length + 1), shift: base, volume: attr(it, "vol", attr(kid(it, "vol"), "value", 100)) / 100,
        drums: !!sf && attr(sf, "bank", 0) === 128, program: sf ? Math.max(0, Math.min(127, attr(sf, "patch", 0))) : 0, notes: [] };
    }
    function push(track, note, at, dur){
      if (++count > MAX_NOTES) throw bad("This project has too many notes.");
      var key = Math.round(note.key + track.shift), vel = Math.round(note.vol * track.volume * 127 / 200);
      if (key < 0 || key > 127 || vel <= 0 || dur <= 0) return;
      track.notes.push({ on: Math.round(at), off: Math.round(at + dur), key: key, vel: Math.min(127, vel) });
    }
    // notes of one clip; step (drum-grid) notes have a negative length and last one step
    function clipNotes(clip){
      var list = kids(clip, ["note"]).map(function(n){ return { key: attr(n, "key", 0), pos: Math.max(0, attr(n, "pos", 0)), len: attr(n, "len", 0), vol: attr(n, "vol", 100) }; })
        .filter(function(n){ return n.len !== 0; });
      list.forEach(function(n){ if (n.len < 0) n.len = 12; });
      return list;
    }

    // ordinary song tracks
    top.forEach(function(el){
      if (el.getAttribute("type") !== "0" || !on(el)) return;
      var track = makeTrack(el);
      kids(el, INST_CLIPS).filter(on).forEach(function(clip){
        var start = Math.max(0, attr(clip, "pos", 0));
        clipNotes(clip).forEach(function(n){ push(track, n, start + n.pos, n.len); });
      });
      tracks.push(track);
    });

    // Beat/Bassline patterns: the first such track stores the instruments, each one places a pattern in the song
    var container = null;
    bbTracks.forEach(function(t){ container = container || kid(kid(t, BB_TRACK[0]) || kid(t, BB_TRACK[1]), "trackcontainer"); });
    if (container && bbTracks.length) {
      var members = kids(container, ["track"]).filter(function(t){ return t.getAttribute("type") === "0"; });
      var clipsOf = members.map(function(t){
        var clips = kids(t, INST_CLIPS).slice().sort(function(a,b){ return attr(a, "pos", 0) - attr(b, "pos", 0); });
        return clips;
      });
      var period = bbTracks.map(function(_, index){
        var longest = bar;
        clipsOf.forEach(function(clips){
          var c = clips[index]; if (!c) return;
          clipNotes(c).forEach(function(n){ longest = Math.max(longest, n.pos + n.len); });
          longest = Math.max(longest, attr(c, "steps", 0) * 12);
        });
        return Math.ceil(longest / bar) * bar;
      });
      members.forEach(function(el, mi){
        if (!on(el)) return;
        var track = makeTrack(el);
        bbTracks.forEach(function(bb, index){
          var clip = clipsOf[mi][index];
          if (!on(bb) || !clip || !on(clip)) return;
          var notes = clipNotes(clip), len = period[index];
          if (!notes.length) return;
          kids(bb, BB_CLIPS).filter(on).forEach(function(place){
            var start = Math.max(0, attr(place, "pos", 0)), end = start + attr(place, "len", 0);
            for (var loop = start; loop < end; loop += len) notes.forEach(function(n){
              var at = loop + n.pos; if (at < end) push(track, n, at, Math.min(n.len, end - at));
            });
          });
        });
        tracks.push(track);
      });
    }
    tracks = tracks.filter(function(t){ return t.notes.length; });
    if (!tracks.length) throw bad("No notes were found in this project's song.");
    tracks.forEach(function(t){ t.notes.sort(function(a,b){ return a.on - b.on || a.key - b.key; }); });
    return { tracks: tracks, bpm: bpm >= 4 && bpm <= 999 ? bpm : 140, num: num, den: den };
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
    if (song.tracks.length > 255) throw bad("This project has too many tracks.");
    var us = Math.round(60000000 / song.bpm), p = Math.log2(song.den);
    var master = [{ t: 0, o: 0, d: meta(0x51, [us >> 16, (us >> 8) & 255, us & 255]) }];
    if (p === Math.floor(p) && song.num > 0 && song.num <= 255) master.push({ t: 0, o: 0, d: meta(0x58, [song.num, p, 24, 8]) });
    var parts = [new Uint8Array([77,84,104,100,0,0,0,6,0,1,0,song.tracks.length + 1,0,TPQ]), chunk(master)];
    var channel = 0;
    song.tracks.forEach(function(t){
      var ch = 9;
      if (!t.drums) { ch = channel % 15; if (ch >= 9) ch++; channel++; }
      var ev = [{ t: 0, o: 0, d: meta(0x03, enc.encode(t.name)) }, { t: 0, o: 0, d: [0xc0 | ch, t.program] }];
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
    function secs(t){ return (t * 60 / (song.bpm * TPQ)).toFixed(3); }
    var rows = ["track,start_seconds,end_seconds,start_beat,length_beats,midi_note,velocity"];
    song.tracks.forEach(function(t){ t.notes.forEach(function(n){ rows.push([q(t.name), secs(n.on), secs(n.off), +(n.on / TPQ).toFixed(4), +((n.off - n.on) / TPQ).toFixed(4), n.key, n.vel].join(",")); }); });
    return new Blob(["\ufeff" + rows.join("\r\n") + "\r\n"], { type: "text/csv" });
  }

  window.ConvertLmms = async function(file, ext, target){
    if (file.size > 32 * 1024 * 1024) throw bad("LMMS projects are limited to 32 MB.");
    var text = ext === "mmpz" ? await unpack(new Uint8Array(await file.arrayBuffer())) : await file.text();
    // old projects carry a bare DOCTYPE line, which the XML parser accepts
    var doc = new DOMParser().parseFromString(text.replace(/^\uFEFF/, ""), "application/xml");
    if (doc.getElementsByTagName("parsererror").length) throw bad("This project's XML is damaged.");
    var song = parse(doc);
    return target === "csv" ? csv(song) : midi(song);
  };
})();
