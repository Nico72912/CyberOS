// Sincroniza las partidas guardadas de TODOS los juegos con el perfil (usuario) de cada persona.
// Los juegos guardan en localStorage y comparten origen con class.html, así que basta este script ahí.
// Guarda cada clave en Firestore: users/{uid}/saves/k_{clave}. Ver reglas en firestore.rules.
(function () {
  var META = "cyb_sync", MAX = 3000000, LIM = 280000, POLL = 10000, WAIT = 6000;
  var st = { err: {}, last: 0, user: null, uid: null, db: null, h: {}, hi: {}, pulled: false, busy: false, started: false };
  var IDB_NAME = "isaac-saves", IDB_STORE = "files", IDB_MAX = 20000000, IP = "i_";   // The Binding of Isaac: IndexedDB isaac-saves/files

  // ---- The Binding of Isaac guarda en IndexedDB, no en localStorage ----
  function b64(u8) { var s = "", i = 0; for (; i < u8.length; i += 8192) s += String.fromCharCode.apply(null, u8.subarray(i, i + 8192)); return btoa(s); }
  function unb64(b) { var s = atob(b), u = new Uint8Array(s.length); for (var i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u; }
  function idbOpen() {
    return new Promise(function (res) {
      if (typeof indexedDB === "undefined") return res(null);
      var r; try { r = indexedDB.open(IDB_NAME); } catch (e) { return res(null); }
      r.onupgradeneeded = function () { var d = r.result; if (!d.objectStoreNames.contains(IDB_STORE)) d.createObjectStore(IDB_STORE); };
      r.onsuccess = function () { var d = r.result; if (!d.objectStoreNames.contains(IDB_STORE)) { d.close(); return res(null); } res(d); };
      r.onerror = r.onblocked = function () { res(null); };
    });
  }
  function idbAll(d) {
    return new Promise(function (res) {
      var out = {}, q = d.transaction(IDB_STORE, "readonly").objectStore(IDB_STORE).openCursor();
      q.onsuccess = function () {
        var c = q.result; if (!c) return res(out);
        var v = c.value || {}, raw = v.bytes;
        if (raw && raw.byteLength !== undefined && raw.byteLength <= IDB_MAX) {
          var u = raw instanceof Uint8Array ? raw : (ArrayBuffer.isView(raw) ? new Uint8Array(raw.buffer, raw.byteOffset, raw.byteLength) : new Uint8Array(raw));
          out[String(c.key)] = JSON.stringify({ s: v.src || "", b: b64(u) });
        }
        c.continue();
      };
      q.onerror = function () { res(out); };
    });
  }
  function idbPut(d, key, json, clear) {
    return new Promise(function (res) {
      try {
        var o = JSON.parse(json), tx = d.transaction(IDB_STORE, "readwrite"), store = tx.objectStore(IDB_STORE);
        store.put({ src: o.s, bytes: unb64(o.b) }, key);
        tx.oncomplete = function () { res(true); }; tx.onerror = tx.onabort = function () { res(false); };
      } catch (e) { res(false); }
    });
  }
  function idbClear(d) {
    return new Promise(function (res) {
      var tx = d.transaction(IDB_STORE, "readwrite"); tx.objectStore(IDB_STORE).clear();
      tx.oncomplete = tx.onerror = tx.onabort = function () { res(); };
    });
  }

  // Las partidas grandes se comprimen (gzip + base64) para caber en el límite de Firestore.
  async function gz(str, mode) {
    var cs = new (mode === "c" ? CompressionStream : DecompressionStream)("gzip");
    var src = mode === "c" ? new Blob([str]).stream() : new Blob([unb64(str)]).stream();
    var buf = new Uint8Array(await new Response(src.pipeThrough(cs)).arrayBuffer());
    return mode === "c" ? b64(buf) : new TextDecoder().decode(buf);
  }
  async function pack(v) {
    if (v.length <= LIM) return v;
    try { var z = "gz1:" + await gz(v, "c"); return z.length <= LIM ? z : null; } catch (e) { return null; }
  }
  async function unpack(v) {
    if (v.indexOf("gz1:") !== 0) return v;
    try { return await gz(v.slice(4), "d"); } catch (e) { return null; }
  }

  // Claves propias del sistema que no son partidas.
  function skip(k) { return /^(cyb|cyberos|firebase|__|_ga|gtm)/i.test(k) || k.length > 500; }
  function hash(s) { var h = 2166136261; for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(36) + "." + s.length; }
  function snap() {
    var o = {};
    try {
      for (var i = 0; i < localStorage.length; i++) {
        var k = localStorage.key(i); if (skip(k)) continue;
        var v = localStorage.getItem(k); if (v !== null && v.length <= MAX) o[k] = v;
      }
    } catch (e) {}
    return o;
  }
  function loadMeta() { try { return JSON.parse(localStorage.getItem(META)) || {}; } catch (e) { return {}; } }
  function saveMeta() { try { localStorage.setItem(META, JSON.stringify({ uid: st.uid, h: st.h, hi: st.hi })); } catch (e) {} }
  function col() { return st.db.collection("users").doc(st.uid).collection("saves"); }

  // Baja las partidas de la nube y las deja en localStorage.
  async function pull(skipIdb) {
    var qs = await col().get();
    var m = loadMeta();
    if (m.uid && m.uid !== st.uid) {           // otra persona usó este navegador: fuera sus partidas locales
      Object.keys(snap()).forEach(function (k) { try { localStorage.removeItem(k); } catch (e) {} });
      st.h = {}; st.hi = {}; st.wipeIdb = true;
    } else { st.h = m.h || {}; st.hi = m.hi || {}; }
    var local = snap();
    var docs = []; qs.forEach(function (d) { docs.push(d); });
    for (var di = 0; di < docs.length; di++) {
      var d = docs[di];
      if (d.id.indexOf(IP) === 0) continue;             // restos antiguos de Isaac en Firestore: se ignoran
      var k, v = d.data().v;
      try { k = decodeURIComponent(d.id.slice(2)); } catch (e) { continue; }
      if (typeof v !== "string") continue;
      v = await unpack(v); if (v === null) continue;
      var lv = local[k];
      if (lv === v) { st.h[k] = hash(v); continue; }
      if (lv !== undefined && st.h[k] && st.h[k] !== hash(lv)) continue;   // lo local es más reciente: se subirá
      if ((localStorage.getItem(k) === null ? undefined : localStorage.getItem(k)) !== lv) continue;   // el juego guardó mientras tanto: lo suyo es más nuevo
      try { localStorage.setItem(k, v); st.h[k] = hash(v); } catch (e) {}
    }
    if (!skipIdb) { try { await pullIdb(); } catch (e) {} }
    st.pulled = true; saveMeta();
    try { localStorage.setItem("cyb_tabsync", "1"); } catch (e) {}   // lo usan las pestañas nuevas (cyberos-tabsync.js)
  }

  function apiHeaders() { return st.user.getIdToken().then(function (t) { return { Authorization: "Bearer " + t }; }); }

  // Regalos del administrador para PvZ2 (tickets): se suman a la partida local y se piden una sola vez.
  async function gift() {
    try {
      var raw = localStorage.getItem("PvZ2_PlayerProperties"); if (!raw) return;   // sin partida todavía: el regalo espera
      var h = await apiHeaders(), r = await fetch("/api/b2/regalo", { headers: h, credentials: "same-origin" });
      if (!r.ok) return;
      var n = Math.floor(Number((await r.json()).tickets) || 0); if (n <= 0) return;
      var arr = JSON.parse(raw); if (!Array.isArray(arr) || !arr.length) return;
      var now = new Date();
      arr.forEach(function (p) {
        if (!p || typeof p !== "object") return;
        p.ticket = (Number(p.ticket) || 0) + n;
        // Si la semana del juego ya cambió, al cargar el mapa el juego vaciaría los tickets: se marca la semana actual.
        if (p.plant_of_the_week && typeof p.plant_of_the_week === "object") p.plant_of_the_week.last_read_time = { date: now.getDate(), month: now.getMonth(), year: now.getFullYear() };
      });
      localStorage.setItem("PvZ2_PlayerProperties", JSON.stringify(arr));
      await fetch("/api/b2/regalo", { method: "DELETE", headers: h, credentials: "same-origin" });
    } catch (e) {}
  }

  // Isaac va a Cloudflare D1 (pesa demasiado para Firestore).
  function score(json) {                                // progreso = bytes distintos de cero (igual que el servidor)
    try { var u = unb64(JSON.parse(json).b), n = 0; for (var i = 0; i < u.length; i++) if (u[i]) n++; return n; } catch (e) { return 0; }
  }
  async function takeCloud(d, k, h, hh) {
    var g = await fetch("/api/isaac?key=" + encodeURIComponent(k), { headers: h, credentials: "same-origin" });
    if (!g.ok) return false;
    var o = await g.json();
    if (await idbPut(d, k, JSON.stringify({ s: o.src || "", b: o.b }))) { st.hi[k] = hh; return true; }
    return false;
  }

  // Isaac va a Cloudflare D1. Regla: nunca se sustituye una partida con más progreso por otra con menos.
  async function pullIdb() {
    var h = await apiHeaders(), r = await fetch("/api/isaac", { headers: h, credentials: "same-origin" });
    if (!r.ok) return;                                   // sin D1 configurado: se deja lo local tal cual
    var list = (await r.json()).files || [];
    var d = await idbOpen(); if (!d) return;
    try {
      if (st.wipeIdb) { await idbClear(d); st.wipeIdb = false; }
      var local = await idbAll(d), inCloud = {};
      list.forEach(function (f) { inCloud[f.key] = 1; });
      // Si la nube perdió una partida que este dispositivo aún tiene, se vuelve a subir.
      Object.keys(local).forEach(function (k) { if (!inCloud[k]) delete st.hi[k]; });
      for (var i = 0; i < list.length; i++) {
        var k = list[i].key, lv = local[k], ch = list[i].h;
        if (lv === undefined) { await takeCloud(d, k, h, ch); continue; }          // aquí no hay nada: se baja
        if (hash(lv) === ch) { st.hi[k] = ch; continue; }                          // igual
        var ls = score(lv), cs = typeof list[i].sc === "number" ? list[i].sc : -1;
        if (ls > cs) { st.hi[k] = ch; continue; }                                  // lo local tiene más progreso: se sube encima
        if (ls < cs) { await takeCloud(d, k, h, ch); continue; }                   // la nube tiene más progreso: se baja
        if (st.hi[k] === hash(lv) || !st.hi[k]) await takeCloud(d, k, h, ch);      // mismo progreso: manda la nube salvo cambios locales sin subir
        else st.hi[k] = ch;
      }
    } finally { d.close(); }
  }

  async function pushIdb() {
    var d = await idbOpen(); if (!d) return;
    try {
      var cur = await idbAll(d), keys = Object.keys(cur).filter(function (k) { return st.hi[k] !== hash(cur[k]); });
      if (!keys.length) return;
      var h = await apiHeaders(); h["Content-Type"] = "application/json";
      for (var i = 0; i < keys.length; i++) {
        var k = keys[i], o = JSON.parse(cur[k]), hh = hash(cur[k]);
        var r = await fetch("/api/isaac?key=" + encodeURIComponent(k), { method: "PUT", headers: h, credentials: "same-origin", body: JSON.stringify({ s: o.s, b: o.b, h: hh, base: st.hi[k] || "" }) });
        if (r.status === 409) {                          // la nube tiene una versión con más progreso: se baja, no se pisa
          var c = await r.json(); await takeCloud(d, k, await apiHeaders(), c.h); continue;
        }
        if (!r.ok) return;                               // sin D1 o sin red: se reintenta luego
        st.hi[k] = hh;
      }
      saveMeta();
    } finally { d.close(); }
  }

  // Sube a la nube solo las claves que han cambiado.
  async function push() {
    if (!st.pulled || st.busy) return;
    st.busy = true;
    try {
      var cur = snap(), keys = Object.keys(cur).filter(function (k) { return st.h[k] !== hash(cur[k]); });
      var ts = firebase.firestore.FieldValue.serverTimestamp();
      // Cada clave se sube por separado: si una falla (por tamaño o permisos) no bloquea a las demás.
      for (var i = 0; i < keys.length; i++) {
        var k = keys[i];
        try {
          var pv = await pack(cur[k]);
          if (pv === null) { st.err[k] = "demasiado grande para la nube"; continue; }
          await col().doc("k_" + encodeURIComponent(k)).set({ v: pv, t: ts });
          st.h[k] = hash(cur[k]); delete st.err[k]; st.last = Date.now();
        } catch (e) { st.err[k] = String(e && (e.code || e.message) || e).slice(0, 80); }
      }
      if (keys.length) saveMeta();
      await pushIdb();
    } catch (e) { /* sin red o sin permisos: se reintenta en el siguiente ciclo */ }
    st.busy = false;
  }

  // Vuelve a bajar de la nube lo que haya cambiado en otros dispositivos (lo local sin subir nunca se pisa).
  async function refresh(withIdb) {
    if (!st.pulled || st.busy) return;
    st.busy = true;
    try { await pull(!withIdb); } catch (e) {}
    st.busy = false;
  }
  var n = 0, hiddenAt = 0;
  async function tick() {
    if (!st.pulled) { try { await pull(); } catch (e) { return; } }
    else if (++n % 3 === 0 && !document.hidden) await refresh(false);   // cada ~30 s
    await push();
  }

  window.CyberSync = {
    token: function () { return st.user ? st.user.getIdToken() : Promise.reject(new Error("no-user")); },
    // Llamar con el usuario ya validado. Espera a bajar las partidas antes de abrir el escritorio.
    start: function (user, db) {
      st.uid = user.uid; st.db = db; st.user = user;
      return Promise.race([
        pull().catch(function () {}).then(gift),
        new Promise(function (r) { setTimeout(r, WAIT); })
      ]).then(function () {
        if (st.started) return; st.started = true;
        setInterval(tick, POLL);
        document.addEventListener("visibilitychange", function () {
          if (document.hidden) { hiddenAt = Date.now(); push(); }
          else if (hiddenAt && Date.now() - hiddenAt > 15000) refresh(true).then(push);   // al volver, se pone al día
        });
        window.addEventListener("pagehide", push);
        tick();
      });
    },
    status: function () {
      var cur = snap();
      return { uid: st.uid, pulled: st.pulled, lastPush: st.last, errors: st.err,
        keys: Object.keys(cur).map(function (k) { return { k: k, chars: cur[k].length, subida: st.h[k] === hash(cur[k]) }; }) };
    },
    flush: push,
    refresh: refresh
  };
})();
