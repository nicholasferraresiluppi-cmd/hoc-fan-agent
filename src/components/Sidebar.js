"use client";

/**
 * HOC Fan Agent — Sidebar globale CP-style.
 *
 * Sidebar fissa a sinistra (248px), dark, raggruppata per sezioni.
 * Replica il pattern visivo di CreatorsPro (logo top → org → nav grouped).
 *
 * FEATURES UX:
 *   - (fino al 29/10/2026) toggle "Essential / Advanced": tolto, resta solo «La mia vista». Essential mostrava solo le voci
 *     core in ESSENTIAL_HREFS (primo accesso / demo / consulenti), Advanced
 *     mostra tutto.
 *   - Gruppi collapsible: Performance + Training aperti di default, gli altri
 *     4 collassati. Click sul GroupLabel per toggle.
 *   - Tutti gli stati persistiti in localStorage.
 *
 * Tutti gli URL identici a prima.
 */
import { collapseItems } from "@/lib/page-groups";
import { usePathname } from "next/navigation";
import { useShownPath } from "@/lib/nav-pending";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { prefetchNav } from "@/lib/nav-prefetch";
import useSWR from "swr";
import { canSee, isPrivateHref } from "@/lib/nav-access";
import { useTheme } from "@/lib/theme-client";
import { UserButton, SignedIn } from "@clerk/nextjs";
import { Headphones,
  Landmark, ArrowLeftRight, Send, Trophy, BarChart3, DollarSign, Users, Flame, Swords, Crown, HeartHandshake,
  GraduationCap, BookOpen, BookMarked, ClipboardCheck, Target, Brain, Award,
  LayoutDashboard, UserCog, Sparkles, Radar, Network, Bot, ClipboardList,
  UserCircle2, Contact, Medal, Key, Lock, Wrench, Gauge, MessageSquareWarning,
  RefreshCw, Ban, Languages, Tags, Upload, Sliders, Sprout, ShieldCheck,
  Building2, ChevronDown, ChevronRight, Compass, Layers,
  Wallet, Scale, CalendarDays, FlaskConical, Activity, Search, Link2, Ruler, MessagesSquare,
  History, Signpost, ListChecks, Bell, ListTree, Inbox, Film, Clapperboard, Scissors, Camera, TrendingUp, UserSearch, UserCheck, Rocket, HandCoins, Footprints, MessageCircle, Sun, Moon, Snowflake,
Megaphone, Share2, Shield, BookUser, Sunrise, UserPlus,
  LineChart,
  FileSignature, Repeat, Gift, MailOpen, Clock, Route, Images } from "lucide-react";
import { CP, FONTS } from "@/lib/brand";
import BrandLockup from "@/components/BrandLockup";
import WorkspaceSwitch from "@/components/WorkspaceSwitch";
import { workspaceSections } from "@/lib/workspaces";
import { restrictedMenu } from "@/lib/restricted-roles";
import { HIDDEN_PAGES } from "@/lib/hidden-pages";



const NAV_GROUPS_RAW = [
  {
    label: "Il mio quadro",
    defaultOpen: true,
    items: [
      { href: "/profilo",     label: "Il mio profilo",  icon: UserCircle2 },
      { href: "/me/score",    label: "I miei score",    icon: Gauge },
      { href: "/me/compenso", label: "Il mio compenso", icon: Wallet },
      { href: "/me/percorso", label: "Il mio percorso", icon: Compass },
      { href: "/me/qualita", label: "La mia qualità", icon: ClipboardCheck },
      { href: "/me/coaching", label: "Il mio coaching", icon: GraduationCap },
      { href: "/me/allenatore", label: "Il mio allenatore", icon: Sparkles },
      { href: "/me/contestazioni", label: "Le mie contestazioni", icon: MessageSquareWarning },
      { href: "/me/turno", label: "Il mio turno", icon: Radar },
      { href: "/me/porta-un-amico", label: "Porta un amico", icon: Gift },
    ],
  },
  {
    label: "Performance",
    defaultOpen: true,
    items: [
      { href: "/leaderboard/sales-cp",           label: "Classifica vendite", icon: DollarSign },
      { href: "/leaderboard/creators",           label: "Creator",      icon: Users },
      { href: "/admin/bilancio",                 label: "Bilancio del mese", icon: Trophy },
      { href: "/admin/le-mie-creator",           label: "Revenue e chat", icon: LineChart },
      { href: "/admin/creator-split",            label: "Creator dello split", icon: Users },
      { href: "/admin/onboarding-creator",       label: "Onboarding creator", icon: Rocket },
      { href: "/admin/analisi-vendite",          label: "Analisi vendite", icon: BarChart3 },
      { href: "/admin/andamento-orario",         label: "Andamento per ora", icon: Clock },
      { href: "/admin/benvenuto",                label: "Benvenuto a pagamento", icon: MailOpen },
      { href: "/admin/looker",                   label: "Report Looker", icon: LayoutDashboard },
      { href: "/admin/fan-da-recuperare",        label: "Fan da recuperare", icon: HeartHandshake },
      { href: "/admin/chat-monitor",             label: "Chat Monitor", icon: MessagesSquare },
      { href: "/leaderboard/creators/heatmap",   label: "Mappa operatore×creator",     icon: Flame },
      { href: "/admin/conversation-intelligence", label: "Presidio chat", icon: Activity },
      { href: "/admin/shift-quality",            label: "Qualità turni", icon: MessagesSquare },
      { href: "/admin/sales-coaching",           label: "Coaching vendite", icon: HandCoins },
      { href: "/admin/scaletta",                 label: "La scaletta", icon: Footprints },
      { href: "/admin/s4s",                      label: "Calendario S4S", icon: ArrowLeftRight },
      { href: "/admin/rete-amici",               label: "Rete amici", icon: Share2 },
      { href: "/admin/telegram",                 label: "Canali Telegram", icon: Send },
      { href: "/admin/sales-ai",                 label: "Sales manager AI", icon: Bot },
      { href: "/admin/manuale-vendite",          label: "Manuale vendite", icon: BookMarked },
      { href: "/admin/prova-fedelta",            label: "Prova fedeltà", icon: FlaskConical },
    ],
  },
  {
    label: "Comp & Ben",
    defaultOpen: true,
    items: [
      { href: "/admin/pnl-live",                 label: "P&L Live",              icon: Wallet },
      { href: "/admin/retention",                label: "Retention fan",         icon: Repeat },
      { href: "/admin/percorso-iscritti",        label: "Percorso nuovi iscritti", icon: Footprints },
      { href: "/admin/profiles-compare",         label: "Scaglioni a confronto", icon: Scale },
      { href: "/admin/comp-calendar",            label: "Calendario compensi",   icon: CalendarDays },
      { href: "/admin/threshold-study",          label: "Studio soglie",         icon: Ruler },
      { href: "/admin/comp-review",              label: "Anomalie compensi",           icon: Activity },
      { href: "/admin/comp-exam",                label: "Esame creator",         icon: Search },
      { href: "/admin/payout-tree",              label: "Albero payout",         icon: ListTree },
      { href: "/admin/payment-profiles",         label: "Profili di pagamento",      icon: Layers },
      { href: "/admin/shift-research",           label: "Ricerca turni",        icon: FlaskConical },
    ],
  },
  {
    label: "Training",
    defaultOpen: true,
    items: [
      { href: "/welcome/score-friendly",         label: "Guida allo score", icon: GraduationCap },
      { href: "/",                               label: "Academy",      icon: GraduationCap, match: (p) => p === "/" },
      { href: "/academy/multi",                  label: "Chat in parallelo",   icon: Layers },
      { href: "/academy/tapes",                  label: "Game tape",    icon: Film },
      { href: "/academy/vendere",                label: "Vendere in chat", icon: MessageCircle },
      { href: "/playbook",                       label: "Playbook",     icon: BookOpen },
      { href: "/academy/lezioni",                label: "Lezioni",      icon: BookMarked },
      { href: "/leaderboard",                    label: "Classifica allenamento", icon: Trophy },
      { href: "/leaderboard/leghe",              label: "Leghe",        icon: Swords },
      { href: "/leaderboard/storico",            label: "Hall of Fame", icon: Crown },
      { href: "/admin/review",                   label: "Revisione voti AI",       icon: ClipboardCheck },
      { href: "/admin/outcomes",                 label: "Risultati reali",     icon: Target },
      { href: "/admin/sessions",                 label: "Sessioni simulatore",     icon: Brain },
      { href: "/admin/qa-reviews",               label: "QA conversazioni", icon: ClipboardCheck },
      { href: "/admin/academy-tapes",            label: "Curatela tape", icon: Clapperboard },
      { href: "/admin/academy-signals",          label: "Cosa fa vendere",       icon: TrendingUp },
      { href: "/admin/creator-difficulty",       label: "Difficoltà creator", icon: Snowflake },
      { href: "/admin/operator-signals",         label: "Profilo operatore", icon: UserSearch },
      { href: "/admin/transfer",                 label: "Transfer",     icon: Activity },
      { href: "/admin/activation",               label: "Attivazione",   icon: Rocket },
      { href: "/admin/infloww-ingest",           label: "Carica export Infloww",  icon: Upload },
      { href: "/profilo/certificazioni",         label: "Certificazioni",   icon: Award },
    ],
  },
  {
    label: "Insights",
    defaultOpen: false,
    items: [
      { href: "/admin/utilizzo",                 label: "Utilizzo app",    icon: Activity },
      { href: "/admin/dashboard",                label: "Allenamento operatori",       icon: LayoutDashboard },
      { href: "/admin/fan-archetypes",           label: "Tipi di fan",  icon: Sparkles },
      { href: "/admin/creators",                 label: "Voce delle creator", icon: UserCog },
      { href: "/admin/loop",                     label: "Loop azione→esito", icon: RefreshCw },
      { href: "/admin/citta",                    label: "La città",        icon: Building2 },
      { href: "/admin/sede",                     label: "La Sede",         icon: Building2 },
      { href: "/admin/qualita",                  label: "Controllo qualità", icon: ShieldCheck },
      { href: "/admin/roadmap",                  label: "Roadmap",         icon: Signpost },
    ],
  },
  {
    // Marketing (26/09/2026): moduli di luglio-agosto rimasti non pubblicati
    label: "Marketing",
    items: [
      { href: "/admin/scouting",                 label: "Radar creator", icon: Radar },
      { href: "/admin/schede-numeri",            label: "Schede numeri", icon: ClipboardList },
      { href: "/admin/salary-radar",             label: "Radar salary",  icon: Network },
      { href: "/admin/salary-modelle",           label: "Modelle salary", icon: Route },
      { href: "/admin/guida-foto",               label: "Guida foto AI",  icon: Images },
      { href: "/admin/ads",                      label: "Studio bio-funnel", icon: Megaphone },
      { href: "/admin/creator-ai",               label: "Creator AI",      icon: Bot },
      { href: "/admin/richieste",                label: "Richieste alla modella", icon: Camera },
      { href: "/admin/editing",                  label: "Editing",         icon: Scissors },
      { href: "/admin/studio-social",            label: "Regia social",    icon: Clapperboard },
      { href: "/admin/supervisor",               label: "Account social",  icon: Share2 },
      { href: "/admin/publisher-x",              label: "Publisher X",     icon: UserPlus },
      { href: "/admin/warmup",                   label: "Clipping",       icon: Sunrise },
      { href: "/admin/piani",                    label: "Piani",          icon: ListChecks },
      { href: "/admin/social-proxies",           label: "Proxy account social", icon: Shield },
    ],
  },
  {
    label: "People",
    defaultOpen: false,
    items: [
      { href: "/carriera",                       label: "Carriera",     icon: TrendingUp },
      { href: "/cm-cockpit",                     label: "Cockpit CM",   icon: Gauge },
      { href: "/admin/hr",                       label: "Persone",      icon: BookUser },
      { href: "/admin/presenze-discord",         label: "Presenze Discord", icon: Headphones },
      { href: "/contabilita",                    label: "Contabilità",  icon: Landmark },
      { href: "/contabilita/quadro",             label: "Conti dell'impresa", icon: Landmark },
      { href: "/admin/hr/contratti",             label: "Contratti",    icon: FileSignature },
      { href: "/admin/hr/sync",                  label: "Sincronizzazione ClickUp", icon: RefreshCw },
      { href: "/admin/referral",                 label: "Porta un amico", icon: Gift },
      { href: "/admin/candidate-assessments",    label: "Assessment candidati", icon: UserCheck },
      { href: "/admin/priority-queue",           label: "Fan da seguire ora", icon: Inbox },
      { href: "/admin/settimana",                 label: "Da seguire", icon: Target },
      { href: "/admin/coaching-center",          label: "Da far crescere", icon: GraduationCap },
      { href: "/admin/coaching-sessions",        label: "Sessioni coaching", icon: GraduationCap },
      { href: "/admin/disputes",                 label: "Contestazioni", icon: MessageSquareWarning },
      { href: "/admin/team",                     label: "Team",         icon: UserCircle2 },
      { href: "/admin/employee-profiles",        label: "Profili operatori",      icon: Contact },
      { href: "/admin/seniority",                label: "Seniority",    icon: Medal },
      { href: "/admin/ruoli",                    label: "Membri",       icon: Lock },
      { href: "/admin/ruoli-custom",             label: "Ruoli custom", icon: Wrench },
    ],
  },
  {
    label: "Data & Integrations",
    defaultOpen: false,
    items: [
      { href: "/admin/creatorspro-sync",         label: "Sync CP",         icon: RefreshCw },
      { href: "/admin/wage-audit",               label: "Sync & Audit CP", icon: ShieldCheck },
      { href: "/admin/creatorspro-sync-history", label: "Storico sync CP", icon: History },
      { href: "/admin/infloww-agency",           label: "Incassi Infloww",  icon: Gauge },
      { href: "/admin/infloww-revenue",          label: "Revenue live",    icon: BarChart3 },
      { href: "/admin/infloww-reconcile",        label: "Controllo dati CP", icon: Link2 },
      { href: "/admin/debug-mapping",            label: "Operatori senza dati CP",   icon: Link2 },
      { href: "/admin/user-mapping",             label: "Collega utenti",  icon: Link2 },
      { href: "/admin/reports",                  label: "Looker Studio (originale)", icon: BarChart3 },
      { href: "/admin/leaderboard-exclusions",   label: "Esclusioni",      icon: Ban },
      { href: "/admin/group-languages",          label: "Lingua dei gruppi",    icon: Languages },
      { href: "/admin/group-categories",         label: "Categorie dei gruppi", icon: Tags },
      { href: "/admin/leaderboard-import",       label: "Import Infloww",   icon: Upload },
      { href: "/admin/leaderboard-settings",     label: "Impostazioni mestiere", icon: Sliders },
      { href: "/admin/score-config-history",     label: "Storico formula", icon: History },
      { href: "/admin/score-config-drafts",      label: "Bozze formula",   icon: FlaskConical },
      { href: "/admin/seed",                     label: "Dati demo",            icon: Sprout },
    ],
  },
];
// pagine dello stesso compito unite come schede (lib/page-groups): una sola voce per gruppo
export const NAV_GROUPS = NAV_GROUPS_RAW.map((g) => ({ ...g, items: collapseItems(g.items, "label") }));

export const SIDEBAR_WIDTH = 248;

// icona di ogni pagina (anche quelle nascoste dal raggruppamento a schede), per il menu per mansione
const ICON_BY_HREF = new Map([
  ...NAV_GROUPS_RAW.flatMap((g) => g.items.map((i) => [i.href, i.icon])),
  ["/admin", LayoutDashboard], ["/admin/alerts", Bell], ["/admin/action-center", Target],
]);
export const iconFor = (href) => ICON_BY_HREF.get(href) || Compass;

// Pagine nascoste (lib/hidden-pages, 28/11/2026): fuori dal menu di tutti, l'admin le ritrova qui in fondo.
// I gruppi a schede (Allenarsi, Laboratorio Academy, Da seguire…) restano una voce sola.
const HIDDEN_NAV = collapseItems(HIDDEN_PAGES.map((p) => ({ href: p.href, label: p.label, icon: iconFor(p.href) })), "label");

/** Voci di menu piatte { href, label, group } — per l'analytics d'uso. */
export const NAV_ITEMS = NAV_GROUPS.flatMap((g) => g.items.map((i) => ({ href: i.href, label: i.label, group: g.label })));

function NavItem({ href, label, icon: Icon, isActive, badge, badgeTone }) {
  const router = useRouter();
  const warm = () => { if (!isActive) prefetchNav(router, href); };
  return (
    <Link
      href={href}
      onPointerEnter={warm}
      onFocus={warm}
      onTouchStart={warm}
      aria-current={isActive ? "page" : undefined}
      data-on={isActive ? "1" : undefined}
      style={{
        display: "flex",
        alignItems: "center",
        gap: 11,
        padding: "8px 12px",
        margin: "1px 8px",
        borderRadius: 8,
        textDecoration: "none",
        // voce attiva (16/10): "sei qui" a colpo d'occhio — fondo accento, bordo, barretta; hover resta neutro
        color: isActive ? CP.accentSoftText : CP.textSecondary,
        background: isActive ? CP.accentSoft : "transparent",
        boxShadow: isActive ? `inset 0 0 0 1px ${CP.accentDim}` : "none",
        fontSize: 13,
        fontWeight: isActive ? 500 : 400,
        fontFamily: FONTS.body,
        transition: "background 0.12s, color 0.12s",
        position: "relative",
      }}
      onMouseEnter={(e) => {
        if (!isActive) {
          e.currentTarget.style.background = CP.surface;
          e.currentTarget.style.color = CP.textPrimary;
        }
      }}
      onMouseLeave={(e) => {
        if (!isActive) {
          e.currentTarget.style.background = "transparent";
          e.currentTarget.style.color = CP.textSecondary;
        }
      }}
    >
      {isActive && (
        <span style={{
          position: "absolute", left: -8, top: "18%", bottom: "18%",
          width: 3, background: CP.accent, borderRadius: "0 3px 3px 0",
        }} />
      )}
      <Icon size={16} strokeWidth={isActive ? 2.2 : 1.8} color={isActive ? CP.accent : "currentColor"} />
      <span style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{label}</span>
      {badge > 0 && (
        <span style={{
          marginLeft: "auto", minWidth: 18, height: 18, padding: "0 5px",
          // rosso = alert critici; "todo" (cose da fare, es. S4S) = accento, non allarme
          borderRadius: 9, background: badgeTone === "todo" ? CP.accent : CP.accentRed, color: badgeTone === "todo" ? CP.accentInk : "#2b0f0f",
          fontFamily: FONTS.mono, fontSize: 10.5, fontWeight: 700,
          display: "inline-flex", alignItems: "center", justifyContent: "center",
        }}>{badge}</span>
      )}
    </Link>
  );
}

function GroupHeader({ label, isOpen, onToggle, visibleCount, hasActive }) {
  return (
    <button
      onClick={onToggle}
      className="hoc-grp"
      style={{
        display: "flex", alignItems: "center", justifyContent: "space-between",
        width: "calc(100% - 16px)",
        margin: "10px 8px 4px 8px",
        padding: "6px 12px",
        background: "transparent",
        border: "none",
        color: hasActive ? CP.textPrimary : CP.textMuted,
        fontFamily: FONTS.mono,
        fontSize: 10,
        fontWeight: 700,
        
        letterSpacing: "0.14em",
        cursor: "pointer",
        borderRadius: 6,
      }}
      onMouseEnter={(e) => e.currentTarget.style.color = CP.textSecondary}
      onMouseLeave={(e) => e.currentTarget.style.color = hasActive ? CP.textPrimary : CP.textMuted}
    >
      <span style={{ display: "flex", alignItems: "center", gap: 6 }}>
        {isOpen ? <ChevronDown size={11} strokeWidth={2.4} /> : <ChevronRight size={11} strokeWidth={2.4} />}
        {label}
      </span>
      {!isOpen && hasActive ? (
        // gruppo chiuso ma sei dentro una sua pagina: un punto accento dice dove sei
        <span title="Sei qui" style={{ width: 6, height: 6, borderRadius: 3, background: CP.accent }} />
      ) : !isOpen && visibleCount > 0 && (
        <span style={{ fontSize: 9, opacity: 0.7 }}>{visibleCount}</span>
      )}
    </button>
  );
}


// Fetcher silenzioso: la sidebar è renderizzata per TUTTI gli utenti loggati,
// ma /api/admin/ops-alerts risponde 403 sotto SCORES_VIEW "all" — in quel caso
// niente badge, nessun errore.
const silentFetcher = async (url) => {
  try {
    const r = await fetch(url);
    if (!r.ok) return null;
    return await r.json();
  } catch {
    return null;
  }
};

export default function Sidebar() {
  const pathname = useShownPath(usePathname() || ""); // voce accesa al tocco

  // Menu per ruolo: si nascondono le voci che per questi permessi risponderebbero
  // "non hai il permesso" (lib/nav-access). Finché i permessi non arrivano si
  // mostra tutto, come prima (niente menu che "salta" vuoto).
  const { data: me } = useSWR("/api/whoami", silentFetcher, { revalidateOnFocus: false });

  // Badge alert operativi: SOLO i critici aperti (un segnale sempre acceso è spento).
  // Si chiede solo a chi gli alert li vede: prima partiva un 403 a ogni pagina per tutti gli
  // altri (trovato dal giro per persona, 10/10/2026).
  const { data: opsAlertsData } = useSWR(me?.authenticated && canSee("/admin/alerts", me.capabilities, me.admin) ? "/api/admin/ops-alerts" : null, silentFetcher, {
    revalidateOnFocus: false,
    refreshInterval: 5 * 60 * 1000,
  });
  const criticalCount = (opsAlertsData?.alerts || []).filter(
    (a) => a.severity === "critical" && a.status !== "resolved"
  ).length;

  // S4S (14/10/2026): richieste da accettare + S4S di oggi da programmare, per chi vede il calendario
  const { data: s4sInbox } = useSWR(me?.authenticated && canSee("/admin/s4s", me.capabilities, me.admin) ? "/api/admin/s4s/inbox" : null, silentFetcher, {
    revalidateOnFocus: false,
    refreshInterval: 5 * 60 * 1000,
  });
  const s4sCount = s4sInbox?.count || 0;
  // Porta un amico (27/10/2026): premi sbloccati da pagare + mesi senza cambio, per chi gestisce il programma
  const { data: refInbox } = useSWR(me?.authenticated && canSee("/admin/referral", me.capabilities, me.admin) ? "/api/admin/referral/inbox" : null, silentFetcher, {
    revalidateOnFocus: false,
    refreshInterval: 10 * 60 * 1000,
  });
  const refCount = refInbox?.count || 0;
  const badgeOf = (href, flag) => (href === "/admin/s4s" ? s4sCount : href === "/admin/referral" ? refCount : flag ? criticalCount : 0);
  const toneOf = (href) => (href === "/admin/s4s" || href === "/admin/referral" ? "todo" : undefined);

  const allowed = (href) => (!me?.authenticated && !isPrivateHref(href)) || canSee(href, me?.capabilities, me?.admin);
  // Ruolo ristretto (9/11/2026, Nicholas: «per ogni ruolo dovrebbero avere la tendina a lato»): lo stesso
  // menu di tutti, con dentro solo le sue pagine. Prima era un guscio a parte con le schede in alto.
  const restr = me?.restricted || null;
  const restrItems = restrictedMenu(restr);
  // voce accesa = la pagina più specifica che contiene l'indirizzo (/admin/hr/contratti non accende anche «Persone»)
  const restrOn = restrItems.filter((i) => pathname === i.href || pathname.startsWith(i.href + "/")).reduce((a, b) => (!a || b.href.length > a.href.length ? b : a), null)?.href;
  const [theme, setTheme] = useTheme();

  // Map { label: isOpen } per i gruppi collassabili
  const [openGroups, setOpenGroups] = useState(() => {
    const init = {};
    for (const g of NAV_GROUPS) init[g.label] = g.defaultOpen;
    return init;
  });

  // Hydrate da localStorage (post-mount, evita hydration mismatch)
  useEffect(() => {
    try {
      const og = localStorage.getItem("hoc:sidebar:openGroups");
      if (og) {
        const parsed = JSON.parse(og);
        if (parsed && typeof parsed === "object") setOpenGroups((prev) => ({ ...prev, ...parsed }));
      }
    } catch {}
  }, []);

  // Persist on change
  useEffect(() => {
    try { localStorage.setItem("hoc:sidebar:openGroups", JSON.stringify(openGroups)); } catch {}
  }, [openGroups]);

  const isItemActive = (item) => {
    if (item.match) return item.match(pathname);
    if (item.href === "/") return pathname === "/";
    return pathname === item.href || pathname.startsWith(item.href + "/");
  };

  // la voce accesa resta sempre in vista nel menu che scorre
  useEffect(() => {
    try { document.querySelector('.hoc-side nav a[data-on="1"]')?.scrollIntoView({ block: "nearest" }); } catch {}
  }, [pathname, openGroups]);

  // Mansione (03/10/2026, lib/workspaces): Board / Sales Manager / HR hanno un menu corto col loro lavoro;
  // "Tutti gli strumenti" (o nessuna mansione) = il menu di sempre. Solo ordine: i permessi non cambiano.
  const ws = me?.workspace?.id;
  const wsSections = ws && ws !== "all" ? workspaceSections(ws, allowed) : null;
  const wsHrefs = new Set((wsSections || []).flatMap((x) => x.items.map((i) => i.href)));
  const inWs = pathname === "/admin" || (wsSections || []).some((x) => x.items.some((i) => (i.exact ? pathname === i.href : pathname === i.href || pathname.startsWith(i.href + "/"))));
  const [allTools, setAllTools] = useState(false);
  useEffect(() => { try { setAllTools(localStorage.getItem("hoc:sidebar:allTools") === "1"); } catch {} }, []);
  const toggleAllTools = () => setAllTools((t) => { try { localStorage.setItem("hoc:sidebar:allTools", t ? "0" : "1"); } catch {} return !t; });
  // pagina corrente fuori dalla mansione → l'elenco completo si apre da solo, così si vede dove si è
  const showAll = !wsSections || allTools || !inWs;
  const toggleGroup = (label) => setOpenGroups((prev) => ({ ...prev, [label]: !prev[label] }));

  return (
    <aside className="hoc-side"
      style={{
        position: "fixed",
        top: 0, left: 0, bottom: 0,
        width: SIDEBAR_WIDTH,
        background: CP.bgSunken,
        borderRight: `1px solid ${CP.border}`,
        display: "flex",
        flexDirection: "column",
        zIndex: 50,
        overflow: "hidden",
      }}
    >
      {/* Top: brand */}
      <div style={{ padding: "18px 20px 14px 20px", borderBottom: `1px solid ${CP.border}` }}>
        <Link href={restr ? restr.home : "/welcome"} style={{ textDecoration: "none", display: "block" }}>
          <BrandLockup size="sm" />
        </Link>
      </div>

      {/* Organization picker */}
      <div style={{ padding: "12px 16px 0 16px" }}>
        <div style={{
          display: "flex", alignItems: "center", gap: 10,
          padding: "8px 10px",
          background: CP.surface,
          border: `1px solid ${CP.border}`,
          borderRadius: 8,
        }}>
          <div style={{
            width: 28, height: 28, borderRadius: 6,
            background: CP.accent,
            color: CP.accentInk,
            display: "flex", alignItems: "center", justifyContent: "center",
            fontFamily: FONTS.body, fontWeight: 500, fontSize: 13,
          }}>H</div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 10, color: CP.textMuted, letterSpacing: "0.02em", fontFamily: FONTS.body, fontWeight: 500 }}>Organizzazione</div>
            <div style={{ fontSize: 13, color: CP.textPrimary, fontWeight: 500, marginTop: 1, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>House of Creators</div>
          </div>
          <Building2 size={14} color={CP.textMuted} />
        </div>
      </div>

      {/* Mansione: "La mia vista" (solo chi ne ha una; gli operatori restano sul menu personale) */}
      {!restr && <WorkspaceSwitch me={me} style={{ margin: "10px 16px 0 16px" }} />}

      {/* 30/10/2026: un solo controllo del menu, «La mia vista» (tolto Essential/Advanced: due comandi per la stessa cosa) */}

      {/* Welcome link (always visible, both modes) — con una mansione resta solo la Guida */}
      {wsSections || restr ? (
        null
      ) : (
      <div style={{ padding: "10px 0 4px 0", borderBottom: `1px solid ${CP.border}` }}>
        {allowed("/admin") && <NavItem href="/admin" label="Hub" icon={LayoutDashboard} isActive={pathname === "/admin"} />}
        {allowed("/admin/alerts") && <NavItem href="/admin/alerts" label="Alert operativi" icon={Bell} isActive={pathname.startsWith("/admin/alerts")} badge={criticalCount} />}
        {!allowed("/admin") && <NavItem href="/guida" label="Guida strumenti" icon={Signpost} isActive={pathname === "/guida"} />}
      </div>
      )}

      {/* Nav groups */}
      {restr ? (
        <nav data-restricted-tabs="" style={{ flex: 1, overflowY: "auto", padding: "10px 0 16px 0", scrollbarWidth: "thin" }}>
          <div style={{ margin: "6px 8px 4px 8px", padding: "0 12px", color: CP.textMuted, fontFamily: FONTS.mono, fontSize: 10, fontWeight: 700, letterSpacing: "0.14em" }}>{String(restr.label || "Il tuo lavoro").toUpperCase()}</div>
          {restrItems.map((item) => (
            <NavItem key={item.href} href={item.href} label={item.label} icon={iconFor(item.href)} isActive={restrOn === item.href}
              badge={badgeOf(item.href)} badgeTone={toneOf(item.href)} />
          ))}
        </nav>
      ) : (
      <nav style={{ flex: 1, overflowY: "auto", padding: "4px 0 16px 0", scrollbarWidth: "thin" }}>
        {wsSections && wsSections.map((sec, si) => (
          <div key={`ws-${si}`}>
            {sec.title && (
              <div style={{ margin: "12px 8px 4px 8px", padding: "0 12px", color: CP.textMuted, fontFamily: FONTS.mono, fontSize: 10, fontWeight: 700, letterSpacing: "0.14em" }}>{sec.title}</div>
            )}
            {sec.items.map((item) => (
              <NavItem key={item.href} href={item.href} label={item.label} icon={iconFor(item.href)}
                isActive={item.exact ? pathname === item.href : pathname === item.href || pathname.startsWith(item.href + "/")}
                badge={badgeOf(item.href, item.badge)} badgeTone={toneOf(item.href)} />
            ))}
          </div>
        ))}
        {wsSections && (
          <button type="button" onClick={toggleAllTools} aria-expanded={showAll} className="hoc-grp"
            style={{ display: "flex", alignItems: "center", gap: 6, width: "calc(100% - 16px)", margin: "16px 8px 4px 8px", padding: "8px 12px", background: "transparent", border: `1px dashed ${CP.border}`, borderRadius: 8, color: CP.textSecondary, fontFamily: FONTS.body, fontSize: 12.5, cursor: "pointer" }}>
            {showAll ? <ChevronDown size={13} /> : <ChevronRight size={13} />} Tutti gli strumenti
          </button>
        )}
        {showAll && NAV_GROUPS.map((group) => {
          // «Il mio quadro» (pagine personali dell'operatore) solo a chi non ha una mansione, cioè agli operatori
          if (group.label === "Il mio quadro" && ws) return null;
          const visibleItems = group.items.filter((it) => allowed(it.href) && !wsHrefs.has(it.href));
          if (visibleItems.length === 0) return null;
          const isOpen = openGroups[group.label];
          return (
            <div key={group.label}>
              <GroupHeader
                label={group.label}
                isOpen={isOpen}
                onToggle={() => toggleGroup(group.label)}
                visibleCount={visibleItems.length}
                hasActive={visibleItems.some(isItemActive)}
              />
              {isOpen && (
                <div>
                  {visibleItems.map((item) => (
                    <NavItem
                      key={item.href}
                      href={item.href}
                      label={item.label}
                      icon={item.icon}
                      isActive={isItemActive(item)}
                      badge={badgeOf(item.href, false)}
                      badgeTone={toneOf(item.href)}
                    />
                  ))}
                </div>
              )}
            </div>
          );
        })}
        {/* Nascoste: solo l'admin, chiuso di partenza */}
        {me?.admin && (
          <>
            <GroupHeader label="Nascoste" isOpen={Boolean(openGroups.Nascoste)} onToggle={() => toggleGroup("Nascoste")} visibleCount={HIDDEN_NAV.length}
              hasActive={HIDDEN_NAV.some(isItemActive)} />
            {openGroups.Nascoste && (
              <div>
                <div style={{ margin: "0 8px 4px 8px", padding: "0 12px", fontSize: 11, color: CP.textMuted, fontFamily: FONTS.body }}>Tolte dal menu di tutti. Le vedi solo tu.</div>
                {HIDDEN_NAV.map((item) => (
                  <NavItem key={item.href} href={item.href} label={item.label} icon={item.icon} isActive={isItemActive(item)} />
                ))}
              </div>
            )}
          </>
        )}
        {/* Aiuto: le pagine di orientamento raccolte in fondo (prima 4 voci in cima a ogni menu) */}
        <GroupHeader label="Aiuto" isOpen={Boolean(openGroups.Aiuto)} onToggle={() => toggleGroup("Aiuto")} visibleCount={4}
          hasActive={["/welcome", "/guida", "/cultura", "/grazie"].includes(pathname)} />
        {openGroups.Aiuto && (
          <div>
            <NavItem href="/guida" label="Guida strumenti" icon={Signpost} isActive={pathname === "/guida"} />
            <NavItem href="/welcome" label="Benvenuto" icon={Compass} isActive={pathname === "/welcome"} />
            <NavItem href="/cultura" label="Come lavoriamo" icon={Compass} isActive={pathname === "/cultura"} />
            <NavItem href="/grazie" label="Dire grazie" icon={Compass} isActive={pathname === "/grazie"} />
          </div>
        )}
      </nav>
      )}

      {/* Bottom: UserButton */}
      <div style={{ padding: "12px 16px", borderTop: `1px solid ${CP.border}`, background: CP.bgSunken }}>
        <SignedIn>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <span className="hoc-avatar"><UserButton afterSignOutUrl="/sign-in" /></span>
            <div style={{ flex: 1, minWidth: 0, fontSize: 11, color: CP.textMuted }}>
              <div style={{ color: CP.textSecondary, fontWeight: 500, fontSize: 12, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{me?.name || "Account"}</div>
              <div style={{ fontSize: 10, marginTop: 1 }}>HOC Pro</div>
            </div>
            <button onClick={() => setTheme(theme === "light" ? "dark" : "light")} title={theme === "light" ? "Passa al tema scuro" : "Passa al tema chiaro"} aria-label="Cambia tema"
              style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", width: 32, height: 32, borderRadius: 8, border: `1px solid ${CP.border}`, background: CP.surface, color: CP.textSecondary, cursor: "pointer" }}>
              {theme === "light" ? <Moon size={15} /> : <Sun size={15} />}
            </button>
          </div>
          {/* Stile v3 «Casa» spento il 27/10/2026 (stile unico vetro): niente più anteprima, 29/10 tolto anche il tasto */}
        </SignedIn>
      </div>
    </aside>
  );
}
