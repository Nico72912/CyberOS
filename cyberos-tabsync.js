// Sincroniza las partidas también cuando un juego se abre en una pestaña nueva ("New Tab").
// Se carga solo en páginas que están solas en la pestaña (no dentro de CyberOS, que ya sincroniza) y solo si
// esta persona ya inició sesión en este navegador. La primera vez que se abre una pestaña, se baja la partida
// de la nube ANTES de arrancar el juego (por eso se recarga una vez); después se sube sola.
(function () {
  try {
    if (window.top !== window) return;
    var p = location.pathname;
    if (!/\.html?$/i.test(p) || /^\/(start|t9os|steam2|login|panel|class|guest|privacy|aviso-legal|calc|clit|jarvis|test2|testing|index|404)\.html$/i.test(p) || /^\/(windows11|page)\//i.test(p)) return;
    if (!localStorage.getItem("cyb_tabsync")) return;
    var O = location.origin, fresh = false;
    try { var f = Number(sessionStorage.getItem("cyb_ts2")); fresh = !!f && Date.now() - f < 10 * 60 * 1000; } catch (e) {}

    function js(src) {
      return new Promise(function (ok, ko) {
        var s = document.createElement("script"); s.src = O + src; s.onload = ok; s.onerror = ko;
        (document.head || document.documentElement).appendChild(s);
      });
    }
    async function run() {
      await js("/firebase-config.js"); await js("/cyberos-auth.js"); await js("/cyberos-sync.js");
      var S = await CyberAuth.ready();
      var u = await new Promise(function (r) { var off = S.auth.onAuthStateChanged(function (x) { try { off(); } catch (e) {} r(x); }); });
      if (!u) { try { localStorage.removeItem("cyb_tabsync"); } catch (e) {} return; }
      await CyberSync.start(u, S.db);
    }
    if (fresh) { run().catch(function () {}); return; }

    // Primera carga de esta pestaña: se para el juego, se baja la partida y se recarga.
    window.stop();
    var h = document.documentElement;
    h.innerHTML = '<head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body style="margin:0;background:#070a1f;color:#9aa3c7;font:15px system-ui,sans-serif;display:flex;align-items:center;justify-content:center;height:100vh">Cargando tus partidas…</body>';
    var done = false;
    function go() {
      if (done) return; done = true;
      try { sessionStorage.setItem("cyb_ts2", String(Date.now())); } catch (e) {}
      location.replace(location.href);
    }
    setTimeout(go, 9000);
    run().then(go, go);
  } catch (e) {}
})();
