// Richieste alla modella — azioni che si scontrano (28/11/2026). Esegui: node tests/richieste-store.mjs
// KV e Blob finti, in memoria: ogni comando aspetta un tempo a caso, così due azioni insieme si
// intrecciano davvero. Ogni scontro si ripete molte volte. Mai la base dati né lo spazio file veri.
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

const S = new Map(), H = new Map();
const copy = (v) => (v === undefined || v === null ? null : JSON.parse(JSON.stringify(v)));
const tick = () => new Promise((r) => setTimeout(r, Math.random() * 3));
const h = (k) => { if (!H.has(k)) H.set(k, new Map()); return H.get(k); };
const cmd = (fn) => async (...a) => { await tick(); const out = copy(fn(...a)); await tick(); return out; };
globalThis.__ricKv = {
  get: cmd((k) => S.get(k)), mget: cmd((...ks) => ks.map((k) => S.get(k) ?? null)),
  set: cmd((k, v, o) => { if (o?.nx && S.has(k)) return null; S.set(k, copy(v)); return "OK"; }),
  del: cmd((k) => { S.delete(k); H.delete(k); return 1; }),
  incr: cmd((k) => { S.set(k, (S.get(k) || 0) + 1); return S.get(k); }), expire: cmd(() => 1),
  hgetall: cmd((k) => (H.get(k)?.size ? Object.fromEntries(H.get(k)) : null)), hget: cmd((k, f) => H.get(k)?.get(f)),
  hset: cmd((k, o) => { for (const [f, v] of Object.entries(o)) h(k).set(f, copy(v)); return 1; }),
  hsetnx: cmd((k, f, v) => { if (h(k).has(f)) return 0; h(k).set(f, copy(v)); return 1; }),
  hdel: cmd((k, ...fs) => { for (const f of fs) H.get(k)?.delete(f); return 1; }),
  zadd: cmd((k, { score, member }) => { h(k).set(member, score); return 1; }), zrem: cmd((k, m) => { H.get(k)?.delete(m); return 1; }),
  zrange: cmd((k) => [...(H.get(k) || new Map()).keys()].reverse()),
};
const blobs = new Map();
const MP4 = Buffer.from([0, 0, 0, 0x20, ..."ftypisom".split("").map((c) => c.charCodeAt(0)), 0, 0, 0, 0, 0, 0, 0, 0]);
globalThis.__richiesteFakeBlob = {
  async head(p) { await tick(); if (!blobs.has(p)) throw new Error("The requested blob does not exist"); if (globalThis.__headGiu) { globalThis.__headGiu = false; throw new Error("fetch failed"); } return { size: blobs.get(p).length }; },
  async get(p) { await tick(); return blobs.has(p) ? { stream: new Blob([blobs.get(p)]).stream() } : null; },
  async del(p) { for (const x of [p].flat()) blobs.delete(x); },
  async issueSignedToken() { return {}; }, async presignUrl(_t, o) { return { presignedUrl: `https://x/${o.pathname}?s=1` }; },
};
registerHooks({ resolve: (spec, ctx, next) => (spec === "@vercel/kv" ? { url: "data:text/javascript,export const kv = globalThis.__ricKv;", shortCircuit: true } : next(spec, ctx)) });
const R = await import("../src/lib/richieste.js");

let n = 0;
const t = async (name, fn, times = 1) => { for (let i = 0; i < times; i++) { try { await fn(); } catch (e) { console.error(`✗ ${name} (giro ${i + 1})`); throw e; } } n++; };
const base = (titles = ["Aggancio", "Specchio"]) => ({ creator: { name: "Giulia Amici" }, title: "Reel 48", deadline: Date.now() + 5 * 86400e3, shots: titles.map((title) => ({ title })) });
async function nuova(titles) { const { token } = await R.createRequest(base(titles), "smm"); return { token, ids: (await R.getRecord(token)).shots.map((s) => s.id) }; }
async function slot(token, id, kind = "take", side = "modella", contentType = "video/mp4") { const r = await R.requestSlot(token, { kind, shotId: id, contentType, size: MP4.length }, side); assert.ok(r.ok, r.error); blobs.set(r.pathname, MP4); return r.pathname; }
async function carica(token, id) { const p = await slot(token, id); const r = await R.confirmUpload(token, p, "modella"); assert.ok(r.ok, r.error); return { p, r }; }
const giudica = (token, id, v, seen, note = "più luce") => R.reviewShot(token, id, v, note, "smm", seen);
const stato = async (token, i = 0) => (await R.getForApp(token)).shots[i];

await t("approvazione e apertura del link insieme: l'approvazione resta", async () => {
  const { token, ids } = await nuova(); const { p } = await carica(token, ids[0]);
  const [r] = await Promise.all([giudica(token, ids[0], "ok", [p]), R.openForModel(token), R.markSent(token), carica(token, ids[1])]);
  assert.ok(r.ok, r.error);
  const rec = await R.getRecord(token);
  assert.equal((await stato(token)).state, "approvata");
  assert.ok(rec.openedAt && rec.sentAt);
}, 40);
await t("approvazione, nota vocale, video di esempio e modifica del testo insieme: restano tutti", async () => {
  const { token, ids } = await nuova(); const { p } = await carica(token, ids[0]);
  const v = await slot(token, ids[0], "voce", "app", "audio/mp4"), f = await slot(token, ids[0], "ref", "app");
  const rec0 = await R.getRecord(token);
  const out = await Promise.all([giudica(token, ids[0], "ok", [p]), R.confirmUpload(token, v, "app"), R.confirmUpload(token, f, "app"),
    R.updateRequest(token, { ...base(), title: "Nuovo titolo", shots: rec0.shots, baseUpdatedAt: rec0.updatedAt }, "smm")]);
  for (const r of out) assert.ok(r.ok, r.error);
  const s = await stato(token);
  assert.equal(s.state, "approvata"); assert.equal(s.voice.pathname, v); assert.equal(s.ref.pathname, f);
  assert.equal((await R.getRecord(token)).title, "Nuovo titolo");
}, 40);
await t("un file arrivato mentre si approva resta da guardare, mai approvato senza averlo visto", async () => {
  const { token, ids } = await nuova(["A"]); const { p } = await carica(token, ids[0]);
  const p2 = await slot(token, ids[0]);
  await Promise.all([giudica(token, ids[0], "ok", [p]), R.confirmUpload(token, p2, "modella")]);
  const s = await stato(token);
  assert.equal(s.state, "da_vedere");
  assert.equal(s.takes.find((x) => x.pathname === p2).new, true);
  assert.equal(s.takes.find((x) => x.pathname === p2).approved, false);
}, 60);
await t("chi non ha davanti il file nuovo non può approvare", async () => {
  const { token, ids } = await nuova(["A"]); const { p } = await carica(token, ids[0]); await carica(token, ids[0]);
  assert.equal((await giudica(token, ids[0], "ok", [p])).status, 409);
  assert.equal((await giudica(token, ids[0], "ok", undefined)).status, 409);
});
await t("due giudizi insieme: ne vale uno solo", async () => {
  const { token, ids } = await nuova(["A"]); const { p } = await carica(token, ids[0]);
  const out = await Promise.all([giudica(token, ids[0], "ok", [p]), giudica(token, ids[0], "redo", [p])]);
  assert.equal(out.filter((r) => r.ok).length, 1);
  assert.equal((await R.getRecord(token)).reviews[ids[0]].length, 1);
}, 40);
await t("toglie il file mentre lo si approva: mai un'approvazione senza file", async () => {
  const { token, ids } = await nuova(["A"]); const { p } = await carica(token, ids[0]);
  await Promise.all([giudica(token, ids[0], "ok", [p]), R.removeTake(token, p)]);
  const s = await stato(token);
  if (s.state === "approvata") { assert.equal(s.takes.length, 1); assert.ok(blobs.has(p)); } else assert.notEqual(s.state, "da_rifare");
}, 80);
await t("due modifiche del testo: la seconda è avvisata, niente sovrascritture in silenzio", async () => {
  const { token } = await nuova(); const rec = await R.getRecord(token);
  const m = (title) => R.updateRequest(token, { ...base(), title, shots: rec.shots, baseUpdatedAt: rec.updatedAt }, "smm");
  const out = await Promise.all([m("Uno"), m("Due")]);
  assert.equal(out.filter((r) => r.ok).length, 1);
  assert.equal((await m("Tre")).status, 409);
}, 20);
await t("tolgo una ripresa mentre lei ci carica sopra: o resta la ripresa col file o lei viene avvisata", async () => {
  const { token, ids } = await nuova(); const rec = await R.getRecord(token); const p = await slot(token, ids[1]);
  const [u, c] = await Promise.all([R.updateRequest(token, { ...base(), shots: [rec.shots[0]], baseUpdatedAt: rec.updatedAt }, "smm"), R.confirmUpload(token, p, "modella")]);
  const files = await R.listFiles(token); const has = (await R.getRecord(token)).shots.some((s) => s.id === ids[1]);
  if (c.ok) { assert.ok(has, "file accettato su una ripresa sparita"); assert.equal(files.length, 1); }
  else { assert.equal(files.length, 0); assert.equal(blobs.has(p), false); }
  assert.equal(u.ok && has, false);
}, 80);
await t("cancello la richiesta mentre lei carica: nessun file né chiave abbandonati", async () => {
  const { token, ids } = await nuova(["A"]); const p = await slot(token, ids[0]);
  await Promise.all([R.deleteRequest(token), R.confirmUpload(token, p, "modella")]);
  assert.equal(blobs.has(p), false);
  assert.equal([...H.keys()].some((k) => k.includes(token) && H.get(k).size), false);
}, 60);
await t("ultimi due file insieme: un avviso solo; dopo un rifacimento ne parte un altro", async () => {
  const { token, ids } = await nuova(); const a = await slot(token, ids[0]), b = await slot(token, ids[1]);
  const out = await Promise.all([a, b].map((p) => R.confirmUpload(token, p, "modella")));
  assert.equal(out.filter((r) => r.justDelivered).length, 1);
  assert.ok((await giudica(token, ids[0], "redo", [a])).ok);
  assert.equal((await carica(token, ids[0])).r.justDelivered, true);
}, 20);
await t("da scaricare: solo le versioni buone, col loro nome, finché non passano al montaggio", async () => {
  const { token, ids } = await nuova(["Aggancio in camera"]); const { p: p1 } = await carica(token, ids[0]);
  assert.ok((await giudica(token, ids[0], "redo", [p1])).ok);
  assert.equal((await stato(token)).redoNote, "più luce");
  const { p: p2 } = await carica(token, ids[0]);
  assert.ok((await giudica(token, ids[0], "ok", [p2])).ok);
  const s = await stato(token);
  assert.deepEqual(s.takes.map((x) => x.approved), [false, true]);
  assert.match(p2, /^richieste\/take\/[a-f0-9]{32}\/giulia-amici-reel-48-1-aggancio-in-ca-v2\.mp4$/);
  assert.equal((await R.girato("Giulia Amici")).find((g) => g.token === token).toEdit, 1);
  assert.equal((await R.markTaken(token, "smm", [p1])).ok, false, "una versione scartata non si segna");
  assert.ok((await R.markTaken(token, "smm", [p2])).ok);
  assert.equal((await R.girato("Giulia Amici")).some((g) => g.token === token), false);
  assert.equal((await stato(token)).takes[1].taken, true);
});
await t("la modella non vede chi ha giudicato né i file visti", async () => {
  const { token, ids } = await nuova(["A"]); const { p } = await carica(token, ids[0]); await giudica(token, ids[0], "redo", [p]);
  const s = JSON.stringify(await R.openForModel(token));
  assert.equal(/"by"|"smm"|reviews/.test(s), false);
});
await t("segnare il montaggio non prende i file approvati nel frattempo", async () => {
  const { token, ids } = await nuova(); const { p: a } = await carica(token, ids[0]); const { p: b } = await carica(token, ids[1]);
  await giudica(token, ids[0], "ok", [a]); // chi scarica vede solo questo
  await giudica(token, ids[1], "ok", [b]); // approvato da un'altra persona subito dopo
  assert.ok((await R.markTaken(token, "smm", [a])).ok);
  assert.deepEqual([(await stato(token, 0)).takes[0].taken, (await stato(token, 1)).takes[0].taken], [true, false]);
});
await t("conferma ripetuta dopo una risposta persa: stesso sì, nessun doppione né secondo avviso", async () => {
  const { token, ids } = await nuova(["A"]); const p = await slot(token, ids[0]);
  const x = await R.confirmUpload(token, p, "modella"), y = await R.confirmUpload(token, p, "modella");
  assert.ok(x.ok && y.ok); assert.equal(x.justDelivered, true); assert.equal(y.justDelivered, false);
  assert.equal((await stato(token)).takes.length, 1);
  assert.equal((await R.confirmUpload((await nuova()).token, p, "modella")).ok, false, "non vale per un'altra richiesta");
});
await t("l'anteprima di chi lavora nell'app non conta come apertura", async () => {
  const { token } = await nuova();
  assert.equal((await R.openForModel(token, { preview: true })).link, "open");
  assert.equal((await R.getRecord(token)).openedAt, null);
  await R.openForModel(token);
  assert.ok((await R.getRecord(token)).openedAt);
});
await t("avviso di consegna: riparte se la richiesta torna incompleta", async () => {
  const { token, ids } = await nuova(["A"]);
  const { p, r } = await carica(token, ids[0]); assert.equal(r.justDelivered, true);
  assert.equal((await carica(token, ids[0])).r.justDelivered, false, "una versione in più non avvisa di nuovo");
  for (const x of (await stato(token)).takes) assert.ok((await R.removeTake(token, x.pathname)).ok);
  assert.ok(p); assert.equal((await carica(token, ids[0])).r.justDelivered, true, "tolto e ricaricato");
  const rec = await R.getRecord(token);
  assert.ok((await R.updateRequest(token, { ...base(), shots: [...rec.shots, { title: "B" }] }, "smm")).ok);
  const [, idB] = (await R.getRecord(token)).shots.map((s) => s.id);
  assert.equal((await carica(token, idB)).r.justDelivered, true, "ripresa aggiunta dopo la consegna");
});
await t("otto file già giudicati non chiudono fuori chi deve rifare", async () => {
  const { token, ids } = await nuova(["A"]);
  const ps = []; for (let i = 0; i < 8; i++) ps.push((await carica(token, ids[0])).p);
  assert.equal((await R.requestSlot(token, { kind: "take", shotId: ids[0], contentType: "video/mp4", size: 9 }, "modella")).ok, false);
  assert.ok((await giudica(token, ids[0], "redo", ps)).ok);
  assert.ok((await R.requestSlot(token, { kind: "take", shotId: ids[0], contentType: "video/mp4", size: 9 }, "modella")).ok);
});
await t("spazio file che inciampa: la conferma si può ripetere; in app la ripetizione dice lo stesso sì", async () => {
  const { token, ids } = await nuova(["A"]); const p = await slot(token, ids[0]);
  globalThis.__headGiu = true; assert.equal((await R.confirmUpload(token, p, "modella")).status, 502);
  assert.equal((await R.confirmUpload(token, p, "modella")).justDelivered, true);
  const v = await slot(token, ids[0], "voce", "app", "audio/mp4");
  assert.ok((await R.confirmUpload(token, v, "app")).ok); assert.ok((await R.confirmUpload(token, v, "app")).ok);
  assert.equal((await R.confirmUpload(token, p, "app")).ok, false, "dall'app non si conferma una ripresa");
});
await t("due conferme insieme dello stesso file: un file solo, un avviso solo", async () => {
  const { token, ids } = await nuova(["A"]); const p = await slot(token, ids[0]);
  const out = await Promise.all([1, 2, 3].map(() => R.confirmUpload(token, p, "modella")));
  assert.ok(out.every((r) => r.ok)); assert.equal(out.filter((r) => r.justDelivered).length, 1);
  assert.equal((await stato(token)).takes.length, 1);
}, 20);
await t("caricamento annullato: ciò che era arrivato si toglie; un file registrato o di un'altra richiesta no", async () => {
  const { token, ids } = await nuova(["A"]); const p = await slot(token, ids[0]);
  assert.equal((await R.discardUpload((await nuova()).token, p, "modella")).ok, false); assert.ok(blobs.has(p));
  assert.ok((await R.discardUpload(token, p, "modella")).ok); assert.equal(blobs.has(p), false);
  assert.equal((await R.confirmUpload(token, p, "modella")).ok, false, "dopo non si registra più");
  const { p: p2 } = await carica(token, ids[0]);
  assert.equal((await R.discardUpload(token, p2, "modella")).ok, false); assert.ok(blobs.has(p2));
});
console.log(`richieste-store: ${n} test ok`);
process.exit(0);
