// Trend delle salary — logica pura (30/11/2026). Test: tests/salary-reels.mjs
//
// Richiesta di Nicholas: «uno strumento con la stessa logica del Trend Finder di CreatorsPro, ma per
// le salary che tracciamo». Una bacheca di reel ordinati per punteggio, con copertina, video e filtri,
// sugli account del Radar salary: le nostre (magazzino, ogni notte) e quelle delle altre agenzie
// (Apify, ogni notte). Stessi campi dalle due fonti: è lo stesso formato grezzo di Instagram.
//
// Il punteggio NON è quello di CreatorsPro (che non è pubblicato). Ricostruito sui suoi dati del
// 30/11 (617 reel, trendfinder.scores_7d) pesa soprattutto view su follower, poi view, like e commenti,
// e scende con l'età. Qui la prima voce cambia: le salary vivono di account da poche centinaia di
// follower, dove «view su follower» premia chiunque. Al suo posto: quante volte il reel batte il
// SOLITO del suo account.

export const REELS_VERSION = "salreels-1";
export const SHOW_DAYS = 31;      // reel in bacheca
export const BASE_DAYS = 60;      // reel letti per sapere il solito
export const BASE_MIN_AGE = 3;    // il solito si misura su reel di almeno 3 giorni
export const MIN_BASE = 5;        // sotto i 5 reel il solito non si dice
export const BASE_FLOOR = 300;    // un account da 20 view a reel non fa «50 volte» con 1.000 view
export const PERIODS = { 2: "2 giorni", 7: "7 giorni", 30: "30 giorni" };
export const PAGE_SIZE = 40;
const DAY = 86400000;

const num = (v) => {
  if (v == null || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};
const str = (v, n) => (v == null ? "" : String(v).slice(0, n));
const get = (o, path) => path.split(".").reduce((x, k) => (x == null ? x : x[k]), o);

/** Impronta visiva di Instagram (100 numeri) → 100 byte in base64, già normalizzata. */
export function packEmbed(e) {
  let a = e;
  if (typeof a === "string") { try { a = JSON.parse(a); } catch { return null; } }
  if (!Array.isArray(a) || a.length < 50) return null;
  const n = Math.sqrt(a.reduce((s, x) => s + x * x, 0));
  if (!(n > 0)) return null;
  return globalThis.Buffer.from(Int8Array.from(a, (x) => Math.max(-127, Math.min(127, Math.round((x / n) * 254)))).buffer).toString("base64");
}
function unpackEmbed(b64) {
  const b = globalThis.Buffer.from(b64, "base64");
  const a = new Int8Array(b.buffer, b.byteOffset, b.length);
  let n = 0;
  for (let i = 0; i < a.length; i++) n += a[i] * a[i];
  return { a, n: Math.sqrt(n) || 1 };
}

/**
 * Un reel (riga del magazzino o dell'attore Apify: stesso formato) → { reel, media }.
 * reel = la parte piccola che resta in archivio; media = i link a tempo di copertina e video.
 */
export function parseReel(it) {
  const c = str(it?.code, 24);
  const at = num(it?.taken_at);
  const u = str(get(it, "user.username") ?? it?.u, 40).toLowerCase();
  if (!c || !at || !u) return null;
  const v = num(it.ig_play_count) ?? num(it.play_count);
  const co = Array.isArray(it.coauthor_producers) ? it.coauthor_producers.map((x) => str(x?.username, 40).toLowerCase()).filter((x) => x && x !== u)
    : str(it.coauthors, 200).split(",").map((x) => x.trim().toLowerCase()).filter((x) => x && x !== u);
  const title = get(it, "clips_metadata.music_info.music_asset_info.title") ?? it.music ?? null;
  const reel = {
    c, u, at: at * 1000,
    v, l: num(it.like_count), m: num(it.comment_count), sh: num(it.share_count), sv: num(it.save_count),
    d: num(it.video_duration) != null ? Math.round(num(it.video_duration) * 100) / 100 : null,
    t: str(get(it, "caption.text") ?? it.cap, 220).trim(),
  };
  if (title) reel.mu = str(title, 80);
  if (co.length) reel.co = co.slice(0, 3);
  if (it.is_pinned === true || it.is_pinned === "true") reel.pin = 1;
  const e = packEmbed(it.xray_visual_2025_100d_embed ?? it.emb);
  if (e) reel.e = e;
  return { reel, media: { p: it.thumbnail_url || null, v: it.video_url || null } };
}

/** Quando scade un link di Instagram (parametro oe, esadecimale). null se non lo dice. */
export function linkExpiry(url) {
  const m = /[?&]oe=([0-9a-f]+)/i.exec(url || "");
  return m ? parseInt(m[1], 16) * 1000 : null;
}

const median = (xs) => {
  if (!xs.length) return null;
  const a = [...xs].sort((x, y) => x - y), i = a.length >> 1;
  return a.length % 2 ? a[i] : Math.round((a[i - 1] + a[i]) / 2);
};

/** Il solito di ogni account: view mediane dei reel di 3-60 giorni, fissati e collab esclusi. */
export function baselines(reels, now) {
  const by = new Map();
  for (const r of reels) {
    const age = (now - r.at) / DAY;
    if (r.pin || r.co || r.v == null || age < BASE_MIN_AGE || age > BASE_DAYS) continue;
    if (!by.has(r.u)) by.set(r.u, []);
    by.get(r.u).push(r.v);
  }
  const out = new Map();
  for (const [u, vs] of by) if (vs.length >= MIN_BASE) out.set(u, { base: median(vs), n: vs.length });
  return out;
}

/**
 * Lo stesso video ripubblicato (su altri account della rete, o due volte sullo stesso): impronta visiva
 * quasi uguale E durata uguale. Soglie controllate a occhio su copertine vere (30/11/2026): sotto 0,975
 * entrano inquadrature simili di video diversi. Ritorna code → id del gruppo (solo gruppi da 2+).
 */
export const COPY_COS = 0.975;
export const COPY_COS_SURE = 0.992;
export const COPY_DUR = 0.12;
export function groupCopies(reels) {
  const list = reels.filter((r) => r.e && r.d != null).map((r) => ({ c: r.c, d: r.d, ...unpackEmbed(r.e) })).sort((a, b) => a.d - b.d);
  const parent = new Map(list.map((x) => [x.c, x.c]));
  const find = (x) => { while (parent.get(x) !== x) { parent.set(x, parent.get(parent.get(x))); x = parent.get(x); } return x; };
  for (let i = 0; i < list.length; i++) {
    for (let j = i + 1; j < list.length && list[j].d - list[i].d <= 1; j++) {
      const A = list[i], B = list[j];
      let s = 0;
      for (let k = 0; k < A.a.length; k++) s += A.a[k] * B.a[k];
      const cos = s / (A.n * B.n);
      if (cos >= COPY_COS_SURE || (cos >= COPY_COS && B.d - A.d <= COPY_DUR)) parent.set(find(B.c), find(A.c));
    }
  }
  const groups = new Map();
  for (const x of list) { const g = find(x.c); if (!groups.has(g)) groups.set(g, []); groups.get(g).push(x.c); }
  const out = new Map();
  for (const members of groups.values()) {
    if (members.length < 2) continue;
    const id = [...members].sort()[0];
    for (const c of members) out.set(c, id);
  }
  return out;
}

const clamp1 = (x) => Math.max(0, Math.min(1, x));

/**
 * Punteggio grezzo 0-1. Tre voci in scala logaritmica:
 *   40% volte il solito dell'account (30 volte = pieno)
 *   35% view al giorno da quando è uscito (200 mila al giorno = pieno)
 *   25% reazioni al giorno: like + 3×commenti + 3×condivisioni + 3×salvataggi
 * Senza un solito (account con meno di 5 reel) le altre due si dividono il peso.
 */
export function rawScore(r, now) {
  // l'età si ferma all'ultima lettura: view lette 10 giorni fa non si dividono per i giorni di oggi
  const days = Math.max(1, (Math.min(now, r.ra || now) - r.at) / DAY);
  const v = clamp1(Math.log10(1 + (r.v || 0) / days) / Math.log10(200001));
  const react = (r.l || 0) + 3 * ((r.m || 0) + (r.sh || 0) + (r.sv || 0));
  const i = clamp1(Math.log10(1 + react / days) / Math.log10(50001));
  if (r.x == null) return (0.35 * v + 0.25 * i) / 0.6;
  const t = clamp1(Math.log(1 + r.x) / Math.log(31));
  return 0.4 * t + 0.35 * v + 0.25 * i;
}

/** Volte il solito dell'account (una cifra decimale), null senza solito. */
export function timesOver(v, base) {
  if (v == null || base == null) return null;
  return Math.round((v / Math.max(base, BASE_FLOOR)) * 10) / 10;
}

/** Arricchisce i reel: solito, volte il solito; la crescita dell'ultimo giorno resta solo se letta da poco. */
export const FRESH_H = 36;
export function enrich(reels, now) {
  const bases = baselines(reels, now);
  return reels.map((r) => {
    const b = bases.get(r.u);
    const old = r.ra != null && now - r.ra > FRESH_H * 3600000;
    return { ...r, base: b?.base ?? null, x: timesOver(r.v, b?.base ?? null), vd: old ? null : r.vd ?? null };
  });
}

/**
 * Fonde una lettura nuova nell'archivio di una fonte: i reel non più letti (più vecchi degli ultimi N)
 * restano coi numeri dell'ultima lettura; `vd` = view guadagnate dalla lettura di prima, se risale
 * a 12-60 ore prima (oltre non è «l'ultimo giorno»).
 */
export function mergeReads(old, fresh, { at, now = at }) {
  const by = new Map((old || []).filter((r) => now - r.at <= BASE_DAYS * DAY).map((r) => [r.c, r]));
  for (const r of fresh) {
    const p = by.get(r.c);
    const h = p?.ra ? (at - p.ra) / 3600000 : null;
    let vd = null;
    if (r.vd != null) vd = r.vd;
    else if (h != null && h < 12) vd = p.vd ?? null;
    else if (h != null && h <= 60 && p.v != null && r.v != null) vd = Math.max(0, Math.round(((r.v - p.v) / h) * 24));
    by.set(r.c, { ...r, ra: at, ...(vd != null ? { vd } : {}) });
  }
  return [...by.values()].filter((r) => now - r.at <= BASE_DAYS * DAY);
}

export const SORTS = {
  score: "Punteggio",
  x: "Volte il solito",
  v: "View",
  vd: "Crescita ultimo giorno",
  react: "Reazioni",
  sh: "Condivisioni",
  sv: "Salvataggi",
  at: "Più recenti",
};
const react = (r) => (r.l || 0) + (r.m || 0) + (r.sh || 0) + (r.sv || 0);
const KEY = { score: (r) => r.raw, x: (r) => r.x, v: (r) => r.v, vd: (r) => r.vd, react, sh: (r) => r.sh, sv: (r) => r.sv, at: (r) => r.at };

/** Filtri dalla richiesta (tutto testo) a valori puliti. */
export function parseFilters(p) {
  const g = (k) => (typeof p.get === "function" ? p.get(k) : p[k]);
  const pos = (k) => { const n = num(g(k)); return n != null && n > 0 ? n : null; };
  return {
    days: PERIODS[g("giorni")] ? Number(g("giorni")) : 7,
    side: ["nostra", "altra"].includes(g("chi")) ? g("chi") : null,
    model: str(g("modella"), 80) || null,
    q: str(g("cerca"), 60).trim().toLowerCase().replace(/^@/, "") || null,
    sort: SORTS[g("ordine")] ? g("ordine") : "score",
    asc: g("verso") === "su",
    minV: pos("view"), minX: pos("volte"), maxFol: pos("follower"),
    minD: pos("da"), maxD: pos("a"),
    copies: g("copie") === "tutte" ? "all" : "one",
    saved: g("salvati") === "1",
    page: Math.max(0, Math.floor(num(g("pagina")) || 0)),
  };
}

/** I filtri guardano ogni reel da solo, PRIMA di unire le copie: cercando un account si trovano i suoi. */
function passes(r, f, fol) {
  return (!f.side || r.side === f.side)
    && (!f.model || r.modelId === f.model)
    && (!f.q || r.u.includes(f.q) || (r.t || "").toLowerCase().includes(f.q) || (r.mu || "").toLowerCase().includes(f.q))
    && (f.minV == null || r.v >= f.minV)
    && (f.minX == null || (r.x != null && r.x >= f.minX))
    && (f.maxFol == null || (fol.get(r.u) != null && fol.get(r.u) <= f.maxFol))
    && (f.minD == null || (r.d != null && r.d >= f.minD))
    && (f.maxD == null || (r.d != null && r.d <= f.maxD));
}

/**
 * La bacheca: filtra, unisce le copie, dà il punteggio e ordina. `reels` già arricchiti, con
 * modelId/model/side/g. Il punteggio è relativo al periodo: 1000 = il migliore di quel periodo su
 * TUTTI gli account seguiti, così non cambia quando si filtra per modella. Nei salvati (periodi
 * diversi insieme) il punteggio non si mostra.
 */
export function board(reels, f, { now, savedCodes = new Set(), fol = new Map() } = {}) {
  const inPeriod = reels.filter((r) => r.v != null && (f.saved ? savedCodes.has(r.c) : now - r.at <= f.days * DAY));
  const scored = inPeriod.map((r) => ({ ...r, raw: rawScore(r, now) }));
  const top = scored.reduce((m, r) => Math.max(m, r.raw), 0) || 1;
  for (const r of scored) r.score = f.saved ? null : Math.round((r.raw / top) * 1000);

  const one = f.copies === "one" && !f.saved;
  const keyOf = (r) => (one && r.g) || r.c;
  const groups = new Map();
  for (const r of scored) { const k = keyOf(r); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(r); }
  const bestOf = (list) => list.reduce((b, r) => (r.raw > b.raw ? r : b));

  // conteggi del periodo, indipendenti dai filtri attivi. Un video conta una volta per lato e una
  // volta per OGNI modella che lo ha pubblicato.
  const counts = { tutte: 0, nostra: 0, altra: 0 };
  const models = new Map();
  for (const list of groups.values()) {
    const side = bestOf(list).side;
    counts.tutte++; counts[side] = (counts[side] || 0) + 1;
    for (const id of new Set(list.map((r) => r.modelId))) {
      const r = list.find((x) => x.modelId === id);
      const m = models.get(id) || { id, name: r.model, side: r.side, n: 0 };
      m.n++; models.set(id, m);
    }
  }

  const cards = [];
  for (const list of groups.values()) {
    const ok = list.filter((r) => passes(r, f, fol));
    if (!ok.length) continue;
    const head = bestOf(ok);
    const others = list.filter((r) => r.c !== head.c).sort((a, b) => b.v - a.v);
    cards.push({
      ...head,
      copies: others.slice(0, 30).map((r) => ({ c: r.c, u: r.u, v: r.v, at: r.at })),
      nCopies: list.length, nAcc: new Set(list.map((r) => r.u)).size, vTot: list.reduce((s, r) => s + r.v, 0),
    });
  }
  const key = KEY[f.sort];
  cards.sort((a, b) => {
    const x = key(a), y = key(b);
    if (x == null || y == null) return (x == null) - (y == null) || b.raw - a.raw; // senza dato in fondo
    return (f.asc ? x - y : y - x) || b.raw - a.raw;
  });
  return {
    counts, total: cards.length, reels: inPeriod.length,
    models: [...models.values()].sort((a, b) => (a.side === b.side ? 0 : a.side === "nostra" ? -1 : 1) || b.n - a.n),
    cards: cards.slice(f.page * PAGE_SIZE, (f.page + 1) * PAGE_SIZE),
    more: cards.length > (f.page + 1) * PAGE_SIZE,
  };
}
