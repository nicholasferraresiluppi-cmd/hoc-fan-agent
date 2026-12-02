// Unit test — collaborazioni (compensi = accordi). Esegui: node tests/collab.mjs
import assert from "node:assert/strict";
import { collabMonth, applyCollabEdit, endCollab, sanitizeOverrides, isCollabMonth } from "../src/lib/collab-core.js";
import { sanitizeConfig } from "../src/lib/split-core.js";
let n = 0;
const t = (name, fn) => { try { fn(); n++; } catch (e) { console.error("✗", name); throw e; } };
let k = 0; const id = () => `x_${(k++).toString().padStart(4, "0")}`;
const config = sanitizeConfig({
  teams: [{ id: "team_aaaa", name: "Gaja", creator: "Gaja", dealText: "50% flat" }, { id: "team_mbfi", name: "MB / Finance" }],
  people: [
    { id: "p_sm01", person: "Sara", role: "Sales Manager", mansione: "Sales Manager", squadra: "Gaja", teamIds: ["team_aaaa"], pctText: "2% flat", min: 1000 },
    { id: "p_hr01", person: "Gio", role: "HR", teamIds: ["team_mbfi"], fixedEur: 1500 },
    { id: "p_old1", person: "Ugo", role: "Editor", teamIds: ["team_aaaa"], fixedEur: 900, to: "2026-10" },
  ],
}, id);
const split = { fx: { rate: 0.9 }, teams: { team_aaaa: { revenueUsd: 100000 } } };

t("il mese = collaborazioni attive, chi è finito non c'è", () => {
  const r = collabMonth(config, split, {}, "2026-11");
  assert.deepEqual(r.lines.map((l) => l.person).sort(), ["Gio", "Sara"]);
  const sara = r.lines.find((l) => l.person === "Sara");
  assert.equal(sara.calc.baseEur, 1800); assert.equal(sara.calc.applied, "variabile"); assert.equal(sara.team, "Gaja");
  assert.equal(r.lines.find((l) => l.person === "Gio").team, "MB / Finance"); // senza squadra: il nome del team
  assert.equal(r.totals.totalEur, 3300);
});
t("senza mese del conto: valgono fissi e minimi", () => {
  const r = collabMonth(config, null, {}, "2026-12");
  assert.equal(r.lines.find((l) => l.person === "Sara").calc.baseEur, 1000); // niente venduto: vale il minimo garantito
  assert.equal(r.lines.find((l) => l.person === "Gio").calc.baseEur, 1500);
});
t("pagato, extra e nota del mese", () => {
  const o = sanitizeOverrides({ p_hr01: { paid: true, extras: [{ label: "bonus", eur: "200" }], note: "ok" }, bad: { paid: true } });
  assert.deepEqual(Object.keys(o), ["p_hr01"]);
  const r = collabMonth(config, split, o, "2026-11");
  const gio = r.byPerson.find((p) => p.person === "Gio");
  assert.equal(gio.totalEur, 1700); assert.equal(gio.paid, true);
});
t("cambio di soldi da un mese: vecchio chiuso, nuovo da quel mese", () => {
  const gio = config.people.find((x) => x.id === "p_hr01");
  const ppl = applyCollabEdit(config.people, { ...gio, fixedEur: 1800 }, "2026-12", id);
  const olds = ppl.filter((x) => x.person === "Gio");
  assert.equal(olds.length, 2);
  assert.equal(olds[0].to, "2026-11"); assert.equal(olds[0].fixedEur, 1500);
  assert.equal(olds[1].from, "2026-12"); assert.equal(olds[1].fixedEur, 1800);
  const c2 = { ...config, people: ppl };
  assert.equal(collabMonth(c2, split, {}, "2026-11").lines.find((l) => l.person === "Gio").calc.baseEur, 1500);
  assert.equal(collabMonth(c2, split, {}, "2026-12").lines.find((l) => l.person === "Gio").calc.baseEur, 1800);
});
t("cambio solo di nome/squadra: corretto com'è", () => {
  const gio = config.people.find((x) => x.id === "p_hr01");
  const ppl = applyCollabEdit(config.people, { ...gio, squadra: "Area Partner" }, "2026-12", id);
  assert.equal(ppl.filter((x) => x.person === "Gio").length, 1);
  assert.equal(ppl.find((x) => x.id === "p_hr01").squadra, "Area Partner");
});
t("fine collaborazione: dal mese dopo non c'è più", () => {
  const ppl = endCollab(config.people, "p_hr01", "2026-11");
  const c2 = { ...config, people: ppl };
  assert.ok(collabMonth(c2, split, {}, "2026-11").lines.some((l) => l.person === "Gio"));
  assert.ok(!collabMonth(c2, split, {}, "2026-12").lines.some((l) => l.person === "Gio"));
});
t("nuova collaborazione parte dal mese in cui si aggiunge", () => {
  const ppl = applyCollabEdit(config.people, { id: null, person: "Lia", fixedEur: 700, teamIds: [] }, "2026-12", id);
  assert.equal(ppl.at(-1).from, "2026-12");
});
t("mesi collaborazioni da novembre 2026", () => { assert.ok(isCollabMonth("2026-11")); assert.ok(!isCollabMonth("2026-09")); });
console.log(`✓ collab: ${n} test`);
