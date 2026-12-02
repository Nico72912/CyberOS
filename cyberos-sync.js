// Sincroniza las partidas guardadas de TODOS los juegos con el perfil (usuario) de cada persona.
// Los juegos guardan en localStorage y comparten origen con class.html, así que basta este script ahí.
// Guarda cada clave en Firestore: users/{uid}/saves/k_{clave}. Ver reglas en firestore.rules.
(function () {
  var META = "cyb_sync", MAX = 300000, POLL = 30000, WAIT = 6000;
  var st = { uid: null, db: null, h: {}, pulled: false, busy: false, started: false };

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
  function saveMeta() { try { localStorage.setItem(META, JSON.stringify({ uid: st.uid, h: st.h })); } catch (e) {} }
  function col() { return st.db.collection("users").doc(st.uid).collection("saves"); }

  // Baja las partidas de la nube y las deja en localStorage.
  async function pull() {
    var qs = await col().get();
    var m = loadMeta();
    if (m.uid && m.uid !== st.uid) {           // otra persona usó este navegador: fuera sus partidas locales
      Object.keys(snap()).forEach(function (k) { try { localStorage.removeItem(k); } catch (e) {} });
      st.h = {};
    } else st.h = m.h || {};
    var local = snap();
    qs.forEach(function (d) {
      var k, v = d.data().v;
      try { k = decodeURIComponent(d.id.slice(2)); } catch (e) { return; }
      if (typeof v !== "string") return;
      var lv = local[k];
      if (lv === v) { st.h[k] = hash(v); return; }
      if (lv !== undefined && st.h[k] && st.h[k] !== hash(lv)) return;   // lo local es más reciente: se subirá
      try { localStorage.setItem(k, v); st.h[k] = hash(v); } catch (e) {}
    });
    st.pulled = true; saveMeta();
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
      st.uid = user.uid; st.db = db;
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
