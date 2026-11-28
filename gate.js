// Puerta de entrada: solo deja pasar a usuarios con sesión y aprobados.
// Si Firebase no está configurado (firebase-config.js), no hace nada y la web sigue abierta.
// Nota: es una protección del lado del cliente. Sirve para controlar el acceso a la web,
// pero no impide que alguien abra directamente páginas como start.html.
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
        if (!snap.exists || snap.data().status !== "approved") return toLogin();
      }
      root.style.visibility = "";
      CyberAuth.logVisit(s.auth, s.db, user);
    } catch (e) {
      toLogin();
    }
  })();
})();
