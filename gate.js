// Puerta de entrada: solo deja pasar a usuarios con sesión y aprobados.
// Si Firebase no está configurado (firebase-config.js), no hace nada y la web sigue abierta.
// Esta es la capa del lado del cliente. La que no se puede saltar es la del servidor
// (cf/worker.js en Cloudflare), que exige una cookie de sesión firmada en cada página.
(function () {
  if (!window.CyberAuth || !CyberAuth.configured()) return;

  var root = document.documentElement;
  root.style.visibility = "hidden";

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
      root.style.visibility = "";
      CyberAuth.logVisit(s.auth, s.db, user);
    } catch (e) {
      toLogin();
    }
  })();
})();
