/**
 * Menu per ruolo (25/09/2026): quale permesso serve perché una voce del menu
 * FUNZIONI davvero. Mappa ricavata leggendo, per ogni pagina, il controllo della
 * sua API principale (authorize / authorizeAll / authorizeAdmin / solo login).
 * Prima il menu mostrava tutto a tutti: un operatore vedeva ~57 voci che poi
 * rispondevano "non hai il permesso". Aggiungendo una pagina al menu, aggiungila
 * anche qui (senza voce = visibile a tutti).
 */
import { isHiddenHref } from "./hidden-pages.js";

const SCOPE_RANK = { own: 1, team: 2, all: 3 };
const all = (cap) => ({ type: "cap", cap, scope: "all" });
const any = (cap) => ({ type: "cap", cap, scope: "any" });
const SEED = any("seed");
// basta UNO dei permessi elencati (scope qualsiasi)
const anyOf = (...caps) => ({ type: "anycap", caps });
const team = (cap) => ({ type: "cap", cap, scope: "team" });
// pagine con dati di TUTTA l'agenzia: in più serve vedere tutte le creator (lib/creator-scope)
const allC = (cap) => ({ type: "cap", cap, scope: "all", creatorsAll: true });

export const NAV_ACCESS = {
  "/admin": all("scores.view"),
  "/admin/alerts": allC("scores.view"),
  "/me/turno": any("copilot.pilot"),
  // 27/09/2026: pagine di squadra aperte a chi guida una squadra (scope team), dati filtrati per creator assegnate
  "/leaderboard/sales-cp": team("scores.view"), "/leaderboard/creators": team("scores.view"), "/leaderboard/creators/heatmap": allC("scores.view"),
  "/admin/conversation-intelligence": team("scores.view"), "/admin/shift-quality": allC("scores.view"), "/admin/sales-coaching": allC("scores.view"), "/admin/scaletta": team("scores.view"), "/admin/s4s": team("scores.view"), "/admin/rete-amici": allC("scores.view"), "/admin/telegram": team("scores.view"), "/admin/sales-ai": allC("scores.view"), "/admin/manuale-vendite": allC("scores.view"), "/admin/prova-fedelta": team("scores.view"), "/me/allenatore": any("copilot.pilot"),
  "/admin/payout-tree": allC("scores.view"), "/admin/bilancio": team("scores.view"), "/admin/le-mie-creator": team("scores.view"), "/admin/revenue-pacing": team("scores.view"), "/admin/chat-monitor": team("scores.view"), "/admin/qa-reviews": allC("scores.view"), "/admin/loop": allC("scores.view"),
  "/admin/priority-queue": allC("scores.view"), "/admin/disputes": allC("scores.view"),
  "/admin/pnl-live": SEED, "/admin/retention": SEED, "/admin/percorso-iscritti": allC("scores.view"), "/admin/profiles-compare": SEED, "/admin/comp-calendar": SEED, "/admin/threshold-study": SEED,
  "/admin/comp-review": SEED, "/admin/comp-exam": SEED, "/admin/payment-profiles": SEED, "/admin/shift-research": SEED,
  "/admin/academy-tapes": SEED, "/admin/academy-signals": SEED, "/admin/transfer": SEED, "/admin/creator-difficulty": SEED, "/admin/citta": SEED, "/admin/sede": SEED, "/admin/qualita": SEED, "/admin/hr/contratti": any("people.manage"), "/admin/citta/ufficio": SEED, "/admin/citta/persone": SEED, "/admin/ads": SEED, "/admin/scouting": any("scouting.use"), "/admin/schede-numeri": any("scouting.use"), "/admin/salary-radar": anyOf("salary.radar", "scouting.use", "social.manage"), "/admin/salary-modelle": SEED, "/admin/guida-foto": any("guide.edit"), "/admin/supervisor": any("social.manage"), "/admin/warmup": any("social.manage"), "/admin/piani": any("social.manage"), "/admin/editoriale": any("social.manage"), "/admin/studio-social": any("social.manage"), "/admin/editing": any("social.manage"), "/admin/richieste": any("social.manage"), "/admin/social-accounts": SEED, "/admin/social-proxies": SEED, "/admin/operator-signals": SEED, "/admin/activation": SEED,
  "/admin/infloww-ingest": SEED, "/admin/creator-split": SEED, "/admin/onboarding-creator": any("creators.manage"), "/admin/roadmap": SEED, "/admin/candidate-assessments": SEED, "/admin/hr": any("people.manage"), "/admin/hr/sync": any("people.manage"), "/admin/referral": any("referral.manage"), "/admin/publisher-x": anyOf("people.manage", "publisherx.manage"), "/admin/action-center": team("scores.view"), "/admin/settimana": team("scores.view"),
  // Carriera (23/11/2026): chi guida una squadra; dati filtrati per creator assegnate (il revisore qualità vede tutto)
  "/carriera": team("scores.view"),
  "/admin/coaching-center": team("scores.view"), "/admin/employee-profiles": SEED, "/admin/creatorspro-sync": SEED, "/admin/wage-audit": SEED,
  "/admin/creatorspro-sync-history": SEED, "/admin/infloww-agency": SEED, "/admin/infloww-revenue": SEED, "/admin/infloww-reconcile": SEED,
  "/admin/debug-mapping": SEED, "/admin/user-mapping": SEED, "/admin/leaderboard-exclusions": SEED, "/admin/group-languages": SEED,
  "/admin/group-categories": SEED, "/admin/leaderboard-import": SEED, "/admin/leaderboard-settings": SEED,
  "/admin/score-config-history": SEED, "/admin/score-config-drafts": SEED, "/admin/seed": SEED,
  "/admin/review": any("review"), "/admin/sessions": any("review"), "/admin/outcomes": any("outcomes.write"),
  "/admin/dashboard": any("analytics.view"), "/cm-cockpit": any("cm.cockpit"),
  "/admin/coaching-sessions": { type: "cap", cap: "scores.view", scope: "team" },
  "/admin/team": any("access.mgmt"), "/admin/access": any("access.mgmt"), "/admin/ruoli": any("access.mgmt"), "/admin/ruoli-custom": any("access.mgmt"),
  "/admin/seniority": any("seniority.override"),
  "/admin/utilizzo": { type: "admin" },
  // Contabilità (15/10/2026): accesso a parte, NON passa dall'admin (lib/compensi-access)
  "/contabilita": { type: "accounting" },
  // 28/11/2026: i Conti dell'impresa stanno dietro lo stesso accesso (API: requireAccounting); prima la voce compariva a tutti
  "/contabilita/quadro": { type: "accounting" },
  // Creator AI (01/11/2026): solo il titolare, più stretto della Contabilità (lib/creator-ai-access)
  "/admin/creator-ai": { type: "owner" },
  // Presenze Discord (03/11/2026): titolare + persone in env HOC_PRESENZE_VIEWER_IDS (lib/presenze-access)
  "/admin/presenze-discord": { type: "presenze" },
  // report Looker aziendale: serve un account Google HOC con accesso al report (non gli operatori)
  "/admin/reports": all("scores.view"),
  // Analisi vendite, HOC Analytics, Fan da recuperare: authorizeScoped(ANALYTICS_VIEW) + creator assegnate
  "/admin/analisi-vendite": team("analytics.view"), "/admin/benvenuto": team("analytics.view"), "/admin/andamento-orario": team("analytics.view"), "/admin/looker": team("analytics.view"), "/admin/fan-da-recuperare": team("analytics.view"),
};

/** La voce `href` funziona per chi ha queste capability? */
export function canSee(href, caps, isAdmin) {
  // pagine nascoste (lib/hidden-pages): fuori da menu, hub, ricerca e schede per tutti, admin compreso —
  // l'admin le ritrova solo nel gruppo «Nascoste» del menu
  if (isHiddenHref(href)) return false;
  const req = NAV_ACCESS[href];
  if (!req || req.type === "any") return true;
  if (req.type === "accounting") return Boolean(caps?.["accounting.private"]); // prima dell'admin: l'admin qui non basta
  if (req.type === "owner") return Boolean(caps?.["owner.private"]);
  if (req.type === "presenze") return Boolean(caps?.["presenze.private"]);
  if (isAdmin) return true;
  if (req.type === "admin") return false;
  if (req.type === "anycap") return req.caps.some((c) => Boolean(caps?.[c]));
  const scope = caps?.[req.cap];
  if (!scope) return false;
  if (req.creatorsAll && !caps?.["creators.all"]) return false;
  if (req.scope === "any") return true;
  return (SCOPE_RANK[scope] || 0) >= (SCOPE_RANK[req.scope] || 0);
}

/** Voci da NON mostrare nemmeno mentre i permessi si caricano (contabilità): finché non si sa chi sei, non ci sono. */
export const isPrivateHref = (href) => ["accounting", "owner", "presenze"].includes(NAV_ACCESS[href]?.type);
