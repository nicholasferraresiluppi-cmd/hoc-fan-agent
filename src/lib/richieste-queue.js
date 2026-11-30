/**
 * Richieste alla modella — coda dei caricamenti dal telefono (29/11/2026). Logica pura, senza React.
 *
 * UN file alla volta: cinque video insieme possono far ricaricare la scheda a metà. La rete che cade
 * non è affare della coda: il file che sta salendo aspetta e riprende da dov'era (richieste-parts.js).
 * Un rifiuto vero (formato, peso) riguarda solo quel file: gli altri vanno avanti.
 *
 * Stati di un file: queued → up → confirm → (esce dalla coda) | err | pending (arrivato, conferma in attesa)
 */
export function createQueue({ run, onChange = () => {}, onDone = () => {}, onDrop = () => {}, now = () => Date.now() }) {
  let items = [], active = null, seq = 0, total = 0, done = 0, round = 0, stopped = false;
  const ctrls = new Map();
  const emit = () => { if (!stopped) onChange({ items, active, total, done }); };
  const set = (id, patch) => { items = items.map((x) => (x.id === id ? { ...x, ...patch } : x)); };
  const drop = (id) => { items = items.filter((x) => x.id !== id); };
  const working = () => items.some((x) => ["queued", "up", "confirm"].includes(x.status));

  async function next() {
    if (active || stopped) return;
    const it = items.find((x) => x.status === "queued");
    if (!it) { if (!working()) { if (total) round++; total = 0; done = 0; } emit(); return; }
    active = it.id;
    const ctrl = new AbortController();
    ctrls.set(it.id, ctrl);
    set(it.id, { status: "up", loaded: 0, samples: [], lastAt: now(), err: null });
    emit();
    try {
      await run(it, {
        signal: ctrl.signal,
        onProgress: (loaded) => {
          const cur = items.find((x) => x.id === it.id);
          if (!cur || cur.status !== "up") return;
          const t = now();
          if (loaded < it.size && t - (cur.tick ?? -1e9) < 250) return; // quattro aggiornamenti al secondo bastano
          const moved = loaded > (cur.loaded || 0);
          set(it.id, { tick: t, loaded: Math.max(loaded, 0), lastAt: moved ? t : cur.lastAt, samples: moved ? [...cur.samples, { t, loaded }].filter((s) => t - s.t < 20_000) : loaded < (cur.loaded || 0) ? [] : cur.samples });
          emit();
        },
        onUploaded: () => { set(it.id, { status: "confirm", loaded: it.size }); emit(); },
      });
      drop(it.id); done++;
      if (!stopped) onDone(it);
    } catch (e) {
      if (ctrl.signal.aborted) { drop(it.id); total = Math.max(0, total - 1); }
      else if (e?.pending) { set(it.id, { status: "pending", err: null, pathname: e.pathname, file: null }); done++; }
      else { set(it.id, { status: "err", err: e?.message || "Caricamento non riuscito.", again: Boolean(e?.again) }); done++; }
    } finally {
      ctrls.delete(it.id); active = null;
      emit();
    }
    next();
  }

  return {
    get: () => ({ items, active, total, done }),
    add(shot, files) {
      // lo stesso file scelto due volte per la stessa ripresa (capita toccando in fretta) entra una volta
      const same = (f) => items.some((x) => x.shotId === shot.id && x.file && x.status !== "err" && x.name === f.name && x.size === f.size && x.file.lastModified === f.lastModified);
      const add = [...files].filter((f) => !same(f)).map((file) => ({ id: `q${++seq}`, shotId: shot.id, title: shot.title, name: file.name || "video", size: file.size || 0, file, status: "queued", loaded: 0, samples: [], memo: {}, round }));
      items = [...items, ...add]; total += add.length;
      emit(); next();
    },
    /** Toglie un file: se sta salendo lo interrompe. Mentre si registra non si può più. */
    cancel(id) {
      const it = items.find((x) => x.id === id);
      if (!it || it.status === "confirm" || it.status === "pending") return;
      if (it.status === "up") { ctrls.get(id)?.abort(); return; }
      drop(id);
      if (it.status === "err" && it.memo?.pathname) onDrop(it);
      if (it.round === round && total > 0) { total--; if (it.status === "err") done = Math.max(0, done - 1); }
      emit(); next();
    },
    retry(id) {
      const it = items.find((x) => x.id === id);
      if (!it || it.status !== "err" || !it.file) return;
      if (it.round === round && total > 0) done = Math.max(0, done - 1); else total++;
      items = [{ ...it, status: "queued", err: null, round }, ...items.filter((x) => x.id !== id)];
      emit(); next();
    },
    /** La pagina si chiude o cambia link: si interrompe tutto, senza più parlare con la pagina. */
    stop() { stopped = true; for (const c of ctrls.values()) c.abort(); },
    /** Esito delle conferme rimaste in sospeso su questo telefono (anche da una visita precedente). */
    settle({ done: ok = [], failed = [], left = [] }, stillPending = () => false, gone = "") {
      const okP = new Set(ok.map((p) => p.pathname)), failP = new Map(failed.map((p) => [p.pathname, p])), leftP = new Set(left.map((p) => p.pathname));
      items = items.filter((x) => !(x.status === "pending" && okP.has(x.pathname))).map((x) => {
        if (x.status !== "pending") return x;
        if (failP.has(x.pathname)) return { ...x, status: "err", err: failP.get(x.pathname).error, again: false };
        if (!leftP.has(x.pathname) && !stillPending(x.pathname)) return { ...x, status: "err", err: gone, again: false };
        return x;
      });
      // un file fermo in coda che sul server in realtà c'è: esce; gli altri esiti li dirà il suo «riprova»
      items = items.filter((x) => !(x.status === "err" && x.memo?.pathname && okP.has(x.memo.pathname)));
      const here = new Set(items.flatMap((x) => [x.pathname, x.memo?.pathname]).filter(Boolean));
      const ghost = (p, extra) => ({ id: `q${++seq}`, shotId: p.shotId, name: "", size: 0, file: null, samples: [], loaded: 0, pathname: p.pathname, ...extra });
      items = [...items,
        ...left.filter((p) => p.shotId && !here.has(p.pathname)).map((p) => ghost(p, { status: "pending" })),
        ...failed.filter((p) => p.shotId && !here.has(p.pathname)).map((p) => ghost(p, { status: "err", err: p.error, again: false }))];
      emit();
    },
  };
}

// ── Quanto manca, in parole ────────────────────────────────────────────────
const MIN_MS = 4000; // sotto i quattro secondi di misura la stima è un numero a caso
/** Secondi che mancano, dalla velocità degli ultimi 20 secondi; null se non si può dire. */
export function etaSeconds({ samples = [], size = 0, loaded = 0 }) {
  if (samples.length < 2 || !size || loaded >= size) return null;
  const a = samples[0], b = samples[samples.length - 1];
  const ms = b.t - a.t, bytes = b.loaded - a.loaded;
  if (ms < MIN_MS || bytes <= 0) return null;
  return Math.max(0, ((size - loaded) / bytes) * (ms / 1000));
}
export function etaText(s) {
  if (s == null) return "";
  if (s < 60) return "meno di un minuto";
  const m = Math.round(s / 60);
  if (m < 60) return m === 1 ? "circa un minuto" : `circa ${m} minuti`;
  const h = Math.round(m / 60);
  return h === 1 ? "circa un'ora" : `circa ${h} ore`;
}
export const STALL_MS = 12_000;
export const stalled = (it, now = Date.now()) => it?.status === "up" && now - (it.lastAt ?? now) > STALL_MS;

/** «120 di 480 MB»: la stessa unità per tutti e due, così si confrontano. */
export function progressText(loaded, size) {
  const gb = size >= 1024 ** 3;
  const f = (b) => (gb ? (b / 1024 ** 3).toFixed(1).replace(".", ",") : String(Math.round(b / 1024 ** 2)));
  if (size < 1024 ** 2) return "meno di 1 MB";
  return `${f(loaded)} di ${f(size)} ${gb ? "GB" : "MB"}`;
}

/** Il browser dentro un'altra app (Instagram, Facebook, TikTok…): lì i caricamenti lunghi si perdono. */
export function inAppBrowser(ua = "") {
  if (/Instagram/i.test(ua)) return "Instagram";
  if (/FBAN|FBAV|FB_IAB/i.test(ua)) return "Facebook";
  if (/musical_ly|BytedanceWebview|TikTok/i.test(ua)) return "TikTok";
  if (/WhatsApp/i.test(ua)) return "WhatsApp";
  if (/Telegram/i.test(ua)) return "Telegram";
  return null;
}
