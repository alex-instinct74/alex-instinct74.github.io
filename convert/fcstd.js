// FreeCAD projects (.FCStd): find the shapes that are visible in the saved view.
(function () {
  var kids = function (el, tag) { return el ? Array.from(el.children).filter(function (c) { return c.tagName === tag; }) : []; };
  var kid = function (el, tag) { return kids(el, tag)[0]; };
  var property = function (el, name) { return kids(kid(el, "Properties"), "Property").find(function (p) { return p.getAttribute("name") === name; }); };
  var identity = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0];
  var matrix = function (p) {
    var v = p && kid(p, "PropertyPlacement");
    if (!v) return identity;
    var n = function (k) { return Number(v.getAttribute(k)); }, x = n("Q0"), y = n("Q1"), z = n("Q2"), w = n("Q3"), len = Math.hypot(x, y, z, w) || 1;
    x /= len; y /= len; z /= len; w /= len;
    return [1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w), n("Px"),
      2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w), n("Py"),
      2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y), n("Pz")];
  };
  var multiply = function (a, b) {
    var out = [];
    for (var r = 0; r < 3; r++) for (var c = 0; c < 4; c++) out.push(a[r * 4] * b[c] + a[r * 4 + 1] * b[4 + c] + a[r * 4 + 2] * b[8 + c] + (c === 3 ? a[r * 4 + 3] : 0));
    return out;
  };
  window.ConvertFcstd = async function (file, JSZip) {
    var zip;
    try { zip = await JSZip.loadAsync(await file.arrayBuffer()); } catch (e) { throw new Error("This is not a readable FreeCAD project."); }
    var xml = async function (name) {
      var entry = zip.file(name);
      if (!entry) return null;
      if (entry._data && entry._data.uncompressedSize > 24 * 1024 * 1024) throw new Error("This FreeCAD project is too large to open here.");
      var doc = new DOMParser().parseFromString(await entry.async("string"), "application/xml");
      if (doc.getElementsByTagName("parsererror").length) throw new Error("This FreeCAD project is damaged.");
      return doc.documentElement;
    };
    var doc = await xml("Document.xml"), gui = await xml("GuiDocument.xml");
    if (!doc) throw new Error("This is not a FreeCAD project.");
    var objects = new Map();
    kids(kid(doc, "Objects"), "Object").forEach(function (o) { objects.set(o.getAttribute("name"), { type: o.getAttribute("type"), visible: null, parent: null }); });
    var used = new Set();
    kids(kid(doc, "Objects"), "ObjectDeps").forEach(function (d) { kids(d, "Dep").forEach(function (x) { used.add(x.getAttribute("Name")); }); });
    kids(kid(doc, "ObjectData"), "Object").forEach(function (o) {
      var item = objects.get(o.getAttribute("name"));
      if (!item) return;
      var shape = property(o, "Shape"), part = shape && kid(shape, "Part");
      item.file = part && part.getAttribute("file");
      item.placement = matrix(property(o, "Placement"));
      // parts and bodies contain their children; plain folders do not move or hide them
      if (/^(App::Part|PartDesign::Body|Assembly::)/.test(item.type)) {
        var group = property(o, "Group"), list = group && kid(group, "LinkList");
        item.members = kids(list, "Link").map(function (l) { return l.getAttribute("value"); });
      }
    });
    if (gui) kids(kid(gui, "ViewProviderData"), "ViewProvider").forEach(function (v) {
      var item = objects.get(v.getAttribute("name")), p = item && property(v, "Visibility"), b = p && kid(p, "Bool");
      if (b) item.visible = b.getAttribute("value") === "true";
    });
    objects.forEach(function (item, name) { (item.members || []).forEach(function (m) { var c = objects.get(m); if (c) c.parent = name; }); });
    var shapes = [], total = 0, linked = false, meshes = false;
    for (var [name, item] of objects) {
      var shown = item.visible === null ? !used.has(name) || item.parent !== null && item.type === "PartDesign::Body" : item.visible;
      var placement = identity, inBody = false;
      for (var up = item.parent, depth = 0; up && depth < 32; depth++) {
        var container = objects.get(up);
        if (container.visible === false) shown = false;
        if (container.type === "PartDesign::Body") inBody = true; // the body already carries the finished shape
        else placement = multiply(container.placement || identity, placement);
        up = container.parent;
      }
      if (!shown || inBody || /^App::(Part|Origin|Line|Plane)$/.test(item.type)) continue;
      if (/^App::Link/.test(item.type)) linked = true;
      if (/^Mesh::/.test(item.type)) meshes = true;
      if (!item.file || /^Sketcher::/.test(item.type)) continue;
      var entry = zip.file(item.file);
      if (!entry) continue;
      if (/\.bin$/i.test(item.file)) throw new Error("This project stores its shapes in FreeCAD's binary form, which isn't supported. Export it as STEP from FreeCAD instead.");
      var bytes = await entry.async("uint8array");
      if (!bytes.length) continue;
      if ((total += bytes.length) > 24 * 1024 * 1024 || shapes.length >= 1000) throw new Error("This FreeCAD project is too large to open here.");
      if (bytes.length > 8 * 1024 * 1024) throw new Error("One shape in this project is over the 8 MB limit.");
      shapes.push({ buffer: bytes.slice().buffer, matrix: placement === identity ? null : placement });
    }
    if (linked) throw new Error("This project uses linked copies (App::Link), which would be left out. Export it as STEP from FreeCAD instead.");
    if (meshes) throw new Error("This project holds mesh objects, which would be left out. Export them from FreeCAD instead.");
    if (!shapes.length) throw new Error("No visible solid or surface shapes found in this project.");
    return shapes;
  };
})();
