"use client";

/**
 * /richiesta/[token] — le riprese da girare, viste dalla modella (26/11/2026).
 *
 * Pagina ESTERNA senza chrome interno (AppShell.isBareRoute): la modella non ha un account, il link
 * personale è l'auth. Una ripresa alla volta (01/12/2026: prima erano tutte in fila, con tutti gli esempi
 * che partivano insieme): in alto i numeri delle riprese, poi il video di esempio, cosa fare, outfit, cosa
 * dire, la nota vocale; sotto, il caricamento dal telefono (dritto nello spazio privato, a pezzi, con lo
 * schermo tenuto acceso). Mentre carica una può guardare la successiva. Di solito ci arriva dalla sua
 * pagina fissa, /riprese/[token].
 *
 * Regole dallo studio (reports/richieste-modella-cp.html): riferimento per OGNI ripresa, scadenza
 * scritta in parole, le modifiche si chiedono solo su ciò che è scritto qui, la nota di «da rifare»
 * accanto alla ripresa. Il tono non mette fretta: la scadenza si dice, non si urla.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { useParams } from "next/navigation";
import { uploadMedia, keepAwake, retryPending, stillPending, dropUpload } from "@/lib/richieste-upload-client";
import { fmtBytes, firstName } from "@/lib/richieste-core";
import { MODEL_CSS } from "@/components/richieste/model-css";
import { HowTo } from "@/components/richieste/HowTo";
import { InAppNotice } from "@/components/richieste/InAppNotice";
import { ShotStage, STAGE_CSS } from "@/components/richieste/ShotStage";
import { createQueue, etaSeconds, etaText, stalled, progressText } from "@/lib/richieste-queue";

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
      <style>{MODEL_CSS + STAGE_CSS}</style>
      <main className="wrap">
        <div className="brand"><span className="wordmark">House of Creators</span></div>
        <BackHome />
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

/** Il ritorno alla sua pagina: c'è solo se su questo telefono l'ha già aperta (il suo link non sta qui). */
function BackHome() {
  const [href, setHref] = useState(null);
  useEffect(() => { try { const t = localStorage.getItem("ric-spazio"); if (/^[a-f0-9]{32}$/.test(t || "")) setHref(`/riprese/${t}`); } catch { /* niente */ } }, []);
  // ricarica vera: se c'è un caricamento in corso il browser chiede conferma
  return href ? <a className="back" href={href}>‹ Le mie riprese</a> : null;
}

function Ready({ d, q, queue, onRemove }) {
  const hi = firstName(d.creatorName);
  const pct = d.total ? Math.round((d.delivered / d.total) * 100) : 0;
  const allIn = d.total > 0 && d.delivered === d.total;
  const allOk = d.state === "approvata";
  const redo = d.counts?.da_rifare || 0;
  // la scadenza riguarda ciò che non è mai stato caricato: un rifacimento non è un ritardo
  const missing = d.counts?.da_girare || 0;
  // si parte dalla prima da fare; poi decide lei, una rilettura non la sposta
  const [cur, setCur] = useState(() => { const i = d.shots.findIndex((s) => s.state === "da_rifare" || s.state === "da_girare"); return d.shots[i < 0 ? 0 : i]?.id; });
  const at = Math.max(0, d.shots.findIndex((s) => s.id === cur));
  const top = useRef(null);
  const show = (i) => { setCur(d.shots[i].id); top.current?.scrollIntoView({ block: "start" }); };
  const working = (s) => q.items.some((x) => x.shotId === s.id && x.status !== "err");
  const shot = d.shots[at];
  const many = d.shots.length > 1;
  // la ripresa a tutto schermo (03/12/2026): si apre da «Inizia» della sua pagina (?gira=1) o dai pulsanti qui
  const firstTodo = d.shots.find((s) => s.state === "da_rifare" || s.state === "da_girare");
  const [stage, setStage] = useState(null);
  useEffect(() => {
    if (!firstTodo) return;
    const u = new URL(window.location.href);
    if (u.searchParams.get("gira") !== "1") return;
    setStage(firstTodo.id);
    u.searchParams.delete("gira"); // tornando indietro o rileggendo, non si riapre da sola
    window.history.replaceState(null, "", u.pathname + u.search);
  }, []);
  const closeStage = () => { if (stage) setCur(stage); setStage(null); };
  return (
    <>
      {stage && <ShotStage d={d} q={q} queue={queue} startId={stage} onClose={closeStage} />}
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

      {allOk && <div className="card done"><h2>Tutto approvato</h2><p className="muted">Grazie! Le riprese sono tutte a posto.</p></div>}
      {!allOk && allIn && !redo && !q.items.length && <div className="card done"><h2>Hai caricato tutto</h2><p className="muted">Grazie! Le guardiamo e, se serve rifare qualcosa, la trovi segnata qui sotto con la nota.</p></div>}

      {firstTodo && <button className="btn big" onClick={() => setStage(firstTodo.id)}>{firstTodo.state === "da_rifare" && missing === 0 ? "Rigira le riprese segnate" : d.delivered ? "Continua a girare" : "Inizia a girare"}</button>}

      {d.note && <section className="card note"><p className="eyebrow">Per questa volta</p><p className="pre">{d.note}</p></section>}

      <div ref={top} style={{ marginBottom: -18 }} />
      {many && (
        <nav className="steps" aria-label="Le riprese">
          {d.shots.map((s, i) => (
            <button key={s.id} className={`step s-${s.state}`} aria-current={i === at ? "step" : undefined} aria-label={`Ripresa ${s.n}: ${working(s) ? "in caricamento" : STATE_LABEL[s.state]}`} onClick={() => show(i)}>
              {s.n}{working(s) ? " ↑" : s.state === "approvata" ? " ✓" : s.state === "da_vedere" ? " •" : s.state === "da_rifare" ? " ↺" : ""}
            </button>
          ))}
        </nav>
      )}
      {/* la coda dei caricamenti vive nella pagina: cambiare ripresa non la ferma */}
      <ol className="shots">
        {shot && <Shot key={shot.id} s={shot} total={d.total} q={q} mine={q.items.filter((x) => x.shotId === shot.id)} queue={queue} onRemove={onRemove} uploads={d.uploads} onStage={() => setStage(shot.id)} />}
      </ol>
      {many && (
        <div className="stepnav">
          {at > 0 && <button className="btn ghost" onClick={() => show(at - 1)}>‹ Ripresa {at}</button>}
          {at < d.shots.length - 1 && <button className={`btn${["da_girare", "da_rifare"].includes(shot?.state) && !working(shot) ? " ghost" : ""}`} onClick={() => show(at + 1)}>Ripresa {at + 2} ›</button>}
        </div>
      )}
      <p className="small muted center">Le modifiche te le chiediamo solo su ciò che è scritto qui. Dove c'è un video di esempio, guardalo prima di girare.</p>

      {!allOk && <HowTo />}
      <p className="small muted center">{q.items.length ? "Quando ha finito di caricare puoi" : "Puoi"} chiudere la pagina e riaprire lo stesso link quando vuoi: ciò che hai caricato resta qui.</p>
    </>
  );
}

function Shot({ s, total, q, mine, queue, onRemove, uploads, onStage }) {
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
      {s.title !== `Ripresa ${s.n}` && <h2>{s.title}</h2>}

      {s.state === "da_rifare" && s.redoNote && <div className="redo"><strong>Da rifare:</strong> {s.redoNote}</div>}

      {(s.ref?.url || s.refLink) && (
        <div className="ref">
          {s.ref?.url && s.ref.family === "video" && <video src={s.ref.url} autoPlay muted loop playsInline controls preload="metadata" />}
          {s.ref?.url && s.ref.family === "photo" && <img src={s.ref.url} alt={`Esempio per ${s.title}`} />}
          {s.ref?.url && s.ref.family === "video" && <button className="btn ghost small-btn" onClick={onStage}>Guarda a tutto schermo</button>}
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
        <label className={`btn upload${(s.takes.length && s.state !== "da_rifare") || uploadingHere ? " ghost" : ""}`} onClick={() => setPreparing(true)}>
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
