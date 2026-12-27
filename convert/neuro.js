// Brain-imaging files: FreeSurfer volumes (.mgh, .mgz) to NIfTI, and GIfTI (.gii) surfaces and
// per-vertex data to OBJ meshes and CSV tables. For research use, not diagnosis.
(function () {
  var MAX = 384 * 1024 * 1024;
  async function gunzip(bytes, format, limit) {
    var reader = new Blob([bytes]).stream().pipeThrough(new DecompressionStream(format)).getReader(), parts = [], size = 0;
    for (;;) {
      var step = await reader.read();
      if (step.done) break;
      size += step.value.length;
      if (size > limit) { reader.cancel(); throw new Error("This volume is too large to unpack in the browser."); }
      parts.push(step.value);
    }
    var out = new Uint8Array(size), at = 0;
    parts.forEach(function (p) { out.set(p, at); at += p.length; });
    return out;
  }
  window.ConvertMgh = async function (buffer) {
    var u8 = new Uint8Array(buffer);
    if (u8[0] === 0x1f && u8[1] === 0x8b) u8 = await gunzip(u8, "gzip", MAX);
    var d = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
    if (u8.length < 284 || d.getInt32(0) !== 1) throw new Error("This is not a FreeSurfer MGH volume.");
    var dims = [d.getInt32(4), d.getInt32(8), d.getInt32(12), d.getInt32(16)], type = d.getInt32(20);
    var kind = { 0: [1, 2, "getUint8", "setUint8"], 1: [4, 8, "getInt32", "setInt32"], 3: [4, 16, "getFloat32", "setFloat32"], 4: [2, 4, "getInt16", "setInt16"], 10: [2, 512, "getUint16", "setUint16"] }[type];
    if (!kind) throw new Error("This MGH volume uses a voxel type that isn't supported.");
    if (dims.some(function (n) { return n < 1 || n > 32767; })) throw new Error("This volume's size can't be written as NIfTI-1.");
    var count = dims[0] * dims[1] * dims[2] * dims[3], bytes = count * kind[0];
    if (bytes > MAX || 284 + bytes > u8.length) throw new Error("This MGH volume is cut off or too large.");
    var size = [1, 1, 1], m = [-1, 0, 0, 0, 0, -1, 0, 1, 0], c = [0, 0, 0];
    var f = function (i) { return d.getFloat32(30 + i * 4); };
    if (d.getInt16(28)) { size = [f(0), f(1), f(2)]; m = [f(3), f(4), f(5), f(6), f(7), f(8), f(9), f(10), f(11)]; c = [f(12), f(13), f(14)]; }
    // voxel-to-scanner matrix, centred on c_ras
    var rows = [0, 1, 2].map(function (r) {
      var row = [m[r] * size[0], m[3 + r] * size[1], m[6 + r] * size[2]];
      row.push(c[r] - (row[0] * dims[0] + row[1] * dims[1] + row[2] * dims[2]) / 2);
      return row;
    });
    var out = new Uint8Array(352 + bytes), h = new DataView(out.buffer);
    h.setInt32(0, 348, true);
    h.setInt16(40, dims[3] > 1 ? 4 : 3, true);
    [dims[0], dims[1], dims[2], dims[3], 1, 1, 1].forEach(function (n, i) { h.setInt16(42 + i * 2, n, true); });
    h.setInt16(70, kind[1], true); h.setInt16(72, kind[0] * 8, true);
    [1, size[0], size[1], size[2], 1].forEach(function (n, i) { h.setFloat32(76 + i * 4, n, true); });
    h.setFloat32(108, 352, true); h.setFloat32(112, 1, true); out[123] = 2;
    h.setInt16(254, 1, true);
    rows.forEach(function (row, r) { row.forEach(function (v, i) { h.setFloat32(280 + r * 16 + i * 4, v, true); }); });
    out.set([0x6e, 0x2b, 0x31, 0], 344);
    for (var i = 0; i < count; i++) h[kind[3]](352 + i * kind[0], d[kind[2]](284 + i * kind[0]), true);
    return out;
  };

  var TYPES = { NIFTI_TYPE_UINT8: [1, "getUint8"], NIFTI_TYPE_INT32: [4, "getInt32"], NIFTI_TYPE_FLOAT32: [4, "getFloat32"] };
  window.ConvertGifti = async function (text) {
    var doc = new DOMParser().parseFromString(text, "application/xml"), root = doc.documentElement;
    if (doc.getElementsByTagName("parsererror").length || !root || root.tagName !== "GIFTI") throw new Error("This is not a GIfTI (.gii) file.");
    var arrays = [], total = 0;
    for (var node of Array.from(root.getElementsByTagName("DataArray"))) {
      var rank = Number(node.getAttribute("Dimensionality")) || 1, dim0 = Number(node.getAttribute("Dim0")), dim1 = rank > 1 ? Number(node.getAttribute("Dim1")) : 1;
      var count = dim0 * dim1, type = TYPES[node.getAttribute("DataType")], encoding = node.getAttribute("Encoding");
      // older writers use the C constant names
      encoding = { GIFTI_ENCODING_ASCII: "ASCII", GIFTI_ENCODING_B64BIN: "Base64Binary", GIFTI_ENCODING_B64GZ: "GZipBase64Binary" }[encoding] || encoding;
      if (rank > 2 || !(count > 0) || (total += count) > 6000000) throw new Error("This GIfTI file is too large or uses an unusual array shape.");
      if (!type) throw new Error("This GIfTI file uses a data type that isn't supported.");
      var data = node.getElementsByTagName("Data")[0], raw = data ? data.textContent.trim() : "", values;
      if (encoding === "ASCII") values = raw.split(/\s+/).map(Number);
      else if (encoding === "Base64Binary" || encoding === "GZipBase64Binary") {
        var bin = atob(raw.replace(/\s+/g, "")), bytes = Uint8Array.from(bin, function (ch) { return ch.charCodeAt(0); });
        // the GIfTI "GZip" encoding is a zlib stream
        if (encoding === "GZipBase64Binary") bytes = await gunzip(bytes, "deflate", count * type[0]);
        if (bytes.length !== count * type[0]) throw new Error("A GIfTI data block has the wrong length.");
        var view = new DataView(bytes.buffer), little = !/Big/i.test(node.getAttribute("Endian") || "");
        values = new Array(count);
        for (var i = 0; i < count; i++) values[i] = view[type[1]](i * type[0], little);
      } else throw new Error("This GIfTI file keeps its numbers in a separate file, which can't be read from a single upload.");
      if (values.length !== count) throw new Error("A GIfTI data block has the wrong number of values.");
      // turn column-major arrays into row-major
      if (dim1 > 1 && node.getAttribute("ArrayIndexingOrder") === "ColumnMajorOrder") {
        var turned = new Array(count);
        for (var r = 0; r < dim0; r++) for (var k = 0; k < dim1; k++) turned[r * dim1 + k] = values[k * dim0 + r];
        values = turned;
      }
      var label = "";
      Array.from(node.getElementsByTagName("MD")).forEach(function (md) {
        var n = md.getElementsByTagName("Name")[0];
        if (n && n.textContent.trim() === "Name") label = md.getElementsByTagName("Value")[0].textContent.trim();
      });
      arrays.push({ intent: node.getAttribute("Intent") || "", rows: dim0, cols: dim1, values: values, label: label, single: node.getAttribute("DataType") === "NIFTI_TYPE_FLOAT32" });
    }
    if (!arrays.length) throw new Error("This GIfTI file holds no data.");
    var num = function (v, single) { return !isFinite(v) ? String(v) : String(single ? Number(v.toPrecision(9)) : v); };
    var out = [], used = new Set();
    var points = arrays.find(function (a) { return a.intent === "NIFTI_INTENT_POINTSET" && a.cols === 3; });
    var faces = arrays.find(function (a) { return a.intent === "NIFTI_INTENT_TRIANGLE" && a.cols === 3; });
    if (points && faces) {
      var lines = [];
      for (var p = 0; p < points.rows; p++) lines.push("v " + [0, 1, 2].map(function (j) { return num(points.values[p * 3 + j], points.single); }).join(" "));
      for (var t = 0; t < faces.rows; t++) lines.push("f " + [0, 1, 2].map(function (j) {
        var v = faces.values[t * 3 + j];
        if (!(v >= 0 && v < points.rows)) throw new Error("A triangle points at a vertex that doesn't exist.");
        return v + 1;
      }).join(" "));
      out.push({ name: "surface.obj", text: lines.join("\n") + "\n" });
      used.add(points); used.add(faces);
    }
    // everything else goes into one table per row count
    var groups = new Map();
    arrays.forEach(function (a) { if (!used.has(a)) { if (!groups.has(a.rows)) groups.set(a.rows, []); groups.get(a.rows).push(a); } });
    var n = 0;
    groups.forEach(function (list, rows) {
      var head = ["index"];
      list.forEach(function (a, i) {
        var base = (a.label || a.intent.replace("NIFTI_INTENT_", "").toLowerCase() || "data") + (list.length > 1 ? "_" + (i + 1) : "");
        base = base.replace(/[",\r\n]/g, " "); if (/^[=+\-@]/.test(base)) base = "'" + base;
        for (var c = 0; c < a.cols; c++) head.push(a.cols > 1 ? base + "[" + c + "]" : base);
      });
      if (head.length > 4000 || rows * head.length > 6000000) throw new Error("This GIfTI file is too large for one table.");
      var csv = [head.join(",")];
      for (var r = 0; r < rows; r++) {
        var row = [r];
        list.forEach(function (a) { for (var c = 0; c < a.cols; c++) row.push(num(a.values[r * a.cols + c], a.single)); });
        csv.push(row.join(","));
      }
      n++;
      out.push({ name: (groups.size > 1 ? "data" + n : "data") + ".csv", text: csv.join("\r\n") + "\r\n" });
    });
    return out;
  };
})();
