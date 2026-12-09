/**
 * Ritrovare la propria pagina con l'email (09/12/2026) — regole pure, senza KV né rete.
 *
 * La creator non ha un account: la chiave è il link. Se cambia telefono o cancella l'app, inserisce
 * l'email che il team ha salvato per lei e riceve un codice di 6 cifre; il codice le restituisce il
 * link in vigore. Non è un accesso con password: è un modo per ritrovare la chiave.
 *
 * Regole di onestà:
 * - la risposta alla richiesta del codice è identica per email note e sconosciute (nessuno scopre
 *   quali email sono registrate);
 * - del codice si salva solo l'impronta, legata all'email; scade in 15 minuti; 5 tentativi sbagliati
 *   lo bruciano;
 * - un codice nuovo non parte prima di un minuto dal precedente.
 */
import { createHash, timingSafeEqual } from "node:crypto";

export const CODE_TTL_S = 15 * 60;
export const CODE_TRIES = 5;
export const RESEND_AFTER_MS = 60 * 1000;
export const EMAIL_MAX = 254;

const EMAIL_RE = /^[^\s@<>(),;:"[\]]+@[^\s@<>(),;:"[\]]+\.[a-z]{2,}$/i;

/** Email ripulita e in minuscolo, oppure null se non sembra un'email. */
export function cleanEmail(s) {
  const e = String(s ?? "").trim().toLowerCase();
  if (!e || e.length > EMAIL_MAX || !EMAIL_RE.test(e)) return null;
  return e;
}

/** Chiave KV di un'email: l'impronta, non l'email in chiaro. */
export const emailId = (email) => createHash("sha256").update(`email:${email}`).digest("hex").slice(0, 32);

/** Un codice di 6 cifre da 6 byte casuali (randomFill iniettabile per i test). */
export function newCode(bytes) {
  const n = bytes.readUIntBE(0, 6) % 1_000_000;
  return String(n).padStart(6, "0");
}

export const codeHash = (email, code) => createHash("sha256").update(`codice:${email}:${code}`).digest("hex");

/** Solo cifre, esattamente 6 (spazi e trattini tolti: chi lo copia dall'email li porta con sé). */
export function cleanCode(s) {
  const c = String(s ?? "").replace(/[\s-]/g, "");
  return /^\d{6}$/.test(c) ? c : null;
}

export function sameHash(a, b) {
  const x = Buffer.from(String(a || ""), "hex"), y = Buffer.from(String(b || ""), "hex");
  return x.length === 32 && y.length === 32 && timingSafeEqual(x, y);
}

/** Verifica un codice contro il record salvato. Esito: ok | wrong | burned | expired. */
export function checkCode(rec, email, code, now = Date.now()) {
  if (!rec?.h || !(rec.exp > now)) return "expired";
  if ((rec.tries || 0) >= CODE_TRIES) return "burned";
  return sameHash(rec.h, codeHash(email, code)) ? "ok" : (rec.tries || 0) + 1 >= CODE_TRIES ? "burned" : "wrong";
}

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

/** L'email col codice. Nessun link dentro: il codice si scrive nell'app, così un'email inoltrata non apre niente. */
export function recoveryMail({ name, code }) {
  const first = String(name || "").trim().split(/\s+/)[0] || "";
  const hi = first ? `Ciao ${first},` : "Ciao,";
  const spaced = `${code.slice(0, 3)} ${code.slice(3)}`;
  const subject = `Il tuo codice House of Creators: ${spaced}`;
  const text = [
    hi, "",
    "ecco il codice per ritrovare la tua pagina delle riprese nell'app House of Creators:", "",
    `    ${spaced}`, "",
    "Scrivilo nell'app entro 15 minuti.",
    "Se non l'hai chiesto tu, ignora questa email: senza il codice non succede niente.", "",
    "House of Creators",
  ].join("\n");
  const html = `<!doctype html><html><body style="margin:0;background:#f4f2ee;font-family:-apple-system,Helvetica,Arial,sans-serif;color:#16161a">
<div style="max-width:460px;margin:0 auto;padding:32px 24px">
<p style="font-size:12px;letter-spacing:3px;color:#6b6b72;margin:0 0 24px">HOUSE OF CREATORS</p>
<p style="font-size:16px;margin:0 0 12px">${esc(hi)}</p>
<p style="font-size:16px;line-height:1.5;margin:0 0 20px">ecco il codice per ritrovare la tua pagina delle riprese nell'app House of Creators:</p>
<p style="font-size:34px;letter-spacing:8px;font-weight:600;background:#fff;border-radius:14px;padding:18px 0;text-align:center;margin:0 0 20px">${esc(spaced)}</p>
<p style="font-size:15px;line-height:1.5;margin:0 0 8px">Scrivilo nell'app entro 15 minuti.</p>
<p style="font-size:13px;line-height:1.5;color:#6b6b72;margin:0">Se non l'hai chiesto tu, ignora questa email: senza il codice non succede niente.</p>
</div></body></html>`;
  return { subject, text, html };
}

/** Il mittente delle creator: stesso indirizzo verificato del sito, con il nome della casa. */
export function creatorSender(from) {
  const addr = String(from || "").match(/<([^>]+)>/)?.[1] || (String(from || "").includes("@") ? String(from).trim() : null);
  return addr ? `House of Creators <${addr}>` : null;
}
