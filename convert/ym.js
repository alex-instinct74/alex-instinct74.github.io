// Atari ST / Amstrad / Spectrum chiptunes (.ym, YM2 to YM6, usually LZH-packed) played through ST-Sound to WAV.
(function () {
  var fail = function (m) { throw new Error(m); };
  var RATE = 44100, core = null;

  window.ConvertYm = async function (file, target) {
    if (file.size > 16 * 1048576) fail("YM files are limited to 16 MB.");
    var bytes = new Uint8Array(await file.arrayBuffer());
    var tag = function (o, n) { return String.fromCharCode.apply(null, bytes.subarray(o, o + n)); };
    if (!/^-lh\d-$/.test(tag(2, 5)) && !/^(YM[2356][!b]|YMT[12]|MIX1)/.test(tag(0, 4))) fail("This isn't a YM chiptune file.");
    if (!core) core = await window.createYmCore({ locateFile: function (p) { return p + "?v=1"; } });
    var c = core, str = function (p) { return p ? c.UTF8ToString(p) : ""; };
    var at = c._malloc(bytes.length), buf = c._malloc(8192), bad = "This YM file is damaged or uses a variant that can't be played.";
    try {
      c.HEAPU8.set(bytes, at);
      var ok = 0;
      try { ok = c._w_open(at, bytes.length, RATE); } catch (e) { core = null; fail(bad); }
      if (!ok) fail(bad);
      var ms = c._w_ms();
      if (target === "json") return new Blob([JSON.stringify({ title: str(c._w_text(0)), author: str(c._w_text(1)), comment: str(c._w_text(2)), type: str(c._w_text(3)), player: str(c._w_text(4)), length_ms: ms }, null, 2) + "\n"], { type: "application/json" });
      var limit = RATE * 1200, done = 0, chunks = [], loud = false, k = 0, more = 1;
      try {
        while (more && done < limit) {
          more = c._w_play(buf, 4096);
          var view = c.HEAP16.subarray(buf >> 1, (buf >> 1) + 4096);
          if (!loud) loud = view.some(function (v) { return v !== 0; });
          chunks.push(view.slice()); done += 4096;
          if (++k % 256 === 0) await new Promise(function (r) { setTimeout(r, 0); });
        }
      } catch (e) { core = null; fail(bad); }
      if (!loud) fail("This file renders as silence, so no WAV was made.");
      var h = new DataView(new ArrayBuffer(44)), s = function (o, t) { for (var i = 0; i < t.length; i++) h.setUint8(o + i, t.charCodeAt(i)); };
      s(0, "RIFF"); h.setUint32(4, 36 + done * 2, true); s(8, "WAVEfmt "); h.setUint32(16, 16, true); h.setUint16(20, 1, true); h.setUint16(22, 1, true);
      h.setUint32(24, RATE, true); h.setUint32(28, RATE * 2, true); h.setUint16(32, 2, true); h.setUint16(34, 16, true); s(36, "data"); h.setUint32(40, done * 2, true);
      return new Blob([h.buffer].concat(chunks), { type: "audio/wav" });
    } finally {
      if (core) { core._free(at); core._free(buf); }
    }
  };
})();
