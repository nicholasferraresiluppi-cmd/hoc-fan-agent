// Coda dei caricamenti della modella (29/11/2026). Esegui: node tests/richieste-queue.mjs
import assert from "node:assert/strict";
import { createQueue, etaSeconds, etaText, stalled, progressText, inAppBrowser } from "../src/lib/richieste-queue.js";

const tick = (n = 6) => new Promise((r) => { const f = () => (n-- ? setImmediate(f) : r()); f(); });
const file = (name, size = 100) => ({ name, size });
const A = { id: "a", title: "Aggancio" }, B = { id: "b", title: "Chiusura" };
const net = () => Object.assign(new Error("Connessione assente."), { again: true });
function lab(script = {}) {
  const log = [], open = []; let max = 0, live = 0;
  const q = createQueue({
    onDone: (it) => log.push(`ok ${it.name}`),
    run: (it, h) => new Promise((res, rej) => {
      live++; max = Math.max(max, live); log.push(`via ${it.name}`);
      const end = (fn) => (v) => { live--; fn(v); };
      open.push({ it, h, ok: end(res), no: end(rej) });
      h.signal.addEventListener("abort", () => { live--; rej(new Error("abort")); });
      const s = script[it.name]?.shift?.();
      if (s === "ok") { live--; res(); } else if (s) { live--; rej(s); }
    }),
  });
  return { q, log, open, max: () => max };
}
let n = 0; const t = async (name, fn) => { try { await fn(); n++; } catch (e) { console.error("✗ " + name); throw e; } };

await t("cinque file: uno alla volta, nell'ordine in cui li ha scelti", async () => {
  const L = lab(); L.q.add(A, ["1", "2", "3"].map((x) => file(x))); L.q.add(B, [file("4"), file("5")]);
  for (let i = 0; i < 5; i++) { await tick(); assert.equal(L.q.get().items.filter((x) => x.status === "up").length, 1); L.open[i].ok(); }
  await tick();
  assert.equal(L.max(), 1); assert.deepEqual(L.log.filter((x) => x.startsWith("ok")), ["ok 1", "ok 2", "ok 3", "ok 4", "ok 5"]);
  assert.deepEqual([L.q.get().items.length, L.q.get().total], [0, 0]);
});
await t("«riprova» rimette in testa; chi aspetta va avanti intanto", async () => {
  const L = lab({ 1: [net(), "ok"], 2: ["ok"] }); L.q.add(A, [file("1"), file("2")]); await tick();
  assert.deepEqual(L.q.get().items.map((x) => [x.name, x.status, x.again]), [["1", "err", true]]);
  assert.ok(L.log.includes("ok 2"));
  L.q.retry(L.q.get().items[0].id); await tick(); assert.deepEqual([L.q.get().items.length, L.q.get().total], [0, 0]);
});
await t("«2 di 3» torna anche se il primo è rifiutato e poi ritentato a coda attiva", async () => {
  const L = lab({ 1: [new Error("no"), "ok"] }); L.q.add(A, [file("1"), file("2"), file("3")]); await tick();
  assert.deepEqual([L.q.get().done, L.q.get().total], [1, 3]);
  L.q.retry(L.q.get().items.find((x) => x.name === "1").id); assert.deepEqual([L.q.get().done, L.q.get().total], [0, 3]);
  L.q.cancel(L.q.get().items.find((x) => x.name === "3").id); assert.equal(L.q.get().total, 2);
});
await t("lo stesso file scelto due volte entra una volta; su un'altra ripresa è un'altra cosa", async () => {
  const L = lab(); L.q.add(A, [file("1")]); L.q.add(A, [file("1"), file("2")]); L.q.add(B, [file("1")]); await tick();
  assert.deepEqual(L.q.get().items.map((x) => x.shotId + x.name), ["a1", "a2", "b1"]);
});
await t("pagina chiusa: si interrompe e non parla più", async () => {
  const L = lab(); L.q.add(A, [file("1"), file("2")]); await tick(); L.q.stop(); await tick();
  assert.equal(L.open[0].h.signal.aborted, true); assert.deepEqual(L.log, ["via 1"]);
});
await t("un formato rifiutato ferma solo quel file", async () => {
  const L = lab({ 1: [new Error("Formato del file non accettato.")], 2: ["ok"] }); L.q.add(A, [file("1"), file("2")]); await tick();
  assert.deepEqual(L.q.get().items.map((x) => [x.name, x.err, x.again]), [["1", "Formato del file non accettato.", false]]);
});
await t("annulla: quello che sale si interrompe, quello in coda esce, quello che si registra resta", async () => {
  const L = lab(); L.q.add(A, [file("1"), file("2"), file("3")]); await tick();
  const [x1, x2, x3] = L.q.get().items; L.q.cancel(x2.id); L.q.cancel(x1.id); await tick();
  assert.deepEqual(L.q.get().items.map((x) => [x.name, x.status]), [["3", "up"]]); assert.equal(L.q.get().total, 1);
  L.open[1].h.onUploaded(); L.q.cancel(x3.id); assert.equal(L.q.get().items[0].status, "confirm");
  L.open[1].ok(); await tick(); assert.equal(L.q.get().items.length, 0);
});
await t("conferma in attesa: il file non si ricarica, e gli altri proseguono", async () => {
  const L = lab({ 1: [Object.assign(new Error("x"), { pending: true, again: true, pathname: "p1" })], 2: ["ok"] }); L.q.add(A, [file("1"), file("2")]); await tick();
  assert.deepEqual(L.q.get().items.map((x) => [x.status, x.file]), [["pending", null]]);
  L.q.settle({ left: [{ pathname: "p1", shotId: "a" }] }, () => true); assert.equal(L.q.get().items.length, 1);
  L.q.settle({ done: [{ pathname: "p1", shotId: "a" }] }); assert.equal(L.q.get().items.length, 0);
});
await t("sospesi di una visita prima: compaiono sulla loro ripresa, e se rifiutati col motivo", async () => {
  const L = lab(); L.q.settle({ left: [{ pathname: "p1", shotId: "a" }], failed: [{ pathname: "p2", shotId: "b", error: "non è un video" }] });
  assert.deepEqual(L.q.get().items.map((x) => [x.shotId, x.status, x.err || null]), [["a", "pending", null], ["b", "err", "non è un video"]]);
  L.q.settle({ left: [{ pathname: "p1", shotId: "a" }] }); assert.equal(L.q.get().items.length, 2, "niente doppioni");
  L.q.settle({}, () => false, "scaduto"); assert.equal(L.q.get().items[0].err, "scaduto");
});
await t("un file aggiunto mentre un altro sale va in fondo", async () => {
  const L = lab(); L.q.add(A, [file("1")]); await tick(); L.q.add(B, [file("2")]); await tick();
  assert.deepEqual(L.q.get().items.map((x) => x.status), ["up", "queued"]); assert.equal(L.q.get().total, 2);
});
await t("quanto manca: dalla velocità vera, e zitto quando non si può sapere", () => {
  const MB = 1024 ** 2;
  assert.equal(etaSeconds({ samples: [{ t: 0, loaded: 0 }], size: 100 * MB, loaded: 0 }), null);
  assert.equal(etaSeconds({ samples: [{ t: 0, loaded: 0 }, { t: 1000, loaded: MB }], size: 100 * MB, loaded: MB }), null, "troppo presto");
  assert.equal(etaSeconds({ samples: [{ t: 0, loaded: 0 }, { t: 10_000, loaded: 10 * MB }], size: 100 * MB, loaded: 10 * MB }), 90);
  assert.deepEqual([etaText(30), etaText(70), etaText(400), etaText(3700), etaText(null)], ["meno di un minuto", "circa un minuto", "circa 7 minuti", "circa un'ora", ""]);
  assert.equal(stalled({ status: "up", lastAt: 0 }, 13_000), true); assert.equal(stalled({ status: "up", lastAt: 0 }, 5000), false);
  assert.deepEqual([progressText(120 * MB, 480 * MB), progressText(0.5 * 1024 * MB, 1.5 * 1024 * MB), progressText(0, 1000)], ["120 di 480 MB", "0,5 di 1,5 GB", "meno di 1 MB"]);
});
await t("browser dentro un'altra app", () => {
  assert.equal(inAppBrowser("Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Instagram 350.0"), "Instagram");
  assert.equal(inAppBrowser("Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) AppleWebKit/605.1.15 Version/19.0 Mobile/15E148 Safari/604.1"), null);
});
await t("un errore vecchio ritentato durante una coda nuova non sballa il conto", async () => {
  const L = lab({ 1: [new Error("no")] }); L.q.add(A, [file("1")]); await tick(); assert.equal(L.q.get().total, 0);
  L.q.add(A, [file("2"), file("3")]); await tick(); L.q.retry(L.q.get().items.find((x) => x.name === "1").id);
  assert.deepEqual([L.q.get().done, L.q.get().total], [0, 3]);
});
await t("un file fermo che sul server c'è: esce dalla coda; se non c'è resta il suo «riprova»", async () => {
  const L = lab({ 1: [net()] }); L.q.add(A, [file("1")]); await tick(); L.q.get().items[0].memo.pathname = "p1";
  L.q.settle({ failed: [{ pathname: "p1", shotId: "a", error: "x" }] }); assert.deepEqual(L.q.get().items.map((x) => [x.status, x.again]), [["err", true]]);
  L.q.settle({ done: [{ pathname: "p1", shotId: "a" }] }); assert.equal(L.q.get().items.length, 0);
});
console.log(`richieste-queue: ${n} test ok`);
