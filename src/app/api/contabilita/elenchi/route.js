/**
 * /api/contabilita/elenchi — squadre, mansioni e «su chi lavora» decisi prima (02/12/2026).
 * GET  → { lists: { rev, squads, roles, projects, seeded } }
 * PUT  → { lists, rev } salva gli elenchi (aggiunte/tolte nel registro modifiche)
 * POST → { kind, from, to } sostituisce un valore nelle righe di tutti i mesi (registrato)
 */
import { requireAccounting, audit } from "@/lib/compensi-access";
import { getLists, saveLists, replaceValue } from "@/lib/acct-lists";
import { ConflictError } from "@/lib/compensi";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const NS = { "Cache-Control": "no-store" };
const bad = (error, status = 400) => Response.json({ error }, { status, headers: NS });

export async function GET() {
  const az = await requireAccounting();
  if (!az.ok) return az.response;
  return Response.json({ lists: await getLists() }, { headers: NS });
}

export async function PUT(request) {
  const az = await requireAccounting({ action: "write" });
  if (!az.ok) return az.response;
  const body = await request.json().catch(() => null);
  if (!body?.lists) return bad("dati mancanti");
  try {
    const lists = await saveLists(body.lists, { by: az.userId, expectRev: body.rev ?? null });
    await audit(az.userId, "elenchi salvati", { rev: lists.rev });
    return Response.json({ lists }, { headers: NS });
  } catch (e) {
    if (e instanceof ConflictError) return bad(e.message, 409);
    return bad(e.message || "Errore", 500);
  }
}

export async function POST(request) {
  const az = await requireAccounting({ action: "write" });
  if (!az.ok) return az.response;
  const body = await request.json().catch(() => null);
  if (!body?.kind || !body?.from) return bad("dati mancanti");
  try {
    const done = await replaceValue(body.kind, body.from, body.to || "", { by: az.userId, owner: az.owner });
    await audit(az.userId, "valore sostituito nelle righe", { kind: body.kind, n: done.lines });
    return Response.json({ ok: true, done }, { headers: NS });
  } catch (e) {
    return bad(e.message || "Errore");
  }
}
