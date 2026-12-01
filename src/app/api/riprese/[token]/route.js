/**
 * GET /api/riprese/[token] — la pagina fissa della modella: cosa fare adesso, cosa aspetta, cosa è fatto
 * (pubblica, 01/12/2026). Il token (16 byte casuali) È l'auth, come /api/richiesta: difesa qui e in
 * lib/richieste-spazio (vale solo il link in vigore) + tetti per link e per IP. Nessun file qui.
 */
import { openSpace } from "@/lib/richieste-spazio";
import { checkRateLimit, tooMany } from "@/lib/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request, props) {
  const { token } = await props.params;
  const ip = await checkRateLimit("richiesta_ip", (request.headers.get("x-forwarded-for") || "").split(",")[0].trim() || "n/d");
  if (!ip.ok) return tooMany(ip.retryAfter);
  const rl = await checkRateLimit("richiesta_form", String(token || "").slice(0, 64));
  if (!rl.ok) return tooMany(rl.retryAfter);
  const out = await openSpace(token, { preview: new URL(request.url).searchParams.get("anteprima") === "1" });
  if (!out) return Response.json({ ok: false, error: "Link non valido." }, { status: 404 });
  return Response.json({ ok: true, ...out }, { headers: { "Cache-Control": "no-store" } });
}
