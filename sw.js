// Service worker mínimo: permite instalar CyberOS como app. No guarda nada en caché (todo va a la red).
self.addEventListener("install", function () { self.skipWaiting(); });
self.addEventListener("activate", function (e) { e.waitUntil(self.clients.claim()); });
self.addEventListener("fetch", function () {});
