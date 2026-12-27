// Astronomy tables: VOTable (.vot, .votable) and Astropy ECSV (.ecsv) to plain CSV.
(function () {
  var cell = function (s) {
    s = String(s);
    if (/^[=+\-@]/.test(s) && !/^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/.test(s) && !/^[+-](Inf|inf|nan)/.test(s)) s = "'" + s;
    return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  };
  var named = function (el, name) { return Array.from(el.getElementsByTagNameNS("*", name)); };
  var SIZE = { boolean: 1, unsignedByte: 1, short: 2, int: 4, long: 8, char: 1, unicodeChar: 2, float: 4, double: 8, floatComplex: 8, doubleComplex: 16 };
  function decode(table, fields, stream, v2) {
    if (!stream || stream.getAttribute("href")) throw new Error("This VOTable keeps its data in a separate file or link, which isn't fetched.");
    var bin = atob(stream.textContent.replace(/\s+/g, "")), u8 = Uint8Array.from(bin, function (c) { return c.charCodeAt(0); }), d = new DataView(u8.buffer), at = 0, rows = [];
    var need = function (n) { if (at + n > u8.length) throw new Error("This VOTable's binary data is cut off."); };
    var spec = fields.map(function (f) {
      var type = f.getAttribute("datatype"), shape = (f.getAttribute("arraysize") || "").trim();
      if (!SIZE[type] && type !== "bit") throw new Error("This VOTable uses a data type that isn't supported.");
      var variable = shape.indexOf("*") >= 0, count = 1;
      // writers disagree on what the length prefix counts for these, so don't guess
      if (variable && /x/.test(shape)) throw new Error("This binary VOTable has a variable-size multi-dimensional column, which tools encode in different ways. Save it as TABLEDATA and try again.");
      if (shape && !variable) count = shape.split("x").reduce(function (n, x) { return n * Number(x); }, 1);
      if (!(count >= 0 && count < 1e7)) throw new Error("This VOTable has a damaged column size.");
      return { type: type, variable: variable, count: count };
    });
    var number = function (type) {
      var o = at; at += SIZE[type];
      if (type === "unsignedByte") return u8[o];
      if (type === "short") return d.getInt16(o);
      if (type === "int") return d.getInt32(o);
      if (type === "long") return d.getBigInt64(o).toString();
      if (type === "float") return Number(d.getFloat32(o).toPrecision(9));
      return d.getFloat64(o);
    };
    while (at < u8.length) {
      var nulls = null;
      if (v2) { var n = Math.ceil(spec.length / 8); need(n); nulls = u8.subarray(at, at + n); at += n; }
      var row = spec.map(function (s, i) {
        var count = s.count;
        if (s.variable) { need(4); count = d.getUint32(at); at += 4; }
        var value;
        if (s.type === "bit") {
          var bytes = Math.ceil(count / 8); need(bytes);
          value = !s.variable && s.count === 1 ? String(u8[at] ? 1 : 0) : Array.from({ length: count }, function (_, k) { return (u8[at + (k >> 3)] >> (7 - (k & 7))) & 1; }).join(" "); at += bytes;
        } else {
          need(count * SIZE[s.type]);
          if (s.type === "char" || s.type === "unicodeChar") {
            var raw = u8.subarray(at, at + count * SIZE[s.type]); at += raw.length;
            value = new TextDecoder(s.type === "char" ? "utf-8" : "utf-16be").decode(raw).split("\0")[0];
          } else if (s.type === "boolean") {
            value = Array.from(u8.subarray(at, at + count), function (b) { var c = String.fromCharCode(b); return /[Tt1]/.test(c) ? "true" : /[Ff0]/.test(c) ? "false" : ""; }).join(" "); at += count;
          } else {
            var complex = /Complex$/.test(s.type), part = complex ? s.type.replace("Complex", "") : s.type, list = [];
            for (var k = 0; k < count * (complex ? 2 : 1); k++) list.push(number(part));
            value = list.join(" ");
          }
        }
        return nulls && (nulls[i >> 3] & (128 >> (i & 7))) ? "" : value;
      });
      rows.push(row);
      if (rows.length * spec.length > 4000000) throw new Error("This table is too large for one CSV.");
    }
    return rows;
  }
  // returns [{ name, text }] with one entry per table
  window.ConvertVot = function (text) {
    var doc = new DOMParser().parseFromString(text, "application/xml"), root = doc.documentElement;
    if (doc.getElementsByTagName("parsererror").length || !root || root.localName !== "VOTABLE") throw new Error("This is not a VOTable file.");
    var out = [];
    named(root, "TABLE").forEach(function (table) {
      var fields = Array.from(table.children).filter(function (c) { return c.localName === "FIELD"; });
      var data = named(table, "DATA")[0];
      if (!fields.length || !data) return;
      var kind = data.firstElementChild, rows;
      if (!kind) return;
      if (kind.localName === "TABLEDATA") rows = named(kind, "TR").map(function (tr) {
        var cells = named(tr, "TD").map(function (td) { return td.textContent; });
        if (cells.length !== fields.length) throw new Error("A row doesn't match the table's columns.");
        return cells;
      });
      else if (kind.localName === "BINARY" || kind.localName === "BINARY2") rows = decode(table, fields, named(kind, "STREAM")[0], kind.localName === "BINARY2");
      else throw new Error("This VOTable stores its rows as " + kind.localName + ", which isn't supported.");
      // a column can declare a stand-in value for "no data"
      var missing = fields.map(function (f) { var v = named(f, "VALUES")[0]; return v ? v.getAttribute("null") : null; });
      rows = rows.map(function (r) { return r.map(function (v, i) { return missing[i] !== null && String(v) === missing[i] ? "" : v; }); });
      var head = fields.map(function (f, i) {
        var unit = f.getAttribute("unit");
        return cell((f.getAttribute("name") || f.getAttribute("ID") || "column" + (i + 1)) + (unit ? " (" + unit + ")" : ""));
      });
      out.push([head.join(",")].concat(rows.map(function (r) { return r.map(cell).join(","); })).join("\r\n") + "\r\n");
    });
    if (!out.length) throw new Error("This VOTable holds no table rows (it may be an error message or metadata only).");
    return out.map(function (t, i) { return { name: (out.length > 1 ? "table" + (i + 1) : "table") + ".csv", text: t }; });
  };
  window.ConvertEcsv = function (text) {
    var lines = text.replace(/^\uFEFF/, "").split(/\r\n|\r|\n/);
    if (!/^# %ECSV [\d.]+/.test(lines[0] || "")) throw new Error("This is not an ECSV table.");
    var i = 0, delimiter = " ";
    while (i < lines.length && lines[i][0] === "#") {
      var m = /^#\s*delimiter:\s*(.+?)\s*$/.exec(lines[i]);
      if (m && /,/.test(m[1])) delimiter = ",";
      i++;
    }
    var body = lines.slice(i).join("\n"), rows = [], row = [], value = "", quoted = false, started = false;
    for (var p = 0; p < body.length; p++) {
      var c = body[p];
      if (quoted) {
        if (c === '"') { if (body[p + 1] === '"') { value += '"'; p++; } else quoted = false; }
        else value += c;
      } else if (c === '"' && !value) { quoted = true; started = true; }
      else if (c === delimiter) { row.push(value); value = ""; started = true; }
      else if (c === "\n") { if (started || value) { row.push(value); rows.push(row); } row = []; value = ""; started = false; }
      else { value += c; started = true; }
    }
    if (quoted) throw new Error("This ECSV table has an unfinished quoted value.");
    if (started || value) { row.push(value); rows.push(row); }
    if (!rows.length || rows.some(function (r) { return r.length !== rows[0].length; })) throw new Error("This ECSV table's rows don't match its columns.");
    return rows.map(function (r) { return r.map(cell).join(","); }).join("\r\n") + "\r\n";
  };
})();
