// Editor y trucos para Cookie Clicker (herramienta propia de CyberOS, escrita para esta página).
// Control + Ñ abre o cierra el panel de la izquierda; el botón ✕ lo cierra y el juego sigue como siempre.
(function () {
  if (window.__cyCookieEditor) return; window.__cyCookieEditor = true;
  var panel, body, tab = "gen", toastT;
  var G = function () { return window.Game && Game.ready ? Game : null; };

  var css = document.createElement("style");
  css.textContent =
    "#cyed{position:fixed;left:0;top:0;bottom:0;width:min(380px,94vw);z-index:2147483000;background:#150f24;color:#eee8ff;font:14px/1.35 system-ui,sans-serif;display:none;flex-direction:column;box-shadow:6px 0 30px rgba(0,0,0,.6);border-right:1px solid #3a2b66}" +
    "#cyed.on{display:flex}#cyed *{box-sizing:border-box}" +
    "#cyed header{display:flex;align-items:center;gap:8px;padding:10px 12px;background:#20163a;border-bottom:1px solid #3a2b66}" +
    "#cyed header b{flex:1;font-size:15px}#cyed header button{width:36px;height:34px;font-size:18px}" +
    "#cyed nav{display:flex;flex-wrap:wrap;gap:4px;padding:8px;border-bottom:1px solid #3a2b66}" +
    "#cyed nav button{padding:6px 10px}#cyed nav button.on{background:#8b5cf6;border-color:#8b5cf6;color:#fff}" +
    "#cyed .bd{flex:1;overflow:auto;padding:12px;-webkit-overflow-scrolling:touch}" +
    "#cyed button{font:inherit;cursor:pointer;background:#2a1f4a;color:#eee8ff;border:1px solid #4a3a80;border-radius:8px;padding:7px 11px}" +
    "#cyed button:hover{border-color:#a78bfa}#cyed button:focus-visible,#cyed input:focus-visible,#cyed select:focus-visible,#cyed textarea:focus-visible{outline:2px solid #22d3ee;outline-offset:2px}" +
    "#cyed .pri{background:#8b5cf6;border-color:#8b5cf6;color:#fff;font-weight:600}#cyed .bad{color:#ff8a8a}" +
    "#cyed input,#cyed select,#cyed textarea{font:inherit;background:#0e0a1a;color:#eee8ff;border:1px solid #4a3a80;border-radius:8px;padding:7px 9px;width:100%}" +
    "#cyed label{display:block;color:#a99cd6;font-size:12px;margin:10px 0 3px}" +
    "#cyed .row{display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin:6px 0}" +
    "#cyed .row>input,#cyed .row>select{flex:1;min-width:90px;width:auto}" +
    "#cyed p{margin:6px 0;padding:0 2px;text-indent:0;text-align:left}#cyed h4{margin:14px 0 4px;font-size:13px;color:#c4b5fd}" +
    "#cyed .b{display:flex;align-items:center;gap:6px;padding:5px 0;border-top:1px solid #2d2250}" +
    "#cyed .b span{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}#cyed .b small{color:#a99cd6}" +
    "#cyed .b button{padding:4px 8px}" +
    "#cyed .ok{color:#3ddc97}#cyed .note{color:#a99cd6;font-size:12px}" +
    "#cyed-toast{position:fixed;left:50%;bottom:24px;transform:translateX(-50%);z-index:2147483001;background:#20163a;color:#eee8ff;border:1px solid #8b5cf6;border-radius:10px;padding:8px 14px;font:14px system-ui,sans-serif;display:none}" +
    "#cyed-open{position:fixed;left:6px;bottom:6px;z-index:2147482999;width:40px;height:40px;border-radius:50%;border:1px solid #8b5cf6;background:#20163a;color:#fff;font-size:18px;cursor:pointer;opacity:.55}#cyed-open:hover{opacity:1}" +
    "@media (prefers-reduced-motion:no-preference){#cyed.on{animation:cyedin .18s ease-out}}@keyframes cyedin{from{transform:translateX(-24px);opacity:0}}";
  document.head.appendChild(css);

  function h(tag, attrs, kids) {
    var e = document.createElement(tag);
    for (var k in (attrs || {})) { if (k === "text") e.textContent = attrs[k]; else if (k === "on") for (var ev in attrs.on) e.addEventListener(ev, attrs.on[ev]); else e.setAttribute(k, attrs[k]); }
    (kids || []).forEach(function (c) { if (c) e.appendChild(typeof c === "string" ? document.createTextNode(c) : c); });
    return e;
  }
  function toast(m) {
    var t = document.getElementById("cyed-toast");
    if (!t) { t = h("div", { id: "cyed-toast" }); document.body.appendChild(t); }
    t.textContent = m; t.style.display = "block"; clearTimeout(toastT); toastT = setTimeout(function () { t.style.display = "none"; }, 2200);
  }
  function safe(fn, msg) { return function () { try { var g = G(); if (!g) return toast("El juego aún no ha cargado."); fn(g); if (msg) toast(msg); } catch (e) { toast("No se pudo: " + (e && e.message || e)); } }; }
  function refresh(g) { try { g.recalculateGains = 1; g.upgradesToRebuild = 1; if (g.RebuildUpgrades) g.RebuildUpgrades(); if (g.BuildStore) g.BuildStore(); if (g.UpdateMenu) g.UpdateMenu(); } catch (e) {} }
  function num(v) { v = String(v).trim().toLowerCase().replace(/,/g, "."); var m = v.match(/^(-?[\d.]+)\s*(e\d+)?$/); if (!m) return NaN; return Number(m[1] + (m[2] || "")); }
  var UNITS = [[1e33, "dc"], [1e30, "no"], [1e27, "oc"], [1e24, "sp"], [1e21, "sx"], [1e18, "qi"], [1e15, "qa"], [1e12, "t"], [1e9, "b"], [1e6, "m"], [1e3, "k"]];
  function fmt(n) { for (var i = 0; i < UNITS.length; i++) if (Math.abs(n) >= UNITS[i][0]) return (n / UNITS[i][0]).toFixed(2) + UNITS[i][1]; return String(Math.floor(n)); }
  function field(label, get, set, hint) {
    var inp = h("input", { type: "text", inputmode: "decimal", value: String(get()) });
    var ok = h("button", { class: "pri", text: "Poner", on: { click: safe(function (g) { var v = num(inp.value); if (isNaN(v)) throw new Error("número no válido"); set(g, v); refresh(g); inp.value = String(get()); }, "Hecho") } });
    return h("div", {}, [h("label", { text: label + (hint ? " (" + hint + ")" : "") }), h("div", { class: "row" }, [inp, ok])]);
  }
  function btn(text, fn, cls, msg) { return h("button", { text: text, class: cls || "", on: { click: safe(fn, msg || "Hecho") } }); }

  var TABS = { gen: "General", bld: "Edificios", upg: "Mejoras", ach: "Logros", hack: "Trucos", sav: "Partida" };

  function viewGen() {
    var g = G(), d = h("div"); if (!g) return h("p", { text: "Cargando el juego…" });
    d.appendChild(h("p", { class: "note", text: "Cookies en el banco: " + fmt(g.cookies) + ", por segundo: " + fmt(g.cookiesPs) }));
    d.appendChild(field("Cookies en el banco", function () { return Math.floor(g.cookies); }, function (g, v) { g.cookies = v; }, "admite 1e12, 5m, 3b…"));
    d.appendChild(h("div", { class: "row" }, [
      btn("+1 millón", function (g) { g.Earn(1e6); }), btn("+1 billón", function (g) { g.Earn(1e12); }), btn("+1 quintillón", function (g) { g.Earn(1e18); })]));
    d.appendChild(field("Cookies horneadas en total", function () { return Math.floor(g.cookiesEarned); }, function (g, v) { g.cookiesEarned = v; }));
    d.appendChild(field("Nivel de prestigio", function () { return g.prestige; }, function (g, v) { g.prestige = Math.floor(v); }));
    d.appendChild(field("Chips celestiales", function () { return Math.floor(g.heavenlyChips); }, function (g, v) { g.heavenlyChips = Math.floor(v); }));
    d.appendChild(field("Terrones de azúcar", function () { return g.lumps; }, function (g, v) { g.lumps = Math.floor(v); if (g.lumpsTotal < g.lumps) g.lumpsTotal = g.lumps; }));
    d.appendChild(field("Santa (nivel 0–14)", function () { return g.santaLevel; }, function (g, v) { g.santaLevel = Math.max(0, Math.min(14, Math.floor(v))); }));
    d.appendChild(field("Dragón (nivel 0–27)", function () { return g.dragonLevel; }, function (g, v) { g.dragonLevel = Math.max(0, Math.min(27, Math.floor(v))); }));
    d.appendChild(field("Clics en la galleta", function () { return g.cookieClicks; }, function (g, v) { g.cookieClicks = Math.floor(v); }));
    var nm = h("input", { type: "text", value: g.bakeryName || "", maxlength: "28" });
    d.appendChild(h("label", { text: "Nombre de la pastelería" }));
    d.appendChild(h("div", { class: "row" }, [nm, btn("Poner", function (g) { g.bakeryName = nm.value.slice(0, 28); g.bakeryNameRefresh && g.bakeryNameRefresh(); }, "pri")]));
    return d;
  }

  function viewBld() {
    var g = G(), d = h("div"); if (!g) return d;
    g.ObjectsById.forEach(function (o) {
      var s = h("small", { text: " (" + o.amount + ")" });
      function add(n) { return btn((n > 0 ? "+" : "") + n, function (g) { if (n > 0) o.buyFree(n); else { o.amount = Math.max(0, o.amount + n); o.bought = Math.max(0, o.bought + n); } refresh(g); s.textContent = " (" + o.amount + ")"; }, "", " "); }
      d.appendChild(h("div", { class: "b" }, [h("span", { text: o.dname || o.name }, [s]), add(-10), add(-1), add(1), add(10), add(100)]));
    });
    d.appendChild(h("div", { class: "row" }, [btn("Todos a 100", function (g) { g.ObjectsById.forEach(function (o) { if (o.amount < 100) o.buyFree(100 - o.amount); }); refresh(g); }, "pri", "Todos los edificios a 100"),
      btn("Todos a 500", function (g) { g.ObjectsById.forEach(function (o) { if (o.amount < 500) o.buyFree(500 - o.amount); }); refresh(g); }, "", "Todos los edificios a 500")]));
    return d;
  }

  function listItems(kind) {
    var g = G(), d = h("div"); if (!g) return d;
    var isU = kind === "upg", all = isU ? g.UpgradesById : g.AchievementsById, list = [];
    for (var k in all) list.push(all[k]);
    var q = h("input", { type: "search", placeholder: "Buscar…" }), box = h("div"), count = h("p", { class: "note" });
    function have(x) { return isU ? x.bought : x.won; }
    function draw() {
      var t = q.value.toLowerCase(), n = 0, shown = 0; box.innerHTML = "";
      list.forEach(function (x) {
        if (have(x)) n++;
        if (t && (x.name || "").toLowerCase().indexOf(t) < 0) return;
        if (shown++ > 80) return;
        var on = !!have(x);
        box.appendChild(h("div", { class: "b" }, [h("span", { text: x.name }), h("button", { text: on ? "Quitar" : "Dar", class: on ? "bad" : "pri", on: { click: safe(function (g) {
          if (isU) { if (on) x.lose(); else { x.unlock(); x.earn(); } } else { if (on) g.RemoveAchiev(x.name); else g.Win(x.name); }
          refresh(g); draw(); }, " ") } })]));
      });
      count.textContent = (isU ? "Mejoras" : "Logros") + " conseguidos: " + n + " de " + list.length + (shown > 80 ? ". Se muestran 80; usa el buscador." : "");
    }
    q.addEventListener("input", draw);
    d.appendChild(h("div", { class: "row" }, [
      btn(isU ? "Dar todas" : "Dar todos", function (g) { list.forEach(function (x) { if (isU) { if (!x.bought && x.pool !== "debug") { x.unlock(); x.earn(); } } else if (!x.won) g.Win(x.name); }); refresh(g); draw(); }, "pri", "Hecho"),
      btn(isU ? "Quitar todas" : "Quitar todos", function (g) { if (!confirm("¿Seguro?")) return; list.forEach(function (x) { if (isU) { if (x.bought) x.lose(); } else if (x.won) g.RemoveAchiev(x.name); }); refresh(g); draw(); }, "bad", "Hecho")]));
    d.appendChild(q); d.appendChild(count); d.appendChild(box); draw();
    return d;
  }

  function viewHack() {
    var d = h("div");
    d.appendChild(h("h4", { text: "Galletas doradas y bonus" }));
    d.appendChild(h("div", { class: "row" }, [
      btn("Galleta dorada", function () { new Game.shimmer("golden"); }),
      btn("Galleta dorada (buena)", function () { new Game.shimmer("golden", { noWrath: true }); }),
      btn("Reno", function () { new Game.shimmer("reindeer"); })]));
    d.appendChild(h("div", { class: "row" }, [
      btn("Frenesí ×7", function (g) { g.gainBuff("frenzy", 77, 7); }),
      btn("Clic frenético ×777", function (g) { g.gainBuff("click frenzy", 13, 777); }),
      btn("Vuelo del dragón", function (g) { g.gainBuff("dragonflight", 10, 1111); }),
      btn("Quitar bonus", function (g) { g.killBuffs(); })]));
    d.appendChild(h("h4", { text: "Clics" }));
    d.appendChild(h("div", { class: "row" }, [btn("1000 clics", function (g) { for (var i = 0; i < 1000; i++) g.ClickCookie(0, 0); }), btn("100.000 clics", function (g) { for (var i = 0; i < 100000; i++) g.ClickCookie(0, 0); })]));
    d.appendChild(h("h4", { text: "Tiempo" }));
    d.appendChild(h("div", { class: "row" }, [btn("Ganar 1 hora de cookies", function (g) { g.Earn(g.cookiesPs * 3600); }), btn("Ganar 1 día", function (g) { g.Earn(g.cookiesPs * 86400); })]));
    d.appendChild(h("h4", { text: "Abuelas y varios" }));
    d.appendChild(h("div", { class: "row" }, [btn("Quitar gusanos", function (g) { g.wrinklers.forEach(function (w) { if (w.phase > 0) { w.hp = 0; w.phase = 0; } }); }),
      btn("Maná al máximo", function (g) { var m = g.Objects["Wizard tower"].minigame; if (m) m.magic = m.magicM; }),
      btn("Rellenar huerto", function (g) { var m = g.Objects["Farm"].minigame; if (m) { m.plot.forEach(function (r) { r.forEach(function (c) { if (c[0] === 0) { c[0] = 1; c[1] = 1; } }); }); } })]));
    d.appendChild(h("p", { class: "note", text: "Si un botón no hace nada, es que esa parte del juego aún no está desbloqueada en tu partida." }));
    return d;
  }

  function viewSav() {
    var g = G(), d = h("div"); if (!g) return d;
    var ta = h("textarea", { rows: "6", placeholder: "Aquí sale tu partida. Para importar, pega un código y pulsa «Cargar»." });
    d.appendChild(h("p", { class: "note", text: "Es el mismo código que el del propio juego (Ajustes → Exportar partida)." }));
    d.appendChild(ta);
    d.appendChild(h("div", { class: "row" }, [
      btn("Mostrar mi partida", function (g) { ta.value = g.WriteSave(1); }),
      btn("Copiar", function () { ta.select(); try { document.execCommand("copy"); } catch (e) {} if (navigator.clipboard) navigator.clipboard.writeText(ta.value).catch(function () {}); }, "", "Copiado"),
      btn("Cargar", function (g) { if (!ta.value.trim()) throw new Error("pega un código primero"); if (!confirm("Esto sustituye tu partida actual. ¿Seguir?")) return; g.LoadSave(ta.value.trim()); g.WriteSave(); }, "pri", "Partida cargada")]));
    d.appendChild(h("div", { class: "row" }, [btn("Guardar ahora", function (g) { g.WriteSave(); }, "", "Guardado"), btn("Descargar archivo", function (g) {
      var a = document.createElement("a"); a.href = "data:text/plain;charset=utf-8," + encodeURIComponent(g.WriteSave(1)); a.download = "CookieClickerSave.txt"; document.body.appendChild(a); a.click(); a.remove(); }, "", "Descargado")]));
    d.appendChild(h("p", { class: "note", text: "Tu partida también se guarda en tu cuenta de CyberOS automáticamente." }));
    return d;
  }

  function draw() {
    body.innerHTML = "";
    var v = { gen: viewGen, bld: viewBld, upg: function () { return listItems("upg"); }, ach: function () { return listItems("ach"); }, hack: viewHack, sav: viewSav }[tab]();
    body.appendChild(v);
    Array.prototype.forEach.call(panel.querySelectorAll("nav button"), function (b) { b.className = b.getAttribute("data-t") === tab ? "on" : ""; });
  }
  function build() {
    var close = h("button", { id: "cyed-x", text: "✕", "aria-label": "Cerrar el editor", title: "Cerrar y seguir jugando", on: { click: toggle } });
    var nav = h("nav");
    Object.keys(TABS).forEach(function (k) { nav.appendChild(h("button", { "data-t": k, text: TABS[k], on: { click: function () { tab = k; draw(); } } })); });
    body = h("div", { class: "bd" });
    panel = h("div", { id: "cyed", role: "dialog", "aria-label": "Editor de Cookie Clicker" }, [h("header", {}, [h("b", { text: "🍪 Editor de Cookie Clicker" }), close]), nav, body]);
    document.body.appendChild(panel);
    var op = h("button", { id: "cyed-open", text: "🍪", title: "Abrir el editor (Ctrl + Ñ)", "aria-label": "Abrir el editor", on: { click: toggle } });
    if (window.matchMedia && matchMedia("(hover:none) and (pointer:coarse)").matches) document.body.appendChild(op);   // solo en móvil; en ordenador se usa Ctrl + Ñ
  }
  function toggle() {
    if (!panel) build();
    var on = !panel.classList.contains("on");
    panel.classList.toggle("on", on);
    if (on) draw();
  }
  window.addEventListener("keydown", function (e) {
    var ñ = e.key === "ñ" || e.key === "Ñ" || e.code === "Semicolon";   // en teclado español la Ñ ocupa la posición "Semicolon"
    if (e.ctrlKey && !e.altKey && !e.metaKey && ñ) { e.preventDefault(); e.stopPropagation(); toggle(); }
    else if (e.key === "Escape" && panel && panel.classList.contains("on") && document.activeElement && panel.contains(document.activeElement)) toggle();
  }, true);
  if (document.body) build(); else document.addEventListener("DOMContentLoaded", build);
})();
