/**
 * /api/contabilita/rinomina — POST { from, to }: stesso nome ovunque nella Contabilità
 * (compensi di tutti i mesi, dati di pagamento, accordi dello split), con registro modifiche.
 */
import { requireAccounting, audit } from "@/lib/compensi-access";
import { renamePerson } from "@/lib/acct-rename";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const NS = { "Cache-Control": "no-store" };

export async function POST(request) {
  const az = await requireAccounting({ action: "write" });
  if (!az.ok) return az.response;
  const body = await request.json().catch(() => null);
  if (!body?.from || !body?.to) return Response.json({ error: "nomi mancanti" }, { status: 400, headers: NS });
  try {
    const done = await renamePerson(body.from, body.to, { by: az.userId, owner: az.owner });
    await audit(az.userId, "persona rinominata", { from: String(body.from).slice(0, 120), to: String(body.to).slice(0, 120), ...done });
    return Response.json({ ok: true, done }, { headers: NS });
  } catch (e) {
    return Response.json({ error: e.message || "Errore" }, { status: 400, headers: NS });
  }
}
