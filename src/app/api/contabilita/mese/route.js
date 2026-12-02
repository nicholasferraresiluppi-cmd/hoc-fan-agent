/**
 * /api/contabilita/mese?m=YYYY-MM — un mese di compensi.
 * GET    → { doc, payees: { [personKey]: { iban mascherato, conti, fattura } } }
 * PUT    → { doc, rev } salva (409 se nel frattempo qualcuno ha salvato)
 * POST   → { from? } crea il mese copiando `from`
 * DELETE → solo titolare
 * I calcoli si rifanno nel browser con compensi-core (stessa funzione, niente drift).
 */
import { requireAccounting, audit } from "@/lib/compensi-access";
import { getMonth, saveMonth, saveCollabMonth, createMonthFrom, deleteMonth, getPayees, maskIban, ConflictError } from "@/lib/compensi";
import { getSplitConfig, getSplitMonth } from "@/lib/split";
import { isCollabMonth } from "@/lib/collab-core";
import { isMonthId, monthLabel } from "@/lib/compensi-core";
import { logChanges } from "@/lib/acct-changes";
import { diffCompensiMonth, diffCollabOverrides, eventEntry } from "@/lib/acct-changes-core";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const NS = { "Cache-Control": "no-store" };
const bad = (error, status = 400) => Response.json({ error }, { status, headers: NS });

function maskedPayees(all) {
  const out = {};
  for (const [k, p] of Object.entries(all?.byKey || {})) {
    out[k] = {
      invoice: Boolean(p.invoice),
      accounts: (p.accounts || []).map((a) => ({ label: a.label, iban: maskIban(a.iban), share: a.share || "" })),
      hasAddress: Boolean(p.address || p.city),
    };
  }
  return out;
}

export async function GET(request) {
  const az = await requireAccounting();
  if (!az.ok) return az.response;
  const m = new URL(request.url).searchParams.get("m");
  if (!isMonthId(m)) return bad("mese non valido");
  const doc = await getMonth(m);
  if (isCollabMonth(m) && doc?.mode !== "collaborazioni" && !doc?.lines) {
    // mese a collaborazioni: le righe le danno gli accordi; qui solo pagato/extra/nota del mese
    const [config, splitMonth, payees] = await Promise.all([getSplitConfig(), getSplitMonth(m), getPayees()]);
    await audit(az.userId, "mese aperto", { month: m });
    return Response.json({ mode: "collaborazioni", doc: doc || { month: m, rev: 0, mode: "collaborazioni", overrides: {} }, config, splitMonth, payees: maskedPayees(payees) }, { headers: NS });
  }
  if (doc?.mode === "collaborazioni") {
    const [config, splitMonth, payees] = await Promise.all([getSplitConfig(), getSplitMonth(m), getPayees()]);
    await audit(az.userId, "mese aperto", { month: m });
    return Response.json({ mode: "collaborazioni", doc, config, splitMonth, payees: maskedPayees(payees) }, { headers: NS });
  }
  if (!doc) return bad("mese non trovato", 404);
  await audit(az.userId, "mese aperto", { month: m });
  return Response.json({ doc, payees: maskedPayees(await getPayees()), convertible: isCollabMonth(m) }, { headers: NS });
}

export async function PUT(request) {
  const az = await requireAccounting({ action: "write" });
  if (!az.ok) return az.response;
  const m = new URL(request.url).searchParams.get("m");
  if (!isMonthId(m)) return bad("mese non valido");
  const body = await request.json().catch(() => null);
  if (!body?.doc) return bad("dati mancanti");
  try {
    const prev = await getMonth(m);
    if (body.doc.mode === "collaborazioni") {
      const doc = await saveCollabMonth(m, body.doc.overrides, { by: az.userId, expectRev: body.rev ?? null });
      await audit(az.userId, "mese salvato", { month: m, rev: doc.rev });
      await logChanges(diffCollabOverrides(prev?.mode === "collaborazioni" ? prev.overrides : {}, doc.overrides, m, (await getSplitConfig()).people), az.userId);
      return Response.json({ doc }, { headers: NS });
    }
    const doc = await saveMonth(m, body.doc, { by: az.userId, expectRev: body.rev ?? null });
    await audit(az.userId, "mese salvato", { month: m, rev: doc.rev, lines: doc.lines.length });
    await logChanges(diffCompensiMonth(prev, doc), az.userId);
    return Response.json({ doc }, { headers: NS });
  } catch (e) {
    if (e instanceof ConflictError) return bad(e.message, 409);
    return bad(e.message || "Errore", 500);
  }
}

export async function POST(request) {
  const az = await requireAccounting({ action: "write" });
  if (!az.ok) return az.response;
  const m = new URL(request.url).searchParams.get("m");
  if (!isMonthId(m)) return bad("mese non valido");
  const body = await request.json().catch(() => ({}));
  if (body?.action === "collaborazioni") {
    // passaggio di un mese a righe al modello a collaborazioni (solo titolare)
    if (!az.owner) return bad("Solo il titolare può fare il passaggio.", 403);
    if (!isCollabMonth(m)) return bad("Questo mese resta a righe.");
    const prev = await getMonth(m);
    if (prev?.mode === "collaborazioni") return bad("Il mese è già a collaborazioni.");
    const doc = await saveCollabMonth(m, {}, { by: az.userId });
    await audit(az.userId, "mese passato a collaborazioni", { month: m });
    await logChanges([eventEntry("Compensi team", monthLabel(m), `Passato all'elenco delle collaborazioni (prima ${prev?.lines?.length || 0} righe copiate)`)], az.userId);
    return Response.json({ doc }, { headers: NS });
  }
  const from = isMonthId(body?.from) ? body.from : null;
  try {
    const doc = await createMonthFrom(m, from, { by: az.userId });
    await audit(az.userId, "mese creato", { month: m, from });
    await logChanges([eventEntry("Compensi team", monthLabel(m), from ? `Mese creato copiando ${monthLabel(from)} (${doc.lines.length} righe)` : "Mese creato vuoto")], az.userId);
    return Response.json({ doc }, { headers: NS });
  } catch (e) {
    return bad(e.message || "Errore");
  }
}

export async function DELETE(request) {
  const az = await requireAccounting({ action: "delete", ownerOnly: true });
  if (!az.ok) return az.response;
  const m = new URL(request.url).searchParams.get("m");
  if (!isMonthId(m)) return bad("mese non valido");
  const old = await getMonth(m);
  await deleteMonth(m);
  await audit(az.userId, "mese eliminato", { month: m });
  await logChanges([eventEntry("Compensi team", monthLabel(m), `Mese eliminato (${old?.lines?.length || 0} righe)`)], az.userId);
  return Response.json({ ok: true }, { headers: NS });
}
