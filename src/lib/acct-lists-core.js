/**
 * Elenchi della Contabilità (02/12/2026, Nicholas: «le squadre devono essere decise prima quali sono»,
 * «anche le mansioni devono essere decise prima, se ci sarà una nuova mansione verrà aggiunta da uno
 * spazio apposito», «idem su "su chi lavora"»). Logica pura, test in tests/acct-lists.mjs.
 *
 * Tre elenchi: squadre (una per riga), mansioni (una per riga), su chi lavora (più voci per riga,
 * salvate nel campo testo `projects` separate da « · »). Le righe scelgono dagli elenchi; un valore
 * vecchio fuori elenco resta visibile («fuori elenco») finché non lo si sostituisce.
 */
import { MANSIONI, PROGETTI } from "./hr-fields.js";
import { personKey } from "./compensi-core.js";

export const LIST_KINDS = {
  squads: { label: "Squadre", field: "team", multi: false, help: "Il gruppo in cui sta la riga nella vista «Per squadra»." },
  roles: { label: "Mansioni", field: "mansione", multi: false, help: "Cosa fa la persona. Le stesse del CRM più quelle che servono ai compensi." },
  projects: { label: "Su chi lavora", field: "projects", multi: true, help: "Le creator (o «Interno») su cui lavora: si possono scegliere più voci." },
};
export const SEP = " · ";

const clean = (s) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, 120);
export const sameName = (a, b) => personKey(a) === personKey(b);

export function sanitizeLists(x) {
  const one = (arr) => {
    const out = [];
    for (const v of Array.isArray(arr) ? arr : []) {
      const n = clean(typeof v === "string" ? v : v?.name);
      if (n && !out.some((o) => sameName(o, n))) out.push(n);
    }
    return out.slice(0, 200);
  };
  return { squads: one(x?.squads), roles: one(x?.roles), projects: one(x?.projects) };
}

/** Proposta iniziale: mansioni e creator del CRM + le squadre già usate, con i nomi sistemati. */
export function seedLists(lines = []) {
  const fixSquad = { "giula ottorini": "Giulia Ottorini", "elisa vimercati": "Elisa Vimercati", alessandra: "Alessandra Sparagno" };
  const squads = [];
  for (const l of lines) {
    const t = clean(l.team);
    if (!t) continue;
    const n = fixSquad[personKey(t)] || t;
    if (!squads.some((s) => sameName(s, n))) squads.push(n);
  }
  const roles = [...MANSIONI.filter((m) => m !== "Chatter"), "Board", "General Manager", "Chatter Manager", "Formatore", "Potenziatore", "Account Manager Social", "Content Creator"];
  return sanitizeLists({ squads, roles, projects: PROGETTI });
}

/** Valori di una riga per un elenco (projects: più voci). */
export function lineValues(line, kind) {
  const v = clean(line?.[LIST_KINDS[kind].field]);
  if (!v) return [];
  return LIST_KINDS[kind].multi ? v.split(/\s*(?:·|,|\+|&|\s-\s)\s*/).map(clean).filter(Boolean) : [v];
}

/** Valori usati nelle righe ma assenti dall'elenco, con quante righe li usano. */
export function outOfList(lines, lists, kind) {
  const m = new Map();
  for (const l of lines || []) {
    for (const v of lineValues(l, kind)) {
      if ((lists?.[kind] || []).some((x) => sameName(x, v))) continue;
      const k = personKey(v);
      m.set(k, { value: m.get(k)?.value || v, n: (m.get(k)?.n || 0) + 1 });
    }
  }
  return [...m.values()].sort((a, b) => b.n - a.n);
}

/** Quante righe usano ogni voce (per non togliere una voce in uso). */
export function usage(lines, kind, value) {
  return (lines || []).filter((l) => lineValues(l, kind).some((v) => sameName(v, value))).length;
}

/**
 * Sostituisce un valore con un altro nelle righe (to vuoto = toglie la voce, solo per projects).
 * Ritorna le righe nuove; quelle non toccate restano identiche.
 */
export function replaceInLines(lines, kind, from, to) {
  const f = LIST_KINDS[kind].field;
  return (lines || []).map((l) => {
    const vals = lineValues(l, kind);
    if (!vals.some((v) => sameName(v, from))) return l;
    if (!LIST_KINDS[kind].multi) return { ...l, [f]: clean(to) };
    const next = [];
    for (const v of vals) {
      const n = sameName(v, from) ? clean(to) : v;
      if (n && !next.some((x) => sameName(x, n))) next.push(n);
    }
    return { ...l, [f]: next.join(SEP) };
  });
}
