/**
 * Avvisi Apple (APNs) per l'app «House of Creators» delle creator (02/12/2026).
 * Le stesse notifiche della pagina /riprese, ma verso l'app installata dall'App Store:
 * su iPhone gli avvisi del browser chiedono di aggiungere la pagina alla Home, l'app no.
 *
 * Config (env di Vercel): APNS_KEY_ID, APNS_TEAM_ID, APNS_KEY (il file .p8, anche con \n scritti),
 * APNS_TOPIC (bundle id dell'app, default com.houseofcreators.creator). Senza config non manda nulla.
 * Autenticazione a token (JWT ES256, valido fino a 60 min: si rifà ogni 50). HTTP/2, una richiesta per telefono.
 */
import { connect } from "node:http2";
import { createPrivateKey, sign } from "node:crypto";

const HOSTS = { production: "https://api.push.apple.com", sandbox: "https://api.sandbox.push.apple.com" };
const topic = () => process.env.APNS_TOPIC || "com.houseofcreators.creator";
const pem = () => String(process.env.APNS_KEY || "").replace(/\\n/g, "\n").trim();

export const apnsReady = () => Boolean(process.env.APNS_KEY_ID && process.env.APNS_TEAM_ID && pem());

let cached = null;
export function apnsJwt(now = Date.now(), env = process.env) {
  const iat = Math.floor(now / 1000);
  if (cached && cached.kid === env.APNS_KEY_ID && iat - cached.iat < 50 * 60) return cached.token;
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
  const data = `${b64({ alg: "ES256", kid: env.APNS_KEY_ID })}.${b64({ iss: env.APNS_TEAM_ID, iat })}`;
  const key = createPrivateKey(String(env.APNS_KEY || "").replace(/\\n/g, "\n").trim());
  const token = `${data}.${sign("sha256", Buffer.from(data), { key, dsaEncoding: "ieee-p1363" }).toString("base64url")}`;
  cached = { kid: env.APNS_KEY_ID, iat, token };
  return token;
}

/** Il corpo dell'avviso: titolo, testo, e la pagina da aprire quando lo tocca (solo un percorso nostro). */
export function apnsPayload({ title, body, url, tag }) {
  const path = typeof url === "string" && url.startsWith("/") && !url.startsWith("//") ? url : "/";
  return {
    aps: { alert: { title: String(title || "Le tue riprese").slice(0, 120), body: String(body || "C'è una novità nella tua pagina.").slice(0, 300) }, sound: "default", ...(tag ? { "thread-id": String(tag).slice(0, 64) } : {}) },
    path,
  };
}

function send(host, device, payload, auth) {
  return new Promise((resolve) => {
    let client;
    const done = (r) => { try { client?.close(); } catch { /* già chiuso */ } resolve(r); };
    try { client = connect(host); } catch (e) { return resolve({ ok: false, status: 0, error: e.message }); }
    client.on("error", (e) => done({ ok: false, status: 0, error: e.message }));
    client.setTimeout(10000, () => done({ ok: false, status: 0, error: "timeout" }));
    const req = client.request({
      ":method": "POST", ":path": `/3/device/${device}`,
      authorization: `bearer ${auth}`, "apns-topic": topic(), "apns-push-type": "alert", "apns-priority": "10",
      ...(payload.aps?.["thread-id"] ? { "apns-collapse-id": payload.aps["thread-id"] } : {}),
      "content-type": "application/json",
    });
    let status = 0, text = "";
    req.on("response", (h) => { status = Number(h[":status"]) || 0; });
    req.setEncoding("utf8");
    req.on("data", (c) => { text += c; });
    req.on("end", () => {
      let reason = "";
      try { reason = JSON.parse(text || "{}").reason || ""; } catch { /* corpo vuoto */ }
      // 410 = app tolta; BadDeviceToken = telefono di un altro ambiente o token rotto: da dimenticare
      const gone = status === 410 || reason === "BadDeviceToken" || reason === "Unregistered" || reason === "DeviceTokenNotForTopic";
      done({ ok: status === 200, status, reason, gone });
    });
    req.on("error", (e) => done({ ok: false, status: 0, error: e.message }));
    req.end(JSON.stringify(payload));
  });
}

/** device = { token, env }. Ritorna { ok, gone }. */
export async function apnsTo(device, message) {
  if (!apnsReady()) return { ok: false, status: 0, error: "APNs non configurato" };
  const host = HOSTS[device?.env] || HOSTS.production;
  let auth;
  try { auth = apnsJwt(); } catch (e) { return { ok: false, status: 0, error: `chiave APNs illeggibile: ${e.message}` }; }
  return send(host, device.token, apnsPayload(message), auth);
}
