// Xournal++ (.xopp) and Xournal (.xoj) handwritten notes, drawn page by page.
(function () {
  var NAMED = { black: "#000000", blue: "#3333cc", red: "#ff0000", green: "#008000", gray: "#808080", lightblue: "#00c0ff", lightgreen: "#00ff00", magenta: "#ff00ff", orange: "#ff8000", yellow: "#ffff00", white: "#ffffff" };
  var PAPER = { blue: "#a0e8ff", pink: "#ffc0d4", green: "#80ffc0", orange: "#ffc080", yellow: "#ffff80", white: "#ffffff" };
  var color = function (v, fallback) { return !v ? fallback : /^#[0-9a-f]{6}([0-9a-f]{2})?$/i.test(v) ? v : NAMED[v] || fallback; };
  var num = function (el, name) { var v = parseFloat(el.getAttribute(name)); if (!isFinite(v)) throw new Error("This note file has a damaged page element."); return v; };
  var bytes = function (b64) { var s = atob(b64.replace(/\s+/g, "")), u = new Uint8Array(s.length); for (var i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u; };
  var picture = function (u8) {
    return new Promise(function (ok, fail) {
      var url = URL.createObjectURL(new Blob([u8], { type: u8[0] === 0x89 ? "image/png" : u8[0] === 0xff ? "image/jpeg" : "image/svg+xml" })), img = new Image();
      img.onload = function () { URL.revokeObjectURL(url); ok(img); };
      img.onerror = function () { URL.revokeObjectURL(url); fail(new Error("A picture inside this note file couldn't be read.")); };
      img.src = url;
    });
  };
  // typeset formulas are stored as tiny PDFs (PNG in old files)
  var formula = async function (u8, width) {
    if (u8[0] !== 0x25) return picture(u8);
    var pdf = await window.pdfjsLib.getDocument({ data: u8, isEvalSupported: false, enableXfa: false }).promise;
    var page = await pdf.getPage(1), view = page.getViewport({ scale: 1 });
    view = page.getViewport({ scale: Math.min(8, Math.max(1, width / view.width)) });
    var c = document.createElement("canvas");
    c.width = Math.max(1, Math.ceil(view.width)); c.height = Math.max(1, Math.ceil(view.height));
    await page.render({ canvasContext: c.getContext("2d"), viewport: view, background: "rgba(0,0,0,0)" }).promise;
    pdf.destroy();
    return c;
  };
  var background = function (ctx, bg, w, h) {
    var type = bg && bg.getAttribute("type"), paper = bg && bg.getAttribute("color");
    ctx.fillStyle = type === "solid" ? (/^#/.test(paper) ? paper : PAPER[paper] || "#ffffff") : "#ffffff";
    ctx.fillRect(0, 0, w, h);
    if (type && type !== "solid") {
      ctx.fillStyle = "#999999"; ctx.font = "10px sans-serif"; ctx.textBaseline = "top";
      ctx.fillText(type === "pdf" ? "(The PDF page behind these notes is a separate file and isn't included.)" : "(The background picture is a separate file and isn't included.)", 12, 8);
      return;
    }
    var style = bg && bg.getAttribute("style"), x, y;
    ctx.lineWidth = 0.5; ctx.strokeStyle = "#a0cfff";
    var rule = function (x1, y1, x2, y2) { ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke(); };
    if (style === "lined" || style === "ruled") {
      for (y = 80; y < h; y += 24) rule(0, y, w, y);
      if (style === "lined") { ctx.strokeStyle = "#ff80c0"; rule(72, 0, 72, h); }
    } else if (style === "graph") {
      for (x = 14.17; x < w; x += 14.17) rule(x, 0, x, h);
      for (y = 14.17; y < h; y += 14.17) rule(0, y, w, y);
    } else if (style === "dotted") {
      ctx.fillStyle = "#a0cfff";
      for (x = 14.17; x < w; x += 14.17) for (y = 14.17; y < h; y += 14.17) ctx.fillRect(x - 0.7, y - 0.7, 1.4, 1.4);
    }
  };
  var stroke = function (ctx, el) {
    var tool = el.getAttribute("tool") || "pen", widths = (el.getAttribute("width") || "1").trim().split(/\s+/).map(Number);
    var p = el.textContent.trim().split(/\s+/).map(Number);
    if (p.length < 2 || p.length % 2 || !p.every(isFinite) || !widths.every(isFinite)) throw new Error("This note file has a damaged pen stroke.");
    ctx.save();
    ctx.lineCap = "round"; ctx.lineJoin = "round";
    ctx.strokeStyle = tool === "eraser" ? "#ffffff" : color(el.getAttribute("color"), "#000000");
    if (tool === "highlighter") { ctx.globalAlpha = 0.5; ctx.globalCompositeOperation = "multiply"; ctx.lineCap = "butt"; }
    var path = function () { ctx.beginPath(); ctx.moveTo(p[0], p[1]); for (var i = 2; i < p.length; i += 2) ctx.lineTo(p[i], p[i + 1]); if (p.length === 2) ctx.lineTo(p[0] + 0.01, p[1]); };
    var fill = parseInt(el.getAttribute("fill"), 10);
    if (fill >= 0) {
      ctx.save(); path(); ctx.fillStyle = ctx.strokeStyle; ctx.globalAlpha *= Math.min(255, fill) / 255; ctx.fill(); ctx.restore();
    }
    if (widths.length > 1 && p.length > 2) {
      // one width per segment records pen pressure
      for (var i = 2, k = 1; i < p.length; i += 2, k++) {
        ctx.lineWidth = widths[Math.min(k, widths.length - 1)];
        ctx.beginPath(); ctx.moveTo(p[i - 2], p[i - 1]); ctx.lineTo(p[i], p[i + 1]); ctx.stroke();
      }
    } else { ctx.lineWidth = widths[0]; path(); ctx.stroke(); }
    ctx.restore();
  };
  window.ConvertXournal = async function (buffer, target) {
    var u8 = new Uint8Array(buffer);
    if (u8[0] === 0x1f && u8[1] === 0x8b) {
      var stream = new Blob([u8]).stream().pipeThrough(new DecompressionStream("gzip")).getReader(), parts = [], size = 0;
      for (;;) {
        var step = await stream.read();
        if (step.done) break;
        size += step.value.length;
        if (size > 192 * 1024 * 1024) throw new Error("This note file unpacks to more than 192 MB.");
        parts.push(step.value);
      }
      u8 = new Uint8Array(await new Blob(parts).arrayBuffer());
    }
    var text = new TextDecoder().decode(u8);
    if (/<!ENTITY\b/i.test(text)) throw new Error("This note file is damaged.");
    var doc = new DOMParser().parseFromString(text, "application/xml");
    if (doc.getElementsByTagName("parsererror").length || !/^(xournal|MrWriter)$/.test(doc.documentElement.nodeName)) throw new Error("This isn't a Xournal or Xournal++ note file.");
    var pages = Array.from(doc.documentElement.children).filter(function (c) { return c.nodeName === "page"; });
    if (!pages.length) throw new Error("This note file has no pages.");
    if (pages.length > 200) throw new Error("Only notebooks of up to 200 pages can be drawn here.");
    var canvas = document.createElement("canvas"), ctx = canvas.getContext("2d"), pdf = null, images = [], last = null;
    var seen = new Map();
    for (var n = 0; n < pages.length; n++) {
      var page = pages[n], w = num(page, "width"), h = num(page, "height");
      if (!(w > 0 && h > 0 && w <= 6000 && h <= 6000)) throw new Error("This note file has an unsupported page size.");
      var scale = Math.min(pages.length > 40 ? 1.5 : 2, 4000 / Math.max(w, h));
      canvas.width = Math.round(w * scale); canvas.height = Math.round(h * scale);
      ctx.setTransform(scale, 0, 0, scale, 0, 0);
      var elements = [];
      Array.from(page.children).forEach(function (c) {
        if (c.nodeName === "background") last = c;
        else if (c.nodeName === "layer") elements.push.apply(elements, Array.from(c.children));
      });
      background(ctx, last, w, h);
      for (var i = 0; i < elements.length; i++) {
        var el = elements[i], kind = el.nodeName;
        if (kind === "stroke") stroke(ctx, el);
        else if (kind === "text" || (kind === "link" && el.getAttribute("text"))) {
          var sizePt = num(el, "size"), content = kind === "link" ? el.getAttribute("text") : el.textContent;
          var font = el.getAttribute("font") || "Sans";
          ctx.save();
          ctx.fillStyle = color(el.getAttribute("color"), "#000000");
          ctx.font = (/italic|oblique/i.test(font) ? "italic " : "") + (/bold/i.test(font) ? "bold " : "") + sizePt + "px " + (/mono|courier|consol/i.test(font) ? "monospace" : /serif|times/i.test(font) && !/sans/i.test(font) ? "serif" : "sans-serif");
          ctx.textBaseline = "top";
          var x = num(el, "x"), y = num(el, "y");
          content.split("\n").forEach(function (line, row) { ctx.fillText(line.replace(/\t/g, "    "), x, y + row * sizePt * 1.2); });
          ctx.restore();
        } else if (kind === "image" || kind === "teximage") {
          var left = num(el, "left"), top = num(el, "top"), width = num(el, "right") - left, height = num(el, "bottom") - top;
          var packed = Array.from(el.childNodes).filter(function (c) { return c.nodeType === 3; }).map(function (c) { return c.nodeValue; }).join("").trim();
          if (!packed) continue;
          // the same formula or picture is often pasted many times
          var img = seen.get(packed);
          if (!img) {
            img = kind === "teximage" ? await formula(bytes(packed), width * scale) : await picture(bytes(packed));
            seen.set(packed, img);
          }
          ctx.drawImage(img, left, top, width, height);
        }
      }
      if (target === "pdf") {
        var orientation = w > h ? "landscape" : "portrait";
        if (!pdf) pdf = new window.jspdf.jsPDF({ unit: "pt", format: [w, h], orientation: orientation, compress: true });
        else pdf.addPage([w, h], orientation);
        pdf.addImage(canvas.toDataURL("image/jpeg", 0.9), "JPEG", 0, 0, w, h);
      } else {
        var blob = await new Promise(function (ok) { canvas.toBlob(ok, "image/png"); });
        images.push({ name: "page-" + String(n + 1).padStart(3, "0") + ".png", data: new Uint8Array(await blob.arrayBuffer()) });
      }
    }
    return target === "pdf" ? pdf.output("blob") : images;
  };
})();
