/**
 * GET  /api/admin/guida-foto → { guida, storico: [{ rev, updatedAt, updatedBy }] }
 * POST /api/admin/guida-foto { action: "save", lingue, baseRev }
 *                            { action: "restore", rev, baseRev }
 *
 * Editor dei testi della guida foto per la versione AI (lib/guida-foto). La pagina pubblica è
 * welcome.houseofcreators.app/guida-foto e legge da /api/public/guida-foto.
 * Accesso: GUIDE_EDIT (04/12/2026) — il team scrive la guida, non solo l'admin: Salary, SMM, Social,
 * team lead, sales manager, QA, admin (e i ruoli custom che lo aggiungono). Operatori ed esterni no.
 * Prima era SEED. Ogni salvataggio porta il nome di chi l'ha fatto e la versione prima resta nello storico.
 */
import { currentUser } from "@clerk/nextjs/server";
import { authorize, CAPABILITIES } from "@/lib/rbac";
import { getGuida, getStorico, saveGuida, restoreGuida } from "@/lib/guida-foto";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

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
    return Response.json({ guida, storico: storico.map(({ rev, updatedAt, updatedBy }) => ({ rev, updatedAt, updatedBy })) });
  } catch (e) {
    return Response.json({ error: "Non riesco a leggere i testi della guida." }, { status: 500 });
  }
}

export async function POST(request) {
  const az = await authorize(CAPABILITIES.GUIDE_EDIT);
  if (!az.ok) return Response.json({ error: az.message }, { status: az.status });
  const body = await request.json().catch(() => null);
  if (!body) return Response.json({ error: "Richiesta non valida." }, { status: 400 });
  const by = await chi();
  let r;
  if (body.action === "save") r = await saveGuida({ lingue: body.lingue, baseRev: body.baseRev, by });
  else if (body.action === "restore") r = await restoreGuida({ rev: body.rev, baseRev: body.baseRev, by });
  else return Response.json({ error: "Azione sconosciuta." }, { status: 400 });
  if (!r.ok) return Response.json({ error: r.error, errori: r.errori }, { status: r.status });
  return Response.json({ guida: r.guida });
}
