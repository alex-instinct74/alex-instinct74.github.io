// Fiddler session archives (.saz) to a HAR file or a CSV list of requests.
(function () {
  var cell = function (s) {
    s = String(s);
    if (/^[=+\-@\t\r]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s)) s = "'" + s;
    return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  };
  var utf8 = new TextDecoder("utf-8", { fatal: true }), latin = new TextDecoder("latin1"), total = 0;
  var grow = function (n) { if ((total += n) > 96 * 1024 * 1024) throw new Error("This capture unpacks to more than 96 MB; too big to convert in the browser."); };
  // split a captured message into its first line, headers and raw body
  var parse = function (bytes) {
    var at = -1, gap = 4;
    for (var i = 0; i < bytes.length - 1; i++) {
      if (bytes[i] === 10 && bytes[i + 1] === 10) { at = i; gap = 2; break; }
      if (bytes[i] === 13 && bytes[i + 1] === 10 && bytes[i + 2] === 13 && bytes[i + 3] === 10) { at = i; break; }
    }
    var head = latin.decode(bytes.subarray(0, at < 0 ? bytes.length : at)).split(/\r?\n/);
    var headers = head.slice(1).filter(function (l) { return l.indexOf(":") > 0; }).map(function (l) { var c = l.indexOf(":"); return { name: l.slice(0, c), value: l.slice(c + 1).trim() }; });
    return { line: head[0] || "", headers: headers, body: at < 0 ? new Uint8Array(0) : bytes.subarray(at + gap) };
  };
  var header = function (m, name) { var h = m.headers.find(function (x) { return x.name.toLowerCase() === name; }); return h ? h.value : ""; };
  var dechunk = function (b) {
    var parts = [], at = 0, size = 0;
    while (at < b.length) {
      var end = b.indexOf(10, at);
      if (end < 0) return null;
      var size_line = /^([0-9a-f]{1,8})[ \t]*(;[^\r\n]*)?\r?$/i.exec(latin.decode(b.subarray(at, end)));
      if (!size_line) return null;
      var n = parseInt(size_line[1], 16);
      if (!n) break;
      var piece = b.subarray(end + 1, end + 1 + n);
      parts.push(piece); size += piece.length;
      at = end + 1 + n;
      while (b[at] === 13 || b[at] === 10) at++;
    }
    var out = new Uint8Array(size), pos = 0;
    parts.forEach(function (p) { out.set(p, pos); pos += p.length; });
    return out;
  };
  var inflate = async function (bytes, how) {
    var reader = new Blob([bytes]).stream().pipeThrough(new DecompressionStream(how)).getReader(), parts = [], size = 0;
    for (;;) {
      var step = await reader.read();
      if (step.done) break;
      grow(step.value.length); parts.push(step.value); size += step.value.length;
    }
    var out = new Uint8Array(size), pos = 0;
    parts.forEach(function (p) { out.set(p, pos); pos += p.length; });
    return out;
  };
  // returns the body as the browser would have seen it, or as captured when it can't be undone here
  var decodeBody = async function (m) {
    var body = m.body;
    if (/chunked/i.test(header(m, "transfer-encoding"))) body = dechunk(body) || body;
    var enc = header(m, "content-encoding").trim().toLowerCase();
    if (body.length && (enc === "gzip" || enc === "x-gzip" || enc === "deflate")) {
      try { return { bytes: await inflate(body, enc === "deflate" ? "deflate" : "gzip"), coded: "" }; }
      catch (e) { if (/96 MB/.test(e.message)) throw e; return { bytes: body, coded: enc }; }
    }
    return { bytes: body, coded: enc === "identity" || !body.length ? "" : enc };
  };
  var content = function (decoded, mime) {
    var out = { size: decoded.bytes.length, mimeType: mime };
    if (decoded.coded) out.comment = "Body is still " + decoded.coded + " compressed, as captured.";
    if (!decoded.bytes.length) return out;
    var text = null;
    if (!decoded.coded) try { var t = utf8.decode(decoded.bytes); if (!/[\x00-\x08\x0e-\x1a]/.test(t)) text = t; } catch (e) { }
    if (text !== null) out.text = text;
    else {
      var s = "";
      for (var i = 0; i < decoded.bytes.length; i += 32768) s += String.fromCharCode.apply(null, decoded.bytes.subarray(i, i + 32768));
      out.text = btoa(s); out.encoding = "base64";
    }
    return out;
  };
  window.ConvertSaz = async function (file, target, JSZip) {
    var zip;
    total = 0;
    try { zip = await JSZip.loadAsync(await file.arrayBuffer()); }
    catch (e) { throw new Error(/encrypt/i.test(e.message) ? "This capture is password protected. Save it from Fiddler without a password first." : "This is not a readable Fiddler session archive."); }
    var ids = Object.keys(zip.files).map(function (n) { return /^raw[\/\\](\d+)_c\.txt$/i.exec(n); }).filter(Boolean)
      .sort(function (a, b) { return Number(a[1]) - Number(b[1]); });
    if (!ids.length) throw new Error("No captured requests found. Is this a Fiddler .saz file?");
    if (ids.length > 5000) throw new Error("This capture holds more than 5,000 requests.");
    var get = async function (name) {
      var f = zip.file(name);
      if (!f) return new Uint8Array(0);
      grow((f._data && f._data.uncompressedSize) || 0);
      return f.async("uint8array");
    };
    var entries = [];
    for (var m of ids) {
      var base = m[0].slice(0, -5), request = parse(await get(m[0])), response = parse(await get(base + "s.txt"));
      var first = /^(\S+)\s+(.+?)(?:\s+(HTTP\/[\d.]+))?$/.exec(request.line);
      if (!first) continue;
      var url = first[2];
      if (first[1] === "CONNECT") url = "https://" + url.replace(/:443$/, "");
      else if (url[0] === "/") url = "http://" + header(request, "host") + url;
      var times = {}, meta = zip.file(base + "m.xml");
      if (meta) {
        var xml = new DOMParser().parseFromString(await meta.async("string"), "application/xml"), timers = xml.getElementsByTagName("SessionTimers")[0];
        if (timers) Array.from(timers.attributes).forEach(function (a) { var v = Date.parse(a.value); if (v > 0) times[a.name] = v; });
      }
      var began = times.ClientBeginRequest || times.ClientConnected;
      var span = function (a, b) { return a && b && b >= a ? b - a : 0; };
      var send = span(began, times.ServerGotRequest), wait = span(times.ServerGotRequest, times.ServerBeginResponse), receive = span(times.ServerBeginResponse, times.ClientDoneResponse);
      var status = /^(HTTP\/[\d.]+)\s+(\d+)\s*(.*)$/.exec(response.line), query = [];
      try { new URL(url).searchParams.forEach(function (v, k) { query.push({ name: k, value: v }); }); } catch (e) { }
      var sent = await decodeBody(request), got = await decodeBody(response);
      var req = { method: first[1], url: url, httpVersion: first[3] || "HTTP/1.1", cookies: [], headers: request.headers, queryString: query, headersSize: -1, bodySize: request.body.length };
      if (sent.bytes.length) {
        var posted = content(sent, header(request, "content-type"));
        req.postData = { mimeType: posted.mimeType, text: posted.text };
        if (posted.encoding) req.postData.comment = "Binary body, base64 encoded.";
      }
      entries.push({
        startedDateTime: new Date(began || 0).toISOString(), time: send + wait + receive, request: req,
        response: { status: status ? Number(status[2]) : 0, statusText: status ? status[3] : "", httpVersion: status ? status[1] : "", cookies: [], headers: response.headers, content: content(got, header(response, "content-type")), redirectURL: header(response, "location"), headersSize: -1, bodySize: response.body.length },
        cache: {}, timings: { send: send, wait: wait, receive: receive }, comment: "Fiddler session " + Number(m[1])
      });
    }
    if (!entries.length) throw new Error("No captured requests could be read from this file.");
    if (target === "csv") {
      return "session,started,method,url,status,content_type,response_bytes,time_ms\r\n" + entries.map(function (e) {
        return [e.comment.slice(16), e.startedDateTime.slice(0, 4) === "1970" ? "" : e.startedDateTime, e.request.method, e.request.url, e.response.status, e.response.content.mimeType, e.response.content.size, e.time].map(cell).join(",");
      }).join("\r\n") + "\r\n";
    }
    return JSON.stringify({ log: { version: "1.2", creator: { name: "Converter", version: "1" }, entries: entries } }, null, 2);
  };
})();
