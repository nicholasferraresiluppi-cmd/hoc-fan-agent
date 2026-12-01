"use client";
/**
 * La richiesta in una schermata sola (01/12/2026). Ogni ripresa tiene insieme esempio, cosa fare, cosa
 * dire, outfit e nota vocale: prima il video e la voce si aggiungevano dopo, in un'altra schermata, e
 * sembravano un'altra cosa. I file restano nel browser finché si salva, poi partono tutti.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowDown, ArrowUp, ImagePlus, Link2, Plus, Trash2, Upload } from "lucide-react";
import { CP } from "@/lib/brand";
import { card, BTN, BTN_PRIMARY } from "@/components/ds";
import { MAX_SHOTS, checkUploadRequest, guessType, familyOf, isHttpUrl } from "@/lib/richieste-core";
import { uploadMedia } from "@/lib/richieste-upload-client";
import { API, fetcher, send, input, lbl, small } from "./shared";
import { VoiceRecorder } from "./VoiceRecorder";

// Scadenza di default: il primo venerdì alle 18 che lasci almeno due giorni per girare
function defaultDeadline(now = new Date()) {
  const d = new Date(now);
  d.setHours(18, 0, 0, 0);
  d.setDate(d.getDate() + ((5 - d.getDay() + 7) % 7));
  while (d.getTime() - now.getTime() < 2 * 86400e3) d.setDate(d.getDate() + 7);
  return d.getTime();
}
const toLocalInput = (ms) => {
  if (!ms) return "";
  const d = new Date(ms);
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
};
function weekOf(ms) {
  const d = new Date(ms); const u = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  u.setUTCDate(u.getUTCDate() + 4 - (u.getUTCDay() || 7));
  return Math.ceil(((u - Date.UTC(u.getUTCFullYear(), 0, 1)) / 86400e3 + 1) / 7);
}

let tmp = 0;
const blankShot = () => ({ key: `n${++tmp}`, title: "", what: "", outfit: "", line: "", refLink: "", ref: null, voice: null, takes: 0 });
// titolo vuoto = «Ripresa N» messo dal server: nel modulo resta vuoto, così seguire l'ordine non lo sbaglia
const fromSaved = (s, i) => ({ key: s.id, id: s.id, title: s.title === `Ripresa ${i + 1}` ? "" : s.title, what: s.what || "", outfit: s.outfit || "", line: s.line || "", refLink: s.refLink || "", ref: s.ref || null, voice: s.voice || null, takes: s.takes?.length || 0 });
const textOf = (shots) => shots.map(({ id, title, what, outfit, line, refLink }) => ({ id, title, what, outfit, line, refLink }));

export default function RequestForm({ creator, initial, uploads, onCancel, onSaved, onDirty }) {
  const firstDl = useMemo(() => initial?.deadline || defaultDeadline(), [initial]);
  const [title, setTitle] = useState(initial?.title || `Reel settimana ${weekOf(firstDl)}`);
  const [deadline, setDeadline] = useState(toLocalInput(firstDl));
  const [note, setNote] = useState(initial?.note || "");
  const [shots, setShots] = useState(initial?.shots?.length ? initial.shots.map(fromSaved) : [blankShot()]);
  const [busy, setBusy] = useState(null); // testo di ciò che sta facendo
  const [errs, setErrs] = useState([]);
  const [recs, setRecs] = useState({});
  // la richiesta può essere già salvata anche se un file non è passato: il secondo «Salva» la aggiorna
  const saved = useRef(initial ? { token: initial.token, updatedAt: initial.updatedAt } : null);

  const now = JSON.stringify([title, deadline, note, textOf(shots), shots.map((s) => [Boolean(s.newRef), Boolean(s.newVoice), s.dropRef, s.dropVoice])]);
  const start = useRef(now);
  const dirty = now !== start.current;
  useEffect(() => { onDirty?.(dirty); }, [dirty, onDirty]);

  const setShot = (key, patch) => setShots((xs) => xs.map((s) => (s.key === key ? { ...s, ...patch } : s)));
  const move = (i, d) => setShots((xs) => { const a = [...xs]; const j = i + d; if (j < 0 || j >= a.length) return a; [a[i], a[j]] = [a[j], a[i]]; return a; });
  const add = () => setShots((xs) => [...xs, blankShot()]);

  async function save() {
    setErrs([]);
    const empty = shots.map((s, i) => (!s.what.trim() && !s.refLink.trim() && !s.newRef && !(s.ref && !s.dropRef) && !s.title.trim() && !s.line.trim() ? i + 1 : 0)).filter(Boolean);
    if (empty.length) { setErrs(empty.map((n) => `La ripresa ${n} è vuota: metti il video di esempio o scrivi cosa deve fare.`)); return; }
    setBusy("Salvo…");
    try {
      const data = { creator, title, note, deadline: deadline ? new Date(deadline).getTime() : NaN, shots: textOf(shots) };
      if (saved.current) await send(`${API}/${saved.current.token}`, "PATCH", { action: "update", data: { ...data, baseUpdatedAt: saved.current.updatedAt } });
      else { const j = await send(API, "POST", data); saved.current = { token: j.token }; }
      const token = saved.current.token;
      const fresh = await fetcher(`${API}/${token}`);
      saved.current = { token, updatedAt: fresh.updatedAt };
      const ids = fresh.shots.map((s) => s.id);
      setShots((xs) => xs.map((s, i) => ({ ...s, id: ids[i] })));
      // poi i file, uno alla volta: ciò che è passato non si ripete al prossimo «Salva»
      const jobs = [];
      shots.forEach((s, i) => {
        if (s.dropRef && !s.newRef && s.ref) jobs.push({ key: s.key, id: ids[i], remove: "ref", done: { ref: null, dropRef: false } });
        if (s.dropVoice && !s.newVoice && s.voice) jobs.push({ key: s.key, id: ids[i], remove: "voce", done: { voice: null, dropVoice: false } });
        if (s.newRef) jobs.push({ key: s.key, id: ids[i], kind: "ref", file: s.newRef.file, n: i + 1, done: { newRef: null, ref: { family: s.newRef.family, url: s.newRef.url }, dropRef: false } });
        if (s.newVoice) jobs.push({ key: s.key, id: ids[i], kind: "voce", file: s.newVoice.file, n: i + 1, done: { newVoice: null, voice: { url: s.newVoice.url }, dropVoice: false } });
      });
      for (const j of jobs) {
        if (j.remove) await send(`${API}/${token}`, "PATCH", { action: "removeMedia", shotId: j.id, kind: j.remove });
        else {
          const what = j.kind === "ref" ? "l'esempio" : "la nota vocale";
          setBusy(`Carico ${what} della ripresa ${j.n}…`);
          try { await uploadMedia({ base: `${API}/${token}`, kind: j.kind, shotId: j.id, file: j.file, onProgress: (p) => setBusy(`Carico ${what} della ripresa ${j.n}… ${p}%`) }); }
          catch (e) { throw new Error(`I testi sono salvati, ma ${what} della ripresa ${j.n} non è partito: ${e.message} Premi di nuovo «Salva».`); }
        }
        setShot(j.key, j.done);
      }
      await onSaved(token);
    } catch (e) { setErrs(e.errors?.length ? e.errors : [e.message]); } finally { setBusy(null); }
  }
  const recording = Object.values(recs).some(Boolean);

  return (
    // mentre salva non si scrive: ciò che si tocca adesso non finirebbe nella richiesta
    <fieldset disabled={Boolean(busy)} style={{ border: 0, margin: 0, padding: 0, minWidth: 0, display: "grid", gap: 16 }}>
      <section style={{ ...card, padding: "18px 20px", display: "grid", gap: 14 }}>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 260px), 1fr))", gap: 14 }}>
          <label style={{ minWidth: 0 }}><span style={lbl}>Titolo (lei lo vede)</span><input style={input} value={title} onChange={(e) => setTitle(e.target.value)} /></label>
          <label style={{ minWidth: 0 }}><span style={lbl}>Da caricare entro</span><input type="datetime-local" style={input} value={deadline} onChange={(e) => setDeadline(e.target.value)} /></label>
          <label style={{ minWidth: 0 }}><span style={lbl}>Nota per tutte le riprese (facoltativa)</span><input style={input} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Es. luce naturale, telefono in verticale" /></label>
        </div>
      </section>

      {shots.map((s, i) => (
        <section key={s.key} style={{ ...card, padding: "16px 20px 20px", display: "grid", gap: 14 }} aria-label={`Ripresa ${i + 1}`}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <strong style={{ fontSize: 15, fontWeight: 600, whiteSpace: "nowrap" }}>Ripresa {i + 1}</strong>
            <input aria-label={`Nome della ripresa ${i + 1}`} style={{ ...input, flex: "0 1 280px", width: "auto", padding: "6px 10px", fontSize: 13.5 }} value={s.title} onChange={(e) => setShot(s.key, { title: e.target.value })} placeholder="Nome, se vuoi (es. Specchio)" />
            {s.takes > 0 && <span style={small}>{s.takes === 1 ? "lei ha già caricato un file" : `lei ha già caricato ${s.takes} file`}</span>}
            <span style={{ flex: 1 }} />
            {shots.length > 1 && <>
              <IconBtn label="Sposta su" disabled={i === 0} onClick={() => move(i, -1)}><ArrowUp size={14} /></IconBtn>
              <IconBtn label="Sposta giù" disabled={i === shots.length - 1} onClick={() => move(i, 1)}><ArrowDown size={14} /></IconBtn>
              <IconBtn label={s.takes > 0 ? "Non si toglie: ha già file suoi" : "Togli la ripresa"} disabled={s.takes > 0} onClick={() => setShots((xs) => xs.filter((x) => x.key !== s.key))}><Trash2 size={14} /></IconBtn>
            </>}
          </div>
          <div style={{ display: "flex", gap: 20, flexWrap: "wrap", alignItems: "flex-start" }}>
            <RefBox s={s} uploads={uploads} onChange={(p) => setShot(s.key, p)} onError={(m) => setErrs(m ? [m] : [])} />
            <div style={{ flex: "1 1 380px", minWidth: 0, display: "grid", gap: 12 }}>
              <label><span style={lbl}>Cosa deve fare</span><textarea style={{ ...input, minHeight: 104, resize: "vertical" }} value={s.what} onChange={(e) => setShot(s.key, { what: e.target.value })} placeholder="Es. guarda in camera 3 secondi, poi gira il telefono verso lo specchio" /></label>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 240px), 1fr))", gap: 12 }}>
                <label style={{ minWidth: 0 }}><span style={lbl}>Cosa deve dire (se parla)</span><textarea style={{ ...input, minHeight: 64, resize: "vertical" }} value={s.line} onChange={(e) => setShot(s.key, { line: e.target.value })} placeholder="Es. Nessuno mi crede quando dico che…" /></label>
                <label style={{ minWidth: 0 }}><span style={lbl}>Come si veste</span><textarea style={{ ...input, minHeight: 64, resize: "vertical" }} value={s.outfit} onChange={(e) => setShot(s.key, { outfit: e.target.value })} placeholder="Es. felpa grigia, capelli raccolti" /></label>
              </div>
              {uploads && (
                <div style={{ display: "grid", gap: 6 }}>
                  <span style={lbl}>Nota vocale: spiegaglielo a voce</span>
                  {(s.newVoice || (s.voice?.url && !s.dropVoice)) && <audio src={s.newVoice?.url || s.voice.url} controls preload="none" style={{ width: "100%", maxWidth: 360 }} />}
                  <VoiceRecorder has={Boolean(s.newVoice || (s.voice && !s.dropVoice))} onRec={(v) => setRecs((x) => ({ ...x, [s.key]: v }))} onError={(m) => setErrs(m ? [m] : [])}
                    onFile={(file) => setShot(s.key, { newVoice: { file, url: URL.createObjectURL(file) }, dropVoice: false })} onRemove={() => setShot(s.key, { newVoice: null, dropVoice: true })} />
                </div>
              )}
            </div>
          </div>
        </section>
      ))}
      <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
        <button style={BTN} disabled={shots.length >= MAX_SHOTS} onClick={add}><Plus size={14} />Aggiungi una ripresa</button>
        {shots.length >= MAX_SHOTS && <span style={small}>Al massimo {MAX_SHOTS} per richiesta.</span>}
      </div>

      <div style={{ position: "sticky", bottom: 12, zIndex: 3 }}>
        <div style={{ ...card, background: CP.panel, padding: "12px 16px", display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center", boxShadow: "0 6px 24px rgba(0,0,0,.14)" }}>
          <button style={{ ...BTN_PRIMARY, opacity: busy || recording ? 0.6 : 1 }} disabled={Boolean(busy) || recording} onClick={save}>{initial ? "Salva le modifiche" : "Salva"}</button>
          <button style={BTN} disabled={Boolean(busy)} onClick={onCancel}>Annulla</button>
          <span role="status" style={{ ...small, color: CP.textSecondary }}>{busy || (recording ? "Ferma la registrazione prima di salvare." : initial ? "Lei vede le modifiche appena riapre la sua pagina." : "Salvare non manda niente: prima la ricontrolli, poi la mandi.")}</span>
          {errs.length > 0 && <div role="alert" style={{ flexBasis: "100%", color: CP.accentRed, fontSize: 13, display: "grid", gap: 2 }}>{errs.map((e) => <span key={e}>{e}</span>)}</div>}
        </div>
      </div>
    </fieldset>
  );
}

function IconBtn({ label, disabled, onClick, children }) {
  return <button style={{ ...BTN, padding: "6px 8px", minHeight: 32, opacity: disabled ? 0.4 : 1 }} disabled={disabled} onClick={onClick} aria-label={label} title={label}>{children}</button>;
}

/** L'esempio della ripresa: un video o una foto trascinati qui, oppure il link a un reel. */
function RefBox({ s, uploads, onChange, onError }) {
  const [over, setOver] = useState(false);
  const shown = s.newRef || (s.ref && !s.dropRef ? s.ref : null);
  const badLink = s.refLink.trim() && !isHttpUrl(s.refLink.trim());
  function take(file) {
    if (!file) return;
    const contentType = guessType(file.name, file.type);
    const bad = checkUploadRequest({ kind: "ref", contentType, size: file.size });
    if (bad) { onError(bad.error); return; }
    onError(null);
    onChange({ newRef: { file, family: familyOf(contentType), url: URL.createObjectURL(file), name: file.name }, dropRef: false });
  }
  const media = { width: "100%", height: "100%", objectFit: "contain", display: "block", background: "#000" };
  return (
    <div style={{ flex: "0 0 220px", width: 220, maxWidth: "100%", display: "grid", gap: 8 }}>
      <span style={{ ...lbl, marginBottom: 0 }}>Il video di esempio</span>
      <div onDragOver={(e) => { if (!uploads) return; e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={(e) => { if (!uploads) return; e.preventDefault(); setOver(false); take(e.dataTransfer.files?.[0]); }}
        style={{ position: "relative", aspectRatio: "9 / 13", borderRadius: 12, overflow: "hidden", border: shown ? `1px solid ${CP.border}` : `1.5px dashed ${over ? CP.accent : CP.borderStrong}`, background: over ? CP.accentSoft : CP.surfaceAlt }}>
        {shown?.url && shown.family === "video" && <video src={shown.url} controls muted playsInline preload="metadata" style={media} />}
        {shown?.url && shown.family === "photo" && <img src={shown.url} alt="Esempio" style={media} />}
        {shown && !shown.url && <div style={{ ...small, height: "100%", display: "grid", placeItems: "center", textAlign: "center", padding: 12 }}>Anteprima non disponibile adesso</div>}
        {!shown && (
          <label style={{ position: "absolute", inset: 0, display: "grid", placeItems: "center", alignContent: "center", gap: 6, textAlign: "center", padding: 14, cursor: uploads ? "pointer" : "default", color: CP.textSecondary, fontSize: 13 }}>
            <ImagePlus size={22} /><span><strong style={{ color: CP.textPrimary, fontWeight: 500 }}>Carica un video o una foto</strong><br />o trascinalo qui</span>
            {uploads && <input type="file" accept="video/*,image/*" style={{ position: "absolute", inset: 0, opacity: 0, cursor: "pointer" }} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; take(f); }} />}
          </label>
        )}
      </div>
      {shown && uploads && (
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          <label style={{ ...BTN, position: "relative", padding: "6px 10px", minHeight: 32, fontSize: 12.5 }}><Upload size={13} />Cambia
            <input type="file" accept="video/*,image/*" style={{ position: "absolute", inset: 0, opacity: 0, cursor: "pointer" }} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; take(f); }} />
          </label>
          <button style={{ ...BTN, padding: "6px 10px", minHeight: 32, fontSize: 12.5 }} onClick={() => onChange({ newRef: null, dropRef: Boolean(s.ref) })}><Trash2 size={13} />Togli</button>
        </div>
      )}
      <label style={{ position: "relative", display: "block" }}>
        <Link2 size={14} style={{ position: "absolute", left: 10, top: 11, color: CP.textMuted }} />
        <input aria-label="Link al video di esempio" style={{ ...input, paddingLeft: 30, fontSize: 13, border: `1px solid ${badLink ? CP.accentRed : CP.border}` }} value={s.refLink} onChange={(e) => onChange({ refLink: e.target.value })} placeholder={shown ? "Link al reel (se vuoi)" : "oppure incolla il link"} />
      </label>
      {badLink && <span style={{ fontSize: 12, color: CP.accentRed }}>Non è un indirizzo web.</span>}
      {!shown && s.refLink.trim() && !badLink && <span style={small}>Lei lo apre con un tocco, fuori dalla pagina. Col file lo guarda dentro.</span>}
    </div>
  );
}
