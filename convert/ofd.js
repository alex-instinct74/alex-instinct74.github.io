// OFD documents (China's fixed-layout standard) to one SVG per page plus the text.
(function () {
  var kids = function (el, name) { return el ? Array.from(el.children).filter(function (c) { return !name || c.localName === name; }) : []; };
  var kid = function (el, name) { return kids(el, name)[0]; };
  var all = function (el, name) { return el ? Array.from(el.getElementsByTagNameNS("*", name)) : []; };
  var esc = function (s) { return String(s).replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"); };
  var nums = function (s) { return String(s || "").trim().split(/\s+/).map(Number).filter(isFinite); };
  var f = function (v) { return String(Math.round(v * 1000) / 1000); };
  var box = function (el, name) { var v = nums(el && el.getAttribute(name || "Boundary")); return v.length === 4 ? v : null; };
  var mime = function (b) {
    if (b[0] === 0x89 && b[1] === 0x50) return "image/png";
    if (b[0] === 0xff && b[1] === 0xd8) return "image/jpeg";
    if (b[0] === 0x47 && b[1] === 0x49) return "image/gif";
    if (b[0] === 0x42 && b[1] === 0x4d) return "image/bmp";
    return null;
  };
  var base64 = function (b) { var s = ""; for (var i = 0; i < b.length; i += 32768) s += String.fromCharCode.apply(null, b.subarray(i, i + 32768)); return btoa(s); };
  // "g count value" repeats one advance
  var deltas = function (s, limit) {
    var t = String(s || "").trim().split(/\s+/).filter(Boolean), out = [];
    for (var i = 0; i < t.length && out.length < limit; i++) {
      if (t[i] === "g") { var n = Number(t[i + 1]), v = Number(t[i + 2]); i += 2; for (var k = 0; k < n && out.length < limit; k++) out.push(v); }
      else out.push(Number(t[i]));
    }
    return out;
  };
  var pathData = function (s) {
    var t = String(s || "").trim().split(/\s+/), out = [], need = { S: 2, M: 2, L: 2, Q: 4, B: 6, A: 7, C: 0 };
    for (var i = 0; i < t.length;) {
      var op = t[i++];
      if (!(op in need)) continue;
      var v = t.slice(i, i + need[op]).map(Number);
      if (v.length < need[op] || !v.every(isFinite)) break;
      i += need[op];
      out.push((op === "S" ? "M" : op === "B" ? "C" : op === "C" ? "Z" : op) + v.join(" "));
    }
    return out.join("");
  };
  window.ConvertOfd = async function (file, JSZip) {
    var zip;
    try { zip = await JSZip.loadAsync(await file.arrayBuffer()); } catch (e) { throw new Error("This is not a readable OFD document."); }
    var lookup = new Map(), unpacked = 0, notes = new Set();
    Object.keys(zip.files).forEach(function (n) { lookup.set(n.replace(/\\/g, "/").replace(/^\//, "").toLowerCase(), zip.files[n]); });
    var resolve = function (loc, from) {
      loc = String(loc || "").trim().replace(/\\/g, "/");
      var parts = loc[0] === "/" ? [] : from.split("/").slice(0, -1);
      loc.split("/").forEach(function (p) { if (p === "..") parts.pop(); else if (p && p !== ".") parts.push(p); });
      return parts.join("/");
    };
    var bytes = async function (path) {
      var entry = lookup.get(path.toLowerCase());
      if (!entry) return null;
      var size = (entry._data && entry._data.uncompressedSize) || 0;
      if (size > 32 * 1024 * 1024 || (unpacked += size) > 160 * 1024 * 1024) throw new Error("This document unpacks to more than the browser can handle.");
      return entry.async("uint8array");
    };
    var xml = async function (path) {
      var b = await bytes(path);
      if (!b) return null;
      var doc = new DOMParser().parseFromString(new TextDecoder("utf-8").decode(b), "application/xml");
      if (doc.getElementsByTagName("parsererror").length) throw new Error("This OFD document is damaged.");
      return doc.documentElement;
    };
    var root = await xml("OFD.xml");
    if (!root) throw new Error("This is not an OFD document.");
    var bodies = kids(root, "DocBody"), outputs = [], texts = [], pageNo = 0, written = 0, enc = new TextEncoder();
    for (var body of bodies) {
      var docLoc = kid(body, "DocRoot");
      if (!docLoc) continue;
      var docPath = resolve(docLoc.textContent, "OFD.xml"), doc = await xml(docPath);
      if (!doc) continue;
      var common = kid(doc, "CommonData"), fonts = new Map(), media = new Map(), params = new Map(), spaces = new Map(), units = new Map();
      var resources = async function (locEl) {
        var path = resolve(locEl.textContent, docPath), res = await xml(path);
        if (!res) return;
        var baseLoc = res.getAttribute("BaseLoc"), base = baseLoc ? resolve(baseLoc, path) + "/x" : path;
        all(res, "Font").forEach(function (e) { var file = kid(e, "FontFile"); fonts.set(e.getAttribute("ID"), { name: e.getAttribute("FontName") || "", family: e.getAttribute("FamilyName") || "", file: file ? resolve(file.textContent, base) : null }); });
        all(res, "MultiMedia").forEach(function (e) { var file = kid(e, "MediaFile"); if (file) media.set(e.getAttribute("ID"), resolve(file.textContent, base)); });
        all(res, "DrawParam").forEach(function (e) { params.set(e.getAttribute("ID"), e); });
        all(res, "ColorSpace").forEach(function (e) { spaces.set(e.getAttribute("ID"), e.getAttribute("Type")); });
        all(res, "CompositeGraphicUnit").forEach(function (e) { units.set(e.getAttribute("ID"), e); });
      };
      for (var tag of ["PublicRes", "DocumentRes"]) for (var el of kids(common, tag)) await resources(el);
      var color = function (el, fallback) {
        if (!el) return fallback;
        if (kid(el, "Pattern")) { notes.add("Gradients and patterns are drawn as one flat color or left out."); return "none"; }
        var v = String(el.getAttribute("Value") || "").trim().split(/\s+/).filter(Boolean).map(function (x) { return x[0] === "#" ? parseInt(x.slice(1), 16) : Number(x); });
        var alpha = el.hasAttribute("Alpha") ? Number(el.getAttribute("Alpha")) / 255 : 1, type = spaces.get(el.getAttribute("ColorSpace"));
        if (!v.length) {
          var seg = all(el, "Color")[0];
          if (seg) { notes.add("Gradients and patterns are drawn as one flat color or left out."); return color(seg, fallback); }
          if (kids(el).length) { notes.add("Gradients and patterns are drawn as one flat color or left out."); return "none"; }
          return fallback;
        }
        var rgb = type === "GRAY" || v.length === 1 ? [v[0], v[0], v[0]] : type === "CMYK" || v.length === 4 ? [0, 1, 2].map(function (i) { return 255 * (1 - v[i] / 255) * (1 - v[3] / 255); }) : v;
        var c = "rgb(" + rgb.slice(0, 3).map(function (x) { return Math.max(0, Math.min(255, Math.round(x) || 0)); }).join(",") + ")";
        return alpha < 1 ? c.replace("rgb", "rgba").replace(")", "," + f(Math.max(0, alpha)) + ")") : c;
      };
      var style = function (id) {
        var out = {}, chain = [];
        while (id && params.has(id) && chain.length < 16) { var p = params.get(id); chain.unshift(p); id = p.getAttribute("Relative"); }
        chain.forEach(function (p) {
          if (p.hasAttribute("LineWidth")) out.width = Number(p.getAttribute("LineWidth"));
          if (kid(p, "FillColor")) out.fill = color(kid(p, "FillColor"));
          if (kid(p, "StrokeColor")) out.stroke = color(kid(p, "StrokeColor"));
        });
        return out;
      };
      var usedFonts = new Set(), pageText, clipId = 0;
      var draw = async function (object, inherited, depth) {
        var name = object.localName;
        if (depth > 8 || object.getAttribute("Visible") === "false") return "";
        if (name === "PageBlock") { var group = ""; for (var c of kids(object)) group += await draw(c, inherited, depth + 1); return group; }
        var bound = box(object);
        if (!bound) return "";
        var st = Object.assign({}, inherited, style(object.getAttribute("DrawParam")));
        var ctm = nums(object.getAttribute("CTM")), matrix = ctm.length === 6 ? " matrix(" + ctm.join(" ") + ")" : "";
        var alpha = object.hasAttribute("Alpha") ? Math.max(0, Math.min(255, Number(object.getAttribute("Alpha")))) / 255 : 1;
        var fill = color(kid(object, "FillColor"), st.fill), stroke = color(kid(object, "StrokeColor"), st.stroke);
        var width = object.hasAttribute("LineWidth") ? Number(object.getAttribute("LineWidth")) : st.width === undefined ? 0.353 : st.width;
        var inner = "";
        if (name === "TextObject") {
          var font = fonts.get(object.getAttribute("Font")) || {}, size = Number(object.getAttribute("Size")) || 3, x = 0, y = 0;
          usedFonts.add(object.getAttribute("Font"));
          var serif = /宋|song|serif|times|fangsong|仿|楷|kai/i.test(font.name + font.family);
          // embedded subsets used through glyph numbers often lack a character map, so fall back to a system face
          var family = (kid(object, "CGTransform") ? "'" : "'f" + object.getAttribute("Font") + "', '") + String(font.family || font.name).replace(/['\\;]/g, "") + "', '" + String(font.name).replace(/['\\;]/g, "") + "', " + (/courier|mono/i.test(font.name) ? "monospace" : serif ? "serif" : "sans-serif");
          var scale = Number(object.getAttribute("HScale") || 1);
          if (kid(object, "CGTransform")) notes.add("Some text uses custom glyph substitutions, which are drawn with ordinary characters.");
          for (var code of kids(object, "TextCode")) {
            var chars = Array.from(code.textContent.replace(/[\r\n\t]+/g, ""));
            if (chars.length > 20000) throw new Error("This OFD document is damaged.");
            if (code.hasAttribute("X")) x = Number(code.getAttribute("X"));
            if (code.hasAttribute("Y")) y = Number(code.getAttribute("Y"));
            var dx = deltas(code.getAttribute("DeltaX"), chars.length), dy = deltas(code.getAttribute("DeltaY"), chars.length), xs = [], ys = [];
            chars.forEach(function (ch, i) { xs.push(f(x / scale)); ys.push(f(y)); x += dx[i] || 0; y += dy[i] || 0; });
            if (!chars.length) continue;
            pageText.push({ x: bound[0] + Number(code.getAttribute("X") || 0), y: bound[1] + Number(code.getAttribute("Y") || 0), size: size, text: chars.join(""), end: bound[0] + bound[2] });
            var placed = dx.length || dy.length ? ' x="' + xs.join(" ") + '" y="' + ys.join(" ") + '"' : ' x="' + xs[0] + '" y="' + ys[0] + '"';
            inner += "<text" + placed + (scale !== 1 ? ' transform="scale(' + f(scale) + ' 1)"' : "") + ' xml:space="preserve">' + esc(chars.join("")) + "</text>";
          }
          var doFill = object.getAttribute("Fill") !== "false", doStroke = object.getAttribute("Stroke") === "true";
          var weight = Number(object.getAttribute("Weight") || 400);
          inner = '<g style="font-family:' + esc(family) + '" font-size="' + f(size) + '" fill="' + (doFill ? fill || "#000" : "none") + '"' +
            (doStroke ? ' stroke="' + (stroke || "#000") + '" stroke-width="' + f(width) + '"' : "") + (weight >= 600 ? ' font-weight="bold"' : "") + (object.getAttribute("Italic") === "true" ? ' font-style="italic"' : "") + ">" + inner + "</g>";
        } else if (name === "PathObject") {
          var d = kid(object, "AbbreviatedData");
          if (!d) return "";
          var strokes = object.getAttribute("Stroke") !== "false", fills = object.getAttribute("Fill") === "true";
          var dash = nums(object.getAttribute("DashPattern"));
          inner = '<path d="' + pathData(d.textContent) + '" fill="' + (fills ? fill || "none" : "none") + '" stroke="' + (strokes ? stroke || "#000" : "none") + '" stroke-width="' + f(width) + '"' +
            (dash.length ? ' stroke-dasharray="' + dash.join(" ") + '"' : "") + (object.getAttribute("Rule") === "Even-Odd" ? ' fill-rule="evenodd"' : "") + "/>";
        } else if (name === "ImageObject") {
          var path = media.get(object.getAttribute("ResourceID")), data = path && await bytes(path), type = data && mime(data);
          if (!type) { notes.add("Pictures in formats a browser can't show (such as JBIG2) are left out."); return ""; }
          if ((written += data.length) > 96 * 1024 * 1024) throw new Error("This document's pictures are too large to convert here.");
          inner = '<image width="1" height="1" preserveAspectRatio="none" href="data:' + type + ";base64," + base64(data) + '"/>';
          if (ctm.length !== 6) matrix = " scale(" + f(bound[2]) + " " + f(bound[3]) + ")";
        } else if (name === "CompositeObject") {
          var unit = units.get(object.getAttribute("ResourceID")), content = kid(unit, "Content");
          for (var child of kids(content)) inner += await draw(child, st, depth + 1);
        } else return "";
        var id = "c" + (++clipId);
        return '<g transform="translate(' + f(bound[0]) + " " + f(bound[1]) + ')"' + (alpha < 1 ? ' opacity="' + f(alpha) + '"' : "") + '><clipPath id="' + id + '"><rect x="-0.3" y="-0.3" width="' + f(bound[2] + 0.6) + '" height="' + f(bound[3] + 0.6) + '"/></clipPath><g clip-path="url(#' + id + ')"><g' + (matrix ? ' transform="' + matrix.trim() + '"' : "") + ">" + inner + "</g></g></g>";
      };
      var layers = async function (page) {
        var out = { Background: "", Body: "", Foreground: "" };
        for (var layer of kids(kid(page, "Content"), "Layer")) {
          var kind = layer.getAttribute("Type") || "Body", st = style(layer.getAttribute("DrawParam")), markup = "";
          for (var obj of kids(layer)) markup += await draw(obj, st, 0);
          out[kind in out ? kind : "Body"] += markup;
        }
        return out;
      };
      var templates = new Map();
      kids(common, "TemplatePage").forEach(function (t) { templates.set(t.getAttribute("ID"), t); });
      var annotations = new Map(), annLoc = kid(doc, "Annotations");
      if (annLoc) {
        var annPath = resolve(annLoc.textContent, docPath), ann = await xml(annPath);
        kids(ann, "Page").forEach(function (p) { var loc = kid(p, "FileLoc"); if (loc) annotations.set(p.getAttribute("PageID"), resolve(loc.textContent, annPath)); });
      }
      // electronic seals: the stamp picture sits inside the signature value
      var stamps = new Map(), sigLoc = kid(body, "Signatures");
      if (sigLoc) {
        var listPath = resolve(sigLoc.textContent, "OFD.xml"), list = await xml(listPath);
        for (var sig of kids(list, "Signature")) {
          var sigPath = resolve(sig.getAttribute("BaseLoc"), listPath), info = await xml(sigPath);
          if (!info) continue;
          var annots = all(info, "StampAnnot"), value = kid(info, "SignedValue");
          if (!annots.length || !value) continue;
          var der = await bytes(resolve(value.textContent, sigPath)), start = -1, stop = -1;
          for (var i = 0; der && i + 8 < der.length; i++) {
            if (start < 0 && der[i] === 0x89 && der[i + 1] === 0x50 && der[i + 2] === 0x4e && der[i + 3] === 0x47) start = i;
            else if (start >= 0 && der[i] === 0x49 && der[i + 1] === 0x45 && der[i + 2] === 0x4e && der[i + 3] === 0x44) { stop = i + 8; break; }
          }
          if (start < 0 || stop < 0) { notes.add("A seal stored in a form this converter can't draw is left out."); continue; }
          var href = "data:image/png;base64," + base64(der.subarray(start, stop));
          annots.forEach(function (a) {
            var b = box(a), ref = a.getAttribute("PageRef");
            if (b) stamps.set(ref, (stamps.get(ref) || "") + '<image x="' + f(b[0]) + '" y="' + f(b[1]) + '" width="' + f(b[2]) + '" height="' + f(b[3]) + '" preserveAspectRatio="none" href="' + href + '"/>');
          });
        }
      }
      var fontCache = new Map();
      for (var pageRef of kids(kid(doc, "Pages"), "Page")) {
        if (++pageNo > 200) throw new Error("This document has more than 200 pages, too many to convert here.");
        var pagePath = resolve(pageRef.getAttribute("BaseLoc"), docPath), page = await xml(pagePath);
        if (!page) throw new Error("A page is missing from this OFD document.");
        for (var pr of kids(page, "PageRes")) await resources({ textContent: "/" + resolve(pr.textContent, pagePath) });
        pageText = []; usedFonts = new Set();
        var back = "", middle = "", front = "";
        for (var use of kids(page, "Template")) {
          var t = templates.get(use.getAttribute("TemplateID"));
          if (!t) continue;
          var tl = await layers(await xml(resolve(t.getAttribute("BaseLoc"), docPath)));
          var z = use.getAttribute("ZOrder") || t.getAttribute("ZOrder") || "Background", markup = tl.Background + tl.Body + tl.Foreground;
          if (z === "Foreground") front += markup; else if (z === "Body") middle += markup; else back += markup;
        }
        var own = await layers(page), extra = "";
        var annotPath = annotations.get(pageRef.getAttribute("ID"));
        if (annotPath) for (var annot of kids(await xml(annotPath), "Annot")) {
          var look = kid(annot, "Appearance");
          if (!look || annot.getAttribute("Visible") === "false") continue;
          var lb = box(look) || [0, 0, 0, 0], marks = "";
          for (var o of kids(look)) marks += await draw(o, {}, 0);
          extra += '<g transform="translate(' + f(lb[0]) + " " + f(lb[1]) + ')">' + marks + "</g>";
        }
        var area = box(kid(kid(page, "Area"), "PhysicalBox") ? { getAttribute: function () { return kid(kid(page, "Area"), "PhysicalBox").textContent; } } : null) ||
          nums(kid(kid(common, "PageArea"), "PhysicalBox") && kid(kid(common, "PageArea"), "PhysicalBox").textContent);
        if (area.length !== 4 || !(area[2] > 0 && area[3] > 0)) area = [0, 0, 210, 297];
        var faces = "";
        for (var id of usedFonts) {
          var fo = fonts.get(id);
          if (!fo || !fo.file) continue;
          if (!fontCache.has(id)) {
            var fb = await bytes(fo.file);
            fontCache.set(id, fb && fb.length < 12 * 1024 * 1024 ? "@font-face{font-family:'f" + id + "';src:url(data:font/ttf;base64," + base64(fb) + ")}" : "");
          }
          faces += fontCache.get(id);
        }
        var svg = '<svg xmlns="http://www.w3.org/2000/svg" width="' + f(area[2]) + 'mm" height="' + f(area[3]) + 'mm" viewBox="' + area.map(f).join(" ") + '">' +
          (faces ? "<style>" + faces + "</style>" : "") + '<rect x="' + f(area[0]) + '" y="' + f(area[1]) + '" width="' + f(area[2]) + '" height="' + f(area[3]) + '" fill="#fff"/>' +
          back + middle + own.Background + own.Body + own.Foreground + front + extra + (stamps.get(pageRef.getAttribute("ID")) || "") + "</svg>";
        if ((written += svg.length) > 160 * 1024 * 1024) throw new Error("This document is too large to convert here.");
        outputs.push({ name: "page-" + String(pageNo).padStart(3, "0") + ".svg", data: enc.encode(svg) });
        // reading order: top to bottom, then left to right; runs on one baseline join into a line
        pageText.sort(function (a, b) { return a.y - b.y || a.x - b.x; });
        var lines = [];
        pageText.forEach(function (r) {
          var last = lines[lines.length - 1];
          if (last && Math.abs(last.y - r.y) < r.size * 0.4) last.runs.push(r); else lines.push({ y: r.y, runs: [r] });
        });
        texts.push(lines.map(function (l) {
          l.runs.sort(function (a, b) { return a.x - b.x; });
          return l.runs.reduce(function (s, r, i) { var p = l.runs[i - 1]; return s + (p && r.x - p.end > r.size * 0.3 ? " " : "") + r.text; }, "");
        }).join("\n"));
      }
    }
    if (!outputs.length) throw new Error("This OFD document has no pages.");
    outputs.push({ name: "text.txt", data: enc.encode(texts.join("\n\f\n") + "\n") });
    if (notes.size) outputs.push({ name: "conversion-notes.txt", data: enc.encode(Array.from(notes).join("\n") + "\n") });
    return outputs;
  };
})();
