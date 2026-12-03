"use client";

/**
 * /riprese/[token] — la pagina fissa della modella (01/12/2026). Un link solo, sempre lo stesso: cosa c'è
 * da fare adesso, cosa stiamo guardando, cosa è già fatto, e gli avvisi sul telefono.
 *
 * Pagina ESTERNA senza chrome interno (AppShell.isBareRoute): il link è l'auth. Non mostra le richieste
 * non ancora mandate né file: quelli stanno in /richiesta/[token]. Il tono non mette fretta.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { useParams } from "next/navigation";
import { firstName } from "@/lib/richieste-core";
import { MODEL_CSS } from "@/components/richieste/model-css";
import { InAppNotice } from "@/components/richieste/InAppNotice";
import { HowTo } from "@/components/richieste/HowTo";
import { PushCard } from "@/components/richieste/PushCard";
import { inCreatorApp } from "@/lib/richieste-app";

const API = (t) => `/api/riprese/${encodeURIComponent(t)}`;
const dayOf = (ts) => (ts ? new Date(ts).toLocaleDateString("it-IT", { day: "numeric", month: "long" }) : "");

export default function LeMieRiprese() {
  const { token } = useParams();
  const [load, setLoad] = useState({ status: "loading" });
  const [preview, setPreview] = useState(false);
  const lastRead = useRef(0);

  const refresh = useCallback(async () => {
    const pv = new URLSearchParams(window.location.search).get("anteprima") === "1";
    setPreview(pv);
    const fail = (next) => setLoad((old) => (old.status === "ready" ? { ...old, stale: true } : next));
    try {
      const r = await fetch(API(token) + (pv ? "?anteprima=1" : ""), { cache: "no-store" });
      const j = await r.json().catch(() => null);
      if (r.status === 404) { setLoad({ status: "invalid" }); return; }
      if (!r.ok || !j?.ok) { fail({ status: "error", error: j?.error }); return; }
      lastRead.current = Date.now();
      setLoad({ status: "ready", data: j });
      // per il ritorno dalla pagina di una richiesta, solo sul suo telefono
      if (!pv) { try { localStorage.setItem("ric-spazio", token); } catch { /* senza memoria locale non c'è il ritorno */ } }
    } catch { fail({ status: "error" }); }
  }, [token]);

  useEffect(() => {
    refresh();
    // chi rientra (o torna indietro da una richiesta) trova lo stato di adesso
    const back = () => { if (document.visibilityState === "visible" && Date.now() - lastRead.current > 5000) refresh(); };
    document.addEventListener("visibilitychange", back);
    window.addEventListener("pageshow", back);
    return () => { document.removeEventListener("visibilitychange", back); window.removeEventListener("pageshow", back); };
  }, [refresh]);

  return (
    <div className="ric">
      <style>{MODEL_CSS}</style>
      <main className="wrap">
        <div className="brand"><span className="wordmark">House of Creators</span></div>
        {load.status === "loading" && <div className="card msg"><p className="muted">Apro la tua pagina…</p></div>}
        {load.status === "invalid" && <div className="card msg"><h2>Link non valido</h2><p className="muted">Forse è cambiato: chiedine uno nuovo a chi te l&apos;ha mandato.</p></div>}
        {load.status === "error" && <div className="card msg"><h2>Non riesco ad aprire la pagina</h2><p className="muted">{load.error || "Controlla la connessione e riprova."}</p><button className="btn ghost" onClick={refresh}>Riprova</button></div>}
        {load.status === "ready" && load.stale && <div className="card stale small" role="status">Non riesco ad aggiornare la pagina: quello che vedi potrebbe non essere l&apos;ultimo. <button className="link" onClick={refresh}>Riprova</button></div>}
        {load.status === "ready" && <Home d={load.data} token={token} preview={preview} />}
      </main>
    </div>
  );
}

const dueText = (r) => (r.redo > 0 && r.redo === r.todo ? "" : r.deadlineText?.late ? "Carica appena riesci" : `${r.deadlineText?.text || ""}${r.deadlineText?.left ? ` · ${r.deadlineText.left}` : ""}`);
const todoText = (r) => (r.redo > 0 && r.redo === r.todo ? (r.redo === 1 ? "Una ripresa da rifare" : `${r.redo} riprese da rifare`) : r.todo === r.total ? (r.total === 1 ? "Una ripresa" : `${r.total} riprese`) : r.todo === 1 ? "Manca una ripresa" : `Mancano ${r.todo} riprese`);
const CTA = { start: "Inizia", go_on: "Continua", redo: "Guarda cosa rifare" };

function Home({ d, token, preview }) {
  const hi = firstName(d.name);
  const url = (r) => `/richiesta/${r.token}${preview ? "?anteprima=1" : ""}`;
  const n = d.now;
  return (
    <>
      <InAppNotice />
      <header className="head">
        <h1>{hi ? `Ciao ${hi}` : "Le tue riprese"} 🤍</h1>
        <p className="muted">{n ? "Ecco cosa c'è da girare." : d.waiting.length ? "Hai caricato tutto: le stiamo guardando." : d.done.length ? "Sei a posto, non c'è niente da girare." : "Qui troverai le riprese da girare."}</p>
      </header>

      {n && (
        <section className="card hero">
          <p className="eyebrow">Adesso</p>
          <h2>{n.title}</h2>
          <p className="muted">{[todoText(n), dueText(n)].filter(Boolean).join(" · ")}</p>
          {n.delivered > 0 && <div className="bar" aria-label={`${n.delivered} di ${n.total} caricate`}><span style={{ width: `${Math.round((n.delivered / n.total) * 100)}%` }} /></div>}
          {/* «Inizia» porta dritta alla ripresa a tutto schermo (03/12/2026); in anteprima resta la pagina */}
          <a className="btn" href={preview ? url(n) : `${url(n)}?gira=1`}>{CTA[n.what] || "Apri"}</a>
        </section>
      )}
      {!n && !d.waiting.length && !d.done.length && <div className="card empty"><h2>Ancora niente</h2><p className="muted">Appena c&apos;è qualcosa da girare la trovi qui.</p></div>}

      <PushCard api={API(token)} vapid={d.vapid} preview={preview} />

      {d.next.length > 0 && (
        <section className="sect"><h3>Dopo</h3><ul className="rows">
          {d.next.map((r) => <li key={r.token}><a className="card row" href={url(r)}><span><strong>{r.title}</strong><span className="small muted">{[todoText(r), dueText(r)].filter(Boolean).join(" · ")}</span></span><span className="arrow" aria-hidden>›</span></a></li>)}
        </ul></section>
      )}
      {d.waiting.length > 0 && (
        <section className="sect"><h3>Le stiamo guardando</h3><ul className="rows">
          {d.waiting.map((r) => <li key={r.token}><Row r={r} url={url(r)} text={`${r.total === 1 ? "Caricata" : `${r.total} riprese caricate`}. Se serve rifare qualcosa lo trovi qui.`} /></li>)}
        </ul></section>
      )}
      {d.done.length > 0 && (
        <section className="sect"><h3>Già fatte</h3><ul className="rows">
          {d.done.map((r) => <li key={r.token}><Row r={r} url={url(r)} text={`✓ ${r.total === 1 ? "approvata" : `${r.total} riprese approvate`}${r.lastUploadAt ? ` · ${dayOf(r.lastUploadAt)}` : ""}`} /></li>)}
        </ul></section>
      )}
      <HowTo />
      <SaveHint />
    </>
  );
}

// nell'app il link è già salvato: il consiglio serve solo nel browser
function SaveHint() {
  const [app, setApp] = useState(true);
  useEffect(() => { setApp(inCreatorApp()); }, []);
  return app ? null : <p className="small muted center">Questo link è solo tuo e resta sempre lo stesso: salvalo, o aggiungilo alla schermata Home.</p>;
}

function Row({ r, url, text }) {
  const inner = <><span><strong>{r.title}</strong><span className="small muted">{text}</span></span>{r.open && <span className="arrow" aria-hidden>›</span>}</>;
  return r.open ? <a className="card row still" href={url}>{inner}</a> : <div className="card row still">{inner}</div>;
}
