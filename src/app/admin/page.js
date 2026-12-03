"use client";

// Hub (redesign 25/09/2026, struttura del pilota Calendario compensi):
// UNA domanda — "come va l'agenzia questo mese e cosa guardo oggi?".
// Numero principale col confronto → cosa guardare (alert aperti) → il ciclo
// coaching funziona? → strumenti, filtrati per ciò che il ruolo può aprire
// (nav-access) e cercabili. Tolti i banner e le "azioni rapide" doppioni.
import { collapseItems } from "@/lib/page-groups";
import { useMemo, useState } from "react";
import Link from "next/link";
import useSWR from "swr";
import { useUser } from "@clerk/nextjs";
import { Headphones,
  Trophy, BarChart3, DollarSign, Users, Flame, Swords, HeartHandshake,
  GraduationCap, ClipboardCheck, Target, Brain, Award,
  LayoutDashboard, UserCog, Sparkles, Bot,
  RefreshCw, Ban, Languages, Tags, Upload, Sliders,
  UserCircle2, Contact, Medal, Key, Lock, Wrench, Link2, Gauge,
  Calendar, Activity, MessagesSquare, Search,
  Wallet, Scale, ShieldCheck, History, FlaskConical, MessageSquareWarning,
  Signpost, Bell, ListTree, Inbox, Clapperboard, Scissors, Camera, TrendingUp, UserSearch, UserCheck, Rocket,
  HandCoins, MessageCircle, ArrowLeftRight, Send,
  Snowflake, Megaphone, Share2, Shield, Sunrise, Building2, BookUser, Radar, Network, UserPlus, ClipboardList,
  BookMarked,
  LineChart,
  FileSignature,
  Landmark, Repeat, Gift, CalendarDays, ListChecks, MailOpen, Footprints, Clock, Route, Images } from "lucide-react";
import { CP, FONTS } from "@/lib/brand";
import { canSee, isPrivateHref } from "@/lib/nav-access";
import { useRouter } from "next/navigation";
import { prefetchNav } from "@/lib/nav-prefetch";
import { WORKSPACES, workspaceSections } from "@/lib/workspaces";
import { fmt$, fmtInt, fmtDelta, fmtAgo, MONTHS_IT } from "@/lib/format";
import { useStyle } from "@/lib/theme-client";
import { PageHead, HeroMetric, Metric, SectionTitle, ActionRow, card } from "@/components/ds";
import { useIsPhone } from "@/lib/use-phone";
import { isEarlyMonth } from "@/lib/use-smart-period";
import VetroScope, { useVetro, VetroSwitch, VetroNum, useInVetro } from "@/components/VetroScope";
import { MonthArea, Donut, usd } from "@/components/VetroCharts";

// Tollera 4xx/5xx: ritorna null invece di throware (le metriche mostrano "—")
const fetcher = async (url) => {
  try {
    const r = await fetch(url);
    if (!r.ok) return null;
    return await r.json();
  } catch {
    return null;
  }
};

function monthId(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

const SHORTCUT_GROUPS_RAW = [
  {
    label: "Compensi e margini",
    items: [
      { href: "/admin/pnl-live",          title: "P&L Live",            desc: "Per creator: venduto e costo degli operatori, anche sul mese in corso", icon: Wallet },
      { href: "/admin/retention",         title: "Retention fan",       desc: "Per pagina dello split: dipendenza dai fan più grossi, fan di valore in pausa, nuovi che tornano", icon: Repeat },
      { href: "/admin/percorso-iscritti", title: "Percorso nuovi iscritti", desc: "Quando si iscrivono, dopo quanto e con quanto spendono la prima volta, quanto restano fermi, quando tornano", icon: Footprints },
      { href: "/admin/comp-calendar",     title: "Calendario compensi", desc: "Quanto costa ogni giorno di turni e perché, con simulatore", icon: Calendar },
      { href: "/admin/profiles-compare",  title: "Scaglioni a confronto", desc: "Standardizzazione dei profili di pagamento", icon: Scale },
    ],
  },
  {
    label: "Performance",
    items: [
      { href: "/leaderboard",                  title: "Classifica allenamento",        desc: "Classifica principale operatori", icon: Trophy },
      { href: "/leaderboard/sales-cp",         title: "Classifica vendite", desc: "Score 0-100 da CreatorsPro", icon: DollarSign },
      { href: "/leaderboard/creators",         title: "Creator", desc: "Quanto rende ogni creator + team interno", icon: Users },
      { href: "/admin/chat-monitor",           title: "Chat Monitor", desc: "Chat dal vivo per creator: benvenuto entro 2h, fan senza risposta, latenza, PPV, coda, soglie del giorno, coorti e presidio", icon: MessagesSquare },
      { href: "/admin/bilancio",              title: "Bilancio del mese", desc: "La classifica di tutte le creator dello split rispetto al loro goal, divise per ecosistema: chi ci arriva e quanto serve al giorno, la giornata contro il target e l'andamento per paese, anche nei giorni e nei mesi passati. La vedono tutti i sales manager", icon: Trophy },
      { href: "/admin/le-mie-creator",         title: "Revenue e chat", desc: "Le tue creator a colpo d'occhio, a chi scrivere adesso e chi è di turno; poi proiezione di fine mese, obiettivo, nuovi abbonati e chat dal vivo (benvenuto, senza risposta, latenza, PPV), per account", icon: LineChart },
      { href: "/admin/creator-split",         title: "Creator dello split", desc: "Aggiungi o togli una creator: HOC Pro collega da solo pagine OnlyFans, paese e turni, e la creator compare in Revenue e chat, Analisi vendite e S4S", icon: Users },
      { href: "/admin/onboarding-creator",    title: "Onboarding creator", desc: "Ogni creator in arrivo: fasi e scadenze dal lancio, intervista sui contenuti (sì / più avanti / no), scheda rapida per gli operatori e controlli che bloccano il lancio. Il modello si modifica da qui", icon: Rocket },
      { href: "/admin/fan-da-recuperare",     title: "Fan da recuperare", desc: "Ogni mattina i fan che spendevano bene e si sono fermati, con il perché e una bozza di ripresa personale scritta dall'AI dalle loro ultime chat. Segni a chi hai scritto e vedi chi ha ricomprato", icon: HeartHandshake },
      { href: "/admin/analisi-vendite",       title: "Analisi vendite", desc: "Le tue creator in un posto solo: tutte a confronto sugli stessi numeri (lordo, abbonati, reach, click, fan paganti) con una riga di lettura, come vanno e perché (prima chi perde di più, con il perché letto nelle chat), e la scheda di ogni creator", icon: BarChart3 },
      { href: "/admin/andamento-orario",      title: "Andamento per ora", desc: "Quando entra l'incasso su OnlyFans ora per ora (ora italiana), per tutte le creator o una sola: ore d'oro, da dove arriva (chat, massivi, mance), fan che scrivono, nuovi abbonati, operatori in turno, settimana × ora e oggi contro un giorno tipico", icon: Clock },
      { href: "/admin/benvenuto",             title: "Benvenuto a pagamento", desc: "Quanto sblocca il benvenuto di ogni pagina, prima e dopo ogni cambio di prezzo. Il prezzo si legge dalle chat; se il benvenuto parte da un altro strumento lo inserisci a mano con la data da cui vale", icon: MailOpen },
      { href: "/admin/looker",                title: "Report Looker", desc: "Le 16 pagine originali di Looker Studio (HOC Analytics 3.0 e KPI Sales) con gli stessi nomi, la stessa disposizione e le stesse formule, verificate contro Looker. Solo le tue creator, export CSV", icon: LayoutDashboard },
      { href: "/leaderboard/creators/heatmap", title: "Mappa operatore×creator",      desc: "Score operatore × creator a colpo d'occhio", icon: Flame },
      { href: "/admin/conversation-intelligence", title: "Presidio chat", desc: "Latenza risposta, % entro 5 min e response rate per creator (dai transcript, solo metadati)", icon: Activity },
      { href: "/admin/sales-coaching", title: "Coaching vendite", desc: "Per split: quanto comprano in chat i fan mai paganti, chi vende meglio a parità di pagina, cosa fa vendere, pagine e operatori modello di HOC, test in corso ed esempi da far studiare", icon: HandCoins },
      { href: "/admin/scaletta", title: "La scaletta", desc: "Il funnel del sexting per profilo: in quante conversazioni si vende, quante volte dopo il primo acquisto arriva il gradino dopo, perché si ferma (il fan o noi), riscaldamento, mass e operatori, con i profili più forti accanto e le prove con obiettivo settimana per settimana", icon: Footprints },
      { href: "/admin/s4s", title: "Calendario S4S", desc: "Chi scambia promozione con chi tra le pagine dello split, giorno per giorno, con il nome del link da creare; quanti abbonati ha portato ogni scambio, quanto hanno speso a 30 giorni e quali coppie non sono alla pari", icon: ArrowLeftRight },
      { href: "/admin/rete-amici", title: "Rete amici", desc: "Quanti iscritti porta la sezione «Amici» dei profili OnlyFans: chi si iscrive senza link mentre è già iscritto alla pagina che la mostra, settimana per settimana, con quanto spende e il prima/dopo di ogni amico aggiunto o tolto", icon: Share2 },
      { href: "/admin/telegram", title: "Canali Telegram", desc: "La mappa dei canali Telegram delle creator, compilata dai sales; con il bot HOC dentro, chi entra e da quale link (Instagram, TikTok, S4S…), quanti restano e quanti abbonati porta su OnlyFans il link del canale", icon: Send },
      { href: "/admin/sales-ai", title: "Sales manager AI", desc: "Ogni notte: due manager AI leggono i turni del giorno prima, un arbitro scrive il feedback, il Garante blocca gli errori. Li rivedi qui prima che arrivino agli operatori", icon: Bot },
      { href: "/admin/manuale-vendite", title: "Manuale vendite", desc: "Cosa fa vendere davvero, su 26 mesi di chat: capitoli del manuale, guide di profilo con le risposte da provare e prove sul campo misurate ogni lunedì", icon: BookMarked },
      { href: "/admin/prova-fedelta",         title: "Prova fedeltà",       desc: "Su Martina Scavo, metà dei fan nuovi e caldi scelti a caso ricevono meno proposte la prima sera e più attenzione dopo: lista di cosa fare oggi e confronto con l'altra metà", icon: FlaskConical },
      { href: "/admin/shift-quality", title: "Qualità turni", desc: "Turno×operatore: conversazioni, funnel PPV, venduto e analisi contenuto — attribuzione onesta singolo/duo", icon: MessagesSquare },
      { href: "/leaderboard/leghe",            title: "Leghe",         desc: "Tornei mensili + tier promozione/retrocessione", icon: Swords },
    ],
  },
  {
    label: "Training & Quality",
    items: [
      { href: "/cultura",                 title: "Come lavoriamo",   desc: "Cinque pratiche, feedback e Spark: la cultura di HOC, come invito", icon: Users },
      { href: "/guida",                   title: "Guida strumenti",  desc: "Il funnel degli strumenti per ruolo (operatore, manager, leadership, HR) — onboarding e reference", icon: Signpost },
      { href: "/admin/review",            title: "Revisione voti AI",  desc: "Valuta + correggi score AI sulle conversazioni", icon: ClipboardCheck },
      { href: "/admin/outcomes",          title: "Risultati reali",   desc: "Revenue/PPV/retention per validare AI", icon: Target },
      { href: "/admin/sessions",          title: "Sessioni simulatore",      desc: "Leggi le conversazioni complete con feedback affiancato", icon: Brain },
      { href: "/admin/qa-reviews",        title: "QA conversazioni", desc: "Rubrica §8.1: review qualità che alimentano i gate ladder", icon: ClipboardCheck },
      { href: "/academy/vendere",         title: "Vendere in chat",  desc: "Per gli operatori: le quattro abitudini che fanno comprare chi non ha mai comprato, checklist, esercizi ed esempi approvati", icon: MessageCircle },
      { href: "/admin/academy-tapes",     title: "Game tape",        desc: "Estrai le migliori azioni di vendita reali dal warehouse e pubblicale in Academy", icon: Clapperboard },
      { href: "/admin/creator-difficulty", title: "Difficoltà creator", desc: "Quanto è 'freddo' o 'caldo' il pubblico di ogni creator: il contesto prima di giudicare chi ci lavora", icon: Snowflake },
      { href: "/admin/academy-signals",   title: "Cosa fa vendere",          desc: "Quali comportamenti operatore correlano col revenue/ora, dai turni reali — informa il coaching", icon: TrendingUp },
      { href: "/admin/operator-signals",  title: "Profilo operatore", desc: "Dove ogni operatore è carente, dal suo lavoro vero (turni singoli): diagnosi per il coaching su misura", icon: UserSearch },
      { href: "/admin/transfer",          title: "Transfer (Kirkpatrick 3-4)", desc: "Il comportamento di ogni operatore si muove sul campo, mese per mese? Traiettoria reale + eventi di coaching. Osservazionale, non causale", icon: Activity },
      { href: "/admin/activation",        title: "Attivazione",       desc: "L'aha moment dell'operatore (gap diagnosticato + allenato) come leading indicator: funnel, rate, latenza — strumentato, validato in avanti sui segnali reali", icon: Rocket },
      { href: "/admin/infloww-ingest",    title: "Carica export Infloww",    desc: "Carica l'export Message Dashboard per operatore → estende la copertura dei segnali ai turni in duo", icon: Upload },
      { href: "/profilo/certificazioni",  title: "Certificazioni",       desc: "Wall pubblico delle certificazioni operatori", icon: Award },
    ],
  },
  {
    label: "Insights",
    items: [
      { href: "/admin/utilizzo",           title: "Utilizzo app",      desc: "Chi usa HOC Pro, pagine più usate e mai aperte, cosa migliorare", icon: Activity },
      { href: "/admin/dashboard",          title: "Allenamento operatori",      desc: "KPI per operatore, trend 7/30g, alert", icon: LayoutDashboard },
      { href: "/admin/fan-archetypes",     title: "Tipi di fan",    desc: "Whale, Lonely, Negoziatore + strategie ottimali", icon: Sparkles },
      { href: "/admin/creators",           title: "Voce delle creator", desc: "Tone card + ganci emotivi + vocabolario creator", icon: UserCog },
      { href: "/admin/loop",               title: "Loop azione→esito", desc: "La coda registrata giorno per giorno e l'esito 48h (risposta + acquisto): il dataset proprietario che si accumula", icon: RefreshCw },
      { href: "/admin/sede",               title: "La Sede",           desc: "L'azienda come uffici (persone, codice, AI): chi ha lavorato davvero, chi controlla chi, chi ne risponde e dove manca un pezzo", icon: Building2 },
      { href: "/admin/qualita",            title: "Controllo qualità", desc: "I problemi li trova il sistema: accessi incoerenti, pagine che non funzionano per chi le apre (robot con i permessi di ognuno), compiti che non si riescono a finire", icon: ShieldCheck },
      { href: "/admin/citta",              title: "La città",          desc: "L'azienda come una città: un palazzo per ogni creator e area, altezza = cose aperte, luci = ritardi (da ClickUp)", icon: Building2 },
      { href: "/admin/roadmap",            title: "Roadmap",           desc: "Cosa è in corso, cosa viene dopo, cosa è parcheggiato e dietro quale gate", icon: Signpost },
    ],
  },
  {
    label: "Marketing",
    items: [
      { href: "/admin/scouting", title: "Radar creator", desc: "Le creator italiane trovate su Instagram: una scheda per persona, fasi dello scouting, crescita settimana per settimana", icon: Radar },
      { href: "/admin/schede-numeri", title: "Schede numeri", desc: "Un link per la creator che vuoi valutare: racconta chi è e cosa fa e carica gli screenshot delle sue statistiche accanto a un esempio. Qui leggi la scheda", icon: ClipboardList },
      { href: "/admin/salary-radar", title: "Radar salary", desc: "Le reti di account Instagram delle salary: le nostre ogni giorno dal magazzino (view, reel, account spariti), quelle delle altre agenzie che troviamo, e la ricerca per trovarne altre", icon: Network },
      { href: "/admin/salary-modelle", title: "Modelle salary", desc: "Il percorso di una modella salary dalla prima chat alla prima paga: dove si trova ognuna (dalla lista ClickUp Candidate), cosa si fa a ogni passo e i messaggi pronti da copiare", icon: Route },
      { href: "/admin/guida-foto", title: "Guida foto AI", desc: "I testi della pagina con le foto d'esempio che mandiamo alla modella per la sua versione AI, in spagnolo, inglese e italiano: si modificano qui e vanno online sullo stesso link", icon: Images },
      { href: "/admin/ads", title: "Studio bio-funnel", desc: "Come lavorano gli altri sulla landing-ponte OF e cosa converte meglio: 112 landing reali analizzate + template per le creator", icon: Megaphone },
      { href: "/admin/creator-ai", title: "Creator AI", desc: "Studi su Fanvue e mappa delle creator AI italiane con i loro profili. Sezione privata.", icon: Bot },
      { href: "/admin/richieste", title: "Richieste alla modella", desc: "Le riprese da chiedere alla creator: un link dal telefono con il video di esempio per ogni ripresa, la scadenza, il caricamento diretto e la revisione con approva o da rifare", icon: Camera },
      { href: "/admin/editing", title: "Editing", desc: "Una scrivania per creator: la squadra che produce i reel, dal girato al reel misurato, con la cosa che blocca adesso", icon: Scissors },
      { href: "/admin/studio-social", title: "Regia social", desc: "I profili social delle creator gestiti dalla redazione: identità, coda dei contenuti con i revisori, cosa fare oggi a mano", icon: Clapperboard },
      { href: "/admin/supervisor", title: "Account social", desc: "Account di promozione per creator e alterego, telefoni dei publisher, caselle mail e link in bio; password cifrate, viste una alla volta e registrate", icon: Share2 },
      { href: "/admin/publisher-x", title: "Publisher X", desc: "Quanto pagare chi porta sub da X: fan per fan, sui loro primi 30 giorni", icon: UserPlus },
      { href: "/admin/warmup", title: "Clipping", desc: "I profili Instagram e X delle creator: il to-do di oggi (warm-up e contenuti da pubblicare), il calendario dei contenuti dal drive, segnalazioni, cooldown e numeri della settimana", icon: Sunrise },
      { href: "/admin/piani", title: "Piani", desc: "I piani di lavoro a fasi (come gli sprint): chi fa cosa e per quando, le voci che si spuntano da sole dai dati, le decisioni con le loro condizioni", icon: ListChecks },
      { href: "/admin/social-proxies", title: "Proxy account social", desc: "Proxy SOCKS5/HTTP per isolare le connessioni degli account social ufficiali dei creator", icon: Shield },
    ],
  },
  {
    label: "People & Access",
    items: [
      { href: "/carriera",                title: "Carriera", desc: "Livelli, fasce A/B/C e revisioni: il quadro per profilo, le revisioni dovute, le eccezioni e le roundtable dei sales coach, e le regole scritte", icon: TrendingUp },
      { href: "/cm-cockpit",              title: "Cockpit CM",    desc: "Turno di supervisione: team live, soglie, override shadow", icon: Gauge },
      { href: "/contabilita",             title: "Contabilità", desc: "Compensi del team per mese: fissi e gamification (minimo garantito o % sulle revenue, dollaro→euro), chi è pagato, dati di pagamento cifrati. Visibile solo a chi ha l'accesso contabilità", icon: Landmark },
      { href: "/contabilita/quadro",      title: "Conti dell'impresa", desc: "Il tuo split in una pagina: quanto entra dagli accordi creator, quanto costano persone, operatori e spese (software, servizi, consulenti), quanto resta. Registro spese, tutti gli accordi in parole, cose da sistemare. Visibile solo a chi ha l'accesso contabilità", icon: Landmark },
      { href: "/admin/hr",                title: "Persone · Area Partner", desc: "CRM persone (HOC Pro è il master): anagrafica, rapporto, contratto, documenti e storico, sincronizzato con la lista HR di ClickUp; link di compilazione per la persona", icon: BookUser },
      { href: "/admin/presenze-discord",  title: "Presenze Discord", desc: "Chi è stato nelle stanze vocali del server Discord, quanto e con chi, giornata dalle 5 alle 5; storico per persona e per mansione. Visibile solo a chi ha l'accesso", icon: Headphones },
      { href: "/admin/hr/contratti",      title: "Controllo contratti", desc: "Contratti da Dropbox Sign confrontati con le schede: chi ce l'ha, chi no, chi ha cambiato mansione e serve un contratto nuovo; PDF firmati allegati su ClickUp", icon: FileSignature },
      { href: "/admin/referral",          title: "Porta un amico", desc: "Programma referral: chi ha portato chi, a che punto è ogni persona (colloquio, formazione, primo turno, 3 mesi), premi e percentuali sul venduto Infloww, cosa va pagato", icon: Gift },
      { href: "/admin/hr/sync",           title: "Sincronizzazione ClickUp", desc: "Lista configurata, webhook, ultimo import, conflitti: import completo e registrazione webhook", icon: RefreshCw },
      { href: "/admin/candidate-assessments", title: "Assessment candidati", desc: "Simulatore Academy come test pre-assunzione: crea link, leggi il report (segnale per HR, non gate), registra l'esito", icon: UserCheck },
      { href: "/admin/priority-queue",    title: "Fan da seguire ora", desc: "Quale fan seguire ora per creator: whale in attesa o in raffreddamento, ordinati per valore", icon: Inbox },
      { href: "/admin/settimana",          title: "Da seguire", desc: "Chi seguire questa settimana: sotto soglia, cali forti, chi può crescere", icon: Target },
      { href: "/admin/coaching-center",   title: "Da far crescere", desc: "Operatori con margini di crescita + training mirato", icon: GraduationCap },
      { href: "/admin/coaching-sessions", title: "Sessioni coaching", desc: "Sessioni strutturate: evidenze, impegni, conferma operatore", icon: GraduationCap },
      { href: "/admin/disputes",          title: "Contestazioni", desc: "Coda dispute score/compensi + risoluzione motivata", icon: MessageSquareWarning },
      { href: "/admin/team",              title: "Team",          desc: "Crea team + assegna operatori + nomina lead", icon: UserCircle2 },
      { href: "/admin/employee-profiles", title: "Profili operatori",       desc: "Anagrafica completa + override KPI", icon: Contact },
      { href: "/admin/seniority",         title: "Seniority",     desc: "Tier Junior/Senior/Master + override manuale", icon: Medal },
      { href: "/admin/ruoli",             title: "Membri",        desc: "Chi ha accesso, chi è admin, con che ruolo + Aggiungi membro", icon: Lock },
      { href: "/admin/ruoli-custom",      title: "Ruoli custom",  desc: "Crea ruoli personalizzati con scope", icon: Wrench },
    ],
  },
  {
    label: "Data & Integrations",
    items: [
      { href: "/admin/alerts",                 title: "Alert operativi", desc: "Check automatici: wage gap, import fermi, sotto soglia", icon: Bell },
      { href: "/admin/creatorspro-sync",       title: "Sync CP",        desc: "Sincronizza wages + shifts CP (mensile)", icon: RefreshCw },
      { href: "/admin/wage-audit",             title: "Sync & Audit CP", desc: "Storico mese per mese: KV vs live CP, sync/ripara", icon: ShieldCheck },
      { href: "/admin/creatorspro-sync-history", title: "Storico sync CP", desc: "Storico dei job di sincronizzazione CreatorsPro", icon: History },
      { href: "/admin/debug-mapping",          title: "Operatori senza dati CP",  desc: "Perché un operatore risulta senza dati CP", icon: Link2 },
      { href: "/admin/user-mapping",           title: "Collega utenti", desc: "Utenti Clerk → operatore via roster Infloww (employeeId)", icon: Link2 },
      { href: "/admin/reports",                title: "Looker Studio (originale)", desc: "I report originali su Looker Studio, fuori da HOC Pro", icon: BarChart3 },
      { href: "/admin/infloww-agency",         title: "Incassi Infloww", desc: "Portfolio live: netto di tutte le creator, ranking", icon: Activity },
      { href: "/admin/infloww-revenue",        title: "Revenue live",   desc: "Ledger fan-by-fan di una creator, tempo reale", icon: Activity },
      { href: "/admin/infloww-reconcile",      title: "Controllo dati CP", desc: "Il venduto CP è completo? Confronto col reale Infloww", icon: ShieldCheck },
      { href: "/admin/payout-tree",            title: "Albero payout",  desc: "Turno → take CP → transazione fan + refund impact", icon: ListTree },
      { href: "/admin/leaderboard-import",     title: "Import Infloww", desc: "Carica CSV mensile/settimanale", icon: Upload },
      { href: "/admin/leaderboard-exclusions", title: "Esclusioni",     desc: "Operatori da nascondere dalle classifiche", icon: Ban },
      { href: "/admin/group-languages",        title: "Lingua dei gruppi",   desc: "Override regex per matching ITA/ENG", icon: Languages },
      { href: "/admin/group-categories",       title: "Categorie dei gruppi",      desc: "Classifica Group come Big/Medium/Small", icon: Tags },
      { href: "/admin/leaderboard-settings",   title: "Impostazioni mestiere", desc: "Pesi KPI + soglie + cutoff tier", icon: Sliders },
      { href: "/admin/score-config-history",   title: "Storico formula", desc: "Con quale formula è stato scorato ogni mese + drift", icon: History },
      { href: "/admin/score-config-drafts",    title: "Bozze formula",   desc: "Prova e backtest di una nuova formula prima del publish", icon: FlaskConical },
    ],
  },
];
// pagine dello stesso compito unite come schede (lib/page-groups): una sola voce per gruppo
const SHORTCUT_GROUPS = SHORTCUT_GROUPS_RAW.map((g) => ({ ...g, items: collapseItems(g.items, "title") }));
// descrizione e icona di ogni strumento (anche quelli raccolti in schede), per "I tuoi strumenti" della mansione
const TOOL_BY_HREF = new Map(SHORTCUT_GROUPS_RAW.flatMap((g) => g.items.map((i) => [i.href, i])));

// Scorciatoie sul telefono quando non c'è una mansione: gli strumenti che si aprono davvero in giro.
const PHONE_QUICK = ["/admin/scouting", "/admin/le-mie-creator", "/admin/analisi-vendite", "/admin/alerts", "/admin/pnl-live", "/admin/hr"];

export default function AdminHub() {
  const router = useRouter();
  const { user } = useUser();
  const [q, setQ] = useState("");
  const now = useMemo(() => new Date(), []);
  const periodId = monthId(now);
  const prevId = monthId(new Date(now.getFullYear(), now.getMonth() - 1, 1));
  const monthName = MONTHS_IT[now.getMonth()];

  const { data: me } = useSWR("/api/whoami", fetcher, { revalidateOnFocus: false });
  // Mansione (lib/workspaces): HR non ha bisogno del venduto; chi vede solo alcune creator vede i LORO numeri
  const ws = me?.workspace?.id;
  const wsOn = Boolean(ws && ws !== "all");
  const isHr = ws === "hr";
  const partial = Boolean(me?.creators && !me.creators.all);
  const noCreators = partial && !me.creators.count;
  const wantSales = Boolean(me) && !isHr && !noCreators;
  // venduto UFFICIALE (tutti i turni CP, = P&L Live) e confronto allo stesso giorno del mese prima (lib/agency-sales-core)
  const { data: agency } = useSWR(wantSales ? `/api/leaderboard/agency-sales?period_id=${periodId}` : null, fetcher);
  const { data: sync } = useSWR(`/api/admin/creatorspro-sync`, fetcher);
  // il ciclo coaching/sostituzioni è di tutta l'agenzia: solo per chi vede tutte le creator
  // a inizio mese il ciclo si legge sul mese chiuso, come la Classifica (prima: 51,1 qui e 47,4 lì, due mesi diversi)
  const loopPeriod = isEarlyMonth(now) ? prevId : periodId;
  const { data: loop } = useSWR(me && !isHr && !partial ? `/api/admin/closed-loop-metrics?period_id=${loopPeriod}` : null, fetcher);
  // Decisioni in attesa (prova d'uso Board, 3ª: "per sapere cosa aspetta me devo scorrere 53 schede"): le voci
  // "Da decidere" della Roadmap, le più vecchie prima. Solo per le viste Board e Tutti (la Roadmap è admin).
  const wantDecisions = ws === "board" || ws === "all";
  const { data: roadmap } = useSWR(wantDecisions ? "/api/admin/roadmap" : null, fetcher, { revalidateOnFocus: false });
  const [showAll, setShowAll] = useState(false);
  const { data: alertsData } = useSWR(`/api/admin/ops-alerts`, fetcher);
  // S4S (14/10/2026, notifiche in app): cosa aspetta chi guarda nel calendario S4S
  const { data: s4s } = useSWR(me?.authenticated && canSee("/admin/s4s", me.capabilities, me.admin) ? "/api/admin/s4s/inbox" : null, fetcher, { revalidateOnFocus: false });

  const greeting = useMemo(() => {
    const h = now.getHours();
    return h < 6 ? "Buonanotte" : h < 12 ? "Buongiorno" : h < 18 ? "Buon pomeriggio" : "Buonasera";
  }, [now]);
  const userName = user?.firstName || (me?.email || "").split("@")[0] || "";

  // Numero principale: il venduto ufficiale del mese finora. Il confronto onesto è con lo STESSO numero di
  // giorni chiusi del mese prima (prova d'uso 03/10: "2 giorni contro settembre intero" dava un −37% falso).
  const prevName = MONTHS_IT[(now.getMonth() + 11) % 12];
  const curName = monthName ? monthName[0].toUpperCase() + monthName.slice(1) : "";
  const cmp = agency?.compare;
  const dSales = cmp?.delta_pct?.sales;
  const fmtPct = (v) => (v == null ? null : `${v > 0 ? "+" : v < 0 ? "−" : ""}${String(Math.abs(v)).replace(".", ",")}%`);
  // Verdetto in una riga (prova d'uso Board: "mi dai −16% e lasci a me il giudizio"): prima l'affidabilità
  // del dato, poi la direzione. Sotto i 5 giorni chiusi il confronto è dichiarato provvisorio.
  const FEW_DAYS = 5;
  const dir = dSales == null ? null : dSales < -3 ? "sotto" : dSales > 3 ? "sopra" : "in linea con";
  const paceLine = !cmp || !cmp.until_day || dir == null ? null
    : agency?.incomplete ? `Dato da verificare: ci sono controlli aperti sui dati di vendita (vedi "Dati incompleti").`
    : cmp.until_day < FEW_DAYS ? `Per ora ${dir} ${prevName}, ma con ${cmp.until_day} ${cmp.until_day === 1 ? "giorno chiuso" : "giorni chiusi"} è un'indicazione, non un giudizio.`
    : `${curName} è ${dir} ${prevName} allo stesso giorno (${fmtPct(dSales)}).`;
  const compareLine = !agency?.current ? null
    : cmp && cmp.until_day === 0 ? `Il confronto con ${prevName} parte da domani, col primo giorno chiuso · ${prevName} intero: ${fmt$(agency.prev_full?.sales)}`
    : cmp ? `Allo stesso giorno: ${fmtPct(dSales) || "—"} su ${prevName} (1-${cmp.until_day} ${monthName}: ${fmt$(cmp.current.sales)} contro ${fmt$(cmp.prev.sales)})`
    : `${prevName} intero: ${fmt$(agency.prev_full?.sales)}`;
  // added_at in KV è una data ISO (stringa), non un numero
  const ts = (v) => (typeof v === "number" ? v : Date.parse(v || "") || 0);
  const decisions = Object.values(roadmap?.items || {})
    .filter((i) => /decidere/i.test(i.area || "") && (i.status === "now" || i.status === "next"))
    .sort((a, b) => (a.status === b.status ? ts(a.added_at) - ts(b.added_at) : a.status === "now" ? -1 : 1));
  const daysAgo = (t) => (ts(t) ? Math.max(0, Math.floor((Date.now() - ts(t)) / 86400000)) : null);
  // metriche sulla stessa base del confronto (giorni chiusi), o sul mese intero se il mese è passato
  const base = cmp?.until_day ? cmp.current : agency?.current;
  const basePrev = cmp?.until_day ? cmp.prev : agency?.prev_full;
  const perShift = (x) => (x?.shifts ? x.sales / x.shifts : null);
  const dl0 = cmp?.until_day ? `su ${prevName}, stessi giorni` : "sul mese prima";
  const lastSync = sync?.meta?.last_sync_at;
  const syncStale = !lastSync || Date.now() - lastSync > 36 * 3600 * 1000;

  const open = (alertsData?.alerts || []).filter((a) => a.status !== "resolved")
    .sort((a, b) => (a.severity === "critical" ? 0 : 1) - (b.severity === "critical" ? 0 : 1));

  const [st] = useStyle();
  // Stile vetro in prova su questa pagina (VetroScope), spegnibile dall'intestazione
  const [vetro, setVetro] = useVetro();
  // numeri che salgono (VetroNum); nello stile Casa li fa già NumText, che vuole una stringa
  const num = (v) => (st === "v3" ? v : <VetroNum value={v} />);
  // Telefono (10/10/2026, Nicholas: "sembra un libro"): verdetto corto, 3 alert, decisioni in una riga,
  // scorciatoie al posto dell'elenco degli strumenti. Il computer resta com'è.
  const phone = useIsPhone();
  const dl = phone ? `su ${prevName}` : dl0;
  const allowed = (href) => (!me?.authenticated && !isPrivateHref(href)) || canSee(href, me?.capabilities, me?.admin);
  const needle = q.trim().toLowerCase();
  const groups = SHORTCUT_GROUPS.map((g) => ({
    ...g,
    items: g.items.filter((it) => allowed(it.href) && (!needle || `${it.title} ${it.desc}`.toLowerCase().includes(needle))),
  })).filter((g) => g.items.length);

  // "I tuoi strumenti": le voci della mansione per prime, il resto dietro "Tutti gli strumenti"
  const mine = wsOn ? workspaceSections(ws, allowed).flatMap((x) => x.items)
    .filter((i) => i.href !== "/admin")
    .map((i) => ({ href: i.href, title: i.label, desc: TOOL_BY_HREF.get(i.href)?.desc || i.desc || "", icon: TOOL_BY_HREF.get(i.href)?.icon || LayoutDashboard }))
    .filter((it) => !needle || `${it.title} ${it.desc}`.toLowerCase().includes(needle)) : [];
  const mineHrefs = new Set(mine.map((i) => i.href));
  const others = groups.map((g) => ({ ...g, items: g.items.filter((it) => !mineHrefs.has(it.href)) })).filter((g) => g.items.length);
  const othersOpen = !wsOn || showAll || Boolean(needle);

  const trend = loop?.trend;
  const loopNote = (x, fallback) => x?.reason === "no_history" ? "servono 2 mesi di dati" : x?.reason ? fallback : null;

  return (
    <VetroScope on={vetro}>
    <div style={{ padding: "28px 24px 64px", maxWidth: 1600, margin: "0 auto", fontFamily: FONTS.body }}>
      <PageHead
        actions={<VetroSwitch on={vetro} set={setVetro} />}
        title={`${greeting}${userName ? `, ${userName}` : ""}.`}
        line2={isHr ? null : phone && dSales != null && cmp?.until_day >= FEW_DAYS && !agency?.incomplete ? `${fmtPct(dSales)} su ${prevName}, stessi giorni.` : paceLine}
        subtitle={isHr ? "Persone, accessi e contestazioni: da qui parti per il lavoro di oggi."
          : paceLine ? (st === "v3" ? null : paceLine) : `Come va ${partial ? "il tuo perimetro" : "l'agenzia"} a ${monthName} e cosa guardare oggi.`}
      />

      {noCreators && !isHr && (
        <section className="vt-glass" style={{ ...card, padding: "16px 18px", marginBottom: 14 }}>
          <SectionTitle>Non hai ancora creator assegnate</SectionTitle>
          <div style={{ fontSize: 14, color: CP.textSecondary, lineHeight: 1.55 }}>
            Le pagine di vendita mostrano solo le creator che segui. Finché un admin non te le assegna (Membri e ruoli → la tua scheda → Creator visibili), qui e nelle classifiche non vedrai numeri.
          </div>
        </section>
      )}

      {!isHr && !noCreators && <div className="vt-hero" data-tone={dSales != null && cmp?.until_day >= FEW_DAYS && !agency?.incomplete && dSales > 3 ? "good" : "ink"}><HeroMetric
        label={`${partial ? `Venduto delle tue ${me.creators.count} creator` : "Venduto agenzia"} · ${monthName} finora`}
        value={num(fmt$(agency?.current?.sales))}
        compare={phone && cmp?.until_day ? `${fmt$(cmp.prev.sales)} a ${prevName} negli stessi giorni` : compareLine}
        hint={<>
          {agency?.incomplete && (
            <Link href={agency.warnings?.[0]?.href || "/admin/alerts"} style={{ display: "inline-block", marginRight: 8, padding: "1px 8px", borderRadius: 999, border: `1px solid ${CP.border}`, color: CP.textSecondary, textDecoration: "none", fontSize: 12 }}
              title={(agency.warnings || []).map((w) => w.title).join(" · ") || "Ci sono controlli aperti sui dati di vendita"}>
              Dati incompleti
            </Link>
          )}
          {phone ? (syncStale && sync ? `Dati aggiornati ${fmtAgo(lastSync)}: più vecchi del solito` : null)
            : sync ? `Tutti i turni CreatorsPro, come il P&L · aggiornati ${fmtAgo(lastSync)}${syncStale ? " — più vecchi del solito, controlla il sync" : ""}` : "Tutti i turni CreatorsPro, come il P&L"}
        </>}
      >
        <div className="hub-metrics" style={{ display: "flex", gap: 28, flexWrap: "wrap" }}>
          <Metric label="Operatori attivi" value={num(fmtInt(base?.operators))} delta={fmtDelta(base?.operators, basePrev?.operators)} deltaLabel={dl} />
          <Metric label="Creator" value={num(fmtInt(base?.creators))} />
          <Metric label="Turni" value={num(fmtInt(base?.shifts))} delta={fmtDelta(base?.shifts, basePrev?.shifts)} deltaLabel={dl} />
          <Metric label="Venduto per turno" value={num(fmt$(perShift(base)))} delta={fmtDelta(perShift(base), perShift(basePrev))} deltaLabel={dl} />
        </div>
      </HeroMetric></div>}

      {!isHr && !noCreators && <HubCharts agency={agency} periodId={periodId} curName={monthName} prevName={prevName} partial={partial}
        todo={[
          alertsData && { key: "crit", n: open.filter((a) => a.severity === "critical").length, label: "alert critici", zero: "nessun alert critico", lvl: 2, href: "/admin/alerts",
            detail: open.find((a) => a.severity === "critical")?.title },
          alertsData && { key: "open", n: open.filter((a) => a.severity !== "critical").length, label: "altri controlli aperti", zero: "nessun altro controllo aperto", lvl: "ink", href: "/admin/alerts",
            detail: open.find((a) => a.severity !== "critical")?.title },
          s4s?.access && { key: "s4s", n: s4s.count || 0, label: "S4S da fare", zero: "nessuno S4S da fare", lvl: "ink", href: "/admin/s4s#oggi",
            detail: s4s.requests?.[0] ? `${s4s.requests[0].partner} propone a ${s4s.requests[0].page}` : s4s.todayTodo?.length ? `${s4s.todayTodo.length} di oggi da programmare` : null },
          wantDecisions && { key: "dec", n: decisions.length, label: decisions.length === 1 ? "decisione aspetta" : "decisioni aspettano", zero: "nessuna decisione in attesa", lvl: "ink", href: "/admin/roadmap",
            detail: decisions[0] ? `la più vecchia da ${daysAgo(decisions[0].added_at) ?? "?"} giorni` : null },
        ].filter(Boolean)} />}

      {s4s?.access && (s4s.count > 0 || s4s.missingKit?.length > 0 || s4s.proposals > 0) && (
        <section className="vt-glass" style={{ ...card, marginBottom: 14, "--vt-i": 1 }}>
          <div style={{ padding: "14px 16px 10px" }}>
            <SectionTitle aside={s4s.count ? `${s4s.count} da fare` : null}>S4S</SectionTitle>
          </div>
          {s4s.requests.slice(0, 3).map((r) => (
            <ActionRow key={r.id} severity="warning" title={`${r.partner} propone uno S4S a ${r.page}`} detail={phone ? null : `${new Date(`${r.day}T00:00:00Z`).toLocaleDateString("it-IT", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" })} alle ${r.time}`} href="/admin/s4s#oggi" cta="Rispondi" />
          ))}
          {s4s.todayTodo.length > 0 && (
            <ActionRow severity="warning" title={`${s4s.todayTodo.length} S4S di oggi da programmare`} detail={phone ? null : s4s.todayTodo.slice(0, 3).map((t) => `${t.page} con ${t.partner} alle ${t.time}`).join(" · ")} href="/admin/s4s#oggi" cta="Apri" />
          )}
          {s4s.missingKit?.length > 0 && (
            <ActionRow severity="info" title={`Kit da preparare: ${s4s.missingKit.slice(0, 3).map((k) => k.page).join(", ")}${s4s.missingKit.length > 3 ? ` e altre ${s4s.missingKit.length - 3}` : ""}`} detail={phone ? null : "Pagine con uno scambio nei prossimi 7 giorni e foto o testo mancanti"} href="/admin/s4s#kit" cta="Carica" />
          )}
          {s4s.proposals > 0 && !s4s.all && (
            <ActionRow severity="info" title={`${s4s.proposals} proposte del giro aspettano il tuo sì`} detail={phone ? null : "Prossimi 14 giorni: puoi accettarle tutte insieme quelle senza problemi"} href="/admin/s4s#planner" cta="Guarda" />
          )}
        </section>
      )}

      {alertsData && !isHr && (
        <section className="ds-open" style={{ ...card, marginBottom: 14 }}>
          <div className="ds-open-h" style={{ padding: "14px 16px 10px" }}>
            <SectionTitle aside={open.length ? `${open.length} aperti, i più gravi prima` : null}>Da guardare oggi</SectionTitle>
          </div>
          {open.length === 0 && (
            <div style={{ padding: "12px 16px 16px", fontSize: 14, color: CP.textSecondary, borderTop: `1px solid ${CP.borderSoft}` }}>
              Nessun problema rilevato dai controlli automatici (dati, sync, compensi).
            </div>
          )}
          {open.slice(0, phone ? 3 : 5).map((a) => (
            <ActionRow key={a.fingerprint} severity={a.severity}
              title={phone ? a.title : `${a.value ? `${a.value} · ` : ""}${a.title}`}
              detail={phone ? null : `aperto ${fmtAgo(a.firstSeen)} · ${a.status === "ack" ? `in carico a ${a.ackBy || "?"}` : "nessuno in carico"}`}
              href={a.cta?.href && allowed(a.cta.href.split("?")[0]) ? a.cta.href : null} cta={a.cta?.label} />
          ))}
          <div className="ds-open-f" style={{ padding: "10px 16px", borderTop: `1px solid ${CP.borderSoft}` }}>
            <Link href="/admin/alerts" style={{ fontSize: 13, color: CP.accentSoftText, textDecoration: "none" }}>
              {open.length > (phone ? 3 : 5) ? `Tutti gli alert (${open.length}) →` : "Alert e storico →"}
            </Link>
          </div>
        </section>
      )}

      {phone && wantDecisions && decisions.length > 0 && (
        <Link href="/admin/roadmap" className="vt-glass" style={{ ...card, display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, padding: "14px 16px", marginBottom: 14, textDecoration: "none", color: CP.textPrimary }}>
          <span><span style={{ fontSize: 15 }}>{decisions.length} {decisions.length === 1 ? "decisione ti aspetta" : "decisioni ti aspettano"}</span>
            <span style={{ display: "block", fontSize: 12.5, color: CP.textMuted, marginTop: 2 }}>la più vecchia da {daysAgo(decisions[0].added_at) ?? "?"} giorni</span></span>
          <span style={{ color: CP.accentSoftText }}>→</span>
        </Link>
      )}

      {!phone && wantDecisions && decisions.length > 0 && (
        <section className="ds-open" style={{ ...card, marginBottom: 14 }}>
          <div className="ds-open-h" style={{ padding: "14px 16px 10px" }}>
            <SectionTitle aside={`${decisions.length} in attesa, le più vecchie prima`}>Decisioni che aspettano</SectionTitle>
          </div>
          {decisions.slice(0, 5).map((d) => (
            <ActionRow key={d.id} severity={d.status === "now" ? "warning" : "info"}
              title={d.title}
              detail={[daysAgo(d.added_at) != null && `da ${daysAgo(d.added_at)} ${daysAgo(d.added_at) === 1 ? "giorno" : "giorni"}`, d.gate && d.gate !== "—" && `serve: ${d.gate}`].filter(Boolean).join(" · ")}
              href="/admin/roadmap" cta="Apri" />
          ))}
          <div className="ds-open-f" style={{ padding: "10px 16px", borderTop: `1px solid ${CP.borderSoft}` }}>
            <Link href="/admin/roadmap" style={{ fontSize: 13, color: CP.accentSoftText, textDecoration: "none" }}>
              {decisions.length > 5 ? `Tutte le decisioni (${decisions.length}) →` : "Roadmap →"}
            </Link>
          </div>
        </section>
      )}

      {loop && !phone && (
        <section className="ds-open" style={{ ...card, padding: "14px 16px", marginBottom: 24 }}>
          <SectionTitle aside={loopPeriod === prevId ? `${prevName}: il mese appena chiuso, come la Classifica` : "coaching e sostituzioni del mese scorso, misurati su questo"}>Le decisioni sulle persone funzionano?</SectionTitle>
          <div style={{ display: "flex", gap: 32, flexWrap: "wrap" }}>
            <Metric label="Migliorati dopo il coaching" value={num(loop.coaching?.rate != null ? `${loop.coaching.rate}%` : "—")}
              note={loop.coaching?.total ? `${loop.coaching.improved} su ${loop.coaching.total}, almeno +5 punti` : loopNote(loop.coaching, "nessun coaching completato")} />
            <Metric label="Sostituzioni riuscite" value={num(loop.swaps?.rate != null ? `${loop.swaps.rate}%` : "—")}
              note={loop.swaps?.total ? `${loop.swaps.success} su ${loop.swaps.total}, sostituto con score ≥ 50` : loopNote(loop.swaps, "nessuna sostituzione")} />
            <Metric label="Score medio agenzia" value={num(trend?.current != null ? String(trend.current).replace(".", ",") : "—")}
              note={trend?.delta != null ? `${trend.delta > 0 ? "+" : trend.delta < 0 ? "−" : ""}${String(Math.abs(trend.delta)).replace(".", ",")} punti sul mese prima` : loopNote(trend, "")} />
          </div>
        </section>
      )}

      {phone && !needle && !showAll && (() => {
        const quick = (mine.length ? mine : PHONE_QUICK.map((h) => TOOL_BY_HREF.get(h) && { ...TOOL_BY_HREF.get(h), href: h }).filter(Boolean).filter((it) => allowed(it.href))).slice(0, 6);
        return quick.length > 0 && (
          <section style={{ marginBottom: 18 }}>
            <h2 className="ds-sect" style={{ fontSize: 16, fontWeight: 500, margin: "6px 0 10px", color: CP.textPrimary }}>Vai a</h2>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 8 }}>
              {quick.map((it, qi) => { const Icon = it.icon || LayoutDashboard; return (
                <Link key={it.href} href={it.href} onPointerEnter={() => prefetchNav(router, it.href)} onTouchStart={() => prefetchNav(router, it.href)} className="hub-tool" style={{ ...card, display: "flex", flexDirection: "column", gap: 10, padding: "14px 14px 12px", textDecoration: "none", color: CP.textPrimary, minHeight: 86 }}>
                  <span className="vt-ico" data-tone={qi % 6} style={{ display: "inline-flex" }}><Icon size={18} color={CP.textMuted} strokeWidth={1.8} /></span>
                  <span style={{ fontSize: 14.5, fontWeight: 500, lineHeight: 1.25 }}>{it.title}</span>
                </Link>
              ); })}
            </div>
            <button type="button" onClick={() => setShowAll(true)} style={{ display: "block", margin: "12px 0 0", padding: "8px 0", background: "none", border: "none", color: CP.accentSoftText, fontSize: 13.5, fontFamily: FONTS.body, cursor: "pointer" }}>Tutti gli strumenti →</button>
          </section>
        );
      })()}

      {(!phone || needle || showAll) && <>
      <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 14, flexWrap: "wrap" }}>
        <h2 className="ds-sect" style={{ fontSize: 16, fontWeight: 500, margin: 0, color: CP.textPrimary, flex: "1 1 auto" }}>Strumenti</h2>
        <label style={{ display: "flex", alignItems: "center", gap: 8, padding: "7px 12px", border: `1px solid ${CP.border}`, borderRadius: 8, background: CP.surface, flex: "0 1 320px" }}>
          <Search size={14} color={CP.textMuted} />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cerca uno strumento…" aria-label="Cerca uno strumento"
            style={{ border: "none", outline: "none", background: "transparent", color: CP.textPrimary, fontSize: 14, width: "100%", fontFamily: FONTS.body }} />
        </label>
      </div>
      {groups.length === 0 && mine.length === 0 && <div style={{ fontSize: 14, color: CP.textMuted }}>Nessuno strumento corrisponde a “{q}”.</div>}
      {mine.length > 0 && (
        <section style={{ marginBottom: 22 }}>
          <div style={{ fontSize: 13, color: CP.textMuted, marginBottom: 8 }}>I tuoi strumenti · {WORKSPACES[ws]?.label}</div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(260px, 1fr))", gap: 8 }}>
            {mine.map((it, i) => <ToolCard key={it.href} it={it} tone={i % 6} />)}
          </div>
        </section>
      )}
      {wsOn && !needle && (
        <button type="button" onClick={() => setShowAll((v) => !v)} aria-expanded={showAll}
          style={{ display: "block", margin: "4px 0 18px", padding: "8px 14px", background: "transparent", border: `1px dashed ${CP.border}`, borderRadius: 8, color: CP.textSecondary, fontSize: 13, fontFamily: FONTS.body, cursor: "pointer" }}>
          {showAll ? "Nascondi gli altri strumenti" : `Tutti gli strumenti (${others.reduce((n, g) => n + g.items.length, 0)})`}
        </button>
      )}
      {othersOpen && others.map((g, gi) => (
        <section key={g.label} style={{ marginBottom: 22 }}>
          <div style={{ fontSize: 13, color: CP.textMuted, marginBottom: 8 }}>{g.label}</div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(260px, 1fr))", gap: 8 }}>
            {g.items.map((it) => <ToolCard key={it.href} it={it} tone={gi % 6} />)}
          </div>
        </section>
      ))}
      </>}
      <style>{`.hub-tool:hover{background:${CP.surfaceAlt} !important}
@media (max-width:699px){.hub-metrics{display:grid !important;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px 18px !important}.ds-arow > div{flex:1 1 0 !important}.ds-arow .ds-arow-go{margin-left:20px}}`}</style>
    </div>
    </VetroScope>
  );
}

// tone: colore del gruppo, usato solo dallo stile vetro (VetroScope) per la tessera dell'icona
function ToolCard({ it, tone = 0 }) {
  const router = useRouter();
  const Icon = it.icon;
  return (
    <Link href={it.href} onPointerEnter={() => prefetchNav(router, it.href)} onTouchStart={() => prefetchNav(router, it.href)} className="hub-tool"
      style={{ display: "flex", gap: 12, alignItems: "flex-start", padding: "12px 14px", ...card, textDecoration: "none", color: CP.textPrimary }}>
      <span className="vt-ico" data-tone={tone} style={{ display: "inline-flex", flexShrink: 0, marginTop: 2 }}><Icon size={16} color={CP.textMuted} strokeWidth={1.8} /></span>
      <div style={{ minWidth: 0 }}>
        <div style={{ fontSize: 14, fontWeight: 500 }}>{it.title}</div>
        {it.desc && <div style={{ fontSize: 12, color: CP.textSecondary, lineHeight: 1.45, marginTop: 2, display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden" }}>{it.desc}</div>}
      </div>
    </Link>
  );
}

// Il mese che sale e chi porta il venduto (solo stile vetro, 26/10/2026, come la copertina del reel 1):
// gli stessi turni CreatorsPro del numero qui sopra, giorno per giorno e per creator (agency-sales).
const capIt = (x) => x.charAt(0).toUpperCase() + x.slice(1);
const daysOfMonth = (ym) => { const [y, m] = ym.split("-").map(Number); return new Date(Date.UTC(y, m, 0)).getUTCDate(); };
// 26/10/2026 («per ogni pagina capiscine l'utilità»): Casa risponde a «come va e cosa devo fare oggi» → accanto
// al mese, al posto della ciambella per creator (che ripeteva la pagina Creator), le cose da fare come
// schede piene di colore (le «Hot deals» del reel rapport): rosso = critico, inchiostro = da fare,
// vetro = niente in sospeso. Gli elenchi completi restano sotto. Senza nulla da mostrare torna la ciambella.
function HubCharts({ agency, periodId, curName, prevName, partial, todo = [] }) {
  const inVetro = useInVetro();
  const cur = agency?.current;
  if (!inVetro || !cur?.byDay || !cur.lastDay) return null;
  const prevId = agency.prev_period_id || periodId;
  const shares = (cur.byCreator || []).map((x) => ({ label: x.alias, value: x.sales }));
  return (
    <div className="vt-row21" style={{ marginBottom: 14 }}>
      <section className="vt-glass" style={{ "--vt-i": 1, borderRadius: 22, padding: 18, minWidth: 0 }}>
        <div style={{ display: "flex", justifyContent: "space-between", gap: 10, flexWrap: "wrap", marginBottom: 8 }}>
          <div style={{ fontSize: 15, fontWeight: 600, color: CP.textPrimary }}>{partial ? "Il mese delle tue creator" : "Il mese dell'agenzia"}</div>
          <div style={{ fontSize: 12.5, color: CP.textMuted }}>venduto sommato giorno per giorno, turni CreatorsPro</div>
        </div>
        <MonthArea cur={cur.byDay} prev={agency.prev_full?.byDay || []} days={daysOfMonth(periodId)} prevDays={daysOfMonth(prevId)}
          upto={cur.lastDay} curLabel={capIt(curName)} prevLabel={capIt(prevName)} />
      </section>
      {todo.length > 0 ? (
        <section className="vt-glass" style={{ "--vt-i": 2, borderRadius: 22, padding: 18, minWidth: 0, display: "grid", gap: 12, alignContent: "start" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 8 }}>
            <div style={{ fontSize: 15, fontWeight: 600, color: CP.textPrimary }}>Da fare oggi</div>
            <div style={{ fontSize: 12.5, color: CP.textMuted }}>{todo.reduce((a, t) => a + t.n, 0) ? "tocca una scheda per aprirla" : "tutto a posto"}</div>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(130px, 1fr))", gap: 10 }}>
            {todo.map((t, i) => (
              <Link key={t.key} href={t.href} className={t.n ? "vt-hot" : "vt-hot vt-glass"} data-lvl={t.n ? t.lvl : undefined} style={{ "--vt-i": 3 + i }}>
                <span style={{ fontSize: 30, fontWeight: 600, letterSpacing: "-0.02em", color: CP.textPrimary, fontVariantNumeric: "tabular-nums" }}>{t.n}</span>
                <span style={{ fontSize: 13.5, fontWeight: 500, color: CP.textPrimary }}>{t.n ? t.label : t.zero}</span>
                {t.n > 0 && t.detail && <span style={{ fontSize: 12, color: CP.textSecondary, lineHeight: 1.35, display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden" }}>{t.detail}</span>}
              </Link>
            ))}
          </div>
        </section>
      ) : shares.length > 0 && (
        <section className="vt-glass" style={{ "--vt-i": 2, borderRadius: 22, padding: 18, minWidth: 0 }}>
          <div style={{ fontSize: 15, fontWeight: 600, color: CP.textPrimary, marginBottom: 12 }}>Chi porta il venduto</div>
          <Donut items={shares} center={usd(cur.sales)} centerSub={`a ${curName}`} />
        </section>
      )}
    </div>
  );
}
