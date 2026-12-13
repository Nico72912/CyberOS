// Favoritos en Steam (se inyecta dentro de steam2.html desde t9os.html). Se guardan en este navegador.
(function () {
  if (window.__cybFavs) return; window.__cybFavs = true;
  var KEY = "cyb_favs";
  var load = function () { try { return JSON.parse(localStorage.getItem(KEY) || "[]"); } catch (e) { return []; } };
  var save = function (a) { try { localStorage.setItem(KEY, JSON.stringify(a)); } catch (e) {} };
  var k = function (n) { return String(n).toLowerCase(); };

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
  renderFavs(); decorate();
})();
