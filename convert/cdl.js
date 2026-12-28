// ASC CDL color corrections (.cc, .ccc, .cdl) baked into 33-point .cube LUTs.
// Each channel: clamp(in * slope + offset) ^ power, then Rec.709 saturation, clamp (ASC CDL 1.2).
(function () {
  var kids = function (el, name) { return Array.from(el.getElementsByTagName("*")).filter(function (n) { return n.localName === name; }); };
  var parse = function (text) {
    var doc = new DOMParser().parseFromString(text.replace(/^\uFEFF/, "").replace(/^\s+/, ""), "application/xml");
    if (doc.getElementsByTagName("parsererror").length) throw new Error("This file isn't readable XML, so it isn't an ASC CDL color correction.");
    var root = doc.documentElement.localName;
    if (!/^(ColorCorrection|ColorCorrectionCollection|ColorDecisionList)$/.test(root)) throw new Error("This file holds no ASC CDL color correction.");
    var list = root === "ColorCorrection" ? [doc.documentElement] : kids(doc.documentElement, "ColorCorrection");
    if (!list.length) throw new Error("This list holds no color corrections of its own, only references or nothing.");
    if (list.length > 40) throw new Error("This list holds more than 40 color corrections. Split it into smaller files.");
    return list.map(function (cc) {
      var numbers = function (name, n, fallback) {
        var el = kids(cc, name)[0];
        if (!el) return fallback;
        var v = el.textContent.trim().split(/\s+/).map(Number);
        if (v.length !== n || !v.every(isFinite)) throw new Error("The " + name + " value in this color correction is damaged.");
        return v;
      };
      var c = { id: cc.getAttribute("id") || "", slope: numbers("Slope", 3, [1, 1, 1]), offset: numbers("Offset", 3, [0, 0, 0]), power: numbers("Power", 3, [1, 1, 1]), sat: numbers("Saturation", 1, [1])[0] };
      if (c.slope.some(function (v) { return v < 0; }) || c.power.some(function (v) { return v <= 0; }) || c.sat < 0) throw new Error("This color correction has a negative slope or saturation, or a power of zero or less.");
      if (!kids(cc, "Slope").length && !kids(cc, "Offset").length && !kids(cc, "Power").length && !kids(cc, "Saturation").length) throw new Error("This color correction has no slope, offset, power or saturation values.");
      return c;
    });
  };
  var clamp = function (v) { return v < 0 ? 0 : v > 1 ? 1 : v; };
  var cube = function (c) {
    var N = 33, out = ['TITLE "' + (c.id || "ASC CDL").replace(/["\r\n]/g, " ") + '"', "LUT_3D_SIZE " + N];
    var one = function (i, k) { return Math.pow(clamp(i / (N - 1) * c.slope[k] + c.offset[k]), c.power[k]); };
    for (var b = 0; b < N; b++) for (var g = 0; g < N; g++) for (var r = 0; r < N; r++) {
      var v = [one(r, 0), one(g, 1), one(b, 2)], luma = 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2];
      out.push(clamp(luma + c.sat * (v[0] - luma)).toFixed(6) + " " + clamp(luma + c.sat * (v[1] - luma)).toFixed(6) + " " + clamp(luma + c.sat * (v[2] - luma)).toFixed(6));
    }
    return out.join("\n") + "\n";
  };
  window.ConvertCdl = function (text) {
    var all = parse(text), used = {}, enc = new TextEncoder();
    return all.map(function (c, i) {
      var base = c.id.replace(/[\\/:*?"<>|\x00-\x1f]/g, "_").slice(0, 80) || "correction-" + String(i + 1).padStart(2, "0"), name = base, n = 2;
      while (used[name.toLowerCase()]) name = base + "-" + n++;
      used[name.toLowerCase()] = 1;
      return { name: name + ".cube", data: enc.encode(cube(c)) };
    });
  };
})();
