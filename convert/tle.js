// Satellite two-line element sets (.tle, .3le, .2le) to a CSV table of orbital elements.
(function () {
  var cell = function (s) { s = String(s); if (/^[=+\-@]/.test(s) && !/^-?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/.test(s)) s = "'" + s; return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  var checksum = function (line) { var t = 0; for (var i = 0; i < 68; i++) { var c = line[i]; t += c === "-" ? 1 : c >= "0" && c <= "9" ? Number(c) : 0; } return t % 10; };
  // "10364-3" means 0.10364e-3
  var exp = function (s) { var m = /^\s*([+-]?)\s*(\d+)\s*([+-]\d)\s*$/.exec(s); return m ? Number((m[1] === "-" ? "-" : "") + "0." + m[2] + "e" + m[3]) : 0; };
  // catalog numbers above 99999 use a letter for the first two digits (I and O are skipped)
  var catalog = function (s) { s = s.trim(); var i = "ABCDEFGHJKLMNPQRSTUVWXYZ".indexOf(s[0]); return i >= 0 ? (i + 10) * 10000 + Number(s.slice(1)) : Number(s); };
  window.ConvertTle = function (text) {
    var lines = text.replace(/^\uFEFF/, "").split(/\r\n|\r|\n/), rows = [], name = "", bad = 0;
    for (var i = 0; i < lines.length; i++) {
      var a = lines[i];
      if (/^1 [ \dA-Z]{5}/.test(a) && /^2 [ \dA-Z]{5}/.test(lines[i + 1] || "")) {
        var b = lines[++i];
        if (a.length < 69 || b.length < 69 || a.slice(2, 7) !== b.slice(2, 7)) throw new Error("A two-line element set near line " + (i + 1) + " is damaged.");
        if (checksum(a) !== Number(a[68]) || checksum(b) !== Number(b[68])) bad++;
        var yy = Number(a.slice(18, 20)), year = yy < 57 ? 2000 + yy : 1900 + yy, day = Number(a.slice(20, 32));
        var epoch = new Date(Math.round(Date.UTC(year, 0, 1) + (day - 1) * 86400000)).toISOString();
        var motion = Number(b.slice(52, 63)), ecc = Number("0." + b.slice(26, 33).trim().replace(/ /g, "0"));
        if (!(motion > 0) || !isFinite(day) || !isFinite(ecc)) throw new Error("A two-line element set near line " + (i + 1) + " is damaged.");
        var n = motion * 2 * Math.PI / 86400, axis = Math.cbrt(398600.4418 / (n * n));
        var launch = a.slice(9, 17).trim();
        rows.push([name, catalog(a.slice(2, 7)), a[7].trim(), launch, epoch, Number(b.slice(8, 16)), Number(b.slice(17, 25)), ecc, Number(b.slice(34, 42)), Number(b.slice(43, 51)), motion,
          Number(a.slice(33, 43).replace(/ /g, "")), exp(a.slice(53, 61)), Number(b.slice(63, 68)), (1440 / motion).toFixed(3), axis.toFixed(3), (axis * (1 + ecc) - 6378.137).toFixed(1), (axis * (1 - ecc) - 6378.137).toFixed(1), checksum(a) === Number(a[68]) && checksum(b) === Number(b[68]) ? "ok" : "mismatch"]);
        name = "";
        if (rows.length > 100000) throw new Error("This file has too many element sets.");
      } else if (/^[12] [ \dA-Z]{5}/.test(a)) throw new Error("Line " + (i + 1) + " is half of an element set.");
      else if (a.trim() && a[0] !== "#") name = a.replace(/^0 /, "").trim();
    }
    if (!rows.length) throw new Error("No two-line element sets were found in this file.");
    var head = "name,catalog_number,classification,international_designator,epoch_utc,inclination_deg,raan_deg,eccentricity,arg_perigee_deg,mean_anomaly_deg,mean_motion_rev_per_day,mean_motion_dot,bstar,revolution_at_epoch,period_min,semi_major_axis_km,apogee_alt_km,perigee_alt_km,checksum";
    return [head].concat(rows.map(function (r) { return r.map(cell).join(","); })).join("\r\n") + "\r\n";
  };
})();
