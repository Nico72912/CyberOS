// Service worker de PvZ2: reintenta con réplicas de jsDelivr cuando una descarga falla (403/5xx/red)
// y limita las descargas simultáneas. Solo actúa en la página del juego.
var MIRRORS = ["cdn.jsdelivr.net", "fastly.jsdelivr.net", "gcore.jsdelivr.net", "testingcf.jsdelivr.net", "cdn.jsdelivr.net", "fastly.jsdelivr.net"];
var active = 0, waiting = [], MAXC = 8;
function slot() { return new Promise(function (go) { if (active < MAXC) { active++; go(); } else waiting.push(go); }); }
function release() { var n = waiting.shift(); if (n) n(); else active--; }
function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
self.addEventListener("install", function () { self.skipWaiting(); });
self.addEventListener("activate", function (e) { e.waitUntil(self.clients.claim()); });
self.addEventListener("fetch", function (e) {
  var u = new URL(e.request.url);
  if (u.hostname !== "cdn.jsdelivr.net" || u.pathname.indexOf("/gh/") !== 0 || e.request.method !== "GET") return;
  e.respondWith(handle(e.request, u));
});
async function handle(req, u) {
  await slot();
  try {
    var last = null;
    for (var i = 0; i < MIRRORS.length; i++) {
      var url = u.href.replace("cdn.jsdelivr.net", MIRRORS[i]);
      try {
        var r = await fetch(new Request(url, { headers: req.headers, mode: "cors", credentials: "omit", cache: req.cache === "only-if-cached" ? "default" : req.cache }));
        if (r.ok || (r.status !== 403 && r.status !== 429 && r.status < 500)) return r;
        last = r;
      } catch (err) { last = null; }
      await sleep(250 * (i + 1));
    }
    return last || Response.error();
  } finally { release(); }
}
