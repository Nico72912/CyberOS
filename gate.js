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

  // Aviso unos días antes de que caduque la cuenta, y cierre automático al caducar.
  function watchExpiry(ms) {
    if (ms === null || ms === undefined) return;
    var days = Math.ceil(ms / 864e5);
    if (days <= 5 && !sessionStorage.getItem("cyb_exp_warn")) {
      var show = function () {
        var b = document.createElement("div");
        b.style.cssText = "position:fixed;top:12px;left:50%;transform:translateX(-50%);z-index:2147483646;background:#2a1d05;color:#ffd58a;border:1px solid #7a5a1a;font:600 14px system-ui,sans-serif;padding:10px 16px;border-radius:12px;box-shadow:0 6px 24px rgba(0,0,0,.45);max-width:92vw";
        b.textContent = "Tu acceso termina " + (days <= 1 ? "hoy o mañana" : "en " + days + " días") + ". Pide una clave nueva al administrador.";
        var x = document.createElement("button"); x.textContent = "✕";
        x.style.cssText = "margin-left:12px;background:none;border:0;color:inherit;cursor:pointer;font-size:14px";
        x.onclick = function () { b.remove(); sessionStorage.setItem("cyb_exp_warn", "1"); };
        b.appendChild(x); document.body.appendChild(b);
      };
      if (document.body) show(); else document.addEventListener("DOMContentLoaded", show);
    }
    if (ms > 0 && ms < 2147483000) setTimeout(function () { location.replace("login.html"); }, ms + 1000);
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
        watchExpiry(CyberAuth.msLeft(snap.data()));
      }
      // Baja las partidas de este perfil y solo entonces abre el escritorio (iframe).
      CyberAuth.showLoader("Cargando tus partidas…");
      if (window.CyberSync) { try { await CyberSync.start(user, s.db); } catch (e) {} }
      var fr = document.querySelector("iframe[data-src]");
      if (fr) { frameLoaded = false; fr.src = fr.getAttribute("data-src"); }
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
