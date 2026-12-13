// Service worker de CyberOS. Permite instalar la app y, SOLO EN ORDENADOR, guarda en el equipo los archivos de los juegos
// (versión fija del repo web-port en jsDelivr), para que la segunda vez abran casi al instante. En móvil no guarda nada.
var CACHE = "cyb-games-v1";
// La página avisa si es móvil con ?m=1 al registrar el service worker.
var MOBILE = new URL(self.location.href).searchParams.get("m") !== "0";
var PIN = /^https:\/\/(cdn|fastly)\.jsdelivr\.net\/gh\/Nico72912\/web-port@[0-9a-f]{40}\//;

self.addEventListener("install", function () { self.skipWaiting(); });
self.addEventListener("activate", function (e) { e.waitUntil(self.clients.claim()); });

async function room() {
  try { var s = await navigator.storage.estimate(); return !s.quota || s.usage / s.quota < 0.8; } catch (e) { return true; }
}
async function serve(e, r) {
  try {
    var c = await caches.open(CACHE), hit = await c.match(r.url);
    if (hit) return hit;
    var res = await fetch(r);
    if (res.status === 200 && (res.type === "cors" || res.type === "basic") && (await room())) e.waitUntil(c.put(r.url, res.clone()).catch(function () {}));
    return res;
  } catch (err) { return fetch(r); }
}
self.addEventListener("fetch", function (e) {
  var r = e.request;
  if (MOBILE || r.method !== "GET" || r.headers.has("range") || !PIN.test(r.url)) return;
  e.respondWith(serve(e, r));
});
