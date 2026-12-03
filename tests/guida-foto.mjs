// Unit test — guida foto per la versione AI (testi modificabili da HOC Pro). Esegui: node tests/guida-foto.mjs
import assert from "node:assert/strict";
import { TESTI_PARTENZA, LINGUE, FOTO_VOLTO, FOTO_FISICO, MAX, normalizzaGuida, testoHtml, lingueCambiate } from "../src/lib/guida-foto-core.js";

let n = 0;
const t = (name, fn) => { try { fn(); n++; } catch (e) { console.error("✗", name); throw e; } };
const copia = () => structuredClone(TESTI_PARTENZA);

t("i testi di partenza passano il controllo, in tutte e tre le lingue", () => {
  const r = normalizzaGuida(copia());
  assert.equal(r.ok, true, JSON.stringify(r.errori));
  assert.deepEqual(Object.keys(r.lingue).sort(), [...LINGUE].sort());
  for (const l of LINGUE) {
    assert.equal(r.lingue[l].volto.length, FOTO_VOLTO.length);
    assert.equal(r.lingue[l].fisico.length, FOTO_FISICO.length);
  }
});

t("i testi di partenza non hanno più HTML: solo **grassetto**", () => {
  assert.ok(!JSON.stringify(TESTI_PARTENZA).includes("<"));
  assert.ok(TESTI_PARTENZA.it.totale.startsWith("**In tutto: 30-40 foto.**"));
});

t("spazi ai bordi tolti, a capo Windows normalizzati", () => {
  const g = copia(); g.it.titolo = "  Ciao \r\n"; g.es.sottotitolo = "a\r\nb";
  const r = normalizzaGuida(g);
  assert.equal(r.lingue.it.titolo, "Ciao");
  assert.equal(r.lingue.es.sottotitolo, "a\nb");
});

t("campo obbligatorio vuoto → errore con lingua e nome del campo, niente riempito di nascosto", () => {
  const g = copia(); g.en.titolo = "   ";
  const r = normalizzaGuida(g);
  assert.equal(r.ok, false);
  assert.ok(r.errori.includes("English · Titolo: vuoto"), r.errori.join("|"));
});

t("la nota in fondo può essere vuota", () => {
  const g = copia(); g.it.piede = "";
  assert.equal(normalizzaGuida(g).ok, true);
});

t("una voce in meno → errore: ogni voce sta sotto la sua foto", () => {
  const g = copia(); g.it.fisico.pop();
  const r = normalizzaGuida(g);
  assert.equal(r.ok, false);
  assert.ok(r.errori.some((e) => e.includes("Fisico: servono 9 voci")));
});

t("voce senza titolo → errore numerato", () => {
  const g = copia(); g.es.volto[2].titolo = "";
  const r = normalizzaGuida(g);
  assert.ok(r.errori.includes("Español · Volto 3: titolo vuoto"));
});

t("regole: le righe vuote si tolgono, zero regole è un errore, oltre il tetto pure", () => {
  const g = copia(); g.it.regole = ["uno", "  ", "due"];
  assert.deepEqual(normalizzaGuida(g).lingue.it.regole, ["uno", "due"]);
  g.it.regole = ["", " "];
  assert.ok(normalizzaGuida(g).errori.includes("Italiano · Regole: almeno una"));
  g.it.regole = Array.from({ length: MAX.regole + 1 }, (_, i) => `r${i}`);
  assert.equal(normalizzaGuida(g).ok, false);
});

t("testo troppo lungo → errore con il conteggio", () => {
  const g = copia(); g.it.titolo = "x".repeat(MAX.corto + 1);
  const r = normalizzaGuida(g);
  assert.ok(r.errori.includes(`Italiano · Titolo: troppo lungo (${MAX.corto + 1}/${MAX.corto})`));
});

t("campi estranei non passano (si salvano solo i campi noti)", () => {
  const g = copia(); g.it.script = "<script>"; g.it.volto[0].extra = 1;
  const r = normalizzaGuida(g);
  assert.equal(r.lingue.it.script, undefined);
  assert.deepEqual(Object.keys(r.lingue.it.volto[0]), ["titolo", "dettaglio", "quante"]);
});

t("input rotto → errore, non eccezione", () => {
  for (const x of [null, undefined, "x", 3, {}]) assert.equal(normalizzaGuida(x).ok, false);
  assert.equal(normalizzaGuida({ it: copia().it }).ok, false);
});

t("testoHtml: scappa l'HTML, solo **grassetto** e a capo", () => {
  assert.equal(testoHtml("a **b** c"), "a <b>b</b> c");
  assert.equal(testoHtml("<img src=x onerror=alert(1)>"), "&lt;img src=x onerror=alert(1)&gt;");
  assert.equal(testoHtml("**<i>x</i>**"), "<b>&lt;i&gt;x&lt;/i&gt;</b>");
  assert.equal(testoHtml("uno\ndue"), "uno<br>due");
  assert.equal(testoHtml("** solo apertura"), "** solo apertura");
  assert.equal(testoHtml(null), "");
});

t("lingueCambiate: dice quali lingue sono state toccate", () => {
  const a = copia(), b = copia();
  assert.deepEqual(lingueCambiate(a, b), []);
  b.en.regole[0] = "altro";
  assert.deepEqual(lingueCambiate(a, b), ["en"]);
});

console.log(`ok — ${n} test guida-foto`);
