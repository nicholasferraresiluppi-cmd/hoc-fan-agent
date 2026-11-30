// Unit test — referral-core («Porta un amico»). Esegui: node tests/referral.mjs
import assert from "node:assert/strict";
import {
  REFERRAL_RULES as R, missionProgress, buildPayslips, payslipsCsv, hrInbox, linkTodo, payslipMonth, recruitMetrics, buildDashboard, parseFx, shiftDatesFromWages, monthsSince, blockSales, addMonths, monthEnd, validateRecruit, validateStory, validateReferrer,
  recruitMilestones, storyMilestone, summarize, recruitSteps, referrerView, salesMapFromKpiRows, salesFor,
  findDuplicateRecruit, withCrm, withFirstShift, firstShiftSearchFrom, stopReason, storyStage, otherCrmEmails, storyItems, countedDates, pendingItems, storyViews, reachPct, normIgHandle,
} from "../src/lib/referral-core.js";

let n = 0;
const ok = (c, m) => { assert.ok(c, m); n++; };
const eq = (a, b, m) => { assert.deepEqual(a, b, m); n++; };
const byKey = (ms) => Object.fromEntries(ms.map((m) => [m.key.split(":").pop(), m]));

// ── mesi ────────────────────────────────────────────────────────────────────
eq(addMonths("2026-11", 2), "2027-01", "anno che scatta");
eq(addMonths("2026-01", -1), "2025-12", "mese indietro");
eq(monthEnd("2028-02"), "2028-02-29", "bisestile");
eq(monthsSince("2026-11-20", "2027-01-05"), ["2026-11", "2026-12", "2027-01"]);
eq(monthsSince(null, "2027-01-05"), []);
{
  // venduto di un blocco = quota del venduto del mese pari ai turni del blocco
  const d = [...Array(20).fill("2026-11-10"), ...Array(15).fill("2026-12-10")];
  eq(blockSales(d, 0, 25, { "2026-11": 8000, "2026-12": 6000 }).sales, 10000, "20 turni di nov (tutto) + 5/15 di dic");
  eq(blockSales(d, 25, 35, { "2026-11": 8000, "2026-12": 6000 }).sales, 4000, "10/15 di dicembre");
  eq(blockSales(d, 0, 25, { "2026-11": 8000 }).sales, null, "manca dicembre = null");
}

// ── validazione ─────────────────────────────────────────────────────────────
ok(validateReferrer({ name: "" }).error, "nome obbligatorio");
ok(validateReferrer({ name: "Giulia", email: "x" }).error, "email non valida");
eq(validateReferrer({ name: " Giulia ", email: "G@Hoc.IT" }).value.email, "g@hoc.it");
ok(validateRecruit({ name: "Luca", referrerId: "rf_1", firstShiftAt: "2026-11-03" }).error, "primo turno senza formazione superata");
ok(validateRecruit({ name: "Luca", referrerId: "rf_1", interviewAt: "2026-11-05", trainingAt: "2026-11-01" }).error, "formazione prima del colloquio");
ok(validateRecruit({ name: "Luca", referrerId: "rf_1", trainingAt: "2026-13-01" }).error, "data impossibile");
eq(validateRecruit({ name: "Luca", referrerId: "rf_1", shiftsManual: "30" }).value.shiftsManual, 30);
eq(validateRecruit({ name: "Luca", referrerId: "rf_1", shiftsManual: "" }).value.shiftsManual, null, "vuoto = automatico");
ok(validateRecruit({ name: "Luca", referrerId: "rf_1", shiftsManual: "3,5" }).error, "turni non interi");
eq([parseFx("0,86"), parseFx(" 0.9 "), parseFx("86"), parseFx(""), parseFx(null)], [0.86, 0.9, null, null, null], "cambio inserito dall'HR");
ok(validateStory({ referrerId: "rf_1", agreedAt: "2026-11-10", publishedAt: ["2026-11-01"] }).error, "storia prima dell'accordo");
eq(validateStory({ referrerId: "rf_1", agreedAt: "2026-11-10", publishedAt: ["2026-11-20", "", "2026-11-12"] }).value.publishedAt, ["2026-11-12", "2026-11-20"]);

// ── un solo referente per persona ───────────────────────────────────────────
{
  const list = [{ id: "a", name: "Luca Rossi", hrPersonId: "p_1" }];
  ok(findDuplicateRecruit(list, { name: "luca  ROSSÌ" }), "stesso nome normalizzato");
  ok(findDuplicateRecruit(list, { name: "Altro", hrPersonId: "p_1" }), "stessa scheda HR");
  eq(findDuplicateRecruit(list, { name: "Luca Rossi" }, "a"), null, "sé stesso in modifica non è un doppione");
}

// ── storie ──────────────────────────────────────────────────────────────────
{
  const st = { id: "s1", agreedAt: "2026-11-01", publishedAt: ["2026-11-05"] };
  eq(storyMilestone(st, { today: "2026-11-10" }).status, "in_attesa", "1 storia su 2");
  eq(storyMilestone({ ...st, publishedAt: ["2026-11-05", "2026-11-20"] }, { today: "2026-11-21" }).status, "maturato");
  eq(storyMilestone({ ...st, publishedAt: ["2026-11-05", "2026-12-05"] }, { today: "2026-12-06" }).status, "perso", "la seconda fuori dai 30 giorni");
  eq(storyMilestone(st, { today: "2026-12-02" }).status, "perso", "scaduta");
  const paid = { "story:s1": { amountEur: 50, paidAt: "2026-11-30" } };
  eq(storyMilestone(st, { today: "2027-01-01", paid }).status, "pagato", "il pagamento vince su tutto");
}

// ── percorso completo (Luca, primo turno il 3 novembre, un turno al giorno) ──
const luca = { id: "rc1", name: "Luca", referrerId: "rf1", interviewAt: "2026-10-20", trainingAt: "2026-10-27", trainingPassed: true, firstShiftAt: "2026-11-03" };
const FX = { "2026-11": 0.86, "2026-12": 0.86, "2027-01": 0.86 };
const turni = (n, from = "2026-11-03") => Array.from({ length: n }, (_, i) => { const d = new Date(`${from}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + i); return d.toISOString().slice(0, 10); });
{
  // a novembre, 8 turni fatti: niente è ancora sbloccato, la percentuale cresce
  const m = byKey(recruitMilestones(luca, { today: "2026-11-10", salesByMonth: { "2026-11": 2000 }, shiftDates: turni(8) }));
  eq(m.first_shift.status, "maturato", "primo turno dopo la formazione = 50€");
  eq([m.commission_1.status, m.commission_1.salesUsd, m.commission_1.amountUsd], ["in_corso", 2000, 100], "8 turni su 25: si vede quanto sta maturando");
  eq(m.commission_2.status, "in_attesa");
  eq(m.shifts_25.why, "8 turni su 25");
  eq(byKey(recruitMilestones(luca, { today: "2026-11-10" })).shifts_25.why, "Turni non ancora letti da CreatorsPro");
}
{
  // a febbraio: 60 turni (3 nov → 1 gen); nov 28 turni $8.400, dic 31 $6.200, gen 1 $100
  const sales = { "2026-11": 8400, "2026-12": 6200, "2027-01": 100 };
  const ms = recruitMilestones(luca, { today: "2027-02-05", salesByMonth: sales, shiftDates: turni(60), fx: FX });
  const m = byKey(ms);
  eq([m.commission_1.salesUsd, m.commission_1.amountUsd, m.commission_1.amountEur], [7500, 375, 322.5], "turni 1-25 tutti a novembre: 25/28 di $8.400");
  eq(m.commission_1.unlockedAt, "2026-11-27", "sbloccata al 25º turno");
  eq([m.commission_2.salesUsd, m.commission_2.amountUsd], [5300, 132.5], "turni 26-50: 3/28 di nov (900) + 22/31 di dic (4.400)");
  eq(m.commission_2.month, "2026-12", "cambio del mese in cui si sblocca");
  eq([m.shifts_25.status, m.shifts_50.status, m.shifts_75.status], ["maturato", "maturato", "in_attesa"], "i €100 si accumulano");
  eq(m.shifts_75.why, "60 turni su 75");
  eq(summarize(ms).maturato, 50 + 322.5 + 113.95 + 200, "totale maturato");
}
{
  // l'esempio di Nicholas: entra il 15 del mese, esce (o viene mandato via) dopo 20 turni → nessuna percentuale
  const r = { ...luca, firstShiftAt: "2026-11-15", exitedAt: "2026-12-05" };
  const m = byKey(recruitMilestones(r, { today: "2027-01-10", salesByMonth: { "2026-11": 4000, "2026-12": 900 }, shiftDates: turni(20, "2026-11-15"), fx: FX }));
  eq(m.first_shift.status, "maturato");
  eq([m.commission_1.status, m.commission_2.status, m.shifts_25.status], ["perso", "perso", "perso"]);
  eq(m.commission_1.why, "Uscita dopo 20 turni: la percentuale si sblocca solo a 25 turni");
  // stesso ingresso, resta: 25º turno il 9 dicembre, cambio di dicembre
  const r2 = { ...luca, firstShiftAt: "2026-11-15" };
  const m2 = byKey(recruitMilestones(r2, { today: "2027-01-10", salesByMonth: { "2026-11": 4000, "2026-12": 3100 }, shiftDates: turni(40, "2026-11-15"), fx: FX }));
  eq([m2.commission_1.status, m2.commission_1.unlockedAt, m2.commission_1.salesUsd], ["maturato", "2026-12-09", 4000 + 3100 * 9 / 24], "16 turni di nov + 9 su 24 di dic");
}
{
  // blocco finito nel mese in corso: la cifra si chiude a fine mese
  const m = byKey(recruitMilestones(luca, { today: "2026-11-29", salesByMonth: { "2026-11": 5000 }, shiftDates: turni(27), fx: FX }));
  eq([m.commission_1.status, m.commission_1.why], ["in_corso", "25 turni fatti: la cifra si chiude a fine mese col venduto Infloww"]);
}
{
  // cambio mancante: la percentuale resta in dollari, fuori dal totale in euro
  const ms = recruitMilestones(luca, { today: "2027-02-05", salesByMonth: { "2026-11": 8400, "2026-12": 6200, "2027-01": 100 }, shiftDates: turni(60), fx: { "2026-11": 0.86 } });
  const m = byKey(ms);
  eq([m.commission_2.status, m.commission_2.amountEur, m.commission_2.fxMissing], ["maturato", null, true]);
  eq(summarize(ms).senzaCambioUsd, 132.5, "i dollari senza cambio a parte");
}
{
  // turni scritti a mano: servono anche i venduti dei blocchi a mano
  let m = byKey(recruitMilestones({ ...luca, shiftsManual: 52 }, { today: "2027-02-05", shiftDates: turni(3), fx: FX }));
  eq([m.shifts_50.status, m.shifts_50.unlockedAt, m.shifts_75.why], ["maturato", null, "52 turni su 75"]);
  eq(m.commission_1.status, "in_attesa", "senza il venduto a mano non si calcola");
  m = byKey(recruitMilestones({ ...luca, shiftsManual: 52, blockSalesManual: [6000, null] }, { today: "2027-02-05", fx: { "2027-02": 0.9 } }));
  eq([m.commission_1.status, m.commission_1.amountUsd, m.commission_1.amountEur], ["maturato", 300, 270], "venduto a mano, cambio del mese in corso");
}
{
  // blocco senza vendite = niente percentuale; mese non importato = in attesa, mai perso
  let m = byKey(recruitMilestones(luca, { today: "2027-02-05", salesByMonth: { "2026-11": 0, "2026-12": 0, "2027-01": 0 }, shiftDates: turni(60), fx: FX }));
  eq(m.commission_1.status, "perso");
  m = byKey(recruitMilestones(luca, { today: "2027-02-05", salesByMonth: { "2026-11": 1000 }, shiftDates: turni(60), fx: FX }));
  eq([m.commission_1.status, m.commission_2.status], ["maturato", "in_attesa"]);
}
{
  const ms = recruitMilestones({ ...luca, trainingPassed: false, firstShiftAt: null }, { today: "2026-11-10" });
  ok(ms.every((x) => x.status === "perso"), "formazione non superata");
  const ms2 = recruitMilestones({ id: "x", name: "Ada", referrerId: "rf1" }, { today: "2026-11-10", shiftDates: turni(40) });
  ok(ms2.every((x) => x.status === "in_attesa"), "appena segnalata: i turni non contano prima del primo turno");
}
{
  // pagato: importo congelato anche se il venduto cambia dopo (export corretto)
  const paid = { "rc1:commission_1": { amountEur: 344, amountUsd: 400, paidAt: "2026-12-05" } };
  const m = byKey(recruitMilestones(luca, { today: "2027-02-05", salesByMonth: { "2026-11": 9999 }, shiftDates: turni(30), fx: FX, paid }));
  eq([m.commission_1.status, m.commission_1.amountEur, m.commission_1.amountUsd], ["pagato", 344, 400]);
}
{
  // vista del referente: niente note HR, nome Infloww, scheda HR
  const r = { ...luca, note: "nota interna", inflowwName: "Luca R", hrPersonId: "p_x" };
  const ms = recruitMilestones(r, { today: "2026-11-10", shiftDates: turni(3) });
  const v = referrerView(r, ms, recruitSteps(r, ms, { today: "2026-11-10" }));
  const s = JSON.stringify(v);
  ok(!s.includes("nota interna") && !s.includes("Luca R") && !s.includes("p_x"), "il referente non vede i dati interni");
  eq(v.next, "rc1:shifts_25", "prossima tappa = 25 turni");
}
{
  const now = Date.parse("2026-11-10T12:00:00Z");
  const map = shiftDatesFromWages([
    { member_id: 7, member_name: "luca cp", shifts: [{ started_at: "2026-11-03T23:30:00Z" }, { started_at: "2026-11-20T10:00:00Z" }] },
    { member_id: 8, member_name: "Ada Neri", shifts: [{ started_at: "2026-11-04T10:00:00Z" }] },
  ], { 7: "Luca Verdi" }, now);
  eq(map, { "luca verdi": ["2026-11-04"], "ada neri": ["2026-11-04"] }, "23:30 UTC = giorno dopo a Roma; turno futuro escluso");
}


// ── dashboard del programma ─────────────────────────────────────────────────
{
  const today = "2027-03-01";
  const mk = (id, ref, o = {}, salesByMonth = {}, shiftDates = null) => {
    const r = { id, name: id, referrerId: ref, trainingPassed: true, firstShiftAt: "2026-11-03", createdAt: Date.parse("2026-10-15"), ...o };
    return { ...r, metrics: recruitMetrics(r, { salesByMonth, shiftDates }), milestones: recruitMilestones(r, { today, salesByMonth, shiftDates, fx: FX }) };
  };
  const recs = [
    mk("a", "g", { storyId: "s1" }, { "2026-11": 5000, "2026-12": 5000 }, turni(40)),   // 25 turni, $200/turno
    mk("b", "g", {}, { "2026-11": 1000 }, turni(10)),                                     // 10 turni, ancora dentro
    mk("c", "m", { exitedAt: "2026-11-20" }, { "2026-11": 300 }, turni(6)),               // uscita a 6 turni
    mk("d", "m", { trainingPassed: false, firstShiftAt: null }),                         // formazione non superata
    mk("e", "m", {}, { "2026-11": 100 }, turni(28)),                                      // 25 turni, $100/turno... (28 turni a nov)
  ];
  const stories = [
    { id: "s1", referrerId: "g", agreedAt: "2026-10-01", publishedAt: ["2026-10-02", "2026-10-05"] },
    { id: "s2", referrerId: "m", agreedAt: "2026-10-01", publishedAt: ["2026-10-02"] },
  ].map((s) => ({ ...s, milestone: storyMilestone(s, { today }) }));
  const d = buildDashboard({ referrers: [{ id: "g", name: "Giulia" }, { id: "m", name: "Marco" }], recruits: recs, stories, fx: FX, today });
  // chi ha superato la formazione ha passato il colloquio, anche senza la data scritta (07/11/2026)
  eq(d.funnel.map((f) => f.n), [5, 4, 4, 4, 2, 0, 0], "imbuto");
  eq([d.storyStats.published, d.storyStats.expired, d.storyStats.publishers, d.storyStats.recruitsFromStories], [1, 1, 1, 1], "storie");
  eq(d.storyStats.byReferrer[0].name, "Giulia", "chi ha pubblicato in cima");
  const g = d.quality.find((q) => q.name === "Giulia"), m = d.quality.find((q) => q.name === "Marco");
  eq([g.referred, g.reached25, g.decided, g.fewData], [2, 1, 1, true], "Giulia: pochi dati, non si giudica");
  eq(g.tenurePct, null);
  eq([m.reached25, m.decided, m.tenurePct], [1, 3, 33.3], "Marco: 1 su 3 decise arriva a 25 turni");
  ok(g.perShift > m.perShift && g.vsAvg > 1 && m.vsAvg < 1, "venduto a turno contro la media del programma");
  eq(recs[2].metrics.perShift, 50, "6 turni: venduto a turno calcolato (≥5)");
  eq(d.quality[0].name, "Giulia", "a pari 25 turni, prima chi vende di più a turno");
  ok(d.economics.costEur > 0 && d.economics.marginEur > 0 && d.economics.costPer25 === Math.round(d.economics.costEur / 2 * 100) / 100, "costo e ritorno");
  eq(d.trend, [{ month: "2026-10", referred: 5, started: 0 }, { month: "2026-11", referred: 0, started: 4 }], "andamento");
  const gap = buildDashboard({ today, recruits: [mk("x", "g", { createdAt: Date.parse("2026-08-10") }), mk("y", "g", { createdAt: Date.parse("2026-10-10"), trainingPassed: false, firstShiftAt: null })] });
  eq(gap.trend.map((x) => x.month), ["2026-08", "2026-09", "2026-10", "2026-11"], "i mesi vuoti restano, a zero");
  eq(recruitSteps({ id: "z", trainingPassed: false }, [], { today }).closedWhy, "Formazione non superata");
  eq(buildDashboard({ today }).economics.costPer25, null, "programma vuoto: niente divisioni per zero");
}


// ── missioni e buste ────────────────────────────────────────────────────────
{
  const today = "2027-02-05";
  const sales = { "2026-11": 8400, "2026-12": 6200, "2027-01": 100 };
  const paid = { "rc1:first_shift": { amountEur: 50, paidAt: "2026-11-30" } };
  const ms = recruitMilestones(luca, { today, salesByMonth: sales, shiftDates: turni(60), fx: { "2026-11": 0.86 }, paid });
  const m = byKey(ms);
  eq(missionProgress(m.shifts_75, luca), { done: 60, target: 75, unit: "turni" });
  eq(missionProgress(m.shifts_25, luca), { done: 25, target: 25, unit: "turni" }, "completata non va oltre il traguardo");
  eq(missionProgress(m.first_shift, luca), { done: 3, target: 3, unit: "tappe" });
  eq(missionProgress(m.first_shift, { interviewAt: "2026-10-20" }), { done: 1, target: 3, unit: "tappe" });
  eq(missionProgress(byKey(recruitMilestones(luca, { today: "2026-11-10" })).shifts_25, luca), null, "turni non letti: niente barra finta");
  const st = { id: "s", referrerId: "rf1", agreedAt: "2026-11-01", publishedAt: ["2026-11-02"] };
  eq(missionProgress(storyMilestone(st, { today: "2026-11-05" })), { done: 1, target: 2, unit: "storie" });
  eq(payslipMonth({ unlockedAt: "2026-12-07" }, today), "2026-12");
  eq(payslipMonth({ paidAt: "2026-11-30" }, today), "2026-11");
  eq(payslipMonth({}, today), "2027-02", "senza date: busta del mese in corso");
  const story = { referrerId: "rf1", milestone: storyMilestone({ ...st, publishedAt: ["2026-11-02", "2026-11-09"] }, { today }) };
  const slips = buildPayslips({ referrers: [{ id: "rf1", name: "Giulia" }], recruits: [{ id: "rc1", name: "Luca", referrerId: "rf1", milestones: ms }], stories: [story], today });
  eq(slips.map((b) => b.month), ["2026-12", "2026-11"], "una busta per mese di sblocco, la più recente prima");
  const nov = slips.find((b) => b.month === "2026-11"), dic = slips.find((b) => b.month === "2026-12");
  eq([nov.paidEur, nov.dueEur], [50, 50 + 100 + 322.5], "novembre: primo turno pagato; storie, 25 turni e 5% da pagare");
  eq([dic.dueEur, dic.waitingFxUsd], [100, 132.5], "dicembre: 50 turni da pagare, 2,5% in attesa del cambio");
  ok(!slips.some((b) => b.lines.some((l) => l.label.includes("75"))), "le missioni non completate non entrano nella busta");
  const csv = payslipsCsv([nov]);
  ok(csv.split("\n").length === 1 + nov.lines.length && csv.includes(";322,5;") && csv.includes('"pagato"'), "CSV per Excel italiano");
  eq(hrInbox({ toPay: [1, 2, 3], fxMonths: ["2026-11", "2026-12"], fx: { "2026-11": 0.86 } }), { toPay: 3, fxMissing: 1, toLink: 0, count: 4 });
  eq(hrInbox({ toPay: [1], toLink: 2 }), { toPay: 1, fxMissing: 0, toLink: 2, count: 3 }, "il numerino conta anche chi è da collegare");
}

// ── venduto Infloww ─────────────────────────────────────────────────────────
{
  const map = salesMapFromKpiRows([{ employee: "Luca Rossi", sales: 100.5 }, { employee: "Luca Rossi", sales: 50 }, { employee: "Ada", sales: "20" }, { sales: 9 }]);
  eq(map, { "Luca Rossi": 150.5, Ada: 20 }, "una riga per gruppo: si sommano");
  eq(salesFor(map, "luca rossi"), 150.5, "match normalizzato");
  eq(salesFor(map, "Nessuno"), 0, "mese importato, nome assente = 0");
  eq(salesFor(null, "Ada"), null, "mese non importato = null");
  eq(salesFor({ "Ada B": 1, "ada b": 2 }, "ADA B"), null, "ambiguo = null, mai a caso");
}

// ── la simulazione della tabella del 26/10: $5k ogni 25 turni, 75 turni ─────
{
  const sales = { "2026-11": 5600, "2026-12": 6200, "2027-01": 3000 }; // 28 + 31 + 16 turni, $200 a turno
  const ms = recruitMilestones(luca, { today: "2027-02-05", salesByMonth: sales, shiftDates: turni(75), fx: FX });
  const story = storyMilestone({ id: "s", agreedAt: "2026-10-01", publishedAt: ["2026-10-02", "2026-10-09"] }, { today: "2027-02-05" });
  const t = summarize([...ms, story]);
  // 50 storia + 50 turno + 300 turni + 5%·5000·0,86 (215) + 2,5%·5000·0,86 (107,5)
  eq(t.maturato, 722.5, "stessa cifra della tabella: cambiano le condizioni, non il totale");
}
// ── simulazione lato server con KV finto: HR registra, Infloww importa, si paga ──
{
  const { registerHooks } = await import("node:module");
  const { pathToFileURL } = await import("node:url");
  const path = await import("node:path");
  const SRC = path.resolve(path.dirname(new URL(import.meta.url).pathname), "../src");
  const store = new Map();
  const clone = (v) => (v === undefined ? null : JSON.parse(JSON.stringify(v)));
  const hash = (k) => { if (!store.has(k)) store.set(k, {}); return store.get(k); };
  let kvReads = 0;
  const kv = {
    async get(k) { if (k.startsWith("ops_kpi:monthly:")) kvReads++; return store.has(k) ? clone(store.get(k)) : null; },
    async set(k, v) { store.set(k, typeof v === "string" ? JSON.parse(v) : clone(v)); return "OK"; },
    async del(k) { store.delete(k); return 1; },
    async hset(k, obj) { Object.assign(hash(k), clone(obj)); return 1; },
    async hsetnx(k, f, v) { const h = hash(k); if (f in h) return 0; h[f] = v; return 1; },
    async hget(k, f) { return store.get(k)?.[f] ?? null; },
    async hgetall(k) { const h = store.get(k); return h && Object.keys(h).length ? clone(h) : null; },
    async hdel(k, f) { if (store.get(k)) delete store.get(k)[f]; return 1; },
    async lpush(k, v) { if (!store.has(k)) store.set(k, []); store.get(k).unshift(v); return 1; },
    async ltrim() { return "OK"; },
    async lrange(k, a, b) { return (store.get(k) || []).slice(a, b + 1); },
    async zscore(k, m) { return store.get(k)?.[m] ?? null; },
    async zrange(k) { return Object.keys(store.get(k) || {}).sort().reverse(); },
  };
  globalThis.__refFakeKv = kv;
  registerHooks({
    resolve(specifier, context, next) {
      if (specifier === "@vercel/kv") return { url: "data:text/javascript,export const kv = globalThis.__refFakeKv;", shortCircuit: true };
      if (specifier.startsWith("@/")) { const p = path.join(SRC, specifier.slice(2)); return next(pathToFileURL(p.endsWith(".js") ? p : `${p}.js`).href, context); }
      if (specifier.startsWith(".") && !/\.(m?js|json)$/.test(specifier)) return next(`${specifier}.js`, context);
      return next(specifier, context);
    },
  });
  const L = await import("../src/lib/referral.js");
  const hr = { id: "u_hr", name: "HR Prova" };
  const NOW = Date.parse("2027-02-05T10:00:00Z");

  const giulia = await L.saveReferrer({ input: { name: "Giulia Bianchi", email: "Giulia@Example.com" }, actor: hr });
  await assert.rejects(L.saveReferrer({ input: { name: "Altra", email: "giulia@example.com" }, actor: hr }), /già un referente/);
  // la scheda CRM di Luca, collegata a Infloww dalla scheda (hr:operator-links): il programma prende il nome da lì
  const P_LUCA = "p_0123456789abcdef";
  store.set(`hr:person:${P_LUCA}`, { id: P_LUCA, fields: { firstName: "Luca", surname: "Verdi", collaborationStatus: "Attiva" }, fieldUpdatedAt: {} });
  hash("hr:operator-links")[P_LUCA] = JSON.stringify({ inflowwName: "Luca Verdi", employeeId: "e1" });
  await assert.rejects(L.saveRecruit({ input: { name: "Luca Verdi", referrerId: giulia.id, hrPersonId: "p_ffffffffffffffff" }, actor: hr }), /Scheda del CRM non trovata/);
  n++;
  // nessuna data di primo turno: si legge da CreatorsPro (primo turno dopo la formazione del 27/10)
  const luca = await L.saveRecruit({ input: { name: "Luca Verdi", referrerId: giulia.id, hrPersonId: P_LUCA, inflowwName: "Altro Nome", interviewAt: "2026-10-20", trainingAt: "2026-10-27", trainingPassed: true }, actor: hr });
  ok(!("inflowwName" in luca), "il nome Infloww non si scrive più sulla persona portata");
  await assert.rejects(L.saveRecruit({ input: { name: "luca verdi", referrerId: giulia.id }, actor: hr }), /un solo referente/, "doppione rifiutato");
  await assert.rejects(L.saveRecruit({ input: { name: "Giulia Bianchi", referrerId: giulia.id }, actor: hr }), /sé stessi/);
  n += 3;

  // Infloww: novembre e dicembre importati (una riga per gruppo), gennaio no
  const h = hash("ops_kpi:imports");
  h["monthly:2026-11"] = Date.now() - 2000; h["monthly:2026-12"] = Date.now() - 1000;
  store.set("ops_kpi:monthly:2026-11", [{ employee: "Luca Verdi", sales: 6000 }, { employee: "Luca Verdi", sales: 2000 }, { employee: "Altro", sales: 99 }]);
  store.set("ops_kpi:monthly:2026-12", [{ employee: "luca verdi", sales: 6000 }]);
  // turni CreatorsPro già letti (mappa piccola fresca): 20 a novembre, 15 a dicembre
  const days = (m, k) => Array.from({ length: k }, (_, i) => `${m}-${String(i + 3).padStart(2, "0")}`);
  store.set("referral:shifts:2026-10", { v: 2, builtAt: NOW, map: { "luca verdi": ["2026-10-25"] } }); // prima della formazione: non conta
  store.set("referral:shifts:2026-11", { v: 2, builtAt: NOW, map: { "luca verdi": days("2026-11", 20) } });
  store.set("referral:shifts:2026-12", { v: 2, builtAt: NOW, map: { "luca verdi": days("2026-12", 15) } });
  store.set("referral:shifts:2027-01", { v: 2, builtAt: NOW, map: {} });
  store.set("referral:shifts:2027-02", { v: 2, builtAt: NOW, map: {} });

  let st = await L.loadState({ now: NOW });
  const r = st.recruits[0];
  eq([r.inflowwName, r.firstShiftAt, r.firstShiftSource], ["Luca Verdi", "2026-11-03", "cp"], "nome dalla scheda CRM, primo turno da CreatorsPro");
  const m = Object.fromEntries(r.milestones.map((x) => [x.key.split(":").pop(), x]));
  eq([m.commission_1.salesUsd, m.commission_1.amountUsd, m.commission_1.month], [10000, 500, "2026-12"], "Infloww ripartito sui turni: nov intero + 5/15 di dic");
  eq([m.commission_2.status, m.commission_2.amountUsd], ["in_corso", 100], "35 turni su 50");
  eq([m.shifts_25.status, m.shifts_50.why], ["maturato", "35 turni su 50"], "turni letti da CreatorsPro");
  eq(m.commission_1.fxMissing, true, "senza cambio la provvigione resta in dollari");
  eq(st.toPay.length, 3, "primo turno + percentuale 1-25 + 25 turni");
  eq(st.fxMonths, ["2026-12"], "mesi a cui serve il cambio");
  ok(store.has("referral:sales:2026-11"), "mappa del mese salvata");

  // seconda lettura: niente ops_kpi (pesante) riletto
  const before = kvReads; await L.loadState({ now: NOW });
  const opsReads = kvReads - before;
  eq(opsReads, 0, "seconda lettura: ops_kpi (pesante) non riletto");

  // paga il primo turno, due volte no
  await L.markPaid(`${luca.id}:first_shift`, hr, { now: NOW });
  await assert.rejects(L.markPaid(`${luca.id}:first_shift`, hr, { now: NOW }), /non è da pagare|Già/);
  await assert.rejects(L.markPaid(`${luca.id}:shifts_50`, hr, { now: NOW }), /non è da pagare/);
  await assert.rejects(L.markPaid(`${luca.id}:commission_1`, hr, { now: NOW }), /Manca il cambio/);
  await assert.rejects(L.setFx("2026-11", "86", hr), /Cambio non valido/);
  n += 4;
  eq(await L.setFx("2026-12", "0,86", hr), 0.86);
  eq((await L.getFx())["2026-12"], 0.86);
  // export di novembre corretto dopo il pagamento della provvigione: l'importo pagato non cambia
  await L.markPaid(`${luca.id}:commission_1`, hr, { now: NOW });
  store.set("ops_kpi:monthly:2026-11", [{ employee: "Luca Verdi", sales: 1 }]); h["monthly:2026-11"] = NOW + 1;
  st = await L.loadState({ now: NOW + 2 });
  const c1 = st.recruits[0].milestones.find((x) => x.key.endsWith("commission_1"));
  eq([c1.status, c1.amountUsd], ["pagato", 500], "pagato = congelato");
  await assert.rejects(L.saveRecruit({ id: luca.id, input: { name: "Luca Verdi", referrerId: (await L.saveReferrer({ input: { name: "Marco" }, actor: hr })).id, trainingPassed: true }, actor: hr }), /già premi pagati/);
  await assert.rejects(L.deleteRecruit(luca.id, hr), /già pagati/);
  await assert.rejects(L.deleteReferrer(giulia.id, hr), /collegate/);
  n += 3;

  // storie
  const s = await L.saveStory({ input: { referrerId: giulia.id, agreedAt: "2026-10-01", publishedAt: ["2026-10-03", "2026-10-20"] }, actor: hr });
  st = await L.loadState({ now: NOW });
  ok(st.toPay.some((x) => x.key === `story:${s.id}`), "storie maturate da pagare");

  // vista del referente: abbinata per email verificata, poi per userId
  const none = await L.findReferrerForUser({ userId: "u_x", verifiedEmails: ["altro@example.com"] });
  eq(none, null, "email diversa: niente");
  const me = await L.findReferrerForUser({ userId: "u_giulia", verifiedEmails: ["GIULIA@example.com"] });
  eq(me?.id, giulia.id, "abbinata per email verificata");
  const again = await L.findReferrerForUser({ userId: "u_giulia", verifiedEmails: [] });
  eq(again?.id, giulia.id, "poi per userId");
  const dash = await L.referrerDashboard(me, { now: NOW });
  ok(dash.recruits.length === 1 && dash.stories.length === 1, "vede la sua persona e le sue storie");
  ok(!JSON.stringify(dash).includes("inflowwName") && !JSON.stringify(dash).includes("hrPersonId"), "niente dati interni");
  ok(dash.totals.pagato === 50 + 430, `pagato ${dash.totals.pagato}`);
  ok((await L.listAudit()).length > 5, "registro delle azioni");
  // badge HR: cache, svuotata a ogni modifica
  const ib = await L.getInbox({ now: NOW });
  ok(ib.count >= 1 && store.has("referral:inbox"), `badge HR (${ib.count}) in cache`);
  await L.setFx("2027-01", "0,9", hr);
  ok(!store.has("referral:inbox"), "una modifica svuota la cache del badge");
  ok((await L.referrerDashboard(me, { now: NOW })).payslips.length >= 1, "il referente vede le sue buste");

  // scheda senza Infloww: collegamento da Porta un amico (linkRecruitsToInfloww, 30/11/2026)
  {
    kv.smembers ||= async (k) => clone(store.get(k)) || [];
    kv.mget ||= async (...ks) => ks.map((k) => (store.has(k) ? clone(store.get(k)) : null));
    const PD = "p_00000000000000d1", PO1 = "p_00000000000000e1", PO2 = "p_00000000000000e2";
    const card = (id, firstName, surname) => store.set(`hr:person:${id}`, { id, fields: { firstName, surname, collaborationStatus: "In ingresso" }, fieldUpdatedAt: {} });
    card(PD, "Davide", "Prova"); card(PO1, "Ugo", "Doppio"); card(PO2, "Ugo", "Doppio");
    const keepIndex = store.get("hr:people:index"); store.set("hr:people:index", [P_LUCA, PD, PO1, PO2]);
    store.set("infloww:roster:cache", { employees: [{ employeeId: "77", employeeName: "Davide Prova" }, { employeeId: "78", employeeName: "Ugo Doppio" }], fetched_at: NOW });
    const d = await L.saveRecruit({ input: { name: "Davide Prova", referrerId: giulia.id, hrPersonId: PD }, actor: hr });
    const u = await L.saveRecruit({ input: { name: "Ugo Doppio", referrerId: giulia.id, hrPersonId: PO1 }, actor: hr });
    const cx = await L.crmContext([{ ...d }, { ...u }]);
    eq(cx.operatorMatches, { [PD]: { name: "Davide Prova", kind: "esatto" } }, "proposta; due schede omonime: niente proposta");
    const ibBefore = await L.getInbox({ now: NOW });
    eq(ibBefore.toLink, 1, "il numerino conta la persona da collegare");
    const bad = await L.linkRecruitsToInfloww([{ recruitId: d.id, inflowwName: "Ugo Doppio" }, { recruitId: u.id, inflowwName: "Ugo Doppio" }, { recruitId: "rc_x", inflowwName: "Davide Prova" }], hr);
    eq([bad.linked.length, bad.skipped.length], [0, 3], "si accetta solo il nome proposto adesso");
    const good = await L.linkRecruitsToInfloww([{ recruitId: d.id, inflowwName: "Davide Prova" }], hr);
    eq(good, { linked: [{ recruitId: d.id, inflowwName: "Davide Prova" }], skipped: [] });
    const l = clone(hash("hr:operator-links")[PD]); const lo = typeof l === "string" ? JSON.parse(l) : l;
    eq([lo.inflowwName, lo.by], ["Davide Prova", "HR Prova"], "collegamento scritto con l'autore");
    eq((await L.getInbox({ now: NOW })).toLink, 0, "collegata: il numerino scende subito");
    await L.deleteRecruit(d.id, hr); await L.deleteRecruit(u.id, hr);
    if (keepIndex === undefined) store.delete("hr:people:index"); else store.set("hr:people:index", keepIndex);
    // mappa dei turni di prima (senza versione): si ricostruisce, non si usa
    store.set("referral:shifts:2026-11", { builtAt: NOW, map: { "luca verdi": days("2026-11", 25) } });
    const vecchia = (await L.loadState({ now: NOW })).recruits.find((x) => x.id === luca.id);
    ok(vecchia.milestones.find((x) => x.key.endsWith("shifts_50")).shiftsDone !== 40, "la mappa vecchia non si usa");
    store.set("referral:shifts:2026-11", { v: 2, builtAt: NOW, map: { "luca verdi": days("2026-11", 20) } });
  }

  // la scheda nasce dopo la formazione: collegamento in un clic dall'avviso (linkCrm)
  {
    const ada = await L.saveRecruit({ input: { name: "Ada Neri", referrerId: giulia.id, interviewAt: "2027-01-10", interviewPassed: true }, actor: hr });
    const bea = await L.saveRecruit({ input: { name: "Bea Neri", referrerId: giulia.id }, actor: hr });
    const P_ADA = "p_00000000000000ad";
    store.set(`hr:person:${P_ADA}`, { id: P_ADA, fields: { firstName: "Ada", surname: "Neri", collaborationStatus: "In ingresso" }, fieldUpdatedAt: {} });
    const res = await L.linkRecruitsToCrm([{ recruitId: ada.id, hrPersonId: P_ADA }, { recruitId: bea.id, hrPersonId: P_ADA }, { recruitId: bea.id, hrPersonId: "p_ffffffffffffffff" }], hr);
    eq([res.linked.length, res.skipped.map((s) => s.error)], [1, ["Questa scheda è già di un'altra persona portata", "Scheda del CRM non trovata"]], "collega solo schede vere e libere");
    const again = await L.linkRecruitsToCrm([{ recruitId: ada.id, hrPersonId: P_ADA }], hr);
    eq(again.skipped[0]?.error, "Ha già la sua scheda", "una persona collegata non si ricollega da qui");
    await L.deleteRecruit(ada.id, hr); await L.deleteRecruit(bea.id, hr);
  }

  // la scheda passa a «Uscita» nel CRM: il programma lo sa da solo, i premi non raggiunti si perdono
  store.set(`hr:person:${P_LUCA}`, { id: P_LUCA, fields: { firstName: "Luca", surname: "Verdi", collaborationStatus: "Uscita", endDate: "2027-01-20" }, fieldUpdatedAt: {} });
  st = await L.loadState({ now: NOW });
  const ex = st.recruits[0];
  eq([ex.exitedAt, ex.exitSource], ["2027-01-20", "crm"], "uscita letta dal CRM");
  eq(ex.milestones.find((x) => x.key.endsWith("shifts_50")).status, "perso", "uscita a 35 turni: il premio dei 50 si perde");
  eq(ex.milestones.find((x) => x.key.endsWith("first_shift")).status, "pagato", "il già pagato resta");
  // scollegata da Infloww: turni e venduto non si leggono più (mai «zero» per un dato mancante)
  delete store.get("hr:operator-links")[P_LUCA];
  store.set(`hr:person:${P_LUCA}`, { id: P_LUCA, fields: { firstName: "Luca", surname: "Verdi", collaborationStatus: "Attiva" }, fieldUpdatedAt: {} });
  st = await L.loadState({ now: NOW });
  const un = st.recruits[0];
  eq([un.inflowwName, un.firstShiftSource, un.milestones.find((x) => x.key.endsWith("shifts_25")).status], [null, null, "in_attesa"], "senza collegamento niente turni: in attesa, mai perso");
  eq(un.milestones.find((x) => x.key.endsWith("first_shift")).status, "pagato", "pagato resta pagato");
}

ok(R.version === "ref-4");

// ── collegamento al CRM (07/11/2026): Infloww, uscita e primo turno dalla scheda ──
{
  const base = { id: "rc9", name: "Ada Neri", referrerId: "r", trainingAt: "2026-11-10", trainingPassed: true, createdAt: Date.parse("2026-11-02T10:00:00Z") };
  const person = { id: "p_1", fields: { firstName: "Ada", surname: "Neri", collaborationStatus: "Attiva" } };
  eq(withCrm(base, { person, link: { inflowwName: "Ada N" } }).inflowwName, "Ada N", "nome Infloww dal collegamento della scheda");
  eq(withCrm(base, { person, link: null }).inflowwName, null, "scheda non collegata: niente nome");
  eq(withCrm({ ...base, inflowwName: "vecchio" }, {}).inflowwName, null, "un nome scritto sulla persona portata non conta");
  const out = withCrm(base, { person: { ...person, fields: { ...person.fields, collaborationStatus: "Uscita", endDate: "2026-12-15" } }, today: "2027-01-02" });
  eq([out.exitedAt, out.exitSource], ["2026-12-15", "crm"], "uscita = fine collaborazione della scheda");
  const noEnd = withCrm(base, { person: { ...person, fields: { ...person.fields, collaborationStatus: "Uscita" }, fieldUpdatedAt: { collaborationStatus: Date.parse("2026-12-20T09:00:00Z") } }, today: "2027-01-02" });
  eq(noEnd.exitedAt, "2026-12-20", "senza fine collaborazione: giorno del cambio di fase");
  eq(withCrm(base, { person: { ...person, fields: { ...person.fields, collaborationStatus: "Uscita" } }, today: "2027-01-02" }).exitedAt, "2027-01-02", "senza nessuna data: oggi");
  eq(withCrm({ ...base, exitedAt: "2026-12-01" }, { person: { ...person, fields: { ...person.fields, collaborationStatus: "Uscita", endDate: "2026-12-15" } } }).exitSource, "manual", "la data scritta dall'HR vince");
  eq(withCrm(base, { person: { ...person, fields: { ...person.fields, collaborationStatus: "In uscita" } } }).exitedAt, undefined, "«In uscita» non è ancora uscita");

  eq(firstShiftSearchFrom(base), "2026-11-10", "si cerca dalla formazione");
  eq(firstShiftSearchFrom({ interviewAt: "2026-11-05" }), "2026-11-05", "poi dal colloquio");
  eq(firstShiftSearchFrom({ createdAt: base.createdAt }), "2026-11-02", "poi dal primo contatto");
  const days = ["2026-11-08", "2026-11-12", "2026-11-11"];
  eq(withFirstShift(base, days).firstShiftAt, "2026-11-11", "primo turno dopo la formazione (quello prima no)");
  eq(withFirstShift({ ...base, firstShiftAt: "2026-11-20" }, days).firstShiftSource, "manual", "la data scritta dall'HR vince");
  eq(withFirstShift({ ...base, trainingPassed: null }, days).firstShiftAt, undefined, "formazione non ancora superata: niente primo turno");
  eq(withFirstShift(base, null).firstShiftSource, null, "turni non letti");
  eq(withFirstShift(base, ["2026-11-01"]).firstShiftSource, null, "nessun turno dopo la formazione");
  const ms = recruitMilestones(withFirstShift(base, days), { today: "2026-11-20", shiftDates: days });
  eq([ms[0].status, ms[0].unlockedAt], ["maturato", "2026-11-11"], "il premio del primo turno si sblocca da solo");
  ok(!("inflowwName" in validateRecruit({ name: "X", referrerId: "r", inflowwName: "Y" }).value), "validazione: niente nome Infloww");
}

// ── prova: vale per chi scrive all'Area Partner entro il 30/11/2026 (ref-4) ──
{
  const { inCampaign, contactDay } = await import("../src/lib/referral-core.js");
  ok(inCampaign({ contactedAt: "2026-11-30" }), "il 30 novembre è dentro");
  ok(!inCampaign({ contactedAt: "2026-12-01" }), "il 1 dicembre è fuori");
  ok(inCampaign({}), "senza data non si toglie niente");
  eq(contactDay({ createdAt: Date.parse("2026-11-30T23:30:00+01:00") }), "2026-11-30", "giorno dell'inserimento in ora italiana");
  ok(!inCampaign({ createdAt: Date.parse("2026-12-01T00:10:00+01:00") }), "inserita il 1 dicembre (ora italiana) = fuori");
  ok(inCampaign({ contactedAt: "2026-11-28", createdAt: Date.parse("2026-12-03T10:00:00Z") }), "vince la data del contatto scritta dall'HR");
  const late = { ...luca, contactedAt: "2026-12-02" };
  const ms = recruitMilestones(late, { today: "2027-02-05", salesByMonth: { "2026-11": 8400, "2026-12": 6200, "2027-01": 100 }, shiftDates: turni(60), fx: FX });
  ok(ms.every((m) => m.status === "perso" && m.outOfCampaign), "fuori dalla prova: niente matura");
  ok(/Fuori dalla prova/.test(ms[0].why), ms[0].why);
  const msPaid = recruitMilestones(late, { today: "2027-02-05", shiftDates: turni(60), fx: FX, paid: { "rc1:first_shift": { amountEur: 50, paidAt: "2026-12-10" } } });
  eq(msPaid.find((m) => m.kind === "first_shift").status, "pagato", "il già pagato resta pagato");
  eq(storyMilestone({ id: "s9", agreedAt: "2026-12-01", publishedAt: ["2026-12-02", "2026-12-03"] }, { today: "2026-12-05" }).status, "perso", "storie concordate dopo la prova");
  eq(storyMilestone({ id: "s9", agreedAt: "2026-11-30", publishedAt: ["2026-12-02", "2026-12-03"] }, { today: "2026-12-05" }).status, "maturato", "concordate il 30/11, pubblicate dopo: valgono");
  eq(validateRecruit({ name: "X", referrerId: "r", contactedAt: "30/11" }).error, "Primo contatto: data non valida");
}

// ── esito del colloquio (07/11/2026): «non passato» chiude il percorso ──
{
  const v = validateRecruit({ name: "X", referrerId: "r", interviewAt: "2026-11-05", interviewPassed: "false" });
  eq([v.value.interviewPassed, v.value.trainingPassed], [false, null], "esito colloquio salvato");
  eq(validateRecruit({ name: "X", referrerId: "r", interviewPassed: false, trainingPassed: true }).error, "Con il colloquio non passato non c'è formazione superata");
  const r = { id: "rc5", name: "Ivo", referrerId: "r", interviewAt: "2026-11-05", interviewPassed: false, createdAt: Date.parse("2026-11-01T10:00:00Z") };
  eq(stopReason(r), "Non presa al colloquio");
  const ms = recruitMilestones(r, { today: "2026-11-20" });
  ok(ms.every((m) => m.status === "perso" && m.why === "Non presa al colloquio"), "tutti i premi persi con il motivo");
  const st = recruitSteps(r, ms, { today: "2026-11-20" });
  eq([st.next, st.closedWhy, st.steps.find((s) => s.key === "interview").failed], [null, "Non presa al colloquio", true], "percorso chiuso al colloquio");
  ok(recruitMetrics(r, {}).decided, "conta tra le persone «decise»");
  const open = { ...r, interviewPassed: null };
  eq(recruitSteps(open, recruitMilestones(open, { today: "2026-11-20" }), { today: "2026-11-20" }).next, "training", "senza esito: data del colloquio = fatto, prossima la formazione");
}

// ── storie: i passaggi dell'Area Partner (08/11/2026) ──
{
  const vs = (x) => validateStory({ referrerId: "rf_1", ...x });
  ok(vs({}).error, "serve almeno l'invio delle proposte o l'ok");
  { const v = vs({ sentAt: "2026-11-04" }).value; eq([v.sentAt, v.agreedAt, v.chosen, v.publishedAt, v.views, v.items.length, v.items[0].publishedAt], ["2026-11-04", null, null, [], null, 2, null], "solo proposte inviate"); }
  eq(vs({ sentAt: "2026-11-04", chosen: " 2 e 4 " }).value.chosen, "2 e 4");
  ok(vs({ sentAt: "2026-11-06", agreedAt: "2026-11-05" }).error, "ok prima dell'invio");
  ok(vs({ sentAt: "2026-11-04", publishedAt: ["2026-11-05"] }).error, "pubblicata senza ok");
  ok(vs({ agreedAt: "2026-11-05", views: "800" }).error, "visualizzazioni senza pubblicazione");
  eq(vs({ agreedAt: "2026-11-05", publishedAt: ["2026-11-05"], views: "1.234" }).value.views, 1234, "punto delle migliaia");
  ok(vs({ agreedAt: "2026-11-05", publishedAt: ["2026-11-05"], views: "tante" }).error, "visualizzazioni non numeriche");
  eq(vs({ agreedAt: "2026-11-04" }).value.sentAt, null, "le storie già concordate restano valide senza invio (dati di prima)");

  const sent = { id: "s20", referrerId: "rf_1", sentAt: "2026-11-04", publishedAt: [] };
  const m0 = storyMilestone(sent, { today: "2026-11-08" });
  eq([m0.status, m0.dueBy, m0.why], ["in_attesa", null, "Proposte inviate: storie da scegliere"], "prima dell'ok: nessun conto alla rovescia");
  eq(storyMilestone({ ...sent, chosen: "1 e 2" }, { today: "2026-11-08" }).why, "Storie scelte: in attesa dell'ok dell'Area Partner");
  eq(storyMilestone(sent, { today: "2026-12-01" }).status, "perso", "ok mai arrivato entro la fine della prova");
  eq(missionProgress(m0), null, "niente barra 0/2 prima dell'ok: si legge il passaggio");

  const st = (x) => storyStage({ ...sent, ...x }, { today: "2026-11-08" }).key;
  eq([st({}), st({ chosen: "1" }), st({ agreedAt: "2026-11-05" }), st({ agreedAt: "2026-11-05", publishedAt: ["2026-11-06"] })], ["inviate", "scelte", "concordate", "concordate"]);
  eq(storyStage({ ...sent, agreedAt: "2026-11-05", publishedAt: ["2026-11-07", "2026-11-07"] }, { today: "2026-11-08" }).label, "Visualizzazioni attese il 08/11/2026");
  const late = storyStage({ ...sent, agreedAt: "2026-11-05", publishedAt: ["2026-11-05", "2026-11-05"] }, { today: "2026-11-08" });
  eq([late.key, late.late], ["visualizzazioni", true], "visualizzazioni non arrivate dopo 24 ore");
  eq(st({ agreedAt: "2026-11-05", publishedAt: ["2026-11-05", "2026-11-05"], views: 900 }), "complete");
  // le visualizzazioni non condizionano il premio
  eq(storyMilestone({ ...sent, agreedAt: "2026-11-05", publishedAt: ["2026-11-05", "2026-11-05"] }, { today: "2026-11-08" }).status, "maturato");

  const rows = [
    { ...sent, id: "a", milestone: storyMilestone(sent, { today: "2026-11-08" }) },
    { ...sent, id: "b", referrerId: "rf_2", agreedAt: "2026-11-05", publishedAt: ["2026-11-05", "2026-11-05"], views: 1200 },
  ].map((x) => ({ ...x, milestone: storyMilestone(x, { today: "2026-11-08" }) }));
  const d = buildDashboard({ referrers: [{ id: "rf_1", name: "A" }, { id: "rf_2", name: "B" }], recruits: [], stories: rows, today: "2026-11-08" });
  eq([d.storyStats.proposed, d.storyStats.pending, d.storyStats.agreed, d.storyStats.published, d.storyStats.open, d.storyStats.views], [2, 1, 1, 1, 0, 1200], "statistiche: le proposte non concordate non sono «aperte»");
}

// ── prima di invitare: l'altra email della stessa persona nel CRM (08/11/2026) ──
{
  const people = [{ name: "Giulia Bianchi", emails: ["giulia.bianchi@houseofcreators.com", "Giulia.B@gmail.com"] }, { name: "Marco Rossi", emails: ["m@x.it"] }, { name: "Marco Rossi", emails: ["m2@x.it"] }];
  eq(otherCrmEmails(people, "giulia bianchi", "giulia.b@gmail.com"), ["giulia.bianchi@houseofcreators.com"], "maiuscole e email del referente escluse");
  eq(otherCrmEmails(people, "Marco Rossi", "x@y.it"), [], "due schede con lo stesso nome: non si indovina");
  eq(otherCrmEmails(people, "Luca Neri", "l@y.it"), [], "nessuna scheda");
  eq(otherCrmEmails([{ name: "Sara", emails: [null, "non-email"] }], "Sara", ""), [], "email vuote o non valide ignorate");
}

// ── storie riga per riga, screen dal referente, profilo Instagram (08/11/2026) ──
{
  const base = { id: "s30", referrerId: "rf_1", sentAt: "2026-11-04", agreedAt: "2026-11-05" };
  // schede di prima: publishedAt[] = righe già verificate
  const legacy = storyItems({ ...base, publishedAt: ["2026-11-06", "2026-11-05"], views: 900 });
  eq(legacy.map((i) => [i.n, i.publishedAt, i.verified, i.views]), [[1, "2026-11-05", true, 900], [2, "2026-11-06", true, null]], "le schede di prima si leggono come righe");
  // una caricata dal referente (da controllare) non conta finché l'Area Partner non conferma
  const mixed = { ...base, items: [{ n: 1, publishedAt: "2026-11-05", verified: true }, { n: 2, publishedAt: "2026-11-06", verified: null, pubShot: { path: "x" } }] };
  eq(countedDates(mixed), ["2026-11-05"], "conta solo la verificata");
  eq(pendingItems(mixed).map((i) => i.n), [2]);
  const m = storyMilestone(mixed, { today: "2026-11-08" });
  eq([m.status, m.published, m.toCheck], ["in_attesa", 1, 1]);
  ok(m.why.includes("uno screen da controllare"), "il motivo dice cosa manca");
  eq(storyStage(mixed, { today: "2026-11-08" }).key, "da_verificare", "prima di tutto gli screen da controllare");
  const ok2 = { ...mixed, items: [mixed.items[0], { ...mixed.items[1], verified: true }] };
  eq(storyMilestone(ok2, { today: "2026-11-08" }).status, "maturato", "confermata la seconda: maturato");
  eq(storyMilestone({ ...mixed, items: [mixed.items[0], { ...mixed.items[1], verified: false }] }, { today: "2026-11-08" }).status, "in_attesa", "screen rifiutato: non conta");
  // visualizzazioni per storia
  eq(storyViews({ items: [{ n: 1, views: 800 }, { n: 2, views: 450 }] }), 1250);
  eq(storyViews({ items: [{ n: 1 }, { n: 2 }] }), null);
  eq(storyStage({ ...ok2, items: [{ ...ok2.items[0], views: 800 }, ok2.items[1]] }, { today: "2026-11-06" }).label, "Visualizzazioni attese il 07/11/2026", "manca la seconda");
  eq(reachPct(1250, 2500), 50); eq(reachPct(33, 1000), 3.3); eq(reachPct(null, 1000), null); eq(reachPct(100, 0), null);
  // validazione riga per riga
  const vi = (items) => validateStory({ referrerId: "rf_1", sentAt: "2026-11-04", agreedAt: "2026-11-05", items });
  const v1 = vi([{ n: 1, proposal: " 2 ", publishedAt: "2026-11-06", views: "1.240", verified: true }, { n: 2 }]).value;
  eq([v1.items[0].proposal, v1.items[0].views, v1.items[0].verified, v1.items[1].publishedAt, v1.publishedAt, v1.views], ["2", 1240, true, null, ["2026-11-06"], 1240]);
  ok(vi([{ n: 1, publishedAt: "2026-11-01" }]).error, "storia prima dell'ok");
  ok(vi([{ n: 1, views: "100" }]).error, "visualizzazioni senza pubblicazione");
  ok(vi([{ n: 1, verified: true }]).error, "confermata senza data");
  ok(validateStory({ referrerId: "rf_1", sentAt: "2026-11-04", items: [{ n: 1, publishedAt: "2026-11-06" }] }).error, "pubblicata senza ok");
  // profilo Instagram
  eq([normIgHandle("@Giulia.Bianchi"), normIgHandle("https://www.instagram.com/giulia_b/?hl=it"), normIgHandle("instagram.com/x"), normIgHandle("giu lia"), normIgHandle(".giulia"), normIgHandle("")], ["giulia.bianchi", "giulia_b", "x", null, null, null]);
  eq(validateReferrer({ name: "Giulia", instagram: "@Giulia.B" }).value.instagram, "giulia.b");
  ok(validateReferrer({ name: "Giulia", instagram: "https://example.com" }).error, "profilo non valido");
}

// ── turni senza ore e persone da collegare (30/11/2026) ──
{
  const now = Date.parse("2026-11-30T12:00:00Z");
  const sh = (d, h) => ({ started_at: `2026-11-${d}T16:00:00Z`, ...(h === undefined ? {} : { worked_hours: h }) });
  eq(shiftDatesFromWages([{ member_id: 1, member_name: "Davide", shifts: [sh("19", 5.01), sh("27", 0), sh("26", 5), sh("28", null), sh("29")] }], {}, now), { davide: ["2026-11-19", "2026-11-26", "2026-11-28", "2026-11-29"] }, "zero ore = non fatto; ore assenti = dato mancante, resta");
  const steps = {};
  const recruits = [
    { id: "a", hrPersonId: "p1", steps },                                              // Infloww proposto
    { id: "b", hrPersonId: "p2", inflowwName: "B", steps },                            // già collegata
    { id: "c", hrPersonId: "p3", steps },                                              // su Infloww non c'è ancora
    { id: "d", steps },                                                                // scheda arrivata
    { id: "e", steps: { closedWhy: "Non presa al colloquio" } },                       // chiusa, mai lavorato
    { id: "f", hrPersonId: "p6", steps: { closedWhy: "Uscita" }, metrics: { started: true } }, // uscita ma ha lavorato
  ];
  const t = linkTodo({ recruits, crmMatches: { d: {}, e: {} }, operatorMatches: { p1: {}, p2: {}, p6: {} } });
  eq([t.cards.map((r) => r.id), t.operators.map((r) => r.id)], [["d"], ["a", "f"]]);
  eq(linkTodo(), { cards: [], operators: [] });
}

console.log(`referral: ${n} verifiche ok`);
