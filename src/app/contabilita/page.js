"use client";

/**
 * /contabilita — Compensi team (15/10/2026, Nicholas).
 *
 * Il foglio "Compensi Team" in HOC Pro: un mese alla volta, righe per squadra e
 * mansione, una voce di pagamento per persona (chi ha più righe le somma), fissi
 * e gamification (minimo garantito in euro oppure % sulle revenue in dollari →
 * cambio del mese, la cifra più alta). Gli operatori non ci sono: vanno tutti
 * tranne loro.
 *
 * Accesso: lib/compensi-access — NON passa dall'admin. Senza accesso la pagina
 * non riceve nulla (le API rispondono 403) e mostra solo "non hai accesso".
 * Il calcolo è compensi-core, lo stesso modulo puro testato in tests/compensi.mjs.
 */
import { useEffect, useMemo, useState } from "react";
import useSWR from "swr";
import { Plus, Loader2, Lock, Trash2, Check } from "lucide-react";
import { CP, FONTS } from "@/lib/brand";
import { Modal } from "@/components/cp-style";
import { PageHead, FilterChip, Notice, DataTable, SectionTitle, Metric, card, Tabs } from "@/components/ds";
import { computeMonth, monthLabel, nextMonthId, prevMonthId, personKey, normalizeTiers, namesMatch } from "@/lib/compensi-core";
import { collabMonth, applyCollabEdit, endCollab, isCollabMonth } from "@/lib/collab-core";
import { activeIn } from "@/lib/split-core";
import { parseDealText, describeTiers } from "@/lib/creator-deals-core";
import { confirmDialog, alertDialog } from "@/components/AppDialogs";
import { entryIsAbout } from "@/lib/acct-changes-core";
import { LIST_KINDS, SEP, lineValues, outOfList, usage, sameName } from "@/lib/acct-lists-core";

const fetcher = async (url) => {
  const r = await fetch(url, { cache: "no-store" });
  const j = await r.json().catch(() => null);
  if (!r.ok) { const e = new Error(j?.error || `HTTP ${r.status}`); e.status = r.status; throw e; }
  return j;
};
const send = async (url, method, body) => {
  const r = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
  const j = await r.json().catch(() => null);
  if (!r.ok) { const e = new Error(j?.error || `HTTP ${r.status}`); e.status = r.status; throw e; }
  return j;
};

const eur = (n) => n === null || n === undefined ? "—" : new Intl.NumberFormat("it-IT", { style: "currency", currency: "EUR", maximumFractionDigits: 2 }).format(n);
const usd = (n) => n === null || n === undefined ? "—" : new Intl.NumberFormat("it-IT", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(n);
const pct = (f) => `${(Math.round(f * 10000) / 100).toLocaleString("it-IT")}%`;
const thisMonth = () => new Date().toISOString().slice(0, 7);

const input = { background: CP.bg, border: `1px solid ${CP.border}`, borderRadius: 8, padding: "8px 10px", color: CP.textPrimary, fontSize: 14, fontFamily: FONTS.body, width: "100%", boxSizing: "border-box" };
const btn = (primary) => ({ display: "inline-flex", alignItems: "center", gap: 6, padding: "8px 14px", borderRadius: 8, fontSize: 13, cursor: "pointer", fontFamily: FONTS.body, border: `1px solid ${primary ? CP.accent : CP.border}`, background: primary ? CP.accent : CP.surface, color: primary ? CP.accentInk : CP.textPrimary });
const lbl = { fontSize: 12, color: CP.textMuted, marginBottom: 4, display: "block" };

function Field({ label, children, style }) {
  return <label style={{ display: "block", ...style }}><span style={lbl}>{label}</span>{children}</label>;
}

function AppliedTag({ calc }) {
  const t = { fisso: "fisso", minimo: "minimo garantito", variabile: "% sulle revenue", nessuno: "da configurare" }[calc.applied];
  return <span style={{ fontSize: 12, color: calc.applied === "variabile" ? CP.accentSoftText : CP.textMuted }}>{t}</span>;
}

// ── Scelta da un elenco deciso prima (02/12/2026): tutte le voci sempre visibili, un clic ──
function ChipPicker({ options, value, onChange, multi = false, manageHint }) {
  const vals = multi ? String(value || "").split(SEP).map((x) => x.trim()).filter(Boolean) : value ? [value] : [];
  const extra = vals.filter((v) => !options.some((o) => sameName(o, v)));
  const on = (o) => vals.some((v) => sameName(v, o));
  const toggle = (o) => {
    if (!multi) return onChange(on(o) ? "" : o);
    onChange((on(o) ? vals.filter((v) => !sameName(v, o)) : [...vals, o]).join(SEP));
  };
  return (
    <div>
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
        {options.map((o) => <FilterChip key={o} label={o} active={on(o)} onClick={() => toggle(o)} />)}
        {extra.map((v) => <FilterChip key={`x-${v}`} label={`${v} · fuori elenco`} active onClick={() => toggle(v)} />)}
      </div>
      {manageHint && <div style={{ fontSize: 11.5, color: CP.textMuted, marginTop: 4 }}>{manageHint}</div>}
    </div>
  );
}

// ── Collaborazione (02/12/2026): l'accordo vale da un mese in poi finché non finisce ──
const newDealId = () => `s_${Math.random().toString(16).slice(2, 14)}`;
const numOrNull = (v) => (v === "" || v === null || v === undefined ? null : Number(String(v).replace(",", ".")));
function CollabEditor({ line, isNew, month, teams, lists, owner, override, onSaveDeal, onEnd, onSaveOverride, onClose }) {
  const [d, setD] = useState(() => ({ alloc: "uguale", minCur: "EUR", teamIds: [], person: "", mansione: "", squadra: "", role: "", ...(line?.deal || {}), ...(isNew ? { squadra: line?.team || "" } : {}) }));
  const [o, setO] = useState(() => ({ paid: false, extras: [], note: "", ...(override || {}) }));
  const set = (k, v) => setD((x) => ({ ...x, [k]: v }));
  const parsed = useMemo(() => (d.pctText?.trim() ? parseDealText(d.pctText) : { tiers: [], warnings: [] }), [d.pctText]);
  const ro = !owner;
  const dis = ro ? { disabled: true } : {};
  const save = () => {
    const deal = { ...d, fixedEur: numOrNull(d.fixedEur), min: numOrNull(d.min), capUsd: numOrNull(d.capUsd), tiers: parsed.tiers };
    onSaveDeal(deal, o);
  };
  return (
    <div style={{ display: "grid", gap: 12 }}>
      {ro && <Notice>Gli accordi li cambia il titolare. Qui puoi segnare pagato, extra e nota di {monthLabel(month)}.</Notice>}
      {!isNew && line?.calc && (
        <div style={{ ...card, padding: "10px 12px", fontSize: 13, color: CP.textSecondary }}>
          <b style={{ fontWeight: 500, color: CP.textPrimary }}>{monthLabel(month)}: {eur(line.calc.baseEur)}</b> · {line.calc.detail.how}
          <div style={{ fontSize: 12, color: CP.textMuted, marginTop: 2 }}>Collaborazione attiva {d.from ? `da ${monthLabel(d.from)}` : "da sempre"}{d.to ? ` fino a ${monthLabel(d.to)}` : ", finché non la chiudi"}.</div>
        </div>
      )}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 10 }}>
        <Field label="Persona"><input style={input} value={d.person || ""} onChange={(e) => set("person", e.target.value)} {...dis} /></Field>
        <Field label="Dettaglio dell'accordo (facoltativo)"><input style={input} placeholder="es. fase 1, Formazione Erika" value={d.role || ""} onChange={(e) => set("role", e.target.value)} {...dis} /></Field>
      </div>
      <Field label="Mansione"><ChipPicker options={lists?.roles || []} value={d.mansione} onChange={(v) => !ro && set("mansione", v)} /></Field>
      <Field label="Squadra"><ChipPicker options={lists?.squads || []} value={d.squadra} onChange={(v) => !ro && set("squadra", v)} manageHint="Manca una squadra o una mansione? Si aggiunge in «Squadre e mansioni»." /></Field>
      <div>
        <span style={lbl}>Su chi lavora (la percentuale si calcola sul venduto di questi team)</span>
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          {teams.map((t) => { const on = (d.teamIds || []).includes(t.id); return <FilterChip key={t.id} label={t.name} active={on} onClick={() => !ro && set("teamIds", on ? d.teamIds.filter((i) => i !== t.id) : [...(d.teamIds || []), t.id])} />; })}
        </div>
        {(d.teamIds || []).length > 1 && (
          <div style={{ display: "flex", gap: 6, marginTop: 8, alignItems: "center", flexWrap: "wrap" }}>
            <span style={{ fontSize: 12, color: CP.textMuted }}>Il costo si divide</span>
            <FilterChip label="in parti uguali" active={d.alloc !== "revenue"} onClick={() => !ro && set("alloc", "uguale")} />
            <FilterChip label="in proporzione al venduto" active={d.alloc === "revenue"} onClick={() => !ro && set("alloc", "revenue")} />
          </div>
        )}
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))", gap: 10 }}>
        <Field label="Fisso al mese (€)"><input style={input} inputMode="decimal" value={d.fixedEur ?? ""} onChange={(e) => set("fixedEur", e.target.value)} {...dis} /></Field>
        <Field label="Minimo garantito">
          <div style={{ display: "flex", gap: 6 }}>
            <input style={input} inputMode="decimal" value={d.min ?? ""} onChange={(e) => set("min", e.target.value)} {...dis} />
            <select style={{ ...input, width: 70 }} value={d.minCur} onChange={(e) => set("minCur", e.target.value)} {...dis}><option value="EUR">€</option><option value="USD">$</option></select>
          </div>
        </Field>
        <Field label="Tetto venduto ($, facoltativo)"><input style={input} inputMode="decimal" value={d.capUsd ?? ""} onChange={(e) => set("capUsd", e.target.value)} {...dis} /></Field>
      </div>
      <Field label="Percentuale sul venduto (es. «15% flat», «2% > 80k; 2,5% > 100k»)"><input style={input} value={d.pctText || ""} onChange={(e) => set("pctText", e.target.value)} {...dis} /></Field>
      <div style={{ fontSize: 12, color: CP.textMuted }}>
        {parsed.tiers.length ? `Letto: ${describeTiers(parsed.tiers)}. ` : ""}Con un minimo vale il più alto tra minimo e percentuale; il fisso si somma sempre.
        {!isNew && " Se cambi fisso, minimo, percentuale o team, il nuovo accordo vale da questo mese in poi: i mesi prima restano com'erano."}
      </div>
      {parsed.warnings.map((w) => <Notice key={w} danger>{w}</Notice>)}
      <div style={{ borderTop: `1px solid ${CP.border}`, paddingTop: 12, display: "grid", gap: 10 }}>
        <div style={{ fontSize: 14, fontWeight: 500, color: CP.textPrimary }}>Solo {monthLabel(month)}</div>
        <div style={{ display: "grid", gap: 6 }}>
          {(o.extras || []).map((x, i) => (
            <div key={i} style={{ display: "flex", gap: 6 }}>
              <input style={input} placeholder="Extra (bonus, rimborso…)" value={x.label} onChange={(e) => setO((y) => ({ ...y, extras: y.extras.map((z, j) => (j === i ? { ...z, label: e.target.value } : z)) }))} />
              <input style={{ ...input, width: 120 }} inputMode="decimal" placeholder="€" value={x.eur ?? ""} onChange={(e) => setO((y) => ({ ...y, extras: y.extras.map((z, j) => (j === i ? { ...z, eur: e.target.value } : z)) }))} />
              <button style={btn()} onClick={() => setO((y) => ({ ...y, extras: y.extras.filter((_, j) => j !== i) }))} aria-label="Togli extra"><Trash2 size={14} /></button>
            </div>
          ))}
          <div><button style={btn()} onClick={() => setO((y) => ({ ...y, extras: [...(y.extras || []), { label: "", eur: "" }] }))}><Plus size={14} />Extra del mese</button></div>
        </div>
        <Field label="Nota del mese"><textarea style={{ ...input, minHeight: 44 }} value={o.note || ""} onChange={(e) => setO((y) => ({ ...y, note: e.target.value }))} /></Field>
        <label style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 14, color: CP.textPrimary }}><input type="checkbox" checked={Boolean(o.paid)} onChange={(e) => setO((y) => ({ ...y, paid: e.target.checked }))} />Pagato</label>
      </div>
      <div style={{ display: "flex", gap: 8, justifyContent: "space-between", flexWrap: "wrap" }}>
        {!isNew && owner ? (
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            <button style={{ ...btn(), color: CP.accentRed }} onClick={() => onEnd(month)}>Finisce con {monthLabel(month)}</button>
            <button style={{ ...btn(), color: CP.accentRed }} onClick={() => onEnd(prevMonthId(month))}>Già finita a {monthLabel(prevMonthId(month))}</button>
          </div>
        ) : <span />}
        <div style={{ display: "flex", gap: 8 }}>
          <button style={btn()} onClick={onClose}>Annulla</button>
          <button style={btn(true)} disabled={!String(d.person || "").trim()} onClick={ro ? () => onSaveOverride(o) : save}>Fatto</button>
        </div>
      </div>
    </div>
  );
}

// ── Modifica di una riga ─────────────────────────────────────────────────────
function LineEditor({ line, revenues, lists, onSave, onDelete, onClose }) {
  const [l, setL] = useState(() => JSON.parse(JSON.stringify(line)));
  const set = (k, v) => setL((x) => ({ ...x, [k]: v }));
  const rule = l.rule || { minEur: 0, tiers: [{ fromUsd: 0, pct: 0 }], projects: [] };
  const setRule = (k, v) => setL((x) => ({ ...x, rule: { ...rule, [k]: v } }));
  const projNames = revenues.map((r) => r.name);
  return (
    <div style={{ display: "grid", gap: 12 }}>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 10 }}>
        <Field label="Persona"><input style={input} value={l.person} onChange={(e) => set("person", e.target.value)} /></Field>
      </div>
      <Field label="Mansione"><ChipPicker options={lists?.roles || []} value={l.mansione} onChange={(v) => set("mansione", v)} /></Field>
      <Field label="Squadra"><ChipPicker options={lists?.squads || []} value={l.team} onChange={(v) => set("team", v)} /></Field>
      <Field label="Su chi lavora (anche più di una)"><ChipPicker multi options={lists?.projects || []} value={l.projects} onChange={(v) => set("projects", v)}
        manageHint="Manca una voce? Si aggiunge in «Squadre e mansioni», così resta uguale per tutti." /></Field>
      <div style={{ display: "flex", gap: 8 }}>
        <FilterChip label="Fisso" active={l.method === "fisso"} onClick={() => set("method", "fisso")} />
        <FilterChip label="Gamification" active={l.method === "gamification"} onClick={() => setL((x) => ({ ...x, method: "gamification", rule }))} />
      </div>
      {l.method === "fisso" ? (
        <Field label="Fisso mensile (€)" style={{ maxWidth: 220 }}><input style={input} inputMode="decimal" value={l.fixedEur ?? ""} onChange={(e) => set("fixedEur", e.target.value)} /></Field>
      ) : (
        <div style={{ ...card, padding: 12, display: "grid", gap: 10 }}>
          <div style={{ fontSize: 13, color: CP.textSecondary, lineHeight: 1.5 }}>
            Prende la cifra più alta tra il minimo garantito e la percentuale sulle revenue dei progetti scelti. La percentuale si calcola sui dollari, poi si converte in euro al tasso del mese.
          </div>
          <Field label="Minimo garantito (€)" style={{ maxWidth: 220 }}><input style={input} inputMode="decimal" value={rule.minEur ?? ""} onChange={(e) => setRule("minEur", e.target.value)} /></Field>
          <div>
            <span style={lbl}>Percentuale (con scaglioni: vale lo scaglione più alto raggiunto, su tutta la revenue)</span>
            {(rule.tiers?.length ? rule.tiers : [{ fromUsd: 0, pct: 0 }]).map((t, i) => (
              <div key={i} style={{ display: "flex", gap: 8, alignItems: "center", marginBottom: 6, flexWrap: "wrap" }}>
                <span style={{ fontSize: 13, color: CP.textMuted }}>sopra $</span>
                <input style={{ ...input, width: 120 }} inputMode="decimal" value={t.fromUsd} onChange={(e) => setRule("tiers", rule.tiers.map((x, j) => (j === i ? { ...x, fromUsd: e.target.value } : x)))} />
                <span style={{ fontSize: 13, color: CP.textMuted }}>→</span>
                <input style={{ ...input, width: 80 }} inputMode="decimal" value={typeof t.pct === "number" ? (t.pct ? Math.round(t.pct * 10000) / 100 : "") : String(t.pct).replace("%", "")} onChange={(e) => setRule("tiers", (rule.tiers?.length ? rule.tiers : [{ fromUsd: 0, pct: 0 }]).map((x, j) => (j === i ? { ...x, pct: e.target.value === "" ? "" : `${e.target.value}%` } : x)))} />
                <span style={{ fontSize: 13, color: CP.textMuted }}>%</span>
                {rule.tiers?.length > 1 && <button style={btn()} onClick={() => setRule("tiers", rule.tiers.filter((_, j) => j !== i))}>Togli</button>}
              </div>
            ))}
            <button style={btn()} onClick={() => setRule("tiers", [...(rule.tiers || []), { fromUsd: 0, pct: 0 }])}><Plus size={14} />Scaglione</button>
          </div>
          <div>
            <span style={lbl}>Revenue di quali progetti (si inseriscono nella scheda «Revenue e cambio»)</span>
            {projNames.length === 0 && <div style={{ fontSize: 13, color: CP.textMuted }}>Nessun progetto ancora: aggiungilo in «Revenue e cambio».</div>}
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              {projNames.map((n) => {
                const on = (rule.projects || []).some((p) => personKey(p) === personKey(n));
                return <FilterChip key={n} label={n} active={on} onClick={() => setRule("projects", on ? rule.projects.filter((p) => personKey(p) !== personKey(n)) : [...(rule.projects || []), n])} />;
              })}
            </div>
          </div>
          {l.ruleDraft && (
            <Notice>
              Regola trovata nel foglio: minimo {eur(l.ruleDraft.minEur)}{normalizeTiers(l.ruleDraft.tiers).map((t) => `, sopra ${usd(t.fromUsd)} ${pct(t.pct)}`).join("")} ({l.ruleDraft.source}). Da confermare: progetti e cifre possono essere cambiati da allora.
            </Notice>
          )}
        </div>
      )}
      <div>
        <span style={lbl}>Extra del mese (bonus, rimborsi; negativo per una trattenuta)</span>
        {(l.extras || []).map((x, i) => (
          <div key={i} style={{ display: "flex", gap: 8, marginBottom: 6 }}>
            <input style={{ ...input, flex: 2 }} placeholder="Motivo" value={x.label} onChange={(e) => set("extras", l.extras.map((y, j) => (j === i ? { ...y, label: e.target.value } : y)))} />
            <input style={{ ...input, flex: 1 }} inputMode="decimal" placeholder="€" value={x.eur} onChange={(e) => set("extras", l.extras.map((y, j) => (j === i ? { ...y, eur: e.target.value } : y)))} />
            <button style={btn()} onClick={() => set("extras", l.extras.filter((_, j) => j !== i))} aria-label="Togli"><Trash2 size={14} /></button>
          </div>
        ))}
        <button style={btn()} onClick={() => set("extras", [...(l.extras || []), { label: "", eur: "" }])}><Plus size={14} />Extra</button>
      </div>
      <Field label="Nota"><textarea style={{ ...input, minHeight: 60 }} value={l.note || ""} onChange={(e) => set("note", e.target.value)} /></Field>
      <label style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 13, color: CP.textSecondary }}>
        <input type="checkbox" checked={Boolean(l.keepNote)} onChange={(e) => set("keepNote", e.target.checked)} /> Tieni la nota anche nei mesi successivi
      </label>
      <div style={{ display: "flex", gap: 8, justifyContent: "space-between", flexWrap: "wrap" }}>
        {onDelete ? <button style={{ ...btn(), color: CP.accentRed }} onClick={onDelete}><Trash2 size={14} />Elimina riga</button> : <span />}
        <div style={{ display: "flex", gap: 8 }}>
          <button style={btn()} onClick={onClose}>Annulla</button>
          <button style={btn(true)} onClick={() => onSave(l)} disabled={!l.person?.trim()}>Fatto</button>
        </div>
      </div>
    </div>
  );
}

// ── Dati di pagamento (IBAN in chiaro: si apre una persona alla volta) ────────
function PayeeEditor({ person, onClose, onSaved }) {
  const { data, error, isLoading } = useSWR(`/api/contabilita/beneficiari?person=${encodeURIComponent(person)}`, fetcher, { revalidateOnFocus: false });
  const [p, setP] = useState(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(null);
  useEffect(() => { if (data) setP(data.payee || { address: "", zip: "", city: "", invoice: false, accounts: [{ label: "Conto", iban: "", bic: "" }], note: "" }); }, [data]);
  if (isLoading || !p) return <div style={{ color: CP.textMuted, fontSize: 13 }}>{error ? error.message : "Carico…"}</div>;
  const set = (k, v) => setP((x) => ({ ...x, [k]: v }));
  const save = async () => {
    setBusy(true); setErr(null);
    try { await send("/api/contabilita/beneficiari", "PUT", { person, payee: p }); onSaved?.(); onClose(); } catch (e) { setErr(e.message); } finally { setBusy(false); }
  };
  return (
    <div style={{ display: "grid", gap: 10 }}>
      <div style={{ fontSize: 12, color: CP.textMuted }}>Visto adesso: l'apertura è registrata nel registro della contabilità.</div>
      <div style={{ display: "grid", gridTemplateColumns: "2fr 1fr 1fr", gap: 8 }}>
        <Field label="Indirizzo"><input style={input} value={p.address || ""} onChange={(e) => set("address", e.target.value)} /></Field>
        <Field label="CAP"><input style={input} value={p.zip || ""} onChange={(e) => set("zip", e.target.value)} /></Field>
        <Field label="Città"><input style={input} value={p.city || ""} onChange={(e) => set("city", e.target.value)} /></Field>
      </div>
      <label style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 13, color: CP.textSecondary }}>
        <input type="checkbox" checked={Boolean(p.invoice)} onChange={(e) => set("invoice", e.target.checked)} /> Emette fattura
      </label>
      <span style={lbl}>Conti (più di uno se il pagamento è diviso, es. 60% personale / 40% tasse)</span>
      {(p.accounts || []).map((a, i) => (
        <div key={i} style={{ display: "grid", gridTemplateColumns: "1fr 2fr 1fr 70px auto", gap: 6 }}>
          <input style={input} placeholder="Etichetta" value={a.label} onChange={(e) => set("accounts", p.accounts.map((y, j) => (j === i ? { ...y, label: e.target.value } : y)))} />
          <input style={input} placeholder="IBAN" value={a.iban} onChange={(e) => set("accounts", p.accounts.map((y, j) => (j === i ? { ...y, iban: e.target.value } : y)))} />
          <input style={input} placeholder="BIC" value={a.bic} onChange={(e) => set("accounts", p.accounts.map((y, j) => (j === i ? { ...y, bic: e.target.value } : y)))} />
          <input style={input} placeholder="Quota" value={a.share || ""} onChange={(e) => set("accounts", p.accounts.map((y, j) => (j === i ? { ...y, share: e.target.value } : y)))} />
          <button style={btn()} onClick={() => set("accounts", p.accounts.filter((_, j) => j !== i))} aria-label="Togli"><Trash2 size={14} /></button>
        </div>
      ))}
      <div><button style={btn()} onClick={() => set("accounts", [...(p.accounts || []), { label: "", iban: "", bic: "" }])}><Plus size={14} />Conto</button></div>
      <Field label="Nota"><textarea style={{ ...input, minHeight: 50 }} value={p.note || ""} onChange={(e) => set("note", e.target.value)} /></Field>
      {err && <Notice danger>{err}</Notice>}
      <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
        <button style={btn()} onClick={onClose}>Chiudi</button>
        <button style={btn(true)} onClick={save} disabled={busy}>{busy ? <Loader2 size={14} className="spin" /> : null}Salva dati</button>
      </div>
    </div>
  );
}

// ── Accessi (solo titolare) ──────────────────────────────────────────────────
function AccessPanel() {
  const { data, error, mutate } = useSWR("/api/contabilita/accesso", fetcher, { revalidateOnFocus: false });
  const [email, setEmail] = useState("");
  const [err, setErr] = useState(null);
  if (error) return <Notice danger>{error.message}</Notice>;
  if (!data) return <div style={{ color: CP.textMuted }}>Carico…</div>;
  const grant = async () => { setErr(null); try { await send("/api/contabilita/accesso", "POST", { email }); setEmail(""); mutate(); } catch (e) { setErr(e.message); } };
  const revoke = async (id) => { if (!(await confirmDialog({ title: "Togliere l'accesso alla contabilità?", ok: "Togli", danger: true }))) return; await send(`/api/contabilita/accesso?userId=${encodeURIComponent(id)}`, "DELETE"); mutate(); };
  return (
    <div style={{ display: "grid", gap: 14 }}>
      <Notice>
        L'accesso alla contabilità è separato dai ruoli dell'app: gli admin NON la vedono. Lo dai e lo togli solo tu (titolare). Titolari: {data.owners.length}, impostati nelle variabili di Vercel.
      </Notice>
      <section style={{ ...card, padding: 16 }}>
        <SectionTitle aside={`${data.members.length} oltre ai titolari`}>Chi ha l'accesso</SectionTitle>
        {data.members.length === 0 && <div style={{ fontSize: 13, color: CP.textMuted }}>Solo tu.</div>}
        {data.members.map((m) => (
          <div key={m.userId} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "8px 0", borderTop: `1px solid ${CP.borderSoft}` }}>
            <span style={{ fontSize: 14, color: CP.textPrimary }}>{m.name || m.userId} <span style={{ color: CP.textMuted, fontSize: 12 }}>dal {new Date(m.grantedAt).toLocaleDateString("it-IT")}</span></span>
            <button style={btn()} onClick={() => revoke(m.userId)}>Togli accesso</button>
          </div>
        ))}
        <div style={{ display: "flex", gap: 8, marginTop: 12, flexWrap: "wrap" }}>
          <input style={{ ...input, maxWidth: 320 }} placeholder="email dell'account HOC Pro" value={email} onChange={(e) => setEmail(e.target.value)} />
          <button style={btn(true)} onClick={grant} disabled={!email}>Dai accesso</button>
        </div>
        {err && <div style={{ marginTop: 8 }}><Notice danger>{err}</Notice></div>}
      </section>
      <section style={{ ...card, padding: 16 }}>
        <SectionTitle aside="ultime 150 voci">Registro</SectionTitle>
        <div style={{ maxHeight: 360, overflow: "auto" }}>
          {data.audit.map((a, i) => (
            <div key={i} style={{ fontSize: 13, color: CP.textSecondary, padding: "5px 0", borderTop: `1px solid ${CP.borderSoft}` }}>
              <span style={{ color: CP.textMuted }}>{a.at ? new Date(a.at).toLocaleString("it-IT") : "—"}</span> · {a.what}{a.month ? ` · ${a.month}` : ""}{a.person ? ` · ${a.person}` : ""}{a.name ? ` · ${a.name}` : ""} <span style={{ color: CP.textMuted }}>({a.userId?.slice(-6)})</span>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}

// ── Pagina ───────────────────────────────────────────────────────────────────
export default function ContabilitaPage() {
  const { data: home, error: homeErr, mutate: mutateHome } = useSWR("/api/contabilita", fetcher, { revalidateOnFocus: false, shouldRetryOnError: false });
  const [month, setMonth] = useState(null);
  const months = home?.months || [];
  useEffect(() => { if (!month && months.length) setMonth(months[0]); }, [months, month]);

  const { data: md, error: mErr, mutate: mutateMonth } = useSWR(month ? `/api/contabilita/mese?m=${month}` : null, fetcher, { revalidateOnFocus: false });
  const [draft, setDraft] = useState(null);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveErr, setSaveErr] = useState(null);
  const [tab, setTab] = useState("persone");
  const [editing, setEditing] = useState(null); // { line, isNew }
  const [payeeFor, setPayeeFor] = useState(null);
  const [fxBusy, setFxBusy] = useState(false);
  const [q, setQ] = useState("");
  // ricarica dal server (es. dopo aver salvato un IBAN): non buttare le modifiche non salvate dello stesso mese
  useEffect(() => {
    if (!md?.doc) return;
    if (dirty && draft?.month === md.doc.month && draft?.rev === md.doc.rev) return;
    setDraft(md.doc); setDirty(false); setSaveErr(null);
  }, [md]); // eslint-disable-line react-hooks/exhaustive-deps

  const collab = md?.mode === "collaborazioni";
  // dal 2026-11 il mese = collaborazioni attive (accordi) + pagato/extra/nota del mese; prima = righe salvate
  const calc = useMemo(() => (draft ? (collab ? collabMonth(md.config, md.splitMonth, draft.overrides || {}, draft.month || month) : computeMonth(draft)) : null), [draft, collab, md, month]);
  const teams = useMemo(() => (calc ? calc.byTeam.map((t) => t.team) : []), [calc]);
  const { data: crm } = useSWR(tab === "crm" && home ? "/api/contabilita/crm" : null, fetcher, { revalidateOnFocus: false });
  const { data: log, mutate: mutateLog } = useSWR(home ? "/api/contabilita/modifiche" : null, fetcher, { revalidateOnFocus: false });
  const { data: listsData, mutate: mutateLists } = useSWR(home ? "/api/contabilita/elenchi" : null, fetcher, { revalidateOnFocus: false });
  const lists = listsData?.lists || null;
  const [historyFor, setHistoryFor] = useState(null); // nome persona
  const historyOf = (name) => (log?.entries || []).filter((e) => entryIsAbout(e, personKey(name)));

  useEffect(() => {
    if (!dirty) return;
    const h = (e) => { e.preventDefault(); e.returnValue = ""; };
    window.addEventListener("beforeunload", h);
    return () => window.removeEventListener("beforeunload", h);
  }, [dirty]);

  if (homeErr) {
    return (
      <div style={{ padding: "24px 16px", maxWidth: 1200, margin: "0 auto" }}>
        <PageHead title="Contabilità" />
        <div style={{ ...card, padding: 24, display: "flex", gap: 12, alignItems: "center", color: CP.textSecondary }}>
          <Lock size={18} /> {homeErr.status === 403 || homeErr.status === 401 ? "Non hai accesso alla contabilità." : homeErr.message}
        </div>
      </div>
    );
  }
  if (!home) return <div style={{ padding: 24, color: CP.textMuted }}>Carico…</div>;

  const update = (fn) => { setDraft((d) => fn(d)); setDirty(true); };
  const save = async () => {
    setSaving(true); setSaveErr(null);
    try {
      const r = await send(`/api/contabilita/mese?m=${month}`, "PUT", { doc: draft, rev: draft.rev ?? null });
      setDraft(r.doc); setDirty(false); mutateMonth({ ...md, doc: r.doc }, { revalidate: false }); mutateLog();
    } catch (e) { setSaveErr(e.message); } finally { setSaving(false); }
  };
  const newMonth = async () => {
    if (dirty && !(await confirmDialog("Ci sono modifiche non salvate in questo mese. Continuare?"))) return;
    const latest = months[0];
    const target = latest ? nextMonthId(latest) : thisMonth();
    if (isCollabMonth(target)) {
      // il mese nasce dalle collaborazioni attive: si crea il mese nel Conto dello split (venduto e cambio si prendono lì)
      if (!(await confirmDialog(`Aprire ${monthLabel(target)}? Ci saranno tutte le collaborazioni attive; venduto e cambio si prendono nel Conto dello split.`))) return;
      try { await send(`/api/contabilita/split/mese?m=${target}`, "POST", {}); await mutateHome(); setMonth(target); } catch (e) { alertDialog(e.message); }
      return;
    }
    if (!(await confirmDialog(`Creare ${monthLabel(target)}${latest ? ` copiando ${monthLabel(latest)} (righe e regole; pagato, extra, revenue e cambio da rifare)` : ""}?`))) return;
    try { await send(`/api/contabilita/mese?m=${target}`, "POST", { from: latest || null }); await mutateHome(); setMonth(target); } catch (e) { alertDialog(e.message); }
  };
  const fetchFx = async () => {
    setFxBusy(true);
    try { const r = await fetcher(`/api/contabilita/tasso?m=${month}`); update((d) => ({ ...d, fx: { rate: r.rate, source: r.source } })); } catch (e) { alertDialog(e.message); } finally { setFxBusy(false); }
  };
  const setPaidPerson = (key, paid) => update((d) => (collab
    ? { ...d, overrides: Object.fromEntries([...Object.entries(d.overrides || {}), ...calc.lines.filter((l) => personKey(l.person) === key).map((l) => [l.dealId, { ...(d.overrides?.[l.dealId] || {}), paid }])]) }
    : { ...d, lines: d.lines.map((l) => (personKey(l.person) === key ? { ...l, paid } : l)) }));
  // collaborazioni: l'accordo si salva subito negli accordi (registro), il resto del mese nella bozza
  const saveCollab = async (deal, ov, line) => {
    const cfg = md.config;
    const isNewDeal = !line?.deal;
    const people = applyCollabEdit(cfg.people, isNewDeal ? { ...deal, id: null } : deal, month, newDealId);
    const changed = JSON.stringify(people) !== JSON.stringify(cfg.people);
    if (changed) {
      const split = people.length > cfg.people.length && !isNewDeal;
      if (split && !(await confirmDialog({ title: "Nuovo accordo da " + monthLabel(month), message: `Fino a ${monthLabel(prevMonthId(month))} resta l'accordo di prima; da ${monthLabel(month)} vale il nuovo. Tutto nel registro modifiche.`, ok: "Va bene" }))) return;
      try { await send("/api/contabilita/split", "PUT", { config: { teams: cfg.teams, people }, rev: cfg.rev ?? null }); } catch (e) { alertDialog(e.message); return; }
    }
    const id = isNewDeal ? people.at(-1).id : (people.find((x) => x.person === deal.person && x.from === month && x.id !== deal.id)?.id || deal.id);
    update((d) => ({ ...d, overrides: { ...(d.overrides || {}), [id]: { paid: Boolean(ov.paid), extras: ov.extras || [], note: ov.note || "" } } }));
    setEditing(null);
    if (changed) { await mutateMonth(); mutateLog(); }
  };
  const endCollabAt = async (line, lastMonth) => {
    if (!(await confirmDialog({ title: `Chiudere la collaborazione di ${line.person}?`, message: `Conta fino a ${monthLabel(lastMonth)}; da ${monthLabel(nextMonthId(lastMonth))} non compare più. Resta nello storico e nel registro.`, ok: "Chiudi", danger: true }))) return;
    try { await send("/api/contabilita/split", "PUT", { config: { teams: md.config.teams, people: endCollab(md.config.people, line.dealId, lastMonth) }, rev: md.config.rev ?? null }); } catch (e) { alertDialog(e.message); return; }
    setEditing(null); await mutateMonth(); mutateLog();
  };
  const saveOverrideOnly = (line, ov) => { update((d) => ({ ...d, overrides: { ...(d.overrides || {}), [line.dealId]: { paid: Boolean(ov.paid), extras: ov.extras || [], note: ov.note || "" } } })); setEditing(null); };
  const saveLine = (l, isNew) => { update((d) => ({ ...d, lines: isNew ? [...d.lines, { ...l, id: l.id || `l_${Math.random().toString(16).slice(2, 14)}` }] : d.lines.map((x) => (x.id === l.id ? l : x)) })); setEditing(null); };
  const delLine = async (id) => { if (!(await confirmDialog({ title: "Eliminare questa riga?", ok: "Elimina", danger: true }))) return; update((d) => ({ ...d, lines: d.lines.filter((x) => x.id !== id) })); setEditing(null); };
  const rename = async (from, to) => {
    if (dirty) { alertDialog("Prima salva le modifiche di questo mese."); return; }
    if (!(await confirmDialog({ title: `«${from}» diventa «${to}»?`, message: "Il nome cambia nei compensi di tutti i mesi, nei dati di pagamento (l'IBAN resta suo) e negli accordi dello split. Ogni cambio finisce nel registro modifiche.", ok: "Cambia il nome" }))) return;
    try { await send("/api/contabilita/rinomina", "POST", { from, to }); await mutateMonth(); mutateLog(); } catch (e) { alertDialog(e.message); }
  };
  const blankLine = (team = "") => ({ id: null, team, mansione: "", person: "", projects: "", method: "fisso", fixedEur: "", rule: null, extras: [], note: "", paid: false });

  const ql = q.trim().toLowerCase();
  const match = (s) => !ql || String(s || "").toLowerCase().includes(ql);

  const tabs = [["persone", "Da pagare"], ["squadre", "Per squadra"], ["revenue", "Revenue e cambio"], ["crm", "Incrocio CRM"], ["elenchi", "Squadre e mansioni"], ["registro", `Registro modifiche${log?.total ? ` · ${log.total}` : ""}`], ...(home.owner ? [["accessi", "Accessi"]] : [])];

  return (
    <div style={{ padding: "24px 16px 80px", maxWidth: 1600, margin: "0 auto" }}>
      <PageHead
        crumbs={[{ label: "People" }, { label: "Contabilità" }]}
        title="Compensi team"
        riservato="Riservato: tu e chi autorizzi in «Accessi»"
        subtitle="Quanto si paga a chi, mese per mese: fissi e gamification, una voce per persona. Operatori esclusi. Visibile solo a chi ha l'accesso contabilità."
        actions={<>
          {dirty && <button style={btn(true)} onClick={save} disabled={saving}>{saving ? <Loader2 size={14} /> : <Check size={14} />}Salva modifiche</button>}
          <button style={btn()} onClick={newMonth}><Plus size={14} />Nuovo mese</button>
          <a href="/contabilita/quadro" style={{ ...btn(), textDecoration: "none" }}>Conti dell&apos;impresa</a>
          <a href="/contabilita/split" style={{ ...btn(), textDecoration: "none" }}>Conto dello split</a>
        </>}
      />

      {months.length === 0 && <Notice>Nessun mese ancora. Crea il primo con «Nuovo mese».</Notice>}
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 14 }}>
        {months.map((m) => <FilterChip key={m} label={monthLabel(m)} active={m === month} onClick={async () => { if (dirty && !(await confirmDialog("Modifiche non salvate: cambiare mese le perde. Continuare?"))) return; setMonth(m); }} />)}
      </div>
      {saveErr && <Notice danger>{saveErr}</Notice>}
      {mErr && <Notice danger>{mErr.message}</Notice>}

      {draft && calc && (<>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))", gap: 10, marginBottom: 14 }}>
          <div style={{ ...card, padding: 14 }}><Metric label={`Totale ${monthLabel(month)}`} value={eur(calc.totals.totalEur)} /></div>
          <div style={{ ...card, padding: 14 }}><Metric label="Da pagare" value={eur(calc.totals.toPayEur)} /></div>
          <div style={{ ...card, padding: 14 }}><Metric label="Già pagato" value={eur(calc.totals.paidEur)} /></div>
          <div style={{ ...card, padding: 14 }}><Metric label="Persone" value={calc.totals.people} note={`${calc.totals.lines} righe`} /></div>
          <div style={{ ...card, padding: 14 }}>{collab
            ? <Metric label="Cambio $→€" value={calc.fx ? calc.fx.toLocaleString("it-IT", { maximumFractionDigits: 4 }) : "manca"} note={md.splitMonth?.fx?.source || "dal Conto dello split"} attn={!calc.fx} />
            : <Metric label="Cambio $→€" value={draft.fx?.rate ? Number(String(draft.fx.rate).replace(",", ".")).toLocaleString("it-IT", { maximumFractionDigits: 4 }) : "manca"} note={draft.fx?.source || ""} attn={!draft.fx?.rate && draft.lines.some((l) => l.method === "gamification")} />}</div>
        </div>
        {calc.totals.problems > 0 && <Notice danger>{calc.totals.problems} righe in gamification non si possono calcolare per intero (manca il cambio o la revenue di un progetto): per ora vale il minimo garantito. Vedi «Revenue e cambio».</Notice>}
        {collab && <Notice>Da novembre il mese si costruisce da solo: ci sono tutte le collaborazioni attive, con l&apos;importo dell&apos;accordo. Una persona resta ogni mese finché non chiudi la collaborazione; se cambia l&apos;accordo, il nuovo vale da quel mese in poi. Qui segni solo pagato, extra e note del mese. Venduto e cambio arrivano dal <a href="/contabilita/split" style={{ color: CP.accentSoftText }}>Conto dello split</a>.{!md.splitMonth && " Questo mese non c'è ancora nel Conto dello split: valgono fissi e minimi."}</Notice>}
        {!collab && md?.convertible && <Notice>{monthLabel(month)} è ancora una copia del mese prima. {home.owner ? <button style={{ ...btn(true), padding: "4px 10px", fontSize: 12, marginLeft: 6 }} onClick={async () => { if (dirty) { alertDialog("Prima salva le modifiche."); return; } if (!(await confirmDialog({ title: `Passare ${monthLabel(month)} all'elenco delle collaborazioni?`, message: "Le righe copiate lasciano il posto alle collaborazioni attive negli accordi. Le righe di prima restano salvate nel mese.", ok: "Passa" }))) return; try { await send(`/api/contabilita/mese?m=${month}`, "POST", { action: "collaborazioni" }); await mutateMonth(); mutateLog(); } catch (e) { alertDialog(e.message); } }}>Passa all&apos;elenco delle collaborazioni</button> : "Il titolare può passarlo all'elenco delle collaborazioni."}</Notice>}
        {!collab && draft.importedFrom && <Notice>Importato da {draft.importedFrom}. Le righe sono quelle del foglio così com'erano; le regole di gamification trovate nel foglio «Calcolo» sono allegate alle righe dei sales manager come proposta da confermare.</Notice>}

        <Tabs items={tabs} value={tab} onChange={setTab}
          aside={(tab === "persone" || tab === "squadre" || tab === "registro") ? <input style={{ ...input, maxWidth: 240 }} placeholder="Cerca persona, squadra, mansione" value={q} onChange={(e) => setQ(e.target.value)} /> : null} />

        {tab === "persone" && (
          <DataTable
            minWidth={760}
            defaultSort={{ key: "totalEur", dir: -1 }}
            rows={calc.byPerson.filter((p) => match(p.person) || p.teams.some(match) || p.mansioni.some(match)).map((p) => ({ ...p, id: p.key, pay: md?.payees?.[p.key] }))}
            columns={[
              { key: "person", label: "Persona", render: (r) => <div><div style={{ color: CP.textPrimary }}>{r.person}</div><div style={{ fontSize: 12, color: CP.textMuted }}>{r.mansioni.join(" · ")}</div></div> },
              { key: "teams", label: "Squadre", sort: (r) => r.teams.join(), render: (r) => <span style={{ fontSize: 13, color: CP.textSecondary }}>{r.teams.join(" · ")}</span> },
              { key: "lines", label: "Voci", sort: (r) => r.lines.length, render: (r) => <span style={{ fontSize: 13 }}>{r.lines.map((l) => `${eur(l.calc.totalEur)}`).join(" + ")}</span> },
              { key: "totalEur", label: "Totale", align: "right", render: (r) => <strong style={{ fontWeight: 500 }}>{eur(r.totalEur)}</strong> },
              { key: "pay", label: "Pagamento", sort: (r) => (r.pay?.accounts?.length ? 1 : 0), render: (r) => (
                <button style={{ ...btn(), padding: "4px 8px", fontSize: 12 }} onClick={() => setPayeeFor(r.person)}>
                  {r.pay?.accounts?.length ? r.pay.accounts.map((a) => a.iban || a.label).join(" + ") : "Aggiungi dati"}
                </button>) },
              { key: "paid", label: "Pagato", sort: (r) => (r.paid ? 1 : 0), render: (r) => <input type="checkbox" checked={r.paid} onChange={(e) => setPaidPerson(r.key, e.target.checked)} aria-label={`Pagato ${r.person}`} /> },
              { key: "history", label: "Modifiche", align: "right", sort: (r) => historyOf(r.person).length, render: (r) => { const n = historyOf(r.person).length; return <button style={{ ...btn(), padding: "4px 8px", fontSize: 12, color: n ? CP.textPrimary : CP.textMuted }} onClick={() => setHistoryFor(r.person)}>{n ? `${n} ${n === 1 ? "modifica" : "modifiche"}` : "nessuna"}</button>; } },
            ]}
          />
        )}

        {tab === "squadre" && (
          <div style={{ display: "grid", gap: 14 }}>
            {calc.byTeam.map((t) => {
              const rows = t.lines.filter((l) => match(l.person) || match(t.team) || match(l.mansione));
              if (!rows.length) return null;
              return (
                <section key={t.team} style={{ ...card, padding: 14 }}>
                  <SectionTitle aside={eur(t.totalEur)}>{t.team}</SectionTitle>
                  <DataTable
                    minWidth={760}
                    onRowClick={(l) => setEditing({ line: collab ? l : draft.lines.find((x) => x.id === l.id), isNew: false })}
                    rows={rows}
                    columns={[
                      { key: "mansione", label: "Mansione" },
                      { key: "person", label: "Persona" },
                      { key: "projects", label: "Su chi", render: (l) => <span style={{ fontSize: 13, color: CP.textSecondary }}>{l.projects}</span> },
                      { key: "method", label: "Come", render: (l) => <AppliedTag calc={l.calc} /> },
                      { key: "base", label: "Base", sort: (l) => l.calc.baseEur, render: (l) => eur(l.calc.baseEur) },
                      { key: "extra", label: "Extra", sort: (l) => l.calc.extrasEur, render: (l) => (l.calc.extrasEur ? eur(l.calc.extrasEur) : "") },
                      { key: "tot", label: "Totale", sort: (l) => l.calc.totalEur, render: (l) => <strong style={{ fontWeight: 500 }}>{eur(l.calc.totalEur)}</strong> },
                      { key: "note", label: "", render: (l) => (l.ruleDraft && l.method === "fisso" ? <span style={{ fontSize: 12, color: CP.accentSoftText }}>regola da confermare</span> : l.note ? <span style={{ fontSize: 12, color: CP.textMuted }}>{l.note}</span> : null) },
                    ]}
                  />
                  <button style={{ ...btn(), marginTop: 8 }} onClick={() => setEditing({ line: blankLine(t.team), isNew: true })}><Plus size={14} />{collab ? `Collaborazione in ${t.team}` : `Riga in ${t.team}`}</button>
                </section>
              );
            })}
            <div><button style={btn()} onClick={() => setEditing({ line: blankLine(""), isNew: true })}><Plus size={14} />{collab ? "Nuova collaborazione" : "Nuova squadra / riga"}</button></div>
          </div>
        )}

        {tab === "revenue" && collab && (
          <section style={{ ...card, padding: 16 }}>
            <SectionTitle aside={<a href="/contabilita/split" style={{ color: CP.accentSoftText }}>si aggiornano nel Conto dello split</a>}>Venduto e cambio di {monthLabel(month)}</SectionTitle>
            <div style={{ fontSize: 13, color: CP.textSecondary, marginBottom: 8 }}>Cambio: {calc.fx ? `1 $ = ${calc.fx.toLocaleString("it-IT", { maximumFractionDigits: 4 })} €` : "manca"}{md.splitMonth?.fx?.source ? ` · ${md.splitMonth.fx.source}` : ""}</div>
            {(md.config.teams || []).filter((t) => activeIn(t, month)).map((t) => (
              <div key={t.id} style={{ display: "flex", gap: 8, padding: "5px 0", borderTop: `1px solid ${CP.borderSoft}`, fontSize: 14 }}>
                <span style={{ flex: 1, color: CP.textPrimary }}>{t.name}</span>
                <span style={{ color: CP.textSecondary }}>{md.splitMonth?.teams?.[t.id]?.revenueUsd != null ? `${Number(md.splitMonth.teams[t.id].revenueUsd).toLocaleString("it-IT", { maximumFractionDigits: 0 })} $` : "—"}</span>
              </div>
            ))}
          </section>
        )}
        {tab === "revenue" && !collab && (
          <div style={{ display: "grid", gap: 14 }}>
            <section style={{ ...card, padding: 16 }}>
              <SectionTitle aside="vale per tutte le righe in gamification del mese">Cambio dollaro → euro</SectionTitle>
              <div style={{ display: "flex", gap: 8, alignItems: "flex-end", flexWrap: "wrap" }}>
                <Field label="1 $ = … €" style={{ width: 140 }}>
                  <input style={input} inputMode="decimal" value={draft.fx?.rate ?? ""} onChange={(e) => update((d) => ({ ...d, fx: { rate: e.target.value === "" ? null : e.target.value, source: "inserito a mano" } }))} />
                </Field>
                <button style={btn()} onClick={fetchFx} disabled={fxBusy}>{fxBusy ? <Loader2 size={14} /> : null}Usa la media BCE del mese</button>
                <span style={{ fontSize: 12, color: CP.textMuted }}>{draft.fx?.source || ""}</span>
              </div>
            </section>
            <section style={{ ...card, padding: 16 }}>
              <SectionTitle aside="in dollari, totale del mese per progetto">Revenue dei progetti</SectionTitle>
              {(draft.revenues || []).map((r, i) => {
                const users = draft.lines.filter((l) => l.method === "gamification" && (l.rule?.projects || []).some((p) => personKey(p) === personKey(r.name)));
                return (
                  <div key={i} style={{ display: "grid", gridTemplateColumns: "minmax(140px, 2fr) minmax(120px, 1fr) 3fr auto", gap: 8, alignItems: "center", marginBottom: 6 }}>
                    <input style={input} value={r.name} placeholder="Progetto (es. Anastasia ITA)" onChange={(e) => update((d) => ({ ...d, revenues: d.revenues.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)) }))} />
                    <input style={input} inputMode="decimal" value={r.usd ?? ""} placeholder="$" onChange={(e) => update((d) => ({ ...d, revenues: d.revenues.map((x, j) => (j === i ? { ...x, usd: e.target.value } : x)) }))} />
                    <span style={{ fontSize: 12, color: CP.textMuted }}>{users.length ? `usata da ${users.map((u) => u.person).join(", ")}` : "nessuno in gamification la usa"}</span>
                    <button style={btn()} onClick={() => update((d) => ({ ...d, revenues: d.revenues.filter((_, j) => j !== i) }))} aria-label="Togli"><Trash2 size={14} /></button>
                  </div>
                );
              })}
              <button style={btn()} onClick={() => update((d) => ({ ...d, revenues: [...(d.revenues || []), { name: "", usd: null }] }))}><Plus size={14} />Progetto</button>
            </section>
          </div>
        )}

        {tab === "crm" && (
          <CrmCross crm={crm} lines={calc.lines} onRename={rename} />
        )}

        {tab === "elenchi" && <ListsPanel lists={lists} lines={calc.lines} collab={collab} dirty={dirty} onSaved={() => { mutateLists(); mutateLog(); }} onReplaced={async () => { await mutateMonth(); mutateLog(); }} />}
        {tab === "registro" && (
          <div style={{ display: "grid", gap: 12 }}>
            <ChangeCheck check={log?.check} total={log?.total || 0} />
            <section style={{ ...card, padding: "6px 16px 10px" }}>
              <ChangeList entries={log ? log.entries.filter((e) => !ql || [e.person, e.what, e.area, e.byName, ...(e.changes || []).flatMap((c) => [c.label, c.from, c.to])].some(match)) : null}
                empty={ql ? "Nessuna modifica con questa ricerca." : "Il registro parte dal 2 dicembre 2026: le modifiche di prima non sono tracciate campo per campo."} />
            </section>
          </div>
        )}
        {tab === "accessi" && home.owner && <AccessPanel />}
      </>)}

      <Modal open={Boolean(editing)} onClose={() => setEditing(null)} title={collab ? (editing?.isNew ? "Nuova collaborazione" : `Collaborazione · ${editing?.line?.person || ""}`) : editing?.isNew ? "Nuova riga" : "Modifica riga"} maxWidth={760}>
        {editing && collab && <CollabEditor line={editing.isNew ? { team: editing.line.team } : editing.line} isNew={editing.isNew} month={month} owner={home.owner}
          teams={(md.config.teams || []).filter((t) => activeIn(t, month))} lists={lists} override={editing.isNew ? null : draft.overrides?.[editing.line.dealId]}
          onSaveDeal={(deal, ov) => saveCollab(deal, ov, editing.isNew ? null : editing.line)} onEnd={(last) => endCollabAt(editing.line, last)}
          onSaveOverride={(ov) => saveOverrideOnly(editing.line, ov)} onClose={() => setEditing(null)} />}
        {editing && !collab && <LineEditor line={editing.line} revenues={draft?.revenues || []} lists={lists} onClose={() => setEditing(null)} onSave={(l) => saveLine(l, editing.isNew)} onDelete={editing.isNew ? null : () => delLine(editing.line.id)} />}
        {editing && !editing.isNew && editing.line.person && (
          <details style={{ marginTop: 14 }}>
            <summary style={{ cursor: "pointer", fontSize: 13, color: CP.textSecondary }}>Modifiche a {editing.line.person} ({historyOf(editing.line.person).length})</summary>
            <ChangeList entries={log ? historyOf(editing.line.person) : null} showPerson={false} empty="Nessuna modifica registrata dal 2 dicembre 2026." />
          </details>
        )}
      </Modal>
      <Modal open={Boolean(historyFor)} onClose={() => setHistoryFor(null)} title={`Modifiche · ${historyFor || ""}`} maxWidth={760}>
        {historyFor && <ChangeList entries={log ? historyOf(historyFor) : null} showPerson={false} empty="Nessuna modifica registrata per questa persona dal 2 dicembre 2026." />}
      </Modal>
      <Modal open={Boolean(payeeFor)} onClose={() => setPayeeFor(null)} title={`Dati di pagamento · ${payeeFor || ""}`} maxWidth={760}>
        {payeeFor && <PayeeEditor person={payeeFor} onClose={() => setPayeeFor(null)} onSaved={() => mutateMonth()} />}
      </Modal>
    </div>
  );
}

// ── Registro modifiche (02/12/2026, Nicholas: «le modifiche su questi fogli devono essere tracciate
// in un registro per sicurezza, e si devono vedere con comodità sulla persona specifica») ──
const when = (t) => new Date(t).toLocaleString("it-IT", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
const KIND = { aggiunta: "aggiunta", tolta: "tolta", modificata: "modificata", evento: "" };
export function ChangeList({ entries, showPerson = true, empty = "Nessuna modifica registrata." }) {
  if (!entries) return <div style={{ fontSize: 13, color: CP.textMuted }}>Carico il registro…</div>;
  if (!entries.length) return <div style={{ fontSize: 13, color: CP.textMuted }}>{empty}</div>;
  return (
    <div style={{ display: "grid", gap: 0 }}>
      {entries.map((e) => (
        <div key={e.hash} style={{ padding: "10px 0", borderTop: `1px solid ${CP.borderSoft}`, display: "grid", gap: 4 }}>
          <div style={{ fontSize: 12, color: CP.textMuted }}>
            {when(e.at)} · {e.byName || "?"} · {e.area}{e.ref ? ` ${e.ref}` : ""}{KIND[e.kind] ? ` · ${KIND[e.kind]}` : ""}
          </div>
          <div style={{ fontSize: 14, color: CP.textPrimary }}>{showPerson && e.person ? <><b style={{ fontWeight: 500 }}>{e.person}</b> · </> : null}{e.what}</div>
          {e.changes?.length > 0 && (
            <div style={{ display: "grid", gap: 2 }}>
              {e.changes.map((c, i) => (
                <div key={i} style={{ fontSize: 13, color: CP.textSecondary }}>
                  {c.label}: <span style={{ color: CP.textMuted, textDecoration: c.from !== "—" && c.to !== "—" ? "line-through" : "none" }}>{c.from}</span> → <span style={{ color: CP.textPrimary }}>{c.to}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

function ChangeCheck({ check, total }) {
  if (!check) return null;
  return check.ok
    ? <Notice>Registro integro: {total} {total === 1 ? "modifica" : "modifiche"}, nessuna tolta o alterata. Ogni voce è cifrata e legata alla precedente: se qualcuno ne cancella o cambia una, qui compare l&apos;avviso.</Notice>
    : <Notice danger>Attenzione, il registro non torna: {check.problems.join("; ")}.</Notice>;
}

// ── Squadre e mansioni: lo spazio dove si decidono gli elenchi ──
function ListsPanel({ lists, lines, collab, dirty, onSaved, onReplaced }) {
  const [draft, setDraft] = useState(null);
  const [adding, setAdding] = useState({});
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(null);
  useEffect(() => { if (lists) setDraft({ squads: lists.squads, roles: lists.roles, projects: lists.projects }); }, [lists]);
  if (!lists || !draft) return <div style={{ color: CP.textMuted }}>Carico gli elenchi…</div>;
  const changed = lists.seeded || JSON.stringify(draft) !== JSON.stringify({ squads: lists.squads, roles: lists.roles, projects: lists.projects });
  const save = async () => {
    setBusy(true); setErr(null);
    try { await send("/api/contabilita/elenchi", "PUT", { lists: draft, rev: lists.rev ?? 0 }); onSaved(); } catch (e) { setErr(e.message); } finally { setBusy(false); }
  };
  const replace = async (kind, from, to) => {
    if (dirty) { alertDialog("Prima salva le modifiche di questo mese."); return; }
    if (!to) return;
    if (!(await confirmDialog({ title: `«${from}» diventa «${to}»`, message: `Cambia in tutte le righe dei compensi, in tutti i mesi. Ogni riga cambiata finisce nel registro modifiche.`, ok: "Sostituisci" }))) return;
    setBusy(true); setErr(null);
    try { await send("/api/contabilita/elenchi", "POST", { kind, from, to }); await onReplaced(); } catch (e) { setErr(e.message); } finally { setBusy(false); }
  };
  return (
    <div style={{ display: "grid", gap: 12 }}>
      {collab && <Notice>«Su chi lavora» da novembre sono i team del Conto dello split: si aggiungono lì, in «Team e accordi».</Notice>}
      {lists.seeded && <Notice>Questa è una proposta: le mansioni e le creator vengono dal CRM, le squadre da quelle già usate, con i nomi sistemati. Togli o aggiungi quello che vuoi e premi «Salva gli elenchi»: da lì in poi nelle righe si sceglie solo da qui.</Notice>}
      {err && <Notice danger>{err}</Notice>}
      <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
        {changed && <button style={btn(true)} onClick={save} disabled={busy}>{busy ? <Loader2 size={14} /> : <Check size={14} />}Salva gli elenchi</button>}
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 340px), 1fr))", gap: 12, alignItems: "start" }}>
        {Object.entries(LIST_KINDS).filter(([kind]) => !(collab && kind === "projects")).map(([kind, k]) => {
          const items = draft[kind];
          const out = outOfList(lines, { [kind]: items }, kind);
          const add = () => { const v = String(adding[kind] || "").trim(); if (!v || items.some((x) => sameName(x, v))) return; setDraft((d) => ({ ...d, [kind]: [...d[kind], v] })); setAdding((a) => ({ ...a, [kind]: "" })); };
          return (
            <section key={kind} style={{ ...card, padding: 16, display: "grid", gap: 10 }}>
              <div>
                <div style={{ fontSize: 16, fontWeight: 500, color: CP.textPrimary }}>{k.label} <span style={{ fontSize: 13, color: CP.textMuted, fontWeight: 400 }}>{items.length}</span></div>
                <div style={{ fontSize: 12.5, color: CP.textMuted }}>{k.help}</div>
              </div>
              <div style={{ display: "grid" }}>
                {items.map((v) => {
                  const n = usage(lines, kind, v);
                  return (
                    <div key={v} style={{ display: "flex", alignItems: "center", gap: 8, padding: "5px 0", borderTop: `1px solid ${CP.borderSoft}`, fontSize: 14, color: CP.textPrimary }}>
                      <span style={{ flex: 1 }}>{v}</span>
                      <span style={{ fontSize: 12, color: CP.textMuted }}>{n ? `${n} ${n === 1 ? "riga" : "righe"}` : "non usata"}</span>
                      <button title={n ? "In uso: prima sostituiscila nelle righe" : "Togli dall'elenco"} disabled={n > 0} onClick={() => setDraft((d) => ({ ...d, [kind]: d[kind].filter((x) => x !== v) }))}
                        style={{ background: "none", border: "none", cursor: n ? "not-allowed" : "pointer", color: n ? CP.border : CP.textMuted, padding: 2 }}><Trash2 size={14} /></button>
                    </div>
                  );
                })}
              </div>
              <div style={{ display: "flex", gap: 6 }}>
                <input style={input} placeholder={`Nuova voce in ${k.label.toLowerCase()}`} value={adding[kind] || ""} onChange={(e) => setAdding((a) => ({ ...a, [kind]: e.target.value }))} onKeyDown={(e) => { if (e.key === "Enter") add(); }} />
                <button style={btn()} onClick={add}><Plus size={14} />Aggiungi</button>
              </div>
              {out.length > 0 && (
                <div style={{ display: "grid", gap: 6, paddingTop: 6, borderTop: `1px solid ${CP.border}` }}>
                  <div style={{ fontSize: 12.5, color: CP.textSecondary }}>Scritti nelle righe ma non nell&apos;elenco: scegli con cosa sostituirli{lists.seeded ? " (dopo aver salvato gli elenchi)" : ""}.</div>
                  {out.map((o) => (
                    <div key={o.value} style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 13 }}>
                      <span style={{ flex: 1, color: CP.textPrimary }}>{o.value} <span style={{ color: CP.textMuted }}>· {o.n} {o.n === 1 ? "riga" : "righe"}</span></span>
                      <select style={{ ...input, width: "auto", maxWidth: 200, padding: "5px 8px", fontSize: 13 }} value="" disabled={lists.seeded || changed || busy} onChange={(e) => replace(kind, o.value, e.target.value)}>
                        <option value="">Sostituisci con…</option>
                        {items.map((v) => <option key={v} value={v}>{v}</option>)}
                      </select>
                    </div>
                  ))}
                </div>
              )}
            </section>
          );
        })}
      </div>
    </div>
  );
}

const capWords = (s) => String(s || "").split(" ").map((w) => (w && w[0] === w[0].toLowerCase() ? w[0].toUpperCase() + w.slice(1) : w)).join(" ");

function CrmCross({ crm, lines, onRename }) {
  if (!crm) return <div style={{ color: CP.textMuted }}>Carico il CRM…</div>;
  const payNames = [...new Map(lines.map((l) => [personKey(l.person), l.person])).values()].filter((n) => !n.startsWith("—"));
  const crmOf = (n) => crm.people.find((p) => namesMatch(p.name, n) === "esatto") || crm.people.find((p) => namesMatch(p.name, n) === "simile");
  const pairs = payNames.map((n) => ({ n, p: crmOf(n) }));
  const matchedCrm = new Set(pairs.filter((x) => x.p).map((x) => x.p.id));
  const different = pairs.filter((x) => x.p && personKey(x.p.name) !== personKey(x.n));
  const missingInCrm = pairs.filter((x) => !x.p).map((x) => x.n);
  const missingInPay = crm.people.filter((p) => !p.noMansione && !matchedCrm.has(p.id));
  const noMansione = crm.people.filter((p) => p.noMansione && !matchedCrm.has(p.id));
  const row = (p) => (
    <div key={p.id} style={{ fontSize: 13, padding: "6px 0", borderTop: `1px solid ${CP.borderSoft}`, color: CP.textSecondary }}>
      <span style={{ color: CP.textPrimary }}>{p.name}</span> · {p.mansioni.join(", ") || "senza mansione"} · {p.progetto.join(", ") || "senza progetto"} <span style={{ color: CP.textMuted }}>({p.fase || "fase?"})</span>
    </div>
  );
  const none = <div style={{ fontSize: 13, color: CP.textMuted }}>Nessuno.</div>;
  return (
    <div style={{ display: "grid", gap: 14 }}>
      <Notice>Confronto per nome tra questo mese e il CRM persone (operatori e persone uscite esclusi): serve a non dimenticare nessuno e a tenere allineati i due. Abbinate {pairs.length - missingInCrm.length} persone su {pairs.length}.</Notice>
      <section style={{ ...card, padding: 16 }}>
        <SectionTitle aside={missingInPay.length}>Nel CRM con una mansione, ma non nei compensi</SectionTitle>
        {missingInPay.length ? missingInPay.map(row) : none}
      </section>
      <section style={{ ...card, padding: 16 }}>
        <SectionTitle aside={different.length}>Stessa persona, nome scritto diverso</SectionTitle>
        {different.length ? different.map(({ n, p }) => (
          <div key={n} style={{ fontSize: 13, padding: "6px 0", borderTop: `1px solid ${CP.borderSoft}`, color: CP.textSecondary }}>
            <span style={{ color: CP.textPrimary }}>{n}</span> qui · <span style={{ color: CP.textPrimary }}>{p.name}</span> nel CRM · {p.mansioni.join(", ") || "senza mansione"} · {p.progetto.join(", ") || "senza progetto"}
            {onRename && <button style={{ ...btn(), padding: "3px 10px", fontSize: 12, marginLeft: 8 }} onClick={() => onRename(n, capWords(p.name))}>Usa «{capWords(p.name)}»</button>}
          </div>
        )) : none}
      </section>
      <section style={{ ...card, padding: 16 }}>
        <SectionTitle aside={missingInCrm.length}>Nei compensi ma non nel CRM</SectionTitle>
        <div style={{ maxHeight: 320, overflow: "auto" }}>
          {missingInCrm.length ? missingInCrm.map((n) => <div key={n} style={{ fontSize: 13, padding: "6px 0", borderTop: `1px solid ${CP.borderSoft}`, color: CP.textPrimary }}>{n}</div>) : none}
        </div>
      </section>
      <section style={{ ...card, padding: 16 }}>
        <SectionTitle aside={noMansione.length}>Nel CRM senza mansione (forse operatori: da completare nel CRM)</SectionTitle>
        <div style={{ maxHeight: 280, overflow: "auto" }}>{noMansione.length ? noMansione.map(row) : none}</div>
      </section>
    </div>
  );
}
