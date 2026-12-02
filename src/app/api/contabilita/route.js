/**
 * /api/contabilita — elenco mesi + chi sei (titolare o membro). Accesso: lib/compensi-access.
 */
import { requireAccounting } from "@/lib/compensi-access";
import { listMonths } from "@/lib/compensi";
import { listSplitMonths } from "@/lib/split";
import { isCollabMonth } from "@/lib/collab-core";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const NS = { "Cache-Control": "no-store" };

export async function GET() {
  const az = await requireAccounting();
  if (!az.ok) return az.response;
  // dal COLLAB_FROM ogni mese del Conto dello split è anche un mese dei compensi (collaborazioni)
  const [comp, split] = await Promise.all([listMonths(), listSplitMonths()]);
  const months = [...new Set([...comp, ...split.filter(isCollabMonth)])].sort().reverse();
  return Response.json({ owner: az.owner, months, collabMonths: months.filter(isCollabMonth) }, { headers: NS });
}
