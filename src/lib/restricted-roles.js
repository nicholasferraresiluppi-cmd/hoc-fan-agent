// Ruoli ristretti (13/10/2026): chi ha SOLO ruoli di questo elenco vede l'app ridotta alle loro
// pagine — atterra sulla prima, il menu non c'è, ogni altra pagina lo riporta lì. Primo caso: "social"
// (chi gestisce gli account social vede soltanto Account social). Un admin, o chi ha anche un altro
// ruolo, non è mai ristretto. Logica pura: la usano /api/whoami, /start, AppShell e i test.
//
// È una regola di INTERFACCIA: i dati restano difesi dalle API (il ruolo "social" ha un solo
// permesso, social.manage); qui si evita che la persona finisca su pagine che non la riguardano.

export const RESTRICTED_ROLES = {
  // 22/10/2026: + Warm-up, che diventa la pagina d'arrivo (è il lavoro di ogni giorno di chi ha questo ruolo)
  social: { home: "/admin/warmup", paths: ["/admin/warmup", "/admin/editoriale", "/admin/supervisor", "/admin/richieste", "/admin/guida-foto"], label: "Social" },
  // 18/10/2026: People Partner — CRM persone e contratti; Contabilità solo se il titolare gliel'ha aperta
  // `needs`: pagina mostrata solo con quel permesso (la Contabilità la apre il titolare a mano)
  people: { home: "/admin/hr", paths: ["/admin/hr", "/admin/hr/contratti", "/admin/referral", "/admin/publisher-x", "/contabilita"], label: "Persone", needs: { "/contabilita": "accounting.private" } },
  // 26/10/2026: chi ha portato un collega e non lavora in HOC Pro vede solo i suoi guadagni
  referente: { home: "/me/porta-un-amico", paths: ["/me/porta-un-amico"], label: "Porta un amico" },
  // 27/10/2026: il publisher su X vede solo i suoi fan e le sue buste
  publisher: { home: "/me/publisher", paths: ["/me/publisher"], label: "I miei fan" },
  // 11/11/2026: chi segue i publisher su X
  referente_x: { home: "/admin/publisher-x", paths: ["/admin/publisher-x"], label: "Publisher X" },
  // 18/11/2026: chi segue le salary vede solo il Radar salary
  // 04/12/2026: + Guida foto AI, la pagina con le foto d'esempio che si manda alla modella (testi scritti dal team)
  salary: { home: "/admin/salary-radar", paths: ["/admin/salary-radar", "/admin/guida-foto"], label: "Radar salary" },
  smm: { home: "/admin/scouting", paths: ["/admin/scouting", "/admin/schede-numeri", "/admin/studio-social", "/admin/editing", "/admin/richieste", "/admin/supervisor", "/admin/warmup", "/admin/editoriale", "/admin/guida-foto"], label: "Radar creator" },
};

// Nome di ogni pagina nel menu di chi è ristretto (9/11/2026: il menu laterale vale anche per loro).
// Le pagine che sono solo un rimando (/admin/editoriale → Social › Contenuti) non hanno una voce.
export const RESTRICTED_LABELS = {
  "/admin/warmup": "Social", "/admin/scouting": "Radar creator", "/admin/schede-numeri": "Schede numeri", "/admin/studio-social": "Regia social", "/admin/editing": "Editing", "/admin/richieste": "Richieste alla modella",
  "/admin/supervisor": "Account social", "/admin/hr": "Persone", "/admin/hr/contratti": "Contratti", "/admin/referral": "Porta un amico",
  "/admin/publisher-x": "Publisher X", "/contabilita": "Contabilità", "/me/porta-un-amico": "Porta un amico", "/me/publisher": "I miei fan",
  "/admin/salary-radar": "Radar salary", "/admin/guida-foto": "Guida foto AI",
};
const MENU_SKIP = new Set(["/admin/editoriale"]);

/** Voci del menu di chi è ristretto: le sue pagine, coi loro nomi. */
export function restrictedMenu(restriction) {
  if (!restriction) return [];
  return restriction.paths.filter((p) => !MENU_SKIP.has(p)).map((href) => ({ href, label: RESTRICTED_LABELS[href] || href }));
}

/** { home, paths, label } se la persona è ristretta, altrimenti null. */
export function restrictionFor({ admin, roles, capabilities = null } = {}) {
  if (admin) return null;
  const rs = (roles || []).filter(Boolean);
  if (!rs.length || !rs.every((r) => RESTRICTED_ROLES[r])) return null;
  const first = RESTRICTED_ROLES[rs[0]];
  const ok = (r, p) => { const need = RESTRICTED_ROLES[r].needs?.[p]; return !need || Boolean(capabilities?.[need]); };
  return { home: first.home, label: first.label, paths: [...new Set(rs.flatMap((r) => RESTRICTED_ROLES[r].paths.filter((p) => ok(r, p))))] };
}

/** La pagina è tra quelle permesse? (senza restrizione: sempre) */
export function pathAllowed(restriction, pathname) {
  if (!restriction) return true;
  const p = String(pathname || "").replace(/\/$/, "") || "/";
  return restriction.paths.some((x) => p === x || p.startsWith(x + "/"));
}
