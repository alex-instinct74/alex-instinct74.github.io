// Video editing projects from Kdenlive, Shotcut and other MLT editors (.kdenlive, .mlt):
// a list of the media used and a list of the clips on the timeline. No video is rendered.
(function () {
  var cell = function (s) {
    s = String(s);
    if (/^[=+\-@]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s)) s = "'" + s;
    return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  };
  var table = function (head, rows) { return "\uFEFF" + [head].concat(rows.map(function (r) { return r.map(cell).join(","); })).join("\r\n") + "\r\n"; };
  window.ConvertMlt = function (text) {
    var doc = new DOMParser().parseFromString(text, "application/xml"), root = doc.documentElement;
    if (doc.getElementsByTagName("parsererror").length || !root || root.tagName !== "mlt") throw new Error("This is not a Kdenlive or MLT project.");
    var profile = root.querySelector("profile"), fps = 0;
    if (profile) fps = Number(profile.getAttribute("frame_rate_num")) / Number(profile.getAttribute("frame_rate_den") || 1);
    if (!(fps > 0 && fps < 1000)) fps = 25;
    // MLT times are a frame count, a clock (00:00:01.500) or SMPTE (00:00:01:12)
    var seconds = function (v) {
      if (v === null || v === "") return null;
      if (/^\d+$/.test(v)) return Number(v) / fps;
      var p = v.replace(",", ".").split(/[:;]/);
      if (p.length === 4) return Number(p[0]) * 3600 + Number(p[1]) * 60 + Number(p[2]) + Number(p[3]) / fps;
      return p.reduce(function (t, x) { return t * 60 + Number(x); }, 0);
    };
    var round = function (v) { return v === null || !isFinite(v) ? "" : Number(v.toFixed(3)); };
    var prop = function (node, name) {
      for (var c = node.firstElementChild; c; c = c.nextElementSibling) if (c.tagName === "property" && c.getAttribute("name") === name) return c.textContent;
      return "";
    };
    var clips = new Map(), media = [], listed = new Set();
    Array.from(root.querySelectorAll("producer, chain")).forEach(function (p) {
      var id = p.getAttribute("id"), service = prop(p, "mlt_service");
      // a proxied clip keeps the real file under originalurl; "<producer>" style values are placeholders, not files
      var path = prop(p, "kdenlive:originalurl") || prop(p, "warp_resource") || prop(p, "resource");
      if (path.charAt(0) === "<") path = "";
      var name = prop(p, "kdenlive:clipname") || prop(p, "shotcut:caption") || (service === "color" || service === "colour" ? "color " + path : path.split(/[\\/]/).pop()) || id;
      clips.set(id, { name: name, path: path });
      if (id === "black_track" || prop(p, "kdenlive:playlistid") === "black_track") return;
      var key = prop(p, "kdenlive:id") ? "k" + prop(p, "kdenlive:id") + "|" + path : "p" + path + "|" + name;
      if (listed.has(key)) return;
      listed.add(key);
      var length = prop(p, "length");
      media.push([name, path, service, round(seconds(length))]);
    });
    var tracks = new Map();
    Array.from(root.querySelectorAll("tractor")).forEach(function (t) {
      var name = prop(t, "kdenlive:track_name");
      Array.from(t.querySelectorAll("track")).forEach(function (ref) { if (name) tracks.set(ref.getAttribute("producer"), name); });
      clips.set(t.getAttribute("id"), { name: prop(t, "kdenlive:clipname") || "sequence " + t.getAttribute("id"), path: "" });
    });
    var timeline = [];
    Array.from(root.querySelectorAll("playlist")).forEach(function (list) {
      var id = list.getAttribute("id");
      if (id === "main_bin" || id === "background") return;
      var track = tracks.get(id) || prop(list, "shotcut:name") || id, at = 0;
      for (var c = list.firstElementChild; c; c = c.nextElementSibling) {
        if (c.tagName === "blank") at += seconds(c.getAttribute("length")) || 0;
        else if (c.tagName === "entry") {
          var clip = clips.get(c.getAttribute("producer")) || { name: c.getAttribute("producer"), path: "" };
          var from = seconds(c.getAttribute("in")) || 0, to = seconds(c.getAttribute("out"));
          var length = to === null ? null : to - from + 1 / fps;
          if (c.getAttribute("producer") !== "black_track") timeline.push([track, id, round(at), round(from), round(length), clip.name, clip.path]);
          at += length || 0;
        }
      }
    });
    if (!media.length && !timeline.length) throw new Error("This project has no clips.");
    var out = [];
    if (media.length) out.push({ name: "media.csv", text: table("name,file,type,length_seconds", media) });
    if (timeline.length) out.push({ name: "timeline.csv", text: table("track,playlist,start_seconds,source_in_seconds,length_seconds,clip,file", timeline) });
    return out;
  };
})();
