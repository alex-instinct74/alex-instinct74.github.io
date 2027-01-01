// MDL reaction files (.rxn, V2000 and V3000): each reactant, product and agent as a record in one SDF.
(function () {
  var fail = function (m) { throw new Error(m); };
  var damaged = "This reaction file is damaged or cut off.";

  window.ConvertRxn = async function (file) {
    if (file.size > 16 * 1048576) fail("Reaction files are limited to 16 MB.");
    var lines = (await file.text()).replace(/^\uFEFF/, "").split(/\r\n|\r|\n/);
    var head = /^\$RXN(\s+V3000)?\s*$/.exec(lines[0] || "");
    if (!head) fail("This isn't an MDL reaction (.rxn) file.");
    var title = (lines[1] || "").trim(), records = [], i, roles = ["reactant", "product", "agent"], counts;

    var add = function (role, name, block) {
      records.push([name, "  converted from RXN", ""].concat(block, ["> <ROLE>", role, ""], title ? ["> <REACTION>", title, ""] : [], ["$$$$"]).join("\n"));
    };

    if (!head[1]) {
      var c = lines[4] || "";
      // fixed, right-aligned 3-character fields: a shifted line would silently put molecules in the wrong role
      var fields = [c.slice(0, 3), c.slice(3, 6), c.slice(6, 9)];
      if (!/^[ \d]{2}\d$/.test(fields[0]) || !/^[ \d]{2}\d$/.test(fields[1]) || !(fields[2].trim() === "" || /^[ \d]{2}\d$/.test(fields[2]))) fail("This reaction file's molecule counts line is malformed, so roles can't be assigned reliably.");
      counts = fields.map(Number);
      i = 5;
      roles.forEach(function (role, r) {
        for (var k = 0; k < counts[r]; k++) {
          while (i < lines.length && !lines[i].trim()) i++;
          if ((lines[i] || "").trim() !== "$MOL") fail(damaged);
          var start = i + 1, end = start;
          while (end < lines.length && !/^M {2}END/.test(lines[end])) { if (lines[end] === "$MOL") fail(damaged); end++; }
          if (end >= lines.length || end < start + 4) fail(damaged);
          add(role, lines[start].trim(), lines.slice(start + 3, end + 1));
          i = end + 1;
        }
      });
      if (lines.slice(i).some(function (l) { return l.trim() === "$MOL"; })) fail("This file holds more molecules than its header says.");
    } else {
      var at = lines.findIndex(function (l) { return /^M {2}V30 COUNTS /.test(l); });
      if (at < 0) fail(damaged);
      counts = lines[at].replace(/^M {2}V30 COUNTS\s+/, "").trim().split(/\s+/).map(Number);
      var role = null, ctab = null, got = [0, 0, 0];
      for (i = at + 1; i < lines.length; i++) {
        var l = lines[i], m = /^M {2}V30 (BEGIN|END) (REACTANT|PRODUCT|AGENT|CTAB)\s*$/.exec(l);
        if (m && m[2] !== "CTAB") { role = m[1] === "BEGIN" ? m[2].toLowerCase() : null; continue; }
        if (m && m[1] === "BEGIN") { if (!role || ctab) fail(damaged); ctab = [l]; continue; }
        if (ctab) {
          ctab.push(l);
          if (m) { got[roles.indexOf(role)]++; add(role, "", ["  0  0  0     0  0            999 V3000"].concat(ctab, ["M  END"])); ctab = null; }
        }
      }
      if (ctab || got.some(function (n, r) { return n !== (counts[r] || 0); })) fail(damaged);
    }
    if (!records.length) fail("This reaction file holds no molecules.");
    return new Blob([records.join("\n") + "\n"], { type: "chemical/x-mdl-sdfile" });
  };
})();
