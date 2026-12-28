// Desktop publishing and technical writing sources to text: FrameMaker MIF, Adobe InCopy ICML/WCML, DITA topics.
(function () {
  var decode = function (u8, fallback) {
    if (u8[0] === 0xff && u8[1] === 0xfe) return new TextDecoder("utf-16le").decode(u8);
    if (u8[0] === 0xfe && u8[1] === 0xff) return new TextDecoder("utf-16be").decode(u8);
    try { return new TextDecoder("utf-8", { fatal: true }).decode(u8); } catch (e) { return new TextDecoder(fallback).decode(u8); }
  };
  var xml = function (text) {
    if (/<!ENTITY\b/i.test(text)) throw new Error("XML entities in documents are unsupported.");
    var d = new DOMParser().parseFromString(text.replace(/<!DOCTYPE[^>[]*>/i, ""), "application/xml");
    if (d.getElementsByTagName("parsererror").length) throw new Error("This file's XML is damaged or uses entities this converter doesn't know.");
    return d;
  };
  var tidy = function (s) { return s.replace(/[ \t]+$/gm, "").replace(/\n{3,}/g, "\n\n").replace(/^\n+|\n+$/g, "") + "\n"; };

  // ---------- FrameMaker ----------
  var parseMif = function (s) {
    var root = { name: "", kids: [], value: "" }, stack = [root], i = 0, n = s.length, lineStart = true;
    while (i < n) {
      var c = s[i], top = stack[stack.length - 1];
      if (c === "\n" || c === "\r") { lineStart = true; i++; continue; }
      // lines starting with = or & carry embedded graphic data
      if (lineStart && (c === "=" || c === "&")) { while (i < n && s[i] !== "\n") i++; continue; }
      lineStart = false;
      if (c === "#") { while (i < n && s[i] !== "\n") i++; }
      else if (c === "<") {
        var m = /[^\s>]*/y; m.lastIndex = i + 1;
        var name = m.exec(s)[0], node = { name: name, kids: [], value: "" };
        top.kids.push(node); stack.push(node); i = m.lastIndex;
        if (stack.length > 60) throw new Error("This MIF file is damaged.");
      } else if (c === ">") { if (stack.length > 1) stack.pop(); i++; }
      else if (c === "`") {
        var end = s.indexOf("'", i + 1);
        if (end < 0) throw new Error("This MIF file is cut off.");
        top.value += s.slice(i + 1, end); i = end + 1;
      } else if (/\s/.test(c)) i++;
      else { var w = /[^\s<>`#]+/y; w.lastIndex = i; top.value += w.exec(s)[0]; i = w.lastIndex; }
    }
    if (stack.length > 1) throw new Error("This MIF file is cut off.");
    return root;
  };
  var HEXCHAR = { "04": "", "05": "", "08": "\t", "09": "\n", "0a": "\n", "10": "\u2007", "11": "\u00a0", "12": "\u2009", "13": "\u2002", "14": "\u2003", "15": "\u2011" };
  var unescapeMif = function (v) {
    return v.replace(/\\(x([0-9a-fA-F]{2}) ?|u([0-9a-fA-F]{4})|[\s\S])/g, function (m, e, x, u) {
      if (x) return HEXCHAR[x.toLowerCase()] !== undefined ? HEXCHAR[x.toLowerCase()] : new TextDecoder("macintosh").decode(new Uint8Array([parseInt(x, 16)]));
      if (u) return String.fromCharCode(parseInt(u, 16));
      return e === "t" ? "\t" : e === "q" ? "'" : e === "Q" ? "`" : e;
    });
  };
  var CHARS = { Tab: "\t", HardSpace: "\u00a0", HardHyphen: "\u2011", HardReturn: "\n", EnDash: "\u2013", EmDash: "\u2014", EnSpace: "\u2002", EmSpace: "\u2003", ThinSpace: "\u2009", NumberSpace: "\u2007", Cent: "\u00a2", Pound: "\u00a3", Yen: "\u00a5", SoftHyphen: "", DiscHyphen: "", NoHyphen: "" };
  window.ConvertMif = function (u8) {
    var source = decode(u8, "macintosh");
    if (!/^\uFEFF?<(MIFFile|Book|Maker(Screen)?File)\b/.test(source)) throw new Error("This isn't a FrameMaker MIF file.");
    var root = parseMif(source);
    var kids = function (node, name) { return node.kids.filter(function (k) { return k.name === name; }); };
    var one = function (node, name) { return node && kids(node, name)[0]; };
    var text = function (node, name) { var k = one(node, name); return k ? unescapeMif(k.value) : ""; };
    var hidden = {}, tables = {}, variables = {};
    kids(root, "Page").forEach(function (p) {
      if (/MasterPage|ReferencePage/.test(text(p, "PageType"))) kids(p, "TextRect").forEach(function (r) { hidden[text(r, "ID")] = true; });
    });
    kids(root, "Tbls").forEach(function (t) { kids(t, "Tbl").forEach(function (tbl) { tables[text(tbl, "TblID")] = tbl; }); });
    kids(root, "VariableFormats").forEach(function (v) { kids(v, "VariableFormat").forEach(function (f) { variables[text(f, "VariableName")] = text(f, "VariableDef"); }); });
    var out = [], depth = 0;
    var paragraph = function (para) {
      var line = text(para, "PgfNumString"), anchored = [];
      kids(para, "ParaLine").forEach(function (pl) {
        pl.kids.forEach(function (k) {
          if (k.name === "String") line += unescapeMif(k.value);
          else if (k.name === "Char") line += CHARS[k.value] || "";
          else if (k.name === "ATbl") anchored.push(k.value);
          else if (k.name === "Variable") { var def = variables[text(k, "VariableName")]; if (def && def.indexOf("<$") < 0) line += def; }
        });
      });
      out.push(line);
      anchored.forEach(table);
    };
    var table = function (id) {
      var tbl = tables[id];
      if (!tbl || ++depth > 8) return;
      delete tables[id];
      var title = one(tbl, "TblTitle");
      if (title) kids(one(title, "TblTitleContent") || title, "Para").forEach(paragraph);
      ["TblH", "TblBody", "TblF"].forEach(function (section) {
        kids(tbl, section).forEach(function (sec) {
          kids(sec, "Row").forEach(function (row) {
            var cells = kids(row, "Cell").map(function (cell) {
              var start = out.length, content = one(cell, "CellContent");
              if (content) kids(content, "Para").forEach(paragraph);
              return out.splice(start).join(" ").replace(/\s+/g, " ").trim();
            });
            if (cells.some(Boolean)) out.push(cells.join("\t"));
          });
        });
      });
      depth--;
    };
    kids(root, "TextFlow").forEach(function (flow) {
      var paras = kids(flow, "Para");
      var onHidden = paras.some(function (p) { return kids(p, "ParaLine").some(function (l) { return hidden[text(l, "TextRectID")]; }); });
      if (!onHidden) paras.forEach(paragraph);
    });
    var result = tidy(out.join("\n"));
    if (!result.trim()) throw new Error("No body text found in this MIF file.");
    return result;
  };

  // ---------- InCopy ----------
  window.ConvertInCopy = function (u8) {
    var doc = xml(decode(u8, "windows-1252"));
    // WoodWing .wcml wraps one InCopy document per story
    var documents = doc.documentElement.nodeName === "Document" ? [doc.documentElement] : Array.from(doc.getElementsByTagName("Document"));
    if (!documents.length) throw new Error("This isn't an InCopy ICML or WCML file.");
    var walk = function (node, depth) {
      if (depth > 60) return "";
      var out = "";
      Array.from(node.childNodes).forEach(function (k) {
        if (k.nodeType !== 1) return;
        var name = k.localName;
        if (name === "Content") out += Array.from(k.childNodes).map(function (t) { return t.nodeType === 3 || t.nodeType === 4 ? t.nodeValue : ""; }).join("").replace(/[\u2028\u2029]/g, "\n");
        else if (name === "Br") out += "\n";
        else if (name === "Properties" || name === "Note") return;
        else if (name === "Change" && k.getAttribute("ChangeType") === "DeletedText") return;
        else if (name === "Footnote") out += " [footnote: " + walk(k, depth + 1).replace(/\s+/g, " ").trim() + "]";
        else if (name === "Table") {
          var rows = [];
          Array.from(k.children).forEach(function (cell) {
            if (cell.localName !== "Cell") return;
            var at = (cell.getAttribute("Name") || "0:0").split(":").map(Number);
            (rows[at[1]] = rows[at[1]] || [])[at[0]] = walk(cell, depth + 1).replace(/\s+/g, " ").trim();
          });
          out += "\n" + rows.filter(Boolean).map(function (r) { return Array.from(r, function (c) { return c || ""; }).join("\t"); }).join("\n") + "\n";
        } else out += walk(k, depth + 1);
      });
      return out;
    };
    var stories = documents.reduce(function (list, d) { return list.concat(Array.from(d.children).filter(function (c) { return c.localName === "Story"; })); }, []);
    var result = tidy(stories.map(function (s) { return walk(s, 0); }).join("\n\n"));
    if (!result.trim()) throw new Error("No story text found in this InCopy file.");
    return result;
  };

  // ---------- DITA ----------
  window.ConvertDita = function (u8, target) {
    var doc = xml(decode(u8, "windows-1252")), root = doc.documentElement;
    if (!/^(dita|topic|concept|task|reference|glossentry|troubleshooting|glossgroup)$/.test(root.localName) && !/topic\//.test(root.getAttribute("class") || "")) throw new Error("This isn't a DITA topic. (.ditamap files only list other topics.)");
    var md = target === "md", out = [], line = "";
    var flush = function () { var t = line.replace(/\s+/g, " ").trim(); if (t) out.push(t); line = ""; };
    var blank = function () { flush(); if (out.length && out[out.length - 1] !== "") out.push(""); };
    var SKIP = /^(prolog|titlealts|draft-comment|required-cleanup|indexterm|data|metadata)$/;
    var BLOCK = /^(p|shortdesc|abstract|section|example|context|result|prereq|postreq|body|conbody|taskbody|refbody|note|lq|fig|table|simpletable|dl|dlentry|cmd|info|stepresult|stepxmp|glossdef|steps-informal|div|sectiondiv|bodydiv|title|steps|steps-unordered|ul|ol|sl|choices|related-links)$/;
    var walk = function (node, level, list) {
      Array.from(node.childNodes).forEach(function (k) {
        if (k.nodeType === 3 || k.nodeType === 4) { line += k.nodeValue; return; }
        if (k.nodeType !== 1) return;
        var name = k.localName;
        if (SKIP.test(name)) return;
        if (name === "title" || name === "glossterm") {
          blank();
          walk(k, level, list);
          var heading = line.replace(/\s+/g, " ").trim(); line = "";
          if (heading) out.push(md ? "######".slice(0, Math.min(level, 6)) + " " + heading : heading, "");
        } else if (/^(topic|concept|task|reference|glossentry|troubleshooting)$/.test(name)) { blank(); walk(k, level + 1, list); blank(); }
        else if (name === "section" || name === "example" || name === "fig") { blank(); walk(k, level + 1, list); blank(); }
        else if (/^(codeblock|screen|pre|msgblock|lines)$/.test(name)) {
          blank();
          var code = k.textContent.replace(/^\n+|\s+$/g, "");
          out.push(md ? "```\n" + code + "\n```" : code, "");
        } else if (/^(li|sli|step|substep|choice)$/.test(name)) {
          flush();
          var start = out.length;
          walk(k, level, (list || 0) + 1); flush();
          var item = out.splice(start).filter(Boolean), pad = new Array((list || 0) + 1).join("  ");
          item.forEach(function (t, i) { out.push(pad + (i ? "  " + t.replace(/^\s+/, "") : "- " + t)); });
        } else if (/^(row|strow|sthead|chrow|chhead|proprow|prophead)$/.test(name)) {
          flush();
          var cells = Array.from(k.children).map(function (c) { var at = out.length; walk(c, level, list); flush(); return out.splice(at).filter(Boolean).join(" ").replace(/\|/g, md ? "\\|" : "|"); });
          out.push(md ? "| " + cells.join(" | ") + " |" : cells.join("\t"));
          var previous = k.previousElementSibling;
          if (md && (!previous || !/row$/.test(previous.localName)) && k.parentElement.localName !== "tbody") out.push("|" + cells.map(function () { return " --- |"; }).join(""));
        } else if (name === "dt") { blank(); walk(k, level, list); line += ": "; }
        else if (name === "note") { blank(); line += "Note: "; walk(k, level, list); blank(); }
        else if (name === "link") { flush(); var t = k.textContent.replace(/\s+/g, " ").trim() || k.getAttribute("href") || ""; out.push("- " + t); }
        else if (BLOCK.test(name)) { if (name !== "dlentry") blank(); walk(k, level, list); if (name !== "dlentry") blank(); else flush(); }
        else if (name === "image") { var alt = k.textContent.trim() || k.getAttribute("alt") || k.getAttribute("href") || ""; if (alt) line += "[image: " + alt + "]"; }
        else if (name === "xref" && !k.textContent.trim()) line += k.getAttribute("href") || "";
        else walk(k, level, list);
      });
    };
    var top = root.localName === "dita" ? root : { childNodes: [root] };
    walk(top, 0, 0); flush();
    var result = tidy(out.join("\n"));
    if (!result.trim()) throw new Error("No text found in this DITA topic.");
    return result;
  };
})();
