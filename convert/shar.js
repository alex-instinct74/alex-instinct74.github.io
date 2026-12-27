// Unix shell archives (.shar): read the here-documents the script would write. Nothing is executed.
(function () {
  function uudecode(lines) {
    var name = null, out = [];
    for (var i = 0; i < lines.length; i++) {
      var l = lines[i];
      if (name === null) { var m = /^begin [0-7]+ (.+)$/.exec(l); if (m) name = m[1]; continue; }
      if (l === "end") break;
      if (!l) continue;
      var n = (l.charCodeAt(0) - 32) & 63, got = 0;
      for (var k = 1; got < n; k += 4) {
        var v = [0, 1, 2, 3].map(function (j) { return ((l.charCodeAt(k + j) || 32) - 32) & 63; });
        var b = [(v[0] << 2) | (v[1] >> 4), ((v[1] & 15) << 4) | (v[2] >> 2), ((v[2] & 3) << 6) | v[3]];
        for (var j = 0; j < 3 && got < n; j++, got++) out.push(b[j]);
      }
    }
    return name === null ? null : { name: name, data: Uint8Array.from(out) };
  }
  function bytes(s) { var u = new Uint8Array(s.length); for (var i = 0; i < s.length; i++) u[i] = s.charCodeAt(i) & 255; return u; }

  window.ConvertShar = async function (file) {
    if (file.size > 32 * 1024 * 1024) throw new Error("Shell archives are limited to 32 MB.");
    // one character per byte, so file contents come out unchanged
    var u8 = new Uint8Array(await file.arrayBuffer()), parts = [];
    for (var at = 0; at < u8.length; at += 32768) parts.push(String.fromCharCode.apply(null, u8.subarray(at, at + 32768)));
    var lines = parts.join("").split("\n");
    if (lines.length && lines[lines.length - 1] === "") lines.pop();
    var files = new Map();
    for (var i = 0; i < lines.length; i++) {
      var line = lines[i].replace(/\r$/, "");
      if (line.indexOf("<<") < 0 || /^\s*#/.test(line)) continue;
      var cmd = /(?:^|&&|\|\||[;|{]|\bthen\b)\s*(sed|cat|uudecode|gres)\b/.exec(line);
      if (!cmd) continue;
      var here = /<<(-?)\s*(?:'([^']*)'|"([^"]*)"|\\?([^\s'"<>|;&]+))/.exec(line);
      if (!here) continue;
      var stop = here[2] !== undefined ? here[2] : here[3] !== undefined ? here[3] : here[4];
      var rest = line.slice(0, here.index) + " " + line.slice(here.index + here[0].length);
      var prefix = null, skipOne = false;
      var script = /\b(?:sed|gres)\b(?:\s+-e)?\s+(?:'([^']*)'|"([^"]*)"|(s\S+))/.exec(rest);
      if (script) {
        var sub = /^s(.)\^?(.*?)\1\1g?$/.exec(script[1] !== undefined ? script[1] : script[2] !== undefined ? script[2] : script[3]);
        if (sub) { if (sub[2] === ".") skipOne = true; else prefix = sub[2].replace(/\\(.)/g, "$1"); }
        rest = rest.replace(script[0], " ");
      }
      var body = [], j = i + 1;
      for (; j < lines.length; j++) {
        var text = here[1] ? lines[j].replace(/^\t+/, "") : lines[j];
        if (text === stop || text === stop + "\r") break;
        if (skipOne) text = text.slice(1);
        else if (prefix && text.startsWith(prefix)) text = text.slice(prefix.length);
        body.push(text);
      }
      if (j >= lines.length) throw new Error("This shell archive is cut off: a file inside it never ends.");
      i = j;
      var target = /(>>?)\s*(?:'([^']*)'|"([^"]*)"|([^\s'"<>|;&]+))/.exec(rest);
      var entry = null;
      if (cmd[1] === "uudecode" || /\|\s*uudecode\b/.test(rest)) entry = uudecode(body);
      else if (target) entry = { name: target[2] || target[3] || target[4], data: bytes(body.length ? body.join("\n") + "\n" : ""), append: target[1] === ">>" };
      if (!entry) continue;
      var name = entry.name.split("/").filter(function (p) { return p && p !== "." && p !== ".."; }).join("/");
      if (!name || /[$`]/.test(name) || name === "dev/null") continue;
      if (entry.append && files.has(name)) {
        var old = files.get(name), joined = new Uint8Array(old.length + entry.data.length);
        joined.set(old); joined.set(entry.data, old.length); files.set(name, joined);
      } else files.set(name, entry.data);
      if (files.size > 2000) throw new Error("This shell archive holds too many files.");
    }
    if (!files.size) throw new Error("No packed files were found. This looks like an ordinary script, not a shell archive.");
    return Array.from(files, function (f) { return { name: f[0], data: f[1] }; });
  };
})();
