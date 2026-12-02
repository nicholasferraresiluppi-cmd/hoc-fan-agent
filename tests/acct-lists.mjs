// Unit test — elenchi della Contabilità. Esegui: node tests/acct-lists.mjs
import assert from "node:assert/strict";
import { seedLists, sanitizeLists, outOfList, replaceInLines, lineValues, usage } from "../src/lib/acct-lists-core.js";
let n = 0;
const t = (name, fn) => { try { fn(); n++; } catch (e) { console.error("✗", name); throw e; } };
const lines = [
  { id: "a", team: "Giula ottorini", mansione: "Sales Manager", projects: "Giulia Ottorini" },
  { id: "b", team: "Alessandra", mansione: "Publisher 1", projects: "Rebecca - Christina - Michela" },
  { id: "c", team: "Direzione", mansione: "Board", projects: "" },
];
t("proposta: squadre sistemate, mansioni CRM senza Chatter", () => {
  const s = seedLists(lines);
  assert.deepEqual(s.squads, ["Giulia Ottorini", "Alessandra Sparagno", "Direzione"]);
  assert.ok(s.roles.includes("Sales Manager") && s.roles.includes("Board") && !s.roles.includes("Chatter"));
  assert.ok(s.projects.includes("Interno"));
});
t("doppioni tolti ignorando maiuscole", () => assert.deepEqual(sanitizeLists({ squads: ["Fishball", "fishball", " "] }).squads, ["Fishball"]));
t("su chi lavora: più voci da un testo libero", () => assert.deepEqual(lineValues(lines[1], "projects"), ["Rebecca", "Christina", "Michela"]));
t("fuori elenco con conteggio", () => {
  const out = outOfList(lines, { squads: ["Direzione"] }, "squads");
  assert.deepEqual(out.map((x) => x.value), ["Giula ottorini", "Alessandra"]);
});
t("sostituisci: squadra e voce di su chi lavora", () => {
  const a = replaceInLines(lines, "squads", "giula ottorini", "Giulia Ottorini");
  assert.equal(a[0].team, "Giulia Ottorini"); assert.equal(a[1], lines[1]);
  const b = replaceInLines(lines, "projects", "Christina", "Christina Bertevello");
  assert.equal(b[1].projects, "Rebecca · Christina Bertevello · Michela");
  assert.equal(usage(b, "projects", "christina bertevello"), 1);
});
console.log(`✓ acct-lists: ${n} test`);
