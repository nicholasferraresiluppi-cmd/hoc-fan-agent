/**
 * Registro modifiche della Contabilità — salvataggio e lettura (02/12/2026). Il confronto dei
 * documenti sta in acct-changes-core.js.
 *
 * KV `acct:changes` = lista, voce più recente in testa, ogni voce CIFRATA (chiave della contabilità,
 * legata alla chiave KV: chi scrive nel KV senza la chiave non può inventare voci).
 * Catena: ogni voce porta `prev` (impronta della voce prima) e `hash` (impronta di sé + prev).
 * `acct:changes:head` (cifrata) tiene l'ultima impronta e quante voci ci sono. Così si vede se
 * qualcuno toglie o altera una voce: la catena si rompe o la testa non torna.
 * Il registro è solo in aggiunta: nessuna route lo cancella o lo modifica.
 */
import { kv } from "@vercel/kv";
import { createHash } from "node:crypto";
import { clerkClient } from "@clerk/nextjs/server";
import { sealJson, openJson } from "@/lib/compensi-crypto";

const P = process.env.ACCOUNTING_KV_PREFIX || "acct"; // vedi compensi.js
const K = { list: `${P}:changes`, head: `${P}:changes:head`, lock: `${P}:changes:lock` };
const sha = (s) => createHash("sha256").update(s).digest("hex");
const hashOf = (e) => { const { hash, ...rest } = e; return sha(JSON.stringify(rest)); }; // eslint-disable-line no-unused-vars

const names = new Map();
async function nameOf(userId) {
  if (!userId) return "";
  if (names.has(userId)) return names.get(userId);
  let n = "";
  try {
    const u = await (await clerkClient()).users.getUser(userId);
    n = `${u.firstName || ""} ${u.lastName || ""}`.trim() || u.emailAddresses?.[0]?.emailAddress || "";
  } catch { /* nome non disponibile: resta l'id */ }
  names.set(userId, n);
  return n;
}

async function withLock(fn) {
  for (let i = 0; i < 20; i++) {
    if (await kv.set(K.lock, "1", { nx: true, px: 8000 })) {
      try { return await fn(); } finally { await kv.del(K.lock); }
    }
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error("registro modifiche occupato");
}

/** Scrive le voci (già prodotte da acct-changes-core) con chi e quando. Ritorna quante. */
export async function recordChanges(entries, { by }) {
  const list = (entries || []).filter(Boolean);
  if (!list.length) return 0;
  const byName = await nameOf(by);
  return withLock(async () => {
    const rawHead = await kv.get(K.head);
    const head = rawHead ? openJson(rawHead, K.head) : { hash: "", n: 0 };
    let prev = head.hash;
    let n = head.n;
    const at = Date.now();
    for (const x of list) {
      const e = { at, by: by || null, byName, ...x, seq: n + 1, prev };
      e.hash = hashOf(e);
      await kv.lpush(K.list, sealJson(e, K.list));
      prev = e.hash; n += 1;
    }
    await kv.set(K.head, sealJson({ hash: prev, n, at }, K.head));
    return list.length;
  });
}

/**
 * Legge il registro (più recenti prima) e controlla la catena per intero.
 * @returns {{ entries, total, check: { ok, problems:[…] } }}
 */
export async function readChanges({ limit = 3000 } = {}) {
  const raw = (await kv.lrange(K.list, 0, -1)) || [];
  const rawHead = await kv.get(K.head);
  const problems = [];
  const all = raw.map((r, i) => { try { return openJson(r, K.list); } catch { problems.push(`voce ${raw.length - i} illeggibile o alterata`); return null; } });
  const ok = all.filter(Boolean);
  // catena: ok[i].prev deve essere l'impronta di ok[i+1] (la voce prima)
  for (let i = 0; i < ok.length; i++) {
    if (hashOf(ok[i]) !== ok[i].hash) problems.push(`voce n. ${ok[i].seq} alterata`);
    const older = ok[i + 1];
    if ((older ? older.hash : "") !== ok[i].prev) problems.push(`manca qualcosa prima della voce n. ${ok[i].seq}`);
  }
  if (rawHead) {
    try {
      const head = openJson(rawHead, K.head);
      if (head.n !== ok.length || (ok[0]?.hash || "") !== head.hash) problems.push(`il registro dovrebbe avere ${head.n} voci, ne ha ${ok.length}`);
    } catch { problems.push("testa del registro illeggibile o alterata"); }
  } else if (ok.length) problems.push("testa del registro mancante");
  return { entries: ok.slice(0, limit), total: ok.length, check: { ok: problems.length === 0, problems: [...new Set(problems)].slice(0, 20) } };
}

/** Scrive senza mai far fallire il salvataggio già fatto: se il registro non si scrive, resta traccia nell'audit. */
export async function logChanges(entries, by) {
  try { return await recordChanges(entries, { by }); } catch (e) {
    try { const { audit } = await import("@/lib/compensi-access"); await audit(by, "registro modifiche NON scritto", { error: String(e?.message || e).slice(0, 200), n: (entries || []).length }); } catch { /* niente */ }
    return 0;
  }
}
