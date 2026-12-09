/**
 * POST /api/riprese/recupero { email } — manda un codice per ritrovare la pagina delle riprese
 * (pubblica, 09/12/2026). Risponde allo stesso modo per email note e sconosciute.
 * Logica in lib/richieste-recupero.js; l'app «House of Creators» la chiama dalla prima schermata.
 */
import { startRecovery } from "@/lib/richieste-recupero";
import { cleanEmail, emailId } from "@/lib/richieste-recupero-core";
import { checkRateLimit, tooMany } from "@/lib/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request) {
  const body = await request.json().catch(() => ({}));
  const ip = await checkRateLimit("recupero_ip", (request.headers.get("x-forwarded-for") || "").split(",")[0].trim() || "n/d");
  if (!ip.ok) return tooMany(ip.retryAfter);
  const email = cleanEmail(body?.email);
  if (email) {
    const rl = await checkRateLimit("recupero_email", emailId(email));
    if (!rl.ok) return tooMany(rl.retryAfter);
  }
  const out = await startRecovery(body?.email);
  return Response.json(out.ok ? { ok: true } : { ok: false, error: out.error }, { status: out.ok ? 200 : out.status, headers: { "Cache-Control": "no-store" } });
}
