"use client";
// Radar salary · Trend (30/11/2026) — la bacheca dei reel delle salary seguite, come il Trend Finder di
// CreatorsPro: copertine grandi, punteggio, video dentro la scheda, filtri. Le nostre e le altre agenzie
// insieme. Dati e punteggio: src/lib/salary-reels(-core).js.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import useSWR from "swr";
import useSWRInfinite from "swr/infinite";
import { Bookmark, BookmarkCheck, ExternalLink, Flame, Heart, MessageCircle, Pause, Play, Send, SlidersHorizontal, Volume2, VolumeX, Copy as CopyIcon } from "lucide-react";
import { CP } from "@/lib/brand";
import { Modal } from "@/components/cp-style";
import { EmptyState, FilterBar, FilterChip, Notice, Segmented, Spiega } from "@/components/ds";
import { NUM, fmtN, fmtFull, fmtDate, igProfile, igReel, btn, btnPrimary, input } from "@/components/scouting/radar-ui";
import { PERIODS, SORTS, BASE_FLOOR } from "@/lib/salary-reels-core";

const API = "/api/admin/salary-radar/reels";
const fetcher = (u) => fetch(u).then((r) => r.json().catch(() => ({})).then((d) => (r.ok ? d : Promise.reject(new Error(d.error || (r.status >= 500 ? "Errore del server, riprova." : "Errore."))))));
const DEF = { giorni: "7", chi: "", modella: "", cerca: "", ordine: "score", verso: "giu", view: "", volte: "", follower: "", da: "", a: "", copie: "una", salvati: "" };
const ADV = ["view", "volte", "follower", "da", "a", "copie"];
const DAYMS = 86400000;

const CSS = `
.rt-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(232px,1fr));gap:18px}
.rt-card{position:relative;border-radius:16px;overflow:hidden;aspect-ratio:9/16;background:#17161c;isolation:isolate}
.rt-card img,.rt-card video{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;display:block}
.rt-hit{position:absolute;inset:0;border:0;background:none;padding:0;cursor:pointer;z-index:2}
.rt-hit:focus-visible{outline:3px solid #fff;outline-offset:-5px;border-radius:16px}
.rt-top{position:absolute;z-index:3;top:0;left:0;right:0;padding:12px;display:flex;align-items:center;gap:6px;pointer-events:none;background:linear-gradient(180deg,rgba(0,0,0,.62),rgba(0,0,0,0))}
.rt-bot{position:absolute;z-index:3;left:0;right:0;bottom:0;padding:64px 12px 12px;pointer-events:none;background:linear-gradient(0deg,rgba(0,0,0,.9),rgba(0,0,0,.82) 62%,rgba(0,0,0,.5) 80%,rgba(0,0,0,0))}
.rt-top>*,.rt-bot a,.rt-bot button,.rt-bot [title]{pointer-events:auto}
.rt-copies{display:inline-flex;gap:5px;align-items:center;margin:4px 0 0 -6px;padding:4px 6px;border:0;border-radius:8px;background:none;color:#fff;font:inherit;font-size:12.5px;cursor:pointer;text-align:left;text-decoration:underline;text-decoration-color:rgba(255,255,255,.45);text-underline-offset:3px}
.rt-copies:hover{background:rgba(255,255,255,.16)}
.rt-copies:focus-visible{outline:2px solid #fff}
.rt-ic{width:34px;height:34px;border-radius:999px;border:0;display:inline-grid;place-items:center;color:#fff;background:rgba(0,0,0,.46);cursor:pointer;flex:0 0 auto}
.rt-ic:hover{background:rgba(0,0,0,.72)}
.rt-ic:focus-visible{outline:2px solid #fff;outline-offset:1px}
.rt-ic[data-on="1"]{background:#fff;color:#17161c}
.rt-sel{max-width:100%}
.rt-adv{display:flex;flex-wrap:wrap;gap:12px 20px;align-items:flex-end;width:100%;padding-top:10px;margin-top:2px;border-top:1px solid var(--rt-line)}
.rt-adv label{display:flex;flex-direction:column;gap:4px;font-size:12.5px}
.rt-adv input{width:112px}
@media (max-width:699px){
  .rt-grid{grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}
  .rt-card{border-radius:12px}
  .rt-top{padding:8px;gap:4px}.rt-bot{padding:44px 9px 9px}
  .rt-top .rt-age{display:none}
  .rt-hide-s{display:none !important}
}`;

function ageText(at, now) {
  const h = Math.max(0, (now - at) / 3600000);
  if (h < 24) return `${Math.max(1, Math.round(h))} h fa`;
  const d = Math.round(h / 24);
  return d === 1 ? "1 giorno fa" : `${d} giorni fa`;
}
const times = (x) => `${x.toLocaleString("it-IT", { maximumFractionDigits: x >= 10 ? 0 : 1 })}×`;

const sel = { ...input, width: "auto", fontSize: 13.5, padding: "8px 10px", minHeight: 38 };

/** Una scheda: la copertina, il video al tocco, i numeri sopra. */
function ReelCard({ r, playing, muted, onPlay, onMute, onSave, onCopies, busy }) {
  const vid = useRef(null);
  const [noCover, setNoCover] = useState(false);
  const [noVideo, setNoVideo] = useState(false);
  const canPlay = Boolean(r.video) && !noVideo;
  useEffect(() => {
    const v = vid.current;
    if (!v) return;
    v.muted = muted;
    if (playing) v.play().catch((e) => { if (e?.name === "NotAllowedError") { v.muted = true; v.play().catch(() => {}); } });
  }, [playing, muted]);
  const now = Date.now();
  const used = r.base != null ? Math.max(r.base, BASE_FLOOR) : null;
  const ig = igReel(r.c);
  return (
    <article className="rt-card" aria-label={`Reel di @${r.u}, ${fmtFull(r.v)} view${r.score != null ? `, punteggio ${r.score}` : ""}`}>
      {r.cover && !noCover
        // eslint-disable-next-line @next/next/no-img-element
        ? <img src={r.cover} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setNoCover(true)} />
        : <div style={{ position: "absolute", inset: 0, display: "grid", placeItems: "center", color: "rgba(255,255,255,.75)", fontSize: 13, textAlign: "center", padding: "0 18px" }}>Copertina scaduta: il reel si apre su Instagram</div>}
      {playing && canPlay && (
        <video ref={vid} src={r.video} poster={r.cover || undefined} loop playsInline preload="metadata" referrerPolicy="no-referrer" onError={() => { setNoVideo(true); onPlay(null); }} />
      )}
      {canPlay
        ? <button type="button" className="rt-hit" aria-label={playing ? `Ferma il video di @${r.u}` : `Guarda il video di @${r.u}`} onClick={() => onPlay(playing ? null : r.c)} />
        : <a className="rt-hit" href={ig} target="_blank" rel="noreferrer" aria-label={`Apri su Instagram il reel di @${r.u}`} />}
      <div className="rt-top">
        <span className="rt-age" title={new Date(r.at).toLocaleString("it-IT")} style={{ color: "#fff", fontSize: 13, fontWeight: 500, marginRight: "auto", textShadow: "0 1px 6px rgba(0,0,0,.5)" }}>{ageText(r.at, now)}</span>
        <span style={{ display: "inline-flex", gap: 4, marginLeft: "auto" }}>
          <a className="rt-ic" href={ig} target="_blank" rel="noreferrer" aria-label="Apri su Instagram" title="Apri su Instagram"><ExternalLink size={15} /></a>
          {playing && canPlay && <button type="button" className="rt-ic" aria-label={muted ? "Attiva l'audio" : "Togli l'audio"} title={muted ? "Attiva l'audio" : "Togli l'audio"} onClick={onMute}>{muted ? <VolumeX size={15} /> : <Volume2 size={15} />}</button>}
          {canPlay && <button type="button" className="rt-ic rt-hide-s" aria-label={playing ? "Ferma" : "Guarda"} title={playing ? "Ferma" : "Guarda"} onClick={() => onPlay(playing ? null : r.c)}>{playing ? <Pause size={15} /> : <Play size={15} />}</button>}
          <button type="button" className="rt-ic" data-on={r.saved ? "1" : undefined} disabled={busy} aria-pressed={Boolean(r.saved)} aria-label={r.saved ? "Togli dai salvati" : "Salva"} title={r.saved ? `Salvato${r.saved.by ? ` da ${r.saved.by}` : ""}: tocca per togliere` : "Salva per la squadra"} onClick={() => onSave(r)}>{r.saved ? <BookmarkCheck size={15} /> : <Bookmark size={15} />}</button>
        </span>
      </div>
      <div className="rt-bot" style={{ color: "#fff" }}>
        <div style={{ display: "flex", alignItems: "flex-end", gap: 8 }}>
          <div style={{ minWidth: 0, flex: 1 }}>
            <div style={{ fontSize: 26, fontWeight: 500, lineHeight: 1, letterSpacing: -0.4, ...NUM }} title={`${fmtFull(r.v)} view`}>{fmtN(r.v)}</div>
            <div style={{ fontSize: 12.5, marginTop: 5, opacity: 0.92, ...NUM }} title={r.x != null ? `Le view di solito su @${r.u}: ${fmtFull(r.base)}${used !== r.base ? ` (per il confronto contano almeno ${BASE_FLOOR})` : ""}` : "Account con meno di 5 reel: il solito non si dice"}>
              {r.x != null ? <>{times(r.x)} il solito<span className="rt-hide-s"> ({fmtN(used)})</span></> : "solito non noto"}
            </div>
          </div>
          {r.score != null && <span title="Punteggio da 0 a 1000: 1000 è il migliore del periodo" style={{ display: "inline-flex", alignItems: "center", gap: 4, fontSize: 14, fontWeight: 500, background: "rgba(255,255,255,.16)", borderRadius: 999, padding: "4px 9px", ...NUM }}><Flame size={14} />{r.score}</span>}
        </div>
        <div style={{ display: "flex", flexWrap: "wrap", gap: "4px 11px", marginTop: 9, fontSize: 12.5, ...NUM }}>
          <span title="Like" style={{ display: "inline-flex", gap: 4, alignItems: "center" }}><Heart size={12} />{fmtN(r.l)}</span>
          <span title="Commenti" style={{ display: "inline-flex", gap: 4, alignItems: "center" }}><MessageCircle size={12} />{fmtN(r.m)}</span>
          {r.sh != null && <span title="Condivisioni" style={{ display: "inline-flex", gap: 4, alignItems: "center" }}><Send size={12} />{fmtN(r.sh)}</span>}
          {r.sv != null && <span className="rt-hide-s" title="Salvataggi" style={{ display: "inline-flex", gap: 4, alignItems: "center" }}><Bookmark size={12} />{fmtN(r.sv)}</span>}
          {r.vd > 0 && <span className="rt-hide-s" title="View guadagnate nell'ultimo giorno">+{fmtN(r.vd)} ieri</span>}
        </div>
        <div style={{ marginTop: 8, fontSize: 13, display: "flex", gap: 6, alignItems: "baseline", minWidth: 0 }}>
          <a href={igProfile(r.u)} target="_blank" rel="noreferrer" title={r.fol != null ? `${fmtFull(r.fol)} follower` : undefined} style={{ color: "#fff", fontWeight: 500, textDecoration: "none", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", minWidth: 0 }}>@{r.u}</a>
          <span className="rt-hide-s" style={{ opacity: 0.78, fontSize: 12.5, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", flex: "0 1 auto" }}>{r.model}</span>
        </div>
        {r.copies.length > 0 && (
          <div><button type="button" className="rt-copies" style={NUM} onClick={() => onCopies(r)}><CopyIcon size={12} style={{ flex: "0 0 auto" }} />{r.nCopies} volte{r.nAcc > 1 ? ` su ${r.nAcc} account` : ""}<span className="rt-hide-s"> · {fmtN(r.vTot)} in tutto</span></button></div>
        )}
        {r.co && <div className="rt-hide-s" style={{ marginTop: 6, fontSize: 12.5 }} title="Pubblicato insieme a un altro profilo: la spinta può venire dal suo pubblico">con @{r.co[0]}</div>}
      </div>
    </article>
  );
}

export default function ReelsView({ me }) {
  const [f, setF] = useState(DEF);
  const [q, setQ] = useState("");
  const [adv, setAdv] = useState(false);
  const [draft, setDraft] = useState({});
  const [playing, setPlaying] = useState(null);
  const [muted, setMuted] = useState(true);
  const [busy, setBusy] = useState(null);
  const [msg, setMsg] = useState(null);
  const [copiesOf, setCopiesOf] = useState(null);

  const set = useCallback((patch) => { setPlaying(null); setF((x) => ({ ...x, ...patch })); }, []);
  // la ricerca parte quando si smette di scrivere
  useEffect(() => { const t = setTimeout(() => set({ cerca: q }), 350); return () => clearTimeout(t); }, [q, set]);

  const qs = useMemo(() => new URLSearchParams(Object.entries(f).filter(([, v]) => v !== "")).toString(), [f]);
  const { data, error, size, setSize, isValidating, mutate } = useSWRInfinite(
    (i, prev) => (prev && !prev.more ? null : `${API}?${qs}&pagina=${i}`),
    fetcher, { revalidateOnFocus: false, keepPreviousData: true },
  );
  const head = data?.[0];
  const cards = useMemo(() => {
    const seen = new Set();
    return (data || []).flatMap((p) => p.cards).filter((c) => !seen.has(c.c) && seen.add(c.c));
  }, [data]);
  // elenco delle modelle: sempre quello del periodo, non cambia coi filtri
  const { data: base, mutate: mutateBase } = useSWR(`${API}?giorni=${f.giorni}&copie=${f.copie}`, fetcher, { revalidateOnFocus: false });
  const models = base?.models || head?.models || [];
  const counts = base?.counts || head?.counts || {};
  const selModel = f.modella && !models.some((m) => m.id === f.modella) ? f.modella : null;
  const nAdv = ADV.filter((k) => f[k] !== DEF[k]).length;
  const dirty = Object.keys(DEF).some((k) => f[k] !== DEF[k] && k !== "giorni");

  async function onSave(r) {
    setBusy(r.c); setMsg(null);
    try {
      const res = await fetch(API, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: r.saved ? "unsave" : "save", code: r.c, by: me }) });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(d.error || "Non salvato, riprova.");
      await mutate();
    } catch (e) { setMsg({ text: e.message, bad: true }); } finally { setBusy(null); }
  }
  async function reread() {
    setBusy("read"); setMsg({ text: "Leggo i reel: ci vogliono un paio di minuti." });
    try {
      const res = await fetch(API, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "refresh" }) });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(d.error || "Lettura non riuscita.");
      const x = d.result || {};
      const probs = [x.ours?.error && `nostre: ${x.ours.error}`, x.altre?.error && `altre: ${x.altre.error}`].filter(Boolean);
      mutateBase();
      setMsg({ bad: probs.length > 0, text: x.busy ? "C'è già una lettura in corso." : probs.length ? `Letto in parte (${probs.join("; ")}).` : `Letti ${fmtFull(x.ours?.reels)} reel nostri e ${fmtFull(x.altre?.reels)} delle altre agenzie.` });
      await mutate();
    } catch (e) { setMsg({ text: e.message, bad: true }); } finally { setBusy(null); }
  }
  const apply = (e) => { e?.preventDefault(); set(draft); };
  const reset = () => { setQ(""); setDraft({}); set({ ...DEF, giorni: f.giorni }); };

  if (error && !data) return <Notice danger>{error.message}</Notice>;
  if (!head) return <p style={{ color: CP.textMuted }}>Caricamento…</p>;

  const readAt = [head.readAt.ours, head.readAt.altre].filter(Boolean);
  const stale = head.readAt.ours && Date.now() - head.readAt.ours > 2.2 * DAYMS;
  const staleA = head.readAt.altre && Date.now() - head.readAt.altre > 2.2 * DAYMS;
  const never = !readAt.length;

  return (
    <div style={{ "--rt-line": CP.border }}>
      <style>{CSS}</style>
      <div style={{ display: "flex", flexWrap: "wrap", gap: "10px 18px", alignItems: "center", margin: "0 0 14px" }}>
        <Segmented label="Usciti negli ultimi" items={Object.entries(PERIODS)} value={f.giorni} onChange={(v) => set({ giorni: v, salvati: "" })} />
        <span style={{ fontSize: 13.5, color: CP.textSecondary, ...NUM }}>
          {f.salvati ? `${fmtFull(head.total)} salvati` : `${fmtFull(head.total)} video da guardare${head.reels !== head.total && !dirty ? ` (${fmtFull(head.reels)} reel, copie unite)` : ""}`}
          {head.readAt.ours ? ` · nostre al ${fmtDate(head.readAt.ours)}` : ""}{head.readAt.altre ? ` · altre agenzie al ${fmtDate(head.readAt.altre)}` : ""}
        </span>
        {head.canAdmin && <button type="button" style={{ ...btn, marginLeft: "auto" }} disabled={busy === "read"} onClick={reread}>{busy === "read" ? "Leggo…" : "Rileggi adesso"}</button>}
      </div>

      <FilterBar onReset={dirty ? reset : undefined}>
        <FilterChip label={`Tutte ${fmtFull(counts.tutte)}`} active={!f.chi && !f.salvati} onClick={() => set({ chi: "", modella: "", salvati: "" })} />
        <FilterChip label={`Nostre ${fmtFull(counts.nostra)}`} active={f.chi === "nostra"} onClick={() => set({ chi: "nostra", modella: "", salvati: "" })} />
        <FilterChip label={`Altre agenzie ${fmtFull(counts.altra)}`} active={f.chi === "altra"} onClick={() => set({ chi: "altra", modella: "", salvati: "" })} />
        <FilterChip label={`Salvati ${fmtFull(head.savedCount)}`} active={f.salvati === "1"} onClick={() => set({ salvati: f.salvati ? "" : "1", chi: "", modella: "" })} />
        <select aria-label="Modella" className="rt-sel" style={sel} value={f.modella} onChange={(e) => set({ modella: e.target.value })}>
          <option value="">Tutte le modelle</option>
          {selModel && <option value={selModel}>Modella scelta (0 in questo periodo)</option>}
          {[["nostra", "Nostre"], ["altra", "Altre agenzie"]].filter(([s]) => !f.chi || f.chi === s).map(([s, l]) => (
            <optgroup key={s} label={l}>{models.filter((m) => m.side === s).map((m) => <option key={m.id} value={m.id}>{m.name} ({m.n})</option>)}</optgroup>
          ))}
        </select>
        <select aria-label="Ordina per" className="rt-sel" style={sel} value={f.ordine} onChange={(e) => set({ ordine: e.target.value })}>
          {Object.entries(SORTS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select>
        <select aria-label="Verso" className="rt-sel" style={sel} value={f.verso} onChange={(e) => set({ verso: e.target.value })}>
          <option value="giu">Dal più alto</option><option value="su">Dal più basso</option>
        </select>
        <input aria-label="Cerca account, testo o canzone" placeholder="Account, testo o canzone" style={{ ...sel, flex: "1 1 180px" }} value={q} onChange={(e) => setQ(e.target.value)} />
        <button type="button" aria-expanded={adv} style={{ ...btn, minHeight: 38, padding: "7px 14px" }} onClick={() => { setDraft(Object.fromEntries(ADV.map((k) => [k, f[k]]))); setAdv((x) => !x); }}><SlidersHorizontal size={14} />Altri filtri{nAdv ? ` (${nAdv})` : ""}</button>
        {adv && (
          <form className="rt-adv" onSubmit={apply}>
            {[["view", "View almeno", "10000"], ["volte", "Volte il solito almeno", "3"], ["follower", "Follower al massimo", "20000"], ["da", "Secondi, da", "5"], ["a", "Secondi, a", "15"]].map(([k, l, ph]) => (
              <label key={k} style={{ color: CP.textSecondary }}>{l}<input type="number" min="0" step="any" inputMode="decimal" placeholder={ph} style={{ ...input, padding: "8px 10px" }} value={draft[k] ?? ""} onChange={(e) => setDraft((d) => ({ ...d, [k]: e.target.value }))} /></label>
            ))}
            <label style={{ color: CP.textSecondary }}>Stesso video più volte
              <select style={{ ...sel }} value={draft.copie ?? "una"} onChange={(e) => setDraft((d) => ({ ...d, copie: e.target.value }))}><option value="una">Una scheda sola</option><option value="tutte">Tutte le copie</option></select>
            </label>
            <button type="submit" style={btnPrimary}>Applica</button>
          </form>
        )}
      </FilterBar>

      <Spiega style={{ margin: "0 0 18px" }} label="Come si legge">
        <span><b style={{ fontWeight: 500, color: CP.textPrimary }}>Punteggio</b>: da 0 a 1000, dove 1000 è il migliore del periodo tra tutti gli account seguiti. Conta per il 40% quante volte il reel batte il solito del suo account, per il 35% le view al giorno, per il 25% le reazioni al giorno (commenti, condivisioni e salvataggi valgono tre like).</span>
        <span><b style={{ fontWeight: 500, color: CP.textPrimary }}>Il solito</b>: le view mediane degli altri reel dell&apos;account usciti da 3 a 60 giorni fa, senza fissati e collaborazioni. Sotto i 5 reel non lo diciamo. Per gli account molto piccoli il solito conta almeno 300 view, così mille view non diventano «50 volte».</span>
        <span><b style={{ fontWeight: 500, color: CP.textPrimary }}>Stesso video più volte</b>: riconosciuto dall&apos;impronta visiva che Instagram dà a ogni reel e dalla durata. Si vede la copia andata meglio; toccando «2 volte» compaiono le altre.</span>
        <span><b style={{ fontWeight: 500, color: CP.textPrimary }}>Da dove arrivano</b>: le nostre dal magazzino, le altre agenzie da Instagram, tutte e due ogni notte. Un account aggiunto oggi compare domani. Delle altre si rileggono gli ultimi 12 reel: quelli più vecchi tengono i numeri dell&apos;ultima lettura. Spesa di lettura del mese: {head.spend.usd.toLocaleString("it-IT", { maximumFractionDigits: 2 })} $ su {head.spend.cap} $.</span>
        {head.empty.length > 0 && <span><b style={{ fontWeight: 500, color: CP.textPrimary }}>Letti ma senza reel</b> (privati, chiusi o vuoti): {head.empty.map((h) => `@${h}`).join(", ")}.</span>}
        {head.failed.length > 0 && <span><b style={{ fontWeight: 500, color: CP.textPrimary }}>Lettura non riuscita</b>, si riprova la prossima notte: {head.failed.map((h) => `@${h}`).join(", ")}.</span>}
      </Spiega>

      {msg && (msg.bad ? <Notice>{msg.text}</Notice> : <div role="status" style={{ fontSize: 13, color: CP.textSecondary, margin: "0 0 14px" }}>{msg.text}</div>)}
      {error && <Notice danger>{error.message}</Notice>}
      {stale && <Notice danger>I reel delle nostre sono fermi al {fmtDate(head.readAt.ours)}: la lettura notturna non è arrivata.</Notice>}
      {staleA && <Notice danger>I reel delle altre agenzie sono fermi al {fmtDate(head.readAt.altre)}.{head.canAdmin && head.lastError ? ` Ultimo errore: ${head.lastError}.` : ""}</Notice>}
      {head.capped && <Notice danger>Tetto di spesa del mese raggiunto ({head.spend.cap} $): gli account delle altre agenzie non letti restano con i numeri vecchi.</Notice>}

      {cards.length ? (
        <>
          <div className="rt-grid" style={{ opacity: isValidating && size === 1 ? 0.75 : 1, transition: "opacity .15s" }}>
            {cards.map((r) => <ReelCard key={r.c} r={r} playing={playing === r.c} muted={muted} onPlay={setPlaying} onMute={() => setMuted((m) => !m)} onSave={onSave} onCopies={setCopiesOf} busy={busy === r.c} />)}
          </div>
          {data[data.length - 1]?.more && (
            <div style={{ textAlign: "center", marginTop: 28 }}><button type="button" style={btn} disabled={isValidating} onClick={() => setSize(size + 1)}>{isValidating ? "Carico…" : `Mostra altri (${fmtFull(head.total - cards.length)})`}</button></div>
          )}
        </>
      ) : never ? (
        <EmptyState title="Nessun reel letto, ancora">La prima lettura parte stanotte{head.canAdmin ? ", oppure subito con «Rileggi adesso»" : ""}.</EmptyState>
      ) : f.salvati ? (
        <EmptyState title="Nessun reel salvato">Con il segnalibro su una scheda il reel resta qui, per tutta la squadra.</EmptyState>
      ) : (
        <EmptyState title="Nessun reel con questi filtri" action={<button type="button" style={btn} onClick={reset}>Togli i filtri</button>}>Prova un periodo più lungo o soglie più basse.</EmptyState>
      )}
      <Modal open={Boolean(copiesOf)} onClose={() => setCopiesOf(null)} title="Lo stesso video" maxWidth={460}>
        {copiesOf && (
          <ul style={{ listStyle: "none", margin: 0, padding: 0 }}>
            {[{ c: copiesOf.c, u: copiesOf.u, v: copiesOf.v, at: copiesOf.at }, ...copiesOf.copies].map((x) => (
              <li key={x.c} style={{ display: "flex", gap: 12, alignItems: "baseline", padding: "10px 0", borderBottom: `1px solid ${CP.border}`, fontSize: 14 }}>
                <a href={igReel(x.c)} target="_blank" rel="noreferrer" style={{ color: CP.textPrimary, fontWeight: 500, flex: 1, minWidth: 0, overflowWrap: "anywhere" }}>@{x.u}</a>
                <span style={{ color: CP.textMuted, fontSize: 13 }}>{fmtDate(x.at)}</span>
                <span style={{ color: CP.textPrimary, ...NUM }}>{fmtFull(x.v)} view</span>
              </li>
            ))}
            {copiesOf.nCopies > copiesOf.copies.length + 1 && <li style={{ padding: "10px 0", fontSize: 13, color: CP.textMuted }}>e altre {copiesOf.nCopies - copiesOf.copies.length - 1}</li>}
          </ul>
        )}
      </Modal>
    </div>
  );
}
