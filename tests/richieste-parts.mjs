// Caricamento a pezzi che riprende (29/11/2026). Esegui: node tests/richieste-parts.mjs
import assert from "node:assert/strict";
import { persist, uploadParts } from "../src/lib/richieste-parts.js";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function rete() { const fs = new Set(); return { wake: (f) => { fs.add(f); return () => fs.delete(f); }, torna: () => [...fs].forEach((f) => f()), n: () => fs.size }; }
const file = (n) => { const b = new Blob([new Uint8Array(n)]); return b; };
let n = 0; const t = async (name, fn) => { try { await fn(); n++; } catch (e) { console.error("✗ " + name); throw e; } };
const never = () => new Promise(() => {});
const base = { partSize: 10, parallel: 3, stallMs: 40, create: async () => ({ id: "u" }) };

await t("sette pezzi, mai più di tre insieme, nell'ordine giusto alla fine", async () => {
  let live = 0, max = 0; const seen = [];
  const out = await uploadParts({ ...base, file: file(65), onBytes: (b) => seen.push(b), send: async (c, i, b, h) => { max = Math.max(max, ++live); await sleep(3 * (8 - i)); h.onBytes(b.size); live--; return { etag: "e", partNumber: i }; } });
  assert.deepEqual(out.parts.map((x) => x.partNumber), [1, 2, 3, 4, 5, 6, 7]); assert.equal(max, 3); assert.equal(seen.at(-1), 65);
});
await t("rete caduta al quinto pezzo: riparte al ritorno, e i pezzi già arrivati non si rimandano", async () => {
  const R = rete(); const sent = {}; let giu = false; let fine = null;
  const p = uploadParts({ ...base, parallel: 1, stallMs: 4000, wake: R.wake, file: file(70), send: async (c, i) => { sent[i] = (sent[i] || 0) + 1; if (i === 5 && !giu) { giu = true; throw new TypeError("Network request failed"); } return { etag: "e", partNumber: i }; } }).then((x) => { fine = Date.now(); return x; });
  await sleep(30); assert.equal(fine, null); const t0 = Date.now(); R.torna(); await p;
  assert.ok(fine - t0 < 300, "subito, non dopo l'attesa"); assert.deepEqual(sent, { 1: 1, 2: 1, 3: 1, 4: 1, 5: 2, 6: 1, 7: 1 });
});
await t("pezzo che tace: si sblocca da solo e riprova; quello abbandonato non sporca il conto", async () => {
  let a = 0; const seen = []; let vecchio;
  await uploadParts({ ...base, file: file(10), wake: rete().wake, onBytes: (b) => seen.push(b), send: (c, i, b, h) => { if (a++ === 0) { vecchio = h; h.onBytes(9); return never(); } h.onBytes(4); return Promise.resolve({ partNumber: 1 }); } });
  const len = seen.length; vecchio.onBytes(99); assert.equal(seen.length, len); assert.equal(seen.at(-1), 10);
});
await t("annullo: finisce subito in ogni momento, anche se sotto non risponde nessuno", async () => {
  for (const dove of ["create", "send", "attesa"]) {
    const c = new AbortController();
    const o = { ...base, stallMs: 60_000, file: file(30), signal: c.signal,
      create: dove === "create" ? never : async () => ({}), send: dove === "send" ? never : async () => { throw new TypeError("rete"); } };
    const p = uploadParts(o); await sleep(15); const t0 = Date.now(); c.abort();
    await assert.rejects(p, (e) => e.aborted === true); assert.ok(Date.now() - t0 < 200, dove);
  }
  const c = new AbortController(); c.abort(); await assert.rejects(persist(async () => assert.fail("non parte"), { signal: c.signal }), (e) => e.aborted);
});
await t("rifiuto vero: si ferma tutto al primo, senza insistere", async () => {
  let k = 0; await assert.rejects(uploadParts({ ...base, file: file(100), send: async () => { k++; throw new Error("Vercel Blob: Access denied, please provide a valid token"); } }), /Access denied/);
  assert.ok(k <= 3);
});
await t("dopo troppo tempo senza un byte si arrende e lascia «riprova»", async () => {
  await assert.rejects(uploadParts({ ...base, file: file(10), giveUpMs: -1, send: async () => { throw new TypeError("rete"); } }), (e) => e.again === true);
});
await t("una rete che va avanti piano non viene mai interrotta", async () => {
  let tent = 0; await uploadParts({ ...base, stallMs: 60, file: file(10), send: async (c, i, b, h) => { tent++; for (let x = 1; x <= 10; x++) { await sleep(20); h.onBytes(x); } return { partNumber: 1 }; } });
  assert.equal(tent, 1);
});
await t("chi è attivo non riparte quando si torna sulla pagina", async () => {
  const R = rete(); let tent = 0; const p = uploadParts({ ...base, stallMs: 4000, wake: R.wake, file: file(10), send: async (c, i, b, h) => { tent++; for (let x = 1; x <= 5; x++) { await sleep(10); h.onBytes(x); R.torna(); } return { partNumber: 1 }; } });
  await p; assert.equal(tent, 1);
});
await t("niente ascoltatori lasciati in giro", async () => {
  const R = rete(); let x = 0; await uploadParts({ ...base, wake: R.wake, file: file(50), send: async (c, i) => { if (x++ === 1) throw new TypeError("rete"); return { partNumber: i }; } }); assert.equal(R.n(), 0);
});
await t("rifiuto sconosciuto: quattro volte e basta, non all'infinito", async () => {
  let k = 0; await assert.rejects(persist(async () => { k++; throw new Error("boh"); }, { wake: (f) => { const i = setInterval(f, 2); return () => clearInterval(i); } }), (e) => e.again === true); assert.equal(k, 4);
});
await t("tentativi che rimandano gli stessi byte non contano come progresso: la resa scatta", async () => {
  let clock = 0; const o = { stallMs: 1e9, giveUpMs: 1000, now: () => clock, wake: (f) => { const i = setInterval(f, 2); return () => clearInterval(i); } };
  let k = 0; await assert.rejects(uploadParts({ ...base, ...o, file: file(10), send: async (c, i, b, h) => { k++; h.onBytes(5); clock += 400; throw new TypeError("rete"); } }), (e) => e.again === true);
  assert.ok(k >= 3 && k <= 5, String(k));
});
await t("file tolto dalla galleria: lo dice subito", async () => {
  await assert.rejects(uploadParts({ ...base, file: file(10), check: async () => { throw Object.assign(new Error("non si legge"), { fatal: true }); }, send: async () => { throw new TypeError("rete"); } }), /non si legge/);
});
await t("dopo una resa «riprova» manda solo i pezzi che mancano", async () => {
  const memo = {}; const sent = []; let giu = true; let made = 0;
  const o = { ...base, parallel: 1, memo, giveUpMs: -1, file: file(40), create: async () => { made++; return { id: "u" }; }, send: async (c, i) => { if (i === 3 && giu) throw new TypeError("rete"); sent.push(i); return { partNumber: i }; } };
  await assert.rejects(uploadParts(o)); giu = false;
  const out = await uploadParts(o); assert.deepEqual([sent, made, out.parts.length], [[1, 2, 3, 4], 1, 4]);
});
await t("il server inghiotte il file e poi tace: quattro volte e basta, anche se sembra la rete", async () => {
  let k = 0; await assert.rejects(uploadParts({ ...base, stallMs: 12, file: file(10), wake: (f) => { const i = setInterval(f, 2); return () => clearInterval(i); }, send: (c, i, b, h) => { k++; h.onBytes(b.size); return never(); } }), (e) => e.again === true); assert.equal(k, 4);
});
await t("corpo preso tutto e rete lenta: si aspetta la risposta, non si rimanda", async () => {
  let k = 0; const R = rete();
  await uploadParts({ ...base, stallMs: 60, wake: R.wake, file: file(10), send: async (c, i, b, h) => { k++; h.onBytes(b.size); await sleep(40); R.torna(); await sleep(80); return { partNumber: 1 }; } });
  assert.equal(k, 1);
});
await t("a metà corpo invece il silenzio interrompe ancora dopo stallMs", async () => {
  let k = 0; await uploadParts({ ...base, stallMs: 60, file: file(10), send: async (c, i, b, h) => { k++; h.onBytes(5); if (k === 1) return never(); return { partNumber: 1 }; } });
  assert.equal(k, 2);
});
console.log(`richieste-parts: ${n} test ok`);
process.exit(0);
