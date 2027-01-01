// Tableau workbooks and data sources (.twb .tds .twbx .tdsx): field list, outline and packaged data files.
(function () {
  var cell = function (s) {
    s = s == null ? "" : String(s);
    if (/^[=+\-@\t]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s)) s = "'" + s;
    return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  };
  var kids = function (el, name) { return Array.from(el.children).filter(function (c) { return c.localName === name; }); };
  var bare = function (s) { return (s || "").replace(/^\[|\]$/g, "").replace(/\]\]/g, "]"); };
  var text = function (el, name) { var c = kids(el, name)[0]; return c ? c.textContent : ""; };
  // newer files wrap some elements in feature flags, e.g. <_.fcp.ObjectModelX...true...relation>
  var deep = function (el, name) { return Array.from(el.getElementsByTagName("*")).filter(function (c) { var t = c.tagName; return t === name || (t.indexOf("_.fcp.") === 0 && t.indexOf(".false...") < 0 && t.slice(-name.length - 3) === "..." + name); }); };

  function parseXml(s) {
    if (/<!DOCTYPE|<!ENTITY/i.test(s)) throw new Error("This file has a document type declaration, which Tableau files don't use.");
    var doc = new DOMParser().parseFromString(s, "application/xml");
    if (doc.getElementsByTagName("parsererror").length) throw new Error("This Tableau file is damaged (the XML doesn't parse).");
    var root = doc.documentElement;
    if (root.localName !== "workbook" && root.localName !== "datasource") throw new Error("This isn't a Tableau workbook or data source.");
    return root;
  }

  function datasource(ds) {
    var fields = new Map();
    var get = function (name) {
      if (!fields.has(name)) fields.set(name, { name: bare(name), caption: "", datatype: "", role: "", type: "", formula: "", sourceColumn: "", sourceTable: "", hidden: false });
      return fields.get(name);
    };
    deep(ds, "metadata-record").forEach(function (m) {
      if (m.getAttribute("class") !== "column") return;
      var name = text(m, "local-name");
      if (!name) return;
      var f = get(name);
      f.datatype = text(m, "local-type");
      f.sourceColumn = text(m, "remote-name");
      f.sourceTable = bare(text(m, "parent-name"));
    });
    kids(ds, "column").forEach(function (c) {
      var name = c.getAttribute("name");
      if (!name) return;
      var f = get(name), calc = kids(c, "calculation")[0];
      ["caption", "datatype", "role", "type"].forEach(function (a) { if (c.hasAttribute(a)) f[a] = c.getAttribute(a); });
      if (calc && calc.hasAttribute("formula")) f.formula = calc.getAttribute("formula");
      if (c.getAttribute("hidden") === "true") f.hidden = true;
    });
    var connections = deep(ds, "connection").filter(function (c) { return c.getAttribute("class") !== "federated"; }).map(function (c) {
      var o = {};
      ["class", "server", "port", "dbname", "schema", "filename", "directory", "username"].forEach(function (a) { if (c.getAttribute(a)) o[a] = c.getAttribute(a); });
      return o;
    }).filter(function (o) { return o.class; });
    var seen = new Set(), tables = [];
    deep(ds, "relation").forEach(function (r) {
      var kind = r.getAttribute("type"), o = {};
      if (kind === "table") o = { name: r.getAttribute("name") || "", table: r.getAttribute("table") || "" };
      else if (kind === "text") o = { name: r.getAttribute("name") || "", sql: r.textContent };
      else return;
      var key = JSON.stringify(o);
      if (!seen.has(key)) { seen.add(key); tables.push(o); }
    });
    return { name: ds.getAttribute("name") || ds.getAttribute("formatted-name") || "", caption: ds.getAttribute("caption") || "", connections: connections, tables: tables, fields: Array.from(fields.values()) };
  }

  function outline(root) {
    var list = function (group, item) {
      var g = kids(root, group)[0];
      return g ? kids(g, item).map(function (x) { return x.getAttribute("name") || ""; }) : [];
    };
    var wrap = kids(root, "datasources")[0];
    var sources = root.localName === "datasource" ? [root] : wrap ? kids(wrap, "datasource") : [];
    return {
      kind: root.localName === "workbook" ? "workbook" : "data source",
      version: root.getAttribute("version") || "",
      build: root.getAttribute("source-build") || "",
      worksheets: list("worksheets", "worksheet"),
      dashboards: list("dashboards", "dashboard"),
      datasources: sources.map(datasource)
    };
  }

  window.ConvertTableau = async function (file, target) {
    var ext = file.name.split(".").pop().toLowerCase();
    if (file.size > 150 * 1048576) throw new Error("Tableau files are limited to 150 MB.");
    var xml, data = [];
    if (ext === "twbx" || ext === "tdsx") {
      var zip;
      try { zip = await window.JSZip.loadAsync(await file.arrayBuffer()); }
      catch (e) { throw new Error("This packaged Tableau file is damaged or isn't a ZIP package."); }
      var entries = Object.values(zip.files).filter(function (f) { return !f.dir; });
      if (entries.length > 5000) throw new Error("This package has too many files.");
      var want = ext === "twbx" ? /\.twb$/i : /\.tds$/i;
      var main = entries.filter(function (f) { return want.test(f.name); }).sort(function (a, b) { return a.name.split("/").length - b.name.split("/").length; })[0];
      if (!main) throw new Error("There's no Tableau document inside this package.");
      if (main._data && main._data.uncompressedSize > 40 * 1048576) throw new Error("The Tableau document in this package is too large.");
      xml = await main.async("string");
      data = entries.filter(function (f) { return f !== main && !/(^|\/)TwbxExternalCache\//i.test(f.name) && !/(^|\/)__MACOSX\//.test(f.name); });
    } else {
      if (file.size > 40 * 1048576) throw new Error("Tableau documents are limited to 40 MB.");
      xml = await file.text();
    }
    var root = parseXml(xml);

    if (target === "zip") {
      if (!data.length) throw new Error("This package has no data or image files inside, only the document itself.");
      var out = new window.JSZip(), total = 0;
      for (var i = 0; i < data.length; i++) {
        var bytes = await data[i].async("uint8array");
        total += bytes.length;
        if (total > 300 * 1048576) throw new Error("The packaged files are larger than 300 MB.");
        out.file(data[i].name.replace(/\\/g, "/").split("/").filter(function (p) { return p && p !== "." && p !== ".."; }).join("/"), bytes);
      }
      return out.generateAsync({ type: "blob", compression: "DEFLATE" });
    }

    var doc = outline(root);
    if (target === "json") return new Blob([JSON.stringify(doc, null, 2)], { type: "application/json" });
    var head = ["datasource", "field", "caption", "datatype", "role", "type", "formula", "source_table", "source_column", "hidden"], rows = [head];
    doc.datasources.forEach(function (d) {
      d.fields.forEach(function (f) { rows.push([d.caption || d.name, f.name, f.caption, f.datatype, f.role, f.type, f.formula, f.sourceTable, f.sourceColumn, f.hidden ? "yes" : ""]); });
    });
    if (rows.length === 1) throw new Error("No fields are listed in this file.");
    return new Blob([rows.map(function (r) { return r.map(cell).join(","); }).join("\r\n") + "\r\n"], { type: "text/csv" });
  };
})();
