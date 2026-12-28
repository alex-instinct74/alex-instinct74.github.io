// TextBundle archives (.textpack): the Markdown text, or everything inside.
(function () {
  window.ConvertTextpack = async function (buffer, target) {
    var zip;
    try { zip = await window.JSZip.loadAsync(buffer); } catch (e) { throw new Error("This .textpack file isn't a readable ZIP archive."); }
    var files = Object.values(zip.files).filter(function (f) { return !f.dir && !/(^|\/)(__MACOSX\/|\.DS_Store$|\._)/.test(f.name); });
    var total = 0;
    files.forEach(function (f) {
      var size = f._data && f._data.uncompressedSize;
      if (!Number.isSafeInteger(size)) throw new Error("This archive can't be measured safely.");
      total += size;
    });
    if (files.length > 500 || total > 192 * 1024 * 1024) throw new Error("This TextBundle is too big to unpack in the browser.");
    // text.<markdown extension> sits next to info.json, at the root or inside one .textbundle folder
    var text = files.filter(function (f) { return /^([^/]*\/)?text\.[A-Za-z]+$/.test(f.name); }).sort(function (a, b) { return a.name.length - b.name.length; })[0];
    if (!text) throw new Error("This archive has no TextBundle text file.");
    if (target === "md") return { markdown: new Blob([await text.async("uint8array")], { type: "text/markdown" }) };
    var root = text.name.slice(0, text.name.lastIndexOf("/") + 1);
    var entries = [];
    for (var i = 0; i < files.length; i++) {
      var f = files[i], name = f.name.indexOf(root) === 0 ? f.name.slice(root.length) : f.name;
      if (name.split("/").some(function (p) { return p === ".." || p === ""; })) throw new Error("This archive holds an unsafe file path.");
      entries.push({ name: name, data: await f.async("uint8array") });
    }
    return { entries: entries };
  };
})();
