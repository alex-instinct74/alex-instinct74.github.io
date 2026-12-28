// Screenplays: Fountain, Final Draft, Trelby, Fade In and Celtx files to Fountain, FDX or laid-out plain text.
(function () {
  var SCENE = /^(int\.?\/ext|int|ext|est|i\/e)[. ]/i;
  var upper = function (s) { return s.replace(/\(.*?\)/g, "").trim(); };
  var isCue = function (s) { var n = upper(s.replace(/\^\s*$/, "")); return !!n && n === n.toUpperCase() && /\p{Lu}/u.test(n); };

  var fromFountain = function (source) {
    var text = source.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n").replace(/\/\*[\s\S]*?\*\//g, "").replace(/\t/g, "    ");
    var lines = text.split("\n"), title = [], els = [], i = 0;
    while (i < lines.length && !lines[i].trim()) i++;
    if (/^(title|credit|author|authors|source|notes|draft date|date|contact|copyright)\s*:/i.test(lines[i] || "")) {
      for (; i < lines.length && lines[i].trim(); i++) {
        var m = /^([^\s:][^:]*):\s*(.*)$/.exec(lines[i]);
        if (m) title.push({ key: m[1], values: m[2] ? [m[2].trim()] : [] });
        else if (title.length) title[title.length - 1].values.push(lines[i].trim());
      }
    }
    var blank = function (j) { return j < 0 || j >= lines.length || !lines[j].trim(); };
    var push = function (type, t, extra) {
      var e = { type: type, text: t }; for (var k in extra) e[k] = extra[k];
      var last = els[els.length - 1];
      // consecutive action lines are one paragraph
      if (type === "Action" && !blank(i - 1) && last && last.type === "Action" && !last.centered === !e.centered) last.text += "\n" + t;
      else els.push(e);
    };
    var talking = false;
    for (; i < lines.length; i++) {
      var raw = lines[i], s = raw.trim(), m2;
      if (!s) { if (talking && raw.length >= 2) push("Dialogue", ""); else talking = false; continue; }
      if (talking) {
        if (/^\(.*\)$/.test(s)) push("Parenthetical", s);
        else if (s[0] === "~") push("Lyrics", s.slice(1).trim());
        else push("Dialogue", s);
        continue;
      }
      if (/^={3,}$/.test(s)) push("Page Break", "");
      else if (s[0] === "#") push("Section", s.replace(/^#+\s*/, ""), { level: /^#+/.exec(s)[0].length });
      else if (s[0] === "=") push("Synopsis", s.slice(1).trim());
      else if (s[0] === "!") push("Action", raw.replace("!", ""));
      else if (s[0] === "~") push("Lyrics", s.slice(1).trim());
      else if (s[0] === ">" && /<$/.test(s)) push("Action", s.slice(1, -1).trim(), { centered: true });
      else if (s[0] === ">") push("Transition", s.slice(1).trim());
      else if (/^\.[^.]/.test(s) || (SCENE.test(s) && blank(i - 1))) {
        var head = s.replace(/^\./, ""), num = (m2 = /\s*#([\w.\-]+)#\s*$/.exec(head)) ? m2[1] : "";
        if (num) head = head.slice(0, m2.index);
        push("Scene Heading", head, num ? { number: num } : null);
      }
      else if (blank(i - 1) && blank(i + 1) && /TO:$/.test(s) && s === s.toUpperCase()) push("Transition", s);
      else if (blank(i - 1) && !blank(i + 1) && (s[0] === "@" || isCue(s))) {
        var dual = /\^\s*$/.test(s);
        push("Character", s.replace(/^@/, "").replace(/\s*\^\s*$/, ""), dual ? { dual: true } : null);
        talking = true;
      }
      else push("Action", raw.replace(/\s+$/, ""));
    }
    // [[notes]] are the writer's private comments
    els.forEach(function (e) { e.text = e.text.replace(/\[\[[\s\S]*?\]\]/g, ""); });
    return { title: title, els: els.filter(function (e) { return e.text.trim() || e.type === "Page Break" || e.type === "Dialogue"; }) };
  };

  var fromFdx = function (source) {
    var doc = new DOMParser().parseFromString(source.replace(/^\uFEFF/, ""), "application/xml");
    var root = doc.documentElement;
    if (doc.getElementsByTagName("parsererror").length || root.nodeName !== "FinalDraft") throw new Error("This isn't a Final Draft .fdx script. (Old binary .fdr files aren't supported.)");
    var child = function (el, name) { return Array.from(el.children).filter(function (c) { return c.nodeName === name; }); };
    var content = child(root, "Content")[0];
    if (!content) throw new Error("This script has no content.");
    var runs = function (p) {
      return child(p, "Text").map(function (t) {
        var s = t.textContent, style = t.getAttribute("Style") || "";
        if (!s.trim()) return s;
        var lead = /^\s*/.exec(s)[0], tail = /\s*$/.exec(s)[0], core = s.trim().replace(/([*_])/g, "\\$1");
        if (/Italic/.test(style)) core = "*" + core + "*";
        if (/Bold/.test(style)) core = "**" + core + "**";
        if (/Underline/.test(style)) core = "_" + core + "_";
        return lead + core + tail;
      }).join("");
    };
    var els = [];
    var take = function (p, extra) {
      var dd = child(p, "DualDialogue")[0];
      if (dd) {
        var cues = 0;
        child(dd, "Paragraph").forEach(function (q) { var isName = q.getAttribute("Type") === "Character"; if (isName) cues++; take(q, isName && cues === 2 ? { dual: true } : null); });
        return;
      }
      var e = { type: p.getAttribute("Type") || "Action", text: runs(p) };
      for (var k in extra) e[k] = extra[k];
      if (p.getAttribute("Alignment") === "Center" && e.type === "Action") e.centered = true;
      if (p.getAttribute("Number")) e.number = p.getAttribute("Number");
      if (p.getAttribute("StartsNewPage") === "Yes") els.push({ type: "Page Break", text: "" });
      if (e.text.trim()) els.push(e);
    };
    child(content, "Paragraph").forEach(function (p) { take(p); });
    var title = [], tp = child(root, "TitlePage")[0];
    if (tp && child(tp, "Content")[0]) {
      var lines = child(child(tp, "Content")[0], "Paragraph").map(function (p) { return runs(p).trim(); }).filter(Boolean);
      if (lines.length) title.push({ key: "Title", values: [lines[0]] });
      if (lines.length > 1) title.push({ key: "Notes", values: lines.slice(1) });
    }
    return { title: title, els: els };
  };

  var SPEECH = { Parenthetical: 1, Dialogue: 1, Lyrics: 1 };
  var toFountain = function (doc) {
    var out = [];
    doc.title.forEach(function (t) {
      if (t.values.length === 1) out.push(t.key + ": " + t.values[0]);
      else { out.push(t.key + ":"); t.values.forEach(function (v) { out.push("    " + v); }); }
    });
    if (out.length) out.push("");
    var talking = false;
    doc.els.forEach(function (e, i) {
      var t = (e.type === "Action" ? e.text : e.text.replace(/\n/g, " ")).trim(), next = doc.els[i + 1];
      if (talking && SPEECH[e.type]) { out.push(t || "  "); return; }
      if (out.length && out[out.length - 1] !== "") out.push("");
      talking = false;
      if (e.type === "Scene Heading") out.push((SCENE.test(t) ? "" : ".") + t + (e.number ? " #" + e.number + "#" : ""));
      else if (e.type === "Character") {
        out.push((isCue(t) ? "" : "@") + t + (e.dual ? " ^" : ""));
        talking = !!(next && SPEECH[next.type]);
      }
      else if (e.type === "Transition") out.push(/TO:$/.test(t) && t === t.toUpperCase() ? t : "> " + t);
      else if (e.type === "Page Break") out.push("===");
      else if (e.type === "Section") out.push(new Array((e.level || 1) + 1).join("#") + " " + t);
      else if (e.type === "Synopsis") out.push("= " + t);
      else if (e.type === "Lyrics") out.push("~" + t);
      else if (e.centered) t.split("\n").forEach(function (l) { out.push("> " + l.trim() + " <"); });
      else {
        // force action when the line would otherwise read as something else
        var odd = SCENE.test(t) || /^[.#=>~@!]/.test(t) || isCue(t.split("\n")[0]) || /TO:$/.test(t) || e.type === "Shot";
        out.push((odd ? "!" : "") + (e.type === "Action" ? e.text.replace(/\s+$/, "") : t));
      }
    });
    return out.join("\n").replace(/\n+$/, "") + "\n";
  };

  var plain = function (s) { return s.replace(/\\([*_])/g, "\u0001$1").replace(/\*+|(^|\s)_|_(?=\s|$|[.,!?;:])/g, "$1").replace(/\u0001/g, ""); };
  var wrap = function (s, width) {
    var out = [];
    s.split("\n").forEach(function (part) {
      var line = "";
      part.split(/ /).forEach(function (w) {
        if (line && (line + " " + w).length > width) { out.push(line); line = w; }
        else line = line ? line + " " + w : part.indexOf(w) === 0 ? w : " " + w;
      });
      out.push(line);
    });
    return out;
  };
  var toText = function (doc) {
    var out = [], pad = function (n) { return new Array(n + 1).join(" "); };
    var add = function (t, indent, width) { wrap(plain(t), width).forEach(function (l) { out.push(l ? pad(indent) + l : ""); }); };
    doc.title.forEach(function (t) { t.values.forEach(function (v) { add(v, 20, 40); }); });
    if (doc.title.length) out.push("", "");
    var talking = false;
    doc.els.forEach(function (e) {
      if (e.type === "Section" || e.type === "Synopsis") return;
      if (talking && SPEECH[e.type]) { add(e.text.trim(), e.type === "Parenthetical" ? 16 : 10, e.type === "Parenthetical" ? 26 : 36); return; }
      if (out.length && out[out.length - 1] !== "") out.push("");
      talking = e.type === "Character";
      if (e.type === "Character") add(e.text.trim(), 22, 33);
      else if (e.type === "Page Break") out.push("\f");
      else if (e.type === "Transition") add(e.text.trim(), Math.max(0, 61 - plain(e.text.trim()).length), 61);
      else if (e.centered) e.text.trim().split("\n").forEach(function (l) { add(l.trim(), Math.max(0, Math.floor((61 - plain(l.trim()).length) / 2)), 61); });
      else if (e.type === "Scene Heading") add((e.number ? e.number + "  " : "") + e.text.trim().toUpperCase(), 0, 61);
      else add(e.text.replace(/\s+$/, ""), 0, 61);
    });
    return out.join("\n").replace(/\n+$/, "") + "\n";
  };

  var xml = function (s) { return s.replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"); };
  var fdxRuns = function (s) {
    var out = "", on = { Bold: false, Italic: false, Underline: false }, buf = "";
    var flush = function () {
      if (!buf) return;
      var style = Object.keys(on).filter(function (k) { return on[k]; }).join("+");
      out += "<Text" + (style ? ' Style="' + style + '"' : "") + ">" + xml(buf) + "</Text>";
      buf = "";
    };
    // a marker only styles when it has a partner later in the paragraph
    for (var i = 0; i < s.length; i++) {
      if (s[i] === "\\" && /[*_]/.test(s[i + 1] || "")) { buf += s[++i]; continue; }
      var mark = s.substr(i, 2) === "**" ? "**" : s[i] === "*" ? "*" : s[i] === "_" ? "_" : "";
      var key = mark === "**" ? "Bold" : mark === "*" ? "Italic" : "Underline";
      if (mark && (on[key] ? i > 0 && !/\s/.test(s[i - 1]) : /\S/.test(s[i + mark.length] || "") && s.indexOf(mark, i + mark.length + 1) >= 0)) { flush(); on[key] = !on[key]; i += mark.length - 1; continue; }
      buf += mark || s[i];
      if (mark) i += mark.length - 1;
    }
    flush();
    return out || "<Text></Text>";
  };
  var toFdx = function (doc) {
    var out = ['<?xml version="1.0" encoding="UTF-8" standalone="no" ?>', '<FinalDraft DocumentType="Script" Template="No" Version="1">', "<Content>"];
    var para = function (e, text) {
      var type = e.type === "Lyrics" ? "Dialogue" : e.type;
      return '<Paragraph Type="' + xml(type) + '"' + (e.centered ? ' Alignment="Center"' : "") + (e.number ? ' Number="' + xml(e.number) + '"' : "") + (e.newPage ? ' StartsNewPage="Yes"' : "") + ">" + fdxRuns(text === undefined ? e.text.trim() : text) + "</Paragraph>";
    };
    var els = doc.els.filter(function (e) { return e.type !== "Section" && e.type !== "Synopsis"; }), newPage = false, blocks = [];
    for (var i = 0; i < els.length; i++) {
      var e = els[i];
      if (e.type === "Page Break") { newPage = true; continue; }
      if (newPage) { e.newPage = true; newPage = false; }
      var block = [para(e)];
      if (e.type === "Character") while (els[i + 1] && SPEECH[els[i + 1].type]) block.push(para(els[++i]));
      if (e.dual && blocks.length && blocks[blocks.length - 1].cue) {
        var prev = blocks.pop();
        blocks.push({ xml: ["<Paragraph><DualDialogue>"].concat(prev.xml, block, ["</DualDialogue></Paragraph>"]) });
      } else blocks.push({ xml: block, cue: e.type === "Character" });
    }
    blocks.forEach(function (b) { out.push.apply(out, b.xml); });
    out.push("</Content>");
    if (doc.title.length) {
      out.push("<TitlePage><Content>");
      doc.title.forEach(function (t) { t.values.forEach(function (v) { out.push('<Paragraph Alignment="Center">' + fdxRuns(v) + "</Paragraph>"); }); });
      out.push("</Content></TitlePage>");
    }
    out.push("</FinalDraft>");
    return out.join("\n") + "\n";
  };

  var TRELBY = { "\\": "Scene Heading", ".": "Action", "_": "Character", ":": "Dialogue", "(": "Parenthetical", "/": "Transition", "=": "Shot", "@": "Action", "%": "Note" };
  var escMarks = function (s) { return s.replace(/([*_])/g, "\\$1"); };
  var capitals = function (els) { els.forEach(function (e) { if (/^(Scene Heading|Character|Transition|Shot)$/.test(e.type)) e.text = e.text.toUpperCase(); }); return els; };
  var fromTrelby = function (source) {
    var lines = source.replace(/^\uFEFF/, "").split(/\r?\n/), start = lines.findIndex(function (l) { return /^#Start-Script/.test(l); });
    // older files have no script marker: the text simply follows the last header line
    if (start < 0) lines.forEach(function (l, i) { if (/^#/.test(l)) start = i; });
    if (!/^#Version \d/.test(lines[0]) || start < 0) throw new Error("This isn't a Trelby screenplay.");
    var title = [], strings = [];
    lines.slice(0, start).forEach(function (l) {
      var m = /^#Title-String (?:[^,]*,){5},?(.*)$/.exec(l);
      if (m) m[1].split("\\n").forEach(function (v) { if (v.trim()) strings.push(v.trim()); });
    });
    if (strings.length) title.push({ key: "Title", values: [strings[0]] });
    if (strings.length > 1) title.push({ key: "Notes", values: strings.slice(1) });
    var els = [], buf = "", join = { ">": " ", "+": "  ", "&": "", "|": "\n" };
    lines.slice(start + 1).forEach(function (l) {
      if (l.length < 2) return;
      var lb = l[0], type = TRELBY[l[1]];
      if (!type || !(lb === "." || lb in join)) throw new Error("This Trelby script has a line this converter can't read.");
      buf += l.slice(2);
      if (lb !== ".") { buf += join[lb]; return; }
      // notes are the writer's private comments
      if (type !== "Note" && (buf.trim() || type === "Dialogue")) els.push({ type: type, text: escMarks(buf) });
      buf = "";
    });
    return { title: title, els: capitals(els) };
  };

  var xmlDoc = function (s, type) { var d = new DOMParser().parseFromString(s.replace(/^\uFEFF/, ""), type || "application/xml"); if (!type && d.getElementsByTagName("parsererror").length) throw new Error("This file is damaged."); return d; };
  var mark = function (text, bold, italic, underline) {
    if (!text.trim()) return text;
    var lead = /^\s*/.exec(text)[0], tail = /\s*$/.exec(text)[0], core = escMarks(text.trim());
    if (italic) core = "*" + core + "*";
    if (bold) core = "**" + core + "**";
    if (underline) core = "_" + core + "_";
    return lead + core + tail;
  };
  var fromFadein = function (source) {
    var root = xmlDoc(source).documentElement;
    var child = function (el, name) { return el ? Array.from(el.children).filter(function (c) { return c.nodeName === name; }) : []; };
    var body = child(root, "paragraphs")[0];
    if (!body) throw new Error("This isn't a readable Fade In script.");
    var runs = function (p) { return child(p, "text").map(function (t) { return mark(t.textContent, t.getAttribute("bold") === "1", t.getAttribute("italic") === "1", t.getAttribute("underline") === "1"); }).join(""); };
    var els = [];
    child(body, "para").forEach(function (p) {
      var st = child(p, "style")[0], a = function (n) { return st ? st.getAttribute(n) : null; };
      var type = a("basestylename") || a("basestyle") || a("name") || "Action";
      if (type === "Normal Text") type = "Action";
      var e = { type: type, text: runs(p) };
      if (type === "Parenthetical" && e.text.trim() && e.text.trim()[0] !== "(") e.text = "(" + e.text.trim() + ")";
      if (a("align") === "center" && type === "Action") e.centered = true;
      if (a("dualdialogue") === "1" && type === "Character") e.dual = true;
      if (a("pagebreakbefore") === "1") els.push({ type: "Page Break", text: "" });
      if (e.text.trim()) els.push(e);
    });
    var strings = [];
    child(child(root, "titlepage")[0], "para").forEach(function (p) { runs(p).split("\n").forEach(function (v) { if (v.trim()) strings.push(v.trim()); }); });
    var title = [];
    if (strings.length) title.push({ key: "Title", values: [strings[0]] });
    if (strings.length > 1) title.push({ key: "Notes", values: strings.slice(1) });
    return { title: title, els: capitals(els) };
  };

  var CELTX = { sceneheading: "Scene Heading", action: "Action", character: "Character", dialog: "Dialogue", parenthetical: "Parenthetical", transition: "Transition", shot: "Shot" };
  var fromCeltx = function (htmls) {
    var els = [], title = [];
    htmls.forEach(function (html) {
      var d = xmlDoc(html, "text/html");
      var author = d.querySelector('meta[name="Author"]');
      var name = d.title.trim();
      if (!title.length && name && name !== "Screenplay") title.push({ key: "Title", values: [name] });
      if (author && author.content.trim() && !title.some(function (t) { return t.key === "Author"; })) title.push({ key: "Author", values: [author.content.trim()] });
      var walk = function (n) {
        if (n.nodeType === 3) return n.nodeValue.replace(/\s+/g, " ");
        if (n.nodeType !== 1) return "";
        if (n.localName === "br") return "\n";
        var t = Array.from(n.childNodes).map(walk).join(""), css = n.getAttribute("style") || "";
        var b = n.localName === "b" || n.localName === "strong" || /font-weight:\s*bold/.test(css), i = n.localName === "i" || n.localName === "em" || /font-style:\s*italic/.test(css), u = n.localName === "u" || /underline/.test(css);
        if (!(b || i || u) || !t.trim()) return t;
        var lead = /^\s*/.exec(t)[0], tail = /\s*$/.exec(t)[0], core = t.trim();
        if (i) core = "*" + core + "*";
        if (b) core = "**" + core + "**";
        if (u) core = "_" + core + "_";
        return lead + core + tail;
      };
      d.querySelectorAll("body p").forEach(function (p) {
        var type = CELTX[p.className] || "Action";
        var text = walk(p).replace(/\u00a0/g, " ").replace(/ *\n */g, "\n").replace(/^\s+|\s+$/g, "");
        // Celtx hard-wraps the source; only action keeps deliberate line breaks
        if (type !== "Action") text = text.replace(/\n+/g, " ");
        if (text) els.push({ type: type, text: text });
      });
    });
    return { title: title, els: capitals(els) };
  };

  window.ConvertScreenplayFile = async function (file, ext, target) {
    if (file.size > 30 * 1024 * 1024) throw new Error("This file is too large to convert here.");
    var doc;
    if (ext === "trelby") doc = fromTrelby(await file.text());
    else {
      var z;
      try { z = await window.JSZip.loadAsync(await file.arrayBuffer()); } catch (e) { throw new Error("This file is damaged or not a " + (ext === "celtx" ? "Celtx project." : "Fade In script.")); }
      var read = async function (f) { var s = await f.async("string"); if (s.length > 60 * 1024 * 1024) throw new Error("This file is too large to convert here."); return s; };
      if (ext === "fadein") {
        var x = z.file("document.xml");
        if (!x) throw new Error("This isn't a readable Fade In script (password-protected files can't be opened).");
        doc = fromFadein(await read(x));
      } else {
        var scripts = z.file(/(^|\/)script[^\/]*\.html$/i);
        if (!scripts.length) throw new Error("No script was found in this Celtx project.");
        doc = fromCeltx(await Promise.all(scripts.map(read)));
      }
    }
    if (!doc.els.length) throw new Error("No script text found in this file.");
    return new Blob([target === "fdx" ? toFdx(doc) : target === "fountain" ? toFountain(doc) : toText(doc)], { type: target === "fdx" ? "application/xml" : "text/plain" });
  };

  window.ConvertScreenplay = function (source, ext, target) {
    var doc = ext === "fdx" ? fromFdx(source) : fromFountain(source);
    if (!doc.els.length) throw new Error("No script text found in this file.");
    return target === "fdx" ? toFdx(doc) : target === "fountain" ? toFountain(doc) : toText(doc);
  };
})();
