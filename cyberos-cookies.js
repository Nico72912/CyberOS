// Aviso de cookies de CyberOS. Guarda la elección en localStorage (clave cyb_cookies: "all" | "necessary").
// "Rechazar" deja solo lo imprescindible (la cookie de sesión cyb_s del login). Otros scripts pueden
// comprobar window.cyberosCookies.allowed() antes de cargar nada opcional.
(function () {
  "use strict";
  var KEY = "cyb_cookies";
  if (window.top !== window.self) return; // no mostrar el aviso dentro de los iframes de los juegos

  function read() { try { return localStorage.getItem(KEY); } catch (e) { return null; } }
  function write(v) { try { localStorage.setItem(KEY, v); } catch (e) {} }

  window.cyberosCookies = {
    choice: read,
    allowed: function () { return read() === "all"; },
    reset: function () { try { localStorage.removeItem(KEY); } catch (e) {} show(); }
  };

  if (read()) return;
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", show); else show();

  function show() {
    if (document.getElementById("cyb-cookie-banner")) return;
    var box = document.createElement("div");
    box.id = "cyb-cookie-banner";
    box.setAttribute("role", "dialog");
    box.setAttribute("aria-label", "Aviso de cookies");
    box.style.cssText = "position:fixed;left:12px;right:12px;bottom:12px;z-index:2147483647;max-width:560px;margin:0 auto;" +
      "background:#0d1130;color:#dfe3ff;border:1px solid #2a3070;border-radius:14px;padding:16px 18px;" +
      "font:14px/1.45 system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;box-shadow:0 18px 50px rgba(0,0,0,.55)";
    box.innerHTML =
      '<p style="margin:0 0 12px">CyberOS usa una cookie necesaria para mantener tu sesión y guarda tus ajustes en este navegador. ' +
      'Si aceptas, también puede guardar preferencias opcionales. Más info en la ' +
      '<a href="/privacy.html" style="color:#a99fff">política de privacidad</a>.</p>' +
      '<div style="display:flex;gap:8px;justify-content:flex-end;flex-wrap:wrap">' +
      '<button type="button" data-c="necessary" style="cursor:pointer;border:1px solid #3a4190;background:transparent;color:#dfe3ff;border-radius:9px;padding:8px 14px;font:inherit">Rechazar</button>' +
      '<button type="button" data-c="all" style="cursor:pointer;border:0;background:#7c5cff;color:#fff;border-radius:9px;padding:8px 16px;font:inherit;font-weight:600">Aceptar</button></div>';
    box.addEventListener("click", function (e) {
      var c = e.target && e.target.getAttribute && e.target.getAttribute("data-c");
      if (!c) return;
      write(c);
      box.remove();
    });
    (document.body || document.documentElement).appendChild(box);
  }
})();
