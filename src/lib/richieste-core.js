// Richieste alla modella — logica pura (26/11/2026). Nessun import: la usano lib, API, pagine e test.
//
// Il pezzo PRIMA dell'Editing: la social media manager prepara una lista di riprese (ognuna col suo
// video di riferimento, cosa fare, outfit, frase da dire, nota vocale) con una scadenza; la modella
// apre un link dal telefono (niente app, niente account), gira e carica; la SMM guarda, approva o
// chiede di rifare. Studio di partenza: reports/richieste-modella-cp.html (Projects di CreatorsPro +
// prova pratica di Vocal Video, Billo, Filestage).
//
// Regole che vengono dallo studio e che qui non si rompono:
//   - riferimento PER RIPRESA e scadenza per chi gira: nessuno dei tre strumenti provati li ha
//   - lo stato si CALCOLA dai file e dai giudizi (in CP si cambia a mano ed è per questo che si ferma)
//   - si chiede di rifare solo ciò che è scritto nella richiesta, al massimo MAX_REDO giri per ripresa
//   - due esiti soli per ripresa: approvata o da rifare (con la nota)

export const TOKEN_RE = /^[a-f0-9]{32}$/;
export const SHOT_ID_RE = /^[a-f0-9]{8}$/;
export const MAX_SHOTS = 15;
export const MAX_TAKES_PER_SHOT = 8;
export const MAX_SLOTS_PER_TOKEN = 400;     // caricamenti chiesti (anche quelli falliti e ripresi)
export const MAX_REDO = 2;                   // giri di «da rifare» per ripresa
export const LINK_GRACE_DAYS = 21;           // il link resta aperto fino a 21 giorni dopo la scadenza
export const UPLOAD_SLOT_TTL_S = 6 * 3600;   // un video lungo dal telefono può metterci molto
export const DAY_MS = 86400e3;

export const TEXT = { title: 120, note: 1500, creatorName: 80, shotTitle: 90, what: 700, outfit: 240, line: 500, refLink: 500, reviewNote: 600 };

// Tipi ammessi per uso. take = ripresa della modella, ref = video/foto di riferimento, voce = nota vocale.
export const UPLOAD_TYPES = {
  take: { "video/mp4": "mp4", "video/quicktime": "mov", "video/x-m4v": "m4v", "video/webm": "webm", "image/jpeg": "jpg", "image/png": "png", "image/heic": "heic", "image/heif": "heif" },
  ref: { "video/mp4": "mp4", "video/quicktime": "mov", "video/x-m4v": "m4v", "video/webm": "webm", "image/jpeg": "jpg", "image/png": "png" },
  voce: { "audio/webm": "webm", "audio/mp4": "m4a", "audio/x-m4a": "m4a", "audio/mpeg": "mp3", "audio/ogg": "ogg", "audio/aac": "aac" },
};
export const MAX_BYTES = { take: 4 * 1024 ** 3, ref: 600 * 1024 ** 2, voce: 25 * 1024 ** 2 };
const KIND_LABEL = { take: "ripresa", ref: "riferimento", voce: "nota vocale" };

// Estensione → tipo, per i file del telefono che arrivano senza tipo (succede con alcuni video HEVC)
const EXT_TYPE = { mp4: "video/mp4", mov: "video/quicktime", m4v: "video/x-m4v", webm: "video/webm", jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", heic: "image/heic", heif: "image/heif", m4a: "audio/mp4", mp3: "audio/mpeg", ogg: "audio/ogg", aac: "audio/aac" };
// …o con un tipo che non dice niente (certi telefoni e gestori di file): vale l'estensione. Il contenuto
// vero si controlla comunque dopo, dai primi byte.
const GENERIC_TYPE = new Set(["", "application/octet-stream", "binary/octet-stream"]);
export function guessType(name, type) {
  const t = String(type || "").toLowerCase().split(";")[0].trim();
  if (!GENERIC_TYPE.has(t)) return t;
  const ext = String(name || "").toLowerCase().split(".").pop();
  return EXT_TYPE[ext] || "";
}

export const familyOf = (contentType) => {
  const t = String(contentType || "");
  return t.startsWith("video/") ? "video" : t.startsWith("image/") ? "photo" : t.startsWith("audio/") ? "audio" : null;
};

// ── Stati ──────────────────────────────────────────────────────────────────
export const SHOT_STATE = {
  da_girare: { model: "Da girare", app: "Da girare", order: 0 },
  da_rifare: { model: "Da rifare", app: "Da rifare", order: 1 },
  da_vedere: { model: "Caricata, la stiamo guardando", app: "Da guardare", order: 2 },
  approvata: { model: "Approvata", app: "Approvata", order: 3 },
};

export const REQUEST_STATE = {
  pronta: { label: "Pronta, non ancora mandata", order: 0 },
  inviata: { label: "Mandata", order: 1 },
  vista: { label: "Aperta dalla modella", order: 2 },
  in_corso: { label: "In corso", order: 3 },
  da_rifare: { label: "Da rifare", order: 4 },
  consegnata: { label: "Consegnata, da guardare", order: 5 },
  approvata: { label: "Approvata", order: 6 },
};

const ts = (x) => Number(x) || 0;

/** Le riprese di uno scatto, dalla più vecchia. */
export function takesOf(files = [], shotId) {
  return files.filter((f) => f && f.kind === "take" && f.shotId === shotId).sort((a, b) => ts(a.at) - ts(b.at));
}

export function lastReview(reviews = []) {
  return [...(reviews || [])].sort((a, b) => ts(a.at) - ts(b.at)).pop() || null;
}

export const redoCount = (reviews = []) => (reviews || []).filter((r) => r?.verdict === "redo").length;

/**
 * Questo file è già stato giudicato? Ogni giudizio porta l'elenco dei file che ha visto (`takes`):
 * un file arrivato mentre si stava approvando NON è nell'elenco e resta da guardare, qualunque ora
 * segni l'orologio. Senza elenco vale l'ora.
 */
export function isJudged(take, reviews = []) {
  return (reviews || []).some((r) => (Array.isArray(r?.takes) ? r.takes.includes(take?.pathname) : ts(take?.at) <= ts(r?.at)));
}

/** Chi giudica ha davanti tutti e soli i file nuovi? (se ne è arrivato un altro va guardato prima) */
export function sawEverything(takes = [], reviews = [], seen = []) {
  const fresh = takes.filter((t) => !isJudged(t, reviews)).map((t) => t.pathname).sort();
  const got = [...new Set((Array.isArray(seen) ? seen : []).map(String))].sort();
  return fresh.length === got.length && fresh.every((p, i) => p === got[i]);
}

/** I file buoni di una ripresa: quelli visti dall'approvazione, senza le versioni già rimandate indietro. */
export function approvedTakes(takes = [], reviews = []) {
  if (shotState(takes, reviews) !== "approvata") return [];
  const last = lastReview(reviews);
  const before = (reviews || []).filter((r) => r !== last);
  return takes.filter((t) => !isJudged(t, before));
}

/**
 * Stato di una ripresa, calcolato:
 *   nessun file                         → da girare (o da rifare se l'ultimo giudizio lo chiede)
 *   file non ancora giudicati           → da guardare
 *   ultimo giudizio «ok», niente dopo   → approvata
 *   ultimo giudizio «redo», niente dopo → da rifare
 */
export function shotState(takes = [], reviews = []) {
  const last = lastReview(reviews);
  if (takes.some((t) => !isJudged(t, reviews))) return "da_vedere";
  if (last?.verdict === "ok") return "approvata";
  if (last?.verdict === "redo") return "da_rifare";
  return "da_girare";
}

/** Il giudizio è ammesso? (stato della ripresa + tetto dei giri) */
export function reviewAllowed(state, verdict, reviews = []) {
  if (verdict !== "ok" && verdict !== "redo") return { ok: false, error: "Giudizio non valido." };
  if (state !== "da_vedere") return { ok: false, error: state === "approvata" ? "Questa ripresa è già approvata." : "Non c'è niente di nuovo da guardare in questa ripresa." };
  if (verdict === "redo" && redoCount(reviews) >= MAX_REDO) return { ok: false, error: `Hai già chiesto di rifarla ${MAX_REDO} volte: si approva così o se ne parla con lei.` };
  return { ok: true };
}

/**
 * La modella può ancora caricare su questa ripresa? `fresh` = i suoi file non ancora giudicati: quelli
 * già guardati non si possono togliere, contarli la chiuderebbe fuori proprio quando deve rifare.
 */
export function canUpload(state, fresh) {
  if (state === "approvata") return { ok: false, error: "Questa ripresa è già approvata." };
  if (fresh >= MAX_TAKES_PER_SHOT) return { ok: false, error: `Al massimo ${MAX_TAKES_PER_SHOT} file nuovi per ripresa: togline uno prima di caricarne un altro.` };
  return { ok: true };
}

/** Un file della modella si può togliere finché nessuno l'ha giudicato. */
export function takeRemovable(take, reviews = []) {
  return !isJudged(take, reviews);
}

/** Stato di tutta la richiesta, con i conteggi per stato. */
export function requestState(rec, files = []) {
  const shots = rec?.shots || [];
  const by = { da_girare: 0, da_rifare: 0, da_vedere: 0, approvata: 0 };
  let anyTake = false;
  for (const s of shots) {
    const tk = takesOf(files, s.id);
    if (tk.length) anyTake = true;
    by[shotState(tk, rec.reviews?.[s.id])]++;
  }
  const n = shots.length;
  let state;
  if (n && by.approvata === n) state = "approvata";
  else if (by.da_rifare) state = "da_rifare";
  else if (n && by.da_vedere + by.approvata === n) state = "consegnata";
  else if (anyTake) state = "in_corso";
  else if (rec?.openedAt) state = "vista";
  else if (rec?.sentAt) state = "inviata";
  else state = "pronta";
  return { state, counts: by, total: n, delivered: by.da_vedere + by.approvata };
}

/**
 * In ritardo: scadenza passata e c'è ancora una ripresa MAI caricata. Una ripresa da rifare non è un
 * ritardo: lei l'aveva consegnata, e il rifacimento non ha una scadenza sua.
 */
export function isLate(rec, counts, now = Date.now()) {
  return Boolean(rec?.deadline) && ts(rec.deadline) < now && (counts?.da_girare || 0) > 0;
}

export function linkState(rec, now = Date.now()) {
  if (!rec || !TOKEN_RE.test(String(rec.token || ""))) return "invalid";
  if (ts(rec.expiresAt) < now) return "expired";
  return "open";
}

export const expiresFor = (deadline) => ts(deadline) + LINK_GRACE_DAYS * DAY_MS;

// ── Scadenza in parole ─────────────────────────────────────────────────────
const TZ = "Europe/Rome";
function dayKey(ms, tz = TZ) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(ms));
}
const hhmm = (ms, tz = TZ) => new Intl.DateTimeFormat("it-IT", { timeZone: tz, hour: "2-digit", minute: "2-digit" }).format(new Date(ms));
const longDay = (ms, tz = TZ) => new Intl.DateTimeFormat("it-IT", { timeZone: tz, weekday: "long", day: "numeric", month: "long" }).format(new Date(ms));
const dayDiff = (a, b) => Math.round((Date.parse(`${a}T12:00:00Z`) - Date.parse(`${b}T12:00:00Z`)) / DAY_MS);

/**
 * La scadenza come la legge una persona: «entro oggi alle 18:00», «entro domani alle 18:00»,
 * «entro venerdì 28 novembre alle 18:00 · mancano 2 giorni», «scaduta da 3 ore», «scaduta da 2 giorni».
 */
export function deadlineText(deadline, now = Date.now(), tz = TZ) {
  const d = ts(deadline);
  if (!d) return { text: "senza scadenza", late: false, soon: false };
  if (d < now) {
    const h = Math.floor((now - d) / 3600e3);
    const days = dayDiff(dayKey(now, tz), dayKey(d, tz));
    const text = h < 24 && days <= 1 ? (h < 1 ? "scaduta da poco" : `scaduta da ${h} ${h === 1 ? "ora" : "ore"}`) : `scaduta da ${days} ${days === 1 ? "giorno" : "giorni"}`;
    return { text, late: true, soon: false };
  }
  const days = dayDiff(dayKey(d, tz), dayKey(now, tz));
  if (days === 0) return { text: `entro oggi alle ${hhmm(d, tz)}`, late: false, soon: true };
  if (days === 1) return { text: `entro domani alle ${hhmm(d, tz)}`, late: false, soon: true };
  return { text: `entro ${longDay(d, tz)} alle ${hhmm(d, tz)}`, left: `mancano ${days} giorni`, late: false, soon: false };
}

// ── Dati dal browser (lato app) ────────────────────────────────────────────
const clip = (s, n) => String(s ?? "").replace(/\s+$/g, "").replace(/^\s+/g, "").slice(0, n);
const oneLine = (s, n) => clip(String(s ?? "").replace(/[\r\n]+/g, " "), n);
export const slugify = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60);

export function isHttpUrl(s) {
  try { const u = new URL(String(s)); return u.protocol === "https:" || u.protocol === "http:"; } catch { return false; }
}

/**
 * Pulisce ciò che arriva dalla pagina dell'app. `existing` = la richiesta salvata (per tenere id,
 * file di riferimento e note vocali: quelli non li decide mai il browser). `newId()` = id casuale.
 * Ritorna { data, errors } — errors è vuoto se si può salvare.
 */
export function sanitizeRequest(input = {}, { existing = null, newId, now = Date.now() } = {}) {
  const errors = [];
  const creatorName = oneLine(input.creator?.name ?? input.creatorName, TEXT.creatorName);
  const creatorSlug = slugify(input.creator?.slug || creatorName);
  const title = oneLine(input.title, TEXT.title);
  const note = clip(input.note, TEXT.note);
  const deadline = Number(input.deadline);
  if (!creatorName) errors.push("Scegli per quale creator è la richiesta.");
  if (!title) errors.push("Dai un titolo alla richiesta (es. «Reel della settimana 48»).");
  if (!Number.isFinite(deadline) || deadline <= 0) errors.push("Metti una scadenza.");
  else if (!existing && deadline < now) errors.push("La scadenza è già passata.");
  else if (deadline > now + 120 * DAY_MS) errors.push("La scadenza è troppo lontana (massimo 4 mesi).");

  const old = new Map((existing?.shots || []).map((s) => [s.id, s]));
  const raw = Array.isArray(input.shots) ? input.shots.slice(0, MAX_SHOTS + 1) : [];
  if (raw.length > MAX_SHOTS) errors.push(`Al massimo ${MAX_SHOTS} riprese per richiesta.`);
  const seen = new Set();
  const shots = [];
  raw.slice(0, MAX_SHOTS).forEach((s, i) => {
    let id = SHOT_ID_RE.test(String(s?.id || "")) && old.has(s.id) ? s.id : null;
    if (!id || seen.has(id)) id = newId ? newId() : `${String(i).padStart(8, "0")}`;
    seen.add(id);
    const prev = old.get(id);
    const refLink = oneLine(s?.refLink, TEXT.refLink);
    const shot = {
      id,
      title: oneLine(s?.title, TEXT.shotTitle),
      what: clip(s?.what, TEXT.what),
      outfit: oneLine(s?.outfit, TEXT.outfit),
      line: clip(s?.line, TEXT.line),
      refLink: refLink && isHttpUrl(refLink) ? refLink : "",
      ref: prev?.ref || null,     // file caricati dall'app: li cambia solo la route dell'app
      voice: prev?.voice || null,
    };
    if (!shot.title) shot.title = `Ripresa ${i + 1}`; // il nome è comodo, non obbligatorio
    if (refLink && !shot.refLink) errors.push(`Il link di riferimento della ripresa ${i + 1} non è un indirizzo web.`);
    shots.push(shot);
  });
  if (!shots.length) errors.push("Aggiungi almeno una ripresa.");
  return { data: { creator: { slug: creatorSlug, name: creatorName }, title, note, deadline: Number.isFinite(deadline) ? deadline : null, shots }, errors };
}

/** Le riprese tolte che hanno già file della modella: non si possono togliere (si perderebbero). */
export function removedShotsWithTakes(existing, nextShots, files = []) {
  const keep = new Set((nextShots || []).map((s) => s.id));
  return (existing?.shots || []).filter((s) => !keep.has(s.id) && takesOf(files, s.id).length > 0);
}

export function sanitizeReviewNote(s) { return clip(s, TEXT.reviewNote); }

// ── File ───────────────────────────────────────────────────────────────────
const UPLOAD_PREFIX = "richieste/";
// `name` (facoltativo) è il nome con cui il file si scarica: «giulia-amici-reel-48-1-aggancio-v2.mov».
// Il pezzo casuale resta una cartella davanti: nessuno può indovinare l'indirizzo.
export function newUploadPathname(randomHex, kind, contentType, name = "") {
  const ext = UPLOAD_TYPES[kind]?.[contentType];
  if (!ext || !TOKEN_RE.test(String(randomHex || ""))) return null;
  const nice = slugify(name).replace(/-+$/, "");
  return nice ? `${UPLOAD_PREFIX}${kind}/${randomHex}/${nice}.${ext}` : `${UPLOAD_PREFIX}${kind}/${randomHex}.${ext}`;
}
// Il titolo si accorcia in mezzo, mai in fondo: il numero della settimana deve restare («…-48» e «…-49»
// altrimenti danno lo stesso nome di file).
function shortTitle(title, max = 18) {
  const s = slugify(title);
  if (s.length <= max) return s;
  const end = s.match(/-(\d{1,4})$/)?.[0] || "";
  return s.slice(0, max - end.length).replace(/-+$/, "") + end;
}
export const takeName = (rec, shot, version) => [slugify(rec?.creator?.name).slice(0, 18), shortTitle(rec?.title), (rec?.shots || []).findIndex((x) => x.id === shot?.id) + 1, slugify(shot?.title).slice(0, 14), `v${version}`].filter(Boolean).join("-");
export function isUploadPathname(p) {
  return typeof p === "string" && /^richieste\/(take|ref|voce)\/[a-f0-9]{32}(\/[a-z0-9-]{1,60})?\.(mp4|mov|m4v|webm|jpg|png|heic|heif|m4a|mp3|ogg|aac)$/.test(p);
}
export const kindOfPathname = (p) => (isUploadPathname(p) ? p.split("/")[1] : null);

/** Controlli di una richiesta di caricamento (oltre allo stato del link e della ripresa). */
export function checkUploadRequest({ kind, contentType, size }) {
  if (!UPLOAD_TYPES[kind]) return { status: 400, error: "Caricamento non previsto." };
  if (!UPLOAD_TYPES[kind][contentType]) {
    return { status: 415, error: kind === "voce" ? "Formato audio non letto." : kind === "take" ? "Carica un video o una foto dal telefono." : "Carica un video (mp4 o mov) o una foto." };
  }
  const n = Number(size);
  if (!(n > 0)) return { status: 400, error: "Il file è vuoto." };
  if (n > MAX_BYTES[kind]) return { status: 413, error: `File troppo grande per una ${KIND_LABEL[kind]} (massimo ${fmtBytes(MAX_BYTES[kind])}).` };
  return null;
}

/**
 * Cosa c'è davvero nei primi byte (non ci si fida del tipo dichiarato dal browser).
 * Ritorna la famiglia: video | photo | audio, oppure null se non è un formato atteso.
 */
export function sniffMedia(bytes) {
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes || []);
  if (b.length < 12) return null;
  const s = (i, n) => String.fromCharCode(...b.slice(i, i + n));
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "photo";
  if (b[0] === 0x89 && s(1, 3) === "PNG") return "photo";
  if (s(4, 4) === "ftyp") {
    const brand = s(8, 4);
    if (/^(heic|heix|hevc|hevx|mif1|msf1|heim|heis)$/.test(brand)) return "photo";
    if (/^(M4A |M4B |F4A )$/.test(brand)) return "audio";
    return "video"; // isom, mp41, mp42, qt  , M4V , 3gp…, avc1, dash…
  }
  if (b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3) return "webm"; // video o audio: decide il tipo dichiarato
  if (s(0, 4) === "OggS") return "audio";
  if (s(0, 3) === "ID3" || (b[0] === 0xff && (b[1] & 0xe0) === 0xe0)) return "audio";
  // .mov vecchi: l'atomo «ftyp» può mancare, c'è subito «moov»/«wide»/«mdat»
  if (/^(moov|wide|mdat|free|skip)$/.test(s(4, 4))) return "video";
  return null;
}

/** Il contenuto vero è compatibile col tipo dichiarato? */
export function sniffMatches(sniffed, contentType) {
  const fam = familyOf(contentType);
  if (!sniffed || !fam) return false;
  if (sniffed === "webm") return contentType === "video/webm" || contentType === "audio/webm";
  // l'audio registrato dal browser (Chrome, Safari) esce in un contenitore MP4 generico («isom»,
  // «mp42», «iso5»): i primi byte sono gli stessi di un video, decide il tipo dichiarato
  if (sniffed === "video" && (contentType === "audio/mp4" || contentType === "audio/x-m4a")) return true;
  return sniffed === fam;
}

export function fmtBytes(n) {
  const x = Number(n) || 0;
  if (x >= 1024 ** 3) return `${(x / 1024 ** 3).toFixed(x >= 10 * 1024 ** 3 ? 0 : 1).replace(".", ",")} GB`;
  if (x >= 1024 ** 2) return `${Math.round(x / 1024 ** 2)} MB`;
  return `${Math.max(1, Math.round(x / 1024))} KB`;
}

// ── Messaggio per WhatsApp (lo manda a mano la SMM) ────────────────────────
export function firstName(name) {
  return String(name || "").trim().split(/\s+/)[0] || "";
}

// Il link nei messaggi è quello della SUA pagina (/riprese/…), sempre lo stesso: non ne perde uno a settimana.
export function whatsappText(rec, link, now = Date.now()) {
  const n = rec?.shots?.length || 0;
  const someRef = (rec?.shots || []).filter((s) => s.ref || s.refLink).length;
  const dl = deadlineText(rec?.deadline, now);
  const hi = firstName(rec?.creator?.name);
  return [
    `Ciao${hi ? " " + hi : ""}! 🤍`,
    `Ecco le riprese di «${rec?.title || "questa settimana"}»: ${n} ${n === 1 ? "ripresa" : "riprese"}, ${someRef === 0 ? "con scritto cosa fare" : someRef === n ? `${n === 1 ? "" : "ognuna "}con il video di esempio e cosa fare` : "con scritto cosa fare e, dove c'è, il video di esempio"}.`,
    `Le trovi nella tua pagina e le carichi da lì, ${dl.late ? "appena puoi" : dl.text}:`,
    link,
  ].join("\n");
}

/** Messaggio quando si è finito di guardare: cosa rifare con le note, oppure che è tutto approvato. */
export function redoText(rec, link) {
  const todo = (rec?.shots || []).map((s, i) => ({ n: i + 1, title: s.title, state: s.state, note: s.redoNote || "" })).filter((s) => s.state === "da_rifare");
  const hi = firstName(rec?.creator?.name);
  const ciao = `Ciao${hi ? " " + hi : ""}! 🤍`;
  if (!todo.length) return [ciao, `Le riprese di «${rec?.title || "questa settimana"}» sono tutte approvate, grazie! ✨`].join("\n");
  return [
    ciao,
    `Ho guardato «${rec?.title || "le riprese"}»: ${todo.length === 1 ? "c'è una ripresa da rifare" : `ci sono ${todo.length} riprese da rifare`}.`,
    ...todo.map((s) => `${s.n}. ${s.title}${s.note ? `: ${s.note}` : ""}`),
    `La nuova versione la carichi sempre dalla tua pagina:`,
    link,
  ].join("\n");
}

/** Messaggio quando mancano ancora riprese. Il tono non mette fretta. */
export function remindText(rec, link, now = Date.now()) {
  const c = rec?.counts || {};
  const n = (c.da_girare || 0) + (c.da_rifare || 0);
  const dl = deadlineText(rec?.deadline, now);
  const hi = firstName(rec?.creator?.name);
  return [
    `Ciao${hi ? " " + hi : ""}! 🤍`,
    `Per «${rec?.title || "le riprese"}» ${n === 1 ? "manca ancora una ripresa" : `mancano ancora ${n} riprese`}${!c.da_girare ? "" : dl.late ? ": appena riesci" : `, ${dl.text}`}.`,
    `Le trovi nella tua pagina. Se qualcosa non ti è chiaro scrivimi qui:`,
    link,
  ].join("\n");
}

// ── Di chi è la mossa ──────────────────────────────────────────────────────
/**
 * Una riga sola: a chi tocca e cosa. `noi` = chi gestisce i social, `lei` = la modella, `fine`.
 * r = il riepilogo di una richiesta (summary in richieste.js).
 */
export function turnOf(r) {
  const c = r?.counts || {};
  const n = (x, one, many) => (x === 1 ? one : many.replace("%", x));
  if (c.da_vedere > 0) return { who: "noi", action: "guarda", text: n(c.da_vedere, "Una ripresa da guardare", "% riprese da guardare") };
  if (r?.toTell) return { who: "noi", action: "avvisa", text: c.da_rifare ? "Dille cosa rifare" : "Dille che è tutto approvato" };
  // finché lei ha ancora qualcosa da girare la mossa è sua: i file già buoni si scaricano comunque
  if (r?.toEdit > 0 && !c.da_girare && !c.da_rifare) return { who: "noi", action: "monta", text: n(r.toEdit, "Un file approvato da montare", "% file approvati da montare") };
  if (r?.state === "approvata") return { who: "fine", action: null, text: "Tutto approvato" };
  if (r?.state === "pronta") return { who: "noi", action: "manda", text: "Da mandare" };
  if (c.da_rifare > 0 && !c.da_girare) return { who: "lei", action: "rifare", text: n(c.da_rifare, "Sta rifacendo una ripresa", "Sta rifacendo % riprese") };
  const left = (c.da_girare || 0) + (c.da_rifare || 0);
  return { who: "lei", action: "girare", text: n(left, "Manca una ripresa", "Mancano % riprese") };
}

/** La creator a cui appartiene una richiesta: il nome senza accenti (lo slug può venire da elenchi diversi). */
export const creatorKey = (c) => slugify(c?.name || c);

/** Tutto ciò che riguarda una creator, in un oggetto per creator: prima chi aspetta noi, poi chi gira. */
export function groupByCreator(list = []) {
  const by = new Map();
  for (const r of list) {
    const key = creatorKey(r.creator);
    if (!key) continue;
    if (!by.has(key)) by.set(key, { key, name: r.creator.name, requests: [] });
    by.get(key).requests.push(r);
  }
  return [...by.values()].map((g) => {
    const turns = g.requests.map((r) => ({ r, t: turnOf(r) }));
    const first = ["guarda", "avvisa", "manda", "monta"];
    const noi = turns.filter((x) => x.t.who === "noi").sort((a, b) => first.indexOf(a.t.action) - first.indexOf(b.t.action)), lei = turns.filter((x) => x.t.who === "lei");
    const next = lei.map((x) => x.r.deadline).filter(Boolean).sort((a, b) => a - b)[0] || null;
    return { ...g, noi: noi.length, lei: lei.length, late: g.requests.some((r) => r.late), first: noi[0]?.t.text || lei[0]?.t.text || "Niente in corso", next };
  }).sort((a, b) => (b.noi > 0) - (a.noi > 0) || (b.late - a.late) || (a.next || Infinity) - (b.next || Infinity) || a.name.localeCompare(b.name, "it"));
}

// ── La pagina della modella (/riprese/[token]) ─────────────────────────────
/** Una richiesta che lei può vedere: mandata, aperta o già iniziata. Le bozze restano qui dentro. */
export const visibleToModel = (r) => Boolean(r?.sentAt || r?.openedAt || r?.lastUploadAt);

/** Cosa le mostriamo di una richiesta: niente stati nostri, niente chi ha fatto cosa. */
export function modelCard(r) {
  const c = r.counts || {};
  const todo = (c.da_girare || 0) + (c.da_rifare || 0);
  const what = c.da_rifare > 0 ? "redo" : c.da_girare > 0 ? (r.delivered > 0 ? "go_on" : "start") : c.da_vedere > 0 ? "wait" : "done";
  return {
    token: r.token, title: r.title, total: r.total, delivered: r.delivered, approved: c.approvata || 0, redo: c.da_rifare || 0, todo, what,
    deadline: r.deadline, deadlineText: r.deadlineText, late: r.late, open: r.link === "open",
    lastUploadAt: r.lastUploadAt || null,
  };
}

/** adesso = la prossima da fare; poi = le altre aperte; attesa = le stiamo guardando; fatte = approvate. */
export function modelHome(list = []) {
  const cards = list.filter(visibleToModel).map(modelCard);
  const todo = cards.filter((c) => c.todo > 0 && c.open).sort((a, b) => (b.redo > 0) - (a.redo > 0) || (a.deadline || 0) - (b.deadline || 0));
  const desc = (a, b) => (b.deadline || 0) - (a.deadline || 0);
  return { now: todo[0] || null, next: todo.slice(1), waiting: cards.filter((c) => c.what === "wait").sort(desc), done: cards.filter((c) => c.what === "done").sort(desc).slice(0, 12) };
}

// ── Avvisi sul telefono ────────────────────────────────────────────────────
// Si leggono anche a schermo bloccato: mai note di rifacimento, mai cosa deve girare.
export function pushText(kind, rec, now = Date.now()) {
  const c = rec?.counts || {};
  const title = rec?.title || "Le tue riprese";
  const dl = deadlineText(rec?.deadline, now);
  if (kind === "new") return { title: "Nuove riprese da girare", body: `${title}${dl.late ? "" : ` · ${dl.text}`}` };
  if (kind === "told") return c.da_rifare > 0
    ? { title: c.da_rifare === 1 ? "Una ripresa da rifare" : `${c.da_rifare} riprese da rifare`, body: `${title}: trovi la nota nella tua pagina` }
    : { title: "Tutto approvato, grazie", body: title };
  if (kind === "remind") return { title: "Ti aspettano delle riprese", body: `${title}${c.da_girare > 0 && !dl.late ? ` · ${dl.text}` : ""}` };
  return { title: "Avvisi attivi", body: "Ti scriviamo qui quando ci sono riprese nuove o qualcosa da rifare." };
}

// Solo i servizi di avviso dei browser: l'indirizzo lo manda il telefono, non deve poter puntare altrove.
const PUSH_HOSTS = [/^fcm\.googleapis\.com$/, /^android\.googleapis\.com$/, /^updates\.push\.services\.mozilla\.com$/, /\.push\.apple\.com$/, /\.notify\.windows\.com$/];
const B64U = /^[A-Za-z0-9_-]+$/;
export function cleanSubscription(sub) {
  let u;
  try { u = new URL(String(sub?.endpoint || "")); } catch { return null; }
  const p256dh = String(sub?.keys?.p256dh || ""), auth = String(sub?.keys?.auth || "");
  if (u.protocol !== "https:" || u.port || u.username || String(sub.endpoint).length > 800 || !PUSH_HOSTS.some((re) => re.test(u.hostname))) return null;
  if (!B64U.test(p256dh) || p256dh.length < 80 || p256dh.length > 100 || !B64U.test(auth) || auth.length < 20 || auth.length > 30) return null;
  return { endpoint: u.toString(), keys: { p256dh, auth } };
}

/** Il telefono dell'app «House of Creators»: token APNs (esadecimale) e ambiente. Niente altro dal telefono. */
export function cleanAppDevice(dev) {
  const token = String(dev?.token || "").toLowerCase();
  if (!/^[a-f0-9]{64,200}$/.test(token)) return null;
  return { token, env: dev?.env === "sandbox" ? "sandbox" : "production" };
}

/** Vista per la modella: solo ciò che le serve (niente chi l'ha creata, niente note interne). */
export function publicShots(rec, files = []) {
  return (rec?.shots || []).map((s, i) => {
    const reviews = rec.reviews?.[s.id] || [];
    const takes = takesOf(files, s.id);
    const state = shotState(takes, reviews);
    const last = lastReview(reviews);
    return {
      id: s.id, n: i + 1, title: s.title, what: s.what, outfit: s.outfit, line: s.line, refLink: s.refLink || "",
      ref: s.ref ? { pathname: s.ref.pathname, family: familyOf(s.ref.contentType) } : null,
      voice: s.voice ? { pathname: s.voice.pathname } : null,
      state,
      redoNote: state === "da_rifare" || (state === "da_vedere" && last?.verdict === "redo") ? last?.note || "" : "",
      takes: takes.map((t) => ({ pathname: t.pathname, at: t.at, family: familyOf(t.contentType), size: t.size, removable: takeRemovable(t, reviews) })),
      upload: canUpload(state, takes.filter((t) => takeRemovable(t, reviews)).length),
    };
  });
}
