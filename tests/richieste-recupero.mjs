// Ritrovare la pagina delle riprese con l'email (09/12/2026). Esegui: node tests/richieste-recupero.mjs
// KV finto in memoria, nessuna rete: l'invio email è iniettato.
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

const S = new Map(), H = new Map(), TTL = new Map();
const copy = (v) => (v === undefined || v === null ? null : JSON.parse(JSON.stringify(v)));
const h = (k) => { if (!H.has(k)) H.set(k, new Map()); return H.get(k); };
const cmd = (fn) => async (...a) => copy(fn(...a));
globalThis.__recKv = {
  get: cmd((k) => S.get(k)),
  set: cmd((k, v, o) => { if (o?.nx && S.has(k)) return null; S.set(k, copy(v)); if (o?.ex) TTL.set(k, o.ex); return "OK"; }),
  del: cmd((k) => { S.delete(k); H.delete(k); TTL.delete(k); return 1; }),
  hgetall: cmd((k) => (H.get(k)?.size ? Object.fromEntries(H.get(k)) : null)),
  hset: cmd((k, o) => { for (const [f, v] of Object.entries(o)) h(k).set(f, copy(v)); return 1; }),
  hsetnx: cmd((k, f, v) => { if (h(k).has(f)) return 0; h(k).set(f, copy(v)); return 1; }),
  hdel: cmd((k, ...fs) => { for (const f of fs) H.get(k)?.delete(f); return 1; }),
  zrange: cmd(() => []), mget: cmd((...ks) => ks.map((k) => S.get(k) ?? null)),
};
registerHooks({
  resolve: (spec, ctx, next) =>
    spec === "@vercel/kv" ? { url: "data:text/javascript,export const kv = globalThis.__recKv;", shortCircuit: true }
    : spec === "@/lib/welcome-card" ? { url: "data:text/javascript,export const sanitizeWelcome = (x) => x; export const DEFAULT_WELCOME = {};", shortCircuit: true }
    : next(spec, ctx),
});

const core = await import("../src/lib/richieste-recupero-core.js");
const { cleanEmail, cleanCode, newCode, codeHash, checkCode, recoveryMail, creatorSender, emailId, CODE_TRIES } = core;
const rec = await import("../src/lib/richieste-recupero.js");
const { spaceOf, rotateSpace } = await import("../src/lib/richieste-spazio.js");

let n = 0;
const ok = (name, fn) => Promise.resolve(fn()).then(() => { n++; }, (e) => { console.error("✗", name); throw e; });

// ── Regole pure ──────────────────────────────────────────────────────────
await ok("email ripulita", () => {
  assert.equal(cleanEmail("  Giulia.Rossi@Gmail.COM "), "giulia.rossi@gmail.com");
  assert.equal(cleanEmail("giulia"), null);
  assert.equal(cleanEmail("a@b"), null);
  assert.equal(cleanEmail("a b@c.it"), null);
  assert.equal(cleanEmail(""), null);
  assert.equal(cleanEmail(null), null);
  assert.equal(cleanEmail("x".repeat(250) + "@a.it"), null);
});
await ok("codice: 6 cifre, anche con zeri davanti", () => {
  assert.equal(newCode(Buffer.from([0, 0, 0, 0, 0, 7])), "000007");
  assert.match(newCode(Buffer.from([255, 255, 255, 255, 255, 255])), /^\d{6}$/);
  assert.equal(cleanCode(" 123 456 "), "123456");
  assert.equal(cleanCode("123-456"), "123456");
  assert.equal(cleanCode("12345"), null);
  assert.equal(cleanCode("12345a"), null);
});
await ok("verifica del codice", () => {
  const now = 1_000_000;
  const r = { h: codeHash("a@b.it", "123456"), exp: now + 1000, tries: 0 };
  assert.equal(checkCode(r, "a@b.it", "123456", now), "ok");
  assert.equal(checkCode(r, "a@b.it", "654321", now), "wrong");
  assert.equal(checkCode(r, "altra@b.it", "123456", now), "wrong", "il codice è legato all'email");
  assert.equal(checkCode({ ...r, tries: CODE_TRIES - 1 }, "a@b.it", "000000", now), "burned", "l'ultimo errore lo brucia");
  assert.equal(checkCode({ ...r, tries: CODE_TRIES }, "a@b.it", "123456", now), "burned", "bruciato resta bruciato, anche col codice giusto");
  assert.equal(checkCode(r, "a@b.it", "123456", now + 1000), "expired");
  assert.equal(checkCode(null, "a@b.it", "123456", now), "expired");
});
await ok("l'email: niente link, codice leggibile, nome", () => {
  const m = recoveryMail({ name: "Giulia Rossi", code: "042917" });
  assert.match(m.subject, /042 917/);
  assert.match(m.text, /Ciao Giulia,/);
  assert.match(m.text, /15 minuti/);
  assert.doesNotMatch(m.text + m.html, /https?:\/\//, "nessun link: un'email inoltrata non apre niente");
  assert.match(recoveryMail({ name: "<b>x</b>", code: "111111" }).html, /&lt;b&gt;/, "il nome è protetto nell'html");
});
await ok("mittente delle creator", () => {
  assert.equal(creatorSender("HOC Pro <ciao@houseofcreators.app>"), "House of Creators <ciao@houseofcreators.app>");
  assert.equal(creatorSender("ciao@houseofcreators.app"), "House of Creators <ciao@houseofcreators.app>");
  assert.equal(creatorSender(""), null);
});

// ── Con il KV ────────────────────────────────────────────────────────────
const sent = [];
const send = async (m) => { sent.push(m); return "id"; };
const ready = () => ({ ready: true, from: "HOC Pro <ciao@houseofcreators.app>" });
let seq = 0;
const rand = () => { seq++; return Buffer.from([0, 0, 0, 0, 0, seq]); }; // codici 000001, 000002…
const codeIn = (m) => m.text.match(/(\d{3}) (\d{3})/).slice(1).join("");
const T0 = 50_000_000;

await ok("il team salva l'email; un'email sta su una creator sola", async () => {
  assert.equal((await rec.setCreatorEmail("Giulia Rossi", "nope")).status, 422);
  const a = await rec.setCreatorEmail("Giulia Rossi", " Giulia@Mail.it ");
  assert.deepEqual(a, { ok: true, email: "giulia@mail.it" });
  assert.equal(await rec.creatorEmail("Giulia Rossi"), "giulia@mail.it");
  const b = await rec.setCreatorEmail("Sara Bianchi", "giulia@mail.it");
  assert.equal(b.status, 409);
  assert.match(b.error, /Giulia Rossi/);
  // cambiare email libera la vecchia
  await rec.setCreatorEmail("Giulia Rossi", "giulia2@mail.it");
  assert.equal(S.get(`richieste:email:${emailId("giulia@mail.it")}`), undefined);
  assert.equal((await rec.setCreatorEmail("Sara Bianchi", "giulia@mail.it")).ok, true, "la vecchia ora è libera");
  await rec.setCreatorEmail("Giulia Rossi", "giulia@mail.it".replace("giulia@", "g.rossi@"));
});

await ok("stessa risposta per email nota e sconosciuta; l'email parte solo per la nota", async () => {
  const before = sent.length;
  const unknown = await rec.startRecovery("nessuno@mail.it", { send, status: ready, rand }, T0);
  const known = await rec.startRecovery("g.rossi@mail.it", { send, status: ready, rand }, T0);
  assert.deepEqual(unknown, known);
  assert.equal(sent.length, before + 1);
  const m = sent.at(-1);
  assert.equal(m.to, "g.rossi@mail.it");
  assert.equal(m.from, "House of Creators <ciao@houseofcreators.app>");
  assert.match(m.text, /Ciao Giulia,/);
  const stored = S.get(`richieste:recupero:${emailId("g.rossi@mail.it")}`);
  assert.ok(stored.h && !JSON.stringify(stored).includes(codeIn(m)), "si salva l'impronta, mai il codice");
  assert.equal(TTL.get(`richieste:recupero:${emailId("g.rossi@mail.it")}`), 15 * 60);
});

await ok("un codice nuovo non parte prima di un minuto", async () => {
  const before = sent.length;
  await rec.startRecovery("g.rossi@mail.it", { send, status: ready, rand }, T0 + 30_000);
  assert.equal(sent.length, before);
});

await ok("codice giusto → il link in vigore; vale una volta", async () => {
  const code = codeIn(sent.at(-1));
  const out = await rec.finishRecovery("G.Rossi@mail.it", code.slice(0, 3) + " " + code.slice(3), T0 + 60_000);
  assert.equal(out.ok, true);
  assert.equal(out.path, `/riprese/${await spaceOf("Giulia Rossi")}`);
  assert.equal((await rec.finishRecovery("g.rossi@mail.it", code, T0 + 61_000)).status, 410, "seconda volta: scaduto");
});

await ok("dopo «Cambia link» il codice dà il link nuovo", async () => {
  const old = await spaceOf("Giulia Rossi");
  await rotateSpace("Giulia Rossi");
  await rec.startRecovery("g.rossi@mail.it", { send, status: ready, rand }, T0 + 200_000);
  const out = await rec.finishRecovery("g.rossi@mail.it", codeIn(sent.at(-1)), T0 + 201_000);
  assert.notEqual(out.path, `/riprese/${old}`);
  assert.equal(out.path, `/riprese/${await spaceOf("Giulia Rossi")}`);
});

await ok("5 errori bruciano il codice, anche se poi arriva quello giusto", async () => {
  await rec.startRecovery("g.rossi@mail.it", { send, status: ready, rand }, T0 + 400_000);
  const code = codeIn(sent.at(-1));
  const wrong = code === "999999" ? "999998" : "999999";
  for (let i = 0; i < CODE_TRIES - 1; i++) assert.equal((await rec.finishRecovery("g.rossi@mail.it", wrong, T0 + 401_000)).status, 400);
  assert.equal((await rec.finishRecovery("g.rossi@mail.it", wrong, T0 + 401_000)).status, 410);
  assert.equal((await rec.finishRecovery("g.rossi@mail.it", code, T0 + 401_000)).status, 410);
});

await ok("codice scaduto dopo 15 minuti", async () => {
  await rec.startRecovery("g.rossi@mail.it", { send, status: ready, rand }, T0 + 600_000);
  const code = codeIn(sent.at(-1));
  assert.equal((await rec.finishRecovery("g.rossi@mail.it", code, T0 + 600_000 + 15 * 60_000)).status, 410);
});

await ok("email tolta dal team → nessun codice parte", async () => {
  await rec.setCreatorEmail("Sara Bianchi", "");
  assert.equal(await rec.creatorEmail("Sara Bianchi"), null);
  const before = sent.length;
  assert.deepEqual(await rec.startRecovery("giulia@mail.it", { send, status: ready, rand }, T0 + 900_000), { ok: true });
  assert.equal(sent.length, before);
});

await ok("invio non configurato o rotto: lo dice, e non lascia un codice valido in giro", async () => {
  const off = await rec.startRecovery("g.rossi@mail.it", { send, status: () => ({ ready: false }), rand }, T0 + 2_000_000);
  assert.equal(off.status, 503);
  const broken = await rec.startRecovery("g.rossi@mail.it", { send: async () => { throw new Error("giù"); }, status: ready, rand }, T0 + 2_000_000);
  assert.equal(broken.status, 502);
  assert.equal(S.get(`richieste:recupero:${emailId("g.rossi@mail.it")}`), undefined);
});

await ok("input sbagliati", async () => {
  assert.equal((await rec.startRecovery("non-email", { send, status: ready, rand })).status, 422);
  assert.equal((await rec.finishRecovery("g.rossi@mail.it", "12")).status, 422);
  assert.equal((await rec.finishRecovery("x", "123456")).status, 422);
  assert.equal((await rec.finishRecovery("mai-chiesto@mail.it", "123456")).status, 410);
});

console.log(`ok — ${n} controlli sul recupero con l'email`);
