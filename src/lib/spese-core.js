/**
 * Spese dell'impresa + Quadro (18/11/2026, Nicholas: «vorrei un quadro molto chiaro delle spese,
 * dei deal delle varie persone e creator, così da avere ampia visione su tutti i costi aziendali»).
 * Perimetro deciso da Nicholas: il SUO split.
 *
 * Il Conto dello split (split-core) sa già quanto entra dagli accordi creator e quanto costano le
 * persone e gli operatori. Mancavano le spese che non sono persone: software, servizi tecnici, AI,
 * pubblicità, consulenti, banca. Qui:
 *  - una SPESA è una voce del registro: fornitore, importo, valuta, ogni quanto (mese / anno / una
 *    tantum), da quando a quando, su quale creator pesa ("" = generale), che quota tocca allo split
 *    (una spesa in comune con tutta HOC — es. ClickUp — pesa solo per la parte nostra).
 *  - per ogni mese: mensile = importo pieno; annuale = un dodicesimo per mese (rateo: quanto costa
 *    davvero al mese, non quando esce il bonifico); una tantum = tutto nel mese di `from`.
 *  - il QUADRO di un mese = il netto del Conto (fee − persone − operatori − extra) − spese = UTILE.
 *  - MARKETING diviso con la creator (02/12/2026, Nicholas: «le spese marketing di solito vengono
 *    suddivise in base alla percentuale che abbiamo con la modella»): una spesa su un team con
 *    quotaMode "accordo" pesa per la NOSTRA percentuale dell'accordo di quel mese (con gli scaglioni,
 *    quella effettiva); il resto è della creator. Default "accordo" per «Pubblicità e promozione»
 *    su un team, "fissa" (campo quota) per tutto il resto.
 *  - SCHEDE PER TEAM (02/12/2026): ogni creator = un riquadro completo (vende, a noi, persone,
 *    operatori, spese, resta); tutto ciò che non sta su una creator (Academy, MB/Finance, persone
 *    senza team, spese generali, extra d'agenzia) = «Tutta l'azienda». Somma dei team − tutta
 *    l'azienda = utile (testato).
 * Logica pura, testata in tests/spese.mjs.
 */
import { computeSplitMonth, activeIn, monthState } from "./split-core.js";
import { isMonthId, toNumber, monthLabel, normalizeTiers } from "./compensi-core.js";

const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const str = (v, max = 200) => String(v ?? "").slice(0, max).trim();
const okId = (v) => /^[a-z0-9_-]{4,40}$/i.test(v || "");
const optMonth = (v) => (isMonthId(v) ? v : null);
const fmtEur = (n) => new Intl.NumberFormat("it-IT", { style: "currency", currency: "EUR", maximumFractionDigits: 0, useGrouping: "always" }).format(n || 0);
const fmtUsd = (n) => `${new Intl.NumberFormat("it-IT", { maximumFractionDigits: 0, useGrouping: "always" }).format(n || 0)} $`;
const fmtPct = (f) => `${(Math.round((f || 0) * 10000) / 100).toLocaleString("it-IT")}%`;
export const fmtFx = (fx) => (fx > 0 ? fx.toLocaleString("it-IT", { minimumFractionDigits: 2, maximumFractionDigits: 4 }) : "?");

/**
 * Come si arriva al costo di un accordo persona, in parole (02/12/2026, Nicholas: «alcuni hanno i deal in
 * euro, altri collegati alla revenue della modella vanno convertiti»). `d` = accordo calcolato da
 * computeSplitMonth (con cost e baseUsd), `fx` = cambio del mese. Es.:
 *  «fisso 2.000 €» · «2% di 117.054 $ × 0,89 = 2.090 €» · «vale il minimo 2.500 € (il 2% di 90.000 $ × 0,89 fa 1.602 €)».
 */
export function dealHow(d, fx) {
  const c = d?.cost || {};
  const tiers = d?.tiers || [];
  const fixed = Number(d?.fixedEur) || 0;
  const minRaw = Number(d?.min) || 0;
  const minStr = d?.minCur === "USD" ? `${fmtUsd(minRaw)} × ${fmtFx(fx)} = ${fmtEur(c.minEur)}` : fmtEur(minRaw);
  const parts = [];
  if (fixed) parts.push(`fisso ${fmtEur(fixed)}`);
  if (tiers.length) {
    const base = d.capUsd > 0 ? Math.min(Number(d.baseUsd) || 0, d.capUsd) : Number(d.baseUsd) || 0;
    const nTeams = (d.parts || []).length;
    const on = `${fmtUsd(base)}${d.capUsd > 0 && Number(d.baseUsd) > d.capUsd ? " (tetto)" : ""}${nTeams > 1 ? ` di venduto dei suoi ${nTeams} team` : ""}`;
    const first = Math.min(...tiers.map((t) => Number(t.fromUsd) || 0));
    if (!(c.pct > 0)) {
      const why = `la percentuale parte sopra ${fmtUsd(first)}, con ${on} non scatta`;
      parts.push(minRaw ? `vale il minimo ${minStr} (${why})` : `0 € (${why})`);
    } else {
      const comm = `${fmtPct(c.pct)} di ${on} × ${fmtFx(fx)}`;
      if (c.minApplied) parts.push(`vale il minimo ${minStr} (il ${comm} farebbe ${fmtEur(c.commissionEur)})`);
      else parts.push(`${comm} = ${fmtEur(c.commissionEur)}${minRaw ? ` (sopra il minimo di ${minStr})` : ""}`);
    }
  } else if (minRaw) parts.push(`minimo ${minStr}`);
  return parts.join(" + ") || "accordo da impostare";
}

export const CATEGORIES = [
  "Software e abbonamenti",
  "Tecnologia e dati",
  "Intelligenza artificiale",
  "Pubblicità e promozione",
  "Consulenti e legali",
  "Banca e pagamenti",
  "Contenuti e produzione",
  "Altro",
];
export const CADENCES = { mese: "ogni mese", anno: "ogni anno", una_tantum: "una volta" };
export const MARKETING = "Pubblicità e promozione";
/** fissa = conta il campo quota · accordo = la nostra % dell'accordo con la creator (solo su un team) */
export const QUOTA_MODES = { fissa: "quota fissa", accordo: "divisa con la creator secondo l'accordo" };

export function sanitizeExpense(x, newId) {
  const quota = x?.quota === null || x?.quota === undefined || x?.quota === "" ? 100 : toNumber(x.quota);
  return {
    id: okId(x?.id) ? x.id : newId(),
    vendor: str(x?.vendor, 120),
    what: str(x?.what, 200),
    category: CATEGORIES.includes(x?.category) ? x.category : "Altro",
    amount: round2(toNumber(x?.amount)),
    currency: x?.currency === "USD" ? "USD" : "EUR",
    cadence: Object.hasOwn(CADENCES, x?.cadence) ? x.cadence : "mese",
    from: optMonth(x?.from), to: optMonth(x?.to),
    teamId: okId(x?.teamId) ? x.teamId : "",                  // "" = generale (nessuna creator)
    quota: Math.min(100, Math.max(0, round2(quota))),         // % a carico dello split
    quotaMode: Object.hasOwn(QUOTA_MODES, x?.quotaMode) ? x.quotaMode : (x?.category === MARKETING && okId(x?.teamId) ? "accordo" : "fissa"),
    company: str(x?.company, 80),                             // società che paga/intesta
    payer: str(x?.payer, 80),                                 // chi la paga in pratica (Asja, carta …)
    confirmed: Boolean(x?.confirmed),                         // false = importo o voce da confermare
    note: str(x?.note, 500),
    source: str(x?.source, 300),                              // dove l'abbiamo trovata (ricevuta, fattura…)
  };
}

export function sanitizeExpenses(items, newId) {
  return (Array.isArray(items) ? items : []).slice(0, 400).map((x) => sanitizeExpense(x, newId)).filter((x) => x.vendor || x.what);
}

/**
 * Quanto pesa una spesa nel mese `m`, in euro, già per la quota dello split.
 * `teamPct` = { [teamId]: frazione dell'accordo con la creator nel mese } per le spese "accordo".
 */
export function expenseInMonth(x, m, fx, teamPct = {}) {
  const problems = [];
  let gross = 0;
  if (x.cadence === "una_tantum") {
    if (!x.from) problems.push("manca il mese della spesa");
    else if (x.from === m) gross = x.amount;
  } else if (activeIn(x, m)) {
    gross = x.cadence === "anno" ? x.amount / 12 : x.amount;
  }
  if (!gross) return { eur: 0, active: false, problems };
  if (x.currency === "USD" && !(fx > 0)) problems.push("manca il cambio");
  const eurFull = x.currency === "USD" ? (fx > 0 ? gross * fx : 0) : gross;
  let quotaUsed = x.quota;
  const byDeal = x.quotaMode === "accordo" && x.teamId;
  if (byDeal) {
    const p = teamPct[x.teamId];
    if (p > 0) quotaUsed = round2(p * 100);
    else problems.push("manca la percentuale con la creator: conta la quota fissa");
  }
  return { eur: round2(eurFull * (quotaUsed / 100)), eurFull: round2(eurFull), quotaUsed, byDeal: Boolean(byDeal && teamPct[x.teamId] > 0), active: true, problems };
}

/** Le spese del mese, per categoria e per team. */
export function computeExpensesMonth(items, m, fx, teamPct = {}) {
  const lines = [];
  for (const x of items || []) {
    const r = expenseInMonth(x, m, fx, teamPct);
    if (r.active) lines.push({ ...x, ...r });
  }
  const byCategory = new Map();
  const byTeam = {};
  for (const l of lines) {
    byCategory.set(l.category, round2((byCategory.get(l.category) || 0) + l.eur));
    const k = l.teamId || "";
    byTeam[k] = round2((byTeam[k] || 0) + l.eur);
  }
  return {
    lines: lines.sort((a, b) => b.eur - a.eur),
    totalEur: round2(lines.reduce((s, l) => s + l.eur, 0)),
    byCategory: [...byCategory.entries()].map(([category, eur]) => ({ category, eur })).sort((a, b) => b.eur - a.eur),
    byTeam,
    toConfirm: lines.filter((l) => !l.confirmed).length,
  };
}

/** Ruolo libero dell'accordo → gruppo leggibile per «dove vanno i soldi». */
export function roleGroup(role) {
  const r = String(role || "").toLowerCase();
  if (/sales manager|chatter manager/.test(r)) return "Sales manager";
  if (/smm|social|publisher|editor|adv/.test(r)) return "Social e contenuti";
  if (/formazion|formator|potenziator|colloqui/.test(r)) return "Formazione";
  return "Struttura e altri";
}

/**
 * Il quadro di più mesi.
 * @param config   accordi dello split { teams, people }
 * @param monthDocs { [YYYY-MM]: doc del mese del Conto }
 * @param expenses  registro spese (sanitizzato)
 * @param today     "YYYY-MM-DD" (iniettato: deterministico nei test)
 */
export function computeQuadro(config, monthDocs, expenses, today) {
  const curMonth = String(today || "").slice(0, 7);
  const ids = Object.keys(monthDocs || {}).filter(isMonthId).sort();
  let lastFx = null;
  const months = ids.map((m) => {
    const doc = monthDocs[m];
    const calc = computeSplitMonth(config, { ...doc, month: m });
    const fx = calc.fx || lastFx;
    if (calc.fx) lastFx = calc.fx;
    // la nostra % con ogni creator nel mese (scaglioni: quella effettiva; venduto zero: il primo scaglione)
    const teamPct = {};
    for (const t of calc.teams) if (t.creator) teamPct[t.id] = t.feePct > 0 ? t.feePct : normalizeTiers(t.tiers)[0]?.pct || 0;
    const exp = computeExpensesMonth(expenses, m, fx, teamPct);
    const staffByGroup = new Map();
    for (const d of calc.deals) staffByGroup.set(roleGroup(d.role), round2((staffByGroup.get(roleGroup(d.role)) || 0) + d.cost.eur));
    const T = calc.totals;
    const utileEur = round2(T.netEur - exp.totalEur);
    // Per creator: netto del conto meno le spese che pesano su quella creator.
    const nameOf = new Map(calc.teams.map((t) => [t.id, t.name]));
    const creators = calc.teams.filter((t) => t.creator).map((t) => {
      const speseEur = exp.byTeam[t.id] || 0;
      return {
        id: t.id, name: t.name, manager: t.manager, revenueUsd: t.revenueUsd, feeEur: t.feeEur, costEur: round2(t.costEur + speseEur), speseEur, utileEur: round2(t.netEur - speseEur), problems: t.problems,
        // il riquadro del team: chi c'è sotto e cosa pesa
        feePct: teamPct[t.id] || 0,
        staffEur: t.staffEur, chatterEur: t.chatterEur, chatterCount: (t.chatterBuste || []).length, extras: t.extras, extrasEur: t.extrasEur,
        people: groupPeople(t.members, nameOf, t.id, calc.fx),
        spese: exp.lines.filter((l) => l.teamId === t.id),
      };
    }).sort((a, b) => b.utileEur - a.utileEur);
    // tutta l'azienda: ciò che non sta su una creator (team di struttura, persone senza team, spese generali, extra d'agenzia)
    const cardIds = new Set(creators.map((c) => c.id));
    const struct = calc.teams.filter((t) => !t.creator);
    const company = {
      people: [
        ...struct.flatMap((t) => groupPeople(t.members, nameOf, t.id, calc.fx).map((p) => ({ ...p, area: t.name }))),
        ...groupPeople(calc.orphans.map((d) => ({ person: d.person, role: d.role, eur: d.cost.eur, share: 1, deal: d })), nameOf, "", calc.fx).map((p) => ({ ...p, area: "senza team" })),
      ].sort((a, b) => b.eur - a.eur),
      chatterEur: round2(struct.reduce((s, t) => s + t.chatterEur, 0)),
      extras: [...calc.agencyExtras, ...struct.flatMap((t) => t.extras)],
      spese: exp.lines.filter((l) => !cardIds.has(l.teamId)),
    };
    company.staffEur = round2(company.people.reduce((s, p) => s + p.eur, 0));
    company.extrasEur = round2(company.extras.reduce((s, x) => s + toNumber(x.eur), 0));
    company.speseEur = round2(company.spese.reduce((s, l) => s + l.eur, 0));
    company.totalEur = round2(company.staffEur + company.chatterEur + company.extrasEur + company.speseEur - struct.reduce((s, t) => s + t.feeEur, 0));
    return {
      month: m,
      partial: m >= curMonth,
      state: monthState(doc, m, today),
      fx,
      fxSource: calc.fx ? doc?.fx?.source || "inserito a mano" : fx ? "cambio del mese mancante: per le spese si usa l'ultimo noto" : "",
      revenueUsd: T.revenueUsd,
      feeEur: T.feeEur,
      staffEur: T.staffEur,
      chatterEur: T.chatterEur,
      extrasEur: T.extrasEur,
      speseEur: exp.totalEur,
      costEur: round2(T.costEur + exp.totalEur),
      netContoEur: T.netEur,
      utileEur,
      marginPct: T.feeEur > 0 ? utileEur / T.feeEur : null,
      problems: T.problems,
      staffByGroup: [...staffByGroup.entries()].map(([group, eur]) => ({ group, eur })).sort((a, b) => b.eur - a.eur),
      expenses: exp,
      creators,
      company,
      calc,
    };
  });
  return { months, missing: missingMonths(ids, curMonth) };
}

/** Le persone di un team, una riga per persona (più accordi sommati), con gli altri team su cui sono divise. */
function groupPeople(members, nameOf, teamId, fx) {
  const by = new Map();
  for (const x of members || []) {
    const k = String(x.person || "").trim().toLowerCase() || `—${x.role}`;
    if (!by.has(k)) by.set(k, { person: x.person || "(da assegnare)", roles: [], eur: 0, others: new Set(), hows: [] });
    const p = by.get(k);
    if (x.role && !p.roles.includes(x.role)) p.roles.push(x.role);
    p.eur = round2(p.eur + x.eur);
    if (x.deal) p.hows.push(dealHow(x.deal, fx) + (x.share < 1 ? ` → su questo team ${Math.round(x.share * 100)}% = ${fmtEur(x.eur)}` : ""));
    for (const part of x.deal?.parts || []) if (part.teamId !== teamId) p.others.add(nameOf.get(part.teamId) || "?");
  }
  return [...by.values()].map((p) => ({ ...p, others: [...p.others] })).sort((a, b) => b.eur - a.eur);
}

/** Mesi che mancano tra il primo registrato e il mese in corso (compreso). */
export function missingMonths(ids, curMonth) {
  if (!ids.length || !isMonthId(curMonth)) return [];
  const have = new Set(ids);
  const out = [];
  let [y, mo] = ids[0].split("-").map(Number);
  for (let i = 0; i < 60; i++) {
    const m = `${y}-${String(mo).padStart(2, "0")}`;
    if (m > curMonth) break;
    if (!have.has(m)) out.push(m);
    mo++; if (mo > 12) { mo = 1; y++; }
  }
  return out;
}

/** Dove vanno i soldi di un mese del quadro: righe in euro, dalla più grande. */
export function moneyFlow(qm) {
  if (!qm) return [];
  const rows = [
    ...qm.staffByGroup.map((g) => ({ key: `p:${g.group}`, kind: "Persone", label: g.group, eur: g.eur })),
    { key: "chatter", kind: "Operatori", label: "Operatori in chat", eur: qm.chatterEur },
    ...qm.expenses.byCategory.map((c) => ({ key: `s:${c.category}`, kind: "Spese", label: c.category, eur: c.eur })),
  ];
  if (qm.extrasEur) rows.push({ key: "extra", kind: "Extra", label: "Extra del mese", eur: qm.extrasEur });
  return rows.filter((r) => r.eur > 0).map((r) => ({ ...r, share: qm.feeEur > 0 ? r.eur / qm.feeEur : null })).sort((a, b) => b.eur - a.eur);
}

/**
 * «Da sistemare»: incoerenze e cose aperte, ciascuna con il perché. Solo controlli
 * deterministici sui dati, niente giudizi.
 */
export function quadroChecks(config, quadro, expenses, today) {
  const out = [];
  const curMonth = String(today || "").slice(0, 7);
  const teamName = new Map((config?.teams || []).map((t) => [t.id, t.name]));
  if (quadro.missing.length) out.push({ id: "mesi", kind: "Mesi", title: `${quadro.missing.length === 1 ? "Manca un mese" : `Mancano ${quadro.missing.length} mesi`} nel conto`, detail: `${quadro.missing.map(monthLabel).join(", ")}: senza il mese chiuso, il quadro non sa quanto è entrato e quanto è costato.` });
  for (const d of config?.people || []) {
    if (d.to && d.to < curMonth) continue;
    if (/sales manager/i.test(d.role || "") && Number(d.fixedEur) > 0 && (d.tiers?.length || 0) > 0) {
      out.push({ id: `sm:${d.id}`, kind: "Accordi", title: `${d.person || "(da assegnare)"}: fisso e percentuale si sommano`, detail: `Accordo «${d.role}»: ${fmtEur(d.fixedEur)} fissi + percentuale. La regola dei sales manager è «vale il più alto tra minimo e percentuale», mai la somma.` });
    }
    if (!d.person) out.push({ id: `np:${d.id}`, kind: "Accordi", title: `Accordo «${d.role || "senza ruolo"}» senza persona`, detail: `Su ${(d.teamIds || []).map((i) => teamName.get(i) || "?").join(" + ") || "agenzia"}: conta nei costi ma non si sa chi lo prende.` });
  }
  for (const t of config?.teams || []) {
    if (t.creator && !(t.tiers?.length) && !(t.to && t.to < curMonth)) out.push({ id: `deal:${t.id}`, kind: "Accordi", title: `${t.name}: accordo con la creator non impostato`, detail: "Senza accordo la fee conta zero e il team sembra in perdita." });
  }
  const closed = [...quadro.months].reverse().find((m) => !m.partial);
  if (closed) {
    for (const c of closed.creators) if (c.utileEur < 0 && !c.problems.length) out.push({ id: `loss:${c.id}`, kind: "Creator", title: `${c.name} è in perdita a ${monthLabel(closed.month)}`, detail: `Entra ${fmtEur(c.feeEur)}, costa ${fmtEur(c.costEur)}: ${fmtEur(c.utileEur)}.` });
  }
  const toConfirm = (expenses || []).filter((x) => !x.confirmed && !(x.to && x.to < curMonth));
  if (toConfirm.length) out.push({ id: "spese", kind: "Spese", title: `${toConfirm.length} ${toConfirm.length === 1 ? "spesa da confermare" : "spese da confermare"}`, detail: (() => { const v = [...new Set(toConfirm.map((x) => x.vendor))]; return v.slice(0, 8).join(", ") + (v.length > 8 ? "…" : "") + ": importo o quota non verificati."; })() });
  const shared = (expenses || []).filter((x) => x.quota === 100 && /comune|tutta hoc/i.test(x.note || ""));
  for (const x of shared) out.push({ id: `quota:${x.id}`, kind: "Spese", title: `${x.vendor}: spesa in comune contata al 100%`, detail: "La nota dice che è in comune con tutta HOC: va messa la quota dello split." });
  return out;
}
