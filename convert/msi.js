// Windows Installer packages (.msi, .msm): read the database tables, unpack the embedded
// cabinets and give every file its real name and folder.
(function () {
  var B64 = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz._";
  var FOLDERS = { ProgramFilesFolder: "Program Files", ProgramFiles64Folder: "Program Files", CommonFilesFolder: "Common Files",
    CommonFiles64Folder: "Common Files", SystemFolder: "System32", System64Folder: "System64", WindowsFolder: "Windows",
    AppDataFolder: "AppData", LocalAppDataFolder: "LocalAppData", CommonAppDataFolder: "ProgramData", FontsFolder: "Fonts",
    DesktopFolder: "Desktop", ProgramMenuFolder: "Start Menu", PersonalFolder: "Documents", TempFolder: "Temp" };
  function streamName(n) {
    var out = "";
    for (var i = 0; i < n.length; i++) {
      var c = n.charCodeAt(i);
      if (c >= 0x3800 && c < 0x4800) { c -= 0x3800; out += B64[c & 63] + B64[(c >> 6) & 63]; }
      else if (c >= 0x4800 && c < 0x4840) out += B64[c - 0x4800];
      else if (c === 0x4840) out += "!";
      else out += n[i];
    }
    return out;
  }
  function le(d, at, size) { var v = 0; for (var i = 0; i < size; i++) v += (d[at + i] || 0) * Math.pow(256, i); return v; }
  function decoder(cp) {
    var label = cp === 65001 ? "utf-8" : cp === 932 ? "shift_jis" : cp === 936 ? "gbk" : cp === 949 ? "euc-kr" : cp === 950 ? "big5" : (cp >= 874 && cp <= 1258) ? "windows-" + cp : "windows-1252";
    try { return new TextDecoder(label); } catch (e) { return new TextDecoder("windows-1252"); }
  }
  function longName(s) { s = s || ""; var at = s.indexOf("|"); return at >= 0 ? s.slice(at + 1) : s; }
  function safe(s) { s = String(s).replace(/[\\\/:*?"<>|\x00-\x1f]/g, "_"); return (s === ".." || !s) ? "_" : s; }

  window.ConvertMsi = async function (file, CFB, unpackCab) {
    if (file.size > 64 * 1024 * 1024) throw new Error("Installer packages are limited to 64 MB.");
    var u8 = new Uint8Array(await file.arrayBuffer()), box;
    if (le(u8, 0, 4) !== 0xE011CFD0) throw new Error("This is not a Windows Installer package.");
    try { box = CFB.read(u8, { type: "array" }); } catch (e) { throw new Error("This installer package is damaged."); }
    var streams = new Map();
    box.FileIndex.forEach(function (f, i) {
      var parts = box.FullPaths[i].split("/");
      if (f.type === 2 && parts.length === 2) streams.set(streamName(f.name), f.content ? (f.content instanceof Uint8Array ? f.content : new Uint8Array(f.content)) : new Uint8Array(0));
    });
    var pool = streams.get("!_StringPool"), sdata = streams.get("!_StringData");
    if (!pool || !sdata) throw new Error("This file has no installer database (a .msp patch or a different kind of file).");
    var text = decoder(le(pool, 0, 2)), refSize = (le(pool, 2, 2) & 0x8000) ? 3 : 2, strings = [""], offset = 0;
    for (var i = 1; i * 4 + 4 <= pool.length; i++) {
      var len = le(pool, i * 4, 2), refs = le(pool, i * 4 + 2, 2);
      if (!len && refs) { i++; len = le(pool, i * 4, 4); }
      strings.push(text.decode(sdata.subarray(offset, offset + len)));
      offset += len;
    }
    // tables are stored column by column
    function readTable(name, cols) {
      var d = streams.get("!" + name);
      if (!d) return [];
      var width = cols.reduce(function (n, c) { return n + c.size; }, 0), count = Math.floor(d.length / width), rows = [], at = 0;
      for (var r = 0; r < count; r++) rows.push({});
      cols.forEach(function (c) {
        for (var r = 0; r < count; r++, at += c.size) {
          var v = le(d, at, c.size);
          rows[r][c.name] = c.str ? (strings[v] || "") : v ? v - (c.size === 4 ? 0x80000000 : 0x8000) : null;
        }
      });
      return rows;
    }
    var schema = {};
    readTable("_Columns", [{ name: "table", str: true, size: refSize }, { name: "number", size: 2 }, { name: "name", str: true, size: refSize }, { name: "type", size: 2 }])
      .forEach(function (c) {
        var t = c.type & 0xffff, str = !!(t & 0x800), size;
        if (str) size = (t & ~0x3000) === 0x900 ? 2 : refSize;
        else size = (t & 0xff) <= 2 ? 2 : 4;
        // a binary column only records that a separate stream exists
        if ((t & ~0x3000) === 0x900) str = false;
        (schema[c.table] = schema[c.table] || [])[c.number - 1] = { name: c.name, str: str, size: size };
      });
    function table(name) { return schema[name] ? readTable(name, schema[name]) : []; }
    var files = table("File");
    if (!files.length) throw new Error("This installer package does not list any files to extract.");
    var dirs = new Map(table("Directory").map(function (d) { return [d.Directory, d]; }));
    var comps = new Map(table("Component").map(function (c) { return [c.Component, c.Directory_]; }));
    function folder(id, depth) {
      var d = dirs.get(id);
      if (!d || depth > 40) return [];
      var parent = d.Directory_Parent && d.Directory_Parent !== id ? folder(d.Directory_Parent, depth + 1) : [];
      if (!d.Directory_Parent || d.Directory_Parent === id) return [];
      var own = longName(String(d.DefaultDir).split(":")[0]);
      var known = FOLDERS[id.replace(/\.[0-9A-F_]{32,}$/i, "")];
      if (known) return parent.concat(known);
      return own === "." ? parent : parent.concat(safe(own));
    }
    var cabs = [], external = [];
    var media = table("Media").map(function (m) { return m.Cabinet; }).filter(Boolean);
    if (streams.has("MergeModule.CABinet")) media.push("#MergeModule.CABinet");
    media.forEach(function (name) {
      if (name[0] === "#" && streams.has(name.slice(1))) cabs.push(streams.get(name.slice(1)));
      else external.push(name.replace(/^#/, ""));
    });
    if (!cabs.length) throw new Error(external.length ? "The files of this installer are in separate cabinet files (" + external.slice(0, 3).join(", ") + "), not inside it." : "The files of this installer are stored beside it, not inside it.");
    var found = new Map(), total = 0;
    for (var k = 0; k < cabs.length; k++) {
      var entries = await unpackCab(new File([cabs[k]], "part" + k + ".cab"));
      entries.forEach(function (e) { total += e.data.length; found.set(e.name, e.data); });
      if (total > 192 * 1024 * 1024) throw new Error("This unpacks to more than 192 MB; too big to handle in the browser.");
    }
    var out = [], used = new Set();
    // cabinet names outside ASCII can be decoded differently from the database: pair leftovers by size
    var ids = new Set(files.map(function (f) { return f.File; })), spare = new Map();
    found.forEach(function (data, name) { if (!ids.has(name)) spare.set(data.length, spare.has(data.length) ? null : data); });
    files.forEach(function (f) {
      var data = found.get(f.File) || (/[^\x20-\x7e]/.test(f.File) ? spare.get(f.FileSize) : null);
      if (!data) return;
      var path = folder(comps.get(f.Component_), 0).concat(safe(longName(f.FileName))).join("/");
      if (used.has(path.toLowerCase())) path = path.replace(/([^\/]*)$/, safe(f.File) + "_$1");
      used.add(path.toLowerCase());
      out.push({ name: path, data: data });
    });
    if (!out.length) throw new Error("None of this installer's files are stored inside it.");
    return out;
  };
})();
