"use client";
/**
 * Lo spazio di una creator: solo roba sua. Le sue richieste divise per a chi tocca, e la sua pagina
 * fissa (il link che lei ha sul telefono, gli avvisi, l'ultima visita, l'email per ritrovarla).
 */
import { useState } from "react";
import useSWR from "swr";
import { Bell, BellOff, Check, ChevronRight, Copy, ExternalLink, Mail, Plus, RefreshCw } from "lucide-react";
import { CP } from "@/lib/brand";
import { EmptyState, SectionTitle, card, BTN, BTN_PRIMARY, ATTN } from "@/components/ds";
import { confirmDialog } from "@/components/AppDialogs";
import { firstName, turnOf } from "@/lib/richieste-core";
import { API, fetcher, send, small, fmtWhen, TurnTag, input } from "./shared";

export default function CreatorSpace({ name, requests, onOpen, onNew }) {
  const rows = requests.map((r) => ({ r, turn: turnOf(r) })).sort((a, b) => (a.r.deadline || 0) - (b.r.deadline || 0));
  const who = firstName(name);
  const groups = [["noi", "Tocca a te"], ["lei", `Tocca a ${who}`], ["fine", "Finite"]].map(([k, label]) => [k, label, rows.filter((x) => x.turn.who === k)]);
  groups[2][2].reverse();
  return (
    <div style={{ display: "grid", gap: 22 }}>
      {!rows.length && (
        <EmptyState title={`Nessuna richiesta per ${name}`} action={<button style={BTN_PRIMARY} onClick={onNew}><Plus size={15} />Nuova richiesta</button>}>
          Per ogni ripresa metti il video di esempio e scrivi cosa deve fare. Poi la mandi: {who} la trova nella sua pagina.
        </EmptyState>
      )}
      {groups.map(([k, label, list]) => list.length > 0 && (
        <section key={k}>
          <SectionTitle aside={<span style={small}>{list.length}</span>}>{label}</SectionTitle>
          <div style={{ ...card, overflow: "hidden" }}>
            {list.map(({ r, turn }, i) => (
              <button key={r.token} onClick={() => onOpen(r.token)} className="hoc-row"
                style={{ width: "100%", display: "flex", gap: 14, alignItems: "center", textAlign: "left", padding: "14px 18px", background: "transparent", border: 0, borderTop: i ? `1px solid ${CP.border}` : 0, cursor: "pointer", font: "inherit", color: CP.textPrimary }}>
                <span style={{ flex: 1, minWidth: 0, display: "flex", gap: "8px 14px", alignItems: "center", flexWrap: "wrap" }}>
                <span style={{ flex: "1 1 240px", minWidth: 0, display: "grid", gap: 2 }}>
                  <span style={{ fontSize: 15, fontWeight: 500 }}>{r.title}</span>
                  <span style={{ fontSize: 13, ...(r.late ? ATTN : { color: CP.textSecondary }) }}>{k === "fine" ? `${r.total} ${r.total === 1 ? "ripresa" : "riprese"}` : r.deadlineText?.text}</span>
                </span>
                {k !== "fine" && r.state !== "pronta" && <span style={{ fontSize: 13, color: CP.textSecondary, whiteSpace: "nowrap" }}>{r.delivered} di {r.total} caricate</span>}
                <TurnTag turn={turn} />
                </span>
                <ChevronRight size={16} style={{ color: CP.textMuted, flexShrink: 0 }} />
              </button>
            ))}
          </div>
        </section>
      ))}
      <HerPage name={name} />
    </div>
  );
}

/** La pagina che lei ha sul telefono. */
function HerPage({ name }) {
  const { data, error, mutate } = useSWR(`${API}?creator=${encodeURIComponent(name)}`, fetcher, { revalidateOnFocus: true });
  const [copied, setCopied] = useState(false);
  const [err, setErr] = useState(null);
  const sp = data?.space;
  const who = firstName(name);
  if (error) return null; // le richieste si usano lo stesso
  const link = sp?.token && typeof window !== "undefined" ? `${window.location.origin}/riprese/${sp.token}` : "";
  async function copy() {
    try { await navigator.clipboard.writeText(link); setCopied(true); setTimeout(() => setCopied(false), 1800); } catch { setErr(`Non riesco a copiare da solo. Il link è: ${link}`); }
  }
  async function rotate() {
    if (!(await confirmDialog(`Cambiare il link di ${name}? Quello che ha adesso smette di funzionare e gli avvisi si spengono: dovrai mandarle il nuovo.`, { ok: "Cambia link", danger: true }))) return;
    try { await send(API, "POST", { action: "cambia-link", creator: name }); await mutate(); } catch (e) { setErr(e.message); }
  }
  return (
    <section>
      <SectionTitle>La pagina di {who}</SectionTitle>
      <div style={{ ...card, padding: "16px 18px", display: "grid", gap: 12 }}>
        <div style={{ display: "flex", gap: "6px 20px", flexWrap: "wrap", fontSize: 13.5, color: CP.textSecondary }}>
          <span style={{ display: "inline-flex", gap: 6, alignItems: "center", color: sp?.phones ? CP.accentGreen : CP.textSecondary }}>
            {sp?.phones ? <Bell size={14} /> : <BellOff size={14} />}{!sp ? "…" : sp.phones ? `Avvisi accesi su ${sp.phones === 1 ? "un telefono" : `${sp.phones} telefoni`}` : "Avvisi non ancora accesi"}
          </span>
          <span>{sp?.lastSeenAt ? `Ultima visita ${fmtWhen(sp.lastSeenAt)}` : sp ? "Non l'ha ancora aperta" : ""}</span>
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button style={BTN} disabled={!link} onClick={copy}>{copied ? <Check size={14} /> : <Copy size={14} />}{copied ? "Copiato" : "Copia il link"}</button>
          <a style={BTN} href={link ? `${link}?anteprima=1` : undefined} target="_blank" rel="noopener noreferrer"><ExternalLink size={14} />Vedila come lei</a>
          <button style={BTN} disabled={!link} onClick={rotate}><RefreshCw size={14} />Cambia link</button>
        </div>
        <span style={small}>È sempre lo stesso link: {who} ci trova tutte le sue riprese, e da lì accende gli avvisi sul telefono. Le richieste non ancora mandate non si vedono.</span>
        {sp && <RecoveryEmail key={sp.email || ""} name={name} who={who} saved={sp.email || ""} onSaved={mutate} />}
        {err && <span role="alert" style={{ color: CP.accentRed, fontSize: 13 }}>{err}</span>}
      </div>
    </section>
  );
}

/** L'email con cui lei ritrova la pagina dall'app se cambia telefono (09/12/2026). Non è un account. */
function RecoveryEmail({ name, who, saved, onSaved }) {
  const [value, setValue] = useState(saved);
  const [state, setState] = useState(null); // null | "saving" | "saved" | { error }
  const dirty = value.trim().toLowerCase() !== saved;
  async function save(e) {
    e.preventDefault();
    setState("saving");
    try { await send(API, "POST", { action: "email", creator: name, email: value }); setState("saved"); await onSaved(); }
    catch (x) { setState({ error: x.message }); }
  }
  return (
    <form onSubmit={save} style={{ display: "grid", gap: 6, borderTop: `1px solid ${CP.border}`, paddingTop: 12 }}>
      <label htmlFor="ric-email" style={{ display: "inline-flex", gap: 6, alignItems: "center", fontSize: 13.5, color: CP.textSecondary }}><Mail size={14} />Email per ritrovare il link</label>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        <input id="ric-email" type="email" inputMode="email" autoComplete="off" placeholder="nome@esempio.it" value={value}
          onChange={(e) => { setValue(e.target.value); setState(null); }} style={{ ...input, flex: "1 1 220px", width: "auto" }} />
        <button type="submit" style={BTN} disabled={!dirty || state === "saving"}>{state === "saved" && !dirty ? <Check size={14} /> : null}{state === "saving" ? "Salvo…" : state === "saved" && !dirty ? "Salvata" : saved && !value.trim() ? "Togli" : "Salva"}</button>
      </div>
      <span style={small}>Se {who} cambia telefono o cancella l'app, scrive questa email nell'app e riceve un codice che le riapre la sua pagina. Non è una password: serve solo a ritrovare il link.</span>
      {state?.error && <span role="alert" style={{ color: CP.accentRed, fontSize: 13 }}>{state.error}</span>}
    </form>
  );
}
