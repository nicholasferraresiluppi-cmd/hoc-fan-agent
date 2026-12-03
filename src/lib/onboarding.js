// Onboarding guidato delle creator — store KV (logica pura in onboarding-core.js).
//
//   onb:template            modello in uso (JSON normalizzato)
//   onb:template:v:{n}      ogni versione salvata del modello (storico, mai cancellata)
//   onb:template:log        LIST {version, at, by, note} — ultime 50 versioni
//   onb:index               SET degli id degli onboarding
//   onb:i:{id}              onboarding di una creator (JSON)
//   onb:proposals           LIST JSON delle proposte «aggiungi al modello» (ultime 200)
//
// Le modifiche al modello valgono per gli onboarding NUOVI: quelli in corso
// restano sulla loro copia finché l'AM non sceglie «applica il modello».
import { kv } from "@vercel/kv";
import {
  defaultTemplate, defaultDecisions, normalizeTemplate, instantiate, applyOp, mergeTemplateIntoItem, summarize, quickCard,
  slug, clean, uniqueId, logEvent,
} from "@/lib/onboarding-core";
import { getLiveCreators, getLiveCreator } from "@/lib/live-creators-store";
import { personKey } from "@/lib/live-creators";

const T = "onb:template";
const TV = (n) => `onb:template:v:${n}`;
const TLOG = "onb:template:log";
const IDX = "onb:index";
const I = (id) => `onb:i:${id}`;
const PROP = "onb:proposals";
const parse = (x) => (typeof x === "string" ? JSON.parse(x) : x);

/** Giorno di oggi a Roma (scadenze = giorni di calendario italiani). */
export function romeToday(now = Date.now()) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Rome" }).format(new Date(now));
}

// ---------------------------------------------------------------- modello

export async function getTemplate() {
  const t = parse(await kv.get(T));
  if (!t || !Array.isArray(t.phases)) return defaultTemplate();
  // Modelli salvati prima delle «scelte di lancio» (3/12/2026): le prendono dal modello di partenza.
  if (!Array.isArray(t.decisions)) t.decisions = normalizeTemplate({ phases: [{ title: "x" }], decisions: defaultDecisions() }).template.decisions;
  return t;
}

export async function saveTemplate(raw, { by, note = "" } = {}) {
  const current = await getTemplate();
  const { template, problems } = normalizeTemplate(raw);
  if (problems.length) return { error: problems.join(" ") };
  template.version = (current.version || 1) + 1;
  template.updatedAt = new Date().toISOString();
  template.updatedBy = clean(by, 80);
  await kv.set(TV(template.version), template);
  await kv.set(T, template);
  await kv.lpush(TLOG, JSON.stringify({ version: template.version, at: template.updatedAt, by: template.updatedBy, note: clean(note, 200) }));
  await kv.ltrim(TLOG, 0, 49);
  return { template };
}

export async function templateLog() {
  const rows = (await kv.lrange(TLOG, 0, 49)) || [];
  return rows.map(parse);
}

// ---------------------------------------------------------------- onboarding per creator

export async function listItems() {
  const ids = (await kv.smembers(IDX)) || [];
  if (!ids.length) return [];
  const rows = await kv.mget(...ids.map(I));
  return rows.map(parse).filter(Boolean);
}

export async function getItem(id) {
  if (!id) return null;
  return parse(await kv.get(I(String(id).slice(0, 120))));
}

export async function createItem({ creatorName, creatorSlug = "", launchDate, by }) {
  const template = await getTemplate();
  const nowIso = new Date().toISOString();
  const ids = new Set((await kv.smembers(IDX)) || []);
  const id = uniqueId(slug(creatorName) || "creator", ids);
  const item = instantiate(template, { creatorName, launchDate, by, nowIso, id });
  item.creatorSlug = slug(creatorSlug);
  await kv.set(I(id), item);
  await kv.sadd(IDX, id);
  return item;
}

/** Applica una modifica (vedi applyOp) e salva. */
export async function updateItem(id, op, { by }) {
  const [template, item] = await Promise.all([getTemplate(), getItem(id)]);
  if (!item) return { error: "Onboarding non trovato", status: 404 };
  const nowIso = new Date().toISOString();
  let r;
  if (op?.type === "apply_template") r = mergeTemplateIntoItem(template, item, { by, nowIso });
  else if (op?.type === "link_creator") {
    const s = slug(op.creatorSlug);
    r = { item: logEvent({ ...item, creatorSlug: s }, { at: nowIso, by, action: s ? "collegata" : "scollegata", detail: s }) };
  } else r = applyOp(template, item, op, { by, nowIso });
  if (r.error) return { error: r.error, status: 400 };
  await kv.set(I(id), r.item);
  return { item: r.item, template };
}

export async function deleteItem(id) {
  await kv.del(I(id));
  await kv.srem(IDX, id);
}

export async function listSummaries() {
  const [template, items] = await Promise.all([getTemplate(), listItems()]);
  const today = romeToday();
  return items
    .map((it) => summarize(template, it, today))
    .sort((a, b) => (a.status === "archiviato") - (b.status === "archiviato") || a.daysToLaunch - b.daysToLaunch);
}

// ---------------------------------------------------------------- proposte al modello

export async function listProposals() {
  const rows = (await kv.lrange(PROP, 0, 199)) || [];
  return rows.map(parse);
}

export async function addProposal({ itemId, creatorName, phaseId, phaseTitle, title, by }) {
  const t = clean(title, 160);
  if (!t) return { error: "Proposta vuota" };
  const p = {
    id: `p${Date.now()}${Math.floor(Math.random() * 1000)}`,
    itemId: clean(itemId, 120), creatorName: clean(creatorName, 80),
    phaseId: clean(phaseId, 60), phaseTitle: clean(phaseTitle, 160),
    title: t, by: clean(by, 80), at: new Date().toISOString(), status: "aperta",
  };
  await kv.lpush(PROP, JSON.stringify(p));
  await kv.ltrim(PROP, 0, 199);
  return { proposal: p };
}

/** Accetta (aggiunge l'attività alla fase del modello) o scarta una proposta. */
export async function resolveProposal(id, { accept, by }) {
  const all = await listProposals();
  const idx = all.findIndex((p) => p.id === id);
  if (idx === -1) return { error: "Proposta non trovata" };
  const p = all[idx];
  if (p.status !== "aperta") return { error: "Proposta già chiusa" };
  let template;
  if (accept) {
    const cur = await getTemplate();
    const draft = structuredClone(cur);
    const ph = draft.phases.find((x) => x.id === p.phaseId) || draft.phases[0];
    ph.tasks.push({ title: p.title, owner: "AM", hint: `Proposta da ${p.by} (${p.creatorName})` });
    const r = await saveTemplate(draft, { by, note: `proposta accettata: ${p.title}` });
    if (r.error) return { error: r.error };
    template = r.template;
  }
  all[idx] = { ...p, status: accept ? "accettata" : "scartata", resolvedBy: clean(by, 80), resolvedAt: new Date().toISOString() };
  // riscrive la lista nello stesso ordine (è corta: max 200)
  await kv.del(PROP);
  if (all.length) await kv.rpush(PROP, ...all.map((x) => JSON.stringify(x)));
  return { proposal: all[idx], template };
}

// ---------------------------------------------------------------- scheda rapida per l'operatore

/**
 * Schede rapide per gli account (creator_id del magazzino) di un turno.
 * Abbinamento: onboarding collegato a una creator «live» (slug) → suoi account;
 * altrimenti per nome della persona. Solo onboarding attivi o lanciati.
 */
export async function quickCardsForAccounts(creatorIds) {
  const ids = new Set((creatorIds || []).map(String));
  if (!ids.size) return [];
  const [template, items, live] = await Promise.all([getTemplate(), listItems(), getLiveCreators().catch(() => [])]);
  const liveOf = new Map();
  for (const c of live) for (const a of c.accounts || []) liveOf.set(String(a.creator_id), c);
  const touched = [...ids].map((id) => liveOf.get(id)).filter(Boolean);
  const out = [];
  for (const it of items) {
    if (!["attivo", "lanciato"].includes(it.status)) continue;
    let match = null;
    if (it.creatorSlug) {
      const lc = touched.find((c) => c.slug === it.creatorSlug) || (await getLiveCreator(it.creatorSlug).catch(() => null));
      if (lc && (lc.accounts || []).some((a) => ids.has(String(a.creator_id)))) match = lc;
    }
    if (!match) match = touched.find((c) => personKey(c.name) === personKey(it.creatorName)) || null;
    if (!match) continue;
    const card = quickCard(template, it);
    if (!card.ready) continue; // una scheda a metà confonde più di nessuna scheda
    out.push({
      id: it.id,
      creatorName: it.creatorName,
      accountIds: (match.accounts || []).map((a) => String(a.creator_id)),
      card: { chiE: card.chiE, profilo: card.profilo, vendere: card.vendere, maiPromettere: card.maiPromettere, priorita: card.priorita, prezzi: card.prezzi, aiuto: card.aiuto },
    });
  }
  return out;
}
