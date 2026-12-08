// Sincroniza las partidas guardadas de TODOS los juegos con el perfil (usuario) de cada persona.
// Los juegos guardan en localStorage y comparten origen con class.html, así que basta este script ahí.
// Guarda cada clave en Firestore: users/{uid}/saves/k_{clave}. Ver reglas en firestore.rules.
(function () {
  var META = "cyb_sync", MAX = 300000, POLL = 30000, WAIT = 6000;
  var st = { user: null, uid: null, db: null, h: {}, hi: {}, pulled: false, busy: false, started: false };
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
  async function pull() {
    var qs = await col().get();
    var m = loadMeta();
    if (m.uid && m.uid !== st.uid) {           // otra persona usó este navegador: fuera sus partidas locales
      Object.keys(snap()).forEach(function (k) { try { localStorage.removeItem(k); } catch (e) {} });
      st.h = {}; st.hi = {}; st.wipeIdb = true;
    } else { st.h = m.h || {}; st.hi = m.hi || {}; }
    var local = snap();
    qs.forEach(function (d) {
      if (d.id.indexOf(IP) === 0) return;               // restos antiguos de Isaac en Firestore: se ignoran
      var k, v = d.data().v;
      try { k = decodeURIComponent(d.id.slice(2)); } catch (e) { return; }
      if (typeof v !== "string") return;
      var lv = local[k];
      if (lv === v) { st.h[k] = hash(v); return; }
      if (lv !== undefined && st.h[k] && st.h[k] !== hash(lv)) return;   // lo local es más reciente: se subirá
      try { localStorage.setItem(k, v); st.h[k] = hash(v); } catch (e) {}
    });
    try { await pullIdb(); } catch (e) {}
    st.pulled = true; saveMeta();
  }

  function apiHeaders() { return st.user.getIdToken().then(function (t) { return { Authorization: "Bearer " + t }; }); }

  // Isaac va a Cloudflare D1 (pesa demasiado para Firestore).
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
        var k = list[i].key, lv = local[k];
        if (lv !== undefined && hash(lv) === list[i].h) { st.hi[k] = list[i].h; continue; }
        if (lv !== undefined && st.hi[k] && st.hi[k] !== hash(lv)) continue;   // lo local es más reciente: se subirá
        var g = await fetch("/api/isaac?key=" + encodeURIComponent(k), { headers: h, credentials: "same-origin" });
        if (!g.ok) continue;
        var o = await g.json();
        if (await idbPut(d, k, JSON.stringify({ s: o.src || "", b: o.b }))) st.hi[k] = list[i].h;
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
        var r = await fetch("/api/isaac?key=" + encodeURIComponent(k), { method: "PUT", headers: h, credentials: "same-origin", body: JSON.stringify({ s: o.s, b: o.b, h: hh }) });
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
      var ts = firebase.firestore.FieldValue.serverTimestamp(), i = 0;
      while (i < keys.length) {
        var b = st.db.batch(), size = 0, part = [];
        while (i < keys.length && part.length < 200 && size < 2e6) {
          var k = keys[i++]; size += cur[k].length; part.push(k);
          b.set(col().doc("k_" + encodeURIComponent(k)), { v: cur[k], t: ts });
        }
        await b.commit();
        part.forEach(function (k) { st.h[k] = hash(cur[k]); });
      }
      if (keys.length) saveMeta();
      await pushIdb();
    } catch (e) { /* sin red o sin permisos: se reintenta en el siguiente ciclo */ }
    st.busy = false;
  }

  async function tick() {
    if (!st.pulled) { try { await pull(); } catch (e) { return; } }
    push();
  }

  window.CyberSync = {
    // Llamar con el usuario ya validado. Espera a bajar las partidas antes de abrir el escritorio.
    start: function (user, db) {
      st.uid = user.uid; st.db = db; st.user = user;
      return Promise.race([
        pull().catch(function () {}),
        new Promise(function (r) { setTimeout(r, WAIT); })
      ]).then(function () {
        if (st.started) return; st.started = true;
        setInterval(tick, POLL);
        document.addEventListener("visibilitychange", function () { if (document.hidden) push(); });
        window.addEventListener("pagehide", push);
        tick();
      });
    },
    flush: push
  };
})();
