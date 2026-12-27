// MikuMikuDance files: .pmd models to OBJ or STL, and .vpd poses to a CSV table.
(function () {
  window.ConvertPmd = function (buffer, target) {
    var u8 = new Uint8Array(buffer), d = new DataView(buffer);
    if (u8.length < 283 || u8[0] !== 0x50 || u8[1] !== 0x6d || u8[2] !== 0x64) throw new Error("This is not a MikuMikuDance model. PageMaker .pmd documents aren't supported.");
    var at = 283, need = function (n) { if (n < 0 || at + n > u8.length) throw new Error("This PMD model is cut off."); };
    var sjis = function (o, n) { var end = o; while (end < o + n && u8[end]) end++; return new TextDecoder("shift_jis").decode(u8.subarray(o, end)); };
    need(4); var nv = d.getUint32(at, true); at += 4; need(nv * 38);
    var verts = at; at += nv * 38;
    need(4); var ni = d.getUint32(at, true); at += 4; need(ni * 2);
    var faces = at; at += ni * 2;
    if (!nv || !ni || ni % 3 || nv > 200000 || ni > 1200000) throw new Error("This PMD model is empty, damaged or too large.");
    var index = new Array(ni);
    for (var i = 0; i < ni; i++) { index[i] = d.getUint16(faces + i * 2, true); if (index[i] >= nv) throw new Error("This PMD model points at a vertex that doesn't exist."); }
    need(4); var nm = d.getUint32(at, true); at += 4; need(nm * 70);
    var materials = [], covered = 0;
    for (var m = 0; m < nm; m++, at += 70) {
      var count = d.getUint32(at + 46, true);
      materials.push({ start: covered, count: count, texture: sjis(at + 50, 20) });
      covered += count;
    }
    if (covered !== ni) throw new Error("This PMD model's materials don't cover its faces.");
    var f = function (v, k) { return d.getFloat32(verts + v * 38 + k * 4, true); };
    var num = function (x) { return String(Number(x.toFixed(6))); };
    // MikuMikuDance is left-handed: mirror depth and reverse each triangle
    var point = function (v) { return [f(v, 0), f(v, 1), -f(v, 2)]; };
    if (target === "obj") {
      var out = ["# converted from a MikuMikuDance .pmd model (geometry and UVs only)"];
      for (var v = 0; v < nv; v++) out.push("v " + point(v).map(num).join(" "));
      for (var t = 0; t < nv; t++) out.push("vt " + num(f(t, 6)) + " " + num(1 - f(t, 7)));
      for (var q = 0; q < nv; q++) out.push("vn " + [f(q, 3), f(q, 4), -f(q, 5)].map(num).join(" "));
      materials.forEach(function (mat, k) {
        out.push("g material_" + (k + 1));
        for (var j = mat.start; j < mat.start + mat.count; j += 3) out.push("f " + [index[j], index[j + 2], index[j + 1]].map(function (x) { x += 1; return x + "/" + x + "/" + x; }).join(" "));
      });
      return out.join("\n") + "\n";
    }
    var stl = new DataView(new ArrayBuffer(84 + ni / 3 * 50));
    stl.setUint32(80, ni / 3, true);
    for (var j = 0, o = 84; j < ni; j += 3, o += 50) {
      var a = point(index[j]), b = point(index[j + 2]), c = point(index[j + 1]);
      var x = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], y = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
      var n = [x[1] * y[2] - x[2] * y[1], x[2] * y[0] - x[0] * y[2], x[0] * y[1] - x[1] * y[0]], len = Math.hypot(n[0], n[1], n[2]) || 1;
      n.map(function (v) { return v / len; }).concat(a, b, c).forEach(function (value, k) { stl.setFloat32(o + k * 4, value, true); });
    }
    return stl.buffer;
  };
  window.ConvertVpd = function (buffer) {
    var text = new TextDecoder("shift_jis").decode(buffer);
    if (!/^Vocaloid Pose Data file/.test(text)) throw new Error("This is not a MikuMikuDance pose (.vpd) file.");
    text = text.replace(/\/\/[^\r\n]*/g, "");
    var cell = function (s) { if (/^[=+\-@]/.test(s)) s = "'" + s; return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
    var rows = ["type,name,x,y,z,qx,qy,qz,qw,weight"], re = /(Bone|Morph)\d+\s*\{\s*([^\r\n]*?)\s*[\r\n]+([^}]*)\}/g, m;
    while ((m = re.exec(text))) {
      var values = m[3].split(/[,;\s]+/).filter(Boolean);
      if (values.some(function (v) { return !isFinite(Number(v)); }) || values.length !== (m[1] === "Bone" ? 7 : 1)) throw new Error("A pose entry in this file is damaged.");
      rows.push([m[1].toLowerCase(), cell(m[2])].concat(m[1] === "Bone" ? values.concat("") : ["", "", "", "", "", "", ""].concat(values)).join(","));
    }
    if (rows.length === 1) throw new Error("This pose file has no bones or morphs.");
    return "\uFEFF" + rows.join("\r\n") + "\r\n";
  };
})();
