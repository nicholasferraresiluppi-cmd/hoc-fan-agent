/**
 * Registro modifiche della Contabilità — confronto dei documenti (02/12/2026, Nicholas: «le modifiche
 * su questi fogli devono essere tracciate in un registro per sicurezza, e si devono vedere con
 * comodità sulla persona specifica»).
 *
 * Logica pura: dato il documento PRIMA e DOPO un salvataggio, produce le voci del registro.
 * Una voce = una cosa toccata (una riga di una persona, un accordo, una spesa, il cambio…):
 *   { area, ref, person, personKey, kind: "aggiunta"|"modificata"|"tolta"|"evento", what, changes:[{label, from, to}] }
 * I valori sono già testo leggibile («1.800 €», «sì», «2% > 80.000 $»): il registro deve restare
 * leggibile anche quando le regole di calcolo cambieranno. Gli IBAN entrano solo mascherati.
 * Salvataggio, catena di controllo e lettura in acct-changes.js. Test: tests/acct-changes.mjs.
 */
import { personKey, normalizeTiers, monthLabel } from "./compensi-core.js";

const eurF = (n) => (n === null || n === undefined || n === "" ? "—" : `${new Intl.NumberFormat("it-IT", { maximumFractionDigits: 2, useGrouping: "always" }).format(Number(n) || 0)} €`);
const usdF = (n) => (n === null || n === undefined || n === "" ? "—" : `${new Intl.NumberFormat("it-IT", { maximumFractionDigits: 2, useGrouping: "always" }).format(Number(n) || 0)} $`);
const txt = (v) => (v === null || v === undefined || String(v).trim() === "" ? "—" : String(v));
const yes = (v) => (v ? "sì" : "no");
const mon = (m) => (m ? monthLabel(m) : "—");
const pctF = (f) => `${(Math.round((Number(f) || 0) * 10000) / 100).toLocaleString("it-IT")}%`;

export function tiersText(tiers) {
  const t = normalizeTiers(tiers);
  if (!t.length) return "—";
  return t.map((x) => (x.fromUsd > 0 ? `${pctF(x.pct)} > ${usdF(x.fromUsd)}` : pctF(x.pct))).join(" · ");
}

export function maskIbanText(iban) {
  const s = String(iban || "").replace(/\s+/g, "").toUpperCase();
  if (!s) return "—";
  return s.length < 8 ? "••••" : `${s.slice(0, 4)} •••• ${s.slice(-4)}`;
}

/** Confronta due oggetti secondo `spec` = [[label, (obj) => testo]] → cambi { label, from, to }. */
export function diffFields(a, b, spec) {
  const out = [];
  for (const [label, f] of spec) {
    const from = a ? f(a) : "—";
    const to = b ? f(b) : "—";
    if (from !== to) out.push({ label, from, to });
  }
  return out;
}
/** Per aggiunte/tolte: solo i campi non vuoti, come «da → a» con un lato «—». */
const snapshot = (obj, spec, side) => spec.map(([label, f]) => ({ label, v: f(obj) })).filter((x) => x.v !== "—" && x.v !== "no" && x.v !== "")
  .map(({ label, v }) => (side === "new" ? { label, from: "—", to: v } : { label, from: v, to: "—" }));

/** Confronto di due liste per id: aggiunte, tolte, modificate. */
function diffById(prevList, nextList, spec, make) {
  const out = [];
  const prev = new Map((prevList || []).map((x) => [x.id, x]));
  const next = new Map((nextList || []).map((x) => [x.id, x]));
  for (const [id, b] of next) {
    const a = prev.get(id);
    if (!a) out.push(make(b, "aggiunta", snapshot(b, spec, "new")));
    else {
      const ch = diffFields(a, b, spec);
      if (ch.length) out.push(make(b, "modificata", ch, a));
    }
  }
  for (const [id, a] of prev) if (!next.has(id)) out.push(make(a, "tolta", snapshot(a, spec, "old")));
  return out;
}

// ── Compensi team (acct:month:{m}) ───────────────────────────────────────────
const LINE_SPEC = [
  ["Persona", (l) => txt(l.person)],
  ["Mansione", (l) => txt(l.mansione)],
  ["Squadra", (l) => txt(l.team)],
  ["Su chi", (l) => txt(l.projects)],
  ["Come", (l) => txt(l.method)],
  ["Fisso", (l) => (l.method === "fisso" ? eurF(l.fixedEur) : "—")],
  ["Minimo", (l) => (l.method === "gamification" ? eurF(l.rule?.minEur) : "—")],
  ["Scaglioni", (l) => (l.method === "gamification" ? tiersText(l.rule?.tiers) : "—")],
  ["Progetti della percentuale", (l) => (l.method === "gamification" ? txt((l.rule?.projects || []).join(", ")) : "—")],
  ["Extra", (l) => txt((l.extras || []).map((x) => `${x.label || "extra"} ${eurF(x.eur)}`).join("; "))],
  ["Pagato", (l) => yes(l.paid)],
  ["Nota", (l) => txt(l.note)],
];

export function diffCompensiMonth(prev, next) {
  const m = next?.month || prev?.month;
  const ref = monthLabel(m);
  const area = "Compensi team";
  const out = [];
  const fx = diffFields(prev?.fx || {}, next?.fx || {}, [["Cambio $→€", (f) => txt(f.rate === null || f.rate === undefined ? "" : String(f.rate).replace(".", ","))]]);
  if (fx.length) out.push({ area, ref, person: "", personKey: "", kind: "modificata", what: "Cambio del mese", changes: fx });
  const revs = (list) => (list || []).map((r) => ({ ...r, id: `rev:${r.name}` }));
  out.push(...diffById(revs(prev?.revenues), revs(next?.revenues), [["Revenue", (r) => usdF(r.usd)]], (r, kind, changes) => ({ area, ref, person: "", personKey: "", kind, what: `Revenue ${r.name}`, changes })));
  out.push(...diffById(prev?.lines, next?.lines, LINE_SPEC, (l, kind, changes, old) => {
    const person = l.person || old?.person || "";
    return { area, ref, person, personKey: personKey(person), kind, what: [l.mansione, l.team].filter(Boolean).join(" · ") || "riga", changes };
  }));
  return out;
}

// ── Dati di pagamento (acct:payees) ──────────────────────────────────────────
const PAYEE_SPEC = [
  ["Indirizzo", (p) => txt([p.address, p.zip, p.city].filter(Boolean).join(", "))],
  ["Con fattura", (p) => yes(p.invoice)],
  ["Conti", (p) => txt((p.accounts || []).map((a) => `${a.label ? a.label + " " : ""}${maskIbanText(a.iban)}${a.share ? ` (${a.share})` : ""}`).join(" + "))],
  ["Nota", (p) => txt(p.note)],
];
export function diffPayee(prev, next, person) {
  const kind = !prev ? "aggiunta" : "modificata";
  const changes = prev ? diffFields(prev, next, PAYEE_SPEC) : snapshot(next, PAYEE_SPEC, "new");
  if (!changes.length) return [];
  return [{ area: "Dati di pagamento", ref: "", person, personKey: personKey(person), kind, what: "IBAN e indirizzo", changes }];
}

// ── Conto dello split: accordi (acct:split:config) ───────────────────────────
export function diffSplitConfig(prev, next) {
  const area = "Accordi dello split";
  const teamName = new Map([...(prev?.teams || []), ...(next?.teams || [])].map((t) => [t.id, t.name]));
  const TEAM_SPEC = [
    ["Nome", (t) => txt(t.name)], ["Creator", (t) => txt(t.creator)], ["Accordo", (t) => txt(t.dealText)],
    ["Sales manager", (t) => txt(t.manager)], ["Da", (t) => mon(t.from)], ["Fino a", (t) => mon(t.to)], ["Nota", (t) => txt(t.note)],
  ];
  const PERSON_SPEC = [
    ["Persona", (x) => txt(x.person)], ["Ruolo", (x) => txt(x.role)], ["Mansione", (x) => txt(x.mansione)], ["Squadra", (x) => txt(x.squadra)],
    ["Team", (x) => txt((x.teamIds || []).map((i) => teamName.get(i) || "?").join(" + "))],
    ["Divisione tra i team", (x) => ((x.teamIds || []).length > 1 ? (x.alloc === "revenue" ? "per venduto" : "in parti uguali") : "—")],
    ["Fisso", (x) => eurF(x.fixedEur)], ["Percentuale", (x) => txt(x.pctText)],
    ["Minimo", (x) => (x.min ? (x.minCur === "USD" ? usdF(x.min) : eurF(x.min)) : "—")],
    ["Tetto", (x) => (x.capUsd ? usdF(x.capUsd) : "—")], ["Da", (x) => mon(x.from)], ["Fino a", (x) => mon(x.to)], ["Nota", (x) => txt(x.note)],
  ];
  return [
    ...diffById(prev?.teams, next?.teams, TEAM_SPEC, (t, kind, changes) => ({ area, ref: "", person: "", personKey: "", kind, what: `Accordo creator ${t.name}`, changes })),
    ...diffById(prev?.people, next?.people, PERSON_SPEC, (x, kind, changes, old) => {
      const person = x.person || old?.person || "";
      return { area, ref: "", person, personKey: personKey(person), kind, what: `Accordo ${x.role || "persona"}`, changes };
    }),
  ];
}

// ── Conto dello split: mese (acct:split:month:{m}) ───────────────────────────
export function diffSplitMonth(prev, next, config) {
  const area = "Conto dello split";
  const ref = monthLabel(next?.month || prev?.month);
  const teamName = new Map((config?.teams || []).map((t) => [t.id, t.name]));
  const out = [];
  const fx = diffFields(prev?.fx || {}, next?.fx || {}, [["Cambio $→€", (f) => txt(f.rate ? String(f.rate).replace(".", ",") : "")]]);
  if (fx.length) out.push({ area, ref, person: "", personKey: "", kind: "modificata", what: "Cambio del mese", changes: fx });
  if (Boolean(prev?.closed) !== Boolean(next?.closed)) out.push({ area, ref, person: "", personKey: "", kind: "modificata", what: next?.closed ? "Mese chiuso" : "Mese riaperto", changes: [{ label: "Stato", from: prev?.closed ? "chiuso" : "aperto", to: next?.closed ? "chiuso" : "aperto" }] });
  const ids = new Set([...Object.keys(prev?.teams || {}), ...Object.keys(next?.teams || {})]);
  for (const id of ids) {
    const ch = diffFields(prev?.teams?.[id] || {}, next?.teams?.[id] || {}, [
      ["Venduto", (v) => usdF(v.revenueUsd)], ["Da dove (venduto)", (v) => txt(v.revenueSource)],
      ["Operatori", (v) => usdF(v.chatterUsd)],
    ]);
    if (ch.length) out.push({ area, ref, person: "", personKey: "", kind: "modificata", what: `Team ${teamName.get(id) || id}`, changes: ch });
  }
  out.push(...diffById(prev?.extras, next?.extras, [["Voce", (x) => txt(x.label)], ["Persona", (x) => txt(x.person)], ["Team", (x) => txt(teamName.get(x.teamId) || (x.teamId ? x.teamId : "agenzia"))], ["Importo", (x) => eurF(x.eur)]],
    (x, kind, changes) => ({ area, ref, person: x.person || "", personKey: personKey(x.person || ""), kind, what: `Extra ${x.label || ""}`.trim(), changes })));
  return out;
}

// ── Registro spese (acct:split:expenses) ─────────────────────────────────────
export function diffExpenses(prevItems, nextItems, config) {
  const teamName = new Map((config?.teams || []).map((t) => [t.id, t.name]));
  const SPEC = [
    ["Fornitore", (x) => txt(x.vendor)], ["Cos'è", (x) => txt(x.what)], ["Categoria", (x) => txt(x.category)],
    ["Importo", (x) => (x.amount ? (x.currency === "USD" ? usdF(x.amount) : eurF(x.amount)) : "—")], ["Ogni quanto", (x) => txt(x.cadence)],
    ["Da", (x) => mon(x.from)], ["Fino a", (x) => mon(x.to)], ["Su chi", (x) => txt(x.teamId ? teamName.get(x.teamId) || x.teamId : "tutta l'azienda")],
    ["Divisione", (x) => (x.teamId && x.quotaMode === "accordo" ? "con la creator, secondo l'accordo" : `quota ${String(x.quota ?? 100).replace(".", ",")}%`)],
    ["Verificata", (x) => yes(x.confirmed)], ["Nota", (x) => txt(x.note)],
  ];
  return diffById(prevItems, nextItems, SPEC, (x, kind, changes) => ({ area: "Spese", ref: "", person: "", personKey: "", kind, what: `${x.vendor}${x.what ? ` · ${x.what}` : ""}`, changes }));
}

/** Un evento senza confronto (mese creato, eliminato…). */
export const eventEntry = (area, ref, what) => ({ area, ref, person: "", personKey: "", kind: "evento", what, changes: [] });

/** La voce riguarda questa persona? (anche le voci scritte prima di un cambio di nome) */
export function entryIsAbout(e, key) {
  if (!key) return false;
  if (e.personKey === key) return true;
  return (e.changes || []).some((c) => c.label === "Persona" && (personKey(c.from) === key || personKey(c.to) === key));
}

/** Compensi a collaborazioni: cambi del mese (pagato, extra, nota) per collaborazione. */
export function diffCollabOverrides(prev, next, m, people) {
  const ref = monthLabel(m);
  const byId = new Map((people || []).map((x) => [x.id, x]));
  const SPEC = [["Pagato", (o) => yes(o.paid)], ["Extra", (o) => txt((o.extras || []).map((x) => `${x.label || "extra"} ${eurF(x.eur)}`).join("; "))], ["Nota", (o) => txt(o.note)]];
  const out = [];
  for (const id of new Set([...Object.keys(prev || {}), ...Object.keys(next || {})])) {
    const ch = diffFields(prev?.[id] || {}, next?.[id] || {}, SPEC);
    if (!ch.length) continue;
    const d = byId.get(id) || {};
    out.push({ area: "Compensi team", ref, person: d.person || "", personKey: personKey(d.person || ""), kind: "modificata", what: [d.mansione || d.role, d.squadra].filter(Boolean).join(" · ") || "collaborazione", changes: ch });
  }
  return out;
}
