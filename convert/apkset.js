// Android app bundles that are ZIPs of APKs (.xapk .apks .apkm): pull out the APKs and OBB data, unchanged.
(function () {
  var fail = function (m) { throw new Error(m); };

  window.ConvertApkSet = async function (file, target) {
    var ext = file.name.split(".").pop().toLowerCase();
    if (file.size > 1024 * 1048576) fail("App packages are limited to 1 GB.");
    var head = new Uint8Array(await file.slice(0, 4).arrayBuffer());
    if (head[0] !== 0x50 || head[1] !== 0x4b) fail(ext === "apkm" ? "This .apkm is encrypted (APKMirror's older format), so it can't be opened here. APKMirror's own installer can." : "This isn't a ZIP-based app package.");
    var zip;
    try { zip = await window.JSZip.loadAsync(file); }
    catch (e) { fail("This app package is damaged or password-protected."); }
    var entries = Object.values(zip.files).filter(function (f) { return !f.dir && !/(^|\/)__MACOSX\//.test(f.name); });
    var apks = entries.filter(function (f) { return /\.apk$/i.test(f.name); }), obbs = entries.filter(function (f) { return /\.obb$/i.test(f.name); });
    if (!apks.length) fail("There are no APK files inside this package.");
    var sizeOf = function (f) { return f._data && f._data.uncompressedSize || 0; };

    if (target === "json") {
      var meta = entries.find(function (f) { return /^(manifest|info)\.json$/i.test(f.name); }), manifest = null;
      if (meta) {
        if (sizeOf(meta) > 4 * 1048576) fail("The package description inside is too large.");
        try { manifest = JSON.parse((await meta.async("string")).replace(/^\uFEFF/, "")); }
        catch (e) { fail("The package description inside (" + meta.name + ") isn't valid JSON."); }
      }
      return new Blob([JSON.stringify({ manifest: manifest, files: entries.map(function (f) { return { name: f.name, bytes: sizeOf(f) }; }) }, null, 2) + "\n"], { type: "application/json" });
    }
    var total = apks.concat(obbs).reduce(function (n, f) { return n + sizeOf(f); }, 0);
    if (total > 1536 * 1048576) fail("The apps inside are too large to unpack in a browser.");
    if (target === "apk") {
      if (apks.length > 1) fail("This app is split into " + apks.length + " APKs that have to be installed together, so one of them alone won't work. Choose ZIP to get them all, then use a split-APK installer.");
      if (obbs.length) fail("This app also needs its OBB data file, which an APK alone doesn't include. Choose ZIP to get both.");
      return new Blob([await apks[0].async("uint8array")], { type: "application/vnd.android.package-archive" });
    }
    var out = new window.JSZip();
    var list = apks.concat(obbs);
    for (var i = 0; i < list.length; i++) {
      var path = list[i].name.replace(/\\/g, "/").split("/").filter(function (p) { return p && p !== "." && p !== ".."; }).join("/");
      out.file(path, await list[i].async("uint8array")); // throws on a bad CRC
    }
    return out.generateAsync({ type: "blob", compression: "STORE" });
  };
})();
