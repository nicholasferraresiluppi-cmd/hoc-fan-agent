/**
 * Elenchi della Contabilità — salvataggio (02/12/2026). Logica in acct-lists-core.js.
 * KV `acct:lists` CIFRATO: { rev, squads, roles, projects, updatedAt, updatedBy }.
 * Finché non si salva la prima volta, gli elenchi sono una PROPOSTA (seedLists) costruita dalle righe.
 */
import { kv } from "@vercel/kv";
import { sealJson, openJson } from "@/lib/compensi-crypto";
import { listMonths, getMonth, saveMonth, ConflictError } from "@/lib/compensi";
import { monthLabel } from "@/lib/compensi-core";
import { sanitizeLists, seedLists, replaceInLines, LIST_KINDS } from "@/lib/acct-lists-core";
import { logChanges } from "@/lib/acct-changes";
import { diffCompensiMonth, diffSplitConfig } from "@/lib/acct-changes-core";
import { getSplitConfig, saveSplitConfig } from "@/lib/split";
import { sameName } from "@/lib/acct-lists-core";

const P = process.env.ACCOUNTING_KV_PREFIX || "acct";
const K = `${P}:lists`;

export async function getLists() {
  const raw = await kv.get(K);
  if (raw) return { ...openJson(raw, K), seeded: false };
  const months = await listMonths();
  const latest = months[0] ? await getMonth(months[0]) : null;
  return { rev: 0, ...seedLists(latest?.lines || []), seeded: true };
}

export async function saveLists(input, { by, expectRev = null }) {
  const raw = await kv.get(K);
  const cur = raw ? openJson(raw, K) : { rev: 0, squads: [], roles: [], projects: [] };
  if (expectRev !== null && Number(expectRev) !== Number(cur.rev || 0)) throw new ConflictError("Qualcun altro ha cambiato gli elenchi nel frattempo: ricarica la pagina.");
  const doc = { rev: (cur.rev || 0) + 1, ...sanitizeLists(input), updatedAt: Date.now(), updatedBy: by || null };
  await kv.set(K, sealJson(doc, K));
  const entries = [];
  for (const [kind, { label }] of Object.entries(LIST_KINDS)) {
    const before = cur[kind] || [], after = doc[kind];
    for (const v of after) if (!before.includes(v)) entries.push({ area: "Elenchi", ref: label, person: "", personKey: "", kind: "aggiunta", what: `${label}: ${v}`, changes: [{ label: "Voce", from: "—", to: v }] });
    for (const v of before) if (!after.includes(v)) entries.push({ area: "Elenchi", ref: label, person: "", personKey: "", kind: "tolta", what: `${label}: ${v}`, changes: [{ label: "Voce", from: v, to: "—" }] });
  }
  await logChanges(entries, by);
  return { ...doc, seeded: false };
}

/** Sostituisce un valore nelle righe di TUTTI i mesi dei compensi (es. «Giula ottorini» → «Giulia Ottorini»). */
export async function replaceValue(kind, from, to, { by, owner = false }) {
  if (!LIST_KINDS[kind]) throw new Error("elenco sconosciuto");
  let lines = 0;
  const months = [];
  for (const m of await listMonths()) {
    const prev = await getMonth(m);
    const nextLines = replaceInLines(prev.lines, kind, from, to);
    const changed = nextLines.filter((l, i) => l !== prev.lines[i]).length;
    if (!changed) continue;
    const doc = await saveMonth(m, { ...prev, lines: nextLines }, { by });
    await logChanges(diffCompensiMonth(prev, doc), by);
    lines += changed; months.push(monthLabel(m));
  }
  // collaborazioni (accordi): squadra e mansione stanno lì (le cambia solo il titolare, come nel Conto)
  const field = { squads: "squadra", roles: "mansione" }[kind];
  if (field && owner) {
    const cfg = await getSplitConfig();
    const hit = (cfg.people || []).filter((x) => x[field] && sameName(x[field], from));
    if (hit.length) {
      const saved = await saveSplitConfig({ ...cfg, people: cfg.people.map((x) => (hit.includes(x) ? { ...x, [field]: String(to || "").trim() } : x)) }, { by });
      await logChanges(diffSplitConfig(cfg, saved), by);
      lines += hit.length; months.push("collaborazioni");
    }
  }
  return { lines, months };
}
