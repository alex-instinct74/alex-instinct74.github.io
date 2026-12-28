// MEI and Humdrum **kern scores to MIDI with Verovio (LGPL-3.0, https://www.verovio.org), run in the browser.
(function () {
  var BASE = "https://cdn.jsdelivr.net/npm/verovio@6.5.0/dist/";
  var loading = null;
  var load = function () {
    if (!loading) loading = Promise.all([import(BASE + "verovio-module-hum.mjs"), import(BASE + "verovio.mjs")]).then(async function (m) {
      var wasm = await m[0].default();
      return { wasm: wasm, lib: m[1] };
    }).catch(function () { loading = null; throw new Error("Could not load the score library. Check your connection and try again."); });
    return loading;
  };
  window.ConvertVerovio = async function (file, ext) {
    if (file.size > 12 * 1024 * 1024) throw new Error("Score files are limited to 12 MB.");
    var u8 = new Uint8Array(await file.arrayBuffer());
    var coding = u8[0] === 0xff && u8[1] === 0xfe ? "utf-16le" : u8[0] === 0xfe && u8[1] === 0xff ? "utf-16be" : "utf-8";
    var text = new TextDecoder(coding).decode(u8);
    if (ext === "krn" ? !/^\*\*kern/m.test(text) : !/<(\w+:)?(mei|meiCorpus|music)[\s>]/.test(text)) {
      throw new Error(ext === "krn" ? "This file has no **kern spine, so it isn't a Humdrum kern score." : "This file isn't an MEI score.");
    }
    var v = await load();
    v.lib.enableLog(v.lib.LOG_OFF, v.wasm);
    var tk = new v.lib.VerovioToolkit(v.wasm);
    try {
      tk.setOptions({ inputFrom: ext === "krn" ? "humdrum" : "mei" });
      if (!tk.loadData(text)) throw new Error("This score couldn't be read. It may be damaged or use an unsupported encoding.");
      var raw = atob(tk.renderToMIDI());
      var out = new Uint8Array(raw.length);
      for (var i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
      var notes = false;
      for (var j = 14; j < out.length - 2; j++) if ((out[j] & 0xf0) === 0x90 && out[j + 1] < 128 && out[j + 2] > 0 && out[j + 2] < 128) { notes = true; break; }
      if (!notes) throw new Error("This score has no playable notes.");
      return new Blob([out], { type: "audio/midi" });
    } finally {
      tk.destroy();
    }
  };
})();
