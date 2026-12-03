// Scheda rapida del turno — GET /api/me/onboarding-scheda[?creator_id=…]
//
// L'operatore vede la scheda rapida delle creator del SUO turno (attivo o
// entro 12 ore), risolto lato server dall'utente Clerk (getMyShiftNow): non
// può chiedere la scheda di una creator a caso. Solo il ruolo admin può
// passare creator_id per vedere come appare (stesso patto di /api/me/turno).
//
// Gate: CAPABILITIES.COPILOT_PILOT, come la pagina «Il mio turno».
// La scheda non contiene denaro né dati dei fan: solo personaggio, cosa
// vendere, cosa non promettere, priorità e prezzi di listino.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { authorize, CAPABILITIES } from "@/lib/rbac";
import { getMyShiftNow } from "@/lib/me-turno";
import { quickCardsForAccounts } from "@/lib/onboarding";

export async function GET(request) {
  const az = await authorize(CAPABILITIES.COPILOT_PILOT);
  if (!az.ok) return Response.json({ error: az.message }, { status: az.status || 403 });

  const requested = new URL(request.url).searchParams.get("creator_id");
  let ids = [];
  if (requested && az.role === "admin") {
    const cid = parseInt(requested, 10);
    if (!Number.isInteger(cid)) return Response.json({ error: "creator_id non valido" }, { status: 400 });
    ids = [cid];
  } else {
    const who = await getMyShiftNow().catch(() => null);
    ids = who?.active?.creator_ids || who?.upcoming?.creator_ids || [];
  }

  const cards = await quickCardsForAccounts(ids).catch(() => []);
  return Response.json({ cards }, { headers: { "Cache-Control": "no-store" } });
}
