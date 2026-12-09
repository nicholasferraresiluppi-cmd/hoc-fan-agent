/**
 * Ritrovare la pagina delle riprese con l'email (09/12/2026). Regole in richieste-recupero-core.js.
 *
 * KV:
 *   richieste:email-di:{key}          { email, name, at }  l'email della creator, salvata dal team
 *   richieste:email:{emailId}         { key, name }        indice inverso: da un'email alla creator
 *   richieste:recupero:{emailId}      { h, exp, tries, at } il codice in corso (solo l'impronta), TTL 15 min
 *
 * L'email non è un account: serve solo a farsi rimandare il link in vigore. «Cambia link» non la tocca
 * (dopo il cambio il codice restituisce il link nuovo).
 */
import { kv } from "@vercel/kv";
import { randomBytes } from "node:crypto";
import { creatorKey } from "./richieste-core.js";
import { spaceOf } from "./richieste-spazio.js";
import { cleanEmail, emailId, newCode, codeHash, cleanCode, checkCode, recoveryMail, creatorSender, CODE_TTL_S, RESEND_AFTER_MS } from "./richieste-recupero-core.js";
import { mailStatus, sendMail } from "./welcome-store.js";

const K = {
  of: (key) => `richieste:email-di:${key}`,
  by: (id) => `richieste:email:${id}`,
  code: (id) => `richieste:recupero:${id}`,
};
const parse = (v) => (typeof v === "string" ? (() => { try { return JSON.parse(v); } catch { return null; } })() : v);

export async function creatorEmail(name) {
  const key = creatorKey(name);
  return key ? parse(await kv.get(K.of(key)))?.email || null : null;
}

/** Salva (o toglie, con email vuota) l'email di una creator. Un'email sta su una creator sola. */
export async function setCreatorEmail(name, raw, now = Date.now()) {
  const key = creatorKey(name);
  if (!key) return { ok: false, status: 400, error: "Creator non valida." };
  const old = parse(await kv.get(K.of(key)));
  if (!String(raw ?? "").trim()) {
    if (old?.email) await Promise.all([kv.del(K.of(key)), kv.del(K.by(emailId(old.email)))]);
    return { ok: true, email: null };
  }
  const email = cleanEmail(raw);
  if (!email) return { ok: false, status: 422, error: "Questa non sembra un'email." };
  const taken = parse(await kv.get(K.by(emailId(email))));
  if (taken?.key && taken.key !== key) return { ok: false, status: 409, error: `Questa email è già salvata per ${taken.name || "un'altra creator"}.` };
  const clean = String(name).slice(0, 80);
  await kv.set(K.by(emailId(email)), { key, name: clean });
  await kv.set(K.of(key), { email, name: clean, at: now });
  if (old?.email && old.email !== email) await kv.del(K.by(emailId(old.email)));
  return { ok: true, email };
}

const SAME_ANSWER = { ok: true };

/**
 * Chiede un codice. Risponde sempre allo stesso modo, che l'email sia registrata o no.
 * Unica eccezione onesta: se l'invio email non è configurato lo dice (è un guasto nostro, non un indizio).
 */
export async function startRecovery(raw, { send = sendMail, status = mailStatus, rand = randomBytes } = {}, now = Date.now()) {
  const email = cleanEmail(raw);
  if (!email) return { ok: false, status: 422, error: "Questa non sembra un'email. Controlla di averla scritta bene." };
  const st = status();
  if (!st.ready) return { ok: false, status: 503, error: "Il recupero con l'email non è ancora attivo. Chiedi il link a chi ti segue." };
  const id = emailId(email);
  const who = parse(await kv.get(K.by(id)));
  if (!who?.key) return SAME_ANSWER;
  const prev = parse(await kv.get(K.code(id)));
  if (prev?.at && now - prev.at < RESEND_AFTER_MS) return SAME_ANSWER; // il codice di prima è appena partito
  const code = newCode(rand(6));
  await kv.set(K.code(id), { h: codeHash(email, code), exp: now + CODE_TTL_S * 1000, tries: 0, at: now }, { ex: CODE_TTL_S });
  const mail = recoveryMail({ name: who.name, code });
  try {
    await send({ to: email, ...mail, from: creatorSender(st.from) || undefined });
  } catch {
    await kv.del(K.code(id));
    return { ok: false, status: 502, error: "Non riesco a mandare l'email adesso. Riprova tra qualche minuto, o chiedi il link a chi ti segue." };
  }
  return SAME_ANSWER;
}

const WRONG = { ok: false, status: 400, error: "Il codice non è giusto. Controllalo e riprova." };
const GONE = { ok: false, status: 410, error: "Il codice è scaduto o è stato sbagliato troppe volte. Chiedine uno nuovo." };

/** Controlla il codice: se è giusto restituisce la pagina della creator (il link in vigore). */
export async function finishRecovery(raw, rawCode, now = Date.now()) {
  const email = cleanEmail(raw);
  const code = cleanCode(rawCode);
  if (!email) return { ok: false, status: 422, error: "Questa non sembra un'email." };
  if (!code) return { ok: false, status: 422, error: "Il codice è di 6 cifre." };
  const id = emailId(email);
  const rec = parse(await kv.get(K.code(id)));
  const verdict = checkCode(rec, email, code, now);
  if (verdict === "expired") return GONE;
  if (verdict !== "ok") {
    if (verdict === "burned") { await kv.del(K.code(id)); return GONE; }
    const left = Math.max(1, Math.ceil((rec.exp - now) / 1000));
    await kv.set(K.code(id), { ...rec, tries: (rec.tries || 0) + 1 }, { ex: left });
    return WRONG;
  }
  await kv.del(K.code(id)); // un codice vale una volta
  const who = parse(await kv.get(K.by(id)));
  if (!who?.key) return GONE; // l'email è stata tolta nel frattempo
  const token = await spaceOf(who.name);
  if (!token) return GONE;
  return { ok: true, path: `/riprese/${token}`, name: who.name };
}
