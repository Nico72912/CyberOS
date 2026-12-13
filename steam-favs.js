// Favoritos en Steam (se inyecta dentro de steam2.html desde t9os.html). Se guardan en este navegador.
(function () {
  if (window.__cybFavs) return; window.__cybFavs = true;
  var KEY = "mis_favoritos", RKEY = "mis_recientes";   // sin prefijo "cyb": cyberos-sync.js los guarda en la nube con la cuenta
  var load = function () { try { return JSON.parse(localStorage.getItem(KEY) || "[]"); } catch (e) { return []; } };
  var save = function (a) { try { localStorage.setItem(KEY, JSON.stringify(a)); } catch (e) {} };
  var k = function (n) { return String(n).toLowerCase(); };

  var loadR = function () { try { return JSON.parse(localStorage.getItem(RKEY) || "[]"); } catch (e) { return []; } };
  function section(id, title, names, gridId, cntId, before) {
    var host = document.getElementById("t9-content"), grid = document.getElementById("t9Grid");
    if (!host || !grid) return;
    var box = document.getElementById(id);
    if (!names.length) { if (box) box.style.display = "none"; return; }
    if (!box) {
      box = document.createElement("div"); box.id = id;
      box.innerHTML = '<div style="display:flex;align-items:center;gap:8px;padding:10px 20px 2px;font-weight:700;color:#c7d5e0;font-size:15px">' + title + ' <span class="section-count" id="' + cntId + '">0</span></div><div class="game-grid" id="' + gridId + '"></div>';
      host.insertBefore(box, (before && document.getElementById(before)) || document.getElementById("newGamesBox") || grid);
    }
    box.style.display = "";
    var list = [];
    names.forEach(function (n) { var g = t9Games.filter(function (z) { return k(z.name) === k(n); })[0]; if (g) list.push(g); });
    renderSection("t9", list, gridId, cntId);
    document.querySelectorAll("#" + gridId + " img[data-src]").forEach(function (i) { if (!i.getAttribute("src")) { i.src = i.getAttribute("data-src"); i.classList.add("loaded"); } });
  }
  function renderRecents() { try { section("recBox", "▶ Seguir jugando", loadR().slice(0, 6), "recGrid", "recCount", "favBox"); } catch (e) {} }
  function record(name) {
    if (!name) return;
    var a = loadR().filter(function (n) { return k(n) !== k(name); }); a.unshift(name);
    try { localStorage.setItem(RKEY, JSON.stringify(a.slice(0, 12))); } catch (e) {}
    setTimeout(renderRecents, 300);
  }
  try {   // cada vez que se abre un juego desde Steam se anota
    if (typeof playGame === "function") { var _pg = playGame; window.playGame = playGame = function (z) { try { record(z && z.name); } catch (e) {} return _pg.apply(this, arguments); }; }
  } catch (e) {}

  // Pedir un juego: se guarda como un reporte especial (💡) que el administrador ve en su panel.
  function askGame() {
    var name = (prompt("¿Qué juego quieres que añadamos? (nombre)") || "").trim().slice(0, 70);
    if (!name) return;
    var A = window.top && window.top.CyberAuth; if (!A) return alert("No se pudo enviar ahora.");
    A.ready().then(function (S) {
      var u = S.auth.currentUser; if (!u) throw 0;
      var slug = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "juego";
      return S.db.collection("reports").doc(u.uid + "_req_" + slug).set({ uid: u.uid, username: (u.email || "").split("@")[0], game: "💡 " + name, ts: window.top.firebase.firestore.FieldValue.serverTimestamp() });
    }).then(function () { alert("¡Gracias! El administrador verá tu petición."); }).catch(function () { alert("Ya habías pedido ese juego, o no se pudo enviar."); });
  }
  function askButton() {
    if (document.getElementById("cyb-ask")) return;
    var b = document.createElement("button"); b.id = "cyb-ask"; b.type = "button"; b.textContent = "💡 Pedir un juego";
    b.style.cssText = "position:fixed;left:12px;bottom:12px;z-index:50;border:0;border-radius:99px;padding:8px 14px;background:#2a475e;color:#c7d5e0;font:600 13px system-ui,sans-serif;cursor:pointer;box-shadow:0 4px 14px rgba(0,0,0,.4)";
    b.onclick = askGame; document.body.appendChild(b);
  }

  function renderFavs() {
    try {
      var host = document.getElementById("t9-content"), grid = document.getElementById("t9Grid");
      if (!host || !grid) return;
      var favs = load().map(k), box = document.getElementById("favBox");
      if (!favs.length) { if (box) box.style.display = "none"; return; }
      if (!box) {
        box = document.createElement("div"); box.id = "favBox";
        box.innerHTML = '<div style="display:flex;align-items:center;gap:8px;padding:10px 20px 2px;font-weight:700;color:#c7d5e0;font-size:15px">⭐ Mis favoritos <span class="section-count" id="favCount">0</span></div><div class="game-grid" id="favGrid"></div>';
        var first = document.getElementById("newGamesBox") || grid;
        host.insertBefore(box, first);
      }
      box.style.display = "";
      var list = [];
      favs.forEach(function (n) { var g = t9Games.filter(function (z) { return k(z.name) === n; })[0]; if (g) list.push(g); });
      renderSection("t9", list, "favGrid", "favCount");
      document.querySelectorAll("#favGrid img[data-src]").forEach(function (i) { if (!i.getAttribute("src")) { i.src = i.getAttribute("data-src"); i.classList.add("loaded"); } });
    } catch (e) {}
  }

  function decorate() {
    var favs = load().map(k);
    document.querySelectorAll(".game-card").forEach(function (c) {
      var n = c.querySelector(".card-name"); if (!n) return;
      var name = n.textContent.trim(), on = favs.indexOf(k(name)) >= 0, b = c.querySelector(".cyb-star");
      if (!b) {
        b = document.createElement("button"); b.type = "button"; b.className = "cyb-star"; b.setAttribute("aria-label", "Favorito");
        b.style.cssText = "position:absolute;top:6px;right:6px;z-index:5;width:30px;height:30px;border:0;border-radius:50%;background:rgba(0,0,0,.6);font-size:16px;line-height:30px;padding:0;cursor:pointer";
        b.addEventListener("click", function (e) {
          e.stopPropagation(); e.preventDefault();
          var a = load(), i = a.map(k).indexOf(k(name));
          if (i >= 0) a.splice(i, 1); else a.push(name);
          save(a); renderFavs(); decorate();
        }, true);
        if (getComputedStyle(c).position === "static") c.style.position = "relative";
        c.appendChild(b);
      }
      b.textContent = on ? "⭐" : "☆"; b.style.color = on ? "#ffd34d" : "#fff";
    });
  }

  var tm;
  new MutationObserver(function () { clearTimeout(tm); tm = setTimeout(decorate, 400); }).observe(document.body, { childList: true, subtree: true });
  askButton(); renderFavs(); renderRecents(); decorate();
})();
