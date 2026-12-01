"use client";

/**
 * /richiesta/[token] — le riprese da girare, viste dalla modella (26/11/2026).
 *
 * Pagina ESTERNA senza chrome interno (AppShell.isBareRoute): la modella non ha un account, il link
 * personale è l'auth. Una ripresa alla volta, in fila: il video di esempio che parte da solo, cosa
 * fare, outfit, cosa dire, la nota vocale; sotto, il caricamento dal telefono (dritto nello spazio
 * privato, a pezzi, con lo schermo tenuto acceso) e lo stato di ogni ripresa.
 *
 * Regole dallo studio (reports/richieste-modella-cp.html): riferimento per OGNI ripresa, scadenza
 * scritta in parole, le modifiche si chiedono solo su ciò che è scritto qui, la nota di «da rifare»
 * accanto alla ripresa. Il tono non mette fretta: la scadenza si dice, non si urla.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { useParams } from "next/navigation";
import { uploadMedia, keepAwake, retryPending, stillPending, dropUpload } from "@/lib/richieste-upload-client";
import { fmtBytes, firstName } from "@/lib/richieste-core";
import { TutorialPlayer } from "@/components/TutorialPlayer";
import { RICHIESTE_MODELLA, fmtDuration } from "@/lib/tutorial-public";
import { createQueue, etaSeconds, etaText, stalled, progressText, inAppBrowser } from "@/lib/richieste-queue";

const API = (t) => `/api/richiesta/${encodeURIComponent(t)}`;
const STATE_LABEL = { da_girare: "Da girare", da_rifare: "Da rifare", da_vedere: "Caricata", approvata: "Approvata" };

const WAITING = "Il video è arrivato, sto finendo di registrarlo: appena la rete torna riprovo da sola. Non serve ricaricarlo.";
const GONE = "Questo file non è stato registrato in tempo: caricalo di nuovo.";

export default function RichiestaModella() {
  const { token } = useParams();
  const [load, setLoad] = useState({ status: "loading" });
  const [q, setQ] = useState({ items: [], active: null, total: 0, done: 0 });
  const queue = useRef(null);
  const [inlineErr, setInlineErr] = useState(null);
  const alertInline = (m) => { setInlineErr(m); setTimeout(() => setInlineErr(null), 5000); };

  const lastRead = useRef(0);
  const uploadingRef = useRef(false);
  const pendingRef = useRef(false);
  const readSeq = useRef(0);
  const refresh = useCallback(async () => {
    const seq = ++readSeq.current; // due riletture insieme: conta solo l'ultima
    // se la pagina è già aperta, una rilettura andata male non la fa sparire: si resta su ciò che c'è
    const fail = (next) => setLoad((old) => (old.status === "ready" ? { ...old, stale: true } : next));
    try {
      const preview = new URLSearchParams(window.location.search).get("anteprima") === "1";
      const r = await fetch(API(token) + (preview ? "?anteprima=1" : ""), { cache: "no-store" });
      const j = await r.json().catch(() => null);
      if (seq !== readSeq.current) return;
      if (r.status === 404) { setLoad({ status: "invalid" }); return; }
      if (!r.ok || !j?.ok) { fail({ status: "error", error: j?.error }); return; }
      lastRead.current = Date.now();
      setLoad({ status: j.link === "expired" ? "expired" : "ready", data: j });
    } catch { if (seq === readSeq.current) fail({ status: "error" }); }
  }, [token]);

  useEffect(() => {
    let running = null; // uno alla volta: due insieme si smentirebbero a vicenda
    const settle = () => (running ||= settleOnce().finally(() => { running = null; }));
    const settleOnce = async () => {
      const out = await retryPending(API(token));
      const { done } = out;
      queue.current?.settle(out, (p) => stillPending(API(token), p), GONE);
      if (done.length) await refresh();
      return done.length;
    };
    queue.current = createQueue({
      run: (it, { signal, onProgress, onUploaded }) => uploadMedia({ base: API(token), kind: "take", shotId: it.shotId, file: it.file, memo: it.memo, signal, onBytes: onProgress, onUploaded }),
      onChange: setQ,
      onDone: () => refresh(),
      onDrop: (it) => dropUpload(API(token), it.memo.pathname),
    });
    refresh().then(settle);
    // Chi rientra dopo ore (o il giorno dopo, con la scheda ancora in memoria) trova video fermi e
    // stati vecchi: al ritorno si rilegge, e si riprovano le conferme rimaste a metà.
    const back = async () => {
      if (document.visibilityState !== "visible") return;
      const done = uploadingRef.current ? 0 : await settle();
      if (!done && Date.now() - lastRead.current > 60_000) refresh();
    };
    const tick = setInterval(() => {
      if (pendingRef.current && !uploadingRef.current) settle();
    }, 45_000);
    document.addEventListener("visibilitychange", back);
    window.addEventListener("pageshow", back);
    window.addEventListener("online", back);
    const mine = queue.current;
    return () => { mine.stop(); clearInterval(tick); document.removeEventListener("visibilitychange", back); window.removeEventListener("pageshow", back); window.removeEventListener("online", back); };
  }, [refresh, token]);

  async function removeTake(pathname) {
    try {
      const r = await fetch(`${API(token)}/file?p=${encodeURIComponent(pathname)}`, { method: "DELETE" });
      const j = await r.json().catch(() => null);
      if (!r.ok) throw new Error(j?.error || "Non è stato possibile togliere il file.");
      await refresh();
    } catch (e) { alertInline(e.message); }
  }
  const uploading = q.items.some((x) => ["queued", "up", "confirm"].includes(x.status));
  uploadingRef.current = Boolean(q.active);
  pendingRef.current = q.items.some((x) => x.status === "pending");
  // schermo acceso finché c'è qualcosa da caricare, e un giro ogni due secondi per dire «la rete è lenta»
  const [, beat] = useState(0);
  useEffect(() => {
    if (!uploading) return undefined;
    let release = () => {}, over = false;
    keepAwake().then((f) => { if (over) f(); else release = f; });
    const id = setInterval(() => beat((n) => n + 1), 2000);
    return () => { over = true; release(); clearInterval(id); };
  }, [uploading]);
  useEffect(() => {
    if (!uploading) return undefined;
    const warn = (e) => { e.preventDefault(); e.returnValue = ""; };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [uploading]);

  return (
    <div className="ric">
      <style>{CSS}</style>
      <main className="wrap">
        <div className="brand"><span className="wordmark">House of Creators</span></div>
        {load.status === "loading" && <div className="card msg"><p className="muted">Apro le tue riprese…</p></div>}
        {load.status === "invalid" && <div className="card msg"><h2>Link non valido</h2><p className="muted">Controlla di averlo copiato tutto, o chiedine uno nuovo a chi te l'ha mandato.</p></div>}
        {load.status === "expired" && <div className="card msg"><h2>Questo link è scaduto</h2><p className="muted">Chiedine uno nuovo a chi te l'ha mandato.</p></div>}
        {load.status === "error" && <div className="card msg"><h2>Non riesco ad aprire la pagina</h2><p className="muted">{load.error || "Controlla la connessione e riprova."}</p><button className="btn ghost" onClick={refresh}>Riprova</button></div>}
        {load.status === "ready" && load.stale && <div className="card stale small" role="status">Non riesco ad aggiornare la pagina: quello che vedi potrebbe non essere l&apos;ultimo. <button className="link" onClick={refresh}>Riprova</button></div>}
        {load.status === "ready" && <Ready d={load.data} q={q} queue={queue.current} onRemove={removeTake} />}
        {uploading && <UploadBar q={q} />}
        {inlineErr && <div className={`toast${uploading ? " up" : ""}`} role="alert">{inlineErr}</div>}
      </main>
    </div>
  );
}

/** In fondo allo schermo, sempre visibile: a che punto è la coda, qualunque ripresa stia guardando. */
function UploadBar({ q }) {
  const it = q.items.find((x) => x.id === q.active);
  const n = Math.min(q.done + 1, q.total || 1);
  const eta = it ? etaText(etaSeconds(it)) : "";
  return (
    <div className="upbar">
      {/* lo legge lo screen reader: solo quando cambia il file, non a ogni secondo */}
      <span role="status"><strong>{q.total > 1 ? `Carico ${n} di ${q.total}` : "Carico il video"}</strong>{it?.title ? ` · ${it.title}` : ""}</span>
      <span className="small">{it && stalled(it) ? "La rete è lenta o assente: riprendo da dove ero." : `${eta ? `${eta[0].toUpperCase()}${eta.slice(1)}. ` : ""}Tieni aperta questa pagina.`}</span>
    </div>
  );
}

/** Dentro Instagram e simili la pagina può chiudersi da sola a metà caricamento: meglio dirlo prima. */
function InAppNotice() {
  const [app, setApp] = useState(null);
  const [copied, setCopied] = useState(false);
  useEffect(() => { setApp(inAppBrowser(navigator.userAgent)); }, []);
  if (!app) return null;
  const copy = async () => { try { await navigator.clipboard.writeText(window.location.href); setCopied(true); } catch { setCopied(false); } };
  return (
    <div className="card inapp">
      <p><strong>Sei dentro {app}.</strong> Per caricare i video apri la pagina nel browser del telefono: tocca i tre puntini in alto e scegli «Apri nel browser».</p>
      <button className="btn ghost small-btn" onClick={copy}>{copied ? "Link copiato" : "Copia il link"}</button>
    </div>
  );
}

/** Il video che spiega la pagina: si scarica solo se lo apre. */
function HowTo() {
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  return (
    <>
      <button className="btn ghost small-btn howto" onClick={() => setOpen(true)}>▶&ensp;Guarda come funziona&ensp;<span className="muted">{fmtDuration(RICHIESTE_MODELLA.durationSec)}</span></button>
      {open && <TutorialPlayer video={RICHIESTE_MODELLA} onClose={close} />}
    </>
  );
}

function Ready({ d, q, queue, onRemove }) {
  const hi = firstName(d.creatorName);
  const pct = d.total ? Math.round((d.delivered / d.total) * 100) : 0;
  const allIn = d.total > 0 && d.delivered === d.total;
  const allOk = d.state === "approvata";
  const redo = d.counts?.da_rifare || 0;
  // la scadenza riguarda ciò che non è mai stato caricato: un rifacimento non è un ritardo
  const missing = d.counts?.da_girare || 0;
  return (
    <>
      <InAppNotice />
      <header className="head">
        <p className="eyebrow">{hi ? `Ciao ${hi}` : "Le tue riprese"}</p>
        <h1>{d.title}</h1>
        {redo > 0 && missing === 0 && <p className="due">{redo === 1 ? "C'è una ripresa da rifare" : `Ci sono ${redo} riprese da rifare`}: trovi la nota qui sotto.</p>}
        {missing > 0 && <p className={`due${d.deadlineText?.late ? " late" : ""}`}>
          {d.deadlineText?.late ? `La scadenza è ${d.deadlineText.text.replace("scaduta", "passata")}: carica appena puoi.` : `Da caricare ${d.deadlineText?.text}${d.deadlineText?.left ? ` · ${d.deadlineText.left}` : ""}.`}
        </p>}
        <div className="progress" aria-label={`${d.delivered} di ${d.total} riprese caricate`}>
          <div className="bar"><span style={{ width: `${pct}%` }} /></div>
          <span className="small muted">{d.delivered} di {d.total} {d.total === 1 ? "ripresa caricata" : "riprese caricate"}{redo ? ` · ${redo} da rifare` : ""}</span>
        </div>
      </header>

      {!allOk && <HowTo />}

      {allOk && <div className="card done"><h2>Tutto approvato</h2><p className="muted">Grazie! Le riprese sono tutte a posto.</p></div>}
      {!allOk && allIn && !redo && !q.items.length && <div className="card done"><h2>Hai caricato tutto</h2><p className="muted">Grazie! Le guardiamo e, se serve rifare qualcosa, la trovi segnata qui sotto con la nota.</p></div>}

      {d.note && <section className="card note"><p className="eyebrow">Per questa volta</p><p className="pre">{d.note}</p></section>}

      <p className="small muted rule-line">Le modifiche te le chiediamo solo su ciò che è scritto qui. Dove c'è un video di esempio, guardalo prima di girare.</p>

      <ol className="shots">
        {d.shots.map((s) => <Shot key={s.id} s={s} total={d.total} q={q} mine={q.items.filter((x) => x.shotId === s.id)} queue={queue} onRemove={onRemove} uploads={d.uploads} />)}
      </ol>
      <p className="small muted center">{q.items.length ? "Quando ha finito di caricare puoi" : "Puoi"} chiudere la pagina e riaprire lo stesso link quando vuoi: ciò che hai caricato resta qui.</p>
    </>
  );
}

function Shot({ s, total, q, mine, queue, onRemove, uploads }) {
  const uploadingHere = mine.some((x) => ["queued", "up", "confirm"].includes(x.status));
  const waiting = mine.some((x) => x.status === "pending");
  const [preparing, setPreparing] = useState(false); // ha toccato «carica»: il telefono prepara i video
  // «annulla» nella galleria: React non passa l'evento cancel degli input, si ascolta a mano
  useEffect(() => { if (!preparing) return undefined; const id = setTimeout(() => setPreparing(false), 120_000); return () => clearTimeout(id); }, [preparing]);
  const picker = useCallback((el) => { el?.addEventListener("cancel", () => setPreparing(false)); }, []);
  const label = STATE_LABEL[s.state];
  const [removing, setRemoving] = useState(null); // pathname di cui si chiede conferma
  return (
    <li className={`card shot st-${s.state}`}>
      <div className="shot-head">
        <span className="eyebrow">Ripresa {s.n} di {total}</span>
        <span className={`chip c-${s.state}`}>{s.state === "approvata" ? "✓ " : ""}{label}</span>
      </div>
      <h2>{s.title}</h2>

      {s.state === "da_rifare" && s.redoNote && <div className="redo"><strong>Da rifare:</strong> {s.redoNote}</div>}

      {(s.ref?.url || s.refLink) && (
        <div className="ref">
          {s.ref?.url && s.ref.family === "video" && <video src={s.ref.url} autoPlay muted loop playsInline controls preload="metadata" />}
          {s.ref?.url && s.ref.family === "photo" && <img src={s.ref.url} alt={`Esempio per ${s.title}`} />}
          {s.refLink && <a className="btn ghost small-btn" href={s.refLink} target="_blank" rel="noopener noreferrer">{s.ref?.url ? "Apri anche il link di esempio" : "Apri il video di esempio"} ↗</a>}
        </div>
      )}

      <dl className="brief">
        {s.what && <><dt>Cosa fare</dt><dd className="pre">{s.what}</dd></>}
        {s.outfit && <><dt>Outfit</dt><dd>{s.outfit}</dd></>}
        {s.line && <><dt>Cosa dire</dt><dd className="quote pre">«{s.line}»</dd></>}
      </dl>
      {s.voice?.url && <div className="voice"><span className="small muted">Nota vocale</span><audio src={s.voice.url} controls preload="none" /></div>}

      {s.takes.length > 0 && (
        <div className="takes">
          <p className="small muted">{s.takes.length === 1 ? "Il tuo file" : `I tuoi ${s.takes.length} file`}</p>
          <ul>
            {s.takes.map((t) => (
              <li key={t.pathname}>
                {t.url && t.family === "video" && <video src={`${t.url}#t=0.1`} preload="metadata" playsInline controls />}
                {t.url && t.family === "photo" && <img src={t.url} alt="La tua ripresa" />}
                {!t.url && <div className="noprev small muted">Anteprima non disponibile</div>}
                <div className="take-meta small muted">
                  <span>{new Date(t.at).toLocaleString("it-IT", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })} · {fmtBytes(t.size)}</span>
                  {t.removable && !uploadingHere && removing !== t.pathname && <button className="link tap" onClick={() => setRemoving(t.pathname)}>Togli</button>}
                  {removing === t.pathname && <span className="sure">Lo tolgo? <button className="link tap bad" onClick={() => { setRemoving(null); onRemove(t.pathname); }}>Sì, togli</button><button className="link tap" onClick={() => setRemoving(null)}>No</button></span>}
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}

      {mine.length > 0 && (
        <ul className="queue">
          {mine.map((x) => <QueueItem key={x.id} x={x} active={x.id === q.active} queue={queue} />)}
        </ul>
      )}
      {!uploadingHere && s.upload && !s.upload.ok && s.state !== "approvata" && <p className="small muted">{s.upload.error}</p>}

      {!waiting && s.upload?.ok && uploads && (
        <label className={`btn upload${s.takes.length || uploadingHere ? " ghost" : ""}`} onClick={() => setPreparing(true)}>
          {uploadingHere ? "Aggiungi altri file" : s.state === "da_rifare" ? "Carica la nuova versione" : s.takes.length ? "Carica un'altra versione" : "Carica la ripresa"}
          <input type="file" accept="video/*,image/*" multiple
            ref={picker} onClick={(e) => e.stopPropagation()}
            onChange={(e) => { const fs = [...(e.target.files || [])]; e.target.value = ""; setPreparing(false); if (fs.length) queue?.add({ id: s.id, title: s.title }, fs); }} />
        </label>
      )}
      {preparing && <p className="small muted">Se il video è lungo, il telefono ci mette un po&apos; a prepararlo: aspetta qui.</p>}
      {!uploads && <p className="small muted">Il caricamento non è attivo in questo momento: riprova più tardi.</p>}
      {s.state === "da_vedere" && !uploadingHere && <p className="small muted">La stiamo guardando. Se serve rifarla te la segniamo qui con una nota.</p>}
    </li>
  );
}

function QueueItem({ x, active, queue }) {
  const pct = x.size ? Math.min(100, Math.round(((x.loaded || 0) / x.size) * 100)) : 0;
  const eta = active ? etaText(etaSeconds(x)) : "";
  if (x.status === "pending") return <li className="qi"><p className="small">{WAITING}</p></li>;
  if (x.status === "err") return (
    <li className="qi">
      <p className="err small" role="alert">{x.name ? `${x.name}: ` : ""}{x.err}</p>
      <div className="qa">
        {x.file && x.again && <button className="btn small-btn" onClick={() => queue?.retry(x.id)}>Riprova con lo stesso file</button>}
        <button className="link tap" onClick={() => queue?.cancel(x.id)}>Togli dall&apos;elenco</button>
      </div>
    </li>
  );
  return (
    <li className="qi">
      <div className="qh small"><span className="qn">{x.name}</span>{x.status !== "confirm" && <button className="link tap" onClick={() => queue?.cancel(x.id)}>{x.status === "up" ? "Annulla" : "Togli"}</button>}</div>
      {x.status === "queued" && <p className="small muted">In fila · {fmtBytes(x.size)}</p>}
      {x.status !== "queued" && <div className="bar"><span style={{ width: `${x.status === "confirm" ? 100 : pct}%` }} /></div>}
      {x.status === "up" && <p className="small">{stalled(x) ? "La rete è lenta o assente: riprendo da dove ero." : `${progressText(x.loaded || 0, x.size)}${eta ? ` · ${eta}` : ""}`}</p>}
      {x.status === "confirm" && <p className="small">Arrivato, lo registro…</p>}
    </li>
  );
}

// Palette fissa chiara, come la scheda numeri: la modella la apre da un messaggio, sul telefono.
const CSS = `
body { background: #F5F4F0; }
.ric { --bg:#F5F4F0; --surface:#FFFFFF; --ink:#16161A; --muted:#6A6A72; --line:#E4E2DC; --soft:#F0EFEA;
  --accent:#2F54D6; --accent-soft:#EAEFFD; --ok:#1F7A4D; --ok-soft:#E7F3EC; --warn:#9A5B00; --warn-soft:#FBF1DF; --bad:#B4332E;
  min-height:100vh; background:var(--bg); color:var(--ink); color-scheme: light;
  font-family: var(--cp-font), Inter, -apple-system, system-ui, "Segoe UI", sans-serif; font-size:16px; line-height:1.55; -webkit-font-smoothing:antialiased; }
.ric *{ box-sizing:border-box; }
.ric .wrap{ max-width:720px; margin:0 auto; padding: 18px max(16px, env(safe-area-inset-right,0px)) 120px max(16px, env(safe-area-inset-left,0px)); display:grid; gap:18px; }
.ric h1,.ric h2{ margin:0; letter-spacing:-0.015em; text-wrap:balance; }
.ric h1{ font-size:clamp(1.7rem,6vw,2.3rem); line-height:1.1; font-weight:650; }
.ric h2{ font-size:1.25rem; font-weight:650; line-height:1.25; }
.ric p{ margin:0; }
.ric a{ color:var(--accent); }
.ric .brand{ display:flex; justify-content:center; padding:2px 0 4px; }
.ric .wordmark{ font-size:.74rem; letter-spacing:.22em; text-transform:uppercase; color:var(--muted); font-weight:600; }
.ric .eyebrow{ font-size:.74rem; letter-spacing:.08em; text-transform:uppercase; color:var(--muted); font-weight:600; }
.ric .muted{ color:var(--muted); }
.ric .small{ font-size:.88rem; }
.ric .center{ text-align:center; }
.ric .err{ color:var(--bad); }
.ric .pre{ white-space:pre-wrap; }
.ric .card{ background:var(--surface); border:1px solid var(--line); border-radius:18px; padding:20px; min-width:0; }
.ric .msg{ display:grid; gap:10px; text-align:center; padding:40px 22px; justify-items:center; }
.ric .head{ display:grid; gap:10px; padding:6px 0 2px; }
.ric .due{ font-size:1.02rem; }
.ric .due.late{ color:var(--warn); }
.ric .progress{ display:grid; gap:6px; }
.ric .bar{ height:6px; border-radius:9px; background:var(--line); overflow:hidden; }
.ric .bar span{ display:block; height:100%; background:var(--ink); border-radius:9px; transition:width .25s ease; }
.ric .done{ border-color:var(--ok); background:var(--ok-soft); display:grid; gap:4px; }
.ric .note{ display:grid; gap:6px; }
.ric .rule-line{ padding:0 4px; }
.ric .shots{ list-style:none; margin:0; padding:0; display:grid; gap:16px; }
.ric .shot{ display:grid; gap:14px; }
.ric .shot.st-approvata{ opacity:.86; }
.ric .shot-head{ display:flex; justify-content:space-between; align-items:center; gap:10px; flex-wrap:wrap; }
.ric .chip{ font-size:.8rem; font-weight:600; border-radius:999px; padding:4px 10px; border:1px solid var(--line); background:var(--soft); color:var(--muted); white-space:nowrap; }
.ric .chip.c-da_rifare{ background:var(--warn-soft); border-color:var(--warn); color:var(--warn); }
.ric .chip.c-da_vedere{ background:var(--accent-soft); border-color:var(--accent); color:var(--accent); border-style:dashed; }
.ric .chip.c-approvata{ background:var(--ok-soft); border-color:var(--ok); color:var(--ok); }
.ric .redo{ background:var(--warn-soft); border:1px solid var(--warn); color:#5c3700; border-radius:12px; padding:12px 14px; }
.ric .ref{ display:grid; gap:10px; }
.ric .ref video, .ric .ref img{ width:100%; max-height:70vh; border-radius:14px; background:#111; object-fit:contain; display:block; }
.ric .brief{ margin:0; display:grid; gap:4px 0; }
.ric .brief dt{ font-size:.74rem; letter-spacing:.08em; text-transform:uppercase; color:var(--muted); font-weight:600; margin-top:8px; }
.ric .brief dt:first-child{ margin-top:0; }
.ric .brief dd{ margin:0; }
.ric .quote{ font-size:1.08rem; font-weight:500; }
.ric .voice{ display:grid; gap:6px; }
.ric .voice audio{ width:100%; }
.ric .takes{ display:grid; gap:8px; border-top:1px solid var(--line); padding-top:12px; }
.ric .takes ul{ list-style:none; margin:0; padding:0; display:grid; grid-template-columns:repeat(auto-fill,minmax(140px,1fr)); gap:10px; }
.ric .takes li{ display:grid; gap:4px; min-width:0; }
.ric .takes video, .ric .takes img{ width:100%; aspect-ratio:9/16; object-fit:cover; border-radius:10px; background:#111; display:block; }
.ric .noprev{ aspect-ratio:9/16; border-radius:10px; background:var(--soft); display:grid; place-items:center; text-align:center; padding:8px; }
.ric .take-meta{ display:flex; justify-content:space-between; gap:6px; flex-wrap:wrap; }
.ric .link{ font:inherit; background:none; border:0; color:var(--accent); padding:0; cursor:pointer; text-decoration:underline; }
.ric .tap{ min-height:40px; padding:6px 8px; }
.ric .bad{ color:var(--bad); }
.ric .sure{ display:inline-flex; align-items:center; flex-wrap:wrap; gap:2px; }
.ric .stale{ background:var(--warn-soft); border-color:var(--warn); color:#5c3700; padding:12px 16px; }
.ric .queue{ list-style:none; margin:0; padding:0; display:grid; gap:10px; }
.ric .qi{ display:grid; gap:6px; border:1px solid var(--line); border-radius:12px; padding:12px 14px; min-width:0; }
.ric .qi .bar span{ background:var(--accent); }
.ric .qh{ display:flex; justify-content:space-between; align-items:center; gap:10px; min-width:0; }
.ric .qn{ overflow:hidden; text-overflow:ellipsis; white-space:nowrap; min-width:0; }
.ric .qa{ display:flex; flex-wrap:wrap; gap:8px; align-items:center; }
.ric .inapp{ background:var(--warn-soft); border-color:var(--warn); color:#5c3700; display:grid; gap:10px; }
.ric .upbar{ position:fixed; left:0; right:0; bottom:0; z-index:5; background:var(--ink); color:#fff; padding:12px 16px max(12px, env(safe-area-inset-bottom,0px)); display:grid; gap:2px; text-align:center; }
.ric .upbar .small{ opacity:.8; }
.ric .btn{ font:inherit; font-weight:600; font-size:1rem; background:var(--ink); color:#fff; border:1px solid var(--ink); border-radius:12px; padding:13px 20px; cursor:pointer; min-height:50px; display:inline-flex; align-items:center; justify-content:center; text-decoration:none; text-align:center; }
.ric .btn.ghost{ background:transparent; color:var(--ink); border-color:var(--line); }
.ric .small-btn{ min-height:42px; font-size:.92rem; justify-self:start; }
.ric .howto{ background:var(--surface); }
.ric .upload{ position:relative; width:100%; }
.ric .upload input{ position:absolute; inset:0; opacity:0; cursor:pointer; width:100%; }
.ric .toast{ position:fixed; z-index:6; left:16px; right:16px; bottom:max(16px, env(safe-area-inset-bottom,0px)); background:var(--ink); color:#fff; border-radius:12px; padding:12px 16px; max-width:688px; margin:0 auto; }
.ric .toast.up{ bottom:calc(84px + env(safe-area-inset-bottom,0px)); }
.ric button:focus-visible, .ric a:focus-visible, .ric .upload:focus-within{ outline:2px solid var(--accent); outline-offset:2px; }
`;
