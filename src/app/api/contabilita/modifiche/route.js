/**
 * /api/contabilita/modifiche — il registro modifiche della Contabilità (02/12/2026).
 * GET → { entries (più recenti prima), total, check: { ok, problems } }
 * Solo lettura: nessuna route cancella o cambia il registro.
 */
import { requireAccounting, audit } from "@/lib/compensi-access";
import { readChanges } from "@/lib/acct-changes";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const az = await requireAccounting();
  if (!az.ok) return az.response;
  const r = await readChanges();
  await audit(az.userId, "registro modifiche aperto").catch(() => {});
  return Response.json(r, { headers: { "Cache-Control": "no-store" } });
}
