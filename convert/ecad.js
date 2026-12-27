// Circuit design files: Eagle schematics and boards (.sch, .brd) and legacy KiCad schematics.
// Produces a parts list from a schematic and a placement list from a board. No drawing.
(function () {
  var cell = function (s) {
    s = String(s);
    if (/^[=+@]/.test(s) || /^-(?![\d.])/.test(s)) s = "'" + s;
    return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  };
  var table = function (head, rows) {
    rows.sort(function (a, b) { return String(a[0]).localeCompare(String(b[0]), "en", { numeric: true }); });
    return [head].concat(rows.map(function (r) { return r.map(cell).join(","); })).join("\r\n") + "\r\n";
  };
  function kicad(text) {
    var seen = new Map();
    text.split(/^\$Comp\s*$/m).slice(1).forEach(function (block) {
      block = block.split(/^\$EndComp\s*$/m)[0];
      var link = /^L\s+(\S+)\s+(\S+)/m.exec(block);
      if (!link) return;
      var fields = {};
      var re = /^F\s+(\d+)\s+"((?:[^"\\]|\\.)*)"/gm, m;
      while ((m = re.exec(block))) fields[m[1]] = m[2].replace(/\\(.)/g, "$1");
      var ref = fields[0] || link[2];
      // power symbols and flags are not parts
      if (ref[0] === "#" || seen.has(ref)) return;
      seen.set(ref, [ref, fields[1] || "", fields[2] || "", link[1]]);
    });
    if (!seen.size) throw new Error("This schematic page has no parts (they may be on its sub-sheets).");
    return table("reference,value,footprint,symbol", Array.from(seen.values()));
  }
  // returns { kind: "parts" | "placement", csv }
  window.ConvertEcad = function (text, ext) {
    if (ext === "sch" && /^\uFEFF?EESchema Schematic File/.test(text)) return { kind: "parts", csv: kicad(text) };
    if (!/<eagle[\s>]/.test(text.slice(0, 4000))) throw new Error(ext === "sch" ? "Only Eagle (version 6 or newer) and older KiCad schematics are supported." : "Only Eagle boards saved by version 6 or newer are supported.");
    var doc = new DOMParser().parseFromString(text.replace(/<!DOCTYPE[^>]*>/, ""), "application/xml");
    if (doc.getElementsByTagName("parsererror").length) throw new Error("This Eagle file is damaged.");
    var all = function (node, path) { return Array.from(node.querySelectorAll(path)); };
    var board = doc.querySelector("eagle > drawing > board");
    if (board) {
      var placed = all(board, ":scope > elements > element").map(function (e) {
        var rot = /^(S?)(M?)R([\d.]+)$/.exec(e.getAttribute("rot") || "R0") || ["", "", "", "0"];
        return [e.getAttribute("name"), e.getAttribute("value") || "", e.getAttribute("package") || "", e.getAttribute("x"), e.getAttribute("y"), rot[3], rot[2] ? "bottom" : "top"];
      });
      if (!placed.length) throw new Error("This board has no parts placed on it.");
      return { kind: "placement", csv: table("reference,value,package,x_mm,y_mm,rotation,side", placed) };
    }
    var sch = doc.querySelector("eagle > drawing > schematic");
    if (!sch) throw new Error("This Eagle file holds a parts library, not a schematic or board.");
    var packages = new Map(), key = function () { return JSON.stringify(Array.from(arguments)); };
    all(sch, ":scope > libraries > library").forEach(function (lib) {
      var name = lib.getAttribute("name"), urn = lib.getAttribute("urn") || "";
      all(lib, ":scope > devicesets > deviceset").forEach(function (set) {
        all(set, ":scope > devices > device").forEach(function (dev) {
          packages.set(key(name, urn, set.getAttribute("name"), dev.getAttribute("name") || ""), dev.getAttribute("package") || "");
        });
      });
    });
    var parts = [];
    all(sch, ":scope > parts > part").forEach(function (p) {
      var lib = p.getAttribute("library"), set = p.getAttribute("deviceset"), dev = p.getAttribute("device") || "";
      var pack = packages.get(key(lib, p.getAttribute("library_urn") || "", set, dev));
      if (!pack) return; // supply symbols and drawing frames have no physical package
      var tech = p.getAttribute("technology") || "";
      var full = (set.indexOf("*") >= 0 ? set.replace("*", tech) : set + tech);
      full = full.indexOf("?") >= 0 ? full.replace("?", dev) : full + dev;
      parts.push([p.getAttribute("name"), p.getAttribute("value") || full, pack, lib, full]);
    });
    if (!parts.length) throw new Error("This schematic has no physical parts.");
    return { kind: "parts", csv: table("reference,value,package,library,device", parts) };
  };
})();
