// Amiga AHX and HivelyTracker tunes (.ahx, .hvl) rendered to WAV with the HivelyTracker replayer.
(function () {
  var fail = function (m) { throw new Error(m); };
  var RATE = 44100, FRAME = RATE * 4 / 50, core = null;

  window.ConvertHvl = async function (file, target) {
    if (file.size > 2 * 1048576) fail("AHX and HVL tunes are limited to 2 MB.");
    var bytes = new Uint8Array(await file.arrayBuffer());
    var tag = String.fromCharCode(bytes[0], bytes[1], bytes[2]);
    if (bytes.length < 16 || (tag !== "THX" && tag !== "HVL") || bytes[3] > 1) fail("This isn't an AHX or HivelyTracker tune.");
    if (!core) core = await window.createHvlCore({ locateFile: function (p) { return p + "?v=1"; } });
    var c = core, bad = "This tune is damaged or cut off.";
    var at = c._malloc(bytes.length), buf = c._malloc(FRAME);
    try {
      c.HEAPU8.set(bytes, at);
      var ok = 0;
      try { ok = c._w_open(at, bytes.length, RATE); } catch (e) { core = null; fail(bad); }
      if (!ok) fail(bad);
      // names are stored as Latin-1
      var text = function (p) { var s = ""; while (c.HEAPU8[p] && s.length < 128) s += String.fromCharCode(c.HEAPU8[p++]); return s; };
      if (target === "json") {
        var names = [];
        for (var i = 1; i <= c._w_instruments(); i++) names.push(text(c._w_instrument(i)));
        return new Blob([JSON.stringify({ format: tag === "THX" ? "AHX" : "HVL", title: text(c._w_name()), channels: c._w_channels(), subsongs: c._w_subsongs(), instruments: names }, null, 2) + "\n"], { type: "application/json" });
      }
      var chunks = [], loud = false, frames = 0;
      try {
        if (!c._w_start(0)) fail(bad);
        // stops when the song reaches its loop point, or after 10 minutes
        while (frames < 30000 && !c._w_ended()) {
          c._w_frame(buf);
          var view = c.HEAP16.subarray(buf >> 1, (buf >> 1) + FRAME / 2);
          if (!loud) loud = view.some(function (v) { return v !== 0; });
          chunks.push(view.slice()); frames++;
          if (frames % 500 === 0) await new Promise(function (r) { setTimeout(r, 0); });
        }
      } catch (e) { core = null; fail(bad); }
      if (!loud) fail("This tune renders as silence, so no WAV was made.");
      var n = frames * FRAME, h = new DataView(new ArrayBuffer(44)), s = function (o, t) { for (var i = 0; i < t.length; i++) h.setUint8(o + i, t.charCodeAt(i)); };
      s(0, "RIFF"); h.setUint32(4, 36 + n, true); s(8, "WAVEfmt "); h.setUint32(16, 16, true); h.setUint16(20, 1, true); h.setUint16(22, 2, true);
      h.setUint32(24, RATE, true); h.setUint32(28, RATE * 4, true); h.setUint16(32, 4, true); h.setUint16(34, 16, true); s(36, "data"); h.setUint32(40, n, true);
      return new Blob([h.buffer].concat(chunks), { type: "audio/wav" });
    } finally {
      if (core) { core._free(at); core._free(buf); }
    }
  };
})();
