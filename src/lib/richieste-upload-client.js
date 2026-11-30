/**
 * Richieste alla modella — caricamento dal BROWSER (26/11/2026). Lo usano la pagina della modella
 * (riprese) e quella dell'app (riferimento, nota vocale). Tre passi, come /numeri e il modulo HR:
 *   1. «slot»: il server decide dove va il file (pathname casuale legato alla richiesta);
 *   2. il file va DIRETTO sul Blob privato (`@vercel/blob/client`, importato solo adesso), a pezzi
 *      sopra i 20 MB: un video dal telefono non passa mai dal nostro server;
 *   3. «caricato»: il server controlla il file vero e lo registra.
 */
import { guessType, checkUploadRequest } from "./richieste-core.js";
import { persist, uploadParts, within, isFatal } from "./richieste-parts.js";

async function postJson(url, body, signal) {
  let r;
  try { r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal }); }
  catch { throw Object.assign(new Error("Connessione assente. Controlla la rete e riprova."), { again: true }); }
  const j = await r.json().catch(() => null);
  if (r.ok && j && j.ok !== false && !j.error) return j;
  // un rifiuto è definitivo, tranne gli inciampi del server e «troppe richieste in poco tempo» (che
  // dice anche tra quanto riprovare; «troppi caricamenti» per questo link invece non passa mai)
  // Una risposta che non è la nostra (la pagina d'accesso di un Wi-Fi) non è un rifiuto.
  const again = !j || r.status >= 500 || (r.status === 429 && r.headers.has("Retry-After"));
  throw Object.assign(new Error(again && !j ? "Connessione assente. Controlla la rete e riprova." : j?.error || `Qualcosa non ha funzionato (${r.status}).`), again ? { again: true } : { fatal: true, final: true, missing: j?.code === "missing" });
}

// ── Conferme in sospeso ────────────────────────────────────────────────────
// Il file è già nello spazio privato ma la conferma non è passata (rete caduta, pagina chiusa): si
// tiene il suo nome su questo telefono e si riprova, invece di far ricaricare un video da 1 GB.
const PEND_MS = 6 * 3600e3; // quanto vale il permesso di caricamento sul server
const pendKey = (base) => `ric-pend:${base}`;
function readPend(base) {
  try { return (JSON.parse(localStorage.getItem(pendKey(base)) || "[]") || []).filter((p) => p?.pathname && Date.now() - p.at < PEND_MS); } catch { return []; }
}
function writePend(base, list) {
  try { if (list.length) localStorage.setItem(pendKey(base), JSON.stringify(list)); else localStorage.removeItem(pendKey(base)); } catch { /* senza memoria locale si va avanti */ }
}
const dropPend = (base, pathname) => writePend(base, readPend(base).filter((p) => p.pathname !== pathname));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

async function confirm(base, pathname, waits, { keepMissing = false } = {}) {
  for (let i = 0; ; i++) {
    try {
      const out = await postJson(`${base}/file`, { pathname });
      dropPend(base, pathname);
      return out;
    } catch (e) {
      if (!e.again) { if (!(keepMissing && e.missing)) dropPend(base, pathname); throw e; }
      if (i >= waits.length) throw Object.assign(new Error("Il file è arrivato ma la conferma non passa."), { pending: true, again: true, pathname });
      await wait(waits[i]);
    }
  }
}

/** Questa conferma è ancora in attesa su questo telefono? */
export const stillPending = (base, pathname) => readPend(base).some((p) => p.pathname === pathname);

/**
 * Riprova le conferme rimaste in sospeso su questo telefono. Dice com'è andata OGNUNA: andate a posto,
 * rifiutate davvero (con il motivo), ancora in attesa. Chi chiama non deve indovinare.
 */
export async function retryPending(base) {
  const out = { done: [], failed: [], left: [] };
  for (const p of readPend(base)) {
    try { await confirm(base, p.pathname, []); out.done.push(p); }
    catch (e) { if (e.pending) out.left.push(p); else out.failed.push({ ...p, error: e.message }); }
  }
  return out;
}

// La rete è tornata, o si è tornati sulla pagina: chi tace riparta subito. Tornare da un'altra app dopo
// pochi secondi non è un'interruzione: lì si chiede un silenzio più lungo, per non rimandare pezzi vivi.
function wake(f) {
  const net = () => f(3000);
  const seen = () => { if (document.visibilityState !== "hidden") f(15_000); };
  window.addEventListener("online", net);
  document.addEventListener("visibilitychange", seen);
  return () => { window.removeEventListener("online", net); document.removeEventListener("visibilitychange", seen); };
}
const WHOLE_MAX = 20 * 1024 * 1024; // sotto i 20 MB un pezzo solo
const MEMO_MS = 5 * 3600e3; // quanto vale il permesso di caricamento (6 ore sul server)
const broken = () => Object.assign(new Error("Caricamento interrotto. Controlla la connessione e riprova."), { again: true });
/** Il file c'è ancora sul telefono? (tolto dalla galleria, o permesso perso dopo una sospensione) */
async function readable(file) {
  try { await file.slice(0, 1).arrayBuffer(); }
  catch { throw Object.assign(new Error("Non riesco più a leggere questo video dal telefono: sceglilo di nuovo."), { fatal: true, final: true }); }
}

/**
 * base: "/api/richiesta/<token>" (modella) o "/api/admin/richieste/<token>" (app)
 * kind: "take" | "ref" | "voce". `memo`: oggetto che chi chiama conserva tra un tentativo e l'altro
 * (permesso e pezzi già arrivati), così «riprova» non ricomincia da zero.
 */
export async function uploadMedia({ base, kind, shotId, file, onProgress, onBytes, onUploaded, signal, memo = {} }) {
  const contentType = guessType(file?.name, file?.type);
  const bad = checkUploadRequest({ kind, contentType, size: file?.size });
  if (bad) throw new Error(bad.error); // rifiuto definitivo: niente «riprova» con lo stesso file
  // la modella può aspettare la rete a lungo; chi lavora nell'app è davanti allo schermo
  const o = { signal, wake, check: () => readable(file), giveUpMs: kind === "take" ? 30 * 60_000 : 90_000 };
  const bytes = (b) => { if (signal?.aborted) return; onBytes?.(b); onProgress?.(Math.min(100, Math.round((b / file.size) * 100))); };
  const remember = () => { if (kind === "take") writePend(base, [...readPend(base).filter((p) => p.pathname !== memo.pathname), { pathname: memo.pathname, shotId, at: Date.now() }]); };
  if (!memo.at || Date.now() - memo.at > MEMO_MS) for (const k of Object.keys(memo)) delete memo[k];
  try {
    if (!memo.pathname) {
      const slot = await persist((s) => postJson(`${base}/upload`, { type: "slot", kind, shotId, contentType, size: file.size }, s), o);
      Object.assign(memo, { pathname: slot.pathname, at: Date.now() });
    }
    const { put, createMultipartUpload, uploadPart, completeMultipartUpload } = await import("@vercel/blob/client");
    const multipart = file.size > WHOLE_MAX;
    const { pathname } = memo;
    const opt = { access: "private", contentType };
    memo.token = memo.token || (await persist((s) => postJson(`${base}/upload`, { type: "blob.generate-client-token", payload: { pathname, clientPayload: null, multipart } }, s), o)).clientToken;
    const tk = memo.token;

    if (!multipart) {
      // «esiste già» = una volta prima era arrivato e si è persa la risposta: decide la conferma, che guarda il file
      const already = (e) => { if (/already exists/i.test(String(e?.message || ""))) return null; throw e; };
      let best = 0;
      await persist((s, touch) => put(pathname, file, { ...opt, token: tk, abortSignal: s, onUploadProgress: (e) => {
        const b = Number(e?.loaded) || 0;
        if (s.aborted || !b) return;
        touch(b > best, b >= file.size); best = Math.max(best, b); bytes(b);
      } }).catch(already), o);
      if (signal?.aborted) throw new Error("annullato");
      onUploaded?.(); // da qui non si annulla più: il file c'è
      remember();
      return await confirm(base, pathname, [1500, 4000, 10000]);
    }

    const { ctx, parts } = await uploadParts({
      ...o, file, memo, onBytes: bytes,
      create: (s) => createMultipartUpload(pathname, { ...opt, token: tk, abortSignal: s }),
      send: (c, partNumber, blob, h) => uploadPart(pathname, blob, { ...opt, token: tk, key: c.key, uploadId: c.uploadId, partNumber, abortSignal: h.signal, onUploadProgress: (e) => h.onBytes(Number(e?.loaded) || 0) }),
    });
    onUploaded?.(); // i pezzi ci sono tutti: si chiude, e da qui non si annulla più
    remember(); // anche se la pagina si chiude adesso, al rientro si chiede al server se il file c'è
    // Chiudere il file può riuscire e perdere la risposta: a dire se c'è è sempre la conferma, mai la chiusura
    let gone = false;
    for (let i = 0; i < 4; i++) {
      let closed = true;
      try { await within(20_000, (s) => completeMultipartUpload(pathname, parts, { ...opt, token: tk, key: ctx.key, uploadId: ctx.uploadId, abortSignal: s })); }
      catch (e) { closed = false; gone = /does not exist|not found/i.test(String(e?.message || "")); }
      try { return await confirm(base, pathname, closed ? [1500, 4000, 10000] : [1500], { keepMissing: true }); }
      catch (e) { if (!e.missing && !(e.pending && !closed)) throw e; }
      await wait(1500 * 2 ** i);
    }
    if (gone) { dropPend(base, pathname); for (const k of Object.keys(memo)) delete memo[k]; } // i pezzi non ci sono più: si ricomincia
    throw broken(); // altrimenti i pezzi restano nel memo: «riprova» richiude senza rimandare niente
  } catch (e) {
    // annullato: se qualcosa era già arrivato si butta via, o resterebbe nello spazio senza padrone. Un
    // file piccolo può finire di arrivare un attimo dopo l'annullo: si aspetta che il server lo veda.
    if (signal?.aborted) {
      if (memo.pathname) wait(file.size > WHOLE_MAX ? 0 : 4000).then(() => postJson(`${base}/file`, { pathname: memo.pathname, discard: true })).catch(() => {});
      throw e;
    }
    if (e?.pending || e?.final) throw e;
    if (isFatal(e)) for (const k of Object.keys(memo)) delete memo[k]; // permesso scaduto o rifiutato: si ricomincia pulito
    const msg = String(e?.message || "");
    if (/too large|maximum ?size/i.test(msg)) throw new Error("File troppo grande.");
    if (/content type/i.test(msg)) throw new Error("Formato del file non accettato.");
    throw broken();
  }
}

/** Tolto dall'elenco: non si riprova più, e se il file era arrivato si butta. */
export function dropUpload(base, pathname) {
  if (!pathname) return;
  dropPend(base, pathname);
  postJson(`${base}/file`, { pathname, discard: true }).catch(() => {});
}

/** Tiene lo schermo acceso durante un caricamento lungo (dove il telefono lo permette). */
export async function keepAwake() {
  if (typeof navigator === "undefined" || !navigator.wakeLock?.request) return () => {};
  let lock = null, over = false;
  const ask = async () => {
    try { const l = await navigator.wakeLock.request("screen"); if (over) l.release().catch(() => {}); else lock = l; }
    catch { /* negato o batteria scarica: si carica lo stesso */ }
  };
  // il telefono toglie il blocco quando si passa a un'altra app: al ritorno si richiede
  const back = () => { if (document.visibilityState === "visible") ask(); };
  document.addEventListener("visibilitychange", back);
  await ask();
  return () => { over = true; document.removeEventListener("visibilitychange", back); lock?.release().catch(() => {}); };
}
