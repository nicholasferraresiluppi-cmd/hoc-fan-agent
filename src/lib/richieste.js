/**
 * Richieste alla modella — KV + Blob privato (26/11/2026). Regole in richieste-core.js.
 *
 * KV:
 *   richieste:{token}          il TESTO della richiesta: creator, titolo, scadenza, riprese (JSON). Lo
 *                              scrive solo chi crea o modifica, uno alla volta (richieste:lock:{token})
 *   richieste:reviews:{token}  HASH «ripresa:numero» → giudizio. Si aggiunge e basta (hsetnx): due
 *                              giudizi insieme sulla stessa ripresa → il secondo è rifiutato
 *   richieste:media:{token}    HASH «ripresa:ref|voce» → file di esempio e nota vocale
 *   richieste:meta:{token}     HASH sentAt, openedAt, lastSeenAt, toldAt (avvisata dei giudizi), notice:{giro}
 *   richieste:taken:{token}    HASH pathname → quando è passato al montaggio
 *   (28/11/2026: prima era tutto in un solo JSON riscritto intero da ogni azione, e due azioni insieme
 *   potevano cancellarsi a vicenda: un'approvazione persa perché la modella apriva il link)
 *   richieste:index            ZSET token → creata il (ms)
 *   richieste:files:{token}    HASH pathname → { kind, shotId, contentType, size, at } — le riprese
 *                              della modella (un campo per file: due caricamenti insieme non si pestano)
 *   richieste:slot:{pathname}  caricamento concesso (token, uso, ripresa, chi), 6 ore
 *   richieste:slots:{token}    contatore dei caricamenti chiesti
 *   richieste:sig:{pathname}   link firmato per guardare il file (1 ora; il link ne vale 2)
 *
 * Blob privato (`BLOB_READ_WRITE_TOKEN`, come /numeri e il modulo HR):
 *   richieste/take/<casuale>.<ext>   riprese della modella (video o foto, fino a 4 GB, a pezzi)
 *   richieste/ref/<casuale>.<ext>    video/foto di riferimento caricati dall'app
 *   richieste/voce/<casuale>.<ext>   note vocali registrate nell'app
 * I file NON passano dal server: il browser li carica direttamente, e si guardano con link firmati a
 * scadenza (un link vale un solo file, alterarlo dà 403 — verificato 26/11). Cancellare la richiesta
 * cancella tutti i suoi file.
 *
 * Drive: oggi il collegamento a Drive di HOC Pro è in sola lettura (service account senza permesso di
 * scrittura, delega di dominio solo sul calendario). La copia delle riprese approvate nella cartella
 * della creator è il passo dopo, quando la delega comprenderà anche Drive.
 */
import { kv } from "@vercel/kv";
import { randomBytes } from "node:crypto";
import {
  TOKEN_RE, SHOT_ID_RE, MAX_SLOTS_PER_TOKEN, UPLOAD_SLOT_TTL_S, MAX_BYTES, UPLOAD_TYPES,
  sanitizeRequest, removedShotsWithTakes, sanitizeReviewNote, requestState, isLate, linkState, expiresFor, deadlineText,
  takesOf, shotState, reviewAllowed, canUpload, takeRemovable, redoCount, lastReview, publicShots, familyOf,
  isJudged, sawEverything, approvedTakes, takeName, slugify,
  newUploadPathname, isUploadPathname, kindOfPathname, checkUploadRequest, sniffMedia, sniffMatches,
} from "./richieste-core.js";

const K = {
  rec: (t) => `richieste:${t}`,
  index: "richieste:index",
  files: (t) => `richieste:files:${t}`,
  slot: (p) => `richieste:slot:${p}`,
  slots: (t) => `richieste:slots:${t}`,
  reviews: (t) => `richieste:reviews:${t}`,
  media: (t) => `richieste:media:${t}`,
  meta: (t) => `richieste:meta:${t}`,
  taken: (t) => `richieste:taken:${t}`,
  lock: (t) => `richieste:lock:${t}`,
  sig: (p) => `richieste:sig:${p}`,
};
const sdk = async () => globalThis.__richiesteFakeBlob || (await import("@vercel/blob"));
export const blobConfigured = () => Boolean(globalThis.__richiesteFakeBlob || process.env.BLOB_READ_WRITE_TOKEN);
const parse = (v) => (typeof v === "string" ? (() => { try { return JSON.parse(v); } catch { return null; } })() : v);
const hex = () => randomBytes(16).toString("hex");
const shotId = () => randomBytes(4).toString("hex");

export const validToken = (t) => TOKEN_RE.test(String(t || ""));

/** La richiesta completa: il testo + giudizi, file di esempio, note vocali e date dai loro campi. */
function assemble(base, reviewsH, mediaH, metaH) {
  if (!base) return null;
  const reviews = {};
  for (const [field, v] of Object.entries(reviewsH || {})) {
    const [sid, n] = field.split(":");
    const r = parse(v);
    if (r) (reviews[sid] = reviews[sid] || []).push({ ...r, n: Number(n) });
  }
  for (const list of Object.values(reviews)) list.sort((a, b) => a.n - b.n);
  const media = (sid, kind) => parse(mediaH?.[`${sid}:${kind}`]) || null;
  const num = (x) => Number(x) || null;
  return {
    ...base, reviews,
    shots: (base.shots || []).map((s) => ({ ...s, ref: media(s.id, "ref"), voice: media(s.id, "voce") })),
    sentAt: num(metaH?.sentAt), openedAt: num(metaH?.openedAt), lastSeenAt: num(metaH?.lastSeenAt), toldAt: num(metaH?.toldAt),
  };
}
const overlays = (token) => [kv.hgetall(K.reviews(token)), kv.hgetall(K.media(token)), kv.hgetall(K.meta(token))];

export async function getRecord(token) {
  if (!validToken(token)) return null;
  const [base, ...over] = await Promise.all([kv.get(K.rec(token)), ...overlays(token)]);
  return assemble(parse(base), ...over);
}
/** Scrive SOLO il testo della richiesta: tutto il resto ha il suo campo. */
function putText(rec) {
  const { reviews, sentAt, openedAt, lastSeenAt, toldAt, shots, ...base } = rec;
  return kv.set(K.rec(rec.token), { ...base, shots: shots.map(({ ref, voice, ...t }) => t) });
}

export async function listFiles(token) {
  if (!validToken(token)) return [];
  const h = (await kv.hgetall(K.files(token))) || {};
  return Object.entries(h).map(([pathname, v]) => ({ pathname, ...(parse(v) || {}) })).filter((f) => f.kind);
}

async function removeBlobs(paths) {
  const list = (Array.isArray(paths) ? paths : [paths]).filter(Boolean);
  if (!list.length || !blobConfigured()) return;
  try { const { del } = await sdk(); await del(list); } catch { /* la pulizia non blocca */ }
  await Promise.all(list.map((p) => kv.del(K.sig(p)).catch(() => {})));
}

// ── Link firmati per guardare i file ───────────────────────────────────────
const SIG_TTL_S = 60 * 60; // in memoria 1 ora, il link ne vale 2: chi apre la pagina ha sempre almeno un'ora
async function signedUrl(pathname) {
  if (!isUploadPathname(pathname) || !blobConfigured()) return null;
  try {
    const { issueSignedToken, presignUrl } = await sdk();
    const tok = await issueSignedToken({ pathname, operations: ["get"], validUntil: Date.now() + 2 * 60 * 60 * 1000 });
    const { presignedUrl } = await presignUrl(tok, { operation: "get", pathname, access: "private" });
    await kv.set(K.sig(pathname), presignedUrl, { ex: SIG_TTL_S }).catch(() => {});
    return presignedUrl;
  } catch { return null; }
}
/** Link firmati per tanti file: una sola lettura KV per quelli già pronti, firma in parallelo per gli altri. */
async function signAll(paths) {
  const uniq = [...new Set(paths.filter((p) => isUploadPathname(p)))];
  if (!uniq.length || !blobConfigured()) return {};
  const cached = await kv.mget(...uniq.map(K.sig)).catch(() => uniq.map(() => null));
  const urls = await Promise.all(uniq.map((p, i) => cached[i] || signedUrl(p)));
  return Object.fromEntries(uniq.map((p, i) => [p, urls[i]]));
}

// ── Lato app (SMM) ─────────────────────────────────────────────────────────
export async function createRequest(input, by, now = Date.now()) {
  const { data, errors } = sanitizeRequest(input, { newId: shotId, now });
  if (errors.length) return { ok: false, status: 422, error: errors[0], errors };
  const token = hex();
  await putText({ token, ...data, createdBy: by || null, createdAt: now, updatedAt: now, expiresAt: expiresFor(data.deadline) });
  await kv.zadd(K.index, { score: now, member: token });
  return { ok: true, token, shots: data.shots.map((s) => s.id) };
}

export async function updateRequest(token, input, by, now = Date.now()) {
  if (!validToken(token)) return { ok: false, status: 404, error: "Richiesta non trovata." };
  const lock = hex();
  if (!(await kv.set(K.lock(token), lock, { nx: true, ex: 20 }))) return { ok: false, status: 409, error: "Qualcun altro sta salvando questa richiesta: riprova tra qualche secondo." };
  try {
    const rec = await getRecord(token);
    if (!rec) return { ok: false, status: 404, error: "Richiesta non trovata." };
    if (input?.baseUpdatedAt && Number(input.baseUpdatedAt) !== Number(rec.updatedAt)) return { ok: false, status: 409, error: "Nel frattempo qualcun altro ha modificato questa richiesta: chiudi, riaprila e rifai le modifiche." };
    const { data, errors } = sanitizeRequest(input, { existing: rec, newId: shotId, now });
    if (errors.length) return { ok: false, status: 422, error: errors[0], errors };
    const taken = (list) => ({ ok: false, status: 409, error: `La ripresa «${list[0].title}» ha già dei file della modella: non si può togliere.` });
    const blocked = removedShotsWithTakes(rec, data.shots, await listFiles(token));
    if (blocked.length) return taken(blocked);
    const keep = new Set(data.shots.map((s) => s.id));
    const gone = rec.shots.filter((s) => !keep.has(s.id));
    await putText({ ...rec, ...data, updatedAt: Math.max(now, Number(rec.updatedAt || 0) + 1), updatedBy: by || null, expiresAt: Math.max(Number(rec.expiresAt || 0), expiresFor(data.deadline)) });
    // un file arrivato mentre si salvava: la ripresa torna com'era, il file non si perde
    const late = gone.length ? removedShotsWithTakes(rec, data.shots, await listFiles(token)) : [];
    if (late.length) { await putText(rec); return taken(late); }
    if (gone.length) {
      await kv.hdel(K.media(token), ...gone.flatMap((s) => [`${s.id}:ref`, `${s.id}:voce`]));
      await removeBlobs(gone.flatMap((s) => [s.ref?.pathname, s.voice?.pathname]));
    }
    const now2 = await getRecord(token);
    if (now2) await rearmNotice(now2, await listFiles(token));
    return { ok: true };
  } finally {
    if ((await kv.get(K.lock(token)).catch(() => null)) === lock) await kv.del(K.lock(token)).catch(() => {});
  }
}

export async function markSent(token, now = Date.now()) {
  if (!(await getRecord(token))) return { ok: false, status: 404, error: "Richiesta non trovata." };
  await kv.hsetnx(K.meta(token), "sentAt", now);
  return { ok: true };
}

/** Lei sa com'è andata: il giro di giudizi è chiuso. */
export async function markTold(token, now = Date.now()) {
  if (!(await getRecord(token))) return { ok: false, status: 404, error: "Richiesta non trovata." };
  await kv.hset(K.meta(token), { toldAt: now });
  return { ok: true };
}

/**
 * Segna passati al montaggio i file approvati che chi segna ha davanti (`paths`): uno approvato nel
 * frattempo da un'altra persona resta da montare, perché nessuno l'ha scaricato.
 */
export async function markTaken(token, by, paths, now = Date.now()) {
  const [rec, files] = await Promise.all([getRecord(token), listFiles(token)]);
  if (!rec) return { ok: false, status: 404, error: "Richiesta non trovata." };
  const good = approvedFiles(rec, files).filter((f) => (Array.isArray(paths) ? paths.includes(f.pathname) : false));
  if (!good.length) return { ok: false, status: 409, error: "Non ci sono file approvati." };
  await kv.hset(K.taken(token), Object.fromEntries(good.map((f) => [f.pathname, JSON.stringify({ at: now, by: by || null })])));
  return { ok: true, n: good.length };
}

const approvedFiles = (rec, files) => rec.shots.flatMap((s) => approvedTakes(takesOf(files, s.id), rec.reviews?.[s.id]));

function summary(rec, files, takenH, now) {
  const st = requestState(rec, files);
  const good = approvedFiles(rec, files);
  const judged = Object.values(rec.reviews || {}).flat().reduce((m, r) => Math.max(m, Number(r.at) || 0), 0);
  return {
    token: rec.token, creator: rec.creator, title: rec.title, deadline: rec.deadline,
    deadlineText: deadlineText(rec.deadline, now), late: isLate(rec, st.counts, now),
    state: st.state, counts: st.counts, total: st.total, delivered: st.delivered,
    createdAt: rec.createdAt, updatedAt: rec.updatedAt, sentAt: rec.sentAt, openedAt: rec.openedAt, lastSeenAt: rec.lastSeenAt, toldAt: rec.toldAt,
    // guardato tutto, con un giudizio che lei non conosce ancora
    toTell: judged > (rec.toldAt || 0) && !st.counts.da_vedere && (st.counts.da_rifare > 0 || st.state === "approvata"),
    lastUploadAt: files.filter((f) => f.kind === "take").reduce((m, f) => Math.max(m, Number(f.at) || 0), 0) || null,
    approved: good.length, toEdit: good.filter((f) => !takenH?.[f.pathname]).length,
    link: linkState(rec, now),
  };
}

export async function listRequests(now = Date.now()) {
  const tokens = (await kv.zrange(K.index, 0, -1, { rev: true })) || [];
  if (!tokens.length) return [];
  const recs = await kv.mget(...tokens.map(K.rec));
  const rest = await Promise.all(tokens.map((t) => Promise.all([listFiles(t), kv.hgetall(K.taken(t)), ...overlays(t)])));
  return tokens.map((t, i) => {
    const [files, takenH, ...over] = rest[i];
    const r = assemble(parse(recs[i]), ...over);
    return r ? summary(r, files, takenH, now) : null;
  }).filter(Boolean);
}

/** Tutto per la pagina dell'app: riprese con file firmati, giudizi, quanti giri restano. */
export async function getForApp(token, now = Date.now()) {
  const [rec, files, takenH] = await Promise.all([getRecord(token), listFiles(token), kv.hgetall(K.taken(token))]);
  if (!rec) return null;
  const urls = await signAll([...rec.shots.flatMap((s) => [s.ref?.pathname, s.voice?.pathname]), ...files.map((f) => f.pathname)]);
  const shots = rec.shots.map((s, i) => {
    const reviews = rec.reviews?.[s.id] || [];
    const takes = takesOf(files, s.id);
    const state = shotState(takes, reviews);
    const last = lastReview(reviews);
    const good = new Set(approvedTakes(takes, reviews).map((t) => t.pathname));
    return {
      ...s, n: i + 1, state, redoNote: state === "da_rifare" ? last?.note || "" : "", redoUsed: redoCount(reviews),
      ref: s.ref ? { ...s.ref, family: familyOf(s.ref.contentType), url: urls[s.ref.pathname] || null } : null,
      voice: s.voice ? { ...s.voice, url: urls[s.voice.pathname] || null } : null,
      reviews: reviews.map((r) => ({ verdict: r.verdict, note: r.note || "", at: r.at })),
      takes: takes.map((t) => ({ pathname: t.pathname, at: t.at, size: t.size, family: familyOf(t.contentType), url: urls[t.pathname] || null, new: !isJudged(t, reviews), approved: good.has(t.pathname), taken: Boolean(takenH?.[t.pathname]) })),
    };
  });
  return { ...summary(rec, files, takenH, now), note: rec.note, shots, createdBy: rec.createdBy, uploads: blobConfigured() };
}

export async function deleteRequest(token) {
  const rec = await getRecord(token);
  if (!rec) return false;
  // prima sparisce la richiesta, poi si leggono i file: un caricamento che si conferma adesso la trova
  // sparita e si ripulisce da sé (confirmUpload)
  await Promise.all([kv.del(K.rec(token)), kv.zrem(K.index, token)]);
  const files = await listFiles(token);
  await removeBlobs([...files.map((f) => f.pathname), ...rec.shots.flatMap((s) => [s.ref?.pathname, s.voice?.pathname])]);
  await Promise.all([K.files, K.slots, K.reviews, K.media, K.meta, K.taken].map((k) => kv.del(k(token))));
  return true;
}

/**
 * Approva o chiede di rifare una ripresa. `seen` = i file nuovi che chi giudica ha davanti: se ne è
 * arrivato un altro (o la modella ne ha tolto uno) il giudizio è rifiutato e si guarda prima.
 */
export async function reviewShot(token, sid, verdict, note, by, seen, now = Date.now()) {
  const [rec, files] = await Promise.all([getRecord(token), listFiles(token)]);
  if (!rec) return { ok: false, status: 404, error: "Richiesta non trovata." };
  if (!SHOT_ID_RE.test(String(sid || "")) || !rec.shots.some((s) => s.id === sid)) return { ok: false, status: 404, error: "Ripresa non trovata." };
  const reviews = rec.reviews?.[sid] || [];
  const takes = takesOf(files, sid);
  const allowed = reviewAllowed(shotState(takes, reviews), verdict, reviews);
  if (!allowed.ok) return { ok: false, status: 409, error: allowed.error };
  if (!sawEverything(takes, reviews, seen)) return { ok: false, status: 409, error: "I file di questa ripresa sono appena cambiati: guardali e poi decidi." };
  const clean = sanitizeReviewNote(note);
  if (verdict === "redo" && !clean) return { ok: false, status: 422, error: "Scrivi cosa rifare: la modella vede questa nota." };
  const field = `${sid}:${reviews.length}`;
  const paths = takes.map((t) => t.pathname);
  const won = await kv.hsetnx(K.reviews(token), field, JSON.stringify({ verdict, note: clean, at: now, by: by || null, takes: paths }));
  if (!won) return { ok: false, status: 409, error: "Qualcun altro ha appena giudicato questa ripresa: ricarica la pagina." };
  // se nel frattempo la modella ha tolto uno di quei file, il giudizio non vale
  const still = new Set((await listFiles(token)).map((f) => f.pathname));
  if (!paths.every((p) => still.has(p))) {
    await kv.hdel(K.reviews(token), field);
    return { ok: false, status: 409, error: "I file di questa ripresa sono appena cambiati: guardali e poi decidi." };
  }
  return { ok: true };
}

/** Toglie il riferimento o la nota vocale di una ripresa (lato app). */
export async function removeShotMedia(token, sid, kind) {
  if (kind !== "ref" && kind !== "voce") return { ok: false, status: 400, error: "Richiesta non valida." };
  const rec = await getRecord(token);
  const shot = rec?.shots.find((s) => s.id === sid);
  if (!shot) return { ok: false, status: 404, error: "Ripresa non trovata." };
  await kv.hdel(K.media(token), `${sid}:${kind}`);
  await removeBlobs(shot[kind === "ref" ? "ref" : "voice"]?.pathname);
  return { ok: true };
}

// ── Lato modella (il token è l'auth) ───────────────────────────────────────
const SEEN_EVERY_MS = 10 * 60 * 1000;
// `preview` = l'ha aperta chi lavora nell'app («Apri come la vede lei»): non è una visita della modella
export async function openForModel(token, { preview = false } = {}, now = Date.now()) {
  if (!validToken(token)) return { link: "invalid" };
  const [rec, files] = await Promise.all([getRecord(token), listFiles(token)]);
  const link = linkState(rec, now);
  if (link === "invalid") return { link };
  if (link === "expired") return { link, title: rec.title };
  const visit = [];
  if (!preview && !rec.openedAt) visit.push(kv.hsetnx(K.meta(token), "openedAt", now));
  if (!preview && (!rec.lastSeenAt || now - rec.lastSeenAt > SEEN_EVERY_MS)) visit.push(kv.hset(K.meta(token), { lastSeenAt: now }));
  const shots = publicShots(rec, files);
  const [, urls] = await Promise.all([
    Promise.all(visit),
    signAll(shots.flatMap((s) => [s.ref?.pathname, s.voice?.pathname, ...s.takes.map((t) => t.pathname)])),
  ]);
  const withUrls = shots.map((s) => ({
    ...s,
    ref: s.ref ? { family: s.ref.family, url: urls[s.ref.pathname] || null } : null,
    voice: s.voice ? { url: urls[s.voice.pathname] || null } : null,
    takes: s.takes.map((t) => ({ ...t, url: urls[t.pathname] || null })),
  }));
  const st = requestState(rec, files);
  return {
    link, title: rec.title, creatorName: rec.creator?.name || "", note: rec.note || "",
    deadline: rec.deadline, deadlineText: deadlineText(rec.deadline, now),
    state: st.state, counts: st.counts, total: st.total, delivered: st.delivered,
    shots: withUrls, uploads: blobConfigured(),
  };
}

function linkError(link) {
  if (link === "expired") return { status: 410, error: "Questo link è scaduto. Chiedine uno nuovo a chi te l'ha mandato." };
  return { status: 404, error: "Link non valido." };
}

/** Toglie una ripresa della modella finché nessuno l'ha guardata. */
export async function removeTake(token, pathname, now = Date.now()) {
  const rec = await getRecord(token);
  const link = linkState(rec, now);
  if (link !== "open") return { ok: false, ...linkError(link) };
  if (!isUploadPathname(pathname) || kindOfPathname(pathname) !== "take") return { ok: false, status: 400, error: "Richiesta non valida." };
  const meta = parse(await kv.hget(K.files(token), pathname));
  if (!meta) return { ok: false, status: 404, error: "File non trovato." };
  if (!takeRemovable({ pathname, ...meta }, rec.reviews?.[meta.shotId])) return { ok: false, status: 409, error: "Questo file è già stato guardato: non si può più togliere." };
  await kv.hdel(K.files(token), pathname);
  // se proprio adesso qualcuno l'ha giudicato, il file torna al suo posto
  const after = await getRecord(token);
  if (after && !takeRemovable({ pathname, ...meta }, after.reviews?.[meta.shotId])) {
    await kv.hset(K.files(token), { [pathname]: JSON.stringify(meta) });
    return { ok: false, status: 409, error: "Questo file è già stato guardato: non si può più togliere." };
  }
  await removeBlobs(pathname);
  if (after) await rearmNotice(after, await listFiles(token));
  return { ok: true };
}

// ── Avviso «ha caricato tutto»: uno per giro, e di nuovo se la richiesta torna incompleta
const giroOf = (rec) => Object.values(rec.reviews || {}).reduce((n, list) => n + redoCount(list), 0);
async function rearmNotice(rec, files) {
  if (requestState(rec, files).state === "consegnata") return;
  await kv.hdel(K.meta(rec.token), `notice:${giroOf(rec)}`).catch(() => {});
}

// ── Caricamenti (comuni ai due lati) ───────────────────────────────────────
// side: "modella" (solo riprese, col link aperto) | "app" (solo riferimento e nota vocale)
const KINDS_BY_SIDE = { modella: ["take"], app: ["ref", "voce"] };

/** Passo 1: dove caricare. Il pathname lo decide il server (casuale) e resta legato alla richiesta. */
export async function requestSlot(token, { kind, shotId: sid, contentType, size } = {}, side, now = Date.now()) {
  const rec = await getRecord(token);
  if (side === "modella") {
    const link = linkState(rec, now);
    if (link !== "open") return { ok: false, ...linkError(link) };
  } else if (!rec) return { ok: false, status: 404, error: "Richiesta non trovata." };
  if (!KINDS_BY_SIDE[side]?.includes(kind)) return { ok: false, status: 400, error: "Caricamento non previsto." };
  if (!blobConfigured()) return { ok: false, status: 503, error: "Il caricamento non è attivo in questo momento. Riprova più tardi." };
  const shot = rec.shots.find((s) => s.id === sid);
  if (!shot) return { ok: false, status: 404, error: "Ripresa non trovata: ricarica la pagina." };
  const bad = checkUploadRequest({ kind, contentType, size });
  if (bad) return { ok: false, ...bad };
  let name = "";
  if (kind === "take") {
    const files = await listFiles(token);
    const takes = takesOf(files, sid);
    name = takeName(rec, shot, takes.length + 1);
    const up = canUpload(shotState(takes, rec.reviews?.[sid]), takes.filter((t) => takeRemovable(t, rec.reviews?.[sid])).length);
    if (!up.ok) return { ok: false, status: 409, error: up.error };
  }
  const n = await kv.incr(K.slots(token));
  if (n === 1) await kv.expire(K.slots(token), 120 * 86400);
  if (n > MAX_SLOTS_PER_TOKEN) return { ok: false, status: 429, error: "Troppi caricamenti. Scrivi a chi ti ha mandato il link." };
  const pathname = newUploadPathname(hex(), kind, contentType, name);
  await kv.set(K.slot(pathname), { token, kind, shotId: sid, contentType, side, at: now }, { ex: UPLOAD_SLOT_TTL_S });
  return { ok: true, pathname };
}

/** Passo 2 (onBeforeGenerateToken): il token del Blob esiste solo per uno slot di questa richiesta. */
export async function authorizeBlobUpload(token, pathname, side, now = Date.now()) {
  if (!isUploadPathname(pathname)) return { error: { status: 400, error: "Caricamento non valido." } };
  const rec = await getRecord(token);
  if (side === "modella") {
    const link = linkState(rec, now);
    if (link !== "open") return { error: linkError(link) };
  } else if (!rec) return { error: { status: 404, error: "Richiesta non trovata." } };
  const slot = await kv.get(K.slot(pathname));
  if (!slot || slot.token !== token || slot.side !== side) return { error: { status: 403, error: "Caricamento non autorizzato." } };
  return {
    options: {
      allowedContentTypes: [slot.contentType],
      maximumSizeInBytes: MAX_BYTES[slot.kind],
      addRandomSuffix: false,
      allowOverwrite: false,
      validUntil: now + UPLOAD_SLOT_TTL_S * 1000,
    },
  };
}

async function firstBytes(pathname, n = 64) {
  const { get } = await sdk();
  const r = await get(pathname, { access: "private", useCache: false, headers: { Range: `bytes=0-${n - 1}` } });
  if (!r?.stream) return null;
  const reader = r.stream.getReader();
  const chunks = [];
  let total = 0;
  while (total < n) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    total += value.length;
  }
  await reader.cancel().catch(() => {});
  return Buffer.concat(chunks.map((c) => Buffer.from(c))).subarray(0, n);
}

/**
 * Passo 3: il browser dice «caricato». Si controlla che il file ci sia, quanto pesa e cosa contiene
 * davvero (i primi byte), poi lo si registra. Ritorna { justDelivered } quando con questo file la
 * modella ha caricato TUTTE le riprese (per l'avviso).
 */
export async function confirmUpload(token, pathname, side, now = Date.now()) {
  if (!isUploadPathname(pathname)) return { ok: false, status: 400, error: "Richiesta non valida." };
  const slot = await kv.get(K.slot(pathname));
  if (!slot || slot.token !== token || slot.side !== side) {
    // la conferma era già riuscita e si è persa la risposta: chi la ripete riceve lo stesso sì
    const saved = side === "modella"
      ? parse(await kv.hget(K.files(token), pathname))
      : Object.values((await kv.hgetall(K.media(token))) || {}).map(parse).find((m) => m?.pathname === pathname);
    const done = kindOfPathname(pathname) === "take" ? side === "modella" && saved : side === "app" && saved;
    if (done) return { ok: true, file: { pathname, ...done }, justDelivered: false };
    return { ok: false, status: 404, error: "Caricamento non trovato: riprova." };
  }
  let meta;
  try { const { head } = await sdk(); meta = await head(pathname); }
  catch (e) {
    // «non c'è» è un rifiuto; un inciampo dello spazio file no: chi ha caricato deve poter ripetere
    if (!/does not exist|not found/i.test(String(e?.message || ""))) return { ok: false, status: 502, error: "Non riesco a leggere il file appena caricato. Riprova tra poco." };
    meta = null;
  }
  if (!meta?.size) return { ok: false, status: 404, code: "missing", error: "Il file non è arrivato: riprova." };
  if (meta.size > MAX_BYTES[slot.kind]) { await Promise.all([removeBlobs(pathname), kv.del(K.slot(pathname))]); return { ok: false, status: 413, error: "File troppo grande." }; }
  let bytes = null;
  try { bytes = await firstBytes(pathname); } catch { bytes = null; }
  if (!bytes) return { ok: false, status: 502, error: "Non riesco a leggere il file appena caricato. Riprova tra poco." };
  if (!sniffMatches(sniffMedia(bytes), slot.contentType)) {
    await Promise.all([removeBlobs(pathname), kv.del(K.slot(pathname))]);
    return { ok: false, status: 415, error: slot.kind === "voce" ? "Questo non sembra un audio." : "Questo file non sembra un video o una foto: riprova dalla galleria." };
  }
  const gone = async (error) => {
    await Promise.all([removeBlobs(pathname), kv.del(K.slot(pathname))]);
    return { ok: false, status: 404, error };
  };
  // l'ora è quella in cui il file si registra, non quella in cui si è cominciato a controllarlo
  const file = { kind: slot.kind, shotId: slot.shotId, contentType: slot.contentType, size: meta.size, at: Date.now() };

  if (slot.kind === "take") {
    await kv.hset(K.files(token), { [pathname]: JSON.stringify(file) });
    const [rec, files] = await Promise.all([getRecord(token), listFiles(token)]);
    if (!rec?.shots.some((s) => s.id === slot.shotId)) {
      await kv.hdel(K.files(token), pathname);
      return gone(rec ? "Questa ripresa è stata tolta: ricarica la pagina." : "Richiesta non trovata.");
    }
    let justDelivered = false;
    if (requestState(rec, files).state === "consegnata") {
      // un avviso solo per giro, anche se gli ultimi due file arrivano insieme
      justDelivered = Boolean(await kv.hsetnx(K.meta(token), `notice:${giroOf(rec)}`, Date.now()));
    }
    // per ultimo: se qualcosa si ferma prima, chi ripete la conferma rifà tutto il giro, avviso compreso
    await kv.del(K.slot(pathname)).catch(() => {});
    return { ok: true, file: { pathname, ...file }, justDelivered };
  }
  const field = `${slot.shotId}:${slot.kind}`;
  const old = parse(await kv.hget(K.media(token), field))?.pathname;
  await kv.hset(K.media(token), { [field]: JSON.stringify({ pathname, contentType: slot.contentType, size: meta.size, at: file.at }) });
  await kv.del(K.slot(pathname));
  const rec = await getRecord(token);
  if (!rec?.shots.some((s) => s.id === slot.shotId)) {
    await kv.hdel(K.media(token), field);
    return gone(rec ? "Questa ripresa è stata tolta: ricarica la pagina." : "Richiesta non trovata.");
  }
  if (old && old !== pathname) await removeBlobs(old);
  return { ok: true, file: { pathname, ...file } };
}

/** Caricamento annullato: se il file era già arrivato si toglie. Un file registrato non si tocca. */
export async function discardUpload(token, pathname, side) {
  if (!isUploadPathname(pathname)) return { ok: false, status: 400, error: "Richiesta non valida." };
  const slot = await kv.get(K.slot(pathname));
  if (!slot || slot.token !== token || slot.side !== side) return { ok: false, status: 404, error: "Caricamento non trovato." };
  if (slot.kind !== "take" || (await kv.hget(K.files(token), pathname))) return { ok: false, status: 409, error: "Questo file è già registrato." };
  await kv.del(K.slot(pathname));
  await removeBlobs(pathname);
  return { ok: true };
}

/** Girato approvato di una creator non ancora passato al montaggio (per la scrivania di Editing). */
export async function girato(creatorName) {
  const key = slugify(creatorName);
  return (await listRequests()).filter((r) => r.toEdit > 0 && slugify(r.creator?.name) === key)
    .map((r) => ({ token: r.token, title: r.title, toEdit: r.toEdit, lastUploadAt: r.lastUploadAt }));
}

export { UPLOAD_TYPES };
