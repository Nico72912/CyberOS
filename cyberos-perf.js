/* Modo rendimiento de CyberOS: menos procesos en segundo plano, mismo aspecto.
   Se activa desde Ajustes. Guarda la elección en este navegador. */
(function () {
  var KEY = "cyberos_perf";
  function read() { try { return localStorage.getItem(KEY) === "1"; } catch (e) { return false; } }
  var P = window.CyPerf = {
    on: read(),
    set: function (v) { P.on = !!v; try { localStorage.setItem(KEY, v ? "1" : "0"); } catch (e) {} },
    // Como setInterval: en modo rendimiento va más lento (slow) y se detiene con la pestaña oculta.
    every: function (fn, fast, slow) {
      var ms = P.on ? (slow || fast) : fast;
      return setInterval(function () { if (P.on && document.hidden) return; fn(); }, ms);
    }
  };
})();
