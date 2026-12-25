// osu! replays (.osr) to JSON (score details and every input frame) or CSV (input frames).
// The beatmap is not inside a replay, so nothing can be rendered or re-scored here.
(function(){
  function bad(m){ return new Error(m); }
  var MODES = ["osu", "taiko", "catch", "mania"];
  var MODS = ["NoFail","Easy","TouchDevice","Hidden","HardRock","SuddenDeath","DoubleTime","Relax","HalfTime","Nightcore","Flashlight","Autoplay","SpunOut","Autopilot","Perfect","Key4","Key5","Key6","Key7","Key8","FadeIn","Random","Cinema","TargetPractice","Key9","KeyCoop","Key1","Key3","Key2","ScoreV2","Mirror"];
  window.ConvertOsr = async function(file, target, unpack){
    if (file.size > 16 * 1024 * 1024) throw bad("Replays are limited to 16 MB.");
    var b = new Uint8Array(await file.arrayBuffer()), dv = new DataView(b.buffer), pos = 0;
    function need(n){ if (n < 0 || pos + n > b.length) throw bad("This .osr file is truncated or is not an osu! replay."); }
    function u8(){ need(1); return b[pos++]; }
    function u16(){ need(2); var v = dv.getUint16(pos, true); pos += 2; return v; }
    function i32(){ need(4); var v = dv.getInt32(pos, true); pos += 4; return v; }
    function i64(){ need(8); var lo = dv.getUint32(pos, true), hi = dv.getUint32(pos + 4, true); pos += 8; return (BigInt(hi) << 32n) | BigInt(lo); }
    function str(){
      var tag = u8(); if (tag === 0) return "";
      if (tag !== 11) throw bad("This is not an osu! replay.");
      var len = 0, shift = 0, c;
      do { c = u8(); len += (c & 127) * Math.pow(2, shift); shift += 7; if (shift > 35) throw bad("This is not an osu! replay."); } while (c & 128);
      need(len); var s = new TextDecoder().decode(b.subarray(pos, pos + len)); pos += len; return s;
    }
    var mode = u8();
    if (mode > 3) throw bad("This is not an osu! replay.");
    var out = { mode: MODES[mode], game_version: i32(), beatmap_md5: str(), player: str(), replay_md5: str() };
    out.count_300 = u16(); out.count_100 = u16(); out.count_50 = u16(); out.count_geki = u16(); out.count_katu = u16(); out.count_miss = u16();
    out.score = i32(); out.max_combo = u16(); out.perfect = u8() !== 0;
    var mods = i32() >>> 0; out.mods_value = mods;
    out.mods = MODS.filter(function(_, i){ return mods & Math.pow(2, i); });
    var life = str(), ticks = i64();
    var ms = Number(ticks / 10000n - 62135596800000n);
    if (ms > 0 && ms < 4102444800000) out.played_at = new Date(ms).toISOString();
    var length = i32();
    need(Math.max(0, length));
    var packed = b.subarray(pos, pos + Math.max(0, length)); pos += Math.max(0, length);
    if (pos + 8 <= b.length) out.online_score_id = String(i64()); else if (pos + 4 <= b.length) out.online_score_id = String(i32());
    out.life_bar = life.split(",").filter(Boolean).map(function(p){ var x = p.split("|"); return { time_ms: Number(x[0]), life: Number(x[1]) }; });
    var frames = [];
    if (packed.length) {
      var text;
      try { text = new TextDecoder().decode(await unpack(packed)); }
      catch (e) { throw bad("The input data in this replay is damaged."); }
      var time = 0, list = text.split(",");
      for (var i = 0; i < list.length; i++) {
        if (!list[i]) continue;
        var f = list[i].split("|");
        if (f.length !== 4) throw bad("The input data in this replay is damaged.");
        var w = Number(f[0]);
        if (w === -12345) { out.seed = Number(f[3]); continue; }
        time += w;
        frames.push({ time_ms: time, delta_ms: w, x: Number(f[1]), y: Number(f[2]), keys: Number(f[3]) });
      }
    }
    if (target === "csv") {
      if (!frames.length) throw bad("This replay holds no input data (score-only replay). Choose JSON for the score details.");
      var rows = ["time_ms,delta_ms,x,y,keys"];
      frames.forEach(function(f){ rows.push(f.time_ms + "," + f.delta_ms + "," + f.x + "," + f.y + "," + f.keys); });
      return new Blob([rows.join("\r\n") + "\r\n"], { type: "text/csv" });
    }
    out.frames = frames;
    return new Blob([JSON.stringify(out) + "\n"], { type: "application/json" });
  };
})();
