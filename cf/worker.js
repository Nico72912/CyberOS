// Puerta de entrada en el servidor (Cloudflare Workers + assets estáticos).
// - Todas las páginas exigen una cookie de sesión firmada (HMAC) salvo las públicas.
// - /api/session  : verifica la sesión de Firebase, comprueba que la cuenta está aprobada y vigente
//                   y entrega la cookie.
// - /api/guest    : cookie de invitado, que solo abre la lista GUEST_PAGES.
// - Si falta el secreto SESSION_SECRET o Firebase no está configurado, NO bloquea (para no dejarte fuera).

const PUBLIC = new Set(["/login.html", "/guest.html", "/panel.html", "/firebase-config.js", "/cyberos-auth.js", "/gate.js", "/favicon.png", "/robots.txt"]);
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

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const secret = env.SESSION_SECRET;
    // Sin secreto: modo abierto (no bloquea nada).
    if (!secret) return env.ASSETS.fetch(request);
    const cfg0 = await firebaseConfig(env, url.origin);
    if (!cfg0 && url.pathname !== "/api/guest") return env.ASSETS.fetch(request);
    return route(request, env, url, secret, cfg0);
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
