// Voxel models (.binvox, Qubicle .qb) to surface meshes: only the outer faces of the blocks.
(function () {
  var LIMIT = 4000000, FACES = 400000;
  // the six sides of a unit cube, corners counter-clockwise seen from outside
  var SIDES = [[[1,0,0],[[1,0,0],[1,1,0],[1,1,1],[1,0,1]]], [[-1,0,0],[[0,0,0],[0,0,1],[0,1,1],[0,1,0]]], [[0,1,0],[[0,1,0],[0,1,1],[1,1,1],[1,1,0]]], [[0,-1,0],[[0,0,0],[1,0,0],[1,0,1],[0,0,1]]], [[0,0,1],[[0,0,1],[1,0,1],[1,1,1],[0,1,1]]], [[0,0,-1],[[0,0,0],[0,1,0],[1,1,0],[1,0,0]]]];
  function binvox(u8) {
    var head = new TextDecoder("latin1").decode(u8.subarray(0, 300)), end = /\ndata[ \t]*\r?\n/.exec(head);
    if (!/^#binvox 1/.test(head) || !end) throw new Error("This is not a binvox voxel file.");
    var dim = /\ndim (\d+) (\d+) (\d+)/.exec(head), tr = /\ntranslate (\S+) (\S+) (\S+)/.exec(head), sc = /\nscale (\S+)/.exec(head);
    if (!dim) throw new Error("This binvox file has no size.");
    var d = Number(dim[1]), h = Number(dim[2]), w = Number(dim[3]), total = d * h * w;
    if (!total || d > 1024 || h > 1024 || w > 1024) throw new Error("This voxel grid is too large.");
    var t = tr ? [Number(tr[1]), Number(tr[2]), Number(tr[3])] : [0, 0, 0], s = sc ? Number(sc[1]) : 1;
    var voxels = new Map(), at = end.index + end[0].length, index = 0;
    for (; at + 1 < u8.length && index < total; at += 2) {
      var value = u8[at], count = u8[at + 1];
      if (value) for (var i = index; i < index + count && i < total; i++) {
        // stored with y running fastest, then z, then x
        var x = Math.floor(i / (w * h)), z = Math.floor(i / h) % w, y = i % h;
        voxels.set(x + "," + y + "," + z, null);
        if (voxels.size > LIMIT) throw new Error("This model has too many blocks.");
      }
      index += count;
    }
    if (index !== total) throw new Error("This binvox file is cut off or damaged.");
    return [{ voxels: voxels, place: function (p) { return [t[0] + s * p[0] / d, t[1] + s * p[1] / h, t[2] + s * p[2] / w]; }, mirror: false }];
  }
  function qubicle(u8) {
    var d = new DataView(u8.buffer), at = 4, need = function (n) { if (at + n > u8.length) throw new Error("This Qubicle file is cut off."); };
    var u32 = function () { need(4); var v = d.getUint32(at, true); at += 4; return v; };
    if (u8.length < 24 || (u8[0] !== 1 && u8[0] !== 3)) throw new Error("This is not a Qubicle .qb file.");
    var format = u32(), axis = u32(), compressed = u32(); u32(); var count = u32();
    if (format > 1 || axis > 1 || compressed > 1 || !count || count > 4096) throw new Error("This is not a Qubicle .qb file.");
    var parts = [], total = 0;
    for (var m = 0; m < count; m++) {
      need(1); var len = u8[at++]; need(len + 24); at += len;
      var sx = u32(), sy = u32(), sz = u32();
      var px = d.getInt32(at, true), py = d.getInt32(at + 4, true), pz = d.getInt32(at + 8, true); at += 12;
      if (!sx || !sy || !sz || sx > 1024 || sy > 1024 || sz > 1024 || (total += sx * sy * sz) > 64e6) throw new Error("This Qubicle model is too large or damaged.");
      var voxels = new Map();
      var put = function (i, z, where) {
        if (!u8[where + 3]) return;
        if (i >= sx * sy) throw new Error("Damaged Qubicle data.");
        var rgb = format === 0 ? [u8[where], u8[where + 1], u8[where + 2]] : [u8[where + 2], u8[where + 1], u8[where]];
        voxels.set((i % sx) + "," + Math.floor(i / sx) + "," + z, rgb);
        if (voxels.size > LIMIT) throw new Error("This model has too many blocks.");
      };
      for (var z = 0; z < sz; z++) {
        if (!compressed) { need(sx * sy * 4); for (var k = 0; k < sx * sy; k++, at += 4) put(k, z, at); continue; }
        for (var i = 0; ; ) {
          var where = at, v = u32();
          if (v === 6) break;
          if (v === 2) {
            var run = u32(), color = at; u32();
            if (run > sx * sy - i) throw new Error("Damaged Qubicle data.");
            while (run--) put(i++, z, color);
          } else put(i++, z, where);
        }
      }
      parts.push({ voxels: voxels, mirror: axis === 0, place: (function (ox, oy, oz, flip) { return function (p) { var zz = p[2] + oz; return [p[0] + ox, p[1] + oy, flip ? -zz : zz]; }; })(px, py, pz, axis === 0) });
    }
    return parts;
  }
  window.ConvertVoxels = function (buffer, ext, target) {
    var u8 = new Uint8Array(buffer), parts = ext === "binvox" ? binvox(u8) : qubicle(u8);
    var verts = [], seen = new Map(), faces = [];
    parts.forEach(function (part) {
      part.voxels.forEach(function (color, key) {
        var c = key.split(",").map(Number);
        SIDES.forEach(function (side) {
          var n = side[0];
          if (part.voxels.has((c[0] + n[0]) + "," + (c[1] + n[1]) + "," + (c[2] + n[2]))) return;
          var ids = side[1].map(function (o) {
            var p = part.place([c[0] + o[0], c[1] + o[1], c[2] + o[2]]).map(function (x) { return Number(x.toFixed(6)); }), k = p.join(" ");
            var id = seen.get(k);
            if (id === undefined) { id = verts.length; verts.push(p); seen.set(k, id); }
            return id;
          });
          if (part.mirror) ids.reverse();
          faces.push({ v: ids, color: color });
          if (faces.length > FACES) throw new Error("This model's surface is too detailed to convert here.");
        });
      });
    });
    if (!faces.length) throw new Error("This voxel file is empty.");
    if (target === "obj") return ["# surface of a voxel model"].concat(verts.map(function (p) { return "v " + p.join(" "); }), faces.map(function (f) { return "f " + f.v.map(function (i) { return i + 1; }).join(" "); })).join("\n") + "\n";
    if (target === "ply") return ["ply", "format ascii 1.0", "element vertex " + verts.length, "property float x", "property float y", "property float z", "element face " + faces.length, "property list uchar int vertex_indices", "property uchar red", "property uchar green", "property uchar blue", "end_header"].concat(verts.map(function (p) { return p.join(" "); }), faces.map(function (f) { return "4 " + f.v.join(" ") + " " + (f.color || [200, 200, 200]).join(" "); })).join("\n") + "\n";
    var out = new DataView(new ArrayBuffer(84 + faces.length * 100)), o = 84;
    out.setUint32(80, faces.length * 2, true);
    faces.forEach(function (f) {
      [[0, 1, 2], [0, 2, 3]].forEach(function (tri) {
        var a = verts[f.v[tri[0]]], b = verts[f.v[tri[1]]], c = verts[f.v[tri[2]]];
        var x = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], y = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
        var n = [x[1] * y[2] - x[2] * y[1], x[2] * y[0] - x[0] * y[2], x[0] * y[1] - x[1] * y[0]], len = Math.hypot(n[0], n[1], n[2]) || 1;
        n.map(function (v) { return v / len; }).concat(a, b, c).forEach(function (v, k) { out.setFloat32(o + k * 4, v, true); });
        o += 50;
      });
    });
    return out.buffer;
  };
})();
