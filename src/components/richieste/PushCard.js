"use client";
/**
 * Gli avvisi sul telefono della modella (01/12/2026). Su Android e computer basta un tocco; su iPhone
 * (regola di Apple) prima la pagina va aggiunta alla schermata Home: qui si spiega come.
 * Il permesso si chiede solo quando lei tocca il pulsante.
 */
import { useEffect, useState } from "react";
import { inAppBrowser } from "@/lib/richieste-queue";
import { inCreatorApp, appState, askApp, onAppChange } from "@/lib/richieste-app";

const SW = "/sw-riprese.js", SCOPE = "/riprese/";
const isIOS = () => /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
const standalone = () => window.matchMedia?.("(display-mode: standalone)").matches || navigator.standalone === true;
const supported = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
const keyBytes = (s) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
const sameKey = (a, b) => a && a.byteLength === b.length && new Uint8Array(a).every((x, i) => x === b[i]);

async function post(api, method, body) {
  const r = await fetch(`${api}/push`, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => null);
  if (!r.ok || !j?.ok) throw new Error(j?.error || "Non è stato possibile salvare. Riprova.");
  return j;
}

export function PushCard({ api, vapid, preview }) {
  const [app, setApp] = useState(false);
  useEffect(() => { setApp(inCreatorApp()); }, []);
  if (app) return <AppPushCard api={api} preview={preview} />;
  return <WebPushCard api={api} vapid={vapid} preview={preview} />;
}

/**
 * Dentro l'app «House of Creators» (02/12/2026): gli avvisi sono quelli di Apple. Il permesso lo chiede
 * l'app; la pagina registra il telefono sul link della creator (così «Cambia link» li spegne come gli altri).
 */
function AppPushCard({ api, preview }) {
  const [st, setSt] = useState(() => appState() || { push: "unknown" });
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  const saved = useState(() => new Set())[0];

  useEffect(() => onAppChange((next) => { setSt(next); setBusy(false); }), []);
  useEffect(() => {
    // il telefono si registra (o si ripete) a ogni apertura: Apple può cambiarne l'indirizzo
    const d = st.device;
    if (preview || st.push !== "on" || !d?.token || saved.has(d.token)) return;
    saved.add(d.token);
    const first = (() => { try { return localStorage.getItem("ric-app-push") !== d.token; } catch { return true; } })();
    post(api, "POST", { app: d, again: !first })
      .then((r) => {
        try { localStorage.setItem("ric-app-push", d.token); } catch { /* si riproverà */ }
        if (first) setMsg(r.welcome?.sent ? "Ti abbiamo mandato un avviso di prova." : null);
      })
      .catch((e) => { saved.delete(d.token); setMsg(e.message); });
  }, [api, preview, st, saved]);

  if (st.push === "on") return <div className="card push on small"><span><strong>✓ Avvisi accesi.</strong> {msg || "Ti scriviamo quando ci sono riprese nuove o qualcosa da rifare."}</span></div>;
  if (st.push === "denied") return (
    <div className="card push small">
      <strong>Gli avvisi sono spenti</strong>
      <span className="muted">Per riaverli accendi le notifiche di House of Creators nelle impostazioni del telefono.</span>
      <button className="btn ghost" onClick={() => askApp("settings")}>Apri le impostazioni</button>
    </div>
  );
  return (
    <div className="card push">
      <strong>Vuoi sapere quando c&apos;è qualcosa di nuovo?</strong>
      <span className="small muted">Un avviso sul telefono quando ci sono riprese da girare o qualcosa da rifare. Nient&apos;altro.</span>
      <button className="btn" disabled={busy} onClick={() => {
        if (preview) { setMsg("Nell'anteprima non si accendono: è la pagina di lei."); return; }
        setBusy(true); setMsg(null);
        if (!askApp("push")) { setBusy(false); setMsg("Aggiorna l'app e riprova."); }
      }}>{busy ? "Un attimo…" : "Accendi gli avvisi"}</button>
      {msg && <span className="small" role="status">{msg}</span>}
    </div>
  );
}

function WebPushCard({ api, vapid, preview }) {
  const [st, setSt] = useState("loading"); // loading | hidden | home | off | on | denied
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);

  useEffect(() => {
    let live = true;
    (async () => {
      if (inAppBrowser(navigator.userAgent)) return "hidden"; // lo dice già l'avviso in alto
      if (!supported()) return isIOS() && !standalone() ? "home" : "hidden";
      if (Notification.permission === "denied") return "denied";
      const reg = await navigator.serviceWorker.getRegistration(SCOPE).catch(() => null);
      const sub = await reg?.pushManager.getSubscription().catch(() => null);
      if (!sub || Notification.permission !== "granted") return "off";
      // già acceso: si ripete al server, che intanto può averlo dimenticato (link cambiato)
      if (!preview) await post(api, "POST", { subscription: sub.toJSON(), again: true }).catch(() => {});
      return "on";
    })().then((x) => live && setSt(x)).catch(() => live && setSt("hidden"));
    return () => { live = false; };
  }, [api, preview]);

  async function turnOn() {
    if (preview) { setMsg("Nell'anteprima non si accendono: è la pagina di lei."); return; }
    setBusy(true); setMsg(null);
    try {
      const p = await Notification.requestPermission();
      if (p !== "granted") { setSt(p === "denied" ? "denied" : "off"); return; }
      await navigator.serviceWorker.register(SW, { scope: SCOPE });
      const reg = await navigator.serviceWorker.ready.catch(() => null) || await navigator.serviceWorker.getRegistration(SCOPE);
      const key = keyBytes(vapid);
      let sub = await reg.pushManager.getSubscription();
      if (sub && !sameKey(sub.options?.applicationServerKey, key)) { await sub.unsubscribe(); sub = null; }
      sub ||= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
      const r = await post(api, "POST", { subscription: sub.toJSON() });
      setSt("on");
      setMsg(r.welcome?.sent ? "Ti abbiamo mandato un avviso di prova." : "Accesi, ma la prova non è arrivata: riprova più tardi.");
    } catch (e) { setMsg(e?.name === "AbortError" || e?.name === "NotAllowedError" ? "Il telefono non ha dato il permesso. Riprova." : e.message); } finally { setBusy(false); }
  }
  async function turnOff() {
    setBusy(true); setMsg(null);
    try {
      const reg = await navigator.serviceWorker.getRegistration(SCOPE);
      const sub = await reg?.pushManager.getSubscription();
      if (sub) { await post(api, "DELETE", { endpoint: sub.endpoint }); await sub.unsubscribe(); }
      setSt("off");
    } catch (e) { setMsg(e.message); } finally { setBusy(false); }
  }

  if (st === "loading" || st === "hidden") return null;
  if (st === "on") return <div className="card push on small"><span><strong>✓ Avvisi accesi su questo telefono.</strong> {msg || "Ti scriviamo quando ci sono riprese nuove o qualcosa da rifare."}</span><button className="link" style={{ justifySelf: "start" }} disabled={busy} onClick={turnOff}>Spegni</button></div>;
  if (st === "denied") return <div className="card push small"><strong>Gli avvisi sono bloccati</strong><span className="muted">Per riaverli consenti le notifiche di questa pagina nelle impostazioni del telefono.</span></div>;
  if (st === "home") return (
    <div className="card push">
      <strong>Vuoi sapere quando c&apos;è qualcosa di nuovo?</strong>
      <span className="small muted">Su iPhone bastano tre passi, una volta sola:</span>
      <ol className="small">
        <li>tocca <strong>Condividi</strong> (il quadrato con la freccia in su)</li>
        <li>scegli <strong>Aggiungi alla schermata Home</strong></li>
        <li>apri <strong>Le mie riprese</strong> dalla Home e accendi gli avvisi</li>
      </ol>
    </div>
  );
  return (
    <div className="card push">
      <strong>Vuoi sapere quando c&apos;è qualcosa di nuovo?</strong>
      <span className="small muted">Un avviso sul telefono quando ci sono riprese da girare o qualcosa da rifare. Nient&apos;altro.</span>
      <button className="btn" disabled={busy} onClick={turnOn}>{busy ? "Un attimo…" : "Accendi gli avvisi"}</button>
      {msg && <span className="small" role="status">{msg}</span>}
    </div>
  );
}
