"use client";
/**
 * La ripresa a tutto schermo (03/12/2026), sul modello delle storie di Instagram: il video di esempio
 * scorre dietro, sopra due righe su cosa fare, sotto «Gira adesso». Prima l'esempio si apriva FUORI
 * dalla pagina (su Instagram) e la scheda sembrava un modulo: chi fa contenuti vive già in quel gesto.
 *
 * - in alto i segmenti delle riprese (pieni = caricate), tocchi a sinistra/destra per passare
 * - «Gira adesso» apre direttamente la fotocamera; «Dal rullino» per i video già girati. Nell'app (versione col
 *   gobbo) «Gira adesso» apre invece la fotocamera dell'app con la frase da dire sullo schermo, a piena qualità
 * - scelto il video parte il caricamento (la coda è quella della pagina) e si passa alla prossima;
 *   all'ultima, la festa. Chiudere la scheda non ferma il caricamento.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { inCreatorApp, appHasGobbo, askApp, onAppTake } from "@/lib/richieste-app";

const TODO = (s) => s.state === "da_girare" || s.state === "da_rifare";

export function ShotStage({ d, q, queue, startId, onClose }) {
  const shots = d.shots;
  const [id, setId] = useState(startId || shots[0]?.id);
  const [sent, setSent] = useState(null); // id della ripresa appena mandata: due secondi di «partito»
  const [done, setDone] = useState(false);
  const [muted, setMuted] = useState(true);
  const [app, setApp] = useState(false);
  const [gobbo, setGobbo] = useState(false);
  const [takeErr, setTakeErr] = useState(null);
  useEffect(() => { setApp(inCreatorApp()); setGobbo(appHasGobbo()); }, []);
  // a che punto è la coda, sempre in vista anche qui sopra (la barra della pagina resta sotto)
  const active = q.items.find((x) => x.id === q.active);
  const busy = q.items.some((x) => ["queued", "up", "confirm"].includes(x.status));
  const pct = active?.size ? Math.min(100, Math.round(((active.loaded || 0) / active.size) * 100)) : 0;
  const upText = busy ? `Carico ${Math.min(q.done + 1, q.total || 1)} di ${q.total || 1}${active ? ` · ${active.status === "confirm" ? "quasi fatto" : `${pct}%`}` : ""}` : "";
  const at = Math.max(0, shots.findIndex((s) => s.id === id));
  const s = shots[at];
  const working = useCallback((x) => q.items.some((it) => it.shotId === x.id && it.status !== "err"), [q.items]);
  const filled = (x) => !TODO(x) || working(x);
  const next = useMemo(() => {
    const after = [...shots.slice(at + 1), ...shots.slice(0, at)];
    return after.find((x) => TODO(x) && !working(x)) || null;
  }, [shots, at, working]);

  // il video girato col gobbo dell'app torna qui e parte come uno scelto dal rullino
  const pickRef = useRef(picked);
  pickRef.current = picked;
  useEffect(() => onAppTake((shotId, file, err) => {
    const target = shots.find((x) => x.id === shotId);
    if (err || !file || !target) { setTakeErr("Non riesco a prendere il video appena girato: caricalo dal rullino."); return; }
    setTakeErr(null);
    pickRef.current([file], target);
  }), [shots]);

  // la pagina sotto non scorre mentre la scheda è aperta
  useEffect(() => { const o = document.body.style.overflow; document.body.style.overflow = "hidden"; return () => { document.body.style.overflow = o; }; }, []);
  useEffect(() => { const k = (e) => { if (e.key === "Escape") onClose(); if (e.key === "ArrowRight") go(1); if (e.key === "ArrowLeft") go(-1); }; window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k); });

  function go(step) { const i = at + step; if (i >= 0 && i < shots.length) { setId(shots[i].id); setSent(null); } }

  function picked(files, target = s) {
    if (!files.length || !target) return;
    queue?.add({ id: target.id, title: target.title }, files);
    setId(target.id);
    setSent(target.id);
    // un attimo per vedere che è partito, poi la prossima da girare; se non ce ne sono, la festa
    setTimeout(() => {
      setSent(null);
      if (next) setId(next.id);
      else setDone(true);
    }, 1600);
  }

  if (done) return (
    <div className="stage stage-done" role="dialog" aria-modal="true" aria-label="Riprese caricate">
      <div className="party">
        <div className="tick" aria-hidden>✓</div>
        <h2>Fatto!</h2>
        <p>{shots.length === 1 ? "La ripresa sta arrivando." : `Tutte le ${shots.length} riprese stanno arrivando.`} Le guardiamo e, se serve rifare qualcosa, ti avvisiamo.</p>
        {busy && <p className="small soft">{upText}. Tieni aperta {app ? "l'app" : "questa pagina"} finché finisce.</p>}
        <button className="sbtn" onClick={onClose}>Torna alle riprese</button>
      </div>
    </div>
  );
  if (!s) return null;

  const vid = s.ref?.url && s.ref.family === "video";
  const pic = s.ref?.url && s.ref.family === "photo";
  const mine = working(s);
  const finished = s.state === "da_vedere" || s.state === "approvata";

  return (
    <div className="stage" role="dialog" aria-modal="true" aria-label={`Ripresa ${s.n} di ${shots.length}`}>
      <div className="media">
        {vid && <video key={s.id} src={s.ref.url} autoPlay muted={muted} loop playsInline preload="auto" />}
        {pic && <img key={s.id} src={s.ref.url} alt="" />}
        {!vid && !pic && <div className="noref"><span>{s.title}</span></div>}
      </div>

      <div className="top">
        {upText && <div className="uppill" role="status">{upText}</div>}
        <div className="segs" aria-hidden>{shots.map((x, i) => <span key={x.id} className={`${i === at ? "cur" : ""} ${filled(x) ? "full" : ""}`} />)}</div>
        <div className="toprow">
          <span className="label">Ripresa {s.n} di {shots.length}{s.title !== `Ripresa ${s.n}` ? ` · ${s.title}` : ""}</span>
          <span className="tools">
            {vid && <button className="ic" onClick={() => setMuted((m) => !m)} aria-label={muted ? "Attiva l'audio dell'esempio" : "Togli l'audio"}>{muted ? "🔇" : "🔊"}</button>}
            <button className="ic" onClick={onClose} aria-label="Chiudi">✕</button>
          </span>
        </div>
      </div>

      {/* tocchi ai lati per passare da una ripresa all'altra, come nelle storie */}
      {at > 0 && <button className="zone left" onClick={() => go(-1)} aria-label="Ripresa precedente" />}
      {at < shots.length - 1 && <button className="zone right" onClick={() => go(1)} aria-label="Ripresa successiva" />}

      <div className="sheet">
        {s.state === "da_rifare" && s.redoNote && <p className="redo-s"><strong>Da rifare:</strong> {s.redoNote}</p>}
        {!vid && !pic && s.refLink && <a className="reflink" href={s.refLink} target="_blank" rel="noopener noreferrer">Guarda l&apos;esempio ↗</a>}
        {s.what && <p className="what pre">{s.what}</p>}
        {s.line && <p className="line pre">«{s.line}»</p>}
        <div className="chips">
          {s.outfit && <span className="schip">Outfit: {s.outfit}</span>}
          {s.voice?.url && <Voice src={s.voice.url} />}
        </div>

        {takeErr && <p className="redo-s" role="alert">{takeErr}</p>}
        {sent === s.id ? (
          <div className="sent" role="status">✓ Partito! {next ? "Passiamo alla prossima…" : ""}</div>
        ) : finished && !mine ? (
          <div className="after">
            <p className="small soft">{s.state === "approvata" ? "✓ Approvata." : "Caricata: la stiamo guardando."}</p>
            {next ? <button className="sbtn" onClick={() => setId(next.id)}>Vai alla prossima da girare</button> : <button className="sbtn ghost" onClick={onClose}>Torna alle riprese</button>}
          </div>
        ) : mine ? (
          <div className="after">
            <p className="small soft">Sta caricando. Intanto puoi passare alla prossima.</p>
            {next ? <button className="sbtn" onClick={() => setId(next.id)}>Vai alla prossima</button> : <button className="sbtn ghost" onClick={onClose}>Torna alle riprese</button>}
          </div>
        ) : !s.upload?.ok || !d.uploads ? (
          <p className="small soft">{s.upload?.error || "Il caricamento non è attivo in questo momento: riprova più tardi."}</p>
        ) : (
          <div className="acts">
            {gobbo
              ? <button className="sbtn" onClick={() => askApp("gobbo", { shotId: s.id, title: s.title, line: s.line || "", what: s.what || "" })}>{s.state === "da_rifare" ? "Rigira adesso" : "Gira adesso"}</button>
              : <Pick className="sbtn" capture onFiles={picked}>{s.state === "da_rifare" ? "Rigira adesso" : "Gira adesso"}</Pick>}
            <Pick className="sbtn ghost" onFiles={picked}>Dal rullino</Pick>
          </div>
        )}
      </div>
    </div>
  );
}

/** «Gira adesso» apre direttamente la fotocamera (capture); «Dal rullino» la galleria, anche più video insieme. */
function Pick({ className, capture, onFiles, children }) {
  const ref = useRef(null);
  return (
    <label className={className}>
      {children}
      <input ref={ref} type="file" accept={capture ? "video/*" : "video/*,image/*"} multiple={!capture} {...(capture ? { capture: "user" } : {})}
        onChange={(e) => { const fs = [...(e.target.files || [])]; e.target.value = ""; onFiles(fs); }} />
    </label>
  );
}

function Voice({ src }) {
  const a = useRef(null);
  const [on, setOn] = useState(false);
  return (
    <button className="schip play" onClick={() => { const el = a.current; if (!el) return; if (el.paused) { el.play(); setOn(true); } else { el.pause(); setOn(false); } }}>
      {on ? "❚❚ Nota vocale" : "▶ Nota vocale"}
      <audio ref={a} src={src} preload="none" onEnded={() => setOn(false)} />
    </button>
  );
}

// Il video di esempio è il protagonista: scuro, a tutto schermo, testo bianco su sfumatura (come le storie).
export const STAGE_CSS = `
.stage{ position:fixed; inset:0; z-index:80; background:#000; color:#fff; display:grid; overflow:hidden; font-family: var(--cp-font), Inter, -apple-system, system-ui, sans-serif; -webkit-tap-highlight-color: transparent; }
.stage .media{ position:absolute; inset:0; display:grid; place-items:center; background:#0b0b0d; }
.stage .media video, .stage .media img{ width:100%; height:100%; object-fit:cover; display:block; }
.stage .noref{ width:100%; height:100%; display:grid; place-items:center; padding:24px; background: radial-gradient(120% 80% at 50% 20%, #2a2a33 0%, #0b0b0d 70%); }
.stage .noref span{ font-size:clamp(1.8rem,8vw,2.6rem); font-weight:650; text-align:center; letter-spacing:-0.02em; }
.stage .top{ position:absolute; left:0; right:0; top:0; padding: calc(10px + env(safe-area-inset-top,0px)) 14px 30px; background: linear-gradient(rgba(0,0,0,.55), rgba(0,0,0,0)); z-index:3; display:grid; gap:10px; }
.stage .segs{ display:flex; gap:4px; }
.stage .uppill{ justify-self:center; font-size:.82rem; font-weight:600; background:rgba(0,0,0,.5); border-radius:999px; padding:5px 12px; }
.stage .segs span{ flex:1; height:3px; border-radius:3px; background:rgba(255,255,255,.32); }
.stage .segs span.full{ background:rgba(255,255,255,.85); }
.stage .segs span.cur{ background:#fff; box-shadow:0 0 0 1px rgba(255,255,255,.5); }
.stage .toprow{ display:flex; justify-content:space-between; align-items:center; gap:10px; }
.stage .label{ font-size:.92rem; font-weight:600; text-shadow:0 1px 6px rgba(0,0,0,.5); min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.stage .tools{ display:flex; gap:6px; flex:none; }
.stage .ic{ width:40px; height:40px; border-radius:999px; border:0; background:rgba(0,0,0,.35); color:#fff; font-size:1rem; cursor:pointer; }
.stage .zone{ position:absolute; top:90px; bottom:45%; width:30%; border:0; background:transparent; z-index:2; cursor:pointer; }
.stage .zone.left{ left:0; } .stage .zone.right{ right:0; }
.stage .sheet{ position:absolute; left:0; right:0; bottom:0; z-index:3; padding: 60px 18px calc(18px + env(safe-area-inset-bottom,0px)); background: linear-gradient(rgba(0,0,0,0), rgba(0,0,0,.72) 28%, rgba(0,0,0,.9)); display:grid; gap:10px; max-height:62vh; overflow:auto; }
.stage .what{ font-size:1.05rem; line-height:1.45; }
.stage .line{ font-size:1.25rem; font-weight:600; line-height:1.35; }
.stage .redo-s{ background:rgba(255,184,77,.18); border:1px solid rgba(255,184,77,.7); border-radius:12px; padding:10px 12px; color:#ffe2b0; }
.stage .reflink{ justify-self:start; color:#fff; font-weight:600; background:rgba(255,255,255,.16); border-radius:999px; padding:9px 14px; text-decoration:none; }
.stage .chips{ display:flex; gap:8px; flex-wrap:wrap; }
.stage .chips:empty{ display:none; }
.stage .schip{ font:inherit; font-size:.88rem; color:#fff; background:rgba(255,255,255,.16); border:0; border-radius:999px; padding:7px 12px; }
.stage .schip.play{ cursor:pointer; }
.stage .acts{ display:grid; grid-template-columns: 1.6fr 1fr; gap:10px; margin-top:4px; }
.stage .sbtn{ position:relative; display:flex; align-items:center; justify-content:center; min-height:54px; border-radius:16px; border:0; background:#fff; color:#111; font:inherit; font-weight:650; font-size:1.05rem; cursor:pointer; text-align:center; padding:0 14px; }
.stage .sbtn.ghost{ background:rgba(255,255,255,.16); color:#fff; }
.stage .sbtn input{ position:absolute; inset:0; opacity:0; width:100%; height:100%; cursor:pointer; }
.stage .after{ display:grid; gap:10px; }
.stage .soft{ color:rgba(255,255,255,.75); }
.stage .small{ font-size:.88rem; }
.stage .sent{ min-height:54px; border-radius:16px; display:grid; place-items:center; background:#1F7A4D; font-weight:650; font-size:1.05rem; animation: pop .35s ease-out; }
.stage .pre{ white-space:pre-wrap; }
.stage-done{ place-items:center; background: radial-gradient(120% 90% at 50% 30%, #1d3b2c 0%, #07120c 75%); }
.stage .party{ display:grid; gap:12px; justify-items:center; text-align:center; padding:28px; max-width:420px; }
.stage .party h2{ font-size:2.2rem; margin:0; }
.stage .party .sbtn{ width:100%; margin-top:10px; }
.stage .tick{ width:92px; height:92px; border-radius:999px; display:grid; place-items:center; background:#1F7A4D; font-size:2.6rem; font-weight:700; animation: pop .5s cubic-bezier(.2,1.4,.4,1); }
@keyframes pop{ from{ transform:scale(.6); opacity:0; } to{ transform:scale(1); opacity:1; } }
@media (prefers-reduced-motion: reduce){ .stage .tick, .stage .sent{ animation:none; } }
@media (min-width: 700px){ .stage .media video, .stage .media img{ object-fit:contain; } .stage .sheet{ padding-left: max(18px, calc(50% - 300px)); padding-right: max(18px, calc(50% - 300px)); } }
`;
