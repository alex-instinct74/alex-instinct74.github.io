// Signed-file envelopes (.p7m, .p7s; CMS / PKCS#7). Takes out the original file that was signed
// and the signer certificates. It does not check that the signature is valid.
(function () {
  var SIGNED = "2a864886f70d010702", ENCRYPTED = ["2a864886f70d010703", "2a864886f70d0109100117"];
  function node(u8, at, end, depth) {
    if (depth > 64 || at + 2 > end) throw new Error("This signed file is damaged.");
    var tag = u8[at], p = at + 1;
    if ((tag & 31) === 31) throw new Error("This signed file is damaged.");
    var len = u8[p++], kids = null;
    if (len === 0x80) {
      if (!(tag & 32)) throw new Error("This signed file is damaged.");
      kids = [];
      for (var q = p; ; ) {
        if (q + 2 > end) throw new Error("This signed file is cut off.");
        if (!u8[q] && !u8[q + 1]) return { tag: tag, at: at, start: p, end: q, next: q + 2, kids: kids };
        var child = node(u8, q, end, depth + 1); kids.push(child); q = child.next;
        if (kids.length > 100000) throw new Error("This signed file is damaged.");
      }
    }
    if (len & 128) {
      var n = len & 127; len = 0;
      if (n > 4) throw new Error("This signed file is damaged.");
      while (n--) len = len * 256 + u8[p++];
    }
    if (p + len > end) throw new Error("This signed file is cut off.");
    return { tag: tag, at: at, start: p, end: p + len, next: p + len, kids: null };
  }
  function children(u8, n, depth) {
    if (n.kids) return n.kids;
    var out = [];
    for (var q = n.start; q < n.end; ) { var c = node(u8, q, n.end, depth || 1); out.push(c); q = c.next; if (out.length > 100000) throw new Error("This signed file is damaged."); }
    return (n.kids = out);
  }
  var hex = function (u8, n) { return Array.from(u8.subarray(n.start, Math.min(n.end, n.start + 16)), function (b) { return b.toString(16).padStart(2, "0"); }).join(""); };
  // an OCTET STRING may be split into nested pieces
  function octets(u8, n, parts, depth) {
    if (!(n.tag & 32)) parts.push(u8.subarray(n.start, n.end));
    else children(u8, n, depth).forEach(function (c) { octets(u8, c, parts, depth + 1); });
    return parts;
  }
  function decode(u8) {
    if (u8[0] === 0x30) return u8;
    var text = new TextDecoder("latin1").decode(u8), body = null;
    var pem = /-----BEGIN (?:PKCS7|CMS)-----([A-Za-z0-9+\/=\s]+)-----END (?:PKCS7|CMS)-----/.exec(text);
    if (pem) body = pem[1];
    else if (/^[A-Za-z0-9+\/=\s]+$/.test(text)) body = text;
    else {
      // S/MIME: the envelope is the base64 part whose type is pkcs7
      var part = /Content-Type:\s*application\/(?:x-)?pkcs7-(?:mime|signature)[\s\S]*?\r?\n\r?\n([A-Za-z0-9+\/=\s]+)/i.exec(text);
      if (part) body = part[1];
    }
    if (body) {
      var raw; try { raw = atob(body.replace(/\s+/g, "")); } catch (e) { raw = ""; }
      if (raw.charCodeAt(0) === 0x30) return Uint8Array.from(raw, function (c) { return c.charCodeAt(0); });
    }
    throw new Error("This is not a PKCS#7 / CMS signed file.");
  }
  function unwrap(u8) {
    var top = node(u8, 0, u8.length, 0), seq = children(u8, top);
    if (top.tag !== 0x30 || seq.length < 2 || seq[0].tag !== 6) throw new Error("This is not a PKCS#7 / CMS signed file.");
    var type = hex(u8, seq[0]);
    if (ENCRYPTED.indexOf(type) >= 0) throw new Error("This file is encrypted, not only signed. It can only be opened with the recipient's private key.");
    if (type !== SIGNED) throw new Error("This envelope doesn't hold a signed file.");
    var data = children(u8, children(u8, seq[1])[0]);
    if (data.length < 4 || data[2].tag !== 0x30) throw new Error("This signed file is damaged.");
    var info = children(u8, data[2]), content = null, certs = [];
    if (info.length > 1) {
      var inner = children(u8, info[1])[0], parts = octets(u8, inner, [], 1);
      content = new Uint8Array(parts.reduce(function (n, p) { return n + p.length; }, 0));
      var o = 0; parts.forEach(function (p) { content.set(p, o); o += p.length; });
    }
    for (var i = 3; i < data.length; i++) if (data[i].tag === 0xa0) children(u8, data[i]).forEach(function (c) { if (c.tag === 0x30) certs.push(u8.subarray(c.at, c.next)); });
    return { content: content, certs: certs };
  }
  var readable = function (b) {
    try { return !/[\x00-\x08\x0b\x0e-\x1f]/.test(new TextDecoder("utf-8", { fatal: true }).decode(b)); } catch (e) { return false; }
  };
  var kind = function (b) {
    var head = String.fromCharCode.apply(null, b.subarray(0, 64));
    return /^%PDF/.test(head) ? "pdf" : /^PK\x03\x04/.test(head) ? "zip" : /^\x89PNG/.test(head) ? "png" : /^\xff\xd8/.test(head) ? "jpg" : /^II\*\0|^MM\0\*/.test(head) ? "tif" : /^\xef\xbb\xbf<|^<\?xml|^<[A-Za-z]/.test(head) ? "xml" : /^Content-Type:|^MIME-Version:/i.test(head) ? "eml" : readable(b) ? "txt" : "";
  };
  window.ConvertP7 = function (buffer, name) {
    if (buffer.byteLength > 64 * 1024 * 1024) throw new Error("Signed files are limited to 64 MB.");
    var result = unwrap(decode(new Uint8Array(buffer))), layers = 1, stem = name.replace(/\.p7[ms]$/i, "");
    var certs = result.certs.slice();
    // several signers often means an envelope inside an envelope
    while (result.content && result.content[0] === 0x30 && layers < 8) {
      var deeper;
      try { deeper = unwrap(result.content); } catch (e) { break; }
      result = deeper; layers++; certs = certs.concat(result.certs); stem = stem.replace(/\.p7m$/i, "");
    }
    var files = [];
    if (result.content && result.content.length) {
      var ext = kind(result.content), has = /\.[A-Za-z0-9]{1,8}$/.test(stem);
      files.push({ name: has ? stem : stem + "." + (ext || "bin"), data: result.content });
    }
    if (certs.length) {
      var pem = certs.map(function (c) {
        var s = ""; for (var i = 0; i < c.length; i += 32768) s += String.fromCharCode.apply(null, c.subarray(i, i + 32768));
        return "-----BEGIN CERTIFICATE-----\n" + btoa(s).replace(/(.{64})/g, "$1\n").replace(/\n$/, "") + "\n-----END CERTIFICATE-----\n";
      }).join("");
      files.push({ name: stem.replace(/\.[A-Za-z0-9]{1,8}$/, "") + "-certificates.pem", data: new TextEncoder().encode(pem) });
    }
    if (!files.length) throw new Error("This signature holds no file and no certificates. The signed document is the separate file it came with.");
    return files;
  };
})();
