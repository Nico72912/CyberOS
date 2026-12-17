// Puerta de entrada en el servidor (Cloudflare Workers + assets estáticos).
// - Todas las páginas exigen una cookie de sesión firmada (HMAC) salvo las públicas.
// - /api/session  : verifica la sesión de Firebase, comprueba que la cuenta está aprobada y vigente
//                   y entrega la cookie.
// - /api/guest    : cookie de invitado, que solo abre la lista GUEST_PAGES.
// - Si falta el secreto SESSION_SECRET o Firebase no está configurado, NO bloquea (para no dejarte fuera).

import { b2Api, b2Backup, writeLast } from "./b2.js";

const PUBLIC = new Set(["/manifest.webmanifest", "/sitemap.xml", "/llms.txt", "/login.html", "/guest.html", "/panel.html", "/firebase-config.js", "/cyberos-auth.js", "/gate.js", "/privacy.html", "/aviso-legal.html", "/cyberos-cookies.js", "/favicon.png", "/robots.txt"]);
const GUEST_PAGES = new Set(["/guest.html", "/2048.html", "/tetris.html", "/wordle.html", "/pacman.html", "/snakeio.html"]);
const USER_TTL = 12 * 3600;       // segundos que dura la cookie de usuario (como máximo)
const GUEST_TTL = 6 * 3600;
const COOKIE = "cyb_s";

const enc = new TextEncoder();
const b64u = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

async function hmac(secret, data) {
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return b64u(await crypto.subtle.sign("HMAC", key, enc.encode(data)));
}
function safeEq(a, b) {
  if (a.length !== b.length) return false;
  let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}
async function makeCookie(secret, role, ttl) {
  const exp = Math.floor(Date.now() / 1000) + ttl;
  const body = role + "." + exp;
  return body + "." + (await hmac(secret, body));
}
async function readRole(secret, request) {
  const m = (request.headers.get("Cookie") || "").match(new RegExp("(?:^|;\\s*)" + COOKIE + "=([^;]+)"));
  if (!m) return null;
  const [role, exp, sig] = m[1].split(".");
  if (!role || !exp || !sig || !(Number(exp) > Date.now() / 1000)) return null;
  if (!safeEq(sig, await hmac(secret, role + "." + exp))) return null;
  return role;
}
function cookieHeader(value, ttl) {
  return `${COOKIE}=${value}; Path=/; Max-Age=${ttl}; HttpOnly; Secure; SameSite=Lax`;
}
const json = (obj, status = 200, headers = {}) =>
  new Response(JSON.stringify(obj), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store", ...headers } });

// Lee la configuración pública de firebase-config.js (apiKey, projectId, adminUid).
async function firebaseConfig(env, origin) {
  const r = await env.ASSETS.fetch(new Request(origin + "/firebase-config.js"));
  if (!r.ok) return null;
  const t = await r.text();
  const pick = (re) => (t.match(re) || [])[1];
  const apiKey = pick(/apiKey:\s*"([^"]+)"/), projectId = pick(/projectId:\s*"([^"]+)"/), adminUid = pick(/CYBEROS_ADMIN_UID\s*=\s*"([^"]+)"/);
  if (!apiKey || /^PEGA/.test(apiKey) || !projectId || /^PEGA/.test(projectId)) return null;
  return { apiKey, projectId, adminUid };
}

// Misma lógica que CyberAuth.isActive en el navegador. f = campos de Firestore REST.
function isActive(f) {
  const status = f.status && f.status.stringValue;
  if (status !== "approved") return { ok: false };
  if (f.unlimited && f.unlimited.booleanValue === true) return { ok: true, until: null };
  const ms = (v) => (v && v.timestampValue ? Date.parse(v.timestampValue) : null);
  if (f.expiresAt && ms(f.expiresAt)) { const e = ms(f.expiresAt); return { ok: Date.now() < e, until: e }; }
  const days = f.trialDays && Number(f.trialDays.integerValue || f.trialDays.doubleValue || 0);
  const red = f.redeemedAt && ms(f.redeemedAt);
  if (days > 0 && red) { const e = red + days * 864e5; return { ok: Date.now() < e, until: e }; }
  return { ok: true, until: null };
}


// ---- Partidas de The Binding of Isaac en Cloudflare D1 (binding "DB") ----
// GET  /api/isaac            -> lista {files:[{key,h,src}]} de la cuenta
// GET  /api/isaac?key=K      -> {src,b} (b = bytes en base64)
// PUT  /api/isaac?key=K      -> cuerpo JSON {s,b,h,sc,base}; guarda (troceado en filas de ~1 MB).
//      Nunca pisa una partida con más progreso (sc = bytes distintos de cero) con una de menos, salvo que
//      "base" sea la versión que el cliente acababa de bajar. Antes de sustituir se guarda la versión anterior
//      en isaac_hist (últimas 5 por archivo).
// Autenticación: cabecera Authorization: Bearer <idToken de Firebase>.
const ISAAC_CHUNK = 1000000, ISAAC_MAX = 24000000;
const tokenCache = new Map();
let isaacReady = false;
async function isaacUid(request, cfg) {
  const m = (request.headers.get("Authorization") || "").match(/^Bearer (.+)$/);
  if (!m) return null;
  const tok = m[1], hit = tokenCache.get(tok);
  if (hit && hit.exp > Date.now()) return hit.uid;
  const lk = await fetch("https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=" + encodeURIComponent(cfg.apiKey), {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ idToken: tok })
  });
  if (!lk.ok) return null;
  const u = ((await lk.json()).users || [])[0];
  if (!u || !u.localId) return null;
  if (tokenCache.size > 200) tokenCache.clear();
  tokenCache.set(tok, { uid: u.localId, exp: Date.now() + 5 * 60 * 1000 });
  return u.localId;
}
function scoreOf(b64) {                                   // progreso = bytes distintos de cero
  try { const s = atob(b64); let n = 0; for (let i = 0; i < s.length; i++) if (s.charCodeAt(i) !== 0) n++; return n; } catch (e) { return 0; }
}
async function isaacApi(request, env, url) {
  if (!env.DB) return json({ error: "no-d1" }, 503);
  const cfg = await firebaseConfig(env, url.origin);
  if (!cfg) return json({ error: "no-firebase" }, 503);
  const uid = await isaacUid(request, cfg);
  if (!uid) return json({ error: "auth" }, 401);
  if (env.SESSION_SECRET) { const role = await readRole(env.SESSION_SECRET, request); if (role !== "u" && role !== "a") return json({ error: "session" }, 403); }
  if (!isaacReady) {
    await env.DB.prepare("CREATE TABLE IF NOT EXISTS isaac_saves (uid TEXT NOT NULL, key TEXT NOT NULL, idx INTEGER NOT NULL, src TEXT, h TEXT, data TEXT NOT NULL, t INTEGER, PRIMARY KEY (uid, key, idx))").run();
    await env.DB.prepare("CREATE TABLE IF NOT EXISTS isaac_hist (uid TEXT NOT NULL, key TEXT NOT NULL, ver INTEGER NOT NULL, idx INTEGER NOT NULL, src TEXT, h TEXT, data TEXT NOT NULL, t INTEGER, sc INTEGER, PRIMARY KEY (uid, key, ver, idx))").run();
    try { await env.DB.prepare("ALTER TABLE isaac_saves ADD COLUMN sc INTEGER").run(); } catch (e) {}
    isaacReady = true;
  }
  const key = url.searchParams.get("key");
  if (request.method === "GET" && !key) {
    const r = await env.DB.prepare("SELECT key, h, src, sc, t FROM isaac_saves WHERE uid = ? AND idx = 0").bind(uid).all();
    const files = r.results || [];
    for (const f of files) if (f.sc === null || f.sc === undefined) {   // filas antiguas o restauradas: se calcula una vez
      const d = await env.DB.prepare("SELECT data FROM isaac_saves WHERE uid = ? AND key = ? ORDER BY idx").bind(uid, f.key).all();
      f.sc = scoreOf((d.results || []).map((x) => x.data).join(""));
      await env.DB.prepare("UPDATE isaac_saves SET sc = ? WHERE uid = ? AND key = ?").bind(f.sc, uid, f.key).run();
    }
    return json({ files });
  }
  if (!key || key.length > 500) return json({ error: "key" }, 400);
  if (request.method === "GET") {
    const r = await env.DB.prepare("SELECT src, data FROM isaac_saves WHERE uid = ? AND key = ? ORDER BY idx").bind(uid, key).all();
    const rows = r.results || [];
    if (!rows.length) return json({ error: "none" }, 404);
    return json({ src: rows[0].src, b: rows.map((x) => x.data).join("") });
  }
  if (request.method === "PUT") {
    let o; try { o = await request.json(); } catch (e) { return json({ error: "bad-json" }, 400); }
    if (!o || typeof o.b !== "string" || typeof o.h !== "string" || o.b.length > ISAAC_MAX) return json({ error: "bad-body" }, 400);
    const src = typeof o.s === "string" ? o.s.slice(0, 500) : "", t = Date.now();
    const sc = scoreOf(o.b), base = typeof o.base === "string" ? o.base : "";
    const cur = await env.DB.prepare("SELECT h, sc FROM isaac_saves WHERE uid = ? AND key = ? AND idx = 0").bind(uid, key).first();
    if (cur) {
      if (cur.h === o.h) return json({ ok: true, same: true });
      let csc = cur.sc;
      if (csc === null || csc === undefined) {
        const d = await env.DB.prepare("SELECT data FROM isaac_saves WHERE uid = ? AND key = ? ORDER BY idx").bind(uid, key).all();
        csc = scoreOf((d.results || []).map((x) => x.data).join(""));
      }
      // Otra versión distinta y con más progreso que la que este dispositivo conocía: no se pisa.
      if (base !== cur.h && sc < csc) return json({ error: "conflict", h: cur.h, sc: csc }, 409);
    }
    const stm = [];
    if (cur) {
      stm.push(env.DB.prepare("INSERT INTO isaac_hist (uid, key, ver, idx, src, h, data, t, sc) SELECT uid, key, ?, idx, src, h, data, t, sc FROM isaac_saves WHERE uid = ? AND key = ?").bind(t, uid, key));
      stm.push(env.DB.prepare("DELETE FROM isaac_hist WHERE uid = ? AND key = ? AND ver NOT IN (SELECT DISTINCT ver FROM isaac_hist WHERE uid = ? AND key = ? ORDER BY ver DESC LIMIT 5)").bind(uid, key, uid, key));
    }
    stm.push(env.DB.prepare("DELETE FROM isaac_saves WHERE uid = ? AND key = ?").bind(uid, key));
    const n = Math.max(1, Math.ceil(o.b.length / ISAAC_CHUNK));
    for (let i = 0; i < n; i++)
      stm.push(env.DB.prepare("INSERT INTO isaac_saves (uid, key, idx, src, h, data, t, sc) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
        .bind(uid, key, i, src, o.h.slice(0, 64), o.b.slice(i * ISAAC_CHUNK, (i + 1) * ISAAC_CHUNK), t, sc));
    await env.DB.batch(stm);
    return json({ ok: true });
  }
  return json({ error: "method" }, 405);
}

// Cabeceras de seguridad para todo lo que pasa por el Worker. Sin CSP estricta ni X-Frame-Options
// para no romper los juegos ni las incrustaciones.
const SEC_HEADERS = {
  "Strict-Transport-Security": "max-age=31536000; includeSubDomains",
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "SAMEORIGIN",
  "Content-Security-Policy": "frame-ancestors 'self'",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Permissions-Policy": "geolocation=(), payment=(), usb=()"
};

// Añade las cabeceras y mete el aviso de cookies en las páginas HTML.
function decorate(res, env) {
  const out = new Response(res.body, res);
  for (const k in SEC_HEADERS) if (!out.headers.has(k)) out.headers.set(k, SEC_HEADERS[k]);
  const type = out.headers.get("Content-Type") || "";
  if (/^(text\/(html|css|javascript|plain)|application\/javascript)\s*$/i.test(type)) out.headers.set("Content-Type", type.trim() + "; charset=utf-8");
  if (out.status === 200 && type.includes("text/html")) {
    return new HTMLRewriter()
      // Pestañas nuevas ("New Tab"): bajan la partida de la nube antes de arrancar el juego (ver cyberos-tabsync.js).
      .on("head", { element(el) { el.prepend('<script>try{if(top===self&&localStorage.getItem("cyb_tabsync"))document.write(\'<script src="/cyberos-tabsync.js"><\\/script>\')}catch(e){}</script>', { html: true }); } })
      .on("body", { element(el) { el.append('<script src="/cyberos-cookies.js" defer></script><script src="/cyberos-errors.js" defer></script>', { html: true });
        // Analíticas sin cookies de Cloudflare: solo si defines el secreto/variable CF_BEACON_TOKEN.
        if (env && env.CF_BEACON_TOKEN && /^[a-f0-9]{16,64}$/i.test(env.CF_BEACON_TOKEN))
          el.append('<script defer src="https://static.cloudflareinsights.com/beacon.min.js" data-cf-beacon=\'{"token": "' + env.CF_BEACON_TOKEN + '"}\'></script>', { html: true }); } })
      .transform(out);
  }
  return out;
}

async function handle(request, env) {
  const url = new URL(request.url);
  if (url.protocol === "http:") { url.protocol = "https:"; return Response.redirect(url.toString(), 301); }
  if (url.pathname === "/api/logout") return json({ ok: true }, 200, { "Set-Cookie": cookieHeader("", 0) });
  // Dice si esta sesión es la del administrador (para mostrar herramientas solo a él; no da ningún permiso por sí mismo).
  if (url.pathname === "/api/role") return json({ admin: !!env.SESSION_SECRET && (await readRole(env.SESSION_SECRET, request)) === "a" }, 200, { "Cache-Control": "no-store" });
  if (url.pathname === "/api/isaac") return isaacApi(request, env, url);
  if (url.pathname.startsWith("/api/b2/")) return b2Route(request, env, url);
  if (url.pathname.startsWith("/api/recovery/")) return recoveryApi(request, env, url);
  const secret = env.SESSION_SECRET;
  // Sin secreto: modo abierto (no bloquea nada).
  if (!secret) return env.ASSETS.fetch(request);
  const cfg0 = await firebaseConfig(env, url.origin);
  if (!cfg0 && url.pathname !== "/api/guest") return env.ASSETS.fetch(request);
  return route(request, env, url, secret, cfg0);
}

// ---- Backblaze B2: copia en la nube de cada persona y pruebas del administrador (ver cf/b2.js) ----
async function b2Route(request, env, url) {
  const cfg = await firebaseConfig(env, url.origin);
  if (!cfg) return json({ error: "no-firebase" }, 503);
  const uid = await isaacUid(request, cfg);
  if (!uid) return json({ error: "auth" }, 401);
  if (env.SESSION_SECRET) { const role = await readRole(env.SESSION_SECRET, request); if (role !== "u" && role !== "a") return json({ error: "session" }, 403); }
  return b2Api(request, env, url, uid, !!cfg.adminUid && uid === cfg.adminUid, json);
}

// ---- Recuperar la cuenta con un código (D1 + cuenta de servicio de Firebase) ----
// POST /api/recovery/new    (Bearer idToken)  -> {code}  genera/rota el código de recuperación de la cuenta
// GET  /api/recovery/status (Bearer idToken)  -> {has}
// POST /api/recovery/reset  {username, code, password} -> cambia la contraseña y devuelve un código nuevo
// POST /api/recovery/admin  (Bearer idToken del administrador) {uid} -> {code, username} código para otra cuenta
// El secreto FIREBASE_SERVICE_ACCOUNT (JSON de la clave de cuenta de servicio) hace falta para "reset" y "admin".
const REC_ALPHA = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
function recNew() {
  const b = crypto.getRandomValues(new Uint8Array(16));
  let s = ""; for (let i = 0; i < 16; i++) s += REC_ALPHA[b[i] % 32];
  return s.replace(/(.{4})(?=.)/g, "$1-");
}
const recNorm = (c) => String(c || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
async function recHash(uid, code) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode("cyberos-rec:" + uid + ":" + recNorm(code)));
  return [...new Uint8Array(d)].map((x) => x.toString(16).padStart(2, "0")).join("");
}
let recReady = false, saToken = null;
// Guarda el código de una cuenta. El nombre es único en Firebase: se quitan restos de cuentas borradas con el mismo.
async function recSave(env, uid, username, code) {
  await env.DB.prepare("DELETE FROM recovery WHERE username = ? AND uid <> ?").bind(username, uid).run();
  await env.DB.prepare("INSERT INTO recovery (uid, username, hash, fails, lock_until, t) VALUES (?, ?, ?, 0, 0, ?) ON CONFLICT(uid) DO UPDATE SET username = excluded.username, hash = excluded.hash, fails = 0, lock_until = 0, t = excluded.t")
    .bind(uid, username, await recHash(uid, code), Date.now()).run();
}
async function recDb(env) {
  if (!recReady) {
    await env.DB.prepare("CREATE TABLE IF NOT EXISTS recovery (uid TEXT PRIMARY KEY, username TEXT NOT NULL, hash TEXT NOT NULL, fails INTEGER NOT NULL DEFAULT 0, lock_until INTEGER NOT NULL DEFAULT 0, t INTEGER)").run();
    await env.DB.prepare("CREATE INDEX IF NOT EXISTS recovery_user ON recovery (username)").run();
    recReady = true;
  }
}
async function adminToken(env) {
  if (saToken && saToken.exp > Date.now() + 60000) return saToken.v;
  const sa = JSON.parse(env.FIREBASE_SERVICE_ACCOUNT);
  const b64u = (x) => btoa(typeof x === "string" ? x : String.fromCharCode(...new Uint8Array(x))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  const now = Math.floor(Date.now() / 1000);
  const head = b64u(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const body = b64u(JSON.stringify({ iss: sa.client_email, scope: "https://www.googleapis.com/auth/identitytoolkit", aud: "https://oauth2.googleapis.com/token", iat: now, exp: now + 3300 }));
  const der = Uint8Array.from(atob(sa.private_key.replace(/-----[A-Z ]+-----/g, "").replace(/\s+/g, "")), (c) => c.charCodeAt(0));
  const key = await crypto.subtle.importKey("pkcs8", der, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, new TextEncoder().encode(head + "." + body));
  const r = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: "grant_type=" + encodeURIComponent("urn:ietf:params:oauth:grant-type:jwt-bearer") + "&assertion=" + head + "." + body + "." + b64u(sig)
  });
  const j = await r.json();
  if (!j.access_token) throw new Error("sa-token");
  saToken = { v: j.access_token, exp: Date.now() + 3300 * 1000 };
  return saToken.v;
}
async function recoveryApi(request, env, url) {
  if (!env.DB) return json({ error: "no-d1" }, 503);
  const cfg = await firebaseConfig(env, url.origin);
  if (!cfg) return json({ error: "no-firebase" }, 503);
  await recDb(env);
  const act = url.pathname.slice("/api/recovery/".length);
  if (act === "new" || act === "status" || act === "admin") {
    const lk = await (async () => {
      const m = (request.headers.get("Authorization") || "").match(/^Bearer (.+)$/);
      if (!m) return null;
      const r = await fetch("https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=" + encodeURIComponent(cfg.apiKey), { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ idToken: m[1] }) });
      if (!r.ok) return null;
      return ((await r.json()).users || [])[0] || null;
    })();
    if (!lk) return json({ error: "auth" }, 401);
    if (act === "admin") {
      if (!cfg.adminUid || lk.localId !== cfg.adminUid) return json({ error: "forbidden" }, 403);
      if (request.method !== "POST") return json({ error: "method" }, 405);
      if (!env.FIREBASE_SERVICE_ACCOUNT) return json({ error: "not-configured" }, 503);
      let o; try { o = await request.json(); } catch (e) { return json({ error: "bad-json" }, 400); }
      const target = String((o && o.uid) || "");
      if (!target || target.length > 128) return json({ error: "bad" }, 400);
      if (target === cfg.adminUid) return json({ error: "admin" }, 403);
      // El nombre se toma de Firebase Authentication, no de la ficha (que escribe el propio usuario).
      const r = await fetch("https://identitytoolkit.googleapis.com/v1/projects/" + encodeURIComponent(cfg.projectId) + "/accounts:lookup", {
        method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + (await adminToken(env)) }, body: JSON.stringify({ localId: [target] })
      });
      if (!r.ok) return json({ error: "lookup-failed" }, 502);
      const u = ((await r.json()).users || [])[0];
      if (!u) return json({ error: "no-user" }, 404);
      const name = String(u.email || "").split("@")[0].toLowerCase(), code = recNew();
      await recSave(env, target, name, code);
      return json({ code, username: name });
    }
    const uid = lk.localId, username = String(lk.email || "").split("@")[0].toLowerCase();
    if (uid === cfg.adminUid) return json({ error: "admin" }, 403);   // el administrador se recupera desde la consola de Firebase
    if (act === "status") {
      const r = await env.DB.prepare("SELECT 1 AS x FROM recovery WHERE uid = ?").bind(uid).first();
      return json({ has: !!r });
    }
    if (request.method !== "POST") return json({ error: "method" }, 405);
    const code = recNew();
    await recSave(env, uid, username, code);
    return json({ code });
  }
  if (act === "reset" && request.method === "POST") {
    if (!env.FIREBASE_SERVICE_ACCOUNT) return json({ error: "not-configured" }, 503);
    let o; try { o = await request.json(); } catch (e) { return json({ error: "bad-json" }, 400); }
    const username = String((o && o.username) || "").trim().toLowerCase(), pass = String((o && o.password) || "");
    if (!/^[a-z0-9_]{3,20}$/.test(username)) return json({ error: "bad" }, 400);
    if (pass.length < 6 || pass.length > 128) return json({ error: "weak" }, 400);
    const bad = () => json({ error: "bad" }, 403);
    // El intento se cuenta ANTES de comprobar el código, de forma atómica: en paralelo no se pasan de 5.
    const row = await env.DB.prepare("UPDATE recovery SET fails = fails + 1 WHERE username = ? AND lock_until <= ? RETURNING uid, hash, fails").bind(username, Date.now()).first();
    if (!row) {
      const lk = await env.DB.prepare("SELECT lock_until FROM recovery WHERE username = ?").bind(username).first();
      if (lk && lk.lock_until > Date.now()) return json({ error: "locked", until: lk.lock_until }, 429);
      await new Promise((r) => setTimeout(r, 300)); return bad();
    }
    if (row.fails > 5) {
      await env.DB.prepare("UPDATE recovery SET fails = 0, lock_until = ? WHERE uid = ?").bind(Date.now() + 3600000, row.uid).run();
      return json({ error: "locked" }, 429);
    }
    if ((await recHash(row.uid, o.code)) !== row.hash) return bad();
    if (row.uid === cfg.adminUid) return bad();
    const tok = await adminToken(env);
    const up = await fetch("https://identitytoolkit.googleapis.com/v1/projects/" + encodeURIComponent(cfg.projectId) + "/accounts:update", {
      method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + tok },
      body: JSON.stringify({ localId: row.uid, password: pass, validSince: String(Math.floor(Date.now() / 1000)) })
    });
    if (!up.ok) return json({ error: "update-failed" }, 502);
    const code = recNew();
    await env.DB.prepare("UPDATE recovery SET hash = ?, fails = 0, lock_until = 0, t = ? WHERE uid = ?").bind(await recHash(row.uid, code), Date.now(), row.uid).run();
    return json({ ok: true, code });
  }
  return json({ error: "method" }, 405);
}

export default {
  async fetch(request, env) {
    return decorate(await handle(request, env), env);
  },
  // Copia semanal (Cron Trigger de wrangler.jsonc) de D1 al bucket de backups.
  async scheduled(event, env, ctx) {
    ctx.waitUntil(b2Backup(env).catch(async (e) => {
      console.error("b2 backup", String(e && e.message || e));
      await writeLast(env, { ok: false, day: new Date().toISOString().slice(0, 10), parts: 0, rows: {}, errors: [String(e && e.message || e).slice(0, 150)] });
    }));
  }
};

async function route(request, env, url, secret, cfg) {
  const path = url.pathname;

  if (path === "/api/guest") {
    if (request.method !== "POST") return json({ error: "method" }, 405);
    return json({ ok: true }, 200, { "Set-Cookie": cookieHeader(await makeCookie(secret, "g", GUEST_TTL), GUEST_TTL) });
  }

  if (path === "/api/session") {
    if (request.method !== "POST") return json({ error: "method" }, 405);
    let idToken;
    try { idToken = (await request.json()).idToken; } catch (e) { return json({ error: "bad-json" }, 400); }
    if (!idToken || typeof idToken !== "string") return json({ error: "no-token" }, 400);

    const lk = await fetch("https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=" + encodeURIComponent(cfg.apiKey), {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ idToken })
    });
    if (!lk.ok) return json({ error: "invalid-token" }, 401);
    const info = ((await lk.json()).users || [])[0];
    if (!info || !info.localId) return json({ error: "invalid-token" }, 401);
    const uid = info.localId;

    let role = "u", ttl = USER_TTL;
    if (cfg.adminUid && uid === cfg.adminUid) {
      role = "a";
    } else {
      // Se lee la ficha con el token del propio usuario: las reglas de Firestore mandan.
      const doc = await fetch(`https://firestore.googleapis.com/v1/projects/${cfg.projectId}/databases/(default)/documents/users/${uid}`, {
        headers: { Authorization: "Bearer " + idToken }
      });
      if (!doc.ok) return json({ error: "no-account" }, 403);
      const st = isActive(((await doc.json()).fields) || {});
      if (!st.ok) return json({ error: "inactive" }, 403);
      // La cookie nunca dura más que la cuenta.
      if (st.until) ttl = Math.max(60, Math.min(USER_TTL, Math.floor((st.until - Date.now()) / 1000)));
    }
    return json({ ok: true }, 200, { "Set-Cookie": cookieHeader(await makeCookie(secret, role, ttl), ttl) });
  }

  // Páginas públicas y rutas de la API se sirven siempre.
  const clean = path.length > 1 && path.endsWith("/") ? path.slice(0, -1) : path;
  const asHtml = /\.[a-z0-9]+$/i.test(clean) ? clean : clean + ".html";
  if (PUBLIC.has(asHtml) || PUBLIC.has(clean)) return env.ASSETS.fetch(request);

  const role = await readRole(secret, request);
  if (role === "a" || role === "u") return env.ASSETS.fetch(request);
  if (role === "g" && (GUEST_PAGES.has(asHtml) || GUEST_PAGES.has(clean))) return env.ASSETS.fetch(request);

  // Sin permiso: las páginas redirigen al login; el resto recibe 403.
  const wantsPage = request.method === "GET" && (clean === "" || clean === "/" || !/\.[a-z0-9]+$/i.test(clean) || clean.endsWith(".html"));
  if (wantsPage) return Response.redirect(url.origin + "/login.html", 302);
  return new Response("Forbidden", { status: 403 });
}
