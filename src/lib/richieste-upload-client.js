/**
 * Richieste alla modella — caricamento dal BROWSER (26/11/2026). Lo usano la pagina della modella
 * (riprese) e quella dell'app (riferimento, nota vocale). Tre passi, come /numeri e il modulo HR:
 *   1. «slot»: il server decide dove va il file (pathname casuale legato alla richiesta);
 *   2. il file va DIRETTO sul Blob privato (`@vercel/blob/client`, importato solo adesso), a pezzi
 *      sopra i 20 MB: un video dal telefono non passa mai dal nostro server;
 *   3. «caricato»: il server controlla il file vero e lo registra.
 */
import { guessType, checkUploadRequest } from "./richieste-core.js";

async function postJson(url, body) {
  let r;
  try { r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }); }
  catch { throw Object.assign(new Error("Connessione assente. Controlla la rete e riprova."), { again: true }); }
  const j = await r.json().catch(() => null);
  if (!r.ok || j?.ok === false || j?.error) throw Object.assign(new Error(j?.error || `Qualcosa non ha funzionato (${r.status}).`), { again: r.status >= 500 || r.status === 429 });
  return j;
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

async function confirm(base, pathname, waits) {
  for (let i = 0; ; i++) {
    try {
      const out = await postJson(`${base}/file`, { pathname });
      dropPend(base, pathname);
      return out;
    } catch (e) {
      if (!e.again) { dropPend(base, pathname); throw e; }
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

/**
 * base: "/api/richiesta/<token>" (modella) o "/api/admin/richieste/<token>" (app)
 * kind: "take" | "ref" | "voce"
 */
export async function uploadMedia({ base, kind, shotId, file, onProgress }) {
  const contentType = guessType(file?.name, file?.type);
  const bad = checkUploadRequest({ kind, contentType, size: file?.size });
  if (bad) throw new Error(bad.error); // rifiuto definitivo: niente «riprova» con lo stesso file
  const slot = await postJson(`${base}/upload`, { type: "slot", kind, shotId, contentType, size: file.size });
  const { upload } = await import("@vercel/blob/client");
  try {
    await upload(slot.pathname, file, {
      access: "private",
      handleUploadUrl: `${base}/upload`,
      contentType,
      multipart: file.size > 20 * 1024 * 1024,
      onUploadProgress: (e) => onProgress?.(Math.round(e?.percentage || 0)),
    });
  } catch (e) {
    const msg = String(e?.message || "");
    if (/too large|maximumSize/i.test(msg)) throw new Error("File troppo grande.");
    if (/content type/i.test(msg)) throw new Error("Formato del file non accettato.");
    throw Object.assign(new Error("Caricamento interrotto. Controlla la connessione e riprova."), { again: true });
  }
  // solo le riprese si ricordano e si riprovano da sole (la pagina della modella); in app si rifà
  if (kind === "take") writePend(base, [...readPend(base), { pathname: slot.pathname, shotId, at: Date.now() }]);
  return confirm(base, slot.pathname, [1500, 4000, 10000]);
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
