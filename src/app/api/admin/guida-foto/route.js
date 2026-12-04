/**
 * GET  /api/admin/guida-foto → { guida: { rev, doc, updatedAt, updatedBy }, storico: [{ rev, updatedAt, updatedBy }], prova }
 * POST /api/admin/guida-foto { action: "save", doc, baseRev }     → { guida, traduzione }
 *                            { action: "restore", rev, baseRev }  → { guida }
 *
 * Editor della guida foto per la versione AI (lib/guida-foto). La pagina pubblica è
 * welcome.houseofcreators.app/guida-foto e legge da /api/public/guida-foto.
 * Accesso: GUIDE_EDIT (04/12/2026) — il team scrive la guida, non solo l'admin: Salary, SMM, Social,
 * team lead, sales manager, QA, admin (e i ruoli custom che lo aggiungono). Operatori ed esterni no.
 * Il salvataggio traduce in EN/ES i testi italiani cambiati (qualche secondo: maxDuration 60).
 */
import { currentUser } from "@clerk/nextjs/server";
import { authorize, CAPABILITIES } from "@/lib/rbac";
import { getGuida, getStorico, saveGuida, restoreGuida, IN_PROVA } from "@/lib/guida-foto";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

async function chi() {
  try {
    const u = await currentUser();
    return u?.fullName || u?.firstName || u?.primaryEmailAddress?.emailAddress?.split("@")[0] || null;
  } catch { return null; }
}

export async function GET() {
  const az = await authorize(CAPABILITIES.GUIDE_EDIT);
  if (!az.ok) return Response.json({ error: az.message }, { status: az.status });
  try {
    const [guida, storico] = await Promise.all([getGuida(), getStorico()]);
    return Response.json({ guida, storico: storico.map(({ rev, updatedAt, updatedBy }) => ({ rev, updatedAt, updatedBy })), prova: IN_PROVA });
  } catch {
    return Response.json({ error: "Non riesco a leggere la guida." }, { status: 500 });
  }
}

export async function POST(request) {
  const az = await authorize(CAPABILITIES.GUIDE_EDIT);
  if (!az.ok) return Response.json({ error: az.message }, { status: az.status });
  const body = await request.json().catch(() => null);
  if (!body) return Response.json({ error: "Richiesta non valida." }, { status: 400 });
  const by = await chi();
  let r;
  if (body.action === "save") r = await saveGuida({ doc: body.doc, baseRev: body.baseRev, by });
  else if (body.action === "restore") r = await restoreGuida({ rev: body.rev, baseRev: body.baseRev, by });
  else return Response.json({ error: "Azione sconosciuta." }, { status: 400 });
  if (!r.ok) return Response.json({ error: r.error, errori: r.errori }, { status: r.status });
  return Response.json({ guida: r.guida, traduzione: r.traduzione || null });
}
