// MATLAB live scripts (.mlx) to a plain .m script, a Markdown copy and the pictures placed in it.
(function () {
  var W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
  var kids = function (el) { return Array.from(el.children); };
  var attr = function (el, name) { return el ? el.getAttributeNS(W, name) || el.getAttribute("w:" + name) : null; };
  var find = function (el, name) { return el && kids(el).find(function (c) { return c.localName === name; }); };
  window.ConvertMlx = async function (file, JSZip) {
    var zip;
    try { zip = await JSZip.loadAsync(await file.arrayBuffer()); } catch (e) { throw new Error("This is not a readable MATLAB live script."); }
    var read = async function (name) {
      var entry = zip.file(name);
      if (!entry) return null;
      if (entry._data && entry._data.uncompressedSize > 24 * 1024 * 1024) throw new Error("This live script is too large to open here.");
      var doc = new DOMParser().parseFromString(await entry.async("string"), "application/xml");
      if (doc.getElementsByTagName("parsererror").length) throw new Error("This live script is damaged.");
      return doc.documentElement;
    };
    var doc = await read("matlab/document.xml");
    if (!doc) throw new Error("This is not a MATLAB live script.");
    var rels = await read("matlab/_rels/document.xml.rels"), targets = new Map();
    if (rels) kids(rels).forEach(function (r) { targets.set(r.getAttribute("Id"), r.getAttribute("Target")); });
    var images = new Map(), total = 0;
    var picture = async function (id) {
      var target = targets.get(id) || "", path = target.replace(/^(\.\.\/|\/)+/, ""), name = path.split("/").pop();
      if (!/^media\/[^/]+\.(png|jpe?g|gif|bmp|svg)$/i.test(path) || !zip.file(path)) return null;
      if (!images.has(name)) {
        var entry = zip.file(path);
        if (images.size >= 500 || (total += (entry._data && entry._data.uncompressedSize) || 0) > 64 * 1024 * 1024) throw new Error("This live script holds too many pictures.");
        images.set(name, await entry.async("uint8array"));
      }
      return name;
    };
    // one paragraph: Markdown text and the matching plain comment text
    var inline = async function (el) {
      var md = "", plain = "";
      for (var c of kids(el)) {
        var n = c.localName;
        if (n === "pPr" || n === "rPr" || n === "customXmlPr" || n === "Fallback") continue;
        if (n === "r") {
          var t = kids(c).map(function (x) { return x.localName === "t" ? x.textContent : x.localName === "br" ? "\n" : x.localName === "tab" ? "\t" : ""; }).join("");
          var pr = find(c, "rPr"), core = t.trim(), out = t;
          if (core && pr) {
            var font = find(pr, "rFonts"), styled = core;
            if (font && attr(font, "cs") === "monospace") styled = "`" + core + "`";
            if (find(pr, "i")) styled = "*" + styled + "*";
            if (find(pr, "b")) styled = "**" + styled + "**";
            out = t.replace(core, function () { return styled; });
          }
          md += out; plain += t;
          continue;
        }
        if (n === "customXml") {
          var kind = attr(c, "element"), props = {};
          var pp = find(c, "customXmlPr");
          if (pp) kids(pp).forEach(function (a) { props[attr(a, "name")] = attr(a, "val"); });
          if (kind === "image") {
            var name = await picture(props.relationshipId);
            if (name) { md += "![](" + name + ")"; plain += "[picture: " + name + "]"; }
            continue;
          }
          var inner = await inline(c);
          if (kind === "equation") {
            var fence = props.displayStyle === "true" ? "$$" : "$";
            md += fence + inner.plain + fence; plain += inner.plain;
          } else { md += inner.md; plain += inner.plain; }
          continue;
        }
        var deeper = await inline(c);
        if (n === "hyperlink") {
          var url = c.getAttributeNS(W, "docLocation") || c.getAttribute("w:docLocation") || "";
          md += /^https?:\/\/[^\s()<>]+$/i.test(url) ? "[" + deeper.md + "](" + url + ")" : deeper.md;
          plain += deeper.plain;
        } else { md += deeper.md; plain += deeper.plain; }
      }
      return { md: md, plain: plain };
    };
    var paragraphs = [];
    var collect = function (el, depth) {
      if (depth > 40) return;
      kids(el).forEach(function (c) {
        if (c.localName === "Fallback") return;
        if (c.localName === "p") paragraphs.push(c); else collect(c, depth + 1);
      });
    };
    collect(find(doc, "body") || doc, 0);
    if (paragraphs.length > 100000) throw new Error("This live script is too large to open here.");
    var md = [], m = [], code = null;
    var flush = function () { if (code !== null) { md.push("```matlab\n" + code.join("\n") + "\n```"); code = null; } };
    var comment = function (s, lead) { s.split("\n").forEach(function (line) { m.push((lead || "% ") + line); }); };
    for (var p of paragraphs) {
      var props = find(p, "pPr"), style = attr(find(props, "pStyle"), "val") || "text";
      if (find(props, "sectPr")) { flush(); if (m.length && !/^%%/.test(m[m.length - 1])) m.push("%%"); continue; }
      var text = await inline(p);
      if (style === "code") {
        if (code === null) code = [];
        code.push(text.plain);
        m.push(text.plain);
        continue;
      }
      flush();
      if (!text.plain.trim() && !text.md.trim()) continue;
      if (style === "title" || /^heading/.test(style)) {
        var level = style === "title" ? 1 : style === "heading" ? 2 : style === "heading2" ? 3 : 4;
        md.push("#".repeat(level) + " " + text.md.trim());
        if (m[m.length - 1] === "%%") m.pop();
        comment(text.plain.trim(), "%% ");
      } else if (find(props, "numPr")) {
        var mark = attr(find(find(props, "numPr"), "numId"), "val") === "2" ? "1. " : "- ";
        md.push(mark + text.md); comment(text.plain, "% " + mark);
      } else if (style === "CodeExampleLine") {
        md.push("    " + text.plain); comment(text.plain, "%   ");
      } else { md.push(text.md); comment(text.plain); }
    }
    flush();
    if (!md.length) throw new Error("This live script is empty.");
    var stem = file.name.replace(/\.[^.]+$/, ""), enc = new TextEncoder(), out = [];
    var joined = "";
    md.forEach(function (block, i) { joined += (i ? (/^(- |1\. |    )/.test(block) && /^(- |1\. |    )/.test(md[i - 1]) ? "\n" : "\n\n") : "") + block; });
    out.push({ name: stem + ".m", data: enc.encode(m.join("\n") + "\n") });
    out.push({ name: stem + ".md", data: enc.encode(joined + "\n") });
    images.forEach(function (data, name) { out.push({ name: name, data: data }); });
    return out;
  };
})();
