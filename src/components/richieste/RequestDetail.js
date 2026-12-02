"use client";
/**
 * Una richiesta già scritta: in alto la cosa da fare adesso (una), sotto le riprese con ciò che abbiamo
 * chiesto a sinistra e ciò che lei ha caricato a destra. Qui si guarda e si decide; per cambiare la
 * richiesta c'è «Modifica», che riapre lo stesso modulo con cui è nata.
 */
import { useState } from "react";
import useSWR from "swr";
import { Bell, Check, Download, ExternalLink, MessageCircle, Pencil, Scissors, Trash2 } from "lucide-react";
import { CP } from "@/lib/brand";
import { Notice, card, BTN, BTN_PRIMARY, ATTN } from "@/components/ds";
import { confirmDialog } from "@/components/AppDialogs";
import { MAX_REDO, whatsappText, redoText, remindText, fmtBytes, firstName, turnOf } from "@/lib/richieste-core";
import { API, fetcher, send, input, lbl, small, fmtWhen, downloadUrl, StateTag, TurnTag } from "./shared";

export default function RequestDetail({ token, onChanged, onEdit, onDeleted }) {
  const { data, error, mutate } = useSWR(`${API}/${token}`, fetcher, { revalidateOnFocus: true });
  const [msg, setMsg] = useState(null);
  const [ok, setOk] = useState(null);
  if (error && (!data || error.status === 404)) return <Notice danger>{error.status === 404 ? "Richiesta non trovata (forse cancellata)." : error.message}</Notice>;
  if (!data) return <div style={{ color: CP.textMuted, fontSize: 14 }}>Apro la richiesta…</div>;

  const reload = async () => { await mutate(); await onChanged(); };
  const pageUrl = `${typeof window !== "undefined" ? window.location.origin : ""}/riprese/${data.space?.token || ""}`;
  const missingRef = data.state === "approvata" ? 0 : data.shots.filter((s) => !s.ref && !s.refLink && s.state !== "approvata").length;
  async function del() {
    if (!(await confirmDialog("Cancellare la richiesta e tutti i suoi file? Non si recuperano.", { ok: "Cancella", danger: true }))) return;
    try { await send(`${API}?t=${token}`, "DELETE"); await onDeleted(); } catch (e) { setMsg(e.message); }
  }

  return (
    <div style={{ display: "grid", gap: 14 }}>
      <section style={{ ...card, padding: "18px 20px", display: "grid", gap: 14 }}>
        <div style={{ display: "flex", gap: 12, alignItems: "flex-start", flexWrap: "wrap" }}>
          <div style={{ flex: "1 1 320px", minWidth: 0, display: "grid", gap: 6 }}>
            <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap", fontSize: 13.5 }}>
              <TurnTag turn={turnOf(data)} />
              <span style={data.late ? ATTN : { color: CP.textSecondary }}>{data.deadlineText?.text}{data.deadlineText?.left ? ` · ${data.deadlineText.left}` : ""}</span>
              <span style={{ color: CP.textSecondary }}>{data.delivered} di {data.total} caricate</span>
            </div>
            <span style={small}>
              {data.sentAt ? `Mandata il ${fmtWhen(data.sentAt)}` : "Non ancora mandata: lei non la vede."}
              {data.openedAt ? ` · aperta da lei il ${fmtWhen(data.openedAt)}` : data.sentAt ? " · lei non l'ha ancora aperta" : ""}
            </span>
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button style={BTN} onClick={() => onEdit(data)}><Pencil size={14} />Modifica</button>
            <a style={BTN} href={`/richiesta/${token}?anteprima=1`} target="_blank" rel="noopener noreferrer"><ExternalLink size={14} />Vedila come lei</a>
            <button style={BTN} onClick={del} aria-label="Cancella la richiesta" title="Cancella la richiesta"><Trash2 size={14} /></button>
          </div>
        </div>
        <NextStep data={data} pageUrl={pageUrl} reload={reload} setMsg={setMsg} setOk={setOk} />
        {ok && <div role="status" style={{ fontSize: 13, color: CP.accentGreen, display: "flex", gap: 6, alignItems: "center" }}><Check size={14} />{ok}</div>}
        {msg && <Notice danger>{msg}</Notice>}
        {missingRef > 0 && !data.sentAt && <Notice>{missingRef === 1 ? "Una ripresa non ha" : `${missingRef} riprese non hanno`} il video di esempio: è la cosa che le serve di più per girare giusto. <button onClick={() => onEdit(data)} style={{ background: "none", border: 0, padding: 0, font: "inherit", color: "inherit", textDecoration: "underline", cursor: "pointer" }}>Aggiungilo</button></Notice>}
        {data.note && <div style={{ fontSize: 13.5, color: CP.textSecondary, whiteSpace: "pre-wrap" }}><strong style={{ color: CP.textPrimary, fontWeight: 500 }}>Nota per tutte le riprese: </strong>{data.note}</div>}
      </section>
      {data.approved > 0 && <ForEditing data={data} token={token} reload={reload} setMsg={setMsg} />}
      {data.shots.map((s) => <ShotPanel key={s.id} token={token} s={s} total={data.total} onChanged={reload} />)}
    </div>
  );
}

/** La mossa adesso: mandare, avvisarla di com'è andata, o ricordarle cosa manca. */
function NextStep({ data, pageUrl, reload, setMsg, setOk }) {
  const [busy, setBusy] = useState(false);
  const turn = turnOf(data);
  const who = firstName(data.creator?.name) || "lei";
  const phones = data.space?.phones || 0;
  const step = {
    manda: { kind: "new", push: `Manda a ${who}`, text: whatsappText, mark: "sent", says: phones ? "Le arriva un avviso sul telefono e la trova nella sua pagina." : `${who} non ha ancora acceso gli avvisi: mandale il messaggio su WhatsApp. Dentro c'è il link della sua pagina, dove li può accendere.` },
    avvisa: { kind: "told", push: `Avvisa ${who}`, text: redoText, mark: "told", says: data.counts?.da_rifare ? "Hai guardato tutto: dille cosa rifare." : "È tutto approvato: diglielo." },
    girare: { kind: "remind", push: `Ricordalo a ${who}`, text: remindText, says: "" },
    rifare: { kind: "remind", push: `Ricordalo a ${who}`, text: remindText, says: "" },
  }[turn.action];
  if (!step) return null;
  const reminder = step.kind === "remind";

  async function push() {
    setBusy(true); setMsg(null); setOk(null);
    try {
      const r = await send(`${API}/${data.token}`, "PATCH", { action: "notify", kind: step.kind });
      if (r.sent > 0) { setOk(`Avviso arrivato sul telefono di ${who}.`); await reload(); }
      else setMsg("L'avviso non è arrivato a nessun telefono: mandale il messaggio su WhatsApp.");
    } catch (e) { setMsg(e.message); } finally { setBusy(false); }
  }
  async function copy() {
    setMsg(null); setOk(null);
    try { await navigator.clipboard.writeText(step.text(data, pageUrl)); } catch { setMsg(`Non riesco a copiare da solo. Il link della sua pagina è: ${pageUrl}`); return; }
    setOk(`Messaggio copiato: incollalo nella chat di ${who}.`);
    // «mandata» solo se il messaggio è stato copiato davvero
    if (step.mark && !(step.mark === "sent" && data.sentAt)) { await send(`${API}/${data.token}`, "PATCH", { action: step.mark }).catch(() => {}); await reload(); }
  }
  const main = reminder ? BTN : BTN_PRIMARY;
  return (
    <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
      {phones > 0 && <button style={{ ...main, opacity: busy ? 0.6 : 1 }} disabled={busy} onClick={push}><Bell size={14} />{step.push}</button>}
      <button style={phones > 0 ? BTN : main} onClick={copy}><MessageCircle size={14} />{phones > 0 ? "Copia il messaggio per WhatsApp" : reminder ? "Copia un promemoria per WhatsApp" : "Copia il messaggio per WhatsApp"}</button>
      {step.says && <span style={{ ...small, flex: "1 1 260px", color: CP.textSecondary }}>{step.says}</span>}
    </div>
  );
}

function ForEditing({ data, token, reload, setMsg }) {
  const [dl, setDl] = useState(null);
  const [dlNote, setDlNote] = useState(0);
  const [got, setGot] = useState(null); // i file scaricati con l'ultimo «Scarica»
  // Scarica i file uno dopo l'altro col loro nome. Si rilegge la richiesta: i link scadono.
  async function downloadAll() {
    setMsg(null); setDlNote(0); setDl("…");
    try {
      const fresh = await fetcher(`${API}/${token}`);
      const list = fresh.shots.flatMap((s) => s.takes.filter((t) => t.approved));
      const ready = list.filter((t) => t.url);
      // Un riquadro nascosto per file, non un clic su un link: due clic ravvicinati sono due navigazioni
      // della stessa pagina e la seconda annulla la prima se non ha ancora risposto (un file perso).
      for (let i = 0; i < ready.length; i++) {
        setDl(`${i + 1} di ${ready.length}`);
        const f = document.createElement("iframe");
        f.style.display = "none"; f.src = downloadUrl(ready[i].url);
        document.body.appendChild(f);
        setTimeout(() => f.remove(), 10 * 60 * 1000);
        await new Promise((r) => setTimeout(r, 1000));
      }
      if (ready.length > 1) setDlNote(ready.length);
      setGot(ready.map((t) => t.pathname));
      if (ready.length < list.length) setMsg(`${list.length - ready.length} file non si possono scaricare in questo momento: riprova tra poco.`);
    } catch (e) { setMsg(e.message); } finally { setDl(null); }
  }
  async function taken() {
    setMsg(null);
    // esattamente ciò che si è scaricato (o, senza scarico, ciò che si vede): un file approvato nel
    // frattempo da un'altra persona resta da montare
    const paths = got?.length ? got : data.shots.flatMap((s) => s.takes.filter((t) => t.approved && !t.taken).map((t) => t.pathname));
    try { await send(`${API}/${token}`, "PATCH", { action: "taken", paths }); setGot(null); await reload(); } catch (e) { setMsg(e.message); }
  }
  return (
    <section style={{ ...card, padding: "12px 20px", display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
      <span style={{ flex: "1 1 260px", fontSize: 13.5, color: CP.textPrimary }}>{data.approved === 1 ? "1 file approvato" : `${data.approved} file approvati`}<span style={{ color: CP.textSecondary }}>{data.toEdit > 0 ? `, ${data.toEdit} ancora da montare` : ", già passati al montaggio"}</span></span>
      <button style={BTN} disabled={Boolean(dl)} onClick={downloadAll}><Download size={14} />{dl ? `Scarico ${dl}` : "Scarica i file approvati"}</button>
      {data.toEdit > 0 && <button style={BTN} onClick={taken}><Scissors size={14} />Segna passati al montaggio</button>}
      {dlNote > 0 && <span role="status" style={{ ...small, flexBasis: "100%" }}>Devono arrivare {dlNote} file tra i download. Se il browser chiede di scaricarne più d'uno, consenti; se ne manca uno, usa «Scarica» accanto al file.</span>}
    </section>
  );
}

function ShotPanel({ token, s, total, onChanged }) {
  const [redoOpen, setRedoOpen] = useState(false);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(null);
  const canRedo = s.redoUsed < MAX_REDO;

  async function review(verdict) {
    setBusy(true); setErr(null);
    try { await send(`${API}/${token}`, "PATCH", { action: "review", shotId: s.id, verdict, note, seen: s.takes.filter((t) => t.new).map((t) => t.pathname) }); setRedoOpen(false); setNote(""); await onChanged(); }
    catch (e) { setErr(e.message); await onChanged().catch(() => {}); } finally { setBusy(false); }
  }
  const media = { width: "100%", aspectRatio: "9 / 16", objectFit: "cover", borderRadius: 10, background: "#000", display: "block" };
  const named = s.title && s.title !== `Ripresa ${s.n}`;

  return (
    <section style={{ ...card, border: s.state === "da_vedere" ? `1px dashed ${CP.accent}` : card.border, padding: "16px 20px 18px", display: "grid", gap: 14 }} aria-label={`Ripresa ${s.n}`}>
      <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
        <strong style={{ fontSize: 15, fontWeight: 600 }}>Ripresa {s.n} di {total}{named ? ` · ${s.title}` : ""}</strong>
        <StateTag state={s.state} kind="shot" />
        {s.redoUsed > 0 && <span style={small}>modifiche chieste {s.redoUsed} di {MAX_REDO}</span>}
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 420px), 1fr))", gap: 24 }}>
        <div style={{ minWidth: 0, display: "grid", gap: 8, alignContent: "start" }}>
          <span style={{ ...lbl, margin: 0 }}>Cosa le hai chiesto</span>
          <div style={{ display: "flex", gap: 14, alignItems: "flex-start" }}>
            {(s.ref?.url || s.refLink) && (
              <div style={{ flex: "0 0 132px", width: 132, display: "grid", gap: 6 }}>
                {s.ref?.url && s.ref.family === "video" && <video src={s.ref.url} controls muted playsInline preload="metadata" style={media} />}
                {s.ref?.url && s.ref.family === "photo" && <img src={s.ref.url} alt="Esempio" style={media} />}
                {s.refLink && <a href={s.refLink} target="_blank" rel="noopener noreferrer" style={s.ref?.url ? { color: CP.textPrimary, fontSize: 12.5 } : { ...BTN, padding: "8px 10px", fontSize: 12.5 }}>{s.ref?.url ? "Link di esempio ↗" : "Apri l'esempio ↗"}</a>}
              </div>
            )}
            <div style={{ flex: 1, minWidth: 0, display: "grid", gap: 8, fontSize: 14, color: CP.textSecondary }}>
              {s.what && <div style={{ whiteSpace: "pre-wrap", color: CP.textPrimary }}>{s.what}</div>}
              {s.line && <div style={{ whiteSpace: "pre-wrap" }}><span style={{ fontWeight: 500 }}>Dice: </span>«{s.line}»</div>}
              {s.outfit && <div><span style={{ fontWeight: 500 }}>Si veste: </span>{s.outfit}</div>}
              {s.voice?.url && <audio src={s.voice.url} controls preload="none" style={{ width: "100%", maxWidth: 320 }} aria-label="Nota vocale" />}
              {!s.what && !s.line && !s.outfit && !s.voice && <span style={small}>Solo il video di esempio.</span>}
            </div>
          </div>
        </div>

        <div style={{ display: "grid", gap: 10, alignContent: "start", minWidth: 0 }}>
          <span style={{ ...lbl, margin: 0 }}>Cosa ha caricato lei{s.takes.length > 1 ? ` (${s.takes.length})` : ""}</span>
          {!s.takes.length && <span style={small}>Ancora niente.</span>}
          {s.takes.length > 0 && (
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(150px, 1fr))", gap: 10 }}>
              {s.takes.map((t) => (
                <div key={t.pathname} style={{ display: "grid", gap: 4, minWidth: 0 }}>
                  {t.url && t.family === "video" && <video src={`${t.url}#t=0.1`} controls playsInline preload="metadata" style={media} />}
                  {t.url && t.family === "photo" && <img src={t.url} alt="Ripresa" style={media} />}
                  {!t.url && <div style={{ ...small, aspectRatio: "9 / 16", display: "grid", placeItems: "center", border: `1px solid ${CP.border}`, borderRadius: 8 }}>Anteprima non disponibile</div>}
                  <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap", fontSize: 12 }}>
                    {t.new && s.state === "da_vedere" && <span style={{ fontWeight: 600, color: CP.textPrimary, border: `1px dashed ${CP.accent}`, borderRadius: 999, padding: "0 6px" }}>nuovo</span>}
                    <span style={{ color: CP.textMuted }}>{fmtWhen(t.at)} · {fmtBytes(t.size)}</span>
                    {t.url && <a href={t.url} target="_blank" rel="noopener noreferrer" style={{ color: CP.textPrimary }}>Apri ↗</a>}
                    {t.url && <a href={downloadUrl(t.url)} style={{ color: CP.textPrimary }}>Scarica</a>}
                    {t.approved && <span style={{ color: CP.textSecondary }}>{t.taken ? "✓ al montaggio" : "✓ approvato"}</span>}
                  </div>
                </div>
              ))}
            </div>
          )}
          {s.state === "da_vedere" && !redoOpen && (
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <button style={{ ...BTN_PRIMARY, opacity: busy ? 0.6 : 1 }} disabled={busy} onClick={() => review("ok")}><Check size={14} />Approva</button>
              <button style={{ ...BTN, opacity: canRedo ? 1 : 0.5 }} disabled={busy || !canRedo} onClick={() => setRedoOpen(true)}>Chiedi di rifarla</button>
              {!canRedo && <span style={small}>Hai già chiesto di rifarla {MAX_REDO} volte: si approva così o se ne parla con lei.</span>}
            </div>
          )}
          {s.state === "da_vedere" && redoOpen && (
            <div style={{ display: "grid", gap: 8 }}>
              <label><span style={lbl}>Cosa rifare? Lei legge questa nota accanto alla ripresa.</span>
                <textarea style={{ ...input, minHeight: 64, resize: "vertical" }} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Es. il viso è tagliato in alto: un passo indietro e più luce dalla finestra" autoFocus />
              </label>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
                <button style={{ ...BTN_PRIMARY, opacity: busy || !note.trim() ? 0.6 : 1 }} disabled={busy || !note.trim()} onClick={() => review("redo")}>Salva la nota</button>
                <button style={BTN} onClick={() => { setRedoOpen(false); setNote(""); }}>Annulla</button>
                <span style={small}>Giro {s.redoUsed + 1} di {MAX_REDO}</span>
              </div>
            </div>
          )}
          {s.reviews.length > 0 && (
            <div style={{ display: "grid", gap: 2, fontSize: 12.5, color: CP.textSecondary, borderTop: `1px solid ${CP.border}`, paddingTop: 8 }}>
              {s.reviews.map((r) => <span key={r.at}>{r.verdict === "ok" ? "✓ Approvata" : "↺ Chiesto di rifarla"} il {fmtWhen(r.at)}{r.note ? `: ${r.note}` : ""}</span>)}
            </div>
          )}
          {err && <div role="alert" style={{ color: CP.accentRed, fontSize: 13 }}>{err}</div>}
        </div>
      </div>
    </section>
  );
}
