// Utilidades compartidas del login de CyberOS (Firebase Auth + Firestore, SDK "compat").
(function () {
  var BASE = "https://www.gstatic.com/firebasejs/10.12.2/";
  var LIBS = ["firebase-app-compat.js", "firebase-auth-compat.js", "firebase-firestore-compat.js"];
  var started;

  function load(src) {
    return new Promise(function (ok, ko) {
      var s = document.createElement("script");
      s.src = BASE + src;
      s.onload = ok;
      s.onerror = function () { ko(new Error("No se pudo cargar " + src)); };
      document.head.appendChild(s);
    });
  }

  window.CyberAuth = {
    configured: function () {
      var c = window.CYBEROS_FIREBASE;
      return !!(c && c.apiKey && !/^PEGA/.test(c.apiKey));
    },
    validUser: function (u) { return /^[a-z0-9_]{3,20}$/.test(String(u).trim().toLowerCase()); },
    // Firebase Auth pide un correo; el usuario solo escribe un nombre de usuario.
    toEmail: function (u) { return String(u).trim().toLowerCase() + "@cyberos-login.com"; },
    isAdmin: function (user) { return !!user && user.uid === window.CYBEROS_ADMIN_UID; },
    ready: function () {
      var self = this;
      if (!started) {
        started = (async function () {
          if (!self.configured()) throw new Error("not-configured");
          for (var i = 0; i < LIBS.length; i++) await load(LIBS[i]);
          if (!firebase.apps.length) firebase.initializeApp(window.CYBEROS_FIREBASE);
          return { auth: firebase.auth(), db: firebase.firestore() };
        })();
      }
      return started;
    },
    // Registra una visita (máx. una cada 5 minutos por pestaña) para el panel del administrador.
    logVisit: async function (auth, db, user) {
      try {
        var last = Number(sessionStorage.getItem("cyberos_last_log") || 0);
        if (Date.now() - last < 5 * 60 * 1000) return;
        sessionStorage.setItem("cyberos_last_log", String(Date.now()));
        var ts = firebase.firestore.FieldValue.serverTimestamp();
        var username = (user.email || "").split("@")[0];
        await db.collection("activity").add({ uid: user.uid, username: username, page: location.pathname, ts: ts });
        await db.collection("users").doc(user.uid).update({ lastSeen: ts });
      } catch (e) { /* el registro nunca debe romper la web */ }
    }
  };
})();
