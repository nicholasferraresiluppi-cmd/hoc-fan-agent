// Conferma del caricamento con la rete che cade (29/11/2026). Esegui: node tests/richieste-upload.mjs
// Rete, memoria del telefono e spazio file finti: si prova il codice vero del browser.
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
registerHooks({ resolve: (s, c, n) => (s === "@vercel/blob/client" ? { url: "data:text/javascript," + encodeURIComponent("export const put=(...a)=>globalThis.__put(...a); export const createMultipartUpload=async()=>({key:'k',uploadId:'u'}); export const uploadPart=(...a)=>globalThis.__part(...a); export const completeMultipartUpload=(...a)=>globalThis.__complete(...a);"), shortCircuit: true } : n(s, c)) });
globalThis.window = new EventTarget(); globalThis.document = Object.assign(new EventTarget(), { visibilityState: "visible" });
globalThis.__complete = async () => ({});
globalThis.__put = async () => { globalThis.__up = (globalThis.__up || 0) + 1; };
const mem = new Map();
globalThis.localStorage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v), removeItem: (k) => mem.delete(k) };
const realSet = globalThis.setTimeout;
globalThis.setTimeout = (f) => realSet(f, 0);
let plan = [];
const calls = [], bodies = [];
globalThis.fetch = async (url, o) => {
  const body = JSON.parse(o.body); calls.push(url.split("/").pop()); bodies.push(body);
  if (body.discard) return Response.json({ ok: true });
  if (body.type === "blob.generate-client-token") return Response.json({ type: body.type, clientToken: "t" });
  if (body.type === "slot" && globalThis.__slot) { const x = globalThis.__slot; return Response.json({ ok: false, error: x.error }, { status: x.status, headers: x.headers }); }
  if (body.type === "slot") return Response.json({ ok: true, pathname: "richieste/take/x.mov" });
  const step = plan.length ? plan.shift() : "ok";
  if (step === "rete") throw new TypeError("Load failed");
  if (step === "missing") return Response.json({ ok: false, code: "missing", error: "Il file non è arrivato: riprova." }, { status: 404 });
  if (step === "wifi") return new Response("<html>accedi al Wi-Fi</html>", { status: 200 });
  if (step === "ok") return Response.json({ ok: true, file: {} });
  return Response.json({ ok: false, error: "no" }, { status: step });
};
const { uploadMedia, retryPending, dropUpload } = await import("../src/lib/richieste-upload-client.js");
const file = new File([new Uint8Array(10)], "a.mov", { type: "video/quicktime" });
const up = () => uploadMedia({ base: "/b", kind: "take", shotId: "s", file });
let n = 0; const t = async (name, fn) => { mem.clear(); plan = []; calls.length = 0; bodies.length = 0; globalThis.__up = 0; globalThis.__slot = null; try { await fn(); n++; } catch (e) { console.error("✗ " + name); throw e; } };

await t("rete che cade due volte alla conferma: il video non si ricarica", async () => { plan = ["rete", 502, "ok"]; await up(); assert.equal(globalThis.__up, 1); assert.equal(mem.size, 0); });
await t("rete assente a lungo: resta in sospeso, con un messaggio in italiano, e poi si chiude da sola", async () => {
  plan = ["rete", "rete", "rete", "rete"];
  await assert.rejects(up(), (e) => e.pending === true && e.pathname && !/Load failed/.test(e.message));
  assert.equal(mem.size, 1);
  const r = await retryPending("/b"); assert.deepEqual([r.done.length, r.done[0].shotId], [1, "s"]); assert.equal(mem.size, 0); assert.equal(globalThis.__up, 1);
});
await t("pagina chiusa a metà: al rientro si riprova, e se la rete manca ancora resta in sospeso", async () => {
  plan = ["rete", "rete", "rete", "rete"]; await assert.rejects(up());
  plan = ["rete"]; assert.equal((await retryPending("/b")).left.length, 1); assert.equal(mem.size, 1);
});
await t("rifiuto vero (non è un video): niente ritentativi e niente in sospeso", async () => { plan = [415]; await assert.rejects(up(), /no/); assert.equal(mem.size, 0); assert.equal(calls.filter((c) => c === "file").length, 1); });
await t("un permesso scaduto non si ritenta", async () => { mem.set("ric-pend:/b", JSON.stringify([{ pathname: "p", at: Date.now() - 7 * 3600e3 }])); assert.deepEqual(await retryPending("/b"), { done: [], failed: [], left: [] }); assert.equal(calls.length, 0); });
await t("senza memoria locale si carica lo stesso", async () => { const l = globalThis.localStorage; globalThis.localStorage = { getItem() { throw 1; }, setItem() { throw 1; }, removeItem() { throw 1; } }; await up(); globalThis.localStorage = l; });
await t("due in sospeso: uno passa, uno aspetta, uno è rifiutato col suo motivo", async () => {
  mem.set("ric-pend:/b", JSON.stringify(["a", "b", "c"].map((x) => ({ pathname: x, shotId: x, at: Date.now() }))));
  plan = ["ok", 502, 415];
  const r = await retryPending("/b");
  assert.deepEqual([r.done.map((p) => p.shotId), r.left.map((p) => p.shotId), r.failed.map((p) => [p.shotId, p.error])], [["a"], ["b"], [["c", "no"]]]);
  assert.deepEqual(JSON.parse(mem.get("ric-pend:/b")).map((p) => p.pathname), ["b"]);
});
await t("«riprova» solo quando ha senso: un formato rifiutato no, la rete sì", async () => {
  await assert.rejects(uploadMedia({ base: "/b", kind: "take", shotId: "s", file: { name: "a.exe", type: "x/y", size: 1 } }), (e) => !e.again);
  plan = [415]; await assert.rejects(up(), (e) => !e.again);
});
await t("annullato mentre sale: finisce subito anche se la libreria tace, e il server butta via ciò che era arrivato", async () => {
  const put = globalThis.__put; globalThis.__put = () => new Promise(() => {}); // la libreria non risponde mai più
  const c = new AbortController(); const p = uploadMedia({ base: "/b", kind: "take", shotId: "s", file, signal: c.signal });
  await new Promise((x) => realSet(x, 20)); c.abort();
  await assert.rejects(p); await new Promise((x) => realSet(x, 5));
  assert.ok(bodies.some((b) => b.discard === true && b.pathname)); assert.equal(bodies.some((b) => b.pathname && !b.discard), false, "niente conferma");
  globalThis.__put = put;
});
await t("troppi caricamenti (per sempre) non si ritenta; troppe richieste (un momento) sì", async () => {
  globalThis.__slot = { status: 429, error: "Troppi caricamenti." }; await assert.rejects(up(), (e) => /Troppi/.test(e.message) && !e.again);
  assert.equal(calls.length, 1);
  globalThis.__slot = { status: 429, error: "Troppe richieste.", headers: { "Retry-After": "1" } };
  const p = up(); await new Promise((x) => realSet(x, 15)); globalThis.__slot = null; await p;
});
await t("un video sopra i 20 MB va a pezzi; se «esiste già» decide la conferma", async () => {
  const big = new File([new Uint8Array(21 * 1024 * 1024)], "a.mov", { type: "video/quicktime" }); const got = [];
  globalThis.__part = async (_p, b, o) => { got.push([o.partNumber, b.size]); return { etag: "e", partNumber: o.partNumber }; };
  await uploadMedia({ base: "/b", kind: "take", shotId: "s", file: big });
  assert.deepEqual(got.sort(), [[1, 8388608], [2, 8388608], [3, 5242880]]);
  const put = globalThis.__put; globalThis.__put = async () => { throw new Error("This blob already exists, use allowOverwrite"); }; await up(); globalThis.__put = put;
});
const grande = () => new File([new Uint8Array(21 * 1024 * 1024)], "a.mov", { type: "video/quicktime" });
await t("chiusura riuscita ma risposta persa: decide la conferma, niente viene rimandato", async () => {
  let parti = 0, chiuse = 0; globalThis.__part = async (_p, b, o) => { parti++; return { etag: "e", partNumber: o.partNumber }; };
  globalThis.__complete = async () => { chiuse++; throw new Error("Vercel Blob: The requested blob does not exist"); };
  await uploadMedia({ base: "/b", kind: "take", shotId: "s", file: grande() });
  assert.deepEqual([parti, chiuse, mem.size], [3, 1, 0]);
});
await t("chiusura davvero fallita due volte: si richiude senza rimandare i pezzi", async () => {
  let parti = 0, chiuse = 0; globalThis.__part = async (_p, b, o) => { parti++; return { etag: "e", partNumber: o.partNumber }; };
  globalThis.__complete = async () => { if (++chiuse < 3) throw new TypeError("rete"); return {}; };
  plan = ["missing", "missing", "ok"]; await uploadMedia({ base: "/b", kind: "take", shotId: "s", file: grande() });
  assert.deepEqual([parti, chiuse, mem.size], [3, 3, 0]);
});
await t("chiusura mai riuscita: «riprova» richiude dai pezzi che ci sono già", async () => {
  let parti = 0; globalThis.__part = async (_p, b, o) => { parti++; return { etag: "e", partNumber: o.partNumber }; };
  globalThis.__complete = async () => { throw new TypeError("rete"); };
  const memo = {}, f = grande(); plan = ["missing", "missing", "missing", "missing"];
  await assert.rejects(uploadMedia({ base: "/b", kind: "take", shotId: "s", file: f, memo }), (e) => e.again === true);
  globalThis.__complete = async () => ({}); await uploadMedia({ base: "/b", kind: "take", shotId: "s", file: f, memo });
  assert.equal(parti, 3); assert.equal(bodies.filter((b) => b.type === "slot").length, 1);
});
await t("la pagina d'accesso di un Wi-Fi non è un rifiuto: il sospeso resta", async () => {
  plan = ["wifi", "wifi", "wifi", "wifi"]; await assert.rejects(up(), (e) => e.pending === true); assert.equal(mem.size, 1);
});
await t("file sparito dalla galleria: messaggio chiaro, niente «riprova»", async () => {
  const put = globalThis.__put; globalThis.__put = async () => { throw new TypeError("Network request failed"); };
  const rotto = Object.assign(new File([new Uint8Array(9)], "a.mov", { type: "video/quicktime" }), { slice: () => ({ arrayBuffer: async () => { throw new Error("NotReadable"); } }) });
  await assert.rejects(uploadMedia({ base: "/b", kind: "take", shotId: "s", file: rotto }), (e) => /sceglilo di nuovo/.test(e.message) && !e.again);
  globalThis.__put = put;
});
await t("i pezzi non ci sono più sul server: «riprova» ricomincia pulito invece di fallire per ore", async () => {
  globalThis.__part = async (_p, b, o) => ({ etag: "e", partNumber: o.partNumber });
  globalThis.__complete = async () => { throw new Error("Vercel Blob: The requested blob does not exist"); };
  const memo = {}; plan = ["missing", "missing", "missing", "missing"];
  await assert.rejects(uploadMedia({ base: "/b", kind: "take", shotId: "s", file: grande(), memo }), (e) => e.again === true);
  assert.deepEqual([Object.keys(memo).length, mem.size], [0, 0]); globalThis.__complete = async () => ({});
});
await t("tolto dall'elenco: non si riprova al rientro e il file si butta", async () => {
  mem.set("ric-pend:/b", JSON.stringify([{ pathname: "p", shotId: "s", at: Date.now() }])); dropUpload("/b", "p");
  await new Promise((x) => realSet(x, 5)); assert.equal(mem.size, 0); assert.ok(bodies.some((b) => b.discard && b.pathname === "p"));
});
console.log(`richieste-upload: ${n} test ok`);
