/**
 * Collaborazioni: un solo elenco per Compensi team e Conto dello split (02/12/2026, Nicholas:
 * «abbiamo questa collaborazione attiva con questa persona e fino a quando non si entra e si toglie
 * la persona, si ripresenta anche il mese dopo. Vorrei che sia una roba lineare»).
 *
 * La collaborazione = un accordo del Conto dello split (acct:split:config → people): persona,
 * mansione, squadra, su chi lavora (team), fisso / minimo / percentuale, da – fino a. Vale ogni mese
 * finché non ha «fino a». Se l'accordo cambia, si chiude quello vecchio e se ne apre uno nuovo dal
 * mese del cambio (i mesi prima restano com'erano).
 *
 * Un mese dei compensi dal COLLAB_FROM in poi NON è più una copia del mese prima: è l'elenco delle
 * collaborazioni attive quel mese, con i costi calcolati come nel Conto (stessa funzione), più le
 * sole cose di quel mese salvate a parte per collaborazione: pagato, extra, nota.
 * I mesi prima (settembre, importato dal foglio) restano com'erano: righe salvate.
 * Logica pura, test in tests/collab.mjs.
 */
import { computeSplitMonth, activeIn } from "./split-core.js";
import { aggregateLines, prevMonthId, toNumber } from "./compensi-core.js";
import { dealHow } from "./spese-core.js";
import { SEP } from "./acct-lists-core.js";

export const COLLAB_FROM = "2026-11";
export const isCollabMonth = (m) => typeof m === "string" && m >= COLLAB_FROM;

const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const str = (v, max = 200) => String(v ?? "").slice(0, max).trim();

/** Le cose di un mese per una collaborazione: { paid, extras:[{label, eur}], note }. */
export function sanitizeOverrides(o) {
  const out = {};
  for (const [id, v] of Object.entries(o && typeof o === "object" ? o : {}).slice(0, 600)) {
    if (!/^[a-z0-9_-]{4,40}$/i.test(id)) continue;
    const extras = (Array.isArray(v?.extras) ? v.extras : []).slice(0, 10)
      .map((x) => ({ label: str(x?.label, 120), eur: round2(toNumber(x?.eur)) })).filter((x) => x.label || x.eur);
    const note = str(v?.note, 500);
    const paid = Boolean(v?.paid);
    if (paid || extras.length || note) out[id] = { paid, extras, note };
  }
  return out;
}

/**
 * Il mese dei compensi dalle collaborazioni.
 * @param config    accordi (teams, people)
 * @param splitDoc  mese del Conto dello split (venduto, cambio) — può mancare: valgono fissi e minimi
 * @param overrides { [dealId]: { paid, extras, note } }
 */
export function collabMonth(config, splitDoc, overrides, m) {
  const calc = computeSplitMonth(config, { teams: {}, extras: [], ...(splitDoc || {}), month: m });
  const teamName = new Map((config?.teams || []).map((t) => [t.id, t.name]));
  const lines = calc.deals.map((d) => {
    const o = overrides?.[d.id] || {};
    const extras = o.extras || [];
    const extrasEur = round2(extras.reduce((s, x) => s + toNumber(x.eur), 0));
    const pct = (d.tiers || []).length > 0;
    const applied = pct ? (d.cost.minApplied ? "minimo" : d.cost.commissionEur > 0 ? "variabile" : d.fixedEur ? "fisso" : "nessuno") : d.fixedEur || d.min ? (d.min && !d.fixedEur ? "minimo" : "fisso") : "nessuno";
    const baseEur = round2(d.cost.eur);
    return {
      id: d.id, dealId: d.id, deal: d,
      person: d.person || "(da assegnare)",
      mansione: d.mansione || d.role || "",
      role: d.role || "",
      team: d.squadra || teamName.get(d.teamIds?.[0]) || "Senza squadra",
      projects: (d.teamIds || []).map((i) => teamName.get(i) || "?").join(SEP),
      method: pct ? "gamification" : "fisso",
      fixedEur: d.fixedEur,
      paid: Boolean(o.paid), extras, note: o.note || "",
      calc: { baseEur, extrasEur, totalEur: round2(baseEur + extrasEur), applied, detail: { problems: d.cost.problems || [], how: dealHow(d, calc.fx) } },
    };
  });
  return { ...aggregateLines(lines), fx: calc.fx, split: calc };
}

const MONEY_KEYS = ["fixedEur", "min", "minCur", "pctText", "capUsd", "teamIds", "alloc"];
const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

/**
 * Salva la modifica di una collaborazione vista dal mese `m`.
 * - Se cambiano i soldi (fisso, minimo, percentuale, team) e l'accordo valeva già prima di `m`:
 *   quello vecchio finisce il mese prima, quello nuovo parte da `m` (i mesi passati non cambiano).
 * - Altrimenti (nome, mansione, squadra, nota, o accordo che parte proprio da `m`) si corregge com'è.
 * @returns nuova lista people
 */
export function applyCollabEdit(people, edited, m, newId) {
  const list = people || [];
  const old = list.find((x) => x.id === edited.id);
  if (!old) return [...list, { ...edited, id: edited.id || newId(), from: edited.from || m }];
  const moneyChanged = MONEY_KEYS.some((k) => !same(old[k], edited[k]));
  const startedBefore = !old.from || old.from < m;
  if (moneyChanged && startedBefore) {
    const closed = { ...old, to: prevMonthId(m) };
    const next = { ...edited, id: newId(), from: m, to: old.to && old.to >= m ? old.to : null };
    return list.flatMap((x) => (x.id === old.id ? [closed, next] : [x]));
  }
  return list.map((x) => (x.id === old.id ? { ...edited } : x));
}

/** Fine collaborazione: l'ultimo mese in cui conta è `lastMonth`. */
export function endCollab(people, id, lastMonth) {
  return (people || []).map((x) => (x.id === id ? { ...x, to: lastMonth } : x));
}

/** Collaborazioni attive in un mese (per contare e per i controlli). */
export const activeCollabs = (config, m) => (config?.people || []).filter((x) => activeIn(x, m));
