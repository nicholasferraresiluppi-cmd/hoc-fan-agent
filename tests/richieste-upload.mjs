// Conferma del caricamento con la rete che cade (29/11/2026). Esegui: node tests/richieste-upload.mjs
// Rete, memoria del telefono e spazio file finti: si prova il codice vero del browser.
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
registerHooks({ resolve: (s, c, n) => (s === "@vercel/blob/client" ? { url: "data:text/javascript,export async function upload(){ globalThis.__up=(globalThis.__up||0)+1; }", shortCircuit: true } : n(s, c)) });
const mem = new Map();
globalThis.localStorage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v), removeItem: (k) => mem.delete(k) };
const realSet = globalThis.setTimeout;
globalThis.setTimeout = (f) => realSet(f, 0);
let plan = [];
const calls = [];
globalThis.fetch = async (url, o) => {
  const body = JSON.parse(o.body); calls.push(url.split("/").pop());
  if (body.type === "slot") return Response.json({ ok: true, pathname: "richieste/take/x.mov" });
  const step = plan.length ? plan.shift() : "ok";
  if (step === "rete") throw new TypeError("Load failed");
  if (step === "ok") return Response.json({ ok: true, file: {} });
  return Response.json({ ok: false, error: "no" }, { status: step });
};
const { uploadMedia, retryPending } = await import("../src/lib/richieste-upload-client.js");
const file = { name: "a.mov", type: "video/quicktime", size: 10 };
const up = () => uploadMedia({ base: "/b", kind: "take", shotId: "s", file });
let n = 0; const t = async (name, fn) => { mem.clear(); plan = []; calls.length = 0; globalThis.__up = 0; try { await fn(); n++; } catch (e) { console.error("✗ " + name); throw e; } };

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
console.log(`richieste-upload: ${n} test ok`);
