// Partidas guardadas en la nube, ligadas al perfil de CyberOS.
// Guarda (y restaura al entrar) lo que los juegos dejan en el navegador: localStorage e IndexedDB.
// Cada persona ve solo sus partidas: al entrar con otra cuenta se limpia lo local y se carga lo suyo.
// Firestore: saves/{uid} (localStorage) y saves/{uid}/dbs/{nombre} (cada base IndexedDB). Máx. ~1 MB por documento.
(function () {
  if (!window.CyberAuth || !CyberAuth.configured()) return;
  var MAX = 900000;                       // bytes de texto por documento
  var EVERY = 40000;                      // cada cuánto se sube lo que haya cambiado
  var SKIP_LS = /^(firebase:|cyb|cyberos|CYBEROS|cy_saves_|loglevel|__)/;
  var SKIP_DB = /^(firebase|workbox|google|__)/i;
  var db, uid, lastLs = "", lastDb = {}, running = false;

  // ---- codificación (JSON con binarios en base64) ----
  function b64(u8) { var s = "", i = 0; for (; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); }
  function unb64(b) { var s = atob(b), u = new Uint8Array(s.length); for (var i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u; }
  function replacer(k, v) {
    var raw = this[k];
    if (raw instanceof Date) return { $t: "d", v: raw.getTime() };
    if (raw instanceof ArrayBuffer) return { $t: "ab", b: b64(new Uint8Array(raw)) };
    if (ArrayBuffer.isView(raw)) return { $t: "ta", c: raw.constructor.name, b: b64(new Uint8Array(raw.buffer, raw.byteOffset, raw.byteLength)) };
    if (typeof raw === "number" && !isFinite(raw)) return { $t: "n", v: String(raw) };
    if (typeof Blob !== "undefined" && raw instanceof Blob) return null;
    return v;
  }
  function reviver(k, v) {
    if (v && typeof v === "object" && v.$t) {
      if (v.$t === "d") return new Date(v.v);
      if (v.$t === "n") return Number(v.v);
      if (v.$t === "ab") return unb64(v.b).buffer;
      if (v.$t === "ta") { var u = unb64(v.b), C = window[v.c]; return (C && C !== Uint8Array && C.BYTES_PER_ELEMENT && u.length % C.BYTES_PER_ELEMENT === 0) ? new C(u.buffer) : u; }
    }
    return v;
  }
  var enc = function (o) { return JSON.stringify(o, replacer); };
  var dec = function (s) { return JSON.parse(s, reviver); };

  // ---- localStorage ----
  function lsKeys() { var a = []; for (var i = 0; i < localStorage.length; i++) { var k = localStorage.key(i); if (!SKIP_LS.test(k)) a.push(k); } return a; }
  function lsDump() {
    var o = {}; lsKeys().forEach(function (k) { o[k] = localStorage.getItem(k); });
    var s = JSON.stringify(o);
    while (s.length > MAX) { // quita lo más grande hasta que quepa
      var big = Object.keys(o).sort(function (a, b) { return o[b].length - o[a].length; })[0]; if (!big) break; delete o[big]; s = JSON.stringify(o);
    }
    return s;
  }
  function lsRestore(json) {
    var o = JSON.parse(json || "{}"); lsKeys().forEach(function (k) { localStorage.removeItem(k); });
    Object.keys(o).forEach(function (k) { try { localStorage.setItem(k, o[k]); } catch (e) {} });
  }

  // ---- IndexedDB ----
  function req(r) { return new Promise(function (ok, ko) { r.onsuccess = function () { ok(r.result); }; r.onerror = function () { ko(r.error); }; }); }
  async function dbNames() {
    if (!indexedDB.databases) return [];
    try { return (await indexedDB.databases()).map(function (d) { return d.name; }).filter(function (n) { return n && !SKIP_DB.test(n); }); } catch (e) { return []; }
  }
  async function idbDump(name) {
    var d = await new Promise(function (ok, ko) { var r = indexedDB.open(name); r.onsuccess = function () { ok(r.result); }; r.onerror = function () { ko(r.error); }; r.onblocked = ko; });
    try {
      var names = Array.prototype.slice.call(d.objectStoreNames), out = { name: name, version: d.version, stores: [] };
      if (!names.length) return null;
      var tx = d.transaction(names, "readonly");
      for (var i = 0; i < names.length; i++) {
        var st = tx.objectStore(names[i]), keys = await req(st.getAllKeys()), vals = await req(st.getAll());
        out.stores.push({ name: names[i], keyPath: st.keyPath, auto: st.autoIncrement,
          indexes: Array.prototype.map.call(st.indexNames, function (n) { var x = st.index(n); return { name: n, keyPath: x.keyPath, unique: x.unique, multi: x.multiEntry }; }),
          keys: keys, vals: vals });
      }
      return enc(out);
    } finally { d.close(); }
  }
  function delDb(name) { return new Promise(function (ok) { var r = indexedDB.deleteDatabase(name); r.onsuccess = r.onerror = r.onblocked = function () { ok(); }; }); }
  async function idbRestore(json) {
    var o = dec(json); await delDb(o.name);
    var d = await new Promise(function (ok, ko) {
      var r = indexedDB.open(o.name, o.version);
      r.onupgradeneeded = function () {
        o.stores.forEach(function (s) {
          var st = r.result.createObjectStore(s.name, { keyPath: s.keyPath === null ? undefined : s.keyPath, autoIncrement: !!s.auto });
          s.indexes.forEach(function (x) { st.createIndex(x.name, x.keyPath, { unique: x.unique, multiEntry: x.multi }); });
        });
      };
      r.onsuccess = function () { ok(r.result); }; r.onerror = function () { ko(r.error); };
    });
    try {
      var tx = d.transaction(o.stores.map(function (s) { return s.name; }), "readwrite");
      o.stores.forEach(function (s) { var st = tx.objectStore(s.name); s.vals.forEach(function (v, i) { if (s.keyPath === null) st.put(v, s.keys[i]); else st.put(v); }); });
      await new Promise(function (ok, ko) { tx.oncomplete = ok; tx.onerror = tx.onabort = function () { ko(tx.error); }; });
    } finally { d.close(); }
  }
  async function wipeLocal() {
    lsKeys().forEach(function (k) { localStorage.removeItem(k); });
    var n = await dbNames(); for (var i = 0; i < n.length; i++) await delDb(n[i]);
  }

  // ---- nube ----
  var ts = function () { return firebase.firestore.FieldValue.serverTimestamp(); };
  async function pull(ref) {
    var snap = await ref.get(), local = Number(localStorage.getItem("cy_saves_ts") || 0);
    var cloud = snap.exists && snap.data().at ? snap.data().at : 0;
    var other = localStorage.getItem("cy_saves_uid") !== uid;
    if (other) await wipeLocal();
    if (snap.exists && (other || cloud > local)) {
      lsRestore(snap.data().ls);
      var q = await ref.collection("dbs").get();
      for (var i = 0; i < q.docs.length; i++) { try { await idbRestore(q.docs[i].data().json); } catch (e) { console.warn("[saves] no se pudo restaurar", q.docs[i].id, e); } }
      localStorage.setItem("cy_saves_ts", String(cloud || Date.now()));
    }
    localStorage.setItem("cy_saves_uid", uid);
  }
  async function push(ref) {
    if (running) return; running = true;
    try {
      var now = Date.now(), changed = false, ls = lsDump();
      if (ls !== lastLs) { await ref.set({ ls: ls, at: now, upd: ts() }); lastLs = ls; changed = true; }
      var names = await dbNames();
      for (var i = 0; i < names.length; i++) {
        try {
          var j = await idbDump(names[i]); if (!j || j.length > MAX || lastDb[names[i]] === j) continue;
          await ref.collection("dbs").doc(encodeURIComponent(names[i])).set({ json: j, at: now, upd: ts() }); lastDb[names[i]] = j; changed = true;
        } catch (e) { /* base en uso o demasiado grande: se salta */ }
      }
      if (changed) { await ref.set({ at: now, upd: ts() }, { merge: true }); localStorage.setItem("cy_saves_ts", String(now)); }
    } catch (e) { console.warn("[saves] no se pudo guardar", e); } finally { running = false; }
  }

  (async function () {
    try {
      var s = await CyberAuth.ready(); db = s.db;
      var user = await new Promise(function (r) { var off = s.auth.onAuthStateChanged(function (u) { off(); r(u); }); });
      if (!user) return;                         // invitados: sin nube
      uid = user.uid; var ref = db.collection("saves").doc(uid);
      await pull(ref);                           // si falla, no se toca nada local
      lastLs = lsDump();
      setInterval(function () { push(ref); }, EVERY);
      document.addEventListener("visibilitychange", function () { if (document.visibilityState === "hidden") push(ref); });
      window.addEventListener("pagehide", function () { push(ref); });
      window.CyberSaves = { sync: function () { return push(ref); } };
    } catch (e) { console.warn("[saves] desactivado:", e && e.message || e); }
  })();
})();
