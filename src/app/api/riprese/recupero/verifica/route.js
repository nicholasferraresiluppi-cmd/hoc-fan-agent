/**
 * POST /api/riprese/recupero/verifica { email, code } — se il codice è giusto restituisce
 * { path: "/riprese/<token>" }, il link in vigore della creator (pubblica, 09/12/2026).
 * Un codice vale una volta, scade in 15 minuti, 5 errori lo bruciano. Logica in lib/richieste-recupero.js.
 */
import { finishRecovery } from "@/lib/richieste-recupero";
import { checkRateLimit, tooMany } from "@/lib/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request) {
  const body = await request.json().catch(() => ({}));
  const ip = await checkRateLimit("recupero_verify", (request.headers.get("x-forwarded-for") || "").split(",")[0].trim() || "n/d");
  if (!ip.ok) return tooMany(ip.retryAfter);
  const out = await finishRecovery(body?.email, body?.code);
  return Response.json(out.ok ? { ok: true, path: out.path } : { ok: false, error: out.error }, { status: out.ok ? 200 : out.status, headers: { "Cache-Control": "no-store" } });
}
