// Apple crash reports (.ips): the JSON format laid out as a readable report.
(function () {
  var hex = function (n) { return "0x" + (typeof n === "string" ? BigInt(n) : BigInt(Math.trunc(n || 0))).toString(16); };
  var pad = function (s, n) { s = String(s); return s.length < n ? s + new Array(n - s.length + 1).join(" ") : s + " "; };
  window.ConvertIps = function (text) {
    text = text.replace(/^\uFEFF/, "");
    var nl = text.indexOf("\n"), head;
    try { head = JSON.parse(text.slice(0, nl)); } catch (e) { head = null; }
    if (nl < 0 || !head || typeof head !== "object") throw new Error("This isn't an Apple .ips report (it has no report header). Other files also use .ips, such as game patches.");
    var rest = text.slice(nl + 1), body;
    try { body = JSON.parse(rest.replace(/("value"\s*:\s*)(\d{16,})/g, '$1"$2"')); } catch (e) { body = null; }
    // reports from before iOS 15 already hold a plain-text crash log after the header
    if (!body) {
      if (!/Incident Identifier|Exception Type|Hardware Model/.test(rest)) throw new Error("This report's contents are damaged or in a layout this converter doesn't know.");
      return rest.replace(/\r\n/g, "\n");
    }
    var out = [];
    var line = function (label, value) { if (value !== undefined && value !== null && value !== "") out.push(pad(label + ":", 24) + value); };
    var os = body.osVersion || {}, bundle = body.bundleInfo || {};
    line("Incident Identifier", body.incident || head.incident_id);
    line("Hardware Model", body.modelCode);
    line("Process", body.procName ? body.procName + " [" + body.pid + "]" : head.app_name || head.name);
    line("Path", body.procPath);
    line("Identifier", bundle.CFBundleIdentifier || head.bundleID);
    var version = bundle.CFBundleShortVersionString || head.app_version, build = bundle.CFBundleVersion || head.build_version;
    line("Version", version ? version + (build ? " (" + build + ")" : "") : "");
    line("Code Type", body.cpuType);
    line("Parent Process", body.parentProc ? body.parentProc + " [" + body.parentPid + "]" : "");
    line("Date/Time", body.captureTime || head.timestamp);
    line("Launch Time", body.procLaunch);
    line("OS Version", os.train ? os.train + (os.build ? " (" + os.build + ")" : "") : head.os_version);
    line("Report Type", head.bug_type);
    if (!Array.isArray(body.threads)) {
      out.push("", "This report is not a crash with thread backtraces. Its full contents:", "", JSON.stringify(body, null, 2));
      return out.join("\n") + "\n";
    }
    out.push("");
    var ex = body.exception || {}, end = body.termination || {};
    line("Exception Type", ex.type ? ex.type + (ex.signal ? " (" + ex.signal + ")" : "") : "");
    line("Exception Subtype", ex.subtype);
    line("Exception Codes", ex.codes);
    line("Termination Reason", end.namespace ? "Namespace " + end.namespace + ", Code " + end.code + (end.indicator ? " " + end.indicator : "") : "");
    [].concat(end.reasons || [], end.details || []).forEach(function (d) { out.push(String(d)); });
    line("Terminating Process", end.byProc ? end.byProc + " [" + end.byPid + "]" : "");
    line("Triggered by Thread", body.faultingThread);
    if (body.asi) {
      out.push("", "Application Specific Information:");
      Object.keys(body.asi).forEach(function (k) { [].concat(body.asi[k]).forEach(function (m) { out.push(String(m)); }); });
    }
    var images = body.usedImages || [];
    var frames = function (list) {
      return (list || []).map(function (f, i) {
        var image = images[f.imageIndex] || {}, address = (image.base || 0) + (f.imageOffset || 0);
        var where = f.symbol ? f.symbol + " + " + (f.symbolLocation || 0) : hex(image.base) + " + " + (f.imageOffset || 0);
        if (f.sourceFile) where += " (" + f.sourceFile + (f.sourceLine ? ":" + f.sourceLine : "") + ")";
        return pad(i, 4) + pad(image.name || "???", 30) + pad(hex(address), 20) + where;
      });
    };
    if (body.lastExceptionBacktrace) out.push.apply(out, ["", "Last Exception Backtrace:"].concat(frames(body.lastExceptionBacktrace)));
    body.threads.forEach(function (t, n) {
      out.push("");
      if (t.name || t.queue) out.push("Thread " + n + " name:  " + [t.name, t.queue ? "Dispatch queue: " + t.queue : ""].filter(Boolean).join("  "));
      out.push("Thread " + n + (t.triggered ? " Crashed:" : ":"));
      out.push.apply(out, frames(t.frames));
    });
    var crashed = body.threads[body.faultingThread], state = crashed && crashed.threadState;
    if (state) {
      out.push("", "Thread " + body.faultingThread + " crashed with " + (state.flavor || "CPU") + " register state:");
      var regs = [];
      (state.x || []).forEach(function (r, i) { regs.push("x" + i + ": " + hex(r.value)); });
      Object.keys(state).forEach(function (k) { if (k !== "x" && state[k] && typeof state[k] === "object" && "value" in state[k]) regs.push(k + ": " + hex(state[k].value)); });
      for (var i = 0; i < regs.length; i += 4) out.push("  " + regs.slice(i, i + 4).map(function (r) { return pad(r, 26); }).join("").replace(/\s+$/, ""));
    }
    if (images.length) {
      out.push("", "Binary Images:");
      images.forEach(function (im) {
        out.push("  " + hex(im.base) + " - " + hex((im.base || 0) + Math.max((im.size || 1) - 1, 0)) + "  " + (im.name || "???") + " " + (im.arch || "") + "  <" + String(im.uuid || "").replace(/-/g, "") + "> " + (im.path || ""));
      });
    }
    return out.join("\n") + "\n";
  };
})();
