/**
 * /api/riprese/[token]/push — avvisi sul telefono della modella (pubblica, 01/12/2026).
 * POST { subscription, again }   li accende su questo telefono (arriva subito un avviso di prova, tranne con again)
 * POST { app: { token, env }, again }   lo stesso dall'app «House of Creators» (avvisi Apple, 02/12/2026)
 * DELETE { endpoint } | { app }   li spegne su questo telefono
 * Il token è l'auth. L'indirizzo accettato è solo quello dei servizi di avviso dei browser (richieste-core).
 */
import { subscribe, unsubscribe } from "@/lib/richieste-spazio";
import { checkRateLimit, tooMany } from "@/lib/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function limited(request, token) {
  const ip = await checkRateLimit("richiesta_ip", (request.headers.get("x-forwarded-for") || "").split(",")[0].trim() || "n/d");
  if (!ip.ok) return tooMany(ip.retryAfter);
  const rl = await checkRateLimit("richiesta_push", String(token || "").slice(0, 64));
  return rl.ok ? null : tooMany(rl.retryAfter);
}

export async function POST(request, props) {
  const { token } = await props.params;
  const stop = await limited(request, token);
  if (stop) return stop;
  const body = await request.json().catch(() => ({}));
  const r = await subscribe(token, body?.subscription, { again: body?.again === true, app: body?.app || null });
  return Response.json(r, { status: r.ok ? 200 : r.status });
}

export async function DELETE(request, props) {
  const { token } = await props.params;
  const stop = await limited(request, token);
  if (stop) return stop;
  const body = await request.json().catch(() => ({}));
  const r = await unsubscribe(token, body?.endpoint, body?.app || null);
  return Response.json(r, { status: r.ok ? 200 : r.status });
}
