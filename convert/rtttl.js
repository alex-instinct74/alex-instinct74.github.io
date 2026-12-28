// RTTTL ringtones (Nokia ring tone text, also used for drone ESC startup tunes) to MIDI.
(function () {
  var SEMI = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11, h: 11 };
  var bad = function (what) { throw new Error("This RTTTL ringtone has " + what + "."); };
  var vlq = function (n) { var b = [n & 127]; while ((n >>= 7)) b.unshift((n & 127) | 128); return b; };
  var midiFile = function (events) {
    var n = events.length;
    return new Blob([new Uint8Array([77, 84, 104, 100, 0, 0, 0, 6, 0, 0, 0, 1, 1, 224, 77, 84, 114, 107, (n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255].concat(events))], { type: "audio/midi" });
  };
  // iMelody (.imy) phone ringtones, IrDA iMelody 1.2
  window.ConvertImelody = function (text) {
    var src = text.replace(/^\uFEFF/, "");
    if (!/^\s*BEGIN:IMELODY/i.test(src)) throw new Error("This isn't an iMelody ringtone.");
    var field = function (name, fallback) { var m = new RegExp("^" + name + ":[ \\t]*(.*)$", "im").exec(src); return m ? m[1].trim() : fallback; };
    var mel = /^MELODY:([\s\S]*?)^END:IMELODY/im.exec(src);
    if (!mel) throw new Error("This iMelody file has no complete melody.");
    var beat = parseInt(field("BEAT", "120"), 10), style = field("STYLE", "S0").toUpperCase();
    if (!(beat >= 25 && beat <= 900)) throw new Error("This iMelody file has an out-of-range tempo.");
    var gate = style === "S1" ? 1 : style === "S2" ? 0.5 : 20 / 21;
    var body = mel[1].replace(/\s+/g, "").toLowerCase();
    var played = 0, expanded = body.replace(/\(([^()]*)@(\d+)(?:v[+-])?\)/g, function (m, block, times) {
      var count = Math.min(+times, 15) + 1;
      played += block.length * count;
      if (played > 200000) throw new Error("This iMelody file repeats too many notes.");
      return new Array(count + 1).join(block);
    });
    var token = /(ledon|ledoff|vibeon|vibeoff|backon|backoff|v\+|v-|v\d{1,2})|(?:\*([0-8]))?(?:([#&])?([a-g])|(r))([0-5])([.:;])?/y;
    var SHIFT = { "#": 1, "&": -1 }, events = [], wait = 0, notes = 0, at = 0;
    var put = function (bytes) { events.push.apply(events, vlq(Math.round(wait)).concat(bytes)); wait = 0; };
    var tempo = Math.round(60000000 / beat);
    put([0xff, 0x51, 3, (tempo >> 16) & 255, (tempo >> 8) & 255, tempo & 255]);
    while (at < expanded.length) {
      token.lastIndex = at;
      var m = token.exec(expanded);
      if (!m) throw new Error('This iMelody file has a note it can\'t read near "' + expanded.substr(at, 8) + '".');
      at = token.lastIndex;
      if (m[1]) continue;
      var ticks = 1920 / Math.pow(2, +m[6]) * (m[7] === "." ? 1.5 : m[7] === ":" ? 1.75 : m[7] === ";" ? 2 / 3 : 1);
      if (m[5]) { wait += ticks; continue; }
      // octave *4 is the default and its A is 880 Hz
      var pitch = 12 * ((m[2] ? +m[2] : 4) + 2) + SEMI[m[4]] + (SHIFT[m[3]] || 0);
      if (++notes > 20000) throw new Error("This iMelody file has too many notes.");
      put([0x90, pitch, 90]);
      wait = ticks * gate;
      put([0x80, pitch, 0]);
      wait = ticks * (1 - gate);
    }
    if (!notes) throw new Error("This iMelody file has no notes.");
    put([0xff, 0x2f, 0]);
    return midiFile(events);
  };
  // Nokia Smart Messaging (OTA) ringtones, a bit-packed format
  window.ConvertOta = function (buffer) {
    var u8 = new Uint8Array(buffer), bit = 0;
    var other = function () { throw new Error("This .ota file isn't a Nokia ringtone (firmware updates and other OTA files can't be converted)."); };
    var read = function (n) {
      var v = 0;
      for (var i = 0; i < n; i++, bit++) {
        if (bit >> 3 >= u8.length) throw new Error("This ringtone file is cut off.");
        v = v * 2 + ((u8[bit >> 3] >> (7 - (bit & 7))) & 1);
      }
      return v;
    };
    if (u8.length < 8 || u8.length > 4096 || u8[0] < 2 || u8[0] > 3 || u8[1] >> 1 !== 0x25) other();
    // the command bytes each start on a byte boundary; the song is one continuous bit stream after them
    var unicode = false, at = 2, last = u8[0];
    for (var c = 1; c < last; c++, at++) {
      var command = u8[at] >> 1;
      if (command === 0x22) unicode = true; else if (command === 0x1d) break; else other();
    }
    bit = at * 8 + 7;
    var type = read(3);
    if (type === 1) { var length = read(4) * (unicode ? 16 : 8); bit += length; }
    else if (type !== 2) other();
    var TEMPO = [25, 28, 31, 35, 40, 45, 50, 56, 63, 70, 80, 90, 100, 112, 125, 140, 160, 180, 200, 225, 250, 285, 320, 355, 400, 450, 500, 565, 635, 715, 800, 900];
    var patterns = read(8), defined = {}, events = [], wait = 0, notes = 0, octave = 1, style = 0;
    if (!patterns) other();
    var put = function (bytes) { events.push.apply(events, vlq(Math.round(wait)).concat(bytes)); wait = 0; };
    var tempo = function (bpm) { var t = Math.round(60000000 / bpm); put([0xff, 0x51, 3, (t >> 16) & 255, (t >> 8) & 255, t & 255]); };
    tempo(63);
    var instruction = function () {
      var id = read(3);
      if (id === 1) {
        var note = read(4), dur = read(3), mod = read(2);
        if (note > 12 || dur > 5) other();
        var ticks = 1920 / Math.pow(2, dur) * [1, 1.5, 1.75, 2 / 3][mod];
        if (!note) { wait += ticks; return; }
        // note 1 is C; scale 1 (the default) puts A at 880 Hz
        var pitch = 59 + 12 * octave + note;
        var gate = style === 1 ? 1 : style === 2 ? 0.5 : 15 / 16;
        if (++notes > 20000) throw new Error("This ringtone has too many notes.");
        put([0x90, pitch, 90]);
        wait = ticks * gate;
        put([0x80, pitch, 0]);
        wait = ticks * (1 - gate);
      } else if (id === 2) octave = read(2);
      else if (id === 3) style = read(2);
      else if (id === 4) tempo(TEMPO[read(5)]);
      else if (id === 5) read(4);
      else other();
    };
    for (var p = 0; p < patterns; p++) {
      if (read(3) !== 0) other();
      var key = read(2), loops = read(4), count = read(8), resume = null, start;
      if (count) { defined[key] = { bit: bit, count: count }; start = defined[key]; }
      else { start = defined[key] || other(); resume = bit; }
      var times = loops === 15 ? 1 : loops + 1;
      for (var r = 0; r < times; r++) {
        bit = start.bit;
        for (var n = 0; n < start.count; n++) instruction();
      }
      if (resume !== null) bit = resume;
    }
    if (!notes) throw new Error("This ringtone has no notes.");
    put([0xff, 0x2f, 0]);
    return midiFile(events);
  };
  // Mobile XMF ringtones: the score inside is a Standard MIDI File. Custom instruments are not carried over.
  window.ConvertMxmf = function (buffer) {
    var u8 = new Uint8Array(buffer), d = new DataView(buffer);
    if (u8.length < 16 || String.fromCharCode.apply(null, u8.subarray(0, 4)) !== "XMF_") throw new Error("This isn't a Mobile XMF file.");
    for (var at = 8; at + 14 <= u8.length; at++) {
      if (d.getUint32(at) !== 0x4d546864 || d.getUint32(at + 4) !== 6) continue;
      var tracks = d.getUint16(at + 10), end = at + 14, i = 0;
      while (i < tracks && end + 8 <= u8.length && d.getUint32(end) === 0x4d54726b) { end += 8 + d.getUint32(end + 4); i++; }
      if (tracks && i === tracks && end <= u8.length) return new Blob([u8.slice(at, end)], { type: "audio/midi" });
    }
    throw new Error("No readable MIDI score was found in this XMF file (it may be compressed).");
  };
  window.ConvertRtttl = function (text) {
    var lines = text.replace(/^\uFEFF/, "").split(/\r?\n/).map(function (l) { return l.trim(); }).filter(Boolean);
    if (!lines.length) bad("no text");
    var events = [], wait = 0, notes = 0;
    var put = function (bytes) { events.push.apply(events, vlq(wait).concat(bytes)); wait = 0; };
    lines.forEach(function (line, index) {
      var parts = line.split(":");
      if (parts.length !== 3) throw new Error("This isn't an RTTTL ringtone. Each tune is written as name:defaults:notes on one line.");
      var def = { d: 4, o: 6, b: 63 };
      parts[1].split(",").forEach(function (pair) {
        if (!pair.trim()) return;
        var m = /^\s*([dob])\s*=\s*(\d+)\s*$/i.exec(pair) || bad("an unreadable default setting");
        def[m[1].toLowerCase()] = +m[2];
      });
      if (!def.d || def.d > 64 || def.o > 8 || def.b < 10 || def.b > 900) bad("an out-of-range default setting");
      var tempo = Math.round(60000000 / def.b);
      put([0xff, 0x51, 3, (tempo >> 16) & 255, (tempo >> 8) & 255, tempo & 255]);
      parts[2].split(",").forEach(function (token) {
        var s = token.trim().toLowerCase();
        if (!s) return;
        var m = /^(\d*)\s*([a-hp])([#_]?)(\.?)(\d?)(\.?)$/.exec(s) || bad('a note it can\'t read: "' + s.slice(0, 12) + '"');
        var dur = m[1] ? +m[1] : def.d;
        if ([1, 2, 4, 8, 16, 32, 64].indexOf(dur) < 0) bad("an unknown note length");
        var ticks = 1920 / dur * (m[4] || m[6] ? 1.5 : 1);
        if (m[2] === "p") { wait += ticks; return; }
        var pitch = 12 * ((m[5] ? +m[5] : def.o) + 1) + SEMI[m[2]] + (m[3] ? 1 : 0);
        if (pitch > 127) bad("a note outside the playable range");
        if (++notes > 20000) bad("too many notes");
        put([0x90, pitch, 90]);
        wait = ticks;
        put([0x80, pitch, 0]);
      });
      if (index < lines.length - 1) wait += 960;
    });
    if (!notes) bad("no notes");
    put([0xff, 0x2f, 0]);
    var n = events.length;
    return new Blob([new Uint8Array([77, 84, 104, 100, 0, 0, 0, 6, 0, 0, 0, 1, 1, 224, 77, 84, 114, 107, (n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255].concat(events))], { type: "audio/midi" });
  };
})();
