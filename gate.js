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

  // Botones flotantes que se pueden arrastrar a cualquier sitio (la posición se recuerda).
  function lsGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function lsSet(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
  function floatBtn(id, label, css, defPos, onClick) {
    if (document.getElementById(id)) return;
    var b = document.createElement("button");
    b.id = id; b.type = "button"; b.textContent = label;
    b.style.cssText = "position:fixed;z-index:2147483647;border:0;cursor:pointer;touch-action:none;user-select:none;-webkit-user-select:none;font:700 13px system-ui,sans-serif;padding:9px 13px;border-radius:99px;box-shadow:0 4px 18px rgba(0,0,0,.4);" + css;
    var pos; try { pos = JSON.parse(lsGet("cyb_pos_" + id)); } catch (e) {}
    pos = pos || defPos;
    var place = function (x, y) {
      x = Math.max(0, Math.min(window.innerWidth - b.offsetWidth, x));
      y = Math.max(0, Math.min(window.innerHeight - b.offsetHeight, y));
      b.style.left = x + "px"; b.style.top = y + "px"; b.style.right = "auto"; b.style.bottom = "auto"; return { x: x, y: y };
    };
    document.body.appendChild(b);
    place(pos.x < 0 ? window.innerWidth + pos.x - b.offsetWidth : pos.x, pos.y < 0 ? window.innerHeight + pos.y - b.offsetHeight : pos.y);
    var sx, sy, ox, oy, moved = false, drag = false;
    b.addEventListener("pointerdown", function (e) {
      drag = true; moved = false; sx = e.clientX; sy = e.clientY; ox = b.offsetLeft; oy = b.offsetTop;
      try { b.setPointerCapture(e.pointerId); } catch (x) {}
    });
    b.addEventListener("pointermove", function (e) {
      if (!drag) return;
      if (Math.abs(e.clientX - sx) + Math.abs(e.clientY - sy) > 6) moved = true;
      if (moved) place(ox + e.clientX - sx, oy + e.clientY - sy);
    });
    b.addEventListener("pointerup", function () {
      if (!drag) return; drag = false;
      if (moved) lsSet("cyb_pos_" + id, JSON.stringify({ x: b.offsetLeft, y: b.offsetTop })); else onClick();
    });
    window.addEventListener("resize", function () { place(b.offsetLeft, b.offsetTop); });
  }
  // Botón fijo (no se arrastra): se coloca con CSS y no se mueve nunca.
  function fixedBtn(id, label, css, onClick) {
    if (document.getElementById(id)) return;
    var b = document.createElement("button");
    b.id = id; b.type = "button"; b.textContent = label;
    b.style.cssText = "position:fixed;z-index:2147483647;border:0;cursor:pointer;font:700 13px system-ui,sans-serif;box-shadow:0 4px 18px rgba(0,0,0,.45);" + css;
    b.addEventListener("click", onClick);
    document.body.appendChild(b);
  }
  function whenBody(f) { if (document.body) f(); else document.addEventListener("DOMContentLoaded", f); }

  // Botón de administrador: solo lo ve el administrador. Se arrastra; mantenerlo no lo abre.
  function addAdminButton() {
    whenBody(function () {
      // Fijo, justo encima del contador de FPS (que está abajo a la derecha) para no taparlo.
      fixedBtn("cyb-admin-btn", "⚙ Admin", "right:12px;bottom:72px;padding:9px 13px;border-radius:99px;background:#4da3ff;color:#04101f;", function () { location.href = "panel.html"; });
    });
  }

  // Cerrar sesión (todos los usuarios).
  // El botón «Salir» vive en la barra de arriba del escritorio (start.html / t9os.html) y llama a esta función.
  function addLogoutButton(s) {
    window.CyberLogout = async function () {
      if (!confirm("¿Cerrar sesión?")) return;
      try { await s.auth.signOut(); } catch (e) {}
      try { await fetch("/api/logout", { method: "POST", credentials: "same-origin" }); } catch (e) {}
      location.replace("login.html");
    };
  }

  // Buscador (Ctrl + K, o el botón 🔍): abre en una pestaña nueva los juegos añadidos por CyberOS.
  var games = null;
  function openSearch() {
    if (document.getElementById("cyb-search")) return;
    var o = document.createElement("div"); o.id = "cyb-search";
    o.style.cssText = "position:fixed;inset:0;z-index:2147483647;background:rgba(3,4,20,.72);display:flex;justify-content:center;align-items:flex-start;padding:12vh 14px 0;backdrop-filter:blur(6px);-webkit-backdrop-filter:blur(6px)";
    var box = document.createElement("div"); box.style.cssText = "width:min(520px,100%);background:#10152e;border:1px solid #3a4565;border-radius:16px;box-shadow:0 20px 70px rgba(0,0,0,.6);overflow:hidden;font:15px system-ui,sans-serif;color:#e8ecf6";
    var inp = document.createElement("input"); inp.placeholder = "Buscar un juego…"; inp.autocomplete = "off";
    inp.style.cssText = "width:100%;box-sizing:border-box;padding:15px 18px;background:none;border:0;border-bottom:1px solid #2a3150;color:inherit;font:inherit;outline:none";
    var list = document.createElement("div"); list.style.cssText = "max-height:50vh;overflow:auto";
    var hint = document.createElement("div"); hint.style.cssText = "padding:8px 16px;font-size:12px;color:#7f89b3"; hint.textContent = "Enter para abrir · Esc para cerrar";
    box.append(inp, list, hint); o.appendChild(box); document.body.appendChild(o);
    var sel = 0, shown = [];
    function close() { o.remove(); document.removeEventListener("keydown", onKey, true); }
    function go(g) { close(); window.open(g.playUrl, "_blank"); }
    function draw() {
      var q = inp.value.trim().toLowerCase(), all = games || [];
      shown = (q ? all.filter(function (g) { return g.name.toLowerCase().indexOf(q) >= 0; }) : all).slice(0, 30); sel = Math.min(sel, Math.max(0, shown.length - 1));
      list.innerHTML = ""; if (!shown.length) { var n = document.createElement("div"); n.style.cssText = "padding:16px;color:#8a93bd"; n.textContent = games ? "Sin resultados" : "Cargando…"; list.appendChild(n); return; }
      shown.forEach(function (g, i) {
        var r = document.createElement("div"); r.textContent = g.name; r.style.cssText = "padding:11px 18px;cursor:pointer;background:" + (i === sel ? "#1f2a55" : "none");
        r.onmouseenter = function () { sel = i; draw(); }; r.onclick = function () { go(g); }; list.appendChild(r);
      });
    }
    function onKey(e) {
      if (e.key === "Escape") { e.preventDefault(); close(); }
      else if (e.key === "ArrowDown") { e.preventDefault(); sel = Math.min(sel + 1, shown.length - 1); draw(); }
      else if (e.key === "ArrowUp") { e.preventDefault(); sel = Math.max(sel - 1, 0); draw(); }
      else if (e.key === "Enter" && shown[sel]) { e.preventDefault(); go(shown[sel]); }
    }
    document.addEventListener("keydown", onKey, true); o.addEventListener("click", function (e) { if (e.target === o) close(); });
    inp.addEventListener("input", function () { sel = 0; draw(); });
    draw(); inp.focus();
    if (!games) fetch("/juegos-extra.json", { cache: "no-cache" }).then(function (r) { return r.json(); }).then(function (j) {
      games = (Array.isArray(j) ? j : []).filter(function (g) { return g && g.name && g.playUrl; }).sort(function (a, b) { return a.name.localeCompare(b.name); }); draw();
    }).catch(function () { games = []; draw(); });
  }
  function addSearch() {
    whenBody(function () {
      // Fija arriba a la derecha, clara y grande para que se vea (justo debajo de la barra de arriba).
      fixedBtn("cyb-search-btn", "🔍", "top:34px;right:10px;width:44px;height:44px;border-radius:50%;font-size:20px;padding:0;background:#ffffff;color:#000;border:2px solid #4da3ff;", openSearch);
      document.addEventListener("keydown", function (e) { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); openSearch(); } });
    });
  }

  // Aviso de novedades (una vez por versión, se lee de novedades.json).
  function showNews() {
    fetch("/novedades.json", { cache: "no-cache" }).then(function (r) { return r.ok ? r.json() : null; }).then(function (n) {
      if (!n || !n.id || lsGet("cyb_news") === n.id) return;
      whenBody(function () {
        var b = document.createElement("div");
        b.style.cssText = "position:fixed;top:84px;right:12px;max-width:300px;z-index:2147483646;background:#101a33;color:#e8ecf6;border:1px solid #2f4a8a;font:14px/1.4 system-ui,sans-serif;padding:12px 14px;border-radius:12px;box-shadow:0 6px 24px rgba(0,0,0,.5)";
        var h = document.createElement("b"); h.textContent = "🆕 " + (n.titulo || "Novedades"); b.appendChild(h);
        var ul = document.createElement("ul"); ul.style.cssText = "margin:6px 0 0;padding-left:18px";
        (n.items || []).slice(0, 6).forEach(function (t) { var li = document.createElement("li"); li.textContent = t; ul.appendChild(li); });
        b.appendChild(ul);
        var x = document.createElement("button"); x.textContent = "Entendido";
        x.style.cssText = "margin-top:8px;background:#4da3ff;color:#04101f;border:0;border-radius:8px;padding:5px 10px;font:600 13px system-ui,sans-serif;cursor:pointer";
        x.onclick = function () { b.remove(); lsSet("cyb_news", n.id); };
        b.appendChild(x); document.body.appendChild(b);
      });
    }).catch(function () {});
  }

  // Aviso global que escribe el administrador desde el panel (una vez por aviso y dispositivo).
  function showAviso(s) {
    s.auth.currentUser.getIdToken().then(function (t) { return fetch("/api/b2/aviso", { headers: { Authorization: "Bearer " + t }, credentials: "same-origin" }); })
      .then(function (r) { return r.ok ? r.json() : null; }).then(function (a) {
        if (!a || !a.id || !a.text || lsGet("cyb_aviso") === a.id) return;
        whenBody(function () {
          var warn = a.tipo === "aviso", b = document.createElement("div");
          b.style.cssText = "position:fixed;top:34px;left:50%;transform:translateX(-50%);z-index:2147483646;max-width:min(92vw,520px);display:flex;gap:12px;align-items:flex-start;font:600 14px/1.4 system-ui,sans-serif;padding:11px 14px;border-radius:12px;box-shadow:0 6px 24px rgba(0,0,0,.5);" +
            (warn ? "background:#2a1d05;color:#ffd58a;border:1px solid #7a5a1a" : "background:#101a33;color:#e8ecf6;border:1px solid #2f4a8a");
          var t = document.createElement("span"); t.textContent = (warn ? "⚠ " : "📢 ") + a.text; t.style.flex = "1";
          var x = document.createElement("button"); x.textContent = "✕"; x.setAttribute("aria-label", "Cerrar");
          x.style.cssText = "background:none;border:0;color:inherit;font-size:16px;cursor:pointer;padding:0 2px";
          x.onclick = function () { b.remove(); lsSet("cyb_aviso", a.id); };
          b.appendChild(t); b.appendChild(x); document.body.appendChild(b);
        });
      }).catch(function () {});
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
      try { localStorage.setItem("cyb_name", (user.email || "").split("@")[0]); } catch (e) {}
      addLogoutButton(s);
      addSearch();
      showNews();
      showAviso(s);
      CyberAuth.logVisit(s.auth, s.db, user);
    } catch (e) {
      toLogin();
    }
  })();
})();
