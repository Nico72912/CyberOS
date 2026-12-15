// Fondo de pantalla propio: la imagen vive en Backblaze (bucket de usuarios) y solo la ve su dueño.
// La página la descarga con la sesión, la guarda en la caché del navegador y la pone de fondo.
(function () {
  var A = null;
  function lsGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function lsSet(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
  function auth() { try { return window.top.CyberAuth || window.CyberAuth; } catch (e) { return window.CyberAuth; } }
  async function api(method, qs, body, type) {
    var a = auth(); if (!a || !a.ready) throw { c: "login" };
    var S = await a.ready(); if (!S.auth.currentUser) throw { c: "login" };
    var h = { Authorization: "Bearer " + await S.auth.currentUser.getIdToken() }; if (type) h["Content-Type"] = type;
    return fetch("/api/b2/fondo" + (qs || ""), { method: method, headers: h, body: body, credentials: "same-origin" });
  }
  function show(url) {
    document.documentElement.setAttribute("data-cyfondo", "1");
    var b = document.body; b.style.background = "url('" + url + "') center/cover fixed no-repeat";
    b.style.backgroundImage = "url('" + url + "')";
  }
  function hide() {
    document.documentElement.removeAttribute("data-cyfondo");
    // el selector de fondos de Ajustes vuelve a pintar el suyo
  }
  var st = document.createElement("style");
  st.textContent = "html[data-cyfondo] #cy-bg, html[data-cyfondo] #_wp_vid{display:none !important}";
  (document.head || document.documentElement).appendChild(st);

  async function load() {
    if (lsGet("cyb_fondo") !== "1") return;
    try {
      var info = await (await api("GET", "?info=1")).json();
      if (!info.has) { lsSet("cyb_fondo", "0"); return; }
      var c = null, key = "/__fondo/" + info.t, hit = null;
      try { c = await caches.open("cyb-fondo"); hit = await c.match(key); } catch (e) { c = null; }   // sin caché (p. ej. navegación privada): se descarga cada vez
      if (!hit) {
        var r = await api("GET"); if (!r.ok) return;
        if (c) { try { await c.keys().then(function (ks) { return Promise.all(ks.map(function (k) { return c.delete(k); })); }); await c.put(key, r.clone()); } catch (e) {} }
        hit = r;
      }
      show(URL.createObjectURL(await hit.blob()));
    } catch (e) {}
  }
  // Reduce la imagen en el navegador (máx. 1920 px, JPEG) para que quepa en 2 MB.
  async function shrink(file) {
    var bmp = await createImageBitmap(file), s = Math.min(1, 1920 / Math.max(bmp.width, bmp.height));
    var cv = document.createElement("canvas"); cv.width = Math.round(bmp.width * s); cv.height = Math.round(bmp.height * s);
    cv.getContext("2d").drawImage(bmp, 0, 0, cv.width, cv.height);
    for (var q = 0.88; q >= 0.4; q -= 0.12) {
      var blob = await new Promise(function (ok) { cv.toBlob(ok, "image/jpeg", q); });
      if (blob && blob.size <= 1.9 * 1024 * 1024) return blob;
    }
    throw { c: "too-big" };
  }
  window.CyFondo = {
    upload: async function (file) {
      var blob = await shrink(file), r = await api("PUT", "", blob, "image/jpeg");
      var j = await r.json().catch(function () { return {}; }); if (!r.ok) throw { c: j.error || r.status };
      lsSet("cyb_fondo", "1"); await load();
    },
    remove: async function () {
      var r = await api("DELETE"); if (!r.ok) throw { c: r.status };
      lsSet("cyb_fondo", "0"); try { await caches.delete("cyb-fondo"); } catch (e) {} hide(); location.reload();
    },
    off: function () { lsSet("cyb_fondo", "0"); hide(); },
    on: function () { return lsGet("cyb_fondo") === "1"; },
    load: load
  };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", function () { setTimeout(load, 1200); });
  else setTimeout(load, 1200);
})();
