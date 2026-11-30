/**
 * Richieste alla modella — caricamento a pezzi che RIPRENDE (29/11/2026). Logica pura: chi manda i
 * pezzi si passa da fuori.
 *
 * Perché non basta la libreria: ritenta da sola dieci volte con attese che arrivano a un quarto d'ora,
 * quindi con la rete tornata si resta fermi; e un annullamento nel momento sbagliato può non finire
 * mai. Qui ogni passo si ripete finché serve, riparte SUBITO quando la rete torna (`wake`), si
 * sblocca da solo se per `stallMs` non passa un byte, e l'annullamento vince sempre. Un pezzo già
 * arrivato non si rimanda: un video da 1 GB interrotto al 90% riparte dal 90%.
 */
export const PART_SIZE = 8 * 1024 * 1024;
const FATAL = /access denied|content type|too large|maximum ?size|token.*(expired|invalid)|expired|suspended|mismatch|store.*(not found|does not exist)|multipart.*(not found|does not exist)/i;
export const isFatal = (e) => Boolean(e?.fatal) || FATAL.test(String(e?.message || ""));
// «è la rete»: si può insistere a lungo. Un rifiuto che non conosciamo no: dopo HARD_MAX volte ci si ferma
// (ogni tentativo rimanda 8 MB, e la colpa non è della connessione).
const isNet = (e) => Boolean(e?.stalled || e?.again) || e instanceof TypeError || /network|fetch|load failed|abort|timed? ?out|rate limit|not available/i.test(`${e?.name || ""} ${e?.message || ""}`);
const HARD_MAX = 4;
const aborted = () => Object.assign(new Error("annullato"), { aborted: true });
const gaveUp = () => Object.assign(new Error("Caricamento interrotto. Controlla la connessione e riprova."), { again: true });

/**
 * Ripete `fn(signal, touch)` finché riesce. `touch(real)` = si muove qualcosa (real = oltre il massimo
 * mai raggiunto, cioè progresso vero; full = il corpo è partito tutto e tocca al server). Si ferma per: annullo, rifiuto vero, rifiuto sconosciuto ripetuto,
 * o `giveUpMs` senza progresso VERO (allora l'errore ha again: true). `check()` prima di ogni nuovo
 * tentativo: se il file non c'è più sul telefono lancia.
 */
export async function persist(fn, { signal, wake = () => () => {}, check, stallMs = 60_000, giveUpMs = 30 * 60_000, now = () => Date.now(), alive = { at: now() } } = {}) {
  for (let i = 0, hard = 0; ; i++) {
    if (signal?.aborted) throw aborted();
    if (i && check) await check();
    const ctrl = new AbortController();
    let at = now(), off = [], sentAll = false;
    const touch = (real, full) => { at = now(); if (real) alive.at = at; if (full) sentAll = true; };
    try {
      return await new Promise((res, rej) => {
        const stop = () => { ctrl.abort(); rej(aborted()); };
        const again = (why) => { ctrl.abort(); rej(Object.assign(new Error(why), { stalled: true })); };
        signal?.addEventListener("abort", stop);
        // il browser conta i byte che PRENDE, non quelli partiti: con il corpo preso tutto può servire ancora
        // qualche minuto di rete lenta prima della risposta, e interrompere lì vuol dire rimandare da capo
        const limit = () => (sentAll ? stallMs * 4 : stallMs);
        const timer = setInterval(() => { if (now() - at > limit()) again("fermo"); }, Math.max(5, Math.min(1000, stallMs / 4)));
        // la rete è tornata: chi tace da un po' riparte ora, senza aspettare i tempi della libreria
        const unwake = wake((quiet = 3000) => { if (now() - at > Math.min(sentAll ? quiet * 4 : quiet, limit() / 4)) again("sveglia"); });
        off = [() => signal?.removeEventListener("abort", stop), () => clearInterval(timer), unwake];
        Promise.resolve().then(() => fn(ctrl.signal, touch)).then(res, rej);
      });
    } catch (e) {
      if (e?.aborted || signal?.aborted) throw aborted();
      if (isFatal(e)) throw e;
      if (now() - alive.at > giveUpMs || ((sentAll || !isNet(e)) && ++hard >= HARD_MAX)) throw gaveUp();
    } finally { off.forEach((f) => f()); }
    await pause(Math.min(30_000, 1000 * 2 ** Math.min(i, 5)), signal, wake);
  }
}
/** Aspetta, ma si sveglia se torna la rete o se si annulla. */
function pause(ms, signal, wake) {
  return new Promise((res) => {
    let un = () => {};
    const end = () => { clearTimeout(t); signal?.removeEventListener("abort", end); un(); res(); };
    const t = setTimeout(end, ms);
    signal?.addEventListener("abort", end);
    un = wake(end);
  });
}

/**
 * Manda il file a pezzi, `parallel` alla volta. `create(signal)` → contesto; `send(ctx, n, blob, {signal,
 * onBytes})` → { etag, partNumber }. Ritorna { ctx, parts }: chiuderlo tocca a chi chiama.
 * `memo` tiene contesto e pezzi già arrivati: «riprova» dopo una resa riparte da lì.
 */
export async function uploadParts({ file, partSize = PART_SIZE, parallel = 3, signal, onBytes, create, send, memo = {}, ...opt }) {
  const now = opt.now || (() => Date.now());
  const o = { ...opt, signal, now, alive: { at: now() } };
  memo.ctx = memo.ctx || (await persist((s) => create(s), o));
  const n = Math.max(1, Math.ceil(file.size / partSize));
  const parts = (memo.parts = memo.parts || new Array(n).fill(null));
  const size = (i) => Math.min(file.size, (i + 1) * partSize) - i * partSize;
  const live = parts.map((p, i) => (p ? size(i) : 0));
  const sum = () => onBytes?.(live.reduce((a, b) => a + b, 0));
  const todo = parts.map((p, i) => (p ? -1 : i)).filter((i) => i >= 0);
  let broken = null;
  const stopAll = new AbortController(); // un rifiuto vero su un pezzo ferma gli altri
  const chain = () => stopAll.abort();
  signal?.addEventListener("abort", chain);
  const worker = async () => {
    while (todo.length && !broken) {
      const i = todo.shift();
      const blob = file.slice(i * partSize, i * partSize + size(i));
      let best = 0;
      try {
        parts[i] = await persist((s, touch) => {
          live[i] = 0;
          return send(memo.ctx, i + 1, blob, { signal: s, onBytes: (b) => {
            if (s.aborted) return;
            if (b > live[i]) touch(b > best, b >= blob.size);
            best = Math.max(best, b); live[i] = Math.min(b, blob.size); sum();
          } });
        }, { ...o, signal: stopAll.signal });
        o.alive.at = now(); live[i] = blob.size; sum();
      } catch (e) { if (!e?.aborted && !broken) broken = e; stopAll.abort(); return; }
    }
  };
  if (signal?.aborted) chain();
  await Promise.all(Array.from({ length: Math.min(parallel, todo.length) }, worker));
  signal?.removeEventListener("abort", chain);
  if (signal?.aborted) throw aborted();
  if (broken) throw broken;
  return { ctx: memo.ctx, parts };
}

/** Una promessa con un tempo massimo (e il segnale per fermare chi sta sotto). */
export function within(ms, fn) {
  const c = new AbortController();
  let t;
  return Promise.race([Promise.resolve().then(() => fn(c.signal)), new Promise((_, rej) => { t = setTimeout(() => { c.abort(); rej(Object.assign(new Error("tempo scaduto"), { stalled: true })); }, ms); })]).finally(() => clearTimeout(t));
}
