import { kv } from "@vercel/kv";
import { auth, clerkClient } from "@clerk/nextjs/server";
import { isUserIdAdmin, isUserIdAdminRaw, adminMfaOk } from "@/lib/admin";
import { viewAsFor } from "@/lib/view-as";
import { getClerkUser, forgetClerkUser } from "@/lib/clerk-user";
import { memoAuthz, forgetAuthz } from "@/lib/authz-cache";

/**
 * RBAC — Role-Based Access Control.
 *
 * 5 ruoli predefiniti (non editabili via UI in questa V8.0):
 *  - operator     — utente base (default). Vede i suoi score.
 *  - team_lead    — + dashboard del proprio team, review/outcomes del team.
 *  - sales_manager— + cross-team analytics, override score, creator management.
 *  - qa_reviewer  — solo review/correzione sessioni di tutti, no outcomes, no accessi.
 *  - admin        — tutto, incluso gestione accessi e seeding.
 *
 * Storage del ruolo: KV `role:{userId}` primario + Clerk publicMetadata.role mirror.
 * Chi è admin (via env/Clerk metadata/admins:set legacy) ottiene implicitamente ruolo "admin".
 *
 * Ogni capability ha anche uno scope: "all" | "team" | "own".
 */

// "social" per primo = il più basso: diventa ruolo principale solo se è l'unico (lib/invitations)
export const ROLES = ["referente", "publisher", "referente_x", "social", "salary", "smm", "people", "operator", "team_lead", "sales_manager", "qa_reviewer", "admin"];

export const ROLE_META = {
  referente: { label: "Referente", emoji: "🎁", color: "#A78BFA", description: "Porta un amico — vede solo quanto guadagna sulle persone che ha portato" },
  publisher: { label: "Publisher", emoji: "📣", color: "#7C6CF0", description: "Publisher su X — vede solo i fan che porta, le sue buste e quanto ha maturato" },
  referente_x: { label: "Referente X", emoji: "🧭", color: "#7C6CF0", description: "Publisher X — link, inviti dei publisher e loro fan; niente fee né margine" },
  social: { label: "Social", emoji: "📱", color: "#EC4899", description: "Gestione account social — vede solo Account social" },
  salary: { label: "Salary", emoji: "📡", color: "#D9B46A", description: "Vede solo il Radar salary: i profili delle salary, nostre e delle altre agenzie" },
  smm: { label: "Social Media Manager", emoji: "🎬", color: "#D9B46A", description: "Radar creator, format e mercato, account social" },
  people: { label: "People Partner", emoji: "🤝", color: "#14B8A6", description: "Area Partner — CRM persone, documenti e contratti" },
  operator: { label: "Operator", emoji: "💬", color: "#10B981", description: "Chatter in training — vede i suoi dati" },
  team_lead: { label: "Team Lead", emoji: "👥", color: "#3B82F6", description: "Lead del team — vede il suo team" },
  sales_manager: { label: "Sales Manager", emoji: "📈", color: "#F5A623", description: "SM — vede tutto, override score" },
  qa_reviewer: { label: "QA Reviewer", emoji: "🔍", color: "#8B5CF6", description: "Qualità — rivede e corregge sessioni" },
  admin: { label: "Admin", emoji: "🔐", color: "#EF4444", description: "Accesso totale + gestione ruoli" },
};

/**
 * Capabilities
 * Nome: "area.azione"
 * Scope implicito associato in ROLE_CAPABILITIES: "all" | "team" | "own".
 */
export const CAPABILITIES = {
  TRAINING_DO: "training.do",                 // fare sessioni + vedere i propri score
  SCORES_VIEW: "scores.view",                 // vedere score di altri
  SCORES_OVERRIDE: "scores.override",         // correggere/overridare score
  REVIEW: "review",                           // accedere alla review di sessioni
  OUTCOMES_WRITE: "outcomes.write",           // inserire revenue reali
  ANALYTICS_VIEW: "analytics.view",           // vedere dashboard SM/analytics
  CREATORS_MANAGE: "creators.manage",         // vedere/editare persona creator
  SEED: "seed",                               // seed demo data
  ACCESS_MGMT: "access.mgmt",                 // gestire admin/ruoli
  SENIORITY_OVERRIDE: "seniority.override",   // override tier seniority
  LEAGUES_SNAPSHOT: "leagues.snapshot",       // forzare snapshot leghe
  LEADERBOARD_SNAPSHOT: "leaderboard.snapshot", // forzare snapshot classifica
  CM_COCKPIT: "cm.cockpit",                   // cockpit turno di supervisione CM
  COPILOT_PILOT: "copilot.pilot",             // scheda-fan "Il mio turno" (aperto a tutta HOC; espone LTV fan del PROPRIO turno)
  USERS_INVITE: "users.invite",               // invitare persone in HOC Pro (accesso solo su invito dal 25/09/2026)
  SCOUTING_USE: "scouting.use",               // Radar creator: guardare, valutare, segnalare, caricare reel (15/10/2026, ruolo SMM)
  SOCIAL_MANAGE: "social.manage",             // Account social (/admin/supervisor): account, telefoni, caselle, password (13/10/2026)
  SALARY_RADAR: "salary.radar",               // Radar salary (/admin/salary-radar): guardare, aggiungere profili, cercare (18/11/2026, ruolo Salary)
  PEOPLE_MANAGE: "people.manage",
  GUIDE_EDIT: "guide.edit",                   // Guida foto AI (/admin/guida-foto): modificare i testi della pagina per le modelle (04/12/2026, il team)
  PUBLISHERX_MANAGE: "publisherx.manage",     // Publisher X (/admin/publisher-x) senza fee né margine (11/11/2026, ruolo Referente X)
  REFERRAL_MANAGE: "referral.manage",         // Porta un amico (/admin/referral): referenti, persone portate, storie, pagamenti (26/10/2026)             // CRM persone (/admin/hr): schede, documenti, contratti, link del modulo (18/10/2026, Area Partner)
};

// "all" = tutta l'org | "team" = solo proprio team | "own" = solo sé stesso | "none" = nessun accesso
export const ROLE_CAPABILITIES = {
  // 26/10/2026: chi ha portato qualcuno («Porta un amico»). Nessun permesso: la sua pagina
  // (/me/porta-un-amico) mostra SOLO i suoi dati, abbinati dal server all'account (lib/referral).
  referente: {},
  // 27/10/2026: publisher su X. Nessun permesso: /me/publisher mostra SOLO le sue buste,
  // riconosciuto dal server per email verificata (lib/publisher-x). Mai fee, mai nomi dei fan.
  publisher: {},
  // 11/11/2026: chi segue i publisher su X — abbinamenti, inviti (solo ruolo Publisher), fan per username.
  // Fee, provvigione chatter e margine restano a chi tiene la contabilità (vista "admin" di lib/publisher-x).
  referente_x: {
    [CAPABILITIES.PUBLISHERX_MANAGE]: "all",
  },
  // 13/10/2026: solo Account social; chi ha solo questo ruolo vede l'app ridotta a quella pagina (lib/restricted-roles)
  social: {
    [CAPABILITIES.SOCIAL_MANAGE]: "all",
    [CAPABILITIES.GUIDE_EDIT]: "all", // 04/12/2026: la guida foto per le modelle la scrive il team, non solo l'admin
  },
  // 18/11/2026: chi segue le salary — solo il Radar salary (lib/restricted-roles riduce l'app a quella pagina).
  // Le impostazioni del radar (quali modelle del magazzino sono salary, giro manuale dei numeri) restano admin (SEED).
  salary: {
    [CAPABILITIES.SALARY_RADAR]: "all",
    [CAPABILITIES.GUIDE_EDIT]: "all",
  },
  // 15/10/2026: Social Media Manager — Radar creator (anche Format, Mercato, Le nostre creator) + Account social.
  // Le ricerche che spendono di più (giri Apify, scoperta, foto) e la cancellazione dei dati restano admin (SEED).
  smm: {
    [CAPABILITIES.SCOUTING_USE]: "all",
    [CAPABILITIES.SOCIAL_MANAGE]: "all",
    [CAPABILITIES.GUIDE_EDIT]: "all",
  },
  // 18/10/2026: People Partner (Area Partner, ex HR) — il CRM persone senza diventare admin
  // (niente comp, score, denaro). La contabilità resta a parte: la apre il titolare da /contabilita.
  people: {
    [CAPABILITIES.PEOPLE_MANAGE]: "all",
    [CAPABILITIES.REFERRAL_MANAGE]: "all", // 26/10/2026: l'HR gestisce «Porta un amico»
  },
  operator: {
    [CAPABILITIES.TRAINING_DO]: "own",
    [CAPABILITIES.SCORES_VIEW]: "own",
    [CAPABILITIES.COPILOT_PILOT]: "own",   // copilot "Il mio turno" aperto a tutta HOC (24 lug)
  },
  team_lead: {
    [CAPABILITIES.TRAINING_DO]: "own",
    [CAPABILITIES.SCORES_VIEW]: "team",
    [CAPABILITIES.REVIEW]: "team",
    [CAPABILITIES.OUTCOMES_WRITE]: "team",
    [CAPABILITIES.ANALYTICS_VIEW]: "team",
    [CAPABILITIES.CM_COCKPIT]: "own",
    [CAPABILITIES.COPILOT_PILOT]: "own",
    [CAPABILITIES.GUIDE_EDIT]: "all",
  },
  sales_manager: {
    [CAPABILITIES.TRAINING_DO]: "own",
    [CAPABILITIES.SCORES_VIEW]: "all",
    [CAPABILITIES.SCORES_OVERRIDE]: "all",
    [CAPABILITIES.REVIEW]: "all",
    [CAPABILITIES.OUTCOMES_WRITE]: "all",
    [CAPABILITIES.ANALYTICS_VIEW]: "all",
    [CAPABILITIES.CREATORS_MANAGE]: "all",
    [CAPABILITIES.SENIORITY_OVERRIDE]: "all",
    [CAPABILITIES.CM_COCKPIT]: "all",
    [CAPABILITIES.COPILOT_PILOT]: "all",
    [CAPABILITIES.GUIDE_EDIT]: "all",
  },
  qa_reviewer: {
    [CAPABILITIES.TRAINING_DO]: "own",
    [CAPABILITIES.SCORES_VIEW]: "all",
    [CAPABILITIES.SCORES_OVERRIDE]: "all",
    [CAPABILITIES.REVIEW]: "all",
    [CAPABILITIES.COPILOT_PILOT]: "all",
    [CAPABILITIES.GUIDE_EDIT]: "all",
  },
  admin: {
    [CAPABILITIES.TRAINING_DO]: "own",
    [CAPABILITIES.SCORES_VIEW]: "all",
    [CAPABILITIES.SCORES_OVERRIDE]: "all",
    [CAPABILITIES.REVIEW]: "all",
    [CAPABILITIES.OUTCOMES_WRITE]: "all",
    [CAPABILITIES.ANALYTICS_VIEW]: "all",
    [CAPABILITIES.CREATORS_MANAGE]: "all",
    [CAPABILITIES.SEED]: "all",
    [CAPABILITIES.ACCESS_MGMT]: "all",
    [CAPABILITIES.USERS_INVITE]: "all",
    [CAPABILITIES.SENIORITY_OVERRIDE]: "all",
    [CAPABILITIES.LEAGUES_SNAPSHOT]: "all",
    [CAPABILITIES.LEADERBOARD_SNAPSHOT]: "all",
    [CAPABILITIES.CM_COCKPIT]: "all",
    [CAPABILITIES.COPILOT_PILOT]: "all",
    [CAPABILITIES.SOCIAL_MANAGE]: "all",
    [CAPABILITIES.SCOUTING_USE]: "all",
    [CAPABILITIES.PEOPLE_MANAGE]: "all",
    [CAPABILITIES.REFERRAL_MANAGE]: "all",
    [CAPABILITIES.PUBLISHERX_MANAGE]: "all",
    [CAPABILITIES.SALARY_RADAR]: "all",
    [CAPABILITIES.GUIDE_EDIT]: "all",
  },
};

/* ============================================================
 * CUSTOM ROLES (V8.2) — ruoli creabili via UI, affiancano i predefiniti.
 * Storage:
 *  - `custom_roles:all` (set di id)
 *  - `custom_role:{id}` → { id, name, emoji, color, description, capabilities: {CAP: scope} }
 * Un custom role ID ha prefisso "c:" per distinguerlo dai predefiniti.
 * ============================================================ */

const SCOPE_RANK = { own: 1, team: 2, all: 3 };
export const SCOPES = ["own", "team", "all"];

export function scopeUnion(a, b) {
  if (!a) return b || null;
  if (!b) return a || null;
  return (SCOPE_RANK[a] || 0) >= (SCOPE_RANK[b] || 0) ? a : b;
}

export async function listCustomRoles() {
  const ids = (await kv.smembers("custom_roles:all")) || [];
  if (!ids.length) return [];
  const rows = await Promise.all(ids.map((id) => kv.get(`custom_role:${id}`)));
  return rows.filter(Boolean);
}

export async function getCustomRole(id) {
  if (!id) return null;
  return (await kv.get(`custom_role:${id}`)) || null;
}

export async function saveCustomRole(role) {
  forgetAuthz();
  if (!role || !role.id || !role.name) throw new Error("role id+name required");
  if (!role.id.startsWith("c:")) role.id = `c:${role.id}`;
  // sanitize capabilities
  const caps = {};
  for (const [k, v] of Object.entries(role.capabilities || {})) {
    if (!Object.values(CAPABILITIES).includes(k)) continue;
    if (!SCOPES.includes(v)) continue;
    caps[k] = v;
  }
  const clean = {
    id: role.id,
    name: role.name,
    emoji: role.emoji || "🎖️",
    color: role.color || "#64748B",
    description: role.description || "",
    capabilities: caps,
    updatedAt: Date.now(),
  };
  await kv.set(`custom_role:${clean.id}`, clean);
  await kv.sadd("custom_roles:all", clean.id);
  return clean;
}

export async function deleteCustomRole(id) {
  forgetAuthz();
  if (!id) return;
  await kv.del(`custom_role:${id}`);
  await kv.srem("custom_roles:all", id);
}

/* ============================================================
 * MULTI-ROLE per utente (V8.2): un utente può avere più ruoli
 * (predefiniti + custom). Le capability vengono fuse prendendo
 * lo scope più ampio ("all" > "team" > "own").
 * Storage:
 *  - `roles:{userId}` (set di roleId, sia predefiniti che "c:xxx")
 *  - Legacy `role:{userId}` (string) resta come fallback retrocompat.
 * ============================================================ */

export async function getUserRoles(userId) {
  if (!userId) return ["operator"];
  return memoAuthz("roles", userId, () => computeUserRoles(userId));
}
async function computeUserRoles(userId) {
  // "Vedi come…" (lib/view-as): solo per un admin vero e solo sulla sua sessione
  try {
    const va = await viewAsFor(userId);
    if (va && (await isUserIdAdminRaw(userId))) return va.roles.length ? va.roles : ["operator"];
  } catch {}
  try {
    if (await isUserIdAdmin(userId)) return ["admin"];
  } catch {}
  // Il ruolo "admin" scritto nei ruoli vale solo se passa la verifica 2FA
  // (quando richiesta): stessa regola di isUserIdAdmin.
  const gate = async (roles) => {
    if (!roles.includes("admin") || (await adminMfaOk(userId))) return roles;
    const rest = roles.filter((r) => r !== "admin");
    return rest.length ? rest : ["operator"];
  };
  const stored = await getStoredRoles(userId);
  if (stored.length) return gate(stored);
  return ["operator"];
}

/**
 * Ruoli scritti sul profilo Clerk dall'INVITO (publicMetadata.roles, o `role` legacy).
 * Chi accetta un invito si porta dietro i ruoli lì, non in KV.
 */
async function invitedRoles(userId) {
  try {
    const u = await getClerkUser(userId);
    const clerkRoles = u?.publicMetadata?.roles;
    if (Array.isArray(clerkRoles) && clerkRoles.length) return clerkRoles.map(String);
    const clerkRole = u?.publicMetadata?.role;
    if (clerkRole) return [String(clerkRole)];
  } catch {}
  return [];
}

/**
 * Ruoli SALVATI della persona, così come sono scritti (senza "Vedi come", senza
 * ridurre un admin a ["admin"], senza gate 2FA). Serve a chi li modifica:
 * getUserRoles dà i ruoli EFFETTIVI e per un admin restituisce solo ["admin"],
 * quindi in Membri i ruoli aggiunti a un admin non comparivano mai selezionati
 * e "Togli da admin" cancellava gli altri ruoli (ott 2026).
 */
export async function getStoredRoles(userId) {
  if (!userId) return [];
  const set = (await kv.smembers(`roles:${userId}`)) || [];
  if (set.length) return set.map(String);
  const legacy = await kv.get(`role:${userId}`);
  if (legacy) return [String(legacy)];
  // Ruoli dall'invito (10/10/2026): prima valevano per i permessi ma Membri non li vedeva
  // (Antonio Marucci: Sales Manager di fatto, «nessun ruolo» in tabella). Al primo passaggio
  // si copiano in KV: da lì una sola fonte, quella che Membri mostra e modifica.
  const invited = await invitedRoles(userId);
  if (invited.length) {
    try { for (const r of invited) await kv.sadd(`roles:${userId}`, r); } catch {}
  }
  return invited;
}

export async function setUserRoles(userId, roles) {
  forgetAuthz(userId);
  if (!userId) throw new Error("userId required");
  const arr = Array.isArray(roles) ? roles.filter(Boolean) : [];
  // purge old set
  const prev = (await kv.smembers(`roles:${userId}`)) || [];
  for (const p of prev) await kv.srem(`roles:${userId}`, p);
  for (const r of arr) await kv.sadd(`roles:${userId}`, r);
  // Mantieni legacy role:{} come "primo predefinito" per retrocompat endpoint vecchi
  const primaryPredef = arr.find((r) => ROLES.includes(r));
  if (primaryPredef) await kv.set(`role:${userId}`, primaryPredef);
  else await kv.del(`role:${userId}`); // altrimenti togliere tutti i ruoli faceva riemergere il vecchio
  // Il profilo Clerk si allinea SEMPRE (anche a ruoli vuoti): getStoredRoles ripesca i ruoli
  // dell'invito quando il KV è vuoto, quindi lì non deve restare un ruolo tolto.
  try {
    const cc = await clerkClient();
    // updateUserMetadata fa MERGE: updateUser sovrascriveva tutto publicMetadata
    // (perdendo contentPipeline, invited_by, …)
    await cc.users.updateUserMetadata(userId, { publicMetadata: { role: primaryPredef || null, roles: arr } });
    await forgetClerkUser(userId);
  } catch {}
  return { userId, roles: arr };
}

async function resolveRoleCapabilities(roleId) {
  if (ROLES.includes(roleId)) return ROLE_CAPABILITIES[roleId] || {};
  if (roleId && roleId.startsWith("c:")) {
    const cr = await getCustomRole(roleId);
    return cr?.capabilities || {};
  }
  return {};
}

export async function getEffectiveCapabilities(userId) {
  // copia: chi la riceve può aggiungerci pseudo-permessi (es. /api/whoami) senza sporcare la memoria
  return { ...(await memoAuthz("caps", userId, () => computeEffectiveCapabilities(userId))) };
}
async function computeEffectiveCapabilities(userId) {
  const roles = await getUserRoles(userId);
  const out = {};
  for (const r of roles) {
    const caps = await resolveRoleCapabilities(r);
    for (const [k, v] of Object.entries(caps)) {
      out[k] = scopeUnion(out[k], v);
    }
  }
  return out;
}

/**
 * Recupera il ruolo PRIMARIO di un utente (retrocompat).
 * Priorità: isAdmin legacy -> KV role:{userId} -> Clerk publicMetadata.role -> "operator".
 */
export async function getUserRole(userId) {
  if (!userId) return "operator";
  return memoAuthz("role", userId, () => computeUserRole(userId));
}
async function computeUserRole(userId) {
  try {
    if (await isUserIdAdmin(userId)) return "admin";
  } catch {}

  let role = await kv.get(`role:${userId}`);
  if (role && ROLES.includes(role)) return role;

  // Fallback Clerk
  try {
    const u = await getClerkUser(userId);
    const clerkRole = u?.publicMetadata?.role;
    if (clerkRole && ROLES.includes(clerkRole)) return clerkRole;
  } catch {}

  return "operator";
}

export async function setUserRole(userId, role) {
  if (!userId) throw new Error("userId required");
  forgetAuthz(userId);
  if (!ROLES.includes(role)) throw new Error(`Invalid role: ${role}`);
  await kv.set(`role:${userId}`, role);
  // Mirror su Clerk
  try {
    const cc = await clerkClient();
    await cc.users.updateUserMetadata(userId, { publicMetadata: { role } });
    await forgetClerkUser(userId);
  } catch (e) {
    console.warn("clerk role mirror failed:", e?.message);
  }
  return { userId, role };
}

/**
 * Team: 1 operatore = 1 team.
 */
export async function getUserTeam(userId) {
  if (!userId) return null;
  return (await kv.get(`team:${userId}`)) || null;
}

export async function setUserTeam(userId, teamId) {
  if (!userId) throw new Error("userId required");
  if (!teamId) {
    await kv.del(`team:${userId}`);
    return { userId, teamId: null };
  }
  await kv.set(`team:${userId}`, teamId);
  await kv.sadd(`team_members:${teamId}`, userId);
  return { userId, teamId };
}

export async function getTeamMembers(teamId) {
  if (!teamId) return [];
  return (await kv.smembers(`team_members:${teamId}`)) || [];
}

/**
 * Returns scope a user has for a capability: "all" | "team" | "own" | null.
 */
export async function getScope(userId, capability) {
  if (!userId) return null;
  const caps = await getEffectiveCapabilities(userId);
  return caps[capability] || null;
}

/**
 * can(userId, capability, targetUserId?) — true/false check.
 * Se targetUserId è fornito, verifica che lo scope copra quell'utente:
 *  - "all" -> sempre true
 *  - "team" -> true solo se userId e targetUserId hanno stesso team
 *  - "own" -> true solo se userId === targetUserId
 */
export async function can(userId, capability, targetUserId = null) {
  const scope = await getScope(userId, capability);
  if (!scope) return false;
  if (!targetUserId) return true; // generic access check
  if (scope === "all") return true;
  if (scope === "own") return userId === targetUserId;
  if (scope === "team") {
    const [a, b] = await Promise.all([getUserTeam(userId), getUserTeam(targetUserId)]);
    return !!a && a === b;
  }
  return false;
}

/**
 * Shorthand: user corrente.
 */
export async function meCan(capability, targetUserId = null) {
  const { userId } = await auth();
  if (!userId) return false;
  return can(userId, capability, targetUserId);
}

export async function myRole() {
  const { userId } = await auth();
  if (!userId) return null;
  return getUserRole(userId);
}

/**
 * Helper per route handlers: verifica auth + capability.
 * Ritorna { ok: true, userId, role, scope } oppure { ok: false, status, message }.
 */
export async function authorize(capability) {
  const { userId } = await auth();
  if (!userId) return { ok: false, status: 401, message: "unauthenticated" };
  const scope = await getScope(userId, capability);
  if (!scope) {
    return { ok: false, status: 403, message: "Non hai il permesso per questa azione" };
  }
  const role = await getUserRole(userId);
  return { ok: true, userId, role, scope };
}

/**
 * Come authorize(), ma richiede scope "all": per endpoint che restituiscono
 * dati denaro di TUTTA l'org (leaderboard venduto, drill-down revenue).
 * Un ruolo con scope own/team NON passa: quando serviranno viste
 * team-filtered si implementa il filtro nell'endpoint, non si allarga lo
 * scope qui. (Gating pass lug 2026, pre-onboarding CM pilota.)
 */
/**
 * Solo admin veri (env / Clerk role=admin / admins:set), a prescindere dalle
 * capability. Per le azioni che creano poteri: nominare admin, assegnare
 * ruoli, creare ruoli custom. Prima bastava ACCESS_MGMT, che un ruolo custom
 * può concedere → chi lo riceveva poteva darsi admin da solo (audit set 2026).
 */
export async function authorizeAdmin() {
  const { userId } = await auth();
  if (!userId) return { ok: false, status: 401, message: "unauthenticated" };
  if (!(await isUserIdAdmin(userId).catch(() => false))) {
    return { ok: false, status: 403, message: "Serve un admin" };
  }
  return { ok: true, userId, role: "admin", scope: "all" };
}

/** Registro dei cambi di accesso (chi ha dato cosa a chi). Cap 1000. */
export async function auditAccess(actorId, action, detail = {}) {
  try {
    await kv.lpush("audit:access", JSON.stringify({ at: Date.now(), actor: actorId, action, ...detail }));
    await kv.ltrim("audit:access", 0, 999);
  } catch {}
}

export async function authorizeAll(capability) {
  const az = await authorize(capability);
  if (!az.ok) return az;
  if (az.scope !== "all") {
    return { ok: false, status: 403, message: "Non hai il permesso per questa azione" };
  }
  return az;
}
