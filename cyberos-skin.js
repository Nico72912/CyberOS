// Aplica el tema de color elegido en Ajustes (mi_tema). Se carga pronto para que no parpadee.
(function () {
  var t; try { t = localStorage.getItem("mi_tema"); } catch (e) {}
  if (t && t !== "default") document.documentElement.setAttribute("data-cytheme", t);
  window.CySkin = { set: function (v) { try { localStorage.setItem("mi_tema", v); } catch (e) {} if (v === "default") document.documentElement.removeAttribute("data-cytheme"); else document.documentElement.setAttribute("data-cytheme", v); } };
})();
