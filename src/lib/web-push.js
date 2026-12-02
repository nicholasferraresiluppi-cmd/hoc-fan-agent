/**
 * Avvisi sul telefono (Web Push) senza librerie — 01/12/2026. Solo node:crypto.
 *   - cifratura del messaggio: RFC 8291 (aes128gcm), chiave effimera per ogni invio
 *   - firma del mittente: VAPID, RFC 8292 (JWT ES256)
 * Il servizio del browser (Apple, Google, Mozilla) trasporta un testo che non può leggere.
 * Prova con il vettore ufficiale della RFC in tests/richieste-spazio.mjs.
 */
import { createECDH, createHmac, createCipheriv, createPrivateKey, randomBytes, sign, generateKeyPairSync } from "node:crypto";

const b64u = (b) => Buffer.from(b).toString("base64url");
const un = (s) => Buffer.from(String(s), "base64url");
const hmac = (key, data) => createHmac("sha256", key).update(data).digest();

/** Coppia di chiavi VAPID (pubblica 65 byte, privata 32 byte, base64url). */
export function newVapidKeys() {
  const { privateKey } = generateKeyPairSync("ec", { namedCurve: "prime256v1" });
  const j = privateKey.export({ format: "jwk" });
  return { publicKey: b64u(Buffer.concat([Buffer.from([4]), un(j.x), un(j.y)])), privateKey: j.d };
}

/** Corpo cifrato aes128gcm per questa iscrizione. `fixed` serve solo al vettore di prova. */
export function encrypt(text, { p256dh, auth }, fixed = {}) {
  const ua = un(p256dh);
  const salt = fixed.salt || randomBytes(16);
  const ecdh = createECDH("prime256v1");
  if (fixed.privateKey) ecdh.setPrivateKey(fixed.privateKey); else ecdh.generateKeys();
  const as = ecdh.getPublicKey();
  const prkKey = hmac(un(auth), ecdh.computeSecret(ua));
  const ikm = hmac(prkKey, Buffer.concat([Buffer.from("WebPush: info\0"), ua, as, Buffer.from([1])]));
  const prk = hmac(salt, ikm);
  const cek = hmac(prk, Buffer.from("Content-Encoding: aes128gcm\0\x01", "latin1")).subarray(0, 16);
  const nonce = hmac(prk, Buffer.from("Content-Encoding: nonce\0\x01", "latin1")).subarray(0, 12);
  const c = createCipheriv("aes-128-gcm", cek, nonce);
  const body = Buffer.concat([c.update(Buffer.concat([Buffer.from(text), Buffer.from([2])])), c.final(), c.getAuthTag()]);
  const head = Buffer.alloc(21);
  salt.copy(head, 0); head.writeUInt32BE(4096, 16); head[20] = as.length;
  return Buffer.concat([head, as, body]);
}

/** Intestazione Authorization per il servizio di quell'indirizzo. */
export function vapidHeader(endpoint, keys, subject, now = Date.now()) {
  const pub = un(keys.publicKey);
  const key = createPrivateKey({ format: "jwk", key: { kty: "EC", crv: "P-256", d: keys.privateKey, x: b64u(pub.subarray(1, 33)), y: b64u(pub.subarray(33)) } });
  const part = (o) => b64u(JSON.stringify(o));
  const data = `${part({ typ: "JWT", alg: "ES256" })}.${part({ aud: new URL(endpoint).origin, exp: Math.floor(now / 1000) + 12 * 3600, sub: subject })}`;
  return `vapid t=${data}.${b64u(sign("sha256", Buffer.from(data), { key, dsaEncoding: "ieee-p1363" }))}, k=${keys.publicKey}`;
}

/** Manda un avviso. `gone` = iscrizione finita (disinstallata, permesso tolto): va dimenticata. */
export async function pushTo(sub, payload, keys, { subject, ttl = 3 * 86400, timeoutMs = 8000 } = {}) {
  const ctrl = new AbortController();
  const id = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const r = await fetch(sub.endpoint, {
      method: "POST", redirect: "error", signal: ctrl.signal,
      headers: { TTL: String(ttl), Urgency: "high", "Content-Encoding": "aes128gcm", "Content-Type": "application/octet-stream", Authorization: vapidHeader(sub.endpoint, keys, subject) },
      body: encrypt(JSON.stringify(payload), sub.keys),
    });
    return { ok: r.status >= 200 && r.status < 300, status: r.status, gone: r.status === 404 || r.status === 410 };
  } catch { return { ok: false, status: 0, gone: false }; } finally { clearTimeout(id); }
}
