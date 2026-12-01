/**
 * /api/admin/richieste/[token] — una richiesta, lato app (26/11/2026). Permesso social.manage.
 * GET                                            riprese con file (link firmati), giudizi, stato
 * PATCH { action: "update", data }               modifica titolo, scadenza, nota, riprese
 * PATCH { action: "sent" }                       segna che il messaggio è stato mandato alla modella
 * PATCH { action: "told" }                       segna che sa com'è andata (cosa rifare, o tutto approvato)
 * PATCH { action: "notify", kind: "new"|"told"|"remind" }   avviso sui suoi telefoni (se li ha accesi)
 * PATCH { action: "review", shotId, verdict: "ok"|"redo", note, seen }   approva o chiede di rifare (seen = i file nuovi davanti)
 * PATCH { action: "taken", paths }               segna passati al montaggio questi file approvati
 * PATCH { action: "removeMedia", shotId, kind: "ref"|"voce" }      toglie riferimento o nota vocale
 */
import { authorize, CAPABILITIES } from "@/lib/rbac";
import { getForApp, updateRequest, markSent, reviewShot, removeShotMedia, markTaken, markTold, validToken } from "@/lib/richieste";
import { spaceInfo, notifyCreator } from "@/lib/richieste-spazio";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(_request, props) {
  const az = await authorize(CAPABILITIES.SOCIAL_MANAGE);
  if (!az.ok) return Response.json({ error: az.message }, { status: az.status });
  const { token } = await props.params;
  if (!validToken(token)) return Response.json({ error: "Richiesta non valida." }, { status: 400 });
  const out = await getForApp(token);
  if (!out) return Response.json({ error: "Richiesta non trovata." }, { status: 404 });
  out.space = await spaceInfo(out.creator?.name).catch(() => null);
  return Response.json(out, { headers: { "Cache-Control": "no-store" } });
}

export async function PATCH(request, props) {
  const az = await authorize(CAPABILITIES.SOCIAL_MANAGE);
  if (!az.ok) return Response.json({ error: az.message }, { status: az.status });
  const { token } = await props.params;
  if (!validToken(token)) return Response.json({ error: "Richiesta non valida." }, { status: 400 });
  const body = await request.json().catch(() => ({}));
  let r;
  if (body?.action === "update") r = await updateRequest(token, body.data || {}, az.userId);
  else if (body?.action === "sent") r = await markSent(token);
  else if (body?.action === "told") r = await markTold(token);
  else if (body?.action === "notify") r = await notify(token, body.kind);
  else if (body?.action === "review") r = await reviewShot(token, String(body.shotId || ""), body.verdict, body.note, az.userId, body.seen);
  else if (body?.action === "taken") r = await markTaken(token, az.userId, Array.isArray(body.paths) ? body.paths.map(String).slice(0, 500) : []);
  else if (body?.action === "removeMedia") r = await removeShotMedia(token, String(body.shotId || ""), body.kind);
  else r = { ok: false, status: 400, error: "Richiesta non valida." };
  return Response.json(r.ok ? r : { error: r.error, errors: r.errors }, { status: r.ok ? 200 : r.status });
}

// L'avviso parte e la richiesta cambia stato solo se almeno un telefono l'ha ricevuto: se no si manda il messaggio a mano.
async function notify(token, kind) {
  const d = await getForApp(token);
  if (!d) return { ok: false, status: 404, error: "Richiesta non trovata." };
  if (!["new", "told", "remind"].includes(kind)) return { ok: false, status: 400, error: "Richiesta non valida." };
  const n = await notifyCreator(d, kind);
  if (n.sent > 0 && kind === "new") await markSent(token);
  if (n.sent > 0 && kind === "told") await markTold(token);
  return { ok: true, ...n };
}
