// Video game music rips (.vgm .vgz .nsf .nsfe .ay .hes .sap .gym .spc .gbs) played through libgme to WAV.
(function () {
  var fail = function (m) { throw new Error(m); };
  var RATE = 44100, core = null;
  var MAGIC = { vgm: ["Vgm "], vgz: ["Vgm "], nsf: ["NESM"], nsfe: ["NSFE"], ay: ["ZXAY"], hes: ["HESM"], sap: ["SAP\r", "SAP\n"], gym: ["GYMX"], spc: ["SNES"], gbs: ["GBS\u0001"] };

  async function input(file, ext) {
    if (file.size > 32 * 1048576) fail("Game music files are limited to 32 MB.");
    var bytes = new Uint8Array(await file.arrayBuffer());
    if (bytes[0] === 0x1f && bytes[1] === 0x8b && (ext === "vgz" || ext === "vgm")) {
      var reader = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip")).getReader(), parts = [], total = 0;
      try {
        for (;;) {
          var step = await reader.read();
          if (step.done) break;
          total += step.value.length;
          if (total > 64 * 1048576) { reader.cancel(); break; }
          parts.push(step.value);
        }
      } catch (e) { fail("This compressed VGM is damaged or cut off."); }
      if (total > 64 * 1048576) fail("This file unpacks to more than 64 MB.");
      bytes = new Uint8Array(await new Blob(parts).arrayBuffer());
    }
    var head = String.fromCharCode.apply(null, bytes.subarray(0, 4));
    if (MAGIC[ext].indexOf(head) < 0) fail(ext === "gym" ? "Only GYM files with a GYMX header are supported." : "This file isn't a ." + ext + " game music file.");
    return bytes;
  }

  function wav(chunks, samples) {
    var h = new DataView(new ArrayBuffer(44)), s = function (o, t) { for (var i = 0; i < t.length; i++) h.setUint8(o + i, t.charCodeAt(i)); };
    s(0, "RIFF"); h.setUint32(4, 36 + samples * 2, true); s(8, "WAVEfmt "); h.setUint32(16, 16, true); h.setUint16(20, 1, true); h.setUint16(22, 2, true);
    h.setUint32(24, RATE, true); h.setUint32(28, RATE * 4, true); h.setUint16(32, 4, true); h.setUint16(34, 16, true); s(36, "data"); h.setUint32(40, samples * 2, true);
    return new Blob([h.buffer].concat(chunks), { type: "audio/wav" });
  }

  window.ConvertGme = async function (file, target, ext) {
    var bytes = await input(file, ext);
    if (!core) core = await window.createGmeCore({ locateFile: function (p) { return p + "?v=1"; } });
    var c = core, str = function (p) { return p ? c.UTF8ToString(p) : ""; }, check = function (p) { if (p) fail("This game music file couldn't be played: " + str(p) + "."); };
    var at = c._malloc(bytes.length), buf = c._malloc(8192);
    try {
      c.HEAPU8.set(bytes, at);
      check(c._w_open(at, bytes.length, RATE));
      var count = c._w_tracks(), tracks = [];
      if (!(count > 0 && count <= 1024)) fail("No playable tracks were found in this file.");
      for (var i = 0; i < count; i++) {
        if (!c._w_info(i)) fail("This file's track list is damaged.");
        var t = { track: i + 1, system: str(c._w_text(0)), game: str(c._w_text(1)), title: str(c._w_text(2)), author: str(c._w_text(3)), copyright: str(c._w_text(4)), comment: str(c._w_text(5)), dumper: str(c._w_text(6)) };
        var len = c._w_ms(0), intro = c._w_ms(1), loop = c._w_ms(2);
        t.length_ms = len > 0 ? len : null; t.intro_ms = intro >= 0 ? intro : null; t.loop_ms = loop > 0 ? loop : null;
        t.known = len > 0 || loop > 0;
        t.play_ms = Math.min(Math.max(c._w_ms(3), 1000), 1200000);
        tracks.push(t);
      }
      if (target === "json") return new Blob([JSON.stringify({ format: ext, tracks: tracks.map(function (x) { var o = Object.assign({}, x); delete o.known; delete o.play_ms; return o; }) }, null, 2) + "\n"], { type: "application/json" });

      var render = async function (n, ms) {
        check(c._w_start(n, ms));
        var limit = Math.ceil((ms / 1000 + 9) * RATE) * 2, done = 0, chunks = [], block = new Int16Array(1 << 18), used = 0, loud = false, k = 0;
        while (done < limit && !c._w_ended()) {
          check(c._w_play(buf, 4096));
          var view = c.HEAP16.subarray(buf >> 1, (buf >> 1) + 4096);
          if (!loud) loud = view.some(function (v) { return v !== 0; });
          if (used + 4096 > block.length) { chunks.push(new Blob([block.subarray(0, used)])); used = 0; }
          block.set(view, used); used += 4096; done += 4096;
          if (++k % 256 === 0) await new Promise(function (r) { setTimeout(r, 0); });
        }
        chunks.push(new Blob([block.subarray(0, used)]));
        return { blob: wav(chunks, done), loud: loud, seconds: done / 2 / RATE };
      };

      // some formats always list 256 slots, most of them empty, so listen to the first 3 seconds to find real tracks
      var audible = function (n) {
        check(c._w_start(n, 0));
        for (var got = 0; got < RATE * 6 && !c._w_ended(); got += 4096) {
          check(c._w_play(buf, 4096));
          if (c.HEAP16.subarray(buf >> 1, (buf >> 1) + 4096).some(function (v) { return v !== 0; })) return true;
        }
        return false;
      };
      if (target === "wav") {
        var first = 0;
        while (first < count && first < 256 && !audible(first)) first++;
        var one = first < count && first < 256 ? await render(first, tracks[first].play_ms) : null;
        if (!one || !one.loud) fail("This file renders as silence, so no WAV was made.");
        return one.blob;
      }
      var list = [];
      for (var q = 0; q < count; q++) {
        if (count <= 32 || audible(q)) list.push(q);
        if (q % 16 === 15) await new Promise(function (r) { setTimeout(r, 0); });
      }
      // keep the whole archive near 40 minutes: tracks with no stated length are shortened first
      var budget = 2400000, left = 0, used = 0, unknown = 0, known = 0;
      list.forEach(function (n) { if (tracks[n].known) known += tracks[n].play_ms; else unknown++; });
      var share = unknown ? Math.min(150000, Math.max(20000, Math.floor((budget - known) / unknown))) : 0;
      var keep = list.filter(function (n) { var d = tracks[n].known ? tracks[n].play_ms : share; if (used + d > budget) { left++; return false; } used += d; return true; });
      var zip = new window.JSZip(), notes = ["track\tseconds\ttitle"], any = false;
      if (left) notes.push("-\t-\t" + left + " more tracks with sound were left out to keep the archive near 40 minutes of audio");
      for (var k = 0; k < keep.length; k++) {
        var j = keep[k];
        var out = await render(j, tracks[j].known ? tracks[j].play_ms : share), name = ("00" + (j + 1)).slice(-3);
        if (out.loud) { any = true; zip.file("track-" + name + ".wav", out.blob); }
        notes.push((j + 1) + "\t" + (out.loud ? out.seconds.toFixed(1) : "silent, skipped") + "\t" + tracks[j].title.replace(/[\t\r\n]/g, " ") + (tracks[j].known ? "" : "\t(length not stated in the file; cut at " + share / 1000 + " s)"));
      }
      if (!any) fail("Every track renders as silence.");
      zip.file("tracks.txt", notes.join("\n") + "\n");
      return zip.generateAsync({ type: "blob", compression: "DEFLATE", compressionOptions: { level: 1 } });
    } finally {
      c._free(at); c._free(buf);
    }
  };
})();
