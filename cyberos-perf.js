/* Modo rendimiento y Modo patata de CyberOS.
   Rendimiento: menos procesos en segundo plano, mismo aspecto.
   Patata: todo al mínimo (sin efectos ni animaciones, juegos a resolución 1x, procesos muy espaciados).
   Se activan desde Ajustes. Guardan la elección en este navegador. */
(function () {
  var KEY = "cyberos_perf", PKEY = "cyberos_potato";
  function rd(k) { try { return localStorage.getItem(k) === "1"; } catch (e) { return false; } }
  var perf = rd(KEY), pot = rd(PKEY);
  var P = window.CyPerf = {
    potato: pot,
    on: perf || pot,
    set: function (v) { perf = !!v; P.on = perf || P.potato; try { localStorage.setItem(KEY, v ? "1" : "0"); } catch (e) {} },
    setPotato: function (v) { pot = !!v; P.potato = pot; P.on = perf || pot; try { localStorage.setItem(PKEY, v ? "1" : "0"); } catch (e) {} },
    // Como setInterval: en modo rendimiento va más lento (slow) y se detiene con la pestaña oculta.
    // En modo patata va el doble de lento todavía.
    every: function (fn, fast, slow) {
      var ms = P.on ? (slow || fast) : fast;
      if (P.potato) ms = ms * 2;
      return setInterval(function () { if (P.on && document.hidden) return; fn(); }, ms);
    }
  };
  if (pot) {
    // Sin efectos que cuestan GPU/CPU: desenfoques, filtros, sombras, animaciones y transiciones.
    try {
      var s = document.createElement("style");
      s.id = "cy-potato";
      s.textContent = "*,*::before,*::after{animation:none!important;transition:none!important;backdrop-filter:none!important;-webkit-backdrop-filter:none!important;filter:none!important;box-shadow:none!important;text-shadow:none!important;scroll-behavior:auto!important;will-change:auto!important}";
      (document.head || document.documentElement).appendChild(s);
    } catch (e) {}
    // Resolución 1x: en pantallas con escala (125%, 150%...) el navegador dibuja mucho menos.
    try { Object.defineProperty(window, "devicePixelRatio", { get: function () { return 1; }, configurable: true }); } catch (e) {}
  }
  // Casilla "Modo patata" en Ajustes, justo debajo de la de Modo rendimiento.
  function ui() {
    var a = document.getElementById("cyPerfToggle");
    if (!a || document.getElementById("cyPotatoToggle")) return;
    var row = a.parentNode && a.parentNode.parentNode;
    if (!row || !row.parentNode) return;
    var d = document.createElement("div");
    d.style.cssText = "display:flex; flex-direction:column; align-items:center; gap:8px; padding:10px;";
    d.innerHTML = '<label style="display:flex; align-items:center; gap:10px; color:white; font-family:sans-serif; font-size:14px; cursor:pointer;"><input type="checkbox" id="cyPotatoToggle" style="width:18px; height:18px; cursor:pointer;"> Modo patata 🥔</label><span style="color:rgba(255,255,255,0.4); font-size:12px; font-family:sans-serif; text-align:center; max-width:320px;">Lo baja todo al mínimo: sin efectos ni animaciones, juegos a resolución 1x y procesos muy espaciados. Incluye el Modo rendimiento. La página se recarga al cambiarlo.</span>';
    row.parentNode.insertBefore(d, row.nextSibling);
    var c = document.getElementById("cyPotatoToggle");
    c.checked = P.potato;
    c.onchange = function () { P.setPotato(c.checked); try { top.location.reload(); } catch (e) { location.reload(); } };
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", ui); else ui();
})();
