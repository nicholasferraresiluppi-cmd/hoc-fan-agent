/**
 * «Porta un amico» — lato server del programma referral (26/10/2026).
 * Regole e calcoli in referral-core.js (puro). Qui: KV, venduto Infloww, viste.
 *
 * KV (namespace isolato `referral:*`, HASH = una scrittura per voce, niente
 * documento unico che due persone si sovrascrivono):
 *   referral:referrers  HASH id → referente {name, email, phone, note, userId?}
 *   referral:recruits   HASH id → persona portata {referrerId, name, date degli step…}
 *   referral:stories    HASH id → storie Instagram {referrerId, sentAt?, chosen?, agreedAt?, publishedAt[], views?}
 *   referral:paid       HASH chiave voce → pagamento congelato {amountEur, amountUsd, paidAt, by}
 *   referral:sales:{YYYY-MM}  venduto Infloww del mese per nome {builtAt, map} (piccolo)
 *   referral:shifts:{YYYY-MM} date dei turni iniziati per nome, da CreatorsPro {builtAt, map}
 *   referral:fx         HASH mese → cambio dollaro→euro inserito dall'HR
 *   referral:audit      LIST cap 500 — chi ha fatto cosa
 *
 * Il venduto si legge da `ops_kpi:monthly:{mese}` (~360 KB) UNA volta per
 * import: la mappa {nome: venduto} si ricostruisce solo se l'import di quel
 * mese è più recente della mappa (lezione banda KV 4/10/2026).
 */
import { kv } from "@vercel/kv";
import { randomBytes } from "node:crypto";
import {
  REFERRAL_RULES, inCampaign, contactDay, validateReferrer, validateRecruit, validateStory, findDuplicateRecruit, otherCrmEmails, storyItems, countedDates, storyViews, reachPct, normIgHandle,
  recruitMilestones, storyMilestone, storyStage, recruitSteps, summarize, referrerView, withCrm, withFirstShift, firstShiftSearchFrom,
  salesFor, monthsSince, normEmail, normName, shiftDatesFromWages, parseFx, addMonths, recruitMetrics, buildDashboard, buildPayslips, hrInbox, linkTodo,
} from "@/lib/referral-core";
import { getMonthSales } from "@/lib/infloww-month-sales";
import { getOperatorLinks } from "@/lib/person-operator";

const K = {
  referrers: "referral:referrers",
  recruits: "referral:recruits",
  stories: "referral:stories",
  paid: "referral:paid",
  audit: "referral:audit",
  fx: "referral:fx",
  shifts: (m) => `referral:shifts:${m}`,
  inbox: "referral:inbox",
};

const newId = (p) => `${p}_${randomBytes(6).toString("hex")}`;
const todayRome = (now = Date.now()) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Rome" }).format(new Date(now));

function parse(v) {
  if (v == null) return null;
  if (typeof v === "object") return v;
  try { return JSON.parse(v); } catch { return null; }
}
async function readHash(key) {
  const h = (await kv.hgetall(key)) || {};
  return Object.entries(h).map(([id, v]) => {
    const o = parse(v);
    return o ? { ...o, id } : null;
  }).filter(Boolean);
}
async function readOne(key, id) {
  const v = await kv.hget(key, id);
  const o = parse(v);
  return o ? { ...o, id } : null;
}
const writeOne = (key, id, obj) => {
  const { id: _drop, ...rest } = obj;
  return kv.hset(key, { [id]: JSON.stringify(rest) });
};

export async function audit(actor, action, detail = {}) {
  // ogni modifica cambia le cose da fare: il conteggio del badge si ricalcola alla prossima lettura
  try { await kv.del(K.inbox); } catch {}
  try {
    await kv.lpush(K.audit, JSON.stringify({ at: Date.now(), actor: actor?.id || null, actorName: actor?.name || null, action, ...detail }));
    await kv.ltrim(K.audit, 0, 499);
  } catch {}
}

// ── Venduto Infloww per mese ────────────────────────────────────────────────
// La mappa {nome: venduto} del mese sta in infloww-month-sales.js (condivisa col CRM).

/** Venduto per mese di ogni persona portata, dal mese del primo turno a oggi: { recruitId: { "YYYY-MM": venduto|null } }. */
async function salesForRecruits(recruits, { now = Date.now() } = {}) {
  const today = todayRome(now);
  const monthsOf = (r) => (r.inflowwName ? monthsSince(r.firstShiftAt, today) : []);
  const need = new Set(recruits.flatMap(monthsOf));
  const maps = {};
  for (const m of need) maps[m] = await getMonthSales(m);
  const out = {};
  for (const r of recruits) {
    out[r.id] = {};
    for (const m of monthsOf(r)) out[r.id][m] = salesFor(maps[m], r.inflowwName);
  }
  return out;
}

// ── Turni da CreatorsPro ────────────────────────────────────────────────────
//
// Le buste CP di un mese sono pesanti (lezione banda 4/10): se ne tiene una
// mappa piccola {nome: [date dei turni]} e la si ricostruisce solo se vecchia
// (12 ore per il mese in corso e quello prima, che la sync notturna aggiorna;
// 30 giorni per i mesi più vecchi, che non cambiano più).
const SHIFTS_V = 2; // 30/11/2026: solo turni con ore lavorate — le mappe di prima si ricostruiscono
async function getMonthShiftDates(month, { now = Date.now() } = {}) {
  const c = parse(await kv.get(K.shifts(month)).catch(() => null));
  const cur = todayRome(now).slice(0, 7);
  const fresh = month >= addMonths(cur, -1) ? 12 * 3600e3 : 30 * 24 * 3600e3;
  if (c && c.v === SHIFTS_V && now - c.builtAt < fresh) return c.map || {};
  const { getWages } = await import("@/lib/cp-wages-store");
  const [wages, mapping] = await Promise.all([getWages(month).catch(() => null), kv.get("cp:member_mapping").catch(() => null)]);
  if (!wages) return c?.v === SHIFTS_V ? c.map || null : null;
  const map = shiftDatesFromWages(wages, mapping || {}, now);
  await kv.set(K.shifts(month), JSON.stringify({ v: SHIFTS_V, builtAt: now, map }), { ex: 400 * 24 * 3600 }).catch(() => {});
  return map;
}

/**
 * Date dei turni di ogni persona portata, dal primo turno (o, se il primo turno
 * non è ancora scritto e la formazione è superata, dal giorno da cui lo si cerca)
 * a oggi: { recruitId: [date] | null }.
 */
async function shiftsForRecruits(recruits, { now = Date.now() } = {}) {
  const startOf = (r) => r.firstShiftAt || (r.trainingPassed === true ? firstShiftSearchFrom(r) : null);
  const monthsOf = (r) => (!r.inflowwName || (Number.isInteger(r.shiftsManual) && r.firstShiftAt) ? [] : monthsSince(startOf(r), todayRome(now)));
  const need = new Set(recruits.flatMap(monthsOf));
  const maps = {};
  for (const m of need) maps[m] = await getMonthShiftDates(m, { now });
  const out = {};
  for (const r of recruits) {
    const months = monthsOf(r);
    if (!months.length) { out[r.id] = null; continue; }
    const key = normName(r.inflowwName);
    // nessun mese leggibile = non letti (mai «zero turni» per un dato mancante)
    if (months.every((m) => !maps[m])) { out[r.id] = null; continue; }
    out[r.id] = months.flatMap((m) => maps[m]?.[key] || []);
  }
  return out;
}

export async function getFx() {
  const h = (await kv.hgetall(K.fx).catch(() => null)) || {};
  const out = {};
  for (const [m, v] of Object.entries(h)) { const x = parseFx(v); if (x != null) out[m] = x; }
  return out;
}

export async function setFx(month, rate, actor) {
  if (!/^\d{4}-\d{2}$/.test(String(month || ""))) throw new Error("Mese non valido");
  if (rate === "" || rate == null) {
    await kv.hdel(K.fx, month);
    await audit(actor, "fx.clear", { month });
    return null;
  }
  const x = parseFx(rate);
  if (x == null) throw new Error("Cambio non valido: scrivi quanti euro vale 1 dollaro (es. 0,86)");
  await kv.hset(K.fx, { [month]: String(x) });
  await audit(actor, "fx.set", { month, rate: x });
  return x;
}

// ── Stato completo (HR) ─────────────────────────────────────────────────────

async function readPaid() {
  const h = (await kv.hgetall(K.paid)) || {};
  const out = {};
  for (const [k, v] of Object.entries(h)) { const o = parse(v); if (o) out[k] = o; }
  return out;
}

/** Le schede CRM delle persone portate (solo quelle collegate: niente elenco intero, lezione banda KV). */
async function crmPeopleFor(recruits) {
  const ids = [...new Set(recruits.map((r) => r.hrPersonId).filter(Boolean))];
  if (!ids.length) return {};
  const { getPerson } = await import("@/lib/hr-people");
  const rows = await Promise.all(ids.map((id) => getPerson(id).catch(() => null)));
  return Object.fromEntries(rows.filter(Boolean).map((p) => [p.id, p]));
}

export async function loadState({ now = Date.now() } = {}) {
  const [referrers, raw, stories, paid, fx, links] = await Promise.all([readHash(K.referrers), readHash(K.recruits), readHash(K.stories), readPaid(), getFx(), getOperatorLinks()]);
  const today = todayRome(now);
  // scheda CRM → chi è su Infloww e se è uscita; poi i turni CreatorsPro → primo turno; poi il venduto
  const people = await crmPeopleFor(raw);
  const linked = raw.map((r) => withCrm(r, { person: people[r.hrPersonId] || null, link: links[r.hrPersonId] || null, today }));
  const shifts = await shiftsForRecruits(linked, { now });
  const recruits = linked.map((r) => withFirstShift(r, shifts[r.id]));
  const sales = await salesForRecruits(recruits, { now });
  const recruitRows = recruits.map((r) => {
    const milestones = recruitMilestones(r, { today, salesByMonth: sales[r.id] || {}, shiftDates: shifts[r.id], fx, paid });
    return { ...r, contactDay: contactDay(r), outOfCampaign: !inCampaign(r), milestones, steps: recruitSteps(r, milestones, { today }), totals: summarize(milestones), metrics: recruitMetrics(r, { salesByMonth: sales[r.id] || {}, shiftDates: shifts[r.id] }) };
  });
  const followersOf = Object.fromEntries(referrers.map((r) => [r.id, r.ig?.exists ? r.ig.followers : null]));
  const storyRows = stories.map((st) => ({
    ...st, items: storyItems(st), milestone: storyMilestone(st, { today, paid }), stage: storyStage(st, { today }),
    reach: reachPct(storyViews(st), followersOf[st.referrerId]),
  }));
  const referrerRows = referrers.map((ref) => {
    const mine = recruitRows.filter((r) => r.referrerId === ref.id);
    const myStories = storyRows.filter((s) => s.referrerId === ref.id);
    const all = [...mine.flatMap((r) => r.milestones), ...myStories.map((s) => s.milestone)];
    return { ...ref, recruitCount: mine.length, storyCount: myStories.length, totals: summarize(all) };
  });
  // da pagare = voci maturate e non ancora pagate, per persona
  const toPay = [];
  for (const r of recruitRows) for (const m of r.milestones) if (m.status === "maturato") toPay.push({ ...m, recruitId: r.id, recruitName: r.name, referrerId: r.referrerId });
  for (const s of storyRows) if (s.milestone.status === "maturato") toPay.push({ ...s.milestone, referrerId: s.referrerId });
  // mesi delle provvigioni già calcolabili: l'HR ci mette il cambio
  const fxMonths = [...new Set(recruitRows.flatMap((r) => r.milestones.filter((m) => m.kind === "commission" && m.amountUsd != null && (m.status === "maturato" || m.fxMissing === false && m.status === "pagato")).map((m) => m.month)))].sort();
  const dashboard = buildDashboard({ referrers, recruits: recruitRows, stories: storyRows, fx, today });
  const payslips = buildPayslips({ referrers, recruits: recruitRows, stories: storyRows, today });
  return { rules: REFERRAL_RULES, today, fx, fxMonths, referrers: referrerRows, recruits: recruitRows, stories: storyRows, toPay, dashboard, payslips };
}

/**
 * Badge dell'HR: premi sbloccati da pagare + mesi senza cambio + persone portate da collegare
 * (scheda CRM o Infloww, 30/11/2026). In cache 10 minuti
 * (lo legge il menu a ogni pagina) e svuotato a ogni modifica (audit). Un premio che si
 * sblocca da solo (turni o venduto nuovi) compare entro 10 minuti.
 */
export async function getInbox({ now = Date.now() } = {}) {
  const c = parse(await kv.get(K.inbox).catch(() => null));
  if (c && now - c.at < 10 * 60 * 1000) return c;
  const s = await loadState({ now });
  const crm = await crmContext(s.recruits);
  const todo = linkTodo({ recruits: s.recruits, crmMatches: crm.matches, operatorMatches: crm.operatorMatches });
  const out = { ...hrInbox({ ...s, toLink: todo.cards.length + todo.operators.length }), at: now };
  await kv.set(K.inbox, JSON.stringify(out), { ex: 3600 }).catch(() => {});
  return out;
}

/**
 * Il nome Infloww proposto per le schede delle persone portate non ancora collegate (30/11/2026): le
 * stesse regole della scheda CRM (nome unico e libero, person-operator-core). Due schede CRM con lo
 * stesso nome non si propongono: i premi andrebbero sulla persona sbagliata. Gli elenchi di Infloww si
 * leggono solo se c'è qualcuno da collegare.
 */
async function operatorMatchesFor(recruits, people, opLinks) {
  const mine = new Set(recruits.filter((r) => r.hrPersonId && !opLinks[r.hrPersonId]).map((r) => r.hrPersonId));
  if (!mine.size) return {};
  const [{ getOperatorCandidates }, { bulkSuggestions, opKey }] = await Promise.all([import("@/lib/person-operator"), import("@/lib/person-operator-core")]);
  const same = {};
  for (const p of people) same[opKey(p.name)] = (same[opKey(p.name)] || 0) + 1;
  const cards = people.filter((p) => mine.has(p.id) && same[opKey(p.name)] === 1);
  const rows = bulkSuggestions(cards, await getOperatorCandidates(), opLinks);
  return Object.fromEntries(rows.map((x) => [x.personId, { name: x.suggestion.name, kind: x.kind }]));
}

/**
 * Il CRM visto da «Porta un amico» (HR):
 *  (08/11/2026, Nicholas: tolta la proposta «Dal CRM» di chi nel modulo ha scritto «Me l'ha consigliato
 *  qualcuno». Le persone portate le aggiunge solo l'Area Partner, a mano, quando qualcuno le ha portate
 *  davvero: una dichiarazione nel modulo non deve sembrare un premio dovuto. Il campo resta nel CRM.)
 *  - people: le schede tra cui scegliere quella della persona portata (nome, fase, se è collegata a Infloww);
 *  - matches: per le persone portate senza scheda, la scheda con lo stesso nome se è UNA sola;
 *  - operatorMatches: per le schede già agganciate ma senza Infloww, il nome Infloww proposto (personId → {name, kind}).
 */
export async function crmContext(recruits) {
  try {
    const [{ listPeople }, { fullName }, { matchName }] = await Promise.all([import("@/lib/hr-people"), import("@/lib/hr-people-core"), import("@/lib/squadra-core")]);
    const [list, opLinks] = await Promise.all([listPeople(), getOperatorLinks()]);
    const taken = new Set(recruits.map((r) => r.hrPersonId).filter(Boolean));
    const people = list
      .map((p) => ({ id: p.id, name: p.name || fullName(p.fields), phase: p.fields?.collaborationStatus || null, operator: opLinks[p.id]?.inflowwName || null }))
      .filter((p) => p.name)
      .sort((a, b) => a.name.localeCompare(b.name, "it"));
    const free = people.filter((p) => !taken.has(p.id));
    const matches = {};
    for (const r of recruits) {
      if (r.hrPersonId) continue;
      const hit = matchName(r.name, free.map((p) => p.name));
      const same = hit ? free.filter((p) => p.name === hit) : [];
      if (same.length === 1) matches[r.id] = { id: same[0].id, name: same[0].name, phase: same[0].phase };
    }
    return { people, matches, operatorMatches: await operatorMatchesFor(recruits, people, opLinks).catch(() => ({})) };
  } catch {
    return { people: [], matches: {}, operatorMatches: {} };
  }
}

// ── Scritture (HR) ──────────────────────────────────────────────────────────

export async function saveReferrer({ id = null, input, actor }) {
  const v = validateReferrer(input);
  if (v.error) throw new Error(v.error);
  const all = await readHash(K.referrers);
  if (v.value.email && all.some((r) => r.id !== id && r.email === v.value.email)) throw new Error("C'è già un referente con questa email");
  const prev = id ? all.find((r) => r.id === id) : null;
  if (id && !prev) throw new Error("Referente non trovato");
  const rid = id || newId("rf");
  const rec = { ...(prev || { createdAt: Date.now(), createdBy: actor?.name || null }), ...v.value, updatedAt: Date.now() };
  // cambiando email si stacca l'account collegato: si ricollega al prossimo accesso con la nuova
  if (prev && prev.email !== v.value.email) rec.userId = null;
  // cambiando profilo Instagram il controllo di prima non vale più
  if (prev && prev.instagram !== v.value.instagram) rec.ig = null;
  await writeOne(K.referrers, rid, rec);
  await audit(actor, id ? "referrer.update" : "referrer.create", { id: rid, name: rec.name });
  return { ...rec, id: rid };
}

export async function deleteReferrer(id, actor) {
  const [recruits, stories] = await Promise.all([readHash(K.recruits), readHash(K.stories)]);
  if (recruits.some((r) => r.referrerId === id) || stories.some((s) => s.referrerId === id)) {
    throw new Error("Ha persone o storie collegate: toglile prima");
  }
  await kv.hdel(K.referrers, id);
  await audit(actor, "referrer.delete", { id });
}

export async function saveRecruit({ id = null, input, actor }) {
  const v = validateRecruit(input);
  if (v.error) throw new Error(v.error);
  const [refs, recruits] = await Promise.all([readHash(K.referrers), readHash(K.recruits)]);
  if (!refs.some((r) => r.id === v.value.referrerId)) throw new Error("Referente non trovato");
  const dup = findDuplicateRecruit(recruits, v.value, id);
  if (dup) throw new Error(`${dup.name} è già stata portata da qualcuno: una persona ha un solo referente`);
  // un referente non porta sé stesso
  const ref = refs.find((r) => r.id === v.value.referrerId);
  if (normName(ref.name) === normName(v.value.name)) throw new Error("Non si può portare sé stessi");
  if (v.value.hrPersonId) {
    const { getPerson } = await import("@/lib/hr-people");
    if (!(await getPerson(v.value.hrPersonId))) throw new Error("Scheda del CRM non trovata");
  }
  const prev = id ? recruits.find((r) => r.id === id) : null;
  if (id && !prev) throw new Error("Persona non trovata");
  if (prev && prev.referrerId !== v.value.referrerId) {
    // cambiare referente dopo un pagamento sposterebbe soldi già dati
    const paid = await readPaid();
    if (Object.keys(paid).some((k) => k.startsWith(`${id}:`))) throw new Error("Ci sono già premi pagati: il referente non si può più cambiare");
  }
  const rid = id || newId("rc");
  const rec = { ...(prev || { createdAt: Date.now(), createdBy: actor?.name || null }), ...v.value, updatedAt: Date.now() };
  await writeOne(K.recruits, rid, rec);
  await audit(actor, id ? "recruit.update" : "recruit.create", { id: rid, name: rec.name });
  return { ...rec, id: rid };
}

/**
 * Collega persone portate alla loro scheda del CRM (07/11/2026): la scheda nasce
 * dopo la formazione, quando l'Area Partner manda il modulo. Si collega dall'avviso
 * «hanno la scheda nel CRM» con un clic. Ognuna ricontrollata: scheda esistente e
 * non già legata a un'altra persona portata. items: [{ recruitId, hrPersonId }].
 */
export async function linkRecruitsToCrm(items = [], actor) {
  const { getPerson } = await import("@/lib/hr-people");
  const recruits = await readHash(K.recruits);
  const out = { linked: [], skipped: [] };
  for (const it of (Array.isArray(items) ? items : []).slice(0, 100)) {
    const r = recruits.find((x) => x.id === it?.recruitId);
    const pid = String(it?.hrPersonId || "");
    if (!r) { out.skipped.push({ recruitId: it?.recruitId || null, error: "Persona portata non trovata" }); continue; }
    if (r.hrPersonId) { out.skipped.push({ recruitId: r.id, error: "Ha già la sua scheda" }); continue; }
    if (recruits.some((x) => x.id !== r.id && x.hrPersonId === pid)) { out.skipped.push({ recruitId: r.id, error: "Questa scheda è già di un'altra persona portata" }); continue; }
    if (!(await getPerson(pid).catch(() => null))) { out.skipped.push({ recruitId: r.id, error: "Scheda del CRM non trovata" }); continue; }
    const { id: _id, ...rest } = r;
    await writeOne(K.recruits, r.id, { ...rest, hrPersonId: pid, updatedAt: Date.now() });
    r.hrPersonId = pid;
    out.linked.push({ recruitId: r.id, hrPersonId: pid });
    await audit(actor, "recruit.crm_link", { id: r.id, name: r.name });
  }
  return out;
}

/**
 * Collega a Infloww le schede CRM di persone portate (30/11/2026), con le stesse scritture della scheda
 * (setOperatorLink: storico, un nome per una scheda). Si accetta solo il nome che lo strumento propone in
 * questo momento: per un altro nome si passa dalla scheda. items: [{ recruitId, inflowwName }].
 */
export async function linkRecruitsToInfloww(items = [], actor) {
  const [{ getPerson }, { setOperatorLink }] = await Promise.all([import("@/lib/hr-people"), import("@/lib/person-operator")]);
  const recruits = await readHash(K.recruits);
  const { operatorMatches } = await crmContext(recruits);
  const out = { linked: [], skipped: [] };
  for (const it of (Array.isArray(items) ? items : []).slice(0, 100)) {
    const r = recruits.find((x) => x.id === it?.recruitId);
    const name = String(it?.inflowwName || "");
    if (!r?.hrPersonId) { out.skipped.push({ recruitId: it?.recruitId || null, error: "La persona portata non ha ancora la scheda del CRM" }); continue; }
    if (!name || operatorMatches[r.hrPersonId]?.name !== name) { out.skipped.push({ recruitId: r.id, error: `${r.name}: il nome su Infloww è cambiato, ricarica la pagina o collega dalla scheda` }); continue; }
    try {
      const person = await getPerson(r.hrPersonId);
      if (!person || person.archived) throw new Error("scheda non trovata o archiviata");
      await setOperatorLink(person, name, actor);
      out.linked.push({ recruitId: r.id, inflowwName: name });
      await audit(actor, "recruit.infloww_link", { id: r.id, name: r.name });
    } catch (e) { out.skipped.push({ recruitId: r.id, error: `${r.name}: ${String(e?.message || e)}` }); }
  }
  return out;
}

export async function deleteRecruit(id, actor) {
  const paid = await readPaid();
  if (Object.keys(paid).some((k) => k.startsWith(`${id}:`))) throw new Error("Ci sono premi già pagati su questa persona: non si cancella (segna l'uscita)");
  await kv.hdel(K.recruits, id);
  await audit(actor, "recruit.delete", { id });
}

export async function saveStory({ id = null, input, actor }) {
  const v = validateStory(input);
  if (v.error) throw new Error(v.error);
  const refs = await readHash(K.referrers);
  if (!refs.some((r) => r.id === v.value.referrerId)) throw new Error("Referente non trovato");
  const prev = id ? await readOne(K.stories, id) : null;
  if (id && !prev) throw new Error("Storie non trovate");
  const sid = id || newId("st");
  // per riga si tengono gli screen e la lettura dell'AI (si caricano a parte, non dal modulo)
  const before = prev ? storyItems(prev) : [];
  const items = v.value.items.map((it) => {
    const p = before.find((x) => x.n === it.n) || {};
    const viewsBy = it.views == null ? null : it.views === p.views ? (p.viewsBy || "hr") : "hr";
    const verifiedChanged = it.verified !== (p.verified ?? null);
    return {
      ...p, ...it, viewsBy,
      ...(verifiedChanged && it.verified != null ? { verifiedAt: Date.now(), verifiedBy: actor?.name || null } : {}),
    };
  });
  const rec = withDerived({ ...(prev || { createdAt: Date.now(), createdBy: actor?.name || null }), ...v.value, items, updatedAt: Date.now() });
  await writeOne(K.stories, sid, rec);
  await audit(actor, id ? "story.update" : "story.create", { id: sid });
  return { ...rec, id: sid };
}

/** publishedAt (contate) e views (totali) ricalcolati dalle righe. */
function withDerived(rec) {
  return { ...rec, publishedAt: countedDates(rec), views: storyViews(rec) };
}

/** L'Area Partner conferma (o no) una storia caricata dal referente. */
export async function verifyStoryItem({ id, n, ok, actor }) {
  const prev = await readOne(K.stories, id);
  if (!prev) throw new Error("Storie non trovate");
  const items = storyItems(prev).map((it) => {
    if (it.n !== Number(n)) return it;
    if (ok && !it.publishedAt) throw new Error("Per confermarla serve la data di pubblicazione");
    return { ...it, verified: Boolean(ok), verifiedAt: Date.now(), verifiedBy: actor?.name || null };
  });
  const rec = withDerived({ ...prev, items, updatedAt: Date.now() });
  await writeOne(K.stories, id, rec);
  await audit(actor, ok ? "story.verify" : "story.reject", { id, n: Number(n) });
  return { ...rec, id };
}

// ── Screen delle storie (08/11/2026) ────────────────────────────────────────
// Il browser riduce la foto (JPG, lato lungo 1600 px) e la manda in base64: qui si
// controlla, si salva PRIVATA su Vercel Blob e si legge solo passando dall'app
// (/api/referral/shot), mai con un link diretto. Lo screen dopo 24 ore lo legge l'AI
// per proporre le visualizzazioni; l'Area Partner conferma o corregge.

const SHOT_MAX_BYTES = 3 * 1024 * 1024;
const SHOT_TYPES = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };
const SHOT_KINDS = ["pub", "views"];
const blobSdk = async () => globalThis.__referralFakeBlob || (await import("@vercel/blob"));

/**
 * Salva uno screen su una storia. by: { type: "hr" | "referente", name }.
 * Il referente carica solo dopo l'ok e non sostituisce una storia già confermata.
 */
export async function attachShot({ storyId, n, kind, data, contentType, by, referrerId = null }) {
  if (!SHOT_KINDS.includes(kind)) throw new Error("Tipo di screen non valido");
  const slot = Number(n);
  if (!Number.isInteger(slot) || slot < 1 || slot > REFERRAL_RULES.storiesRequired) throw new Error("Storia non valida");
  const ext = SHOT_TYPES[contentType];
  if (!ext) throw new Error("Carica una foto (JPG, PNG o WebP)");
  const bytes = Buffer.from(String(data || ""), "base64");
  if (!bytes.length) throw new Error("Foto vuota");
  if (bytes.length > SHOT_MAX_BYTES) throw new Error("Foto troppo grande (massimo 3 MB)");
  if (!globalThis.__referralFakeBlob && !process.env.BLOB_READ_WRITE_TOKEN) throw new Error("Il caricamento delle foto non è attivo in questo ambiente");
  const prev = await readOne(K.stories, storyId);
  if (!prev) throw new Error("Storie non trovate");
  if (referrerId && prev.referrerId !== referrerId) throw new Error("Storie non trovate");
  if (by.type === "referente" && !prev.agreedAt) throw new Error("Prima serve l'ok dell'Area Partner sulle storie");
  const item = storyItems(prev).find((i) => i.n === slot);
  if (by.type === "referente" && kind === "pub" && item.verified === true) throw new Error("Questa storia è già confermata");
  if (kind === "views" && !item.publishedAt && !item.pubShot) throw new Error("Prima carica lo screen della storia pubblicata");

  const { put, del } = await blobSdk();
  const path = `referral-shots/${randomBytes(16).toString("hex")}.${ext}`;
  await put(path, bytes, { access: "private", contentType, addRandomSuffix: false });
  const shot = { path, contentType, at: Date.now(), by: by.type, byName: by.name || null };
  const today = todayRome();
  let next = { ...item };
  const old = next[kind === "pub" ? "pubShot" : "viewsShot"]?.path;
  if (kind === "pub") {
    next.pubShot = shot;
    if (!next.publishedAt) next.publishedAt = today;
    // l'HR è già la verifica; il referente va controllato
    next.verified = by.type === "hr" ? true : null;
  } else {
    next.viewsShot = shot;
    const ai = await readStoryInsights(bytes, contentType).catch((e) => ({ ok: false, error: String(e?.message || e) }));
    next.ai = { ...ai, at: Date.now() };
    if (ai.ok && ai.views != null && next.viewsBy !== "hr") { next.views = ai.views; next.viewsBy = "ai"; }
  }
  const items = storyItems(prev).map((i) => (i.n === slot ? next : i));
  const rec = withDerived({ ...prev, items, updatedAt: Date.now() });
  await writeOne(K.stories, storyId, rec);
  if (old) await del(old).catch(() => {});
  await audit({ id: null, name: by.name || (by.type === "referente" ? "Referente" : "HR") }, `story.shot_${kind}`, { id: storyId, n: slot, by: by.type });
  return { story: { ...rec, id: storyId }, item: next };
}

/** I byte di uno screen, per mostrarlo (la route controlla chi può vederlo). */
export async function readShot({ storyId, n, kind }) {
  const story = await readOne(K.stories, storyId);
  if (!story) return null;
  const it = storyItems(story).find((i) => i.n === Number(n));
  const shot = it?.[kind === "pub" ? "pubShot" : "viewsShot"];
  if (!shot?.path) return null;
  const { get } = await blobSdk();
  const r = await get(shot.path, { access: "private", useCache: false });
  if (!r || r.statusCode !== 200 || !r.stream) return null;
  const chunks = [];
  const reader = r.stream.getReader();
  for (;;) { const { done, value } = await reader.read(); if (done) break; chunks.push(Buffer.from(value)); }
  return { bytes: Buffer.concat(chunks), contentType: shot.contentType || "image/jpeg", referrerId: story.referrerId };
}

async function readStoryInsights(bytes, contentType) {
  const { readStoryInsights: read } = await import("@/lib/referral-shot-ai");
  return read(bytes, contentType);
}

// ── Profilo Instagram del referente (08/11/2026) ────────────────────────────
// Si controlla che esista e si salvano i follower di quel giorno: servono a dire
// quanta parte del suo pubblico ha visto le storie. apify~instagram-profile-scraper
// (~0,3 centesimi a profilo, legge anche i privati: i profili personali spesso lo sono).

export async function checkInstagram(referrerId, actor) {
  const ref = await readOne(K.referrers, referrerId);
  if (!ref) throw new Error("Referente non trovato");
  const h = normIgHandle(ref.instagram);
  if (!h) throw new Error("Scrivi prima il profilo Instagram e salva");
  if (!process.env.APIFY_TOKEN) throw new Error("Il controllo dei profili Instagram non è attivo in questo ambiente");
  const url = `https://api.apify.com/v2/acts/apify~instagram-profile-scraper/run-sync-get-dataset-items?timeout=90&maxTotalChargeUsd=0.03&token=${encodeURIComponent(process.env.APIFY_TOKEN)}`;
  const r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ usernames: [h] }), cache: "no-store" });
  const text = await r.text();
  if (!r.ok) throw new Error(`Instagram non risponde ora (${r.status}): riprova tra poco`);
  const rows = text ? JSON.parse(text) : [];
  const row = (Array.isArray(rows) ? rows : []).find((x) => normIgHandle(x?.username) === h && !x?.error);
  const ig = row
    ? { handle: h, exists: true, followers: Number.isFinite(Number(row.followersCount)) ? Number(row.followersCount) : null, private: Boolean(row.private), fullName: row.fullName ? String(row.fullName).slice(0, 80) : null, checkedAt: Date.now() }
    : { handle: h, exists: false, followers: null, private: null, fullName: null, checkedAt: Date.now() };
  await writeOne(K.referrers, referrerId, { ...ref, ig });
  await audit(actor, "referrer.instagram_check", { id: referrerId, handle: h, exists: ig.exists });
  return ig;
}

export async function deleteStory(id, actor) {
  const paid = await readPaid();
  if (paid[`story:${id}`]) throw new Error("Premio già pagato: non si cancella");
  await kv.hdel(K.stories, id);
  await audit(actor, "story.delete", { id });
}

/** Segna pagata una voce MATURATA, congelando l'importo di adesso. */
export async function markPaid(key, actor, { now = Date.now() } = {}) {
  const state = await loadState({ now });
  const m = state.toPay.find((x) => x.key === key);
  if (!m) throw new Error("Questa voce non è da pagare (non maturata o già pagata)");
  if (m.amountEur == null) throw new Error(`Manca il cambio dollaro→euro di ${m.month}: inseriscilo prima di pagare`);
  const rec = { amountEur: m.amountEur, amountUsd: m.amountUsd ?? null, paidAt: todayRome(now), by: actor?.name || null, at: now };
  // HSETNX: due clic in contemporanea non pagano due volte
  const ok = await kv.hsetnx(K.paid, key, JSON.stringify(rec));
  if (!ok) throw new Error("Già segnata come pagata");
  await audit(actor, "paid.mark", { key, amountEur: rec.amountEur });
  return rec;
}

export async function unmarkPaid(key, actor) {
  await kv.hdel(K.paid, key);
  await audit(actor, "paid.unmark", { key });
}

export async function listAudit(limit = 50) {
  const rows = (await kv.lrange(K.audit, 0, limit - 1).catch(() => [])) || [];
  return rows.map(parse).filter(Boolean);
}

// ── Vista del referente ─────────────────────────────────────────────────────

/**
 * Il referente collegato all'utente: per userId già collegato, altrimenti per
 * email VERIFICATA dell'account (al primo abbinamento si salva lo userId).
 */
export async function findReferrerForUser({ userId, verifiedEmails = [] }) {
  const refs = await readHash(K.referrers);
  const byId = refs.find((r) => r.userId && r.userId === userId);
  if (byId) return byId;
  const emails = new Set(verifiedEmails.map(normEmail).filter(Boolean));
  const hits = refs.filter((r) => r.email && emails.has(r.email) && !r.userId);
  if (hits.length !== 1) return null;
  const ref = hits[0];
  await writeOne(K.referrers, ref.id, { ...ref, userId, linkedAt: Date.now() }).catch(() => {});
  return { ...ref, userId };
}

export async function referrerDashboard(referrer, { now = Date.now() } = {}) {
  const state = await loadState({ now });
  const recruits = state.recruits.filter((r) => r.referrerId === referrer.id)
    .map((r) => referrerView(r, r.milestones, r.steps))
    .sort((a, b) => (b.totals.guadagnato + b.totals.in_corso) - (a.totals.guadagnato + a.totals.in_corso));
  const stories = state.stories.filter((s) => s.referrerId === referrer.id).map((s) => ({
    id: s.id, sentAt: s.sentAt || null, agreedAt: s.agreedAt, published: s.publishedAt.length, stage: s.stage, ...s.milestone,
    // righe per il referente: niente percorsi dei file, solo cosa c'è e a che punto è
    items: s.items.map((i) => ({ n: i.n, proposal: i.proposal, publishedAt: i.publishedAt, verified: i.verified, views: i.views, hasPub: Boolean(i.pubShot), hasViews: Boolean(i.viewsShot) })),
  }));
  const all = [...recruits.flatMap((r) => r.milestones), ...stories];
  const payslips = state.payslips.filter((b) => b.referrerId === referrer.id);
  return { rules: state.rules, today: state.today, name: referrer.name, recruits, stories, totals: summarize(all), payslips };
}

/**
 * Invito in HOC Pro col solo ruolo «Referente» (vede solo /me/porta-un-amico).
 * Prima di invitare (08/11/2026): se con l'email scritta non c'è un account ma la
 * scheda CRM della persona ha un'altra email che un account ce l'ha, non si invita
 * e si restituisce `otherAccount`: l'HR sceglie se usare quella (nessun invito
 * serve) o invitare comunque (`force`). Evita il secondo account della stessa persona.
 */
export async function inviteReferrer(referrerId, actor, origin, { force = false, linkOnly = false } = {}) {
  const ref = await readOne(K.referrers, referrerId);
  if (!ref) throw new Error("Referente non trovato");
  if (!ref.email) throw new Error("Serve l'email del referente per invitarlo");
  if (!force) {
    const other = await otherAccountEmail(ref).catch(() => null);
    if (other) return { ok: false, otherAccount: other };
  }
  // 26/11/2026: un invito già in attesa si rimanda (o se ne dà il link) invece di finire in Bad Request
  const { referenteInvitation } = await import("@/lib/invitations");
  try {
    const inv = await referenteInvitation({ email: ref.email, inviterId: actor.id, inviterName: actor.name, origin, linkOnly });
    if (!ref.invitedAt || !inv.reused) await writeOne(K.referrers, referrerId, { ...ref, invitedAt: Date.now() });
    await audit(actor, linkOnly ? "referrer.invite_link" : "referrer.invite", { id: referrerId });
    return { ok: true, url: inv.url || null, linkOnly, renewed: !!inv.renewed, otherRoles: !!inv.otherRoles };
  } catch (e) {
    // ha già un account: vedrà la pagina accedendo con questa email, nessun invito serve
    if (e.code === "exists") return { ok: true, exists: true };
    throw e;
  }
}

/** L'altra email (dal CRM) con cui la persona ha già un account, se con quella del referente non ne ha. */
async function otherAccountEmail(ref) {
  const [{ clerkClient }, { listPeople }, { fullName }] = await Promise.all([
    import("@clerk/nextjs/server"), import("@/lib/hr-people"), import("@/lib/hr-people-core"),
  ]);
  const cc = await clerkClient();
  const hasAccount = async (email) => {
    const r = await cc.users.getUserList({ emailAddress: [email] });
    return (Array.isArray(r) ? r : r?.data || []).length > 0;
  };
  if (await hasAccount(ref.email)) return null; // ha già l'account con questa: va bene così
  const people = (await listPeople()).map((p) => ({ name: fullName(p.fields), emails: [p.fields?.companyEmail, p.fields?.personalEmail] }));
  for (const e of otherCrmEmails(people, ref.name, ref.email)) {
    if (await hasAccount(e)) return e;
  }
  return null;
}
