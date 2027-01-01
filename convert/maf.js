// .maf: UCSC Multiple Alignment Format (alignment blocks) or a tab-separated Mutation Annotation Format table.
(function () {
  var cell = function (s) {
    s = String(s);
    if (/^[=+\-@\t]/.test(s) && !/^-?\d+(\.\d+)?([eE][+-]?\d+)?$/.test(s) && !/^[-+][A-Za-z.*\-]*$/.test(s)) s = "'" + s; // gapped sequences start with "-" and must stay intact
    return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  };
  var csv = function (rows) { return new Blob([rows.map(function (r) { return r.map(cell).join(","); }).join("\r\n") + "\r\n"], { type: "text/csv" }); };

  function alignment(lines) {
    var blocks = [], cur = null;
    lines.forEach(function (line, i) {
      if (!line.trim()) { cur = null; return; }
      if (line[0] === "#" || /^(track|browser)\s/.test(line)) return;
      var p = line.trim().split(/\s+/);
      if (p[0] === "a") {
        var score = /(^|\s)score=(\S+)/.exec(line);
        cur = { score: score ? score[2] : "", rows: [] };
        blocks.push(cur);
      } else if (p[0] === "s") {
        if (!cur || p.length !== 7 || !/^\d+$/.test(p[2]) || !/^\d+$/.test(p[3]) || !/^[+-]$/.test(p[4]) || !/^\d+$/.test(p[5])) throw new Error("This MAF alignment has a damaged sequence line (line " + (i + 1) + ").");
        var seq = p[6];
        // some writers pad unaligned stretches with "." instead of "-"; the stated size leaves both out
        if (seq.replace(/-/g, "").length !== Number(p[3]) && seq.replace(/[-.]/g, "").length === Number(p[3])) seq = seq.replace(/\./g, "-");
        if (seq.replace(/-/g, "").length !== Number(p[3])) throw new Error("A sequence doesn't match its stated length (line " + (i + 1) + "), so the file is damaged or cut off.");
        if (cur.rows.length && cur.rows[0].text.length !== p[6].length) throw new Error("The sequences in one alignment block have different lengths (line " + (i + 1) + ").");
        cur.rows.push({ src: p[1], start: p[2], size: p[3], strand: p[4], srcSize: p[5], text: p[6], gapped: seq });
      }
      // "i", "e" and "q" lines carry context and quality, which neither output keeps
    });
    if (!blocks.some(function (b) { return b.rows.length; })) throw new Error("No aligned sequences were found in this MAF file.");
    return blocks;
  }

  window.ConvertMaf = async function (file, target) {
    if (file.size > 80 * 1048576) throw new Error("MAF files are limited to 80 MB.");
    var lines = (await file.text()).replace(/^\uFEFF/, "").split(/\r\n|\r|\n/);
    // UCSC track files may open with "track" or "browser" lines
    var first = lines.findIndex(function (l) { return l.trim() && l[0] !== "#" && !/^(track|browser)\s/.test(l); });
    if (first < 0) throw new Error("This MAF file is empty.");
    var isTable = lines[first].indexOf("\t") >= 0 && lines[first].split("\t").indexOf("Hugo_Symbol") >= 0;

    if (isTable) {
      if (target !== "csv") throw new Error("This .maf is a table of mutations, not a sequence alignment, so it has no sequences for FASTA. Choose CSV.");
      var head = lines[first].split("\t"), rows = [head];
      for (var i = first + 1; i < lines.length; i++) {
        if (!lines[i] || lines[i][0] === "#") continue;
        var r = lines[i].split("\t");
        if (r.length !== head.length) throw new Error("Row " + (i + 1) + " has " + r.length + " columns where the header has " + head.length + ".");
        rows.push(r);
      }
      return csv(rows);
    }

    if (!lines.slice(0, first + 1).some(function (l) { return /^##maf\b/.test(l); }) && !/^a(\s|$)/.test(lines[first])) throw new Error("This isn't a recognized MAF file (alignment or mutation table).");
    var blocks = alignment(lines);
    if (target === "csv") {
      var out = [["block", "score", "source", "start_0_based", "size", "strand", "source_size", "aligned_sequence"]];
      blocks.forEach(function (b, n) { b.rows.forEach(function (s) { out.push([n + 1, b.score, s.src, s.start, s.size, s.strand, s.srcSize, s.text]); }); });
      return csv(out);
    }
    var fa = [];
    blocks.forEach(function (b, n) {
      b.rows.forEach(function (s) {
        fa.push(">block" + (n + 1) + "|" + s.src + " start=" + s.start + " size=" + s.size + " strand=" + s.strand + " srcSize=" + s.srcSize);
        for (var k = 0; k < s.gapped.length; k += 80) fa.push(s.gapped.slice(k, k + 80));
      });
    });
    return new Blob([fa.join("\n") + "\n"], { type: "text/plain" });
  };
})();
