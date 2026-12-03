// Unit test — Onboarding guidato delle creator (logica pura). Esegui: node tests/onboarding.mjs
import assert from "node:assert/strict";
import {
  defaultTemplate, normalizeTemplate, instantiate, applyOp, perimeter, contentRequest, quickCard,
  launchChecks, launchReady, blockers, phaseDue, phaseState, currentPhaseIndex, mergeTemplateIntoItem,
  summarize, addDays, daysBetween, isISODate, uniqueId,
} from "../src/lib/onboarding-core.js";

let n = 0;
const t = (name, fn) => { try { fn(); n++; } catch (e) { console.error("✗", name); throw e; } };
const NOW = "2026-12-03T08:00:00.000Z";
const TODAY = "2026-12-03";
const BY = "Nicholas";
const tpl = defaultTemplate();
const fresh = () => instantiate(tpl, { creatorName: "Giulia Rossi", launchDate: "2026-12-27", by: BY, nowIso: NOW });
const op = (item, o) => { const r = applyOp(tpl, item, o, { by: BY, nowIso: NOW }); if (r.error) throw new Error(r.error); return r.item; };
const answerAll = (item, map) => {
  let it = item;
  for (const c of tpl.categories) it = op(it, { type: "answer", categoryId: c.id, value: map[c.label] || "no" });
  return it;
};

// --- util
t("date ISO e somme in UTC", () => {
  assert.equal(isISODate("2026-02-30"), false);
  assert.equal(isISODate("2026-03-29"), true);
  assert.equal(addDays("2026-03-28", 1), "2026-03-29"); // cambio ora legale
  assert.equal(daysBetween("2026-12-03", "2026-12-27"), 24);
});
t("uniqueId non collide", () => {
  assert.equal(uniqueId("Prova", ["prova"]), "prova-2");
  assert.equal(uniqueId("", []), "voce");
});

// --- modello
t("modello di partenza completo e con id unici", () => {
  assert.equal(tpl.phases.length, 7);
  assert.ok(tpl.categories.length >= 10);
  assert.ok(tpl.checks.some((k) => k.auto === "perimetro"));
  const ids = tpl.phases.flatMap((p) => p.tasks.map((x) => p.id + "/" + x.id));
  assert.equal(new Set(ids).size, ids.length);
});
t("normalizeTemplate scarta voci vuote, limita livelli e offset, segnala il modello vuoto", () => {
  const { template, problems } = normalizeTemplate({
    phases: [{ title: "  " }, { title: "Fase", offsetDays: 9999, tasks: [{ title: "" }, { title: "A" }, { title: "A" }] }],
    categories: [{ label: "X", level: 42 }, { label: "" }],
    checks: [{ label: "K", auto: "boh" }],
  });
  assert.equal(problems.length, 0);
  assert.equal(template.phases.length, 1);
  assert.equal(template.phases[0].offsetDays, 365);
  assert.deepEqual(template.phases[0].tasks.map((x) => x.id), ["a", "a-2"]);
  assert.equal(template.categories[0].level, 5);
  assert.equal(template.checks[0].auto, "");
  assert.equal(normalizeTemplate({}).problems.length, 1);
});
t("normalizeTemplate conserva gli id esistenti (le istanze restano agganciate)", () => {
  const again = normalizeTemplate(JSON.parse(JSON.stringify(tpl))).template;
  assert.deepEqual(again.phases.map((p) => p.id), tpl.phases.map((p) => p.id));
});

// --- istanza
t("instantiate copia il modello e valida gli input", () => {
  const it = fresh();
  assert.equal(it.phases.length, tpl.phases.length);
  assert.equal(it.templateVersion, 1);
  assert.equal(it.history[0].action, "creato");
  assert.ok(Object.keys(it.checks).length > 0);
  assert.throws(() => instantiate(tpl, { creatorName: "", launchDate: "2026-12-27", by: BY, nowIso: NOW }));
  assert.throws(() => instantiate(tpl, { creatorName: "X", launchDate: "27/12/2026", by: BY, nowIso: NOW }));
});
t("scadenze dal lancio, con spostamento manuale", () => {
  let it = fresh();
  assert.equal(phaseDue(it, it.phases[0]), "2026-12-03"); // -24
  it = op(it, { type: "phase_due", phaseId: it.phases[0].id, due: "2026-12-05" });
  assert.equal(phaseDue(it, it.phases[0]), "2026-12-05");
  assert.equal(applyOp(tpl, it, { type: "phase_due", phaseId: it.phases[0].id, due: "domani" }, { by: BY, nowIso: NOW }).error, "Data non valida");
});
t("attività: spunta, aggiunta, modifica, non serve, rimozione solo delle proprie", () => {
  let it = fresh();
  const ph = it.phases[0];
  it = op(it, { type: "task_toggle", phaseId: ph.id, taskId: ph.tasks[0].id, done: true });
  assert.equal(it.phases[0].tasks[0].doneBy, BY);
  it = op(it, { type: "task_add", phaseId: ph.id, title: "Chiamare il commercialista per la SRL" });
  const mine = it.phases[0].tasks.at(-1);
  assert.equal(mine.custom, true);
  it = op(it, { type: "task_edit", phaseId: ph.id, taskId: mine.id, title: "Chiamare il commercialista" });
  assert.equal(it.phases[0].tasks.at(-1).title, "Chiamare il commercialista");
  it = op(it, { type: "task_skip", phaseId: ph.id, taskId: ph.tasks[1].id, skipped: true });
  const r = applyOp(tpl, it, { type: "task_remove", phaseId: ph.id, taskId: ph.tasks[1].id }, { by: BY, nowIso: NOW });
  assert.match(r.error, /non si cancellano/);
  it = op(it, { type: "task_remove", phaseId: ph.id, taskId: mine.id });
  assert.ok(!it.phases[0].tasks.some((x) => x.id === mine.id));
  assert.equal(applyOp(tpl, it, { type: "task_edit", phaseId: ph.id, taskId: ph.tasks[0].id, title: " " }, { by: BY, nowIso: NOW }).error, "Il titolo non può essere vuoto");
});
t("le attività «non serve» non contano nell'avanzamento", () => {
  let it = fresh();
  const ph = it.phases[2];
  for (const x of ph.tasks.slice(0, -1)) it = op(it, { type: "task_toggle", phaseId: ph.id, taskId: x.id, done: true });
  it = op(it, { type: "task_skip", phaseId: ph.id, taskId: ph.tasks.at(-1).id, skipped: true });
  assert.equal(phaseState(it, it.phases[2], TODAY), "chiusa");
});
t("fase in corso e in ritardo", () => {
  let it = fresh();
  assert.equal(currentPhaseIndex(it), 0);
  assert.equal(phaseState(it, it.phases[0], "2026-12-04"), "in_ritardo");
  assert.equal(phaseState(it, it.phases[1], TODAY), "da_iniziare");
});
t("note in cima, con autore", () => {
  let it = fresh();
  it = op(it, { type: "note_add", phaseId: it.phases[1].id, text: "La creator preferisce le chiamate la sera" });
  assert.equal(it.phases[1].notes[0].by, BY);
  assert.equal(applyOp(tpl, it, { type: "note_add", phaseId: it.phases[1].id, text: "  " }, { by: BY, nowIso: NOW }).error, "Nota vuota");
});

// --- intervista
const SOFT = { "Vestita / lingerie / costume": "si", "Piedi": "si", "Vedo-non-vedo": "si", "Topless": "dopo", "Voce / vocali": "si", "Personalizzati su richiesta": "si" };
t("perimetro: livello, alternative, completo", () => {
  let it = fresh();
  assert.equal(perimeter(tpl, it).complete, false);
  it = answerAll(it, SOFT);
  const p = perimeter(tpl, it);
  assert.equal(p.level, 1);
  assert.equal(p.complete, true);
  assert.ok(p.alternatives.some((a) => a.label === "Topless" && a.later));
  assert.ok(p.alternatives.some((a) => a.label === "Giocattoli"));
});
t("profilo senza limiti → livello 5, nessuna alternativa", () => {
  const all = Object.fromEntries(tpl.categories.map((c) => [c.label, "si"]));
  const p = perimeter(tpl, answerAll(fresh(), all));
  assert.equal(p.level, 5);
  assert.equal(p.alternatives.length, 0);
});
t("ogni cambio di risposta va riletto con la creator", () => {
  let it = answerAll(fresh(), SOFT);
  it = op(it, { type: "interview_fields", confirmedWithCreator: true });
  assert.equal(it.interview.confirmedWithCreator, true);
  it = op(it, { type: "answer", categoryId: tpl.categories[0].id, value: "dopo" });
  assert.equal(it.interview.confirmedWithCreator, false);
});
t("non si conferma il perimetro con risposte mancanti", () => {
  const r = applyOp(tpl, fresh(), { type: "interview_fields", confirmedWithCreator: true }, { by: BY, nowIso: NOW });
  assert.match(r.error, /tutte le categorie/);
});
t("categoria aggiunta dall'AM entra nell'intervista", () => {
  let it = op(fresh(), { type: "category_add", label: "Cosplay", level: 0, alternative: "" });
  assert.equal(perimeter(tpl, it).nonRisposte.some((c) => c.label === "Cosplay"), true);
});
t("richiesta contenuti costruita sul perimetro", () => {
  const req = contentRequest(tpl, answerAll(fresh(), SOFT));
  assert.match(req[0], /livello 1/);
  assert.ok(req.some((r) => /vocali/.test(r)));
  assert.ok(req.some((r) => /alternative/.test(r)));
});

// --- scheda rapida
t("scheda rapida: proposta dall'intervista, poi le parole dell'AM vincono", () => {
  let it = answerAll(fresh(), SOFT);
  it = op(it, { type: "interview_fields", persona: "Solare, un po' timida", strengths: "video spontanei" });
  let c = quickCard(tpl, it);
  assert.equal(c.chiE, "Solare, un po' timida");
  assert.equal(c.generated.chiE, true);
  assert.match(c.maiPromettere, /giocattoli/);
  assert.match(c.maiPromettere, /topless \(non ancora\)/);
  assert.equal(c.ready, true);
  it = op(it, { type: "scheda", chiE: "22 anni, Milano, studia" });
  c = quickCard(tpl, it);
  assert.equal(c.chiE, "22 anni, Milano, studia");
  assert.equal(c.generated.chiE, false);
});

// --- controlli lancio
t("controlli bloccanti: auto + spuntati, e «altre persone» solo se serve", () => {
  let it = answerAll(fresh(), SOFT);
  it = op(it, { type: "interview_fields", persona: "x", confirmedWithCreator: true });
  const chk = launchChecks(tpl, it);
  const altre = chk.find((k) => k.auto === "altre_persone");
  assert.equal(altre.applies, false);
  assert.equal(launchReady(tpl, it), false);
  for (const k of tpl.checks.filter((k) => !k.auto)) it = op(it, { type: "check", checkId: k.id, ok: true });
  assert.equal(launchReady(tpl, it), true);
  const auto = tpl.checks.find((k) => k.auto === "perimetro");
  assert.match(applyOp(tpl, it, { type: "check", checkId: auto.id, ok: false }, { by: BY, nowIso: NOW }).error, /calcola l'app/);
});
t("con altre persone nei contenuti la verifica diventa obbligatoria", () => {
  const it = answerAll(fresh(), { ...SOFT, "Contenuti con altre persone": "si" });
  assert.equal(launchChecks(tpl, it).find((k) => k.auto === "altre_persone").ok, false);
});
t("lancio confermabile solo a controlli verdi", () => {
  const it = fresh();
  assert.match(applyOp(tpl, it, { type: "status", status: "lanciato" }, { by: BY, nowIso: NOW }).error, /controlli bloccanti/);
  assert.equal(op(it, { type: "status", status: "archiviato" }).status, "archiviato");
});
t("blockers elenca controlli mancanti e fasi in ritardo", () => {
  const b = blockers(tpl, fresh(), "2026-12-10");
  assert.ok(b.some((x) => x.kind === "blocca"));
  assert.ok(b.some((x) => x.kind === "ritardo"));
});

// --- modello applicato a un onboarding in corso
t("mergeTemplateIntoItem aggiunge ciò che manca e non tocca le modifiche dell'AM", () => {
  let it = fresh();
  it = op(it, { type: "task_edit", phaseId: it.phases[0].id, taskId: it.phases[0].tasks[0].id, title: "Titolo dell'AM" });
  const t2 = JSON.parse(JSON.stringify(tpl));
  t2.version = 2;
  t2.phases[0].tasks.push({ id: "nuova", title: "Attività nuova", owner: "AM", hint: "" });
  t2.checks.push({ id: "nuovo-controllo", label: "Nuovo controllo", auto: "" });
  const { item, added } = mergeTemplateIntoItem(t2, it, { by: BY, nowIso: NOW });
  assert.equal(added, 2);
  assert.equal(item.phases[0].tasks[0].title, "Titolo dell'AM");
  assert.equal(item.templateVersion, 2);
  assert.equal(item.checks["nuovo-controllo"], false);
});
t("riepilogo per l'elenco", () => {
  const s = summarize(tpl, fresh(), TODAY);
  assert.equal(s.daysToLaunch, 24);
  assert.equal(s.currentPhase, tpl.phases[0].title);
  assert.equal(s.ready, false);
});
t("storico limitato a 200 voci", () => {
  let it = fresh();
  for (let i = 0; i < 230; i++) it = op(it, { type: "note_add", phaseId: it.phases[0].id, text: "n" + i });
  assert.equal(it.history.length, 200);
});

console.log(`✓ onboarding: ${n} test passati`);
