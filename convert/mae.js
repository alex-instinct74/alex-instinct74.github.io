// Schrödinger Maestro structures (.mae, .maegz) to SDF.
(function () {
  var fail = function (m) { throw new Error(m); };
  var damaged = "This Maestro file is damaged or cut off.";
  var ELEMENTS = "* H He Li Be B C N O F Ne Na Mg Al Si P S Cl Ar K Ca Sc Ti V Cr Mn Fe Co Ni Cu Zn Ga Ge As Se Br Kr Rb Sr Y Zr Nb Mo Tc Ru Rh Pd Ag Cd In Sn Sb Te I Xe Cs Ba La Ce Pr Nd Pm Sm Eu Gd Tb Dy Ho Er Tm Yb Lu Hf Ta W Re Os Ir Pt Au Hg Tl Pb Bi Po At Rn Fr Ra Ac Th Pa U Np Pu Am Cm Bk Cf Es Fm Md No Lr Rf Db Sg Bh Hs Mt Ds Rg Cn Nh Fl Mc Lv Ts Og".split(" ");

  function tokens(text) {
    var re = /\s+|#[^#\n]*#?|"((?:[^"\\]|\\.)*)"|([^\s"#][^\s]*)/g, out = [], m, last = 0;
    while ((m = re.exec(text))) {
      if (m.index !== last) fail(damaged);
      last = re.lastIndex;
      if (m[1] !== undefined) out.push({ q: true, v: m[1].replace(/\\(.)/g, "$1") });
      else if (m[2] !== undefined) out.push({ q: false, v: m[2] });
    }
    if (last !== text.length) fail(damaged);
    return out;
  }

  function parse(text) {
    var t = tokens(text), i = 0, cts = [];
    var isSym = function (s) { return i < t.length && !t[i].q && t[i].v === s; };
    var next = function () { if (i >= t.length) fail(damaged); return t[i++]; };
    var expect = function (s) { var x = next(); if (x.q || x.v !== s) fail(damaged); };
    var value = function () { var x = next(); return !x.q && x.v === "<>" ? null : x.v; };
    var names = function () { var n = []; while (!isSym(":::")) n.push(next().v.replace(/\\/g, "")); i++; return n; };
    function block(depth) {
      if (depth > 8) fail(damaged);
      expect("{");
      var b = { props: {}, sub: {} }, keys = [];
      while (i < t.length && !t[i].q && /^[birs]_/.test(t[i].v)) keys.push(next().v.replace(/\\/g, ""));
      if (keys.length) { expect(":::"); keys.forEach(function (k) { b.props[k] = value(); }); }
      while (!isSym("}")) {
        var name = next().v, m = /^([A-Za-z0-9_]+)\[(\d+)\]$/.exec(name);
        if (m) {
          expect("{");
          var cols = names(), n = Number(m[2]), rows = [];
          if (n > 2e6 || n * (cols.length + 1) > t.length) fail(damaged);
          for (var r = 0; r < n; r++) {
            value();
            var row = {};
            for (var c = 0; c < cols.length; c++) row[cols[c]] = value();
            rows.push(row);
          }
          expect(":::"); expect("}");
          b.sub[m[1]] = rows;
        } else b.sub[name] = block(depth + 1);
      }
      i++;
      return b;
    }
    while (i < t.length) {
      if (isSym("{")) { block(0); continue; }   // the version header has no name
      var name = next().v, b = block(0);
      if (name === "f_m_ct") cts.push(b);
    }
    if (!cts.length) fail("This file holds no Maestro structures.");
    return cts;
  }

  var pad = function (s, n) { s = String(s); while (s.length < n) s = " " + s; return s; };
  var num = function (v) { var x = Number(v); if (v === null || v === "" || !isFinite(x)) fail(damaged); return x; };

  function molfile(ct) {
    var rows = ct.sub.m_atom || [], seen = new Map(), bonds = [], zero = 0;
    var atoms = rows.map(function (a) {
      var z = num(a.i_m_atomic_number), el = ELEMENTS[z > 0 ? z : 0];
      if (el === undefined) fail(damaged);
      return { el: el, x: num(a.r_m_x_coord), y: num(a.r_m_y_coord), z: num(a.r_m_z_coord), charge: Number(a.i_m_formal_charge || 0), iso: Number(a.i_m_isotope || 0) };
    });
    (ct.sub.m_bond || []).forEach(function (b) {
      var p = num(b.i_m_from), q = num(b.i_m_to), order = num(b.i_m_order);
      if (!(p >= 1 && q >= 1 && p <= atoms.length && q <= atoms.length && p !== q) || [0, 1, 2, 3].indexOf(order) < 0) fail(damaged);
      var key = Math.min(p, q) + "-" + Math.max(p, q), had = seen.get(key);
      if (had !== undefined) { if (had !== order) fail(damaged); return; }   // some writers list both directions
      seen.set(key, order);
      // SDF has no zero-order bond; "any" (8) keeps the link without claiming it is covalent
      if (!order) { zero++; order = 8; }
      bonds.push([p, q, order]);
    });
    var title = (ct.props.s_m_title || "").replace(/[\r\n]+/g, " ").slice(0, 80);
    var out = [title, "  converted from MAE    3D", ""], charged = [], iso = [];
    atoms.forEach(function (a, i) { if (a.charge) charged.push([i + 1, a.charge]); if (a.iso > 0) iso.push([i + 1, a.iso]); });
    var f = function (v) { return v.toFixed(4); };
    if (atoms.length <= 999 && bonds.length <= 999 && atoms.every(function (a) { return [a.x, a.y, a.z].every(function (v) { return f(v).length <= 10; }); })) {
      out.push(pad(atoms.length, 3) + pad(bonds.length, 3) + "  0  0  0  0  0  0  0  0999 V2000");
      atoms.forEach(function (a) { out.push(pad(f(a.x), 10) + pad(f(a.y), 10) + pad(f(a.z), 10) + " " + (a.el + "  ").slice(0, 3) + " 0  0  0  0  0  0  0  0  0  0  0  0"); });
      bonds.forEach(function (b) { out.push(pad(b[0], 3) + pad(b[1], 3) + pad(b[2], 3) + "  0"); });
      [["M  CHG", charged], ["M  ISO", iso]].forEach(function (g) {
        for (var k = 0; k < g[1].length; k += 8) {
          var part = g[1].slice(k, k + 8);
          out.push(g[0] + pad(part.length, 3) + part.map(function (p) { return pad(p[0], 4) + pad(p[1], 4); }).join(""));
        }
      });
    } else {
      out.push("  0  0  0     0  0            999 V3000", "M  V30 BEGIN CTAB", "M  V30 COUNTS " + atoms.length + " " + bonds.length + " 0 0 0", "M  V30 BEGIN ATOM");
      atoms.forEach(function (a, i) { out.push("M  V30 " + (i + 1) + " " + a.el + " " + f(a.x) + " " + f(a.y) + " " + f(a.z) + " 0" + (a.charge ? " CHG=" + a.charge : "") + (a.iso > 0 ? " MASS=" + a.iso : "")); });
      out.push("M  V30 END ATOM", "M  V30 BEGIN BOND");
      bonds.forEach(function (b, i) { out.push("M  V30 " + (i + 1) + " " + b[2] + " " + b[0] + " " + b[1]); });
      out.push("M  V30 END BOND", "M  V30 END CTAB");
    }
    out.push("M  END");
    var data = function (k, v) { out.push("> <" + k.replace(/[<>\r\n]/g, "") + ">", String(v).replace(/\r/g, "").replace(/\n(\s*\n)+/g, "\n").replace(/^\$\$\$\$/gm, " $$$$$$$$"), ""); };
    Object.keys(ct.props).forEach(function (k) { if (k !== "s_m_title" && ct.props[k] !== null && ct.props[k] !== "") data(k, ct.props[k]); });
    if (zero) data("zero_order_bonds_written_as_any", zero);
    out.push("$$$$");
    return out.join("\n");
  }

  window.ConvertMae = async function (file) {
    if (file.size > 64 * 1048576) fail("Maestro files are limited to 64 MB.");
    var bytes = new Uint8Array(await file.arrayBuffer());
    if (bytes[0] === 0x1f && bytes[1] === 0x8b) {
      // Maestro writers often append an empty gzip member, which the browser's decompressor rejects as trailing data
      var empty = function (e) { return e > 20 && bytes[e - 20] === 0x1f && bytes[e - 19] === 0x8b && bytes[e - 18] === 8 && bytes[e - 17] === 0 && bytes[e - 10] === 3 && bytes.subarray(e - 9, e).every(function (v) { return !v; }); };
      while (empty(bytes.length)) bytes = bytes.subarray(0, bytes.length - 20);
      var reader = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip")).getReader(), parts = [], total = 0;
      try {
        for (;;) {
          var step = await reader.read();
          if (step.done) break;
          total += step.value.length;
          if (total > 128 * 1048576) { reader.cancel(); break; }
          parts.push(step.value);
        }
      } catch (e) { fail(damaged); }
      if (total > 128 * 1048576) fail("This file unpacks to more than 128 MB.");
      bytes = new Uint8Array(await new Blob(parts).arrayBuffer());
    }
    var text = new TextDecoder().decode(bytes);
    if (!/s_m_m2io_version|f_m_ct/.test(text.slice(0, 4000))) fail("This isn't a Maestro structure file.");
    return new Blob([parse(text).map(molfile).join("\n") + "\n"], { type: "chemical/x-mdl-sdfile" });
  };
})();
