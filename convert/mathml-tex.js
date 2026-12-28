// MathML (.mml, .mathml) and OpenDocument Formula (.odf) to LaTeX.
(function () {
  var SYM = {};
  var names = "α alpha β beta γ gamma δ delta ε varepsilon ϵ epsilon ζ zeta η eta θ theta ϑ vartheta ι iota κ kappa λ lambda μ mu ν nu ξ xi π pi ϖ varpi ρ rho ϱ varrho σ sigma ς varsigma τ tau υ upsilon φ varphi ϕ phi χ chi ψ psi ω omega Γ Gamma Δ Delta Θ Theta Λ Lambda Ξ Xi Π Pi Σ Sigma Υ Upsilon Φ Phi Ψ Psi Ω Omega " +
    "± pm ∓ mp × times ÷ div ⋅ cdot · cdot ∗ ast ∘ circ ∙ bullet ⊕ oplus ⊗ otimes ⊙ odot ≤ leq ≥ geq ≠ neq ≈ approx ≡ equiv ∼ sim ≃ simeq ≅ cong ∝ propto ≪ ll ≫ gg ≺ prec ≻ succ ∣ mid ∥ parallel ⊥ perp ∈ in ∉ notin ∋ ni ⊂ subset ⊃ supset ⊆ subseteq ⊇ supseteq ∪ cup ∩ cap ∖ setminus ∅ emptyset ∧ wedge ∨ vee ¬ neg ∀ forall ∃ exists ∄ nexists ∂ partial ∇ nabla ∞ infty ℵ aleph ℏ hbar ℓ ell ℜ Re ℑ Im ℘ wp → rightarrow ← leftarrow ↔ leftrightarrow ⇒ Rightarrow ⇐ Leftarrow ⇔ Leftrightarrow ↦ mapsto ↑ uparrow ↓ downarrow ⟶ longrightarrow ⟵ longleftarrow ⟹ Longrightarrow ⟺ Longleftrightarrow " +
    "∑ sum ∏ prod ∐ coprod ∫ int ∬ iint ∭ iiint ∮ oint ⋃ bigcup ⋂ bigcap ⋁ bigvee ⋀ bigwedge ⨁ bigoplus ⨂ bigotimes … ldots ⋯ cdots ⋮ vdots ⋱ ddots ′ prime ∠ angle △ triangle ⟨ langle ⟩ rangle 〈 langle 〉 rangle ⌊ lfloor ⌋ rfloor ⌈ lceil ⌉ rceil ‖ Vert ∴ therefore ∵ because ⊢ vdash ⊨ models † dagger ⋆ star □ square ◇ diamond";
  names.split(" ").forEach(function (v, i, a) { if (i % 2 === 0) SYM[v] = "\\" + a[i + 1]; });
  SYM["−"] = "-"; SYM["∕"] = "/"; SYM["∶"] = ":"; SYM["°"] = "{}^{\\circ}";
  SYM["\u2061"] = ""; SYM["\u2062"] = ""; SYM["\u2063"] = ""; SYM["\u2064"] = "";
  var SPECIAL = { "\\": "\\backslash", "{": "\\{", "}": "\\}", "%": "\\%", "#": "\\#", "&": "\\&", "$": "\\$", "_": "\\_", "^": "\\hat{}", "~": "\\sim" };
  var LARGE = /^\\(sum|prod|coprod|int|iint|iiint|oint|bigcup|bigcap|bigvee|bigwedge|bigoplus|bigotimes|lim|max|min|sup|inf)$/;
  var FUNCS = "arccos arcsin arctan arg cos cosh cot coth csc deg det dim exp gcd hom inf ker lg lim liminf limsup ln log max min Pr sec sin sinh sup tan tanh".split(" ");
  var OVER = { "→": "\\overrightarrow", "⃗": "\\vec", "^": "\\hat", "ˆ": "\\hat", "~": "\\tilde", "˜": "\\tilde", "∼": "\\tilde", "¯": "\\overline", "‾": "\\overline", "―": "\\overline", "_": "\\overline", ".": "\\dot", "˙": "\\dot", "⋅": "\\dot", "¨": "\\ddot", "..": "\\ddot", "⏞": "\\overbrace", "︷": "\\overbrace", "ˇ": "\\check", "˘": "\\breve", "´": "\\acute", "`": "\\grave" };
  var UNDER = { "_": "\\underline", "¯": "\\underline", "‾": "\\underline", "―": "\\underline", "⏟": "\\underbrace", "︸": "\\underbrace" };
  var count = 0;
  var chars = function (s) { return Array.from(s).map(function (c) { return SYM[c] !== undefined ? SYM[c] : SPECIAL[c] !== undefined ? SPECIAL[c] : c.charCodeAt(0) > 126 && !/[\u00c0-\u024f]/.test(c) ? "\\text{" + c + "}" : c; }).reduce(function (out, t) { return out + (/\\[a-zA-Z]+$/.test(out) && /^[a-zA-Z]/.test(t) ? " " : "") + t; }, ""); };
  var plain = function (s) { return s.replace(/[\\{}%#&$_^~]/g, function (c) { return c === "\\" ? "\\textbackslash{}" : c === "^" ? "\\textasciicircum{}" : c === "~" ? "\\textasciitilde{}" : "\\" + c; }); };
  var kids = function (el) { return Array.from(el.children); };
  var content = function (el) { return el.textContent.replace(/^\s+|\s+$/g, ""); };
  var join = function (list) { return list.reduce(function (out, t) { return !t ? out : out + (out && /\\[a-zA-Z]+$/.test(out) && /^[a-zA-Z0-9]/.test(t) ? " " : "") + t; }, ""); };
  var row = function (els) { return join(els.map(walk)); };
  var group = function (el) { return el ? walk(el) : ""; };
  var base = function (el) { var s = group(el); return /^(.|\\[a-zA-Z]+)$/.test(s) ? s : "{" + s + "}"; };
  var fence = function (c, side) {
    if (!c) return "\\" + side + ".";
    var t = { "(": "(", ")": ")", "[": "[", "]": "]", "|": "|", "{": "\\{", "}": "\\}" }[c] || SYM[c] || ".";
    return "\\" + side + t;
  };
  var table = function (el) {
    return "\\begin{matrix}" + kids(el).map(function (tr) {
      var cells = tr.localName === "mtr" ? kids(tr) : tr.localName === "mlabeledtr" ? kids(tr).slice(1) : [tr];
      return cells.map(walk).join(" & ");
    }).join(" \\\\ ") + "\\end{matrix}";
  };
  function walk(el) {
    if (++count > 100000) throw new Error("This formula is too large to convert.");
    var k = kids(el), t = content(el), v = el.getAttribute("mathvariant");
    var styled = function (s) {
      var f = { bold: "\\mathbf", "double-struck": "\\mathbb", script: "\\mathcal", fraktur: "\\mathfrak", "sans-serif": "\\mathsf", monospace: "\\mathtt", "bold-italic": "\\boldsymbol", normal: "\\mathrm" }[v];
      return f && !(f === "\\mathrm" && /^\\/.test(s)) ? f + "{" + s + "}" : s;
    };
    switch (el.localName) {
      case "math": case "mrow": case "mstyle": case "mpadded": case "merror": case "mtd": {
        var open = k[0], close = k[k.length - 1];
        if (k.length > 2 && open.localName === "mo" && close.localName === "mo" && /^[(\[{|]$/.test(content(open)) && /^[)\]}|]$/.test(content(close)) && el.querySelector("mfrac, mtable, munderover"))
          return fence(content(open), "left") + " " + row(k.slice(1, -1)) + " " + fence(content(close), "right");
        return k.length ? row(k) : chars(t);
      }
      case "semantics": return row(k.filter(function (c) { return !/^annotation/.test(c.localName); }));
      case "maction": return group(k[(parseInt(el.getAttribute("selection"), 10) || 1) - 1] || k[0]);
      case "mi":
        if (FUNCS.indexOf(t) >= 0) return "\\" + t;
        if (t.length > 1 && /^[A-Za-z]+$/.test(t)) return styled(v ? t : "\\mathrm{" + t + "}");
        return styled(chars(t));
      case "mn": return styled(chars(t));
      case "mo": return t.length > 1 && /^[A-Za-z]+$/.test(t) ? (FUNCS.indexOf(t) >= 0 ? "\\" + t : "\\operatorname{" + t + "}") : chars(t);
      case "mtext": case "ms": { var s = el.textContent.replace(/\s+/g, " "); if (el.localName === "ms") s = '"' + s.trim() + '"'; return s ? "\\text{" + plain(s) + "}" : ""; }
      case "mspace": return /^0(\.0+)?[a-z]*$/.test(el.getAttribute("width") || "0") ? "" : "\\;";
      case "mphantom": return "\\phantom{" + row(k) + "}";
      case "menclose": return /box|roundedbox/.test(el.getAttribute("notation") || "") ? "\\boxed{" + row(k) + "}" : "\\overline{\\left)" + row(k) + "\\right.}";
      case "msup": return base(k[0]) + "^{" + group(k[1]) + "}";
      case "msub": return base(k[0]) + "_{" + group(k[1]) + "}";
      case "msubsup": return base(k[0]) + "_{" + group(k[1]) + "}^{" + group(k[2]) + "}";
      case "mfrac": return /^0(\.0+)?[a-z%]*$/.test(el.getAttribute("linethickness") || "1") ? "\\genfrac{}{}{0pt}{}{" + group(k[0]) + "}{" + group(k[1]) + "}" : "\\frac{" + group(k[0]) + "}{" + group(k[1]) + "}";
      case "msqrt": return "\\sqrt{" + row(k) + "}";
      case "mroot": return "\\sqrt[{" + group(k[1]) + "}]{" + group(k[0]) + "}";
      case "mover": case "munder": case "munderover": {
        var b = group(k[0]), over = el.localName === "mover" ? k[1] : k[2], under = el.localName === "mover" ? null : k[1];
        if (LARGE.test(b)) return b + "\\limits" + (under ? "_{" + group(under) + "}" : "") + (over ? "^{" + group(over) + "}" : "");
        if (under) b = UNDER[content(under)] ? UNDER[content(under)] + "{" + b + "}" : "\\underset{" + group(under) + "}{" + b + "}";
        if (over) b = OVER[content(over)] ? OVER[content(over)] + "{" + b + "}" : "\\overset{" + group(over) + "}{" + b + "}";
        return b;
      }
      case "mfenced": {
        var o = el.hasAttribute("open") ? el.getAttribute("open") : "(", c = el.hasAttribute("close") ? el.getAttribute("close") : ")";
        var seps = Array.from((el.hasAttribute("separators") ? el.getAttribute("separators") : ",").replace(/\s/g, ""));
        var inner = k.map(function (x, i) { return (i && seps.length ? chars(seps[Math.min(i - 1, seps.length - 1)]) + " " : "") + walk(x); }).join("");
        return fence(o, "left") + " " + inner + " " + fence(c, "right");
      }
      case "mtable": return table(el);
      case "mmultiscripts": {
        var post = [], pre = [], into = post;
        k.slice(1).forEach(function (x) { if (x.localName === "mprescripts") into = pre; else into.push(x); });
        var pairs = function (a) { var out = ""; for (var i = 0; i < a.length; i += 2) out += "{}" + (a[i] && a[i].localName !== "none" ? "_{" + walk(a[i]) + "}" : "") + (a[i + 1] && a[i + 1].localName !== "none" ? "^{" + walk(a[i + 1]) + "}" : ""); return out; };
        return pairs(pre) + base(k[0]) + pairs(post);
      }
      case "none": case "annotation": case "annotation-xml": case "maligngroup": case "malignmark": return "";
      default: throw new Error("This formula uses a MathML element this converter doesn't know: " + el.localName.slice(0, 30));
    }
  }
  var ENTITIES = { InvisibleTimes: "\u2062", ApplyFunction: "\u2061", it: "\u2062", af: "\u2061", PlusMinus: "±", pm: "±", times: "×", minus: "−", sum: "∑", Sum: "∑", int: "∫", Integral: "∫", infin: "∞", alpha: "α", beta: "β", gamma: "γ", delta: "δ", pi: "π", theta: "θ", lambda: "λ", mu: "μ", sigma: "σ", rarr: "→", RightArrow: "→", le: "≤", ge: "≥", ne: "≠", nbsp: "\u00a0", PartialD: "∂", part: "∂", DifferentialD: "d", dd: "d", ee: "e", ii: "i", middot: "·", sdot: "⋅", OverBar: "‾", UnderBar: "_" };
  var parse = function (text) {
    var xml = text.replace(/^\uFEFF/, "").replace(/<!DOCTYPE[^>[]*(\[[\s\S]*?\])?>/i, "").replace(/&([A-Za-z][A-Za-z0-9]*);/g, function (m, n) {
      return /^(amp|lt|gt|quot|apos)$/.test(n) ? m : ENTITIES[n] !== undefined ? ENTITIES[n] : m;
    });
    var doc = new DOMParser().parseFromString(xml, "application/xml");
    if (doc.getElementsByTagName("parsererror").length) throw new Error("This file isn't readable MathML. It may be damaged or use entity names this converter doesn't know.");
    var math = Array.from(doc.getElementsByTagName("*")).filter(function (n) { return n.localName === "math" && !(n.parentElement && n.parentElement.closest("math")); });
    if (!math.length) throw new Error("This file holds no MathML formula.");
    return math;
  };
  window.ConvertMathML = async function (file, ext) {
    if (file.size > 4 * 1024 * 1024) throw new Error("Formula files are limited to 4 MB.");
    var text;
    if (ext === "odf") {
      var zip = await window.JSZip.loadAsync(await file.arrayBuffer());
      var mime = zip.file("mimetype") ? await zip.file("mimetype").async("string") : "";
      var entry = zip.file("content.xml");
      if (!/opendocument\.formula/.test(mime) || !entry) throw new Error("This .odf file isn't an OpenDocument formula. Text documents are .odt.");
      if (!(entry._data.uncompressedSize <= 4 * 1024 * 1024)) throw new Error("This formula is too large to convert.");
      text = await entry.async("string");
    } else text = await file.text();
    count = 0;
    var out = parse(text).map(walk).map(function (s) { return s.trim(); }).filter(Boolean);
    if (!out.length) throw new Error("This formula is empty.");
    var body = out.map(function (s) { return "\\[\n" + s + "\n\\]"; }).join("\n\n");
    var note = /[^\x00-\u024f]/.test(body) ? "% This formula has characters outside the Latin alphabets. Compile it with LuaLaTeX or XeLaTeX and a font that has them.\n" : "";
    return new Blob([note + "\\documentclass{article}\n\\usepackage[utf8]{inputenc}\n\\usepackage{amsmath,amssymb}\n\\begin{document}\n\n" + body + "\n\n\\end{document}\n"], { type: "application/x-tex" });
  };
})();
