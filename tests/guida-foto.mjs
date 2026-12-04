// Unit test — guida foto per la versione AI, documento libero v2 (04/12/2026). Esegui: node tests/guida-foto.mjs
import assert from "node:assert/strict";
import {
  TESTI_PARTENZA, LINGUE, FOTO_VOLTO, FOTO_FISICO, MAX, docPartenza, docDa, migraV1, normalizzaDoc, chiaviDoc,
  daTradurre, applicaTraduzioni, docPubblico, fotoSrc, testoHtml, lingueCambiate, FOTO_RE,
} from "../src/lib/guida-foto-core.js";

let n = 0;
const t = (name, fn) => { try { fn(); n++; } catch (e) { console.error("✗", name); throw e; } };
const doc = () => structuredClone(docPartenza());

t("la guida di partenza passa il controllo e ha le 15 foto originali", () => {
  const r = normalizzaDoc(doc());
  assert.equal(r.ok, true, JSON.stringify(r.errori));
  assert.equal(r.doc.sezioni.length, 2);
  assert.deepEqual(r.doc.sezioni.flatMap((s) => s.voci.map((v) => v.foto)), [...FOTO_VOLTO, ...FOTO_FISICO]);
  assert.equal(r.doc.regole.length, TESTI_PARTENZA.it.regole.length);
});

t("migrazione dal formato del 03/12: testi identici, niente da ritradurre", () => {
  const d = migraV1(TESTI_PARTENZA);
  assert.equal(d.testi.it.titolo, TESTI_PARTENZA.it.titolo);
  assert.equal(d.testi.es["voce.c6.titolo"], TESTI_PARTENZA.es.fisico[5].titolo);
  assert.equal(d.testi.en["regola.r7"], TESTI_PARTENZA.en.regole[6]);
  for (const l of ["en", "es"]) assert.deepEqual(daTradurre(d, l), []);
  assert.deepEqual(docDa({ lingue: TESTI_PARTENZA }), d, "una versione salvata il 03/12 si legge come v2");
  assert.equal(docDa({ doc: d }), d);
});

t("si aggiunge una sezione con foto caricate: valida, numerazione libera", () => {
  const d = doc();
  d.sezioni.push({ id: "snuova", voci: [{ id: "f1", foto: "u_0123456789abcdef0123" }] });
  d.testi.it["sez.snuova"] = "Mani";
  d.testi.it["voce.f1.titolo"] = "Mani aperte";
  const r = normalizzaDoc(d);
  assert.equal(r.ok, true, JSON.stringify(r.errori));
  assert.equal(r.doc.sezioni[2].voci[0].foto, "u_0123456789abcdef0123");
  assert.ok(chiaviDoc(r.doc).includes("voce.f1.quante"));
});

t("si toglie una foto e una sezione: i loro testi spariscono", () => {
  const d = doc();
  d.sezioni[0].voci.splice(0, 1);
  d.sezioni.splice(1, 1);
  const r = normalizzaDoc(d);
  assert.equal(r.ok, true);
  assert.ok(!("voce.v1.titolo" in r.doc.testi.it));
  assert.ok(!("sez.fisico" in r.doc.testi.es));
});

t("titolo di una foto nuova vuoto in italiano = errore; in EN/ES il vuoto è ammesso", () => {
  const d = doc();
  d.sezioni[0].voci.push({ id: "f2", foto: "u_0123456789abcdef0123" });
  assert.equal(normalizzaDoc(d).ok, false);
  assert.ok(normalizzaDoc(d).errori.some((e) => e.includes("Titolo di una foto")));
  d.testi.it["voce.f2.titolo"] = "Nuova";
  assert.equal(normalizzaDoc(d).ok, true, "en/es vuoti: ci pensa la traduzione");
});

t("foto non valide o id doppi vengono rifiutati", () => {
  const d = doc(); d.sezioni[0].voci[0].foto = "../segreto";
  assert.equal(normalizzaDoc(d).ok, false);
  const e = doc(); e.sezioni[1].id = e.sezioni[0].id;
  assert.equal(normalizzaDoc(e).ok, false);
  assert.ok(FOTO_RE.test("v3") && FOTO_RE.test("u_abcdefabcdefabcd") && !FOTO_RE.test("u_XYZ") && !FOTO_RE.test("v0"));
});

t("tetti: troppe sezioni, troppo lungo", () => {
  const d = doc();
  for (let i = 0; i < MAX.sezioni; i++) { d.sezioni.push({ id: `x${i}`, voci: [] }); d.testi.it[`sez.x${i}`] = "x"; }
  assert.equal(normalizzaDoc(d).ok, false);
  const e = doc(); e.testi.it.titolo = "x".repeat(MAX.corto + 1);
  assert.ok(normalizzaDoc(e).errori.some((x) => x.includes("troppo lungo")));
});

t("una regola lasciata vuota in italiano si toglie da sola", () => {
  const d = doc(); d.regole.push("rvuota"); d.testi.it["regola.rvuota"] = "  ";
  const r = normalizzaDoc(d);
  assert.equal(r.ok, true);
  assert.ok(!r.doc.regole.includes("rvuota"));
});

t("cambio una frase in italiano → solo quella è da tradurre, in entrambe le lingue", () => {
  const d = normalizzaDoc(doc()).doc;
  d.testi.it["voce.v2.dettaglio"] = "girata a destra";
  assert.deepEqual(daTradurre(d, "en"), ["voce.v2.dettaglio"]);
  assert.deepEqual(daTradurre(d, "es"), ["voce.v2.dettaglio"]);
});

t("applicare la traduzione la segna come fatta; una correzione a mano in EN resta", () => {
  const d = normalizzaDoc(doc()).doc;
  d.testi.it["voce.v2.dettaglio"] = "girata a destra";
  const out = applicaTraduzioni(d, { en: { "voce.v2.dettaglio": "turned right" }, es: { "voce.v2.dettaglio": "girada a la derecha" } });
  assert.equal(out.testi.en["voce.v2.dettaglio"], "turned right");
  assert.deepEqual(daTradurre(out, "en"), []);
  out.testi.en["voce.v2.dettaglio"] = "turned to the right"; // correzione a mano
  const r = normalizzaDoc(out);
  assert.equal(r.doc.testi.en["voce.v2.dettaglio"], "turned to the right");
  assert.deepEqual(daTradurre(r.doc, "en"), [], "l'italiano non è cambiato: la correzione non si ritraduce");
});

t("un testo tolto in italiano si toglie anche nelle altre lingue", () => {
  const d = normalizzaDoc(doc()).doc;
  d.testi.it.piede = "";
  const out = applicaTraduzioni(d, {});
  assert.equal(out.testi.en.piede, "");
  assert.equal(out.testi.es.piede, "");
});

t("pagina pubblica: foto con indirizzo pieno, frase non ancora tradotta → italiano", () => {
  const d = normalizzaDoc(doc()).doc;
  d.sezioni[0].voci.push({ id: "f9", foto: "u_0123456789abcdef0123" });
  d.testi.it["voce.f9.titolo"] = "Nuova";
  const p = docPubblico(d, "https://houseofcreators.app");
  assert.equal(p.sezioni[0].voci[0].src, "https://welcome.houseofcreators.app/guida-foto/img/v1.jpg");
  assert.equal(p.sezioni[0].voci.at(-1).src, "https://houseofcreators.app/api/public/guida-foto/foto/u_0123456789abcdef0123");
  assert.equal(p.testi.en["voce.f9.titolo"], "Nuova");
  assert.equal(p.testi.es.titolo, TESTI_PARTENZA.es.titolo);
  assert.ok(!JSON.stringify(p).includes("fonte"), "la pagina pubblica non riceve i dati interni");
});

t("fotoSrc nell'editor usa lo stesso sito", () => {
  assert.equal(fotoSrc("u_0123456789abcdef0123"), "/api/public/guida-foto/foto/u_0123456789abcdef0123");
});

t("grassetto e a capo, tutto il resto scappato", () => {
  assert.equal(testoHtml("Ci servono **30-40 foto**\nok"), "Ci servono <b>30-40 foto</b><br>ok");
  assert.equal(testoHtml("<script>x</script> **a**"), "&lt;script&gt;x&lt;/script&gt; <b>a</b>");
});

t("lingueCambiate: un testo → quella lingua; la struttura → tutte", () => {
  const a = normalizzaDoc(doc()).doc;
  const b = structuredClone(a); b.testi.en.titolo = "Altro";
  assert.deepEqual(lingueCambiate(b, a), ["en"]);
  const c = structuredClone(a); c.sezioni[0].voci.reverse();
  assert.deepEqual(lingueCambiate(c, a), [...LINGUE]);
});

console.log(`ok — ${n} test guida-foto`);
