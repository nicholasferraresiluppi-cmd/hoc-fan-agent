// Unit test — registro modifiche della Contabilità (diff dei documenti). Esegui: node tests/acct-changes.mjs
import assert from "node:assert/strict";
import { diffCompensiMonth, diffPayee, diffSplitConfig, diffExpenses, entryIsAbout, tiersText } from "../src/lib/acct-changes-core.js";

let n = 0;
const t = (name, fn) => { try { fn(); n++; } catch (e) { console.error("✗", name); throw e; } };
const sp = (x) => JSON.parse(JSON.stringify(x).replace(/[  ]/g, " "));

const line = (o) => ({ id: "l_1", team: "Direzione", mansione: "Board", person: "Martina Tidona", projects: "", method: "fisso", fixedEur: 3000, rule: null, extras: [], paid: false, note: "", ...o });
const prev = { month: "2026-09", fx: { rate: null }, revenues: [], lines: [line(), line({ id: "l_2", person: "Asja", mansione: "Finance", team: "Finance", fixedEur: 4200 })] };

t("fisso cambiato: una voce sulla persona, da → a", () => {
  const next = { ...prev, lines: [line({ fixedEur: 3500 }), prev.lines[1]] };
  const d = sp(diffCompensiMonth(prev, next));
  assert.equal(d.length, 1);
  assert.equal(d[0].person, "Martina Tidona"); assert.equal(d[0].personKey, "martina tidona"); assert.equal(d[0].kind, "modificata");
  assert.deepEqual(d[0].changes, [{ label: "Fisso", from: "3.000 €", to: "3.500 €" }]);
});
t("riga aggiunta e tolta; pagato e cambio", () => {
  const next = { ...prev, fx: { rate: 0.8686 }, lines: [line({ paid: true }), line({ id: "l_3", person: "Raffaello", fixedEur: 1700 })] };
  const d = sp(diffCompensiMonth(prev, next));
  assert.ok(d.some((e) => e.what === "Cambio del mese" && e.changes[0].to === "0,8686"));
  assert.ok(d.some((e) => e.person === "Martina Tidona" && e.changes[0].label === "Pagato" && e.changes[0].to === "sì"));
  assert.ok(d.some((e) => e.person === "Raffaello" && e.kind === "aggiunta" && e.changes.some((c) => c.label === "Fisso" && c.to === "1.700 €")));
  assert.ok(d.some((e) => e.person === "Asja" && e.kind === "tolta"));
});
t("nessuna differenza → nessuna voce", () => assert.deepEqual(diffCompensiMonth(prev, prev), []));
t("IBAN solo mascherati", () => {
  const d = sp(diffPayee({ accounts: [{ label: "", iban: "IT60X0542811101000000123456" }] }, { accounts: [{ label: "", iban: "IT32Y0300203280000400009880" }] }, "Asja"));
  assert.equal(d[0].changes[0].from, "IT60 •••• 3456"); assert.equal(d[0].changes[0].to, "IT32 •••• 9880");
  assert.ok(!JSON.stringify(d).includes("0542811101"));
});
t("accordi split: percentuale cambiata su un team", () => {
  const cfg = { teams: [{ id: "t1", name: "Rebecca", dealText: "60% flat" }], people: [{ id: "p1", person: "Daniele", role: "SMM", teamIds: ["t1"], pctText: "10% flat" }] };
  const d = diffSplitConfig(cfg, { ...cfg, teams: [{ ...cfg.teams[0], dealText: "55% <= 100k" }] });
  assert.equal(d.length, 1); assert.equal(d[0].what, "Accordo creator Rebecca");
});
t("spese: importo cambiato", () => {
  const a = [{ id: "e1", vendor: "Ceartas", amount: 349, currency: "USD", cadence: "mese", quota: 100 }];
  const d = sp(diffExpenses(a, [{ ...a[0], amount: 2532 }], { teams: [] }));
  assert.deepEqual(d[0].changes, [{ label: "Importo", from: "349 $", to: "2.532 $" }]);
});
t("storico della persona anche dopo un cambio di nome", () => {
  const e = { personKey: "michael levato", changes: [{ label: "Persona", from: "Michael Pietro Levato", to: "Michael Levato" }] };
  assert.ok(entryIsAbout(e, "michael pietro levato")); assert.ok(entryIsAbout(e, "michael levato")); assert.ok(!entryIsAbout(e, "asja"));
});
t("scaglioni in parole", () => assert.equal(sp(tiersText([{ fromUsd: 0, pct: 0.02 }, { fromUsd: 80000, pct: 0.025 }])), "2% · 2,5% > 80.000 $"));
console.log(`✓ acct-changes: ${n} test`);
