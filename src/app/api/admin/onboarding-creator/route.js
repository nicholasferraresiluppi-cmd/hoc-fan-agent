// Onboarding guidato delle creator — API.
//
// GET                    elenco degli onboarding (riepilogo) + proposte aperte
// GET ?id={id}           un onboarding con tutto ciò che l'app ne ricava (perimetro, richiesta, scelte, scheda, controlli)
// GET ?template=1        il modello in uso, il suo storico e le proposte
// GET ?creators=1        creator «live» da collegare (slug + nome)
// POST {action:"create", creatorName, creatorSlug?, launchDate}
// POST {action:"op", id, op}                     modifica dell'onboarding (vedi applyOp in onboarding-core)
// POST {action:"propose", id, phaseId, title}    «proponi al modello»
// POST {action:"delete", id}                     solo admin
// POST {action:"template_save", template, note}  solo admin: nuova versione del modello
// POST {action:"proposal", proposalId, accept}   solo admin: accetta o scarta una proposta
//
// Chi può: admin (SEED / admin.js) e chi gestisce le creator (creators.manage = sales manager).
// Il modello lo cambia solo un admin. In «guarda come» (view-as) tutto è in sola lettura.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { currentUser } from "@clerk/nextjs/server";
import { authorize, CAPABILITIES } from "@/lib/rbac";
import { isUserIdAdmin } from "@/lib/admin";
import { isPreviewing } from "@/lib/view-as";
import {
  getTemplate, saveTemplate, templateLog, getItem, createItem, updateItem, deleteItem, listSummaries,
  listProposals, addProposal, resolveProposal, romeToday,
} from "@/lib/onboarding";
import {
  perimeter, contentRequest, quickCard, launchChecks, launchReady, blockers, phaseDue, phaseState,
  phaseProgress, currentPhaseIndex, daysBetween, LEVEL_NAMES, isISODate, launchDecisions,
} from "@/lib/onboarding-core";
import { getLiveCreators } from "@/lib/live-creators-store";
import { publicCreator } from "@/lib/live-creators";

const noStore = { headers: { "Cache-Control": "no-store" } };
const deny = (msg, status = 403) => Response.json({ error: msg }, { status });

async function gate() {
  const [admin, creators] = await Promise.all([authorize(CAPABILITIES.SEED), authorize(CAPABILITIES.CREATORS_MANAGE)]);
  const userId = admin.userId || creators.userId;
  if (!userId) return { err: deny("Non autenticato", 401) };
  const isAdmin = admin.ok || (await isUserIdAdmin(userId).catch(() => false));
  if (!isAdmin && !creators.ok) return { err: deny("Non hai il permesso per l'onboarding delle creator") };
  let name = userId;
  try {
    const u = await currentUser();
    const local = String(u?.primaryEmailAddress?.emailAddress || "").split("@")[0].split(/[._-]/)[0];
    name = u?.fullName || u?.firstName || (local ? local[0].toUpperCase() + local.slice(1) : name);
  } catch {}
  const readOnly = await isPreviewing().catch(() => false);
  return { by: name, admin: isAdmin, readOnly };
}

/** Tutto ciò che la pagina mostra di un onboarding, calcolato lato server. */
function view(template, item) {
  const today = romeToday();
  return {
    item,
    today,
    daysToLaunch: daysBetween(today, item.launchDate),
    currentPhase: currentPhaseIndex(item),
    phases: item.phases.map((p) => ({ id: p.id, due: phaseDue(item, p), state: phaseState(item, p, today), progress: phaseProgress(p) })),
    perimeter: perimeter(template, item),
    request: contentRequest(template, item),
    card: quickCard(template, item),
    decisions: launchDecisions(template, item),
    checks: launchChecks(template, item),
    ready: launchReady(template, item),
    blockers: blockers(template, item, today),
    categories: [...template.categories, ...(item.interview.extraCategories || [])],
    levels: LEVEL_NAMES,
    templateVersion: template.version,
  };
}

export async function GET(request) {
  const g = await gate();
  if (g.err) return g.err;
  const sp = new URL(request.url).searchParams;
  const me = { name: g.by, admin: g.admin, readOnly: g.readOnly };

  if (sp.get("id")) {
    const [template, item] = await Promise.all([getTemplate(), getItem(sp.get("id"))]);
    if (!item) return deny("Onboarding non trovato", 404);
    return Response.json({ ...view(template, item), me }, noStore);
  }
  if (sp.get("template")) {
    const [template, log, proposals] = await Promise.all([getTemplate(), templateLog(), listProposals()]);
    return Response.json({ template, log, proposals, me }, noStore);
  }
  if (sp.get("creators")) {
    const live = await getLiveCreators().catch(() => []);
    return Response.json({ creators: live.map(publicCreator), me }, noStore);
  }
  const [items, proposals] = await Promise.all([listSummaries(), listProposals()]);
  return Response.json({ items, openProposals: proposals.filter((p) => p.status === "aperta").length, me }, noStore);
}

export async function POST(request) {
  const g = await gate();
  if (g.err) return g.err;
  if (g.readOnly) return deny("In anteprima come un altro utente non si salva niente");
  const body = await request.json().catch(() => ({}));

  switch (body.action) {
    case "create": {
      if (!String(body.creatorName || "").trim()) return deny("Scrivi il nome della creator", 400);
      if (!isISODate(body.launchDate)) return deny("Scegli la data di lancio", 400);
      try {
        const item = await createItem({ creatorName: body.creatorName, creatorSlug: body.creatorSlug || "", launchDate: body.launchDate, by: g.by });
        return Response.json({ ok: true, id: item.id });
      } catch (e) {
        return deny(e.message || "Creazione non riuscita", 400);
      }
    }
    case "op": {
      const r = await updateItem(String(body.id || ""), body.op || {}, { by: g.by });
      if (r.error) return deny(r.error, r.status || 400);
      return Response.json({ ok: true, ...view(r.template, r.item) });
    }
    case "propose": {
      const item = await getItem(String(body.id || ""));
      if (!item) return deny("Onboarding non trovato", 404);
      const ph = item.phases.find((p) => p.id === body.phaseId);
      const r = await addProposal({ itemId: item.id, creatorName: item.creatorName, phaseId: ph?.id || "", phaseTitle: ph?.title || "", title: body.title, by: g.by });
      return r.error ? deny(r.error, 400) : Response.json({ ok: true, proposal: r.proposal });
    }
    case "delete": {
      if (!g.admin) return deny("Un onboarding lo cancella un amministratore");
      await deleteItem(String(body.id || ""));
      return Response.json({ ok: true });
    }
    case "template_save": {
      if (!g.admin) return deny("Il modello lo modifica un amministratore");
      const r = await saveTemplate(body.template, { by: g.by, note: body.note || "" });
      return r.error ? deny(r.error, 400) : Response.json({ ok: true, template: r.template });
    }
    case "proposal": {
      if (!g.admin) return deny("Le proposte le valuta un amministratore");
      const r = await resolveProposal(String(body.proposalId || ""), { accept: !!body.accept, by: g.by });
      return r.error ? deny(r.error, 400) : Response.json({ ok: true, ...r });
    }
    default:
      return deny("Azione sconosciuta", 400);
  }
}
