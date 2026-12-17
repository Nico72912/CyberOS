// Backblaze B2 (API compatible con S3) desde el Worker, sin dependencias: firma AWS SigV4 a mano.
// Dos buckets privados:
//   B2_BUCKET    (usuarios) -> saves/<uid>/copia.json   copia en la nube de las partidas de cada persona
//   B2_BK_BUCKET (backups)  -> backups/<fecha>/...      copia semanal automática de D1 (partidas de Isaac y códigos de recuperación)
// Secretos: B2_KEY_ID, B2_APP_KEY (usuarios) y B2_BK_KEY_ID, B2_BK_APP_KEY (backups). Nada de esto toca juegos con copyright.

const te = new TextEncoder();
const hex = (b) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
const sha = async (d) => hex(await crypto.subtle.digest("SHA-256", typeof d === "string" ? te.encode(d) : d));
async function hm(key, d) {
  const k = await crypto.subtle.importKey("raw", key, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return new Uint8Array(await crypto.subtle.sign("HMAC", k, te.encode(d)));
}
const SAVE_MAX = 2 * 1024 * 1024;
const FONDO_MAX = 2 * 1024 * 1024;
let avisoCache = null;   // { exp, v } aviso global en memoria (60 s) para no pedirlo a B2 en cada página

// Tipo de imagen por sus primeros bytes (no se fía de lo que diga el navegador).
function imgType(u8) {
  if (u8.length > 12 && u8[0] === 0xff && u8[1] === 0xd8 && u8[2] === 0xff) return "image/jpeg";
  if (u8.length > 12 && u8[0] === 0x89 && u8[1] === 0x50 && u8[2] === 0x4e && u8[3] === 0x47) return "image/png";
  if (u8.length > 12 && u8[0] === 0x52 && u8[1] === 0x49 && u8[2] === 0x46 && u8[3] === 0x46 && u8[8] === 0x57 && u8[9] === 0x45 && u8[10] === 0x42 && u8[11] === 0x50) return "image/webp";
  return null;
}

function creds(env, which) {
  return which === "bk"
    ? { bucket: env.B2_BK_BUCKET, id: env.B2_BK_KEY_ID, key: env.B2_BK_APP_KEY }
    : { bucket: env.B2_BUCKET, id: env.B2_KEY_ID, key: env.B2_APP_KEY };
}
export function b2Ready(env, which) {
  const c = creds(env, which);
  return !!(env.B2_ENDPOINT && c.bucket && c.id && c.key);
}

// Una petición firmada (path-style: https://endpoint/bucket/clave).
async function s3(env, which, method, objKey, body, contentType) {
  const c = creds(env, which), host = env.B2_ENDPOINT, region = (host.match(/^s3\.([^.]+)\./) || [])[1] || "us-east-005";
  const path = "/" + c.bucket + "/" + objKey.split("/").map((s) => encodeURIComponent(s)).join("/");
  const data = body === undefined ? "" : body;
  const ph = await sha(data);
  const amz = new Date().toISOString().replace(/[-:]|\.\d{3}/g, ""), day = amz.slice(0, 8);
  const hdrs = "host:" + host + "\nx-amz-content-sha256:" + ph + "\nx-amz-date:" + amz + "\n", signed = "host;x-amz-content-sha256;x-amz-date";
  const canon = method + "\n" + path + "\n\n" + hdrs + "\n" + signed + "\n" + ph;
  const scope = day + "/" + region + "/s3/aws4_request";
  const sts = "AWS4-HMAC-SHA256\n" + amz + "\n" + scope + "\n" + (await sha(canon));
  let k = await hm(te.encode("AWS4" + c.key), day);
  for (const p of [region, "s3", "aws4_request"]) k = await hm(k, p);
  const sig = hex(await hm(k, sts));
  const headers = { "x-amz-content-sha256": ph, "x-amz-date": amz, Authorization: "AWS4-HMAC-SHA256 Credential=" + c.id + "/" + scope + ", SignedHeaders=" + signed + ", Signature=" + sig };
  if (contentType) headers["Content-Type"] = contentType;
  return fetch("https://" + host + path, { method, headers, body: method === "PUT" ? data : undefined });
}

// ---- API para usuarios con sesión (y pruebas del administrador) ----
export async function b2Api(request, env, url, uid, isAdmin, json) {
  const act = url.pathname.slice("/api/b2/".length);
  if (act === "save") {
    if (!b2Ready(env, "u")) return json({ error: "no-b2" }, 503);
    const key = "saves/" + uid + "/copia.json";
    if (request.method === "GET") {
      const r = await s3(env, "u", "GET", key);
      if (r.status === 404) return json({ error: "none" }, 404);
      if (!r.ok) return json({ error: "b2", status: r.status }, 502);
      return new Response(r.body, { status: 200, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" } });
    }
    if (request.method === "PUT") {
      const buf = await request.arrayBuffer();
      if (buf.byteLength > SAVE_MAX) return json({ error: "too-big" }, 413);
      let o; try { o = JSON.parse(new TextDecoder().decode(buf)); } catch (e) { return json({ error: "bad-json" }, 400); }
      if (!o || o.v !== 1 || typeof o.ls !== "object" || o.ls === null) return json({ error: "bad-body" }, 400);
      const r = await s3(env, "u", "PUT", key, buf, "application/json");
      if (!r.ok) return json({ error: "b2", status: r.status }, 502);
      return json({ ok: true, bytes: buf.byteLength });
    }
    if (request.method === "DELETE") {
      const r = await s3(env, "u", "DELETE", key);
      if (!r.ok && r.status !== 404) return json({ error: "b2", status: r.status }, 502);
      return json({ ok: true });
    }
    return json({ error: "method" }, 405);
  }
  if (act === "fondo") {
    if (!b2Ready(env, "u")) return json({ error: "no-b2" }, 503);
    const key = "fondos/" + uid;
    if (request.method === "GET" && url.searchParams.get("info")) {
      const r = await s3(env, "u", "HEAD", key);
      if (r.status === 404) return json({ has: false });
      if (!r.ok) return json({ error: "b2", status: r.status }, 502);
      return json({ has: true, t: Date.parse(r.headers.get("Last-Modified") || "") || 0 });
    }
    if (request.method === "GET") {
      const r = await s3(env, "u", "GET", key);
      if (r.status === 404) return json({ error: "none" }, 404);
      if (!r.ok) return json({ error: "b2", status: r.status }, 502);
      return new Response(r.body, { status: 200, headers: { "Content-Type": r.headers.get("Content-Type") || "image/jpeg", "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" } });
    }
    if (request.method === "PUT") {
      const buf = await request.arrayBuffer();
      if (buf.byteLength > FONDO_MAX) return json({ error: "too-big" }, 413);
      const type = imgType(new Uint8Array(buf, 0, Math.min(buf.byteLength, 16)));
      if (!type) return json({ error: "not-image" }, 415);
      const r = await s3(env, "u", "PUT", key, buf, type);
      if (!r.ok) return json({ error: "b2", status: r.status }, 502);
      return json({ ok: true, bytes: buf.byteLength });
    }
    if (request.method === "DELETE") {
      const r = await s3(env, "u", "DELETE", key);
      if (!r.ok && r.status !== 404) return json({ error: "b2", status: r.status }, 502);
      return json({ ok: true });
    }
    return json({ error: "method" }, 405);
  }
  // Aviso global: lo lee cualquier persona con sesión, solo lo escribe el administrador.
  if (act === "aviso") {
    if (!b2Ready(env, "u")) return json({ error: "no-b2" }, 503);
    const key = "estado/aviso.json";
    if (request.method === "GET") {
      if (avisoCache && avisoCache.exp > Date.now()) return json(avisoCache.v, 200, { "Cache-Control": "no-store" });
      const r = await s3(env, "u", "GET", key);
      let v = {};
      if (r.ok) { try { v = JSON.parse(await r.text()) || {}; } catch (e) { v = {}; } }
      else if (r.status !== 404) return json({ error: "b2", status: r.status }, 502);
      avisoCache = { exp: Date.now() + 60000, v };
      return json(v, 200, { "Cache-Control": "no-store" });
    }
    if (!isAdmin) return json({ error: "forbidden" }, 403);
    if (request.method === "PUT") {
      let o; try { o = await request.json(); } catch (e) { return json({ error: "bad-json" }, 400); }
      const text = String((o && o.text) || "").trim().slice(0, 300);
      if (!text) return json({ error: "empty" }, 400);
      const v = { id: String(Date.now()), text, tipo: o.tipo === "aviso" ? "aviso" : "info", t: Date.now() };
      const r = await s3(env, "u", "PUT", key, JSON.stringify(v), "application/json");
      if (!r.ok) return json({ error: "b2", status: r.status }, 502);
      avisoCache = { exp: Date.now() + 60000, v };
      return json({ ok: true, aviso: v });
    }
    if (request.method === "DELETE") {
      const r = await s3(env, "u", "DELETE", key);
      if (!r.ok && r.status !== 404) return json({ error: "b2", status: r.status }, 502);
      avisoCache = { exp: Date.now() + 60000, v: {} };
      return json({ ok: true });
    }
    return json({ error: "method" }, 405);
  }
  // Regalos de PvZ2 (tickets): los pone el administrador y cada persona los recoge una vez (se aplican al abrir CyberOS).
  if (act === "regalo") {
    if (!b2Ready(env, "u")) return json({ error: "no-b2" }, 503);
    const mine = "regalos/" + uid + ".json";
    if (request.method === "GET") {
      const r = await s3(env, "u", "GET", mine);
      if (r.status === 404) return json({}, 200, { "Cache-Control": "no-store" });
      if (!r.ok) return json({ error: "b2", status: r.status }, 502);
      let v = {}; try { v = JSON.parse(await r.text()) || {}; } catch (e) { v = {}; }
      return json({ tickets: Math.max(0, Math.floor(Number(v.tickets) || 0)) }, 200, { "Cache-Control": "no-store" });
    }
    if (request.method === "DELETE") {
      const r = await s3(env, "u", "DELETE", mine);
      if (!r.ok && r.status !== 404) return json({ error: "b2", status: r.status }, 502);
      return json({ ok: true });
    }
    if (request.method === "PUT") {
      if (!isAdmin) return json({ error: "forbidden" }, 403);
      let o; try { o = await request.json(); } catch (e) { return json({ error: "bad-json" }, 400); }
      const n = Math.floor(Number(o && o.tickets));
      const uids = Array.isArray(o && o.uids) ? o.uids.filter((x) => typeof x === "string" && /^[A-Za-z0-9]{10,40}$/.test(x)).slice(0, 300) : [];
      if (!(n >= 1 && n <= 99999) || !uids.length) return json({ error: "bad-args" }, 400);
      let done = 0;
      for (const u of uids) {
        const key = "regalos/" + u + ".json";
        let prev = 0;
        const g = await s3(env, "u", "GET", key);
        if (g.ok) { try { prev = Math.max(0, Math.floor(Number(JSON.parse(await g.text()).tickets) || 0)); } catch (e) {} }
        const w = await s3(env, "u", "PUT", key, JSON.stringify({ tickets: Math.min(99999, prev + n), t: Date.now() }), "application/json");
        if (w.ok) done++;
      }
      return json({ ok: done === uids.length, done, total: uids.length });
    }
    return json({ error: "method" }, 405);
  }
  // Estado de la última copia semanal (solo administrador).
  if (act === "status") {
    if (!isAdmin) return json({ error: "forbidden" }, 403);
    if (!b2Ready(env, "bk")) return json({ error: "no-b2" }, 503);
    const r = await s3(env, "bk", "GET", "estado/last.json");
    if (r.status === 404) return json({ none: true });
    if (!r.ok) return json({ error: "b2", status: r.status }, 502);
    try { return json(JSON.parse(await r.text())); } catch (e) { return json({ none: true }); }
  }
  if (act === "test" || act === "backup") {
    if (!isAdmin) return json({ error: "forbidden" }, 403);
    if (request.method !== "POST") return json({ error: "method" }, 405);
    if (act === "backup") return json(await b2Backup(env));
    const out = {};
    for (const [which, name] of [["u", "usuarios"], ["bk", "backups"]]) {
      if (!b2Ready(env, which)) { out[name] = "faltan secretos o variables"; continue; }
      try {
        const k = "salud/ping-" + Date.now() + ".txt";
        const p = await s3(env, which, "PUT", k, "ok", "text/plain");
        if (!p.ok) { out[name] = "escribir: HTTP " + p.status; continue; }
        const g = await s3(env, which, "GET", k);
        const d = await s3(env, which, "DELETE", k);
        out[name] = g.ok && (await g.text()) === "ok" && d.ok ? "ok" : "leer/borrar: HTTP " + g.status + "/" + d.status;
      } catch (e) { out[name] = "error: " + String(e && e.message || e).slice(0, 120); }
    }
    return json(out);
  }
  return json({ error: "not-found" }, 404);
}

// ---- Copia semanal de D1 al bucket de backups (Cron Trigger) ----
// Cada tabla se sube por trozos para no llenar la memoria del Worker. La regla de ciclo de vida del bucket borra lo antiguo.
export async function b2Backup(env) {
  const res = { ok: false, day: new Date().toISOString().slice(0, 10), parts: 0, rows: {}, errors: [] };
  if (!b2Ready(env, "bk")) { res.errors.push("faltan secretos B2_BK_*"); return res; }
  if (!env.DB) { res.errors.push("no hay D1"); return res; }
  const base = "backups/" + res.day + "/";
  const tables = [["recovery", "uid", 200], ["isaac_saves", "uid, key, idx", 6]];
  for (const [t, order, page] of tables) {
    res.rows[t] = 0;
    for (let off = 0, n = 0; ; off += page, n++) {
      let rows;
      try { rows = (await env.DB.prepare("SELECT * FROM " + t + " ORDER BY " + order + " LIMIT ? OFFSET ?").bind(page, off).all()).results || []; }
      catch (e) { if (!/no such table/i.test(String(e && e.message))) res.errors.push(t + ": " + String(e && e.message || e).slice(0, 100)); break; }
      if (!rows.length) break;
      const r = await s3(env, "bk", "PUT", base + t + "-" + String(n).padStart(4, "0") + ".ndjson", rows.map((x) => JSON.stringify(x)).join("\n") + "\n", "application/x-ndjson");
      if (!r.ok) { res.errors.push(t + ": B2 HTTP " + r.status); break; }
      res.rows[t] += rows.length; res.parts++;
      if (rows.length < page) break;
    }
  }
  res.ok = res.errors.length === 0;
  const m = await s3(env, "bk", "PUT", base + "manifest.json", JSON.stringify({ t: Date.now(), parts: res.parts, rows: res.rows, errors: res.errors }), "application/json");
  if (!m.ok) { res.ok = false; res.errors.push("manifest: B2 HTTP " + m.status); }
  if (!res.ok) console.error("b2 backup", JSON.stringify(res));
  await writeLast(env, res);
  return res;
}
// Deja constancia del resultado en el bucket de backups (fuera de backups/ para que la regla de ciclo de vida no lo toque).
export async function writeLast(env, res) {
  try { await s3(env, "bk", "PUT", "estado/last.json", JSON.stringify({ t: Date.now(), ok: !!res.ok, day: res.day, parts: res.parts, rows: res.rows, errors: res.errors }), "application/json"); } catch (e) {}
}
