// Puerta de entrada: solo deja pasar a usuarios con sesión y aprobados.
// Si Firebase no está configurado (firebase-config.js), no hace nada y la web sigue abierta.
// Esta es la capa del lado del cliente. La que no se puede saltar es la del servidor
// (cf/worker.js en Cloudflare), que exige una cookie de sesión firmada en cada página.
(function () {
  if (!window.CyberAuth || !CyberAuth.configured()) return;

  CyberAuth.showLoader("Comprobando acceso…");

  // Recuerda si el escritorio (iframe) ya terminó de cargar, aunque lo haga antes de la comprobación.
  var frameLoaded = false, onFrame = null;
  document.addEventListener("load", function (e) {
    if (e.target && e.target.tagName === "IFRAME") { frameLoaded = true; if (onFrame) onFrame(); }
  }, true);

  // Botón flotante que solo ve el administrador y lleva al panel.
  function addAdminButton() {
    var go = function () {
      if (document.getElementById("cyb-admin-btn")) return;
      var a = document.createElement("a");
      a.id = "cyb-admin-btn"; a.href = "panel.html"; a.textContent = "⚙ Admin";
      a.style.cssText = "position:fixed;right:12px;bottom:12px;z-index:2147483647;background:#4da3ff;color:#04101f;font:700 13px system-ui,sans-serif;padding:9px 13px;border-radius:99px;text-decoration:none;box-shadow:0 4px 18px rgba(0,0,0,.4)";
      document.body.appendChild(a);
    };
    if (document.body) go(); else document.addEventListener("DOMContentLoaded", go);
  }

  function toLogin() { location.replace("login.html"); }

  (async function () {
    try {
      var s = await CyberAuth.ready();
      var user = await new Promise(function (resolve) {
        var off = s.auth.onAuthStateChanged(function (u) { off(); resolve(u); });
      });
      if (!user) return toLogin();
      if (!CyberAuth.isAdmin(user)) {
        var snap = await s.db.collection("users").doc(user.uid).get();
        if (!snap.exists || !CyberAuth.isActive(snap.data())) return toLogin();
      }
      // Se mantiene la pantalla de carga hasta que el escritorio (iframe) termina de cargar.
      var done = function () { CyberAuth.hideLoader(); };
      if (frameLoaded || !document.querySelector("iframe")) done();
      else { CyberAuth.showLoader("Abriendo CyberOS…"); onFrame = done; setTimeout(done, 6000); }
      if (CyberAuth.isAdmin(user)) addAdminButton();
      CyberAuth.logVisit(s.auth, s.db, user);
    } catch (e) {
      toLogin();
    }
  })();
})();
