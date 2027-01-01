// Phred PHD base-call files (.phd, .phd1, name.phd.1) to FASTA, FASTQ or a per-base table.
(function () {
  var fail = function (m) { throw new Error(m); };
  var cell = function (v) { v = String(v); if (/^[=+\-@\t]/.test(v) && !/^-?\d+$/.test(v) && v !== "-") v = "'" + v; return /[",\r\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };

  function parse(text) {
    var lines = text.replace(/^\uFEFF/, "").split(/\r\n|\r|\n/), reads = [], cur = null, dna = false, done = false;
    for (var i = 0; i < lines.length; i++) {
      var l = lines[i].trim(), m = /^BEGIN_SEQUENCE\s+(.+)$/.exec(l);
      if (m) {
        if (cur) fail("A read in this PHD file is missing its END_SEQUENCE line, so the file is damaged or cut off.");
        // a trailing number after the read name is the PHD version
        cur = { id: m[1].replace(/\s+\d+$/, "").trim().replace(/\s+/g, "_"), bases: [] }; done = false;
      } else if (!cur) continue;
      else if (l === "BEGIN_DNA") dna = true;
      else if (l === "END_DNA") { dna = false; done = true; }
      else if (/^END_SEQUENCE(\s|$)/.test(l)) {
        if (dna || !done) fail("A read in this PHD file has no complete base-call block.");
        reads.push(cur); cur = null;
      } else if (dna && l) {
        var p = l.split(/\s+/);
        if (p[0].length !== 1 || !/^[A-Za-z*\-]$/.test(p[0]) || !/^-?\d+$/.test(p[1] || "")) fail("This PHD file has a damaged base call (line " + (i + 1) + ").");
        cur.bases.push({ base: p[0], quality: Number(p[1]), peak: /^\d+$/.test(p[2] || "") ? p[2] : "" });
      }
    }
    if (cur) fail("This PHD file is cut off (the last read has no END_SEQUENCE).");
    if (!reads.length) fail("This isn't a Phred PHD base-call file.");
    return reads;
  }

  window.ConvertPhd = async function (file, target) {
    if (file.size > 64 * 1048576) fail("PHD files are limited to 64 MB.");
    var reads = parse(await file.text()), out = [];
    if (target === "csv") {
      out.push("read,position,base,quality,trace_peak");
      reads.forEach(function (r) { r.bases.forEach(function (b, i) { out.push([cell(r.id), i + 1, cell(b.base), b.quality, b.peak].join(",")); }); });
      return new Blob([out.join("\n") + "\n"], { type: "text/csv" });
    }
    if (reads.some(function (r) { return !r.bases.length; })) fail("A read in this file has no base calls. Choose CSV.");
    reads.forEach(function (r) {
      var seq = r.bases.map(function (b) { return b.base; }).join("");
      if (target === "fasta") { out.push(">" + r.id, seq.replace(/.{1,70}(?=.)/g, "$&\n")); return; }
      if (r.bases.some(function (b) { return b.quality < 0 || b.quality > 93; })) fail("Some quality values can't be written as FASTQ (outside 0 to 93). Use FASTA or CSV.");
      out.push("@" + r.id, seq, "+", r.bases.map(function (b) { return String.fromCharCode(33 + b.quality); }).join(""));
    });
    return new Blob([out.join("\n") + "\n"], { type: "text/plain" });
  };
})();
