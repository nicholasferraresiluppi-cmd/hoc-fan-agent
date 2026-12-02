// La pagina fissa della creator e gli avvisi (01/12/2026). Esegui: node tests/richieste-spazio.mjs
// KV finto in memoria, nessuna rete: gli avvisi verso l'esterno sono intercettati.
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { createECDH, createVerify, createPublicKey, verify as edVerify } from "node:crypto";
import { turnOf, groupByCreator, modelHome, pushText, cleanSubscription, cleanAppDevice, sanitizeRequest, redoText, remindText, whatsappText } from "../src/lib/richieste-core.js";
import { encrypt, vapidHeader, newVapidKeys } from "../src/lib/web-push.js";

const S = new Map(), H = new Map();
const copy = (v) => (v === undefined || v === null ? null : JSON.parse(JSON.stringify(v)));
const tick = () => new Promise((r) => setTimeout(r, Math.random() * 2));
const h = (k) => { if (!H.has(k)) H.set(k, new Map()); return H.get(k); };
const cmd = (fn) => async (...a) => { await tick(); const out = copy(fn(...a)); await tick(); return out; };
globalThis.__ricKv = {
  get: cmd((k) => S.get(k)), mget: cmd((...ks) => ks.map((k) => S.get(k) ?? null)),
  set: cmd((k, v, o) => { if (o?.nx && S.has(k)) return null; S.set(k, copy(v)); return "OK"; }),
  del: cmd((k) => { S.delete(k); H.delete(k); return 1; }), incr: cmd(() => 1), expire: cmd(() => 1),
  hgetall: cmd((k) => (H.get(k)?.size ? Object.fromEntries(H.get(k)) : null)), hget: cmd((k, f) => H.get(k)?.get(f)),
  hset: cmd((k, o) => { for (const [f, v] of Object.entries(o)) h(k).set(f, copy(v)); return 1; }),
  hsetnx: cmd((k, f, v) => { if (h(k).has(f)) return 0; h(k).set(f, copy(v)); return 1; }),
  hdel: cmd((k, ...fs) => { for (const f of fs) H.get(k)?.delete(f); return 1; }),
  zadd: cmd((k, { score, member }) => { h(k).set(member, score); return 1; }), zrem: cmd((k, m) => { H.get(k)?.delete(m); return 1; }),
  zrange: cmd((k) => [...(H.get(k) || new Map()).keys()].reverse()),
};
registerHooks({ resolve: (spec, ctx, next) => (spec === "@vercel/kv" ? { url: "data:text/javascript,export const kv = globalThis.__ricKv;", shortCircuit: true }
  : spec === "node:http2" ? { url: "data:text/javascript,export const connect = (...a) => globalThis.__h2(...a);", shortCircuit: true } : next(spec, ctx)) });
// Apple (APNs) finto: ricorda le richieste e risponde con apnsAnswer (02/12/2026)
import { EventEmitter } from "node:events";
const apns = []; let apnsAnswer = { status: 200, body: "" };
globalThis.__h2 = (host) => {
  const client = new EventEmitter(); client.setTimeout = () => {}; client.close = () => {};
  client.request = (headers) => {
    const req = new EventEmitter(); req.setEncoding = () => {};
    req.end = (body) => { apns.push({ host, headers, body: JSON.parse(body) }); setImmediate(() => { req.emit("response", { ":status": apnsAnswer.status }); if (apnsAnswer.body) req.emit("data", apnsAnswer.body); req.emit("end"); }); };
    return req;
  };
  return client;
};
{ const { generateKeyPairSync } = await import("node:crypto"); Object.assign(process.env, { APNS_KEY_ID: "ABC123DEFG", APNS_TEAM_ID: "T7Y8BMFJ67", APNS_KEY: generateKeyPairSync("ec", { namedCurve: "P-256" }).privateKey.export({ type: "pkcs8", format: "pem" }).replace(/\n/g, "\\n") }); }
const R = await import("../src/lib/richieste.js");
const P = await import("../src/lib/richieste-spazio.js");

let n = 0;
const t = async (name, fn, times = 1) => { for (let i = 0; i < times; i++) { try { await fn(); } catch (e) { console.error(`✗ ${name}`); throw e; } } n++; };
const un = (s) => Buffer.from(s, "base64url");

// ── Cifratura: vettore ufficiale RFC 8291, appendice A ─────────────────────
await t("cifratura identica al vettore della RFC 8291", () => {
  const out = encrypt("When I grow up, I want to be a watermelon",
    { p256dh: "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4", auth: "BTBZMqHH6r4Tts7J_aSIgg" },
    { salt: un("DGv6ra1nlYgDCS1FRnbzlw"), privateKey: un("yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw") });
  assert.equal(out.toString("base64url"), "DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN");
});
await t("firma VAPID: valida, per il servizio giusto, meno di 24 ore", () => {
  const k = newVapidKeys(); const pub = un(k.publicKey); assert.equal(pub.length, 65);
  const [, tok, key] = vapidHeader("https://web.push.apple.com/abc", k, "https://x.it").match(/^vapid t=([^,]+), k=(.+)$/);
  assert.equal(key, k.publicKey);
  const [a, b, sig] = tok.split("."); const c = JSON.parse(un(b));
  assert.equal(c.aud, "https://web.push.apple.com"); assert.ok(c.exp - Date.now() / 1000 < 86400);
  const pk = createPublicKey({ format: "jwk", key: { kty: "EC", crv: "P-256", x: pub.subarray(1, 33).toString("base64url"), y: pub.subarray(33).toString("base64url") } });
  assert.ok(edVerify("sha256", Buffer.from(`${a}.${b}`), { key: pk, dsaEncoding: "ieee-p1363" }, un(sig)));
});

// ── Iscrizioni ─────────────────────────────────────────────────────────────
const phone = (host = "fcm.googleapis.com", id = "x") => { const e = createECDH("prime256v1"); e.generateKeys(); return { endpoint: `https://${host}/send/${id}`, keys: { p256dh: e.getPublicKey().toString("base64url"), auth: Buffer.alloc(16, 7).toString("base64url") } }; };
await t("l'indirizzo degli avvisi può essere solo quello dei browser", () => {
  assert.ok(cleanSubscription(phone())); assert.ok(cleanSubscription(phone("web.push.apple.com")));
  for (const bad of ["169.254.169.254", "fcm.googleapis.com.evil.it", "localhost", "evil.it"]) assert.equal(cleanSubscription(phone(bad)), null, bad);
  assert.equal(cleanSubscription({ ...phone(), endpoint: "http://fcm.googleapis.com/x" }), null);
  assert.equal(cleanSubscription({ ...phone(), endpoint: "https://fcm.googleapis.com:8443/x" }), null);
  assert.equal(cleanSubscription({ ...phone(), keys: { p256dh: "corto", auth: "x" } }), null); assert.equal(cleanSubscription(null), null);
});
const sent = []; let answer = 201;
globalThis.fetch = async (url, o) => { sent.push({ url, o }); return { status: answer }; };

await t("un link per creator, sempre lo stesso, anche chiesto due volte insieme", async () => {
  const [a, b] = await Promise.all([P.spaceOf("Élisa Espòsito"), P.spaceOf("elisa esposito")]);
  assert.equal(a, b); assert.match(a, /^[a-f0-9]{32}$/); assert.equal(await P.spaceOf("Elisa Esposito"), a);
  S.clear();
}, 30);
const bozza = (creator, title = "Reel 49", extra = {}) => R.createRequest({ creator: { name: creator }, title, deadline: Date.now() + 4 * 86400e3, shots: [{ what: "guarda in camera" }, {}], ...extra }, "smm");
await t("lei vede solo le SUE richieste e mai le bozze", async () => {
  const g = await bozza("Giulia Amici"), m = await bozza("Martina Neri"); const tok = await P.spaceOf("Giulia Amici");
  assert.equal((await P.openSpace(tok)).now, null, "bozza non mandata");
  await R.markSent(g.token); await R.markSent(m.token);
  const home = await P.openSpace(tok);
  assert.equal(home.now.token, g.token); assert.equal(JSON.stringify(home).includes(m.token), false);
  assert.equal(/smm|createdBy|toEdit|reviews/.test(JSON.stringify(home)), false);
});
await t("l'anteprima non conta come visita", async () => {
  await P.openSpace(await P.spaceOf("Martina Neri"), { preview: true });
  assert.equal((await P.spaceInfo("Martina Neri")).openedAt, null);
  await P.openSpace(await P.spaceOf("Martina Neri")); assert.ok((await P.spaceInfo("Martina Neri")).openedAt);
});
await t("accende gli avvisi: arriva la prova, poi «nuove riprese» senza dire cosa girare", async () => {
  const tok = await P.spaceOf("Giulia Amici"); sent.length = 0;
  assert.deepEqual((await P.subscribe(tok, phone("web.push.apple.com", "g1"))).welcome, { phones: 1, sent: 1 });
  const rec = (await R.listRequests()).find((r) => r.creator.name === "Giulia Amici");
  assert.deepEqual(await P.notifyCreator(rec, "new"), { phones: 1, sent: 1 });
  assert.ok(sent.every((x) => x.url.startsWith("https://web.push.apple.com/") && Buffer.isBuffer(x.o.body) && !x.o.body.includes("Reel")));
  assert.deepEqual(await P.notifyCreator({ ...rec, creator: { name: "Martina Neri" } }, "new"), { phones: 0, sent: 0 }, "l'avviso di una non arriva all'altra");
});
await t("avvisi: chiave sbagliata, telefono disinstallato, troppi telefoni", async () => {
  const tok = await P.spaceOf("Giulia Amici"); const rec = (await R.listRequests()).find((r) => r.creator.name === "Giulia Amici");
  assert.equal((await P.subscribe("f".repeat(32), phone())).status, 404); assert.equal((await P.subscribe(tok, { endpoint: "https://evil.it" })).status, 422);
  answer = 410; assert.deepEqual(await P.notifyCreator(rec, "remind"), { phones: 1, sent: 0 }); answer = 201;
  assert.equal((await P.spaceInfo("Giulia Amici")).phones, 0, "dimenticato");
  for (let i = 0; i < 8; i++) await P.subscribe(tok, phone("fcm.googleapis.com", `n${i}`));
  assert.equal((await P.spaceInfo("Giulia Amici")).phones, 5);
  await P.unsubscribe(tok, "https://fcm.googleapis.com/send/n7"); assert.equal((await P.spaceInfo("Giulia Amici")).phones, 4);
});
await t("cambia link: il vecchio si spegne e i telefoni si dimenticano", async () => {
  const old = await P.spaceOf("Giulia Amici"); const r = await P.rotateSpace("Giulia Amici");
  assert.notEqual(r.token, old); assert.equal(await P.openSpace(old), null); assert.ok(await P.openSpace(r.token));
  assert.equal((await P.spaceInfo("Giulia Amici")).phones, 0); assert.equal((await P.subscribe(old, phone())).status, 404);
});

await t("app «House of Creators»: telefono Apple accolto solo se è un indirizzo vero", () => {
  const tok = "a".repeat(64);
  assert.deepEqual(cleanAppDevice({ token: tok.toUpperCase(), env: "sandbox" }), { token: tok, env: "sandbox" });
  assert.equal(cleanAppDevice({ token: tok }).env, "production", "ambiente sconosciuto = quello vero");
  assert.equal(cleanAppDevice({ token: "zz" + tok }), null); assert.equal(cleanAppDevice({ token: "abc" }), null); assert.equal(cleanAppDevice(null), null);
});
await t("app: accende gli avvisi, la prova e «da rifare» arrivano ad Apple, senza la nota", async () => {
  const tok = await P.spaceOf("Anna Costa"); const dev = { token: "b".repeat(64), env: "sandbox" }; apns.length = 0;
  const g = await bozza("Anna Costa"); await R.markSent(g.token);
  assert.deepEqual((await P.subscribe(tok, null, { app: dev })).welcome, { phones: 1, sent: 1 });
  assert.equal(apns[0].host, "https://api.sandbox.push.apple.com"); assert.equal(apns[0].headers[":path"], `/3/device/${dev.token}`);
  assert.equal(apns[0].headers["apns-topic"], "com.houseofcreators.creator"); assert.match(apns[0].headers.authorization, /^bearer [\w-]+\.[\w-]+\.[\w-]+$/);
  assert.equal(apns[0].body.path, `/riprese/${tok}`, "toccandolo si apre la sua pagina");
  const rec = (await R.listRequests()).find((r) => r.token === g.token);
  assert.deepEqual(await P.notifyCreator({ ...rec, counts: { ...rec.counts, da_rifare: 1 } }, "told"), { phones: 1, sent: 1 });
  assert.equal(apns[1].body.aps.alert.title, "Una ripresa da rifare"); assert.equal(JSON.stringify(apns[1].body).includes("guarda in camera"), false);
  assert.equal((await P.subscribe(tok, null, { app: dev, again: true })).welcome, undefined, "ripetuto all'apertura: nessuna prova");
  assert.equal((await P.spaceInfo("Anna Costa")).phones, 1, "lo stesso telefono non si conta due volte");
});
await t("app: telefono senza più l'app (410) dimenticato; percorso esterno mai nell'avviso", async () => {
  const tok = await P.spaceOf("Anna Costa"); const rec = (await R.listRequests()).find((r) => r.creator.name === "Anna Costa");
  apnsAnswer = { status: 410, body: JSON.stringify({ reason: "Unregistered" }) };
  assert.deepEqual(await P.notifyCreator(rec, "remind"), { phones: 1, sent: 0 }); apnsAnswer = { status: 200, body: "" };
  assert.equal((await P.spaceInfo("Anna Costa")).phones, 0);
  const { apnsPayload } = await import("../src/lib/apns.js");
  assert.equal(apnsPayload({ url: "https://evil.it/x" }).path, "/"); assert.equal(apnsPayload({ url: "//evil.it" }).path, "/");
  await P.subscribe(tok, null, { app: { token: "c".repeat(64) } }); await P.unsubscribe(tok, null, { token: "c".repeat(64) });
  assert.equal((await P.spaceInfo("Anna Costa")).phones, 0, "spento dall'app");
});

// ── Di chi è la mossa ──────────────────────────────────────────────────────
const R0 = (o = {}) => ({ token: "a", creator: { name: "Giulia" }, state: "inviata", sentAt: 1, total: 2, delivered: 0, counts: { da_girare: 2, da_rifare: 0, da_vedere: 0, approvata: 0 }, link: "open", deadline: 1e12, ...o });
await t("di chi è la mossa, in ordine", () => {
  assert.equal(turnOf(R0({ state: "pronta" })).action, "manda");
  assert.deepEqual([turnOf(R0()).who, turnOf(R0()).text], ["lei", "Mancano 2 riprese"]);
  assert.equal(turnOf(R0({ counts: { da_girare: 1, da_vedere: 1 } })).action, "guarda");
  assert.equal(turnOf(R0({ counts: { da_rifare: 1, approvata: 1 }, toTell: true })).text, "Dille cosa rifare");
  assert.equal(turnOf(R0({ counts: { da_rifare: 1, approvata: 1 } })).action, "rifare");
  assert.equal(turnOf(R0({ state: "approvata", counts: { approvata: 2 }, toTell: true })).text, "Dille che è tutto approvato");
  assert.equal(turnOf(R0({ state: "approvata", counts: { approvata: 2 }, toEdit: 2 })).action, "monta");
  assert.equal(turnOf(R0({ state: "approvata", counts: { approvata: 2 } })).who, "fine");
  assert.equal(turnOf(R0({ state: "da_rifare", counts: { da_rifare: 1, approvata: 1 }, toEdit: 1 })).who, "lei", "un file buono non nasconde ciò che manca");
});
await t("una creator per gruppo, accenti e maiuscole compresi; chi aspetta noi sta davanti", () => {
  const g = groupByCreator([R0({ creator: { name: "Anna" } }), R0({ creator: { name: "Élisa" }, state: "pronta" }), R0({ creator: { name: "elisa" } })]);
  assert.deepEqual(g.map((x) => [x.key, x.requests.length, x.noi, x.lei]), [["elisa", 2, 1, 1], ["anna", 1, 0, 1]]);
});
await t("la sua pagina: prima ciò che è da rifare, poi la scadenza più vicina; scadute fuori dal «da fare»", () => {
  const x = modelHome([R0({ token: "1", deadline: 5 }), R0({ token: "2", deadline: 3 }), R0({ token: "3", deadline: 9, counts: { da_rifare: 1, approvata: 1 } }), R0({ token: "4", link: "expired" }), R0({ token: "5", sentAt: null }), R0({ token: "6", counts: { da_vedere: 2 }, delivered: 2 }), R0({ token: "7", counts: { approvata: 2 } })]);
  assert.deepEqual([x.now.token, x.next.map((r) => r.token), x.waiting.map((r) => r.token), x.done.map((r) => r.token)], ["3", ["2", "1"], ["6"], ["7"]]);
});
await t("il nome della ripresa non è obbligatorio", () => {
  const { data, errors } = sanitizeRequest({ creator: { name: "G" }, title: "T", deadline: Date.now() + 1e8, shots: [{ what: "a" }, { title: "Specchio" }, {}] }, {});
  assert.deepEqual([errors, data.shots.map((s) => s.title)], [[], ["Ripresa 1", "Specchio", "Ripresa 3"]]);
});
await t("gli avvisi non dicono mai cosa rifare", () => {
  const r = R0({ title: "Reel 49", counts: { da_rifare: 1 }, deadline: Date.now() + 2e8 });
  assert.match(pushText("told", r).title, /Una ripresa da rifare/); assert.match(pushText("new", r).body, /Reel 49/);
  assert.equal(pushText("told", R0({ counts: { approvata: 2 } })).title, "Tutto approvato, grazie");
});
await t("messaggi a mano: tutto approvato, promemoria senza fretta", () => {
  assert.match(redoText({ title: "X", shots: [{ state: "approvata" }] }, "l"), /tutte approvate/);
  const m = remindText(R0({ title: "X", deadline: Date.now() - 1e8 }), "l"); assert.match(m, /mancano ancora 2 riprese: appena riesci/); assert.doesNotMatch(m, /ritardo|scadut/);
  assert.match(whatsappText({ title: "X", shots: [{}], deadline: Date.now() + 1e8 }, "l"), /nella tua pagina/);
});
await t("da avvisare: solo a giro finito, e di nuovo dopo un altro giudizio", async () => {
  const { token, shots } = await bozza("Sara", "Prova"); await R.markSent(token);
  const put = (i, p) => H.set(`richieste:files:${token}`, new Map([...(H.get(`richieste:files:${token}`) || []), [p, JSON.stringify({ kind: "take", shotId: shots[i], contentType: "video/mp4", size: 1, at: Date.now() })]]));
  const st = async () => (await R.listRequests()).find((r) => r.token === token).toTell;
  put(0, "a"); put(1, "b");
  await R.reviewShot(token, shots[0], "redo", "luce", "smm", ["a"]); assert.equal(await st(), false, "ce n'è un'altra da guardare");
  await R.reviewShot(token, shots[1], "ok", "", "smm", ["b"]); assert.equal(await st(), true);
  await R.markTold(token, Date.now() + 5); assert.equal(await st(), false);
  await new Promise((r) => setTimeout(r, 12)); put(0, "c"); await R.reviewShot(token, shots[0], "ok", "", "smm", ["c"]); assert.equal(await st(), true, "ora è tutto approvato e non lo sa");
});
console.log(`richieste-spazio: ${n} test ok`);
