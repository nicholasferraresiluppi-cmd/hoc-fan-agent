/**
 * La pagina fissa di ogni creator (01/12/2026): un link solo, sempre lo stesso, con le sue riprese,
 * e gli avvisi sul telefono. Regole in richieste-core.js, richieste in richieste.js.
 *
 * KV:
 *   richieste:spazio:{token}    { key, name, at }  il token (16 byte casuali) È l'auth, come /richiesta
 *   richieste:spazio-di:{key}   token della creator (key = nome senza accenti)
 *   richieste:spazio-meta:{key} HASH openedAt, lastSeenAt
 *   richieste:push:{key}        HASH id → { endpoint, keys, at } i telefoni che hanno detto sì (browser)
 *                               oppure { app: true, token, env, at } (app «House of Creators», avvisi Apple, 02/12/2026)
 *   richieste:vapid             chiavi di firma degli avvisi (nate al primo uso)
 *
 * «Cambia link» fa un token nuovo, spegne il vecchio e dimentica i telefoni.
 */
import { kv } from "@vercel/kv";
import { createHash, randomBytes } from "node:crypto";
import { TOKEN_RE, creatorKey, modelHome, cleanSubscription, cleanAppDevice, pushText } from "./richieste-core.js";
import { listRequests } from "./richieste.js";
import { newVapidKeys, pushTo } from "./web-push.js";
import { apnsTo } from "./apns.js";

const K = {
  space: (t) => `richieste:spazio:${t}`,
  of: (key) => `richieste:spazio-di:${key}`,
  meta: (key) => `richieste:spazio-meta:${key}`,
  push: (key) => `richieste:push:${key}`,
  vapid: "richieste:vapid",
};
const parse = (v) => (typeof v === "string" ? (() => { try { return JSON.parse(v); } catch { return null; } })() : v);
const MAX_PHONES = 5;
const SUBJECT = "https://houseofcreators.app";
const num = (x) => Number(x) || null;

// salvato come oggetto: un token di sole cifre, letto da solo, tornerebbe come numero
const current = async (key) => parse(await kv.get(K.of(key)))?.t || null;

export async function getSpace(token) {
  if (!TOKEN_RE.test(String(token || ""))) return null;
  const s = parse(await kv.get(K.space(token)));
  if (!s?.key) return null;
  // vale solo il link in vigore
  return (await current(s.key)) === token ? { ...s, token } : null;
}

/** Il link della creator: lo crea la prima volta. Due insieme: vince il primo. */
export async function spaceOf(name, now = Date.now()) {
  const key = creatorKey(name);
  if (!key) return null;
  const old = await current(key);
  if (old) return old;
  const token = randomBytes(16).toString("hex");
  await kv.set(K.space(token), { key, name: String(name).slice(0, 80), at: now });
  if (await kv.set(K.of(key), { t: token }, { nx: true })) return token;
  await kv.del(K.space(token));
  return current(key);
}

export async function rotateSpace(name, now = Date.now()) {
  const key = creatorKey(name);
  if (!key) return { ok: false, status: 400, error: "Creator non valida." };
  const old = await current(key);
  const token = randomBytes(16).toString("hex");
  await kv.set(K.space(token), { key, name: String(name).slice(0, 80), at: now });
  await kv.set(K.of(key), { t: token });
  await Promise.all([old ? kv.del(K.space(old)) : null, kv.del(K.push(key)), kv.del(K.meta(key))]);
  return { ok: true, token };
}

/** Cosa sa l'app della pagina di una creator. */
export async function spaceInfo(name) {
  const key = creatorKey(name);
  if (!key) return null;
  const [token, meta, push] = await Promise.all([spaceOf(name), kv.hgetall(K.meta(key)), kv.hgetall(K.push(key))]);
  return { token, phones: Object.keys(push || {}).length, openedAt: num(meta?.openedAt), lastSeenAt: num(meta?.lastSeenAt) };
}

const SEEN_EVERY_MS = 10 * 60 * 1000;
/** La pagina vista da lei. `preview` = l'ha aperta chi lavora nell'app: non è una visita. */
export async function openSpace(token, { preview = false } = {}, now = Date.now()) {
  const sp = await getSpace(token);
  if (!sp) return null;
  const [all, meta, vapid] = await Promise.all([listRequests(now), kv.hgetall(K.meta(sp.key)), vapidKeys()]);
  if (!preview && !meta?.openedAt) await kv.hsetnx(K.meta(sp.key), "openedAt", now);
  if (!preview && now - (num(meta?.lastSeenAt) || 0) > SEEN_EVERY_MS) await kv.hset(K.meta(sp.key), { lastSeenAt: now });
  return { name: sp.name, ...modelHome(all.filter((r) => creatorKey(r.creator) === sp.key)), vapid: vapid.publicKey };
}

// ── Avvisi ─────────────────────────────────────────────────────────────────
async function vapidKeys() {
  const old = parse(await kv.get(K.vapid));
  if (old?.publicKey) return old;
  await kv.set(K.vapid, newVapidKeys(), { nx: true });
  return parse(await kv.get(K.vapid));
}
const subId = (endpoint) => createHash("sha256").update(endpoint).digest("hex").slice(0, 16);
const appId = (t) => `app-${createHash("sha256").update(t).digest("hex").slice(0, 16)}`;

/**
 * Accende gli avvisi su un telefono: `sub` = iscrizione del browser, oppure `app` = { token, env } dall'app.
 * `again` = si ripete un'iscrizione già accesa: nessun avviso di prova.
 */
export async function subscribe(token, sub, { again = false, app = null } = {}, now = Date.now()) {
  const sp = await getSpace(token);
  if (!sp) return { ok: false, status: 404, error: "Link non valido." };
  const dev = app ? cleanAppDevice(app) : null;
  const clean = dev ? null : cleanSubscription(sub);
  if (!dev && !clean) return { ok: false, status: 422, error: "Questo telefono non dà un indirizzo per gli avvisi." };
  const id = dev ? appId(dev.token) : subId(clean.endpoint);
  const all = (await kv.hgetall(K.push(sp.key))) || {};
  if (!all[id] && Object.keys(all).length >= MAX_PHONES) {
    // si tiene il più recente: chi cambia telefono non resta fuori
    const oldest = Object.entries(all).sort((a, b) => (parse(a[1])?.at || 0) - (parse(b[1])?.at || 0))[0];
    await kv.hdel(K.push(sp.key), oldest[0]);
  }
  await kv.hset(K.push(sp.key), { [id]: JSON.stringify(dev ? { app: true, ...dev, at: now } : { ...clean, at: now }) });
  if (again) return { ok: true };
  return { ok: true, welcome: await sendTo(sp.key, { ...pushText("hello"), url: `/riprese/${sp.token}`, tag: "ciao" }, id) };
}

export async function unsubscribe(token, endpoint, app = null) {
  const sp = await getSpace(token);
  if (!sp) return { ok: false, status: 404, error: "Link non valido." };
  const dev = app ? cleanAppDevice(app) : null;
  await kv.hdel(K.push(sp.key), dev ? appId(dev.token) : subId(String(endpoint || "")));
  return { ok: true };
}

async function sendTo(key, payload, onlyId) {
  const all = Object.entries((await kv.hgetall(K.push(key))) || {}).map(([id, v]) => [id, parse(v)]).filter(([id, s]) => (s?.endpoint || s?.app) && (!onlyId || id === onlyId));
  if (!all.length) return { phones: 0, sent: 0 };
  const keys = all.some(([, s]) => s.endpoint) ? await vapidKeys() : null;
  const out = await Promise.all(all.map(async ([id, s]) => {
    const r = s.app ? await apnsTo(s, payload) : await pushTo(s, payload, keys, { subject: SUBJECT });
    if (r.gone) await kv.hdel(K.push(key), id).catch(() => {});
    return r;
  }));
  return { phones: all.length, sent: out.filter((r) => r.ok).length };
}

/** Manda un avviso ai telefoni della creator. kind: new | told | remind. Parte solo da un clic di chi lavora nell'app. */
export async function notifyCreator(rec, kind, now = Date.now()) {
  const key = creatorKey(rec?.creator);
  if (!key || !["new", "told", "remind"].includes(kind)) return { phones: 0, sent: 0 };
  const token = await spaceOf(rec.creator.name);
  return sendTo(key, { ...pushText(kind, rec, now), url: `/riprese/${token}`, tag: rec.token });
}
