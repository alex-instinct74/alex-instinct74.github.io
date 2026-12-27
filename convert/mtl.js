// Wavefront material libraries (.mtl): the colours and texture names that go with an .obj model.
(function () {
  window.ConvertMtl = function (text, target) {
    var materials = [], current = null, keys = [];
    text.replace(/^\uFEFF/, "").split(/\r\n|\r|\n/).forEach(function (raw) {
      var line = raw.trim();
      if (!line || line[0] === "#") return;
      var m = /^(\S+)\s*(.*)$/.exec(line), key = m[1], value = m[2].trim();
      if (key.toLowerCase() === "newmtl") { current = { name: value, properties: {} }; materials.push(current); return; }
      if (!current) throw new Error("This is not a Wavefront material file (settings appear before any material).");
      if (keys.indexOf(key) < 0) keys.push(key);
      current.properties[key] = Object.prototype.hasOwnProperty.call(current.properties, key) ? [].concat(current.properties[key], value) : value;
    });
    if (!materials.length) throw new Error("No materials were found in this file.");
    if (materials.length > 20000 || keys.length > 200) throw new Error("This material file is too large to tabulate.");
    if (target === "json") return JSON.stringify({ materials: materials }, null, 2);
    var cell = function (v) {
      var s = v === undefined ? "" : [].concat(v).join(" | ");
      if (/^[=+\-@]/.test(s) && !/^-?[\d.]+( -?[\d.]+)*$/.test(s)) s = "'" + s;
      return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
    };
    return [["material"].concat(keys).map(cell).join(",")].concat(materials.map(function (mat) {
      return [mat.name].concat(keys.map(function (k) { return Object.prototype.hasOwnProperty.call(mat.properties, k) ? mat.properties[k] : undefined; })).map(cell).join(",");
    })).join("\r\n") + "\r\n";
  };
})();
