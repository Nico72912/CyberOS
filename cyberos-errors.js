// Registro automático de errores de juegos: si un juego falla de verdad, se crea un reporte en el panel
// (colección "reports", uno por persona y juego). Solo actúa en páginas de CyberOS con sesión abierta.
(function () {
  try {
    var path = location.pathname;
    if (!/\.html?$/i.test(path) || /^\/(start|t9os|steam2|login|panel|class|guest|privacy|aviso-legal|calc|clit|jarvis|test2|testing)\.html$/i.test(path)) return;
    var T = window.top, Auth = null;
    try { Auth = T.CyberAuth || window.CyberAuth; } catch (e) {}
    if (!Auth || !Auth.ready) return;
    var base = path.replace(/^.*\//, "").replace(/\.html?$/i, "").replace(/^wp-/, "");
    var name = base.replace(/[-_]+/g, " ").replace(/\b\w/g, function (c) { return c.toUpperCase(); }).slice(0, 70) || "Juego";
    var slug = base.toLowerCase().replace(/[^a-z0-9]+/g, "").slice(0, 40) || "juego";
    var KEY = "cyb_err_" + slug, count = 0, first = 0, sent = false;
    try { if (sessionStorage.getItem(KEY)) return; } catch (e) {}
    var ignore = /ResizeObserver|Script error\.?$|Non-Error promise|chrome-extension:|moz-extension:|AdBlock|googletag|doubleclick|favicon|The play\(\) request|AbortError|NotAllowedError|network ?error when attempting to fetch resource.*(ads|analytics)/i;
    var fatal = /unity|out of memory|memory access out of bounds|aw, snap|failed to (load|download|fetch|initialize|compile)|unable to (load|start|initialize)|cannot (load|start)|wasm|webassembly|RuntimeError|invalid (array|typed array) length|quota/i;

    function report(why) {
      if (sent) return; sent = true;
      try { sessionStorage.setItem(KEY, "1"); } catch (e) {}
      Auth.ready().then(function (S) {
        var u = S && S.auth && S.auth.currentUser; if (!u) return;
        var ts = (T.firebase || window.firebase).firestore.FieldValue.serverTimestamp();
        return S.db.collection("reports").doc(u.uid + "_auto_" + slug).set({ uid: u.uid, username: (u.email || "").split("@")[0], game: name, ts: ts });
      }).catch(function () {});     // si ya había un reporte suyo, la regla de Firestore lo rechaza y no pasa nada
    }
    function note(msg) {
      msg = String(msg || "");
      if (!msg || ignore.test(msg)) return;
      if (fatal.test(msg)) return report("fatal");
      var now = Date.now(); if (!first || now - first > 60000) { first = now; count = 0; }
      if (++count >= 6) report("muchos");          // 6 errores distintos en un minuto
    }
    window.addEventListener("error", function (e) { note((e && e.message) || (e && e.error && e.error.message)); });
    window.addEventListener("unhandledrejection", function (e) { var r = e && e.reason; note(r && (r.message || r)); });
    var oa = window.alert;
    window.alert = function (m) { try { note(m); } catch (e) {} return oa.apply(this, arguments); };
  } catch (e) {}
})();
