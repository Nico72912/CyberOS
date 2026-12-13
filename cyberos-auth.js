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

  // Pantalla de carga con la identidad de CyberOS (misma que el arranque del sistema).
  var CSS = "#cyb-loader{position:fixed;inset:0;z-index:2147483646;background:#070a1f;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:26px;transition:opacity .4s ease;font-family:system-ui,-apple-system,'Segoe UI',Roboto,sans-serif}" +
    "#cyb-loader.off{opacity:0;pointer-events:none}" +
    "#cyb-loader img{width:88px;height:88px;border-radius:22px;box-shadow:0 0 0 1px rgba(255,255,255,.08),0 18px 60px rgba(120,60,255,.45)}" +
    "#cyb-loader .bar{width:200px;height:3px;border-radius:3px;background:rgba(255,255,255,.1);overflow:hidden}" +
    "#cyb-loader .bar i{display:block;height:100%;width:40%;border-radius:3px;background:linear-gradient(90deg,#3b2fe0,#c026d3);animation:cybslide 1.1s ease-in-out infinite}" +
    "#cyb-loader p{margin:0;color:#9aa3c7;font-size:.9rem;letter-spacing:.2px}" +
    "@keyframes cybslide{0%{transform:translateX(-110%)}100%{transform:translateX(260%)}}" +
    "@media (prefers-reduced-motion:reduce){#cyb-loader .bar i{animation:none;width:100%;opacity:.6}#cyb-loader{transition:none}}";
  function loaderEl() { return document.getElementById("cyb-loader"); }

  window.CyberAuth = {
    configured: function () {
      var c = window.CYBEROS_FIREBASE;
      return !!(c && c.apiKey && !/^PEGA/.test(c.apiKey));
    },
    validUser: function (u) { return /^[a-z0-9_]{3,20}$/.test(String(u).trim().toLowerCase()); },
    // Firebase Auth pide un correo; el usuario solo escribe un nombre de usuario.
    toEmail: function (u) { return String(u).trim().toLowerCase() + "@cyberos-login.com"; },
    // Normaliza una clave: mayúsculas, sin guiones ni espacios.
    showLoader: function (text) {
      var el = loaderEl();
      if (!el) {
        if (!document.getElementById("cyb-loader-css")) {
          var st = document.createElement("style"); st.id = "cyb-loader-css"; st.textContent = CSS; (document.head || document.documentElement).appendChild(st);
        }
        el = document.createElement("div"); el.id = "cyb-loader"; el.setAttribute("role", "status");
        el.innerHTML = '<img src="cyberos-mark.svg" alt=""><div class="bar"><i></i></div><p></p>';
        (document.body || document.documentElement).appendChild(el);
      }
      el.classList.remove("off"); el.querySelector("p").textContent = text || "Cargando…";
      // Por si algo se queda colgado: a los 8 s aparecen salidas para no quedarse atrapado.
      clearTimeout(window.__cybLW);
      window.__cybLW = setTimeout(function () {
        var e = loaderEl(); if (!e || e.classList.contains("off") || e.querySelector(".cyb-help")) return;
        e.querySelector("p").textContent = "Está tardando más de lo normal…";
        var h = document.createElement("div"); h.className = "cyb-help"; h.style.cssText = "display:flex;gap:10px;flex-wrap:wrap;justify-content:center";
        [["Reintentar", function () { location.reload(); }], ["Volver al inicio de sesión", function () { location.href = "login.html"; }]].forEach(function (b) {
          var x = document.createElement("button"); x.type = "button"; x.textContent = b[0]; x.onclick = b[1];
          x.style.cssText = "background:#1b2236;color:#e8ecf6;border:1px solid #3a4565;border-radius:10px;padding:9px 14px;font:600 13px system-ui,sans-serif;cursor:pointer"; h.appendChild(x);
        });
        e.appendChild(h);
      }, 8000);
    },
    hideLoader: function () {
      clearTimeout(window.__cybLW);
      var el = loaderEl(); if (!el) return;
      el.classList.add("off"); setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, 450);
    },
    normToken: function (t) { return String(t || "").toUpperCase().replace(/[^A-Z0-9]/g, ""); },
    // ¿La cuenta sigue vigente? data = ficha users/{uid}.
    // Reglas: bloqueada -> no; "unlimited" o clave con 0 días -> sí;
    // expiresAt (puesto por el administrador) manda; si no, redeemedAt + trialDays.
    isActive: function (data) {
      if (!data || data.status !== "approved") return false;
      if (data.unlimited === true) return true;
      var now = Date.now();
      if (data.expiresAt && data.expiresAt.toMillis) return now < data.expiresAt.toMillis();
      if (data.trialDays > 0 && data.redeemedAt && data.redeemedAt.toMillis)
        return now < data.redeemedAt.toMillis() + data.trialDays * 864e5;
      return true;
    },
    // Milisegundos que le quedan a la cuenta (null = ilimitada).
    msLeft: function (data) {
      if (!data || data.unlimited === true) return null;
      if (data.expiresAt && data.expiresAt.toMillis) return data.expiresAt.toMillis() - Date.now();
      if (data.trialDays > 0 && data.redeemedAt && data.redeemedAt.toMillis)
        return data.redeemedAt.toMillis() + data.trialDays * 864e5 - Date.now();
      return null;
    },
    // Pide al servidor una cookie de sesión (solo existe en Cloudflare; en otros hosts se ignora).
    serverSession: async function (user) {
      try {
        var idToken = await user.getIdToken(true);
        var r = await fetch("/api/session", { method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ idToken: idToken }), credentials: "same-origin" });
        return r.ok;
      } catch (e) { return false; }
    },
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
