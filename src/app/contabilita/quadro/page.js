"use client";

/**
 * /contabilita/quadro — Conti dell'impresa (18/11/2026, Nicholas: «vorrei avere un quadro molto
 * chiaro delle spese, dei deal delle varie persone e creator, così da avere ampia visione su tutti
 * i costi aziendali… stiamo facendo impresa»). Perimetro: lo split di Nicholas.
 *
 * Una pagina sola che risponde a «come stiamo?»: quanto entra dagli accordi creator, quanto costano
 * persone, operatori e spese, quanto resta — mese per mese, dove vanno i soldi, per creator, tutti
 * gli accordi in parole e le cose da sistemare. Entrate, persone e operatori vengono dal Conto dello
 * split (stessa funzione, split-core); le spese non-persona dal registro (spese-core). Calcolo nel
 * browser, testato in tests/spese.mjs. Accesso: lo stesso della Contabilità (admin no).
 */
import { useEffect, useMemo, useState } from "react";
import useSWR from "swr";
import { Plus, Loader2, Lock, Trash2, Check, Download } from "lucide-react";
import { CP, FONTS } from "@/lib/brand";
import { Modal } from "@/components/cp-style";
import { PageHead, FilterChip, Notice, Tabs, DataTable, SectionTitle, Spiega, EmptyState, card } from "@/components/ds";
import { computeQuadro, computeExpensesMonth, moneyFlow, quadroChecks, sanitizeExpense, CATEGORIES, CADENCES, MARKETING, QUOTA_MODES, dealHow, fmtFx } from "@/lib/spese-core";
import { activeIn } from "@/lib/split-core";
import { describeTiers } from "@/lib/creator-deals-core";
import { monthLabel } from "@/lib/compensi-core";
import { confirmDialog } from "@/components/AppDialogs";
import { buildQuadroExport, exportFileName } from "@/lib/quadro-export";

const fetcher = async (url) => {
  const r = await fetch(url, { cache: "no-store" });
  const j = await r.json().catch(() => null);
  if (!r.ok) { const e = new Error(j?.error || `HTTP ${r.status}`); e.status = r.status; throw e; }
  return j;
};
const send = async (url, method, body) => {
  const r = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
  const j = await r.json().catch(() => null);
  if (!r.ok) throw new Error(j?.error || `HTTP ${r.status}`);
  return j;
};

const eur = (n) => n === null || n === undefined ? "—" : new Intl.NumberFormat("it-IT", { style: "currency", currency: "EUR", maximumFractionDigits: 0, useGrouping: "always" }).format(n);
const usd = (n) => n === null || n === undefined ? "—" : new Intl.NumberFormat("it-IT", { style: "currency", currency: "USD", currencyDisplay: "narrowSymbol", maximumFractionDigits: 0, useGrouping: "always" }).format(n);
const money = (n, cur) => new Intl.NumberFormat("it-IT", { style: "currency", currency: cur, currencyDisplay: "narrowSymbol", maximumFractionDigits: 2, useGrouping: "always" }).format(n || 0);
const pctOf = (f) => (f === null || f === undefined ? "—" : `${Math.round(f * 100)}%`);
const tmpId = () => `e_${Math.random().toString(16).slice(2, 14)}`;

const input = { background: CP.bg, border: `1px solid ${CP.border}`, borderRadius: 8, padding: "8px 10px", color: CP.textPrimary, fontSize: 14, fontFamily: FONTS.body, width: "100%", boxSizing: "border-box" };
const btn = (primary) => ({ display: "inline-flex", alignItems: "center", gap: 6, padding: "8px 14px", minHeight: 38, borderRadius: 8, fontSize: 13, cursor: "pointer", fontFamily: FONTS.body, textDecoration: "none", border: `1px solid ${primary ? CP.accent : CP.border}`, background: primary ? CP.accent : CP.surface, color: primary ? CP.accentInk : CP.textPrimary });
const lbl = { fontSize: 12, color: CP.textMuted, marginBottom: 4, display: "block" };
const muted = { fontSize: 12, color: CP.textMuted };
const Field = ({ label, children, style }) => <label style={{ display: "block", ...style }}><span style={lbl}>{label}</span>{children}</label>;
const tint = (c) => `color-mix(in srgb, ${c} 14%, transparent)`;
const Pill = ({ children, tone }) => <span style={{ display: "inline-block", fontSize: 11, padding: "2px 8px", borderRadius: 20, background: tint(tone || CP.textMuted), color: tone || CP.textSecondary, whiteSpace: "nowrap" }}>{children}</span>;
const Gap = () => <div style={{ height: 22 }} />;
const neg = (n) => (n < 0 ? { color: CP.accentRed } : null);

/** "min 2.000 € · 2% · da dic 2026" — un accordo persona in parole. */
function describeDeal(d) {
  const parts = [];
  if (d.fixedEur) parts.push(`${eur(d.fixedEur)} fisso`);
  if (d.min) parts.push(`minimo ${d.minCur === "USD" ? usd(d.min) : eur(d.min)}`);
  if (d.tiers?.length) parts.push(describeTiers(d.tiers));
  if (d.capUsd) parts.push(`fino a ${usd(d.capUsd)} di revenue`);
  let s = parts.join(" · ") || "da impostare";
  if (d.min && d.tiers?.length && !d.fixedEur) s += " (vale il più alto)";
  return s;
}
const period = (x) => [x.from && `da ${monthLabel(x.from)}`, x.to && `fino a ${monthLabel(x.to)}`].filter(Boolean).join(" ");

// ── Stato del mese (02/12/2026): in corso → da chiudere → chiuso, sempre detto in chiaro ──
function MonthStateNotice({ qm }) {
  const st = qm.state || {};
  const go = <a href="/contabilita/split" style={{ color: CP.accentSoftText }}>Conto dello split</a>;
  if (st.key === "chiuso") return <Notice>{monthLabel(qm.month)} è chiuso{st.closedAt ? ` dal ${new Date(st.closedAt).toLocaleDateString("it-IT")}` : ""}: il venduto è confermato dalle fatture.</Notice>;
  if (st.key === "in_corso") return <Notice>Mese in corso: il venduto e le buste degli operatori arrivano fino a oggi, mentre i fissi delle persone e le spese mensili contano già il mese intero. L&apos;utile vero si legge a mese chiuso.</Notice>;
  if (st.stale) return <Notice danger>I numeri di {monthLabel(qm.month)} sono stati presi a metà mese e non sono mai stati aggiornati: l&apos;utile qui sotto non è vero. Nel {go} apri il mese, premi «Aggiorna il mese» e salva.</Notice>;
  return <Notice>{monthLabel(qm.month)} è da chiudere: i numeri vengono dai dati e vanno confermati con le fatture. Quando sono confermati, nel {go} premi «Chiudi il mese».</Notice>;
}

// ── Schede: un team per riquadro (02/12/2026, Nicholas: «dovrei vedere un riquadro col team completo») ──
const SHADE = { persone: `color-mix(in srgb, ${CP.textPrimary} 62%, transparent)`, operatori: `color-mix(in srgb, ${CP.textPrimary} 38%, transparent)`, spese: `color-mix(in srgb, ${CP.textPrimary} 20%, transparent)`, resta: CP.accent };
const Dot = ({ c }) => <span style={{ width: 8, height: 8, borderRadius: 4, background: c, display: "inline-block", flex: "none" }} />;
const num = { fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" };

/** Barra «dove finiscono 100 € che entrano»: persone, operatori, spese, quanto resta. */
function MoneyBar({ fee, persone, operatori, spese }) {
  const cost = persone + operatori + spese;
  const base = Math.max(fee, cost) || 1;
  // i costi riempiono quello che entra; se lo superano, la parte oltre è rossa (la perdita)
  let room = Math.max(0, fee);
  const parts = [];
  for (const [k, v] of [["persone", persone], ["operatori", operatori], ["spese", spese]]) {
    const inFee = Math.min(v, room); room -= inFee;
    if (inFee > 0) parts.push([k, inFee, SHADE[k]]);
  }
  if (cost > fee) parts.push(["perdita", cost - Math.max(0, fee), CP.accentRed]);
  else parts.push(["resta", fee - cost, SHADE.resta]);
  return (
    <div style={{ display: "flex", height: 8, borderRadius: 4, overflow: "hidden", background: CP.bg, margin: "10px 0 4px" }}>
      {parts.map(([k, v, c]) => v > 0 && <div key={k} title={`${k}: ${eur(v)}`} style={{ width: `${(v / base) * 100}%`, background: c }} />)}
    </div>
  );
}

/** Una riga di costo apribile: titolo, totale e (se c'è) l'elenco sotto. */
function CostRow({ color, label, total, children }) {
  const head = (
    <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "6px 0", fontSize: 14, color: CP.textPrimary }}>
      <Dot c={color} /><span style={{ flex: 1, color: total ? CP.textPrimary : CP.textMuted }}>{label}</span>{total ? <span style={num}>− {eur(total)}</span> : <span style={muted}>nessun costo</span>}
    </div>
  );
  if (!children || !total) return head;
  return (
    <details>
      <summary style={{ listStyle: "none", cursor: "pointer" }}>{head}</summary>
      <div style={{ padding: "0 0 8px 16px", display: "grid", gap: 4 }}>{children}</div>
    </details>
  );
}
const SubRow = ({ left, sub, right, note }) => (
  <div style={{ display: "flex", gap: 8, fontSize: 13, color: CP.textSecondary, alignItems: "baseline" }}>
    <span style={{ flex: 1, minWidth: 0 }}>
      {left}{sub && <span style={muted}> · {sub}</span>}
      {note && <span style={{ ...muted, display: "block", fontSize: 11.5, lineHeight: 1.45 }}>{note}</span>}
    </span>
    <span style={num}>{right}</span>
  </div>
);
const personSub = (p) => [p.roles.join(", "), p.others?.length && `diviso con ${p.others.join(", ")}`].filter(Boolean).join(" · ");
const speseSub = (l) => (l.quotaUsed < 100 ? `${l.byDeal ? "nostro " : ""}${String(l.quotaUsed).replace(".", ",")}% di ${eur(l.eurFull)}${l.byDeal ? ", il resto è della creator" : ""}` : l.what || "");

function TeamCard({ c }) {
  const speseTot = c.speseEur + c.extrasEur;
  const restaPct = c.feeEur > 0 ? Math.round((c.utileEur / c.feeEur) * 100) : null;
  return (
    <div style={{ ...card, padding: "16px 18px", display: "flex", flexDirection: "column" }}>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 12, alignItems: "flex-start" }}>
        <div style={{ minWidth: 0 }}>
          <div style={{ fontSize: 16, fontWeight: 500, color: CP.textPrimary }}>{c.name}</div>
          <div style={muted}>{c.manager ? `Sales manager: ${c.manager}` : "Sales manager non indicato"}</div>
        </div>
        <div style={{ textAlign: "right" }}>
          <div style={muted}>Resta</div>
          <div style={{ fontSize: 22, fontWeight: 500, ...num, color: c.utileEur < 0 ? CP.accentRed : CP.textPrimary }}>{eur(c.utileEur)}</div>
        </div>
      </div>
      <div style={{ fontSize: 13, color: CP.textSecondary, marginTop: 10 }}>
        Vende <span style={num}>{usd(c.revenueUsd)}</span> · a noi {c.feePct ? `${String(Math.round(c.feePct * 1000) / 10).replace(".", ",")}%` : "—"} → entrano <b style={{ fontWeight: 500, color: CP.textPrimary, ...num }}>{eur(c.feeEur)}</b>
      </div>
      <MoneyBar fee={c.feeEur} persone={c.staffEur} operatori={c.chatterEur} spese={speseTot} />
      <div style={{ ...muted, marginBottom: 6 }}>{restaPct === null ? "Non entra niente questo mese: i costi sono tutti in perdita" : restaPct >= 0 ? `Su 100 € che entrano ne restano ${restaPct}` : `In perdita: ogni 100 € che entrano ne escono ${100 - restaPct}`}{c.problems.length > 0 && <> · <span style={{ color: CP.accentSoftText }}>{c.problems.join(", ")}</span></>}</div>
      <div style={{ borderTop: `1px solid ${CP.border}` }}>
        <CostRow color={SHADE.persone} label={c.people.length ? `Persone (${c.people.length})` : "Persone"} total={c.staffEur}>
          {c.people.length ? c.people.map((p) => <SubRow key={p.person} left={p.person} sub={personSub(p)} right={eur(p.eur)} note={p.hows?.join(" · ")} />) : null}
        </CostRow>
        <CostRow color={SHADE.operatori} label={`Operatori in chat${c.chatterCount ? ` (${c.chatterCount})` : ""}`} total={c.chatterEur} />
        <CostRow color={SHADE.spese} label="Spese e marketing" total={speseTot}>
          {c.spese.length || c.extras.length ? [
            ...c.spese.map((l) => <SubRow key={l.id} left={l.vendor} sub={speseSub(l)} right={eur(l.eur)} />),
            ...c.extras.map((x, i) => <SubRow key={`x${i}`} left={x.label || x.what || "Extra"} sub="extra del mese" right={eur(Number(x.eur) || 0)} />),
          ] : null}
        </CostRow>
      </div>
    </div>
  );
}

/** Tutto ciò che non sta su un team: pesa su tutta l'azienda. */
function CompanyCard({ co }) {
  const areas = [...new Set(co.people.map((p) => p.area))];
  const cats = [...new Set(co.spese.map((l) => l.category))];
  return (
    <div style={{ ...card, padding: "16px 18px" }}>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 12, alignItems: "flex-start", flexWrap: "wrap" }}>
        <div>
          <div style={{ fontSize: 16, fontWeight: 500, color: CP.textPrimary }}>Tutta l&apos;azienda</div>
          <div style={muted}>Costi che non stanno su un team: struttura, Academy, spese generali. Pesano su tutto.</div>
        </div>
        <div style={{ textAlign: "right" }}>
          <div style={muted}>Costa</div>
          <div style={{ fontSize: 22, fontWeight: 500, ...num, color: CP.textPrimary }}>− {eur(co.totalEur)}</div>
        </div>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 320px), 1fr))", columnGap: 28, marginTop: 10 }}>
        {areas.map((a) => {
          const ps = co.people.filter((p) => p.area === a);
          return (
            <div key={a} style={{ borderTop: `1px solid ${CP.border}` }}>
              <CostRow color={SHADE.persone} label={`Persone · ${a} (${ps.length})`} total={ps.reduce((s, p) => s + p.eur, 0)}>
                {ps.map((p) => <SubRow key={p.person} left={p.person} sub={personSub(p)} right={eur(p.eur)} note={p.hows?.join(" · ")} />)}
              </CostRow>
            </div>
          );
        })}
        {cats.map((cat) => {
          const ls = co.spese.filter((l) => l.category === cat);
          return (
            <div key={cat} style={{ borderTop: `1px solid ${CP.border}` }}>
              <CostRow color={SHADE.spese} label={`${cat} (${ls.length})`} total={ls.reduce((s, l) => s + l.eur, 0)}>
                {ls.map((l) => <SubRow key={l.id} left={l.vendor} sub={speseSub(l)} right={eur(l.eur)} />)}
              </CostRow>
            </div>
          );
        })}
        {co.chatterEur > 0 && <div style={{ borderTop: `1px solid ${CP.border}` }}><CostRow color={SHADE.operatori} label="Operatori fuori dai team" total={co.chatterEur} /></div>}
        {co.extrasEur > 0 && (
          <div style={{ borderTop: `1px solid ${CP.border}` }}>
            <CostRow color={SHADE.spese} label="Extra d'agenzia" total={co.extrasEur}>
              {co.extras.map((x, i) => <SubRow key={i} left={x.label || x.what || "Extra"} right={eur(Number(x.eur) || 0)} />)}
            </CostRow>
          </div>
        )}
      </div>
    </div>
  );
}

// ── Editor di una spesa ──────────────────────────────────────────────────────
function ExpenseEditor({ item, teams, onSave, onDelete, onClose }) {
  const [x, setX] = useState(() => ({ currency: "EUR", cadence: "mese", category: CATEGORIES[0], quota: 100, teamId: "", confirmed: false, ...item }));
  const set = (k, v) => setX((p) => ({ ...p, [k]: v }));
  return (
    <div style={{ display: "grid", gap: 12 }}>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 10 }}>
        <Field label="Fornitore"><input style={input} value={x.vendor || ""} onChange={(e) => set("vendor", e.target.value)} /></Field>
        <Field label="Cos'è"><input style={input} value={x.what || ""} onChange={(e) => set("what", e.target.value)} /></Field>
        <Field label="Categoria">
          <select style={input} value={x.category} onChange={(e) => set("category", e.target.value)}>{CATEGORIES.map((c) => <option key={c}>{c}</option>)}</select>
        </Field>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 10 }}>
        <Field label="Importo">
          <div style={{ display: "flex", gap: 6 }}>
            <input style={input} inputMode="decimal" value={x.amount ?? ""} onChange={(e) => set("amount", e.target.value)} />
            <select style={{ ...input, width: 70 }} value={x.currency} onChange={(e) => set("currency", e.target.value)}><option value="EUR">€</option><option value="USD">$</option></select>
          </div>
        </Field>
        <Field label="Ogni quanto">
          <select style={input} value={x.cadence} onChange={(e) => set("cadence", e.target.value)}>{Object.entries(CADENCES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
        </Field>
        <Field label={x.cadence === "una_tantum" ? "Mese della spesa" : "Da (mese, facoltativo)"}><input style={input} type="month" value={x.from || ""} onChange={(e) => set("from", e.target.value || null)} /></Field>
        {x.cadence !== "una_tantum" && <Field label="Fino a (mese, facoltativo)"><input style={input} type="month" value={x.to || ""} onChange={(e) => set("to", e.target.value || null)} /></Field>}
      </div>
      <div style={muted}>
        {x.cadence === "anno" ? "Annuale: pesa un dodicesimo ogni mese, così il quadro dice quanto costa davvero al mese (non quando esce il bonifico)." : x.cadence === "una_tantum" ? "Una volta: pesa tutta nel mese indicato." : "Mensile: pesa l'importo pieno ogni mese attivo. Per le spese a consumo metti la media e lasciala «da confermare»."}
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 10 }}>
        <Field label="Su chi pesa">
          <select style={input} value={x.teamId || ""} onChange={(e) => set("teamId", e.target.value)}>
            <option value="">Tutta l&apos;azienda (nessun team)</option>
            {teams.filter((t) => t.creator).map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
        </Field>
        {x.teamId && (
          <Field label="Come si divide">
            <select style={input} value={x.quotaMode || (x.category === MARKETING ? "accordo" : "fissa")} onChange={(e) => set("quotaMode", e.target.value)}>
              {Object.entries(QUOTA_MODES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </Field>
        )}
        {!(x.teamId && (x.quotaMode || (x.category === MARKETING ? "accordo" : "fissa")) === "accordo") && <Field label="Quota dello split (%)"><input style={input} inputMode="decimal" value={x.quota ?? 100} onChange={(e) => set("quota", e.target.value)} /></Field>}
        <Field label="Società"><input style={input} placeholder="es. Superbia" value={x.company || ""} onChange={(e) => set("company", e.target.value)} /></Field>
        <Field label="Chi la paga"><input style={input} placeholder="es. carta ····0442, Asja" value={x.payer || ""} onChange={(e) => set("payer", e.target.value)} /></Field>
      </div>
      <div style={muted}>Quota: una spesa in comune con tutta HOC (es. ClickUp) pesa sul tuo split solo per la parte tua. «Divisa con la creator»: pesa per la nostra percentuale dell&apos;accordo di quel mese, il resto è della creator (di solito il marketing).</div>
      <Field label="Da dove viene (ricevuta, fattura…)"><input style={input} value={x.source || ""} onChange={(e) => set("source", e.target.value)} /></Field>
      <Field label="Nota"><textarea style={{ ...input, minHeight: 50 }} value={x.note || ""} onChange={(e) => set("note", e.target.value)} /></Field>
      <label style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 14, color: CP.textPrimary }}>
        <input type="checkbox" checked={Boolean(x.confirmed)} onChange={(e) => set("confirmed", e.target.checked)} />Importo e quota verificati
      </label>
      <div style={{ display: "flex", gap: 8, justifyContent: "space-between", flexWrap: "wrap" }}>
        {onDelete ? <button style={{ ...btn(), color: CP.accentRed }} onClick={onDelete}><Trash2 size={14} />Elimina spesa</button> : <span />}
        <div style={{ display: "flex", gap: 8 }}>
          <button style={btn()} onClick={onClose}>Annulla</button>
          <button style={btn(true)} disabled={!(x.vendor || x.what)?.trim()} onClick={() => onSave(x)}>Fatto</button>
        </div>
      </div>
    </div>
  );
}

// ── Pagina ───────────────────────────────────────────────────────────────────
export default function QuadroPage() {
  const { data, error, mutate } = useSWR("/api/contabilita/quadro", fetcher, { revalidateOnFocus: false, shouldRetryOnError: false });
  const [items, setItems] = useState(null);   // registro spese (bozza)
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(null);
  const [tab, setTab] = useState("quadro");
  const [month, setMonth] = useState(null);
  const [edit, setEdit] = useState(null);
  const [exporting, setExporting] = useState(false);

  useEffect(() => { if (data?.expenses && !dirty) setItems(data.expenses.items || []); }, [data]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!dirty) return;
    const h = (e) => { e.preventDefault(); e.returnValue = ""; };
    window.addEventListener("beforeunload", h);
    return () => window.removeEventListener("beforeunload", h);
  }, [dirty]);

  const today = data?.today || new Date().toISOString().slice(0, 10);
  const quadro = useMemo(() => (data && items ? computeQuadro(data.config, data.months, items, today) : null), [data, items, today]);
  const months = quadro?.months || [];
  // di default l'ultimo mese CHIUSO (il mese in corso è parziale); se non c'è, l'ultimo
  useEffect(() => {
    if (month || !months.length) return;
    setMonth(([...months].reverse().find((m) => m.state?.key === "chiuso") || [...months].reverse().find((m) => !m.partial) || months[months.length - 1]).month);
  }, [months, month]);
  const checks = useMemo(() => (quadro ? quadroChecks(data.config, quadro, items, today) : []), [quadro, data, items, today]);

  if (error) {
    return (
      <div style={{ padding: "24px 16px", maxWidth: 1200, margin: "0 auto" }}>
        <PageHead title="Conti dell'impresa" />
        <div style={{ ...card, padding: 24, display: "flex", gap: 12, alignItems: "center", color: CP.textSecondary }}>
          <Lock size={18} /> {error.status === 403 || error.status === 401 ? "Non hai accesso alla contabilità." : error.message}
        </div>
      </div>
    );
  }
  if (!data || !quadro) return <div style={{ padding: 24, color: CP.textMuted }}>Carico…</div>;

  const cfg = data.config;
  const teamName = (id) => cfg.teams.find((t) => t.id === id)?.name || "agenzia";
  const idx = months.findIndex((m) => m.month === month);
  const qm = months[idx] || null;
  const prev = idx > 0 ? months[idx - 1] : null;
  const fxNow = qm?.fx || [...months].reverse().find((m) => m.fx)?.fx || null;
  const expMonth = qm ? qm.expenses : computeExpensesMonth(items, today.slice(0, 7), fxNow);

  const putItem = (x, isNew) => { const clean = sanitizeExpense(isNew ? { ...x, id: tmpId() } : x, tmpId); setItems((l) => (isNew ? [...l, clean] : l.map((y) => (y.id === clean.id ? clean : y)))); setDirty(true); setEdit(null); };
  const delItem = async (id) => { if (!(await confirmDialog({ title: "Eliminare questa spesa?", ok: "Elimina", danger: true }))) return; setItems((l) => l.filter((y) => y.id !== id)); setDirty(true); setEdit(null); };
  const save = async () => {
    setBusy(true); setErr(null);
    try {
      const r = await send("/api/contabilita/spese", "PUT", { items, rev: data.expenses.rev ?? 0 });
      setItems(r.doc.items); setDirty(false);
      mutate({ ...data, expenses: r.doc }, { revalidate: false });
    } catch (e) { setErr(e.message); } finally { setBusy(false); }
  };

  // Scarica: gli stessi numeri della pagina in un .xlsx (per un foglio o per Claude). SheetJS al click.
  const download = async () => {
    setExporting(true); setErr(null);
    try {
      const XLSX = await import("xlsx"); // dep pesante: caricata solo qui
      const wb = XLSX.utils.book_new();
      for (const sh of buildQuadroExport(quadro, { today })) {
        const ws = XLSX.utils.aoa_to_sheet(sh.rows);
        for (let r = 1; r < sh.rows.length; r++) {
          for (const [c, z] of Object.entries(sh.formats)) {
            const cell = ws[XLSX.utils.encode_cell({ r, c: Number(c) })];
            if (cell && cell.t === "n") cell.z = z;
          }
        }
        ws["!cols"] = sh.widths.map((wch) => ({ wch }));
        if (sh.name !== "Leggimi") ws["!autofilter"] = { ref: XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: sh.rows.length - 1, c: sh.rows[0].length - 1 } }) };
        XLSX.utils.book_append_sheet(wb, ws, sh.name);
      }
      XLSX.writeFile(wb, exportFileName(today), { compression: true });
      send("/api/contabilita/quadro", "POST", { event: "scaricato" }).catch(() => {});
    } catch (e) { setErr(`Download non riuscito: ${e.message}`); } finally { setExporting(false); }
  };

  const tabs = [["quadro", "Quadro"], ["spese", "Spese"], ["accordi", "Accordi"], ["sistemare", `Da sistemare${checks.length ? ` · ${checks.length}` : ""}`]];
  const delta = qm && prev ? qm.utileEur - prev.utileEur : null;

  return (
    <div style={{ padding: "24px 16px 80px", maxWidth: 1400, margin: "0 auto" }}>
      <PageHead
        crumbs={[{ label: "People" }, { label: "Contabilità", href: "/contabilita" }, { label: "Conti dell'impresa" }]}
        title="Conti dell'impresa"
        riservato="Riservato: tu e chi autorizzi in «Accessi»"
        subtitle="Il tuo split in una pagina: quanto entra dagli accordi con le creator, quanto costano persone, operatori e spese, quanto resta."
        actions={<>
          {dirty && <button style={btn(true)} onClick={save} disabled={busy}>{busy ? <Loader2 size={14} /> : <Check size={14} />}Salva spese</button>}
          {months.length > 0 && (
            <button style={{ ...btn(), opacity: dirty ? 0.5 : 1, cursor: dirty ? "not-allowed" : "pointer" }} onClick={download} disabled={dirty || exporting} title={dirty ? "Salva le spese prima di scaricare" : "Netti per progetto, mese per mese e totali in un file Excel: si apre in Fogli Google e si può dare a Claude"}>
              {exporting ? <Loader2 size={14} /> : <Download size={14} />}Scarica
            </button>
          )}
          <a href="/contabilita/split" style={btn()}>Conto dello split</a>
        </>}
      />
      {err && <Notice danger>{err}</Notice>}
      {months.length === 0 && <EmptyState title="Nessun mese nel conto">Il quadro parte dai mesi del Conto dello split: creane uno lì con «Nuovo mese».</EmptyState>}
      {months.length > 0 && (
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 14 }}>
          {months.map((m) => <FilterChip key={m.month} label={`${monthLabel(m.month)} · ${m.state?.label || ""}`} active={m.month === month} onClick={() => setMonth(m.month)} />)}
        </div>
      )}
      <Tabs items={tabs} value={tab} onChange={setTab} />
      <div style={{ height: 14 }} />

      {tab === "quadro" && qm && (<>
        <div style={{ background: CP.textPrimary, color: CP.bg, borderRadius: 18, padding: "22px 24px", display: "flex", justifyContent: "space-between", alignItems: "flex-end", gap: 20, flexWrap: "wrap", marginBottom: 10 }}>
          <div>
            <div style={{ fontSize: 13, opacity: 0.65 }}>Utile di {monthLabel(qm.month)} · {qm.state?.key === "chiuso" ? "chiuso" : qm.state?.key === "in_corso" ? "mese in corso, fino a oggi" : qm.state?.stale ? "numeri di metà mese, da aggiornare" : "provvisorio, da chiudere con le fatture"}</div>
            <div style={{ fontSize: 44, fontWeight: 500, letterSpacing: "-0.02em", lineHeight: 1.1, fontVariantNumeric: "tabular-nums" }}>{eur(qm.utileEur)}</div>
            <div style={{ fontSize: 13, opacity: 0.75, marginTop: 4 }}>
              {qm.marginPct === null ? "Non entra niente" : qm.marginPct >= 0 ? `Su 100 € che entrano ne restano ${Math.round(qm.marginPct * 100)}` : `In perdita: ogni 100 € che entrano ne escono ${100 - Math.round(qm.marginPct * 100)}`}
              {delta !== null && ` · ${delta >= 0 ? "+" : "−"}${eur(Math.abs(delta))} su ${monthLabel(prev.month)}`}
            </div>
            <div style={{ fontSize: 12, opacity: 0.6, marginTop: 6 }}>
              {qm.fx ? `Cambio del mese: 1 $ = ${fmtFx(qm.fx)} € · ${qm.fxSource}` : "Cambio del mese mancante: si inserisce nel Conto dello split"}
            </div>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "auto auto", columnGap: 18, rowGap: 3, fontSize: 13, fontVariantNumeric: "tabular-nums" }}>
            <span style={{ opacity: 0.65 }}>Venduto delle creator</span><span style={{ textAlign: "right" }}>{usd(qm.revenueUsd)}</span>
            <span style={{ opacity: 0.65 }}>Entra a HOC</span><span style={{ textAlign: "right" }}>{eur(qm.feeEur)}</span>
            <span style={{ opacity: 0.65 }}>Persone</span><span style={{ textAlign: "right" }}>− {eur(qm.staffEur)}</span>
            <span style={{ opacity: 0.65 }}>Operatori</span><span style={{ textAlign: "right" }}>− {eur(qm.chatterEur)}</span>
            <span style={{ opacity: 0.65 }}>Spese</span><span style={{ textAlign: "right" }}>− {eur(qm.speseEur)}</span>
            {qm.extrasEur > 0 && <><span style={{ opacity: 0.65 }}>Extra</span><span style={{ textAlign: "right" }}>− {eur(qm.extrasEur)}</span></>}
          </div>
        </div>
        <div style={{ display: "flex", gap: 12, flexWrap: "wrap", alignItems: "center", marginBottom: 14 }}>
          <Spiega>
            <div><b style={{ fontWeight: 500 }}>Entra a HOC</b> = venduto netto di ogni creator (dopo la quota OnlyFans) × la percentuale del suo accordo, in euro al cambio del mese.</div>
            <div><b style={{ fontWeight: 500 }}>Dollari ed euro</b>: le creator vendono in dollari. La nostra quota, le percentuali delle persone sul venduto, gli operatori e le spese in dollari si convertono al cambio del mese (media ufficiale BCE). I fissi e i minimi in euro restano come sono. Apri «Persone» in una scheda per vedere il calcolo di ognuno.</div>
            <div><b style={{ fontWeight: 500 }}>Persone</b> = gli accordi del Conto dello split (sales manager, social, formazione, struttura). <b style={{ fontWeight: 500 }}>Operatori</b> = le buste CreatorsPro del mese.</div>
            <div><b style={{ fontWeight: 500 }}>Spese</b> = il registro spese: le mensili pesano intere, le annuali un dodicesimo al mese, le una tantum nel loro mese; quelle in comune con tutta HOC solo per la quota del tuo split. Il marketing di una creator si divide con lei: pesa per la nostra percentuale dell&apos;accordo.</div>
            <div><b style={{ fontWeight: 500 }}>Team per team</b>: ogni creator con chi lavora su di lei e le sue spese. Chi lavora su più team è diviso tra quei team. Tutto il resto (struttura, Academy, spese generali) sta in «Tutta l&apos;azienda».</div>
            <div>Prima dei costi societari non ancora registrati (commercialista, fiduciari, struttura): finché non sono nel registro, l&apos;utile è più alto del vero.</div>
          </Spiega>
          {expMonth.toConfirm > 0 && <span style={muted}>{expMonth.toConfirm} spese di questo mese sono ancora da confermare.</span>}
        </div>
        <MonthStateNotice qm={qm} />
        {qm.problems > 0 && <Notice danger>{qm.problems} creator con dati mancanti in questo mese (venduto, cambio o accordo): contano zero finché non si completano nel Conto dello split.</Notice>}

        <SectionTitle aside="dal team che lascia di più a quello che lascia di meno · apri una riga per vedere chi c'è sotto">Team per team</SectionTitle>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(min(100%, 380px), 1fr))", gap: 12, alignItems: "start" }}>
          {qm.creators.map((c) => <TeamCard key={c.id} c={c} />)}
        </div>
        <div style={{ height: 12 }} />
        <CompanyCard co={qm.company} />
        {(() => {
          const teams = qm.creators.reduce((s, c) => s + c.utileEur, 0);
          return (
            <div style={{ display: "flex", gap: 10, alignItems: "baseline", flexWrap: "wrap", fontSize: 14, color: CP.textSecondary, padding: "12px 4px 0", ...num }}>
              <span>Resta dai team <b style={{ fontWeight: 500, color: CP.textPrimary }}>{eur(teams)}</b></span>
              <span>− tutta l&apos;azienda <b style={{ fontWeight: 500, color: CP.textPrimary }}>{eur(qm.company.totalEur)}</b></span>
              <span>= utile del mese <b style={{ fontWeight: 500, ...(qm.utileEur < 0 ? { color: CP.accentRed } : { color: CP.textPrimary }) }}>{eur(qm.utileEur)}</b></span>
            </div>
          );
        })()}
        <div style={{ ...muted, display: "flex", gap: 14, flexWrap: "wrap", padding: "8px 4px 0" }}>
          {[["persone", "Persone"], ["operatori", "Operatori in chat"], ["spese", "Spese e marketing"], ["resta", "Resta"]].map(([k, l]) => <span key={k} style={{ display: "inline-flex", gap: 6, alignItems: "center" }}><Dot c={SHADE[k]} />{l}</span>)}
        </div>
        <Gap />

        <SectionTitle aside="ogni riga è un mese del conto">Mese per mese</SectionTitle>
        <DataTable
          minWidth={820}
          rows={[...months].reverse().map((m) => ({ ...m, id: m.month }))}
          onRowClick={(r) => setMonth(r.month)}
          selected={(r) => r.month === month}
          columns={[
            { key: "month", label: "Mese", render: (r) => <span>{monthLabel(r.month)}{r.partial && <span style={muted}> · in corso</span>}</span> },
            { key: "revenueUsd", label: "Venduto", align: "right", render: (r) => usd(r.revenueUsd) },
            { key: "feeEur", label: "Entra a HOC", align: "right", render: (r) => eur(r.feeEur) },
            { key: "staffEur", label: "Persone", align: "right", render: (r) => eur(r.staffEur) },
            { key: "chatterEur", label: "Operatori", align: "right", render: (r) => eur(r.chatterEur) },
            { key: "speseEur", label: "Spese", align: "right", render: (r) => eur(r.speseEur + r.extrasEur) },
            { key: "utileEur", label: "Utile", align: "right", render: (r) => <strong style={{ fontWeight: 500, ...neg(r.utileEur) }}>{eur(r.utileEur)}</strong> },
            { key: "marginPct", label: "Resta", align: "right", render: (r) => pctOf(r.marginPct) },
          ]}
        />
        {quadro.missing.length > 0 && <div style={{ ...muted, marginTop: 6 }}>Mancano nel conto: {quadro.missing.map(monthLabel).join(", ")}. Si aggiungono dal Conto dello split con «Nuovo mese».</div>}
        <Gap />

        <SectionTitle aside={`${monthLabel(qm.month)} · su ${eur(qm.feeEur)} che entrano`}>Dove vanno i soldi</SectionTitle>
        <DataTable
          minWidth={560}
          rows={moneyFlow(qm).map((r) => ({ ...r, id: r.key }))}
          columns={[
            { key: "label", label: "Voce", render: (r) => <span>{r.label} <span style={muted}>{r.kind}</span></span> },
            { key: "eur", label: "Costo del mese", align: "right", render: (r) => eur(r.eur) },
            { key: "share", label: "Su 100 € che entrano", align: "right", render: (r) => (r.share === null ? "—" : `${Math.round(r.share * 100)} €`) },
          ]}
        />
        <Gap />

      </>)}

      {tab === "spese" && (<>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", gap: 12, flexWrap: "wrap", marginBottom: 12 }}>
          <div>
            <div style={{ fontSize: 13, color: CP.textSecondary }}>Spese di {monthLabel(qm?.month || today.slice(0, 7))}</div>
            <div style={{ fontSize: 32, fontWeight: 500, fontVariantNumeric: "tabular-nums", color: CP.textPrimary }}>{eur(expMonth.totalEur)}</div>
            {(() => {
              const curM = qm?.month || today.slice(0, 7);
              const n = items.filter((x) => (x.cadence === "una_tantum" ? !x.from || x.from === curM : activeIn(x, curM))).length;
              const incompl = n - expMonth.lines.length;
              return <div style={muted}>{n} spese su questo mese{incompl > 0 ? ` · ${incompl} senza importo o senza mese (contano zero)` : ""} · {expMonth.toConfirm} da confermare · {items.length} in tutto nel registro</div>;
            })()}
          </div>
          <button style={btn(true)} onClick={() => setEdit({ item: { vendor: "", what: "", amount: "", from: null, to: null, note: "", source: "", company: "", payer: "" }, isNew: true })}><Plus size={14} />Aggiungi spesa</button>
        </div>
        <Spiega label="Cosa va qui">
          <div>Tutto quello che si paga e non è una persona: software, servizi tecnici, AI, pubblicità, consulenti e avvocati, banca. Compensi e operatori stanno nel Conto dello split.</div>
          <div>«Da confermare» = importo stimato o letto a metà (per esempio dentro un PDF non aperto), oppure quota del tuo split non decisa. Spunta «verificati» quando lo sai.</div>
        </Spiega>
        <div style={{ height: 10 }} />
        {items.length === 0 && <EmptyState title="Registro vuoto">Aggiungi la prima spesa.</EmptyState>}
        {(() => {
          // 02/12/2026 (Nicholas: «perché sulle spese di novembre vedo anche Ceartas di settembre?»): qui solo le
          // spese che valgono nel mese scelto; quelle di altri mesi, finite o non ancora partite stanno chiuse in fondo.
          const curM = qm?.month || today.slice(0, 7);
          const inMonth = (x) => (x.cadence === "una_tantum" ? !x.from || x.from === curM : activeIn(x, curM));
          const lineOf = (x) => expMonth.lines.find((l) => l.id === x.id);
          const table = (rows) => (
              <DataTable
                minWidth={820}
                rows={rows}
                defaultSort={{ key: "month", dir: -1 }}
                onRowClick={(r) => setEdit({ item: r, isNew: false })}
                columns={[
                  { key: "vendor", label: "Fornitore", render: (r) => <div><div>{r.vendor}</div>{r.what && <div style={muted}>{r.what}</div>}</div> },
                  { key: "amount", label: "Importo", align: "right", render: (r) => (r.amount ? <span>{money(r.amount, r.currency)} <span style={muted}>{CADENCES[r.cadence]}</span></span> : <span style={{ color: CP.accentSoftText }}>importo da inserire</span>) },
                  { key: "teamId", label: "Su chi", sort: (r) => teamName(r.teamId), render: (r) => <span style={{ fontSize: 13 }}>{r.teamId ? teamName(r.teamId) : "tutta l'azienda"}{r.teamId && r.quotaMode === "accordo" ? <span style={muted}> · divisa con la creator</span> : r.quota < 100 && <span style={muted}> · quota {String(r.quota).replace(".", ",")}%</span>}</span> },
                  { key: "period", label: "Quando", sortable: false, render: (r) => <span style={muted}>{r.cadence === "una_tantum" ? (r.from ? monthLabel(r.from) : "mese mancante") : period(r) || "sempre"}</span> },
                  { key: "month", label: "Questo mese", align: "right", sort: (r) => lineOf(r)?.eur || 0, render: (r) => (lineOf(r) ? eur(lineOf(r).eur) : <span style={muted}>—</span>) },
                  { key: "confirmed", label: "Stato", sort: (r) => (r.confirmed ? 1 : 0), render: (r) => (r.confirmed ? <Pill tone={CP.accentGreen}>verificata</Pill> : <Pill tone={CP.accentSoftText}>da confermare</Pill>) },
                ]}
              />
          );
          const here = items.filter(inMonth);
          const other = items.filter((x) => !inMonth(x));
          return (<>
            {items.length > 0 && here.length === 0 && <EmptyState title={`Nessuna spesa in ${monthLabel(curM)}`}>Le spese del registro valgono in altri mesi: le trovi in fondo.</EmptyState>}
            {CATEGORIES.map((cat) => {
              const rows = here.filter((x) => x.category === cat);
              if (!rows.length) return null;
              const tot = rows.reduce((s, x) => s + (lineOf(x)?.eur || 0), 0);
              return (
                <div key={cat} style={{ marginBottom: 18 }}>
                  <SectionTitle aside={`${eur(tot)} nel mese`}>{cat}</SectionTitle>
                  {table(rows)}
                </div>
              );
            })}
            {other.length > 0 && (
              <details style={{ marginTop: 6 }}>
                <summary style={{ cursor: "pointer", fontSize: 14, color: CP.textSecondary, padding: "6px 0" }}>Non pesano su {monthLabel(curM)} ({other.length}): spese di altri mesi, finite o non ancora partite</summary>
                <div style={{ marginTop: 8 }}>{table(other)}</div>
              </details>
            )}
          </>);
        })()}
      </>)}

      {tab === "accordi" && (<>
        <SectionTitle aside={`${cfg.teams.filter((t) => t.creator).length} creator · si modificano nel Conto dello split`}>Accordi con le creator</SectionTitle>
        <DataTable
          minWidth={760}
          rows={cfg.teams.filter((t) => t.creator)}
          columns={[
            { key: "name", label: "Creator", render: (r) => <span style={{ opacity: r.to && r.to < today.slice(0, 7) ? 0.55 : 1 }}>{r.name}</span> },
            { key: "deal", label: "A HOC va", sort: (r) => r.tiers?.[0]?.pct || 0, render: (r) => (r.tiers?.length ? describeTiers(r.tiers) : <Pill tone={CP.accentSoftText}>da impostare</Pill>) },
            { key: "manager", label: "Sales manager", render: (r) => r.manager || "—" },
            { key: "people", label: "Persone", align: "right", sort: (r) => cfg.people.filter((d) => d.teamIds.includes(r.id) && activeIn(d, month || today.slice(0, 7))).length, render: (r) => cfg.people.filter((d) => d.teamIds.includes(r.id) && activeIn(d, month || today.slice(0, 7))).length },
            { key: "period", label: "Quando", sortable: false, render: (r) => <span style={muted}>{period(r)}</span> },
          ]}
        />
        <Gap />
        {(() => {
          const m = month || today.slice(0, 7);
          const costOf = new Map((qm?.calc.deals || []).map((d) => [d.id, d.cost.eur]));
          const howOf = new Map((qm?.calc.deals || []).map((d) => [d.id, dealHow(d, qm.calc.fx)]));
          const rows = cfg.people.filter((d) => !(d.to && d.to < m)).map((d) => ({ ...d, cost: costOf.get(d.id) ?? null, onTeams: d.teamIds.map(teamName).join(" + ") || "agenzia" }));
          return (<>
            <SectionTitle aside={`${rows.length} accordi validi da ${monthLabel(m)} in poi · costo calcolato su ${monthLabel(m)}`}>Accordi con le persone</SectionTitle>
            <DataTable
              minWidth={900}
              rows={rows}
              defaultSort={{ key: "cost", dir: -1 }}
              columns={[
                { key: "person", label: "Persona", render: (r) => <div><div>{r.person || "(da assegnare)"}</div><div style={muted}>{r.role}</div></div> },
                { key: "onTeams", label: "Su chi", render: (r) => <span style={{ fontSize: 13 }}>{r.onTeams}</span> },
                { key: "deal", label: "Accordo", sortable: false, render: (r) => <span style={{ fontSize: 13 }}>{describeDeal(r)}</span> },
                { key: "period", label: "Quando", sortable: false, render: (r) => <span style={muted}>{period(r)}</span> },
                { key: "cost", label: `Costo ${monthLabel(m)}`, align: "right", render: (r) => (r.cost === null ? <span style={muted}>non attivo</span> : <div><div>{eur(r.cost)}</div>{howOf.get(r.id) && !/^fisso [^+]*$/.test(howOf.get(r.id)) && <div style={{ ...muted, fontSize: 11.5, maxWidth: 280, marginLeft: "auto" }}>{howOf.get(r.id)}</div>}</div>) },
              ]}
            />
          </>);
        })()}
      </>)}

      {tab === "sistemare" && (<>
        <SectionTitle aside="controlli automatici sui dati, ricalcolati a ogni apertura">Da sistemare</SectionTitle>
        {checks.length === 0 && <EmptyState title="Niente da sistemare">Accordi coerenti, spese verificate, mesi completi.</EmptyState>}
        <div style={{ display: "grid", gap: 8 }}>
          {checks.map((c) => (
            <div key={c.id} style={{ ...card, padding: "12px 14px", display: "grid", gap: 4 }}>
              <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}><Pill>{c.kind}</Pill><span style={{ fontSize: 14, color: CP.textPrimary }}>{c.title}</span></div>
              <div style={{ fontSize: 13, color: CP.textSecondary, lineHeight: 1.5 }}>{c.detail}</div>
            </div>
          ))}
        </div>
      </>)}

      <Modal open={Boolean(edit)} onClose={() => setEdit(null)} title={edit?.isNew ? "Nuova spesa" : `Spesa · ${edit?.item?.vendor || ""}`} maxWidth={760}>
        {edit && <ExpenseEditor item={edit.item} teams={cfg.teams} onClose={() => setEdit(null)} onSave={(x) => putItem(x, edit.isNew)} onDelete={edit.isNew ? null : () => delItem(edit.item.id)} />}
      </Modal>
    </div>
  );
}
