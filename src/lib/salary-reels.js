// Trend delle salary — letture e archivio (30/11/2026). Logica pura in salary-reels-core.js.
//
// Chiavi (stesso namespace del Radar salary):
//   salradar:reels:ours    gz1 { v, at, list }              reel delle nostre (magazzino, ogni notte)
//   salradar:reels:altre   gz1 { v, at, list, reads: {h:{at,n,err}} }   reel delle altre (Apify, ogni notte)
//   salradar:reels:media   HASH code → [copertina, video]   link a tempo di Instagram, rinnovati ogni notte
//   salradar:reels:saved   HASH code → { by, at, r }        reel salvati, per tutta la squadra
//   salradar:reels:run     ultimo giro { at, ours, altre, errors }
//   salradar:reels:spend:{mese}  dollari Apify del mese (tetto REELS_CAP_USD, separato dalle ricerche)
//
// Magazzino: ig.raw_reels, SOLO organizzazioni HOC e Vibes Ventures e solo gli account del Radar salary
// (~1,2 GB a notte, meno di un centesimo). Altre agenzie: data-slayer/instagram-profile-reels, l'unico
// che legge anche i profili con limiti d'età (apify/instagram-reel-scraper risponde «Restricted profile»).
import { kv } from "@vercel/kv";
import { gzipSync, gunzipSync } from "node:zlib";
import { bqQuery, bqProjects, bigQueryConfigured, HOC_ORGANIZATION_ID } from "@/lib/bigquery-api";
import { apifyConfigured } from "@/lib/scouting-refresh";
import { getStore, VIBES_ORGANIZATION_ID } from "@/lib/salary-radar";
import { modelFor, slug, normHandle, monthKey } from "@/lib/salary-radar-core";
import {
  REELS_VERSION, SHOW_DAYS, BASE_DAYS, parseReel, groupCopies, enrich, mergeReads, board, parseFilters, linkExpiry,
} from "@/lib/salary-reels-core";

const OURS = "salradar:reels:ours";
const ALTRE = "salradar:reels:altre";
const MEDIA = "salradar:reels:media";
const SAVED = "salradar:reels:saved";
const RUN = "salradar:reels:run";
const SPEND = (m) => `salradar:reels:spend:${m}`;
const DAY = 86400000;
const GB = 1024 ** 3;
const ACTOR = "data-slayer~instagram-profile-reels";
const PER_REEL = 0.0019, PER_RUN = 0.0005;
const READ_N = 12, FIRST_N = 36;   // reel per account: ogni notte / alla prima lettura
export const REELS_CAP_USD = 40;
const POOL = 6;
const MANUAL_EVERY_H = 4;

const GZ = "gz1:";
const enc = (v) => GZ + gzipSync(Buffer.from(JSON.stringify(v), "utf8")).toString("base64");
const dec = (raw) => (typeof raw === "string" && raw.startsWith(GZ) ? JSON.parse(gunzipSync(Buffer.from(raw.slice(GZ.length), "base64")).toString("utf8")) : null);
const parse = (v) => (typeof v === "string" ? JSON.parse(v) : v);
const sqlStr = (s) => `'${String(s).replace(/\\/g, "\\\\").replace(/'/g, "\\'")}'`;

async function load(key) {
  const d = dec(await kv.get(key));
  return d && d.v === REELS_VERSION ? d : null;
}

// ---------- link a tempo ----------

async function saveMedia(entries) {
  const list = entries.filter(([, m]) => m.p || m.v);
  for (let i = 0; i < list.length; i += 120) {
    await kv.hset(MEDIA, Object.fromEntries(list.slice(i, i + 120).map(([c, m]) => [c, JSON.stringify([m.p, m.v])])));
  }
}
/** Toglie i link dei reel che non sono più in bacheca né salvati. */
async function pruneMedia(keep) {
  const keys = (await kv.hkeys(MEDIA)) || [];
  const old = keys.filter((c) => !keep.has(c));
  for (let i = 0; i < old.length; i += 500) await kv.hdel(MEDIA, ...old.slice(i, i + 500));
  return old.length;
}

// ---------- le nostre: magazzino ----------

function oursSQL(talents, handles, savedCodes) {
  const p = bqProjects().dataProject;
  const orgs = [HOC_ORGANIZATION_ID, VIBES_ORGANIZATION_ID].map(sqlStr).join(",");
  const j = (path) => `JSON_VALUE(data, '${path}')`;
  const list = (xs) => (xs.length ? xs.map(sqlStr).join(",") : "''");
  return `
WITH acc AS (
  SELECT LOWER(owner_username) AS u, ANY_VALUE(talent_name) AS t, STRING_AGG(DISTINCT creator_name, ' / ') AS cr, MAX(followed_by) AS fol
  FROM \`${p}.instagram.cache_accounts_creators\`
  WHERE date_key >= DATE_SUB(CURRENT_DATE(), INTERVAL 4 DAY) AND organization_id IN (${orgs}) AND talent_name IN (${list(talents)})
  GROUP BY 1
),
x AS (
  SELECT LOWER(${j("$.user.username")}) AS u, ${j("$.code")} AS code, SAFE_CAST(${j("$.taken_at")} AS INT64) AS taken_at,
    SAFE_CAST(${j("$.play_count")} AS INT64) AS play_count, SAFE_CAST(${j("$.ig_play_count")} AS INT64) AS ig_play_count,
    SAFE_CAST(${j("$.like_count")} AS INT64) AS like_count, SAFE_CAST(${j("$.comment_count")} AS INT64) AS comment_count,
    SAFE_CAST(${j("$.share_count")} AS INT64) AS share_count, SAFE_CAST(${j("$.save_count")} AS INT64) AS save_count,
    SAFE_CAST(${j("$.video_duration")} AS FLOAT64) AS video_duration, ${j("$.is_pinned")} AS is_pinned,
    SUBSTR(${j("$.caption.text")}, 1, 300) AS cap, ${j("$.clips_metadata.music_info.music_asset_info.title")} AS music,
    ARRAY_TO_STRING(ARRAY(SELECT JSON_VALUE(c, '$.username') FROM UNNEST(JSON_QUERY_ARRAY(data, '$.coauthor_producers')) c), ',') AS coauthors,
    TO_JSON_STRING(JSON_QUERY(data, '$.xray_visual_2025_100d_embed')) AS emb,
    ${j("$.thumbnail_url")} AS thumbnail_url, ${j("$.video_url")} AS video_url, commit_timestamp AS ct
  FROM \`${p}.ig.raw_reels\`
  WHERE commit_timestamp >= TIMESTAMP_SUB(CURRENT_TIMESTAMP(), INTERVAL 3 DAY) AND organization_id IN (${orgs})
),
y AS (
  SELECT x.*, acc.t, acc.cr, acc.fol,
    ROW_NUMBER() OVER (PARTITION BY code ORDER BY ct DESC) AS rn,
    LEAD(COALESCE(ig_play_count, play_count)) OVER (PARTITION BY code ORDER BY ct DESC) AS prev_v,
    TIMESTAMP_DIFF(ct, LEAD(ct) OVER (PARTITION BY code ORDER BY ct DESC), HOUR) AS prev_h
  FROM x LEFT JOIN acc USING (u)
  WHERE code IS NOT NULL AND (acc.u IS NOT NULL OR x.u IN (${list(handles)}))
)
SELECT * EXCEPT(rn, ct), UNIX_MILLIS(ct) AS ct FROM y
WHERE rn = 1 AND (taken_at >= UNIX_SECONDS(TIMESTAMP_SUB(CURRENT_TIMESTAMP(), INTERVAL ${BASE_DAYS} DAY)) OR code IN (${list(savedCodes)}))`;
}

/** Le nostre: una query sul magazzino. I reel sono di chi dice il Radar salary (modella, persona separata, aggiunta a mano). */
export async function refreshOurs({ now = Date.now() } = {}) {
  if (!bigQueryConfigured()) return { skip: "BigQuery non configurato" };
  const store = await getStore();
  const manual = new Map();
  for (const a of Object.values(store.accounts)) {
    const m = store.models[a.modelId];
    if (m?.side === "nostra") manual.set(a.h, m);
  }
  const saved = (await kv.hkeys(SAVED).catch(() => [])) || [];
  const { rows, totalBytesProcessed } = await bqQuery(oursSQL(store.talents, [...manual.keys()], saved), { maxBytesBilled: 6 * GB, timeoutMs: 60_000 });
  const list = [], media = [];
  let dataAt = 0;
  for (const row of rows) {
    const got = parseReel(row);
    if (!got) continue;
    const r = got.reel;
    const m = manual.get(r.u);
    const creators = String(row.cr || "").split(" / ").map((x) => x.trim()).filter(Boolean);
    const name = m ? m.name : row.t ? modelFor(row.t, r.u, creators) : null;
    if (!name) continue;
    const h = Number(row.prev_h) || 0;
    if (row.prev_v != null && h >= 12 && h <= 60 && r.v != null) r.vd = Math.max(0, Math.round(((r.v - Number(row.prev_v)) / h) * 24));
    if (row.ct) r.ra = Number(row.ct);
    r.mod = m ? m.id : `t:${slug(name)}`;
    r.mn = name;
    if (row.fol != null) r.f = Number(row.fol) || 0;
    dataAt = Math.max(dataAt, Number(row.ct) || 0);
    list.push(r);
    if (now - r.at <= SHOW_DAYS * DAY || saved.includes(r.c)) media.push([r.c, got.media]);
  }
  if (!list.length) throw new Error("il magazzino non ha restituito reel");
  const copies = groupCopies(list.filter((r) => now - r.at <= SHOW_DAYS * DAY));
  for (const r of list) { delete r.e; const g = copies.get(r.c); if (g) r.g = g; }
  await saveMedia(media);
  await kv.set(OURS, enc({ v: REELS_VERSION, at: dataAt || now, list }));
  return { reels: list.length, accounts: new Set(list.map((r) => r.u)).size, copies: copies.size, gb: Math.round((totalBytesProcessed / 1e9) * 100) / 100 };
}

// ---------- le altre: Apify ----------

const spentReels = async () => Number((await kv.get(SPEND(monthKey())).catch(() => 0)) || 0);

async function addSpend(usd) {
  if (!usd) return;
  const k = SPEND(monthKey());
  await kv.incrbyfloat(k, Math.round(usd * 10000) / 10000).catch(() => {});
}

async function readAccount(h, n, msLeft) {
  const secs = Math.max(20, Math.min(90, Math.floor(msLeft / 1000) - 8));
  const usd = Math.round((n * PER_REEL * 1.3 + PER_RUN * 2 + 0.005) * 1000) / 1000;
  const url = `https://api.apify.com/v2/acts/${ACTOR}/run-sync-get-dataset-items?timeout=${secs}&maxTotalChargeUsd=${usd}&token=${encodeURIComponent(process.env.APIFY_TOKEN)}`;
  const r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ username: h, maxResults: n }), cache: "no-store", signal: AbortSignal.timeout((secs + 6) * 1000) });
  const text = await r.text();
  if (!r.ok) throw new Error(`Apify ${r.status}: ${text.slice(0, 120)}`);
  const rows = text ? JSON.parse(text) : [];
  const list = Array.isArray(rows) ? rows : [];
  return { paid: list.length, reels: list.map(parseReel).filter(Boolean) };
}

/**
 * Le altre: gli account aggiunti a mano (altre agenzie, e i nostri che il magazzino non segue), 6 in
 * parallelo, dai meno recenti. Si ferma alla scadenza o al tetto di spesa e salva quello che ha letto:
 * il resto la notte dopo. La spesa si prenota PRIMA di ogni lettura, così un giro interrotto conta lo
 * stesso; un account che non si è mai letto si ritenta con pochi reel.
 */
export async function refreshAltre({ now = Date.now(), deadline = now + 150_000, hardStop = now + 225_000, minAgeH = 18 } = {}) {
  if (!apifyConfigured()) return { skip: "manca la chiave Apify" };
  const [store, prev, ours] = await Promise.all([getStore(), load(ALTRE), load(OURS)]);
  const doc = prev || { v: REELS_VERSION, at: 0, list: [], reads: {} };
  const inWarehouse = new Set((ours?.list || []).map((r) => r.u));
  const mine = Object.values(store.accounts).filter((a) => {
    const side = store.models[a.modelId]?.side;
    return side === "altra" || (side === "nostra" && ours && !inWarehouse.has(a.h));
  });
  const todo = mine.filter((a) => !a.gone && now - (doc.reads[a.h]?.at || 0) >= minAgeH * 3600000)
    .sort((a, b) => (doc.reads[a.h]?.at || 0) - (doc.reads[b.h]?.at || 0));
  let spent = await spentReels();
  const spent0 = spent;
  await kv.expire(SPEND(monthKey()), 70 * 86400).catch(() => {});
  let i = 0, capped = false;
  const fresh = [], media = [], reads = {};
  const worker = async () => {
    while (i < todo.length) {
      if (Date.now() > deadline) return;
      const a = todo[i++];
      const n = doc.reads[a.h] ? READ_N : FIRST_N;
      const reserve = n * PER_REEL + PER_RUN;
      if (spent + reserve > REELS_CAP_USD) { capped = true; return; }
      spent += reserve;
      await addSpend(reserve);
      let real = reserve; // interrotto o scaduto: può aver già fatto pagare i reel, la prenotazione resta
      try {
        const got = await readAccount(a.h, n, hardStop - Date.now());
        real = got.paid * PER_REEL + PER_RUN;
        for (const g of got.reels) if (g.reel.u === a.h) { fresh.push(g.reel); media.push([g.reel.c, g.media]); }
        reads[a.h] = { at: Date.now(), n: got.reels.length };
      } catch (e) {
        const msg = String(e?.message || e).slice(0, 120);
        if (/^Apify 4/.test(msg)) real = PER_RUN; // rifiutato: niente letto
        reads[a.h] = { ...doc.reads[a.h], at: Date.now(), err: msg };
      }
      if (real !== reserve) { spent += real - reserve; await addSpend(real - reserve); }
    }
  };
  await Promise.all(Array.from({ length: Math.min(POOL, todo.length) }, worker));
  // solo gli account ancora seguiti; la modella si legge dal Radar al momento, così segue gli spostamenti
  const live = new Set(mine.map((a) => a.h));
  const list = mergeReads(doc.list.filter((r) => live.has(r.u)), fresh, { at: now });
  const copies = groupCopies(list.filter((r) => now - r.at <= SHOW_DAYS * DAY));
  for (const r of list) { delete r.g; const g = copies.get(r.c); if (g) r.g = g; }
  const shown = new Set(list.filter((r) => now - r.at <= SHOW_DAYS * DAY).map((r) => r.c));
  await saveMedia(media.filter(([c]) => shown.has(c)));
  const done = Object.values(reads);
  const errs = Object.entries(reads).filter(([, r]) => r.err);
  // se quasi tutti falliscono il problema è la chiave o Apify, non gli account: si riprova al giro dopo
  const broken = done.length >= 4 && errs.length > done.length / 2;
  const keep = broken ? Object.fromEntries(Object.entries(reads).filter(([, r]) => !r.err)) : reads;
  const allReads = Object.fromEntries(Object.entries({ ...doc.reads, ...keep }).filter(([h]) => live.has(h)));
  await kv.set(ALTRE, enc({ v: REELS_VERSION, at: fresh.length ? now : doc.at, list, reads: allReads, capped }));
  return {
    accounts: todo.length, read: done.length - errs.length, empty: done.filter((r) => !r.err && !r.n).length, reels: fresh.length,
    usd: Math.round((spent - spent0) * 1000) / 1000, left: todo.length - done.length,
    ...(capped ? { capped: true } : {}),
    ...(errs.length ? { errors: errs.slice(0, 4).map(([h, r]) => `${h}: ${r.err}`) } : {}),
    ...(broken ? { error: `Apify non risponde su ${errs.length} account su ${done.length} (${errs[0][1].err})` } : {}),
  };
}

// ---------- giro notturno ----------

export async function reelsNightly({ force = false } = {}) {
  const t0 = Date.now();
  const last = parse(await kv.get(RUN).catch(() => null));
  // due passaggi ravvicinati (dispatcher + tasto) non si pestano i piedi
  if (last?.running && t0 - last.running < 6 * 60000) return { busy: true };
  await kv.set(RUN, JSON.stringify({ ...(last || {}), running: t0 }));
  const out = { at: t0 };
  try { out.ours = await refreshOurs({ now: t0 }); } catch (e) { out.ours = { error: String(e?.message || e).slice(0, 200) }; }
  try { out.altre = await refreshAltre({ now: t0, deadline: t0 + 160_000, hardStop: t0 + 230_000, minAgeH: force ? MANUAL_EVERY_H : 18 }); } catch (e) { out.altre = { error: String(e?.message || e).slice(0, 200) }; }
  try {
    const [o, a, s] = await Promise.all([load(OURS), load(ALTRE), kv.hkeys(SAVED).catch(() => [])]);
    if (o && a) out.pruned = await pruneMedia(new Set([...o.list, ...a.list].filter((r) => t0 - r.at <= SHOW_DAYS * DAY).map((r) => r.c).concat(s || [])));
  } catch { /* la pulizia si rifà la notte dopo */ }
  out.ok = !out.ours?.error && !out.altre?.error;
  // stessi campi dei giri settimanali: li legge l'alert «Letture ferme» (ops-alerts)
  const err = out.ours?.error || out.altre?.error;
  Object.assign(out, out.ok ? { lastCompletedAt: Date.now() } : { lastCompletedAt: last?.lastCompletedAt || null, lastError: err, lastErrorAt: Date.now() });
  await kv.set(RUN, JSON.stringify(out), { ex: 60 * 86400 });
  cache = null;
  return out;
}

/** «Rileggi adesso» (admin): al massimo ogni 4 ore. */
export async function manualReels() {
  const last = parse(await kv.get(RUN).catch(() => null));
  if (last?.at && (last.ok || Date.now() - last.at < 15 * 60000) && Date.now() - last.at < MANUAL_EVERY_H * 3600000) {
    throw Object.assign(new Error(`Letto da poco: si può rileggere ${MANUAL_EVERY_H} ore dopo l'ultima lettura.`), { status: 429 });
  }
  return reelsNightly({ force: true });
}

// ---------- pagina ----------

let cache = null; // { at, data } — l'archivio cambia una volta a notte
async function loadAll() {
  // la copia in memoria vale finché non c'è una lettura nuova, anche se l'ha fatta un'altra istanza
  const run = parse(await kv.get(RUN).catch(() => null));
  if (cache && cache.run === (run?.at || 0) && Date.now() - cache.at < 5 * 60000) return cache.data;
  const [o, a, store] = await Promise.all([load(OURS), load(ALTRE), getStore()]);
  const now = Math.max(o?.at || 0, a?.at || 0) || Date.now();
  const fol = new Map();
  for (const x of Object.values(store.accounts)) if (x.last?.fol != null) fol.set(x.h, x.last.fol);
  const ours = (o?.list || []).map((r) => { if (r.f != null) fol.set(r.u, r.f); return { ...r, side: "nostra", modelId: r.mod, model: r.mn }; });
  const altre = [];
  for (const { e, ...r } of a?.list || []) {
    const m = store.models[store.accounts[normHandle(r.u)]?.modelId];
    if (m) altre.push({ ...r, side: m.side === "nostra" ? "nostra" : "altra", modelId: m.id, model: m.name });
  }
  const seen = new Set(ours.map((r) => r.c));
  const reels = enrich([...ours, ...altre.filter((r) => !seen.has(r.c))], now);
  const data = { reels, fol, now, ours: o?.at || null, altre: a?.at || null, reads: a?.reads || {}, capped: Boolean(a?.capped), run };
  cache = { at: Date.now(), run: run?.at || 0, data };
  return data;
}

const pub = (r) => ({
  c: r.c, u: r.u, at: r.at, ra: r.ra || null, v: r.v, l: r.l, m: r.m, sh: r.sh, sv: r.sv, d: r.d, t: r.t, mu: r.mu || null, co: r.co || null,
  base: r.base, x: r.x, vd: r.vd ?? null, score: r.score ?? null, side: r.side, modelId: r.modelId, model: r.model,
  nAcc: r.nAcc || 1, vTot: r.vTot || null, nCopies: r.nCopies || 1, copies: r.copies || [],
});

export async function getBoard(params) {
  const f = parseFilters(params);
  const [all, savedRaw] = await Promise.all([loadAll(), kv.hgetall(SAVED).catch(() => null)]);
  const saved = Object.fromEntries(Object.entries(savedRaw || {}).map(([c, v]) => [c, parse(v)]));
  let reels = all.reels;
  if (f.saved) {
    // un salvato uscito dall'archivio resta con i numeri di quando è stato salvato
    const have = new Set(reels.map((r) => r.c));
    reels = reels.concat(Object.values(saved).map((s) => s.r).filter((r) => r && !have.has(r.c)));
  }
  const b = board(reels, f, { now: all.now, savedCodes: new Set(Object.keys(saved)), fol: all.fol });
  const codes = b.cards.map((r) => r.c);
  const med = codes.length ? (await kv.hmget(MEDIA, ...codes).catch(() => null)) || {} : {};
  const now = Date.now();
  const live = (u) => { if (!u) return null; const e = linkExpiry(u); return e == null || e > now ? u : null; };
  const reads = Object.entries(all.reads);
  const failed = reads.filter(([, r]) => r.err).map(([h]) => h);
  const empty = reads.filter(([, r]) => !r.err && !r.n).map(([h]) => h);
  return {
    version: REELS_VERSION, total: b.total, reels: b.reels, counts: b.counts, models: b.models, more: b.more, page: f.page,
    savedCount: Object.keys(saved).length,
    cards: b.cards.map((r) => { const m = parse(med[r.c]) || []; return { ...pub(r), fol: all.fol.get(r.u) ?? null, cover: live(m[0]), video: live(m[1]), saved: saved[r.c] ? { by: saved[r.c].by, at: saved[r.c].at } : null }; }),
    readAt: { ours: all.ours, altre: all.altre }, failed, empty, capped: all.capped, lastError: all.run?.lastError || null,
    spend: { usd: await spentReels(), cap: REELS_CAP_USD },
  };
}

export async function saveReel(code, by) {
  const { reels } = await loadAll();
  const r = reels.find((x) => x.c === code);
  if (!r) throw Object.assign(new Error("Reel non più in bacheca: ricarica la pagina."), { status: 404 });
  await kv.hset(SAVED, { [code]: JSON.stringify({ by: by || null, at: Date.now(), r: { ...pub(r), g: undefined } }) });
}
export async function unsaveReel(code) { await kv.hdel(SAVED, String(code)); }
